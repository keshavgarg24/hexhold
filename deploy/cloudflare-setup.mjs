#!/usr/bin/env node
/*
 * Sets up everything Hexhold needs in Cloudflare from one API token: DNS, the tunnel, the bot check,
 * map storage and protection rules. Safe to run again: it adds what is missing, keeps rules and records
 * it did not make, and deletes nothing.
 *
 *   node deploy/cloudflare-setup.mjs
 *
 * Reads and updates deploy/production.env. See docs/DEPLOY.md for the token's permissions.
 */
import { createHash } from 'node:crypto';
import { Resolver } from 'node:dns/promises';
import { chmodSync, readFileSync, writeFileSync } from 'node:fs';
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

const full = (name, zone) => (name === '@' ? zone : `${name}.${zone}`);
const bare = (value) =>
  String(value ?? '')
    .replace(/\.$/, '')
    .replace(/^"(.*)"$/, '$1')
    .toLowerCase();

const sameRecord = (held, wanted) =>
  held.type === wanted.type &&
  held.name === wanted.name &&
  (wanted.data
    ? held.data?.tag === wanted.data.tag && bare(held.data?.value) === bare(wanted.data.value)
    : bare(held.content) === bare(wanted.content));

/**
 * `send` is fetch, or a stand-in for tests. Returns the settings to save, what failed, and whether the
 * domain is still waiting for its nameservers to move.
 */
export async function setUp({ send, env, zoneName, records, log }) {
  const need = ['CF_API_TOKEN', 'DOMAIN', 'MAP_DOMAIN', 'R2_BUCKET'];
  for (const key of need) if (!env[key]) throw new Error(`Set ${key} in deploy/production.env`);
  for (const key of ['DOMAIN', 'MAP_DOMAIN']) {
    if (!env[key].endsWith(`.${zoneName}`)) throw new Error(`${key} must be a subdomain of ${zoneName}`);
  }
  const api = client(send, env.CF_API_TOKEN);
  const updates = {};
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

  const verified = await api('GET', '/user/tokens/verify');
  const [zone] = await api('GET', `/zones?name=${encodeURIComponent(zoneName)}`);
  if (!zone)
    throw new Error(`Add ${zoneName} to your Cloudflare account first (Free plan), then run this again.`);
  const account = zone.account.id;
  const zonePath = `/zones/${zone.id}`;

  const held = () => api('GET', `${zonePath}/dns_records?per_page=500`);
  await step('copy the records of your existing site and email (not proxied, nothing removed)', async () => {
    const existing = await held();
    const problems = [];
    for (const record of records) {
      const wanted = { ...record, name: full(record.name, zoneName) };
      // The note is for people reading the list, not part of the record.
      wanted.note = undefined;
      if (existing.some((r) => sameRecord(r, wanted))) continue;
      // A name can hold one CNAME and nothing else, and one address is enough: leave what is there.
      const clash = existing.some(
        (r) =>
          r.name === wanted.name &&
          (r.type === 'CNAME' || wanted.type === 'CNAME' || (wanted.type === 'A' && r.type === 'A')),
      );
      if (clash) {
        log(
          `          kept what Cloudflare already has for ${wanted.type} ${wanted.name}; check it is right`,
        );
        continue;
      }
      try {
        await api('POST', `${zonePath}/dns_records`, {
          ...wanted,
          ttl: 1,
          ...(['A', 'AAAA', 'CNAME'].includes(wanted.type) ? { proxied: false } : {}),
        });
      } catch (error) {
        problems.push(error.message);
      }
    }
    if (problems.length) throw new Error(problems.join(' | '));
  });

  if (zone.status !== 'active') {
    return { updates, failed, waiting: true, nameServers: zone.name_servers };
  }

  if (!env.R2_ACCESS_KEY_ID || !env.R2_SECRET_ACCESS_KEY) {
    updates.R2_ACCESS_KEY_ID = verified.id;
    updates.R2_SECRET_ACCESS_KEY = createHash('sha256').update(env.CF_API_TOKEN).digest('hex');
  }
  updates.R2_ACCOUNT_ID = account;

  let tunnelId = '';
  await step('tunnel from Cloudflare to the app', async () => {
    const [found] = await api('GET', `/accounts/${account}/cfd_tunnel?name=hexhold&is_deleted=false`);
    const tunnel =
      found ??
      (await api('POST', `/accounts/${account}/cfd_tunnel`, { name: 'hexhold', config_src: 'cloudflare' }));
    tunnelId = tunnel.id;
    await api('PUT', `/accounts/${account}/cfd_tunnel/${tunnelId}/configurations`, {
      config: {
        ingress: [{ hostname: env.DOMAIN, service: 'http://app:3001' }, { service: 'http_status:404' }],
      },
    });
    updates.TUNNEL_TOKEN = await api('GET', `/accounts/${account}/cfd_tunnel/${tunnelId}/token`);
  });

  await step(`address ${env.DOMAIN} through the tunnel`, async () => {
    if (!tunnelId) throw new Error('needs the tunnel first');
    const target = `${tunnelId}.cfargotunnel.com`;
    const there = (await held()).filter((r) => r.name === env.DOMAIN);
    if (there.some((r) => r.type === 'CNAME' && bare(r.content) === target)) return;
    if (there.length) {
      throw new Error(
        `${env.DOMAIN} already has a ${there[0].type} record. Delete it in Cloudflare if nothing else uses it, then run again.`,
      );
    }
    await api('POST', `${zonePath}/dns_records`, {
      type: 'CNAME',
      name: env.DOMAIN,
      content: target,
      proxied: true,
      ttl: 1,
    });
  });

  await step('Turnstile bot check', async () => {
    const widgets = await api('GET', `/accounts/${account}/challenges/widgets?per_page=50`);
    let widget = widgets.find((w) => w.name === 'hexhold');
    widget = widget
      ? await api('GET', `/accounts/${account}/challenges/widgets/${widget.sitekey}`)
      : await api('POST', `/accounts/${account}/challenges/widgets`, {
          name: 'hexhold',
          domains: [env.DOMAIN],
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

  const bucket = `/accounts/${account}/r2/buckets`;
  await step('map storage bucket', async () => {
    try {
      await api('POST', bucket, { name: env.R2_BUCKET });
    } catch (error) {
      if (!/already exists|you own it/i.test(error.message)) throw error;
    }
  });
  await step('let only your site read the map', () =>
    api('PUT', `${bucket}/${env.R2_BUCKET}/cors`, {
      rules: [
        {
          allowed: { origins: [`https://${env.DOMAIN}`], methods: ['GET', 'HEAD'], headers: ['range'] },
          exposeHeaders: ['content-range', 'content-length', 'accept-ranges'],
          maxAgeSeconds: 86400,
        },
      ],
    }),
  );
  await step(`address ${env.MAP_DOMAIN} for the map`, async () => {
    try {
      await api('POST', `${bucket}/${env.R2_BUCKET}/domains/custom`, {
        domain: env.MAP_DOMAIN,
        zoneId: zone.id,
        enabled: true,
      });
    } catch (error) {
      if (!/already/i.test(error.message)) throw error;
    }
  });

  // These affect only proxied names, so the portfolio, which is not proxied, behaves as before.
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
  const hosts = `{"${env.DOMAIN}" "${env.MAP_DOMAIN}"}`;
  await step('firewall rule', () =>
    rules('http_request_firewall_custom', [
      {
        description: `${MINE} block private and scanner addresses`,
        expression: [
          `(http.host in ${hosts} and (http.request.uri.path eq "/metrics" or starts_with(http.request.uri.path, "/api/ops") or ends_with(http.request.uri.path, ".php") or contains(http.request.uri.path, "/.env") or contains(http.request.uri.path, "/.git") or contains(http.request.uri.path, "/wp-")))`,
          `(http.host eq "${env.MAP_DOMAIN}" and not http.request.method in {"GET" "HEAD" "OPTIONS"})`,
        ].join(' or '),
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
          // The Free plan can match only the path. Names that are not proxied are never checked.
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
  await step('cache the map and the app files at Cloudflare', () =>
    rules('http_request_cache_settings', [
      {
        description: `${MINE} cache map and app files`,
        expression: `(http.host eq "${env.MAP_DOMAIN}") or (http.host eq "${env.DOMAIN}" and starts_with(http.request.uri.path, "/assets/"))`,
        action: 'set_cache_settings',
        action_parameters: { cache: true },
        enabled: true,
      },
    ]),
  );

  return { updates, failed, waiting: false, nameServers: zone.name_servers };
}

/** Compares what Cloudflare will answer with what the world is told today, before anything moves. */
async function compare(zoneName, nameServers, records, log) {
  const resolver = new Resolver({ timeout: 4000, tries: 2 });
  const addresses = (
    await Promise.all(nameServers.map((n) => new Resolver().resolve4(n).catch(() => [])))
  ).flat();
  if (!addresses.length) return log('  Could not reach the new nameservers to compare yet.');
  resolver.setServers(addresses.slice(0, 3));
  log('\nWhat the new nameservers answer:');
  for (const record of records.filter(
    (r) => ['MX', 'TXT', 'CNAME', 'A'].includes(r.type) && r.name !== '*',
  )) {
    const name = full(record.name, zoneName);
    const answer = await resolver.resolve(name, record.type).catch(() => []);
    const shown = JSON.stringify(answer).toLowerCase();
    const found = record.type === 'A' ? answer.length > 0 : shown.includes(bare(record.content));
    log(`  ${found ? 'ok     ' : 'MISSING'} ${record.type.padEnd(5)} ${name}`);
  }
}

async function main() {
  const envPath = fileURLToPath(new URL('./production.env', import.meta.url));
  const text = readFileSync(envPath, 'utf8');
  const env = {
    ...readEnv(text),
    ...(process.env.CF_API_TOKEN ? { CF_API_TOKEN: process.env.CF_API_TOKEN } : {}),
  };
  const { domain: zoneName, records } = JSON.parse(
    readFileSync(new URL('./dns-records.json', import.meta.url), 'utf8'),
  );
  const log = (line) => console.log(line);
  log(`Setting up Cloudflare for ${env.DOMAIN}`);
  const result = await setUp({ send: fetch, env, zoneName, records, log });
  if (Object.keys(result.updates).length) {
    writeFileSync(envPath, setEnv(text, result.updates), { mode: 0o600 });
    chmodSync(envPath, 0o600);
    log(`\nSaved to deploy/production.env: ${Object.keys(result.updates).join(', ')}`);
  }
  if (result.waiting) {
    await compare(zoneName, result.nameServers, records, log);
    log(`
Cloudflare is not in charge of ${zoneName} yet. Before you change that:
  1. In Vercel, open Domains, then ${zoneName}, and compare every DNS record with Cloudflare's DNS page.
     Add any that are missing. A wildcard hides names from outside, so only Vercel's list is complete.
  2. At Hostinger, open Domains, then ${zoneName}, then DNS / Nameservers, and set:
       ${result.nameServers.join('\n       ')}
  3. Wait for Cloudflare to say the domain is active, check your website and send a test email both ways,
     then run this command again.`);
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
