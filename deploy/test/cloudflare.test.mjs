// The setup script against a stand-in for Cloudflare's API.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readEnv, setEnv, setUp } from '../cloudflare-setup.mjs';

const records = [
  { type: 'A', name: '@', content: '216.198.79.1' },
  { type: 'MX', name: '@', content: 'mx1.hostinger.com', priority: 5 },
  { type: 'CNAME', name: 'www', content: 'x.vercel-dns-017.com' },
];

/** Answers like the real API for the calls the script makes, and remembers what it was asked. */
function fakeCloudflare(state = {}) {
  const calls = [];
  state.dns ??= [];
  state.tunnels ??= [];
  state.widgets ??= [];
  state.rules ??= {};
  const send = async (url, options = {}) => {
    const { pathname, searchParams } = new URL(url);
    const path = pathname.replace('/client/v4', '');
    const method = options.method ?? 'GET';
    const body = options.body ? JSON.parse(options.body) : undefined;
    calls.push({ method, path, body });
    const ok = (result) => new Response(JSON.stringify({ success: true, result }), { status: 200 });
    if (path === '/user/tokens/verify') return ok({ id: 'token-id', status: 'active' });
    if (path === '/zones') {
      return ok([
        {
          id: 'z',
          name: searchParams.get('name'),
          status: state.status ?? 'active',
          account: { id: 'a' },
          name_servers: ['one.ns.cloudflare.com', 'two.ns.cloudflare.com'],
        },
      ]);
    }
    if (path === '/zones/z/dns_records') {
      if (method === 'GET') return ok(state.dns);
      state.dns.push({ id: `r${state.dns.length}`, ...body });
      return ok(state.dns.at(-1));
    }
    if (path === '/accounts/a/cfd_tunnel') {
      if (method === 'GET') return ok(state.tunnels);
      state.tunnels.push({ id: 'tun', name: body.name });
      return ok(state.tunnels[0]);
    }
    if (path.endsWith('/configurations')) return ok({});
    if (path.endsWith('/token')) return ok('tunnel-token');
    if (path === '/accounts/a/challenges/widgets') {
      if (method === 'GET') return ok(state.widgets);
      state.widgets.push({ name: body.name, sitekey: 'site', secret: 'hidden' });
      return ok(state.widgets[0]);
    }
    if (path.startsWith('/accounts/a/challenges/widgets/')) return ok(state.widgets[0]);
    if (path.startsWith('/accounts/a/r2/')) return ok({});
    if (path.startsWith('/zones/z/settings/') || path === '/zones/z/bot_management') return ok({});
    const phase = /rulesets\/phases\/(\w+)\/entrypoint/.exec(path)?.[1];
    if (phase) {
      if (method === 'PUT') state.rules[phase] = body.rules;
      return state.rules[phase]
        ? ok({ rules: state.rules[phase] })
        : new Response(JSON.stringify({ success: false, errors: [{ message: 'not found' }] }), {
            status: 404,
          });
    }
    return new Response(JSON.stringify({ success: false, errors: [{ message: `no ${path}` }] }), {
      status: 404,
    });
  };
  return { send, calls, state };
}

const settings = {
  CF_API_TOKEN: 'secret-token',
  DOMAIN: 'hexhold.example.com',
  MAP_DOMAIN: 'hexhold-map.example.com',
  R2_BUCKET: 'hexhold-map',
};
const run = (cloudflare, env = { ...settings }) =>
  setUp({ send: cloudflare.send, env, zoneName: 'example.com', records, log: () => {} });

test('it fills in the settings the release needs, deriving the upload keys', async () => {
  const result = await run(fakeCloudflare());
  assert.equal(result.updates.TUNNEL_TOKEN, 'tunnel-token');
  assert.equal(result.updates.TURNSTILE_SITE_KEY, 'site');
  assert.equal(result.updates.TURNSTILE_SECRET_KEY, 'hidden');
  assert.equal(result.updates.R2_ACCOUNT_ID, 'a');
  assert.equal(result.updates.R2_ACCESS_KEY_ID, 'token-id');
  assert.match(result.updates.R2_SECRET_ACCESS_KEY, /^[0-9a-f]{64}$/);
  assert.deepEqual(result.failed, []);
});

test('existing site and email records are copied without the proxy; only the game goes through it', async () => {
  const cloudflare = fakeCloudflare();
  await run(cloudflare);
  const named = (name) => cloudflare.state.dns.filter((r) => r.name === name);
  for (const r of [...named('example.com'), ...named('www.example.com')]) assert.ok(!r.proxied, r.type);
  assert.equal(named('hexhold.example.com')[0].proxied, true);
  assert.equal(named('hexhold.example.com')[0].content, 'tun.cfargotunnel.com');
});

test('running it again adds nothing and never deletes', async () => {
  const cloudflare = fakeCloudflare();
  await run(cloudflare);
  const count = cloudflare.state.dns.length;
  await run(cloudflare);
  assert.equal(cloudflare.state.dns.length, count);
  assert.equal(cloudflare.state.tunnels.length, 1);
  assert.equal(cloudflare.state.widgets.length, 1);
  assert.equal(cloudflare.calls.filter((c) => c.method === 'DELETE').length, 0);
});

test('rules made by someone else are kept, and its own are replaced rather than repeated', async () => {
  const mine = { description: 'portfolio rule', expression: 'true', action: 'log' };
  const cloudflare = fakeCloudflare({ rules: { http_request_firewall_custom: [mine] } });
  await run(cloudflare);
  await run(cloudflare);
  const rules = cloudflare.state.rules.http_request_firewall_custom;
  assert.equal(rules.filter((r) => r.description === 'portfolio rule').length, 1);
  assert.equal(rules.filter((r) => r.description.startsWith('hexhold:')).length, 1);
  assert.match(rules.at(-1).expression, /hexhold\.example\.com/);
});

test('a name already used by something else is left alone and reported', async () => {
  const other = { id: 'old', type: 'A', name: 'hexhold.example.com', content: '192.0.2.1' };
  const cloudflare = fakeCloudflare({ dns: [other] });
  const result = await run(cloudflare);
  assert.ok(result.failed.some((f) => /hexhold\.example\.com/.test(f)));
  assert.deepEqual(
    cloudflare.state.dns.filter((r) => r.name === 'hexhold.example.com'),
    [other],
  );
});

test('before the nameservers have moved it only copies records and says what to do', async () => {
  const cloudflare = fakeCloudflare({ status: 'pending' });
  const result = await run(cloudflare);
  assert.equal(result.waiting, true);
  assert.deepEqual(result.nameServers, ['one.ns.cloudflare.com', 'two.ns.cloudflare.com']);
  assert.ok(!cloudflare.calls.some((c) => c.path.includes('cfd_tunnel')));
});

test('settings files keep their other lines and quote what needs it', () => {
  const text = '# note\nA=\nB=keep\n';
  const changed = setEnv(text, { A: 'two words', C: 'new' });
  assert.equal(changed, '# note\nA="two words"\nB=keep\nC=new\n');
  assert.deepEqual(readEnv(changed), { A: 'two words', B: 'keep', C: 'new' });
});
