#!/usr/bin/env node
/*
 * Sets up Cloudflare for holdyour.space from one API token, using only the Free plan and nothing that needs a
 * payment method: DNS, the bot check, a free certificate for the link to the server, and protection and
 * caching rules. Safe to run again: it adds what is missing, keeps rules it did not make, and removes
 * only the registrar's parking records at your two addresses.
 *
 *   node deploy/cloudflare-setup.mjs
 *
 * Reads and updates deploy/production.env. See docs/DEPLOY.md for the token's permissions.
 */
import { execFileSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const API = 'https://api.cloudflare.com/client/v4';
/** Marks the rules this script owns, so it can replace them without touching anyone else's. */
const MINE = 'hexhold:';

export function readEnv(text) {
  const values = {};
  for (const line of text.split('\n')) {
    const match = /^([A-Z0-9_]+)=(.*)$/.exec(line);
    if (match) values[match[1]] = match[2].replace(/^"(.*)"$/, '$1').replace(/^'(.*)'$/, '$1');
  }
  return values;
}

/** Changes only the named lines. The file is also read by the shell, so odd values are quoted. */
export function setEnv(text, changes) {
  let out = text.endsWith('\n') ? text : `${text}\n`;
  for (const [key, raw] of Object.entries(changes)) {
    if (/["$`\\\n]/.test(raw)) throw new Error(`${key} has a character that is not safe in a settings file`);
    const line = `${key}=${/^[\w@%+=:,./~-]*$/.test(raw) ? raw : `"${raw}"`}`;
    const pattern = new RegExp(`^${key}=.*$`, 'm');
    out = pattern.test(out) ? out.replace(pattern, () => line) : `${out}${line}\n`;
  }
  return out;
}

class ApiError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function client(send, token) {
  return async (method, path, body) => {
    const response = await send(`${API}${path}`, {
      method,
      headers: { Authorization: `Bearer ${token}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(30_000),
    });
    const data = await response.json().catch(() => null);
    if (!response.ok || !data?.success) {
      const why = data?.errors?.map((e) => `${e.code ?? ''} ${e.message}`.trim()).join('; ');
      throw new ApiError(
        response.status,
        `${method} ${path.split('?')[0]} failed (${response.status}): ${why || 'no reason given'}`,
      );
    }
    return data.result;
  };
}

/** A signing request and key for the free origin certificate, made on this computer with openssl. */
function openSslCsr(domain) {
  const folder = mkdtempSync(join(tmpdir(), 'hexhold-'));
  try {
    execFileSync(
      'openssl',
      [
        'req',
        '-new',
        '-newkey',
        'rsa:2048',
        '-nodes',
        '-keyout',
        join(folder, 'key'),
        '-out',
        join(folder, 'csr'),
        '-subj',
        `/CN=${domain}`,
      ],
      { stdio: 'ignore' },
    );
    return { csr: readFileSync(join(folder, 'csr'), 'utf8'), key: readFileSync(join(folder, 'key'), 'utf8') };
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}

/**
 * `send` is fetch, or a stand-in for tests. Returns the settings to save, files to write, what failed,
 * and whether the domain is still waiting for its nameservers to move.
 */
export async function setUp({ send, env, log, makeCsr = openSslCsr, haveCertificate = false }) {
  for (const key of ['CF_API_TOKEN', 'DOMAIN', 'SERVER', 'ORIGIN_SECRET']) {
    if (!env[key]) throw new Error(`Set ${key} in deploy/production.env first (see docs/DEPLOY.md)`);
  }
  const domain = env.DOMAIN;
  const address = env.SERVER.split('@').pop();
  if (!/^\d{1,3}(\.\d{1,3}){3}$/.test(address))
    throw new Error(`SERVER must end in the server's IPv4 address, not "${address}"`);
  const api = client(send, env.CF_API_TOKEN);
  const updates = {};
  const files = {};
  const failed = [];
  /** One step failing, usually for a missing permission, should not hide what the others say. */
  const step = async (title, work) => {
    try {
      await work();
      log(`  done    ${title}`);
    } catch (error) {
      failed.push(`${title}: ${error.message}`);
      log(`  FAILED  ${title}\n          ${error.message}`);
    }
  };

  await api('GET', '/user/tokens/verify');
  const [zone] = await api('GET', `/zones?name=${encodeURIComponent(domain)}`);
  if (!zone) throw new Error(`Add ${domain} to Cloudflare first (Free plan), then run this again.`);
  if (zone.status !== 'active')
    return { updates, files, failed, waiting: true, nameServers: zone.name_servers };
  const zonePath = `/zones/${zone.id}`;
  const held = () => api('GET', `${zonePath}/dns_records?per_page=500`);

  await step(`point ${domain} and www at the server, through Cloudflare's protection`, async () => {
    for (const [name, type, content] of [
      [domain, 'A', address],
      [`www.${domain}`, 'CNAME', domain],
    ]) {
      const there = (await held()).filter((r) => r.name === name && ['A', 'AAAA', 'CNAME'].includes(r.type));
      // Whatever the registrar put here to park the name is replaced; nothing else is touched.
      for (const old of there.filter((r) => r.type !== type))
        await api('DELETE', `${zonePath}/dns_records/${old.id}`);
      const same = there.find((r) => r.type === type);
      const wanted = { type, name, content, proxied: true, ttl: 1 };
      if (!same) await api('POST', `${zonePath}/dns_records`, wanted);
      else if (same.content !== content || !same.proxied)
        await api('PATCH', `${zonePath}/dns_records/${same.id}`, wanted);
    }
  });

  if (!haveCertificate) {
    await step('free certificate for the link between Cloudflare and your server', async () => {
      const { csr, key } = makeCsr(domain);
      const made = await api('POST', '/certificates', {
        hostnames: [domain, `*.${domain}`],
        requested_validity: 5475,
        request_type: 'origin-rsa',
        csr,
      });
      files['origin/origin.pem'] = made.certificate;
      files['origin/origin.key'] = key;
    });
  }

  await step('Turnstile bot check', async () => {
    const account = zone.account.id;
    const widgets = await api('GET', `/accounts/${account}/challenges/widgets?per_page=50`);
    let widget = widgets.find((w) => w.name === 'hexhold');
    widget = widget
      ? await api('GET', `/accounts/${account}/challenges/widgets/${widget.sitekey}`)
      : await api('POST', `/accounts/${account}/challenges/widgets`, {
          name: 'hexhold',
          domains: [domain],
          mode: 'managed',
        });
    if (!widget.sitekey || !widget.secret) {
      throw new Error(
        'Cloudflare did not return both keys. Copy them from Turnstile in the dashboard into production.env.',
      );
    }
    updates.TURNSTILE_SITE_KEY = widget.sitekey;
    updates.TURNSTILE_SECRET_KEY = widget.secret;
  });

  for (const [id, value] of [
    ['always_use_https', 'on'],
    ['min_tls_version', '1.2'],
    ['ssl', 'strict'],
    ['websockets', 'on'],
  ]) {
    await step(`setting ${id} = ${value}`, () => api('PATCH', `${zonePath}/settings/${id}`, { value }));
  }
  await step('block AI scrapers (Bot Fight Mode stays off: it can stop real players)', () =>
    api('PUT', `${zonePath}/bot_management`, { ai_bots_protection: 'block', fight_mode: false }),
  );

  /** Saving a list replaces it, so rules made elsewhere are read first and sent back. */
  const rules = async (phase, own, alone = false) => {
    const path = `${zonePath}/rulesets/phases/${phase}/entrypoint`;
    let current = [];
    try {
      current = (await api('GET', path))?.rules ?? [];
    } catch (error) {
      if (error.status !== 404) throw error;
    }
    const others = current.filter((r) => !r.description?.startsWith(MINE));
    if (alone && others.length) {
      throw new Error(
        'This zone already has a rate limiting rule, and the Free plan allows one. Add the /api/ limit by hand.',
      );
    }
    await api('PUT', path, { rules: [...others, ...own] });
  };

  await step('secret header, so the server answers only requests that came through Cloudflare', () =>
    rules('http_request_late_transform', [
      {
        description: `${MINE} mark requests that came through Cloudflare`,
        expression: `(http.host eq "${domain}")`,
        action: 'rewrite',
        action_parameters: { headers: { 'X-Origin-Secret': { operation: 'set', value: env.ORIGIN_SECRET } } },
        enabled: true,
      },
    ]),
  );
  await step('send www to the main address', () =>
    rules('http_request_dynamic_redirect', [
      {
        description: `${MINE} www to the main address`,
        expression: `(http.host eq "www.${domain}")`,
        action: 'redirect',
        action_parameters: {
          from_value: {
            target_url: { expression: `concat("https://${domain}", http.request.uri.path)` },
            status_code: 301,
            preserve_query_string: true,
          },
        },
        enabled: true,
      },
    ]),
  );
  await step('firewall rule', () =>
    rules('http_request_firewall_custom', [
      {
        description: `${MINE} block private and scanner addresses`,
        expression:
          '(http.request.uri.path eq "/metrics" or starts_with(http.request.uri.path, "/api/ops") or ends_with(http.request.uri.path, ".php") or contains(http.request.uri.path, "/.env") or contains(http.request.uri.path, "/.git") or contains(http.request.uri.path, "/wp-"))',
        action: 'block',
        enabled: true,
      },
    ]),
  );
  await step('rate limit on the API (the one rule the Free plan allows)', () =>
    rules(
      'http_ratelimit',
      [
        {
          description: `${MINE} api rate limit`,
          // The Free plan can match only the path.
          expression: 'starts_with(http.request.uri.path, "/api/")',
          action: 'block',
          ratelimit: {
            characteristics: ['cf.colo.id', 'ip.src'],
            period: 10,
            requests_per_period: 150,
            mitigation_timeout: 10,
          },
          enabled: true,
        },
      ],
      true,
    ),
  );
  await step('cache the map and the app files at Cloudflare, so most downloads never reach the server', () =>
    rules('http_request_cache_settings', [
      {
        description: `${MINE} cache map and app files`,
        expression:
          '(starts_with(http.request.uri.path, "/world/") or starts_with(http.request.uri.path, "/assets/"))',
        action: 'set_cache_settings',
        action_parameters: { cache: true },
        enabled: true,
      },
    ]),
  );

  return { updates, files, failed, waiting: false, nameServers: zone.name_servers };
}

async function main() {
  const folder = fileURLToPath(new URL('.', import.meta.url));
  const envPath = join(folder, 'production.env');
  const text = readFileSync(envPath, 'utf8');
  const env = {
    ...readEnv(text),
    ...(process.env.CF_API_TOKEN ? { CF_API_TOKEN: process.env.CF_API_TOKEN } : {}),
  };
  const log = (line) => console.log(line);
  log(`Setting up Cloudflare for ${env.DOMAIN}`);
  const result = await setUp({
    send: fetch,
    env,
    log,
    haveCertificate:
      existsSync(join(folder, 'origin', 'origin.pem')) && existsSync(join(folder, 'origin', 'origin.key')),
  });
  for (const [name, content] of Object.entries(result.files)) {
    mkdirSync(join(folder, 'origin'), { recursive: true, mode: 0o700 });
    writeFileSync(join(folder, name), content, { mode: 0o600 });
    chmodSync(join(folder, name), 0o600);
    log(`\nSaved deploy/${name}`);
  }
  if (Object.keys(result.updates).length) {
    writeFileSync(envPath, setEnv(text, result.updates), { mode: 0o600 });
    chmodSync(envPath, 0o600);
    log(`Saved to deploy/production.env: ${Object.keys(result.updates).join(', ')}`);
  }
  if (result.waiting) {
    log(`
Cloudflare is not in charge of ${env.DOMAIN} yet. At Hostinger, open the domain's nameservers and set:
       ${result.nameServers.join('\n       ')}
Then wait until Cloudflare shows the site as Active (minutes to a few hours) and run this again.`);
  } else if (result.failed.length) {
    log(`\n${result.failed.length} step(s) need attention. Fix what they say and run this again.`);
    process.exitCode = 1;
  } else {
    log('\nCloudflare is ready. Next: ./deploy/ship.sh');
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
