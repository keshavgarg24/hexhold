// The setup script against a stand-in for Cloudflare's API.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readEnv, setEnv, setUp } from '../cloudflare-setup.mjs';

/** Answers like the real API for the calls the script makes, and remembers what it was asked. */
function fakeCloudflare(state = {}) {
  const calls = [];
  state.dns ??= [];
  state.widgets ??= [];
  state.rules ??= {};
  state.certificates ??= 0;
  const reply = (result) => new Response(JSON.stringify({ success: true, result }), { status: 200 });
  const send = async (url, options = {}) => {
    const { pathname, searchParams } = new URL(url);
    const path = pathname.replace('/client/v4', '');
    const method = options.method ?? 'GET';
    const body = options.body ? JSON.parse(options.body) : undefined;
    calls.push({ method, path, body });
    if (path === '/user/tokens/verify') return reply({ id: 'token-id', status: 'active' });
    if (path === '/zones') {
      const name = searchParams.get('name');
      return reply([
        {
          id: 'z',
          name,
          status: state.status ?? 'active',
          account: { id: 'a' },
          name_servers: ['one.ns.cloudflare.com', 'two.ns.cloudflare.com'],
        },
      ]);
    }
    if (path === '/zones/z/dns_records') {
      if (method === 'GET') return reply(state.dns);
      state.dns.push({ id: `r${state.dns.length}`, ...body });
      return reply(state.dns.at(-1));
    }
    const record = /^\/zones\/z\/dns_records\/(\w+)$/.exec(path);
    if (record) {
      const at = state.dns.findIndex((r) => r.id === record[1]);
      if (method === 'DELETE') state.dns.splice(at, 1);
      else state.dns[at] = { ...state.dns[at], ...body };
      return reply({ id: record[1] });
    }
    if (path === '/certificates') {
      state.certificates++;
      return reply({ certificate: '-----BEGIN CERTIFICATE-----\nabc\n-----END CERTIFICATE-----\n' });
    }
    if (path === '/accounts/a/challenges/widgets') {
      if (method === 'GET') return reply(state.widgets);
      state.widgets.push({ name: body.name, sitekey: 'site', secret: 'hidden' });
      return reply(state.widgets[0]);
    }
    if (path.startsWith('/accounts/a/challenges/widgets/')) return reply(state.widgets[0]);
    if (path.startsWith('/zones/z/settings/') || path === '/zones/z/bot_management') return reply({});
    const phase = /rulesets\/phases\/(\w+)\/entrypoint/.exec(path)?.[1];
    if (phase) {
      if (method === 'PUT') state.rules[phase] = body.rules;
      return state.rules[phase]
        ? reply({ rules: state.rules[phase] })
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

const env = {
  CF_API_TOKEN: 'secret-token',
  DOMAIN: 'hexhold.example',
  SERVER: 'ubuntu@203.0.113.10',
  ORIGIN_SECRET: 'o'.repeat(64),
};
const makeCsr = () => ({ csr: 'CSR', key: 'KEY' });
const run = (cloudflare, extra = {}) =>
  setUp({ send: cloudflare.send, env: { ...env }, makeCsr, haveCertificate: false, log: () => {}, ...extra });

test('it fills in the bot-check keys and makes the origin certificate', async () => {
  const result = await run(fakeCloudflare());
  assert.equal(result.updates.TURNSTILE_SITE_KEY, 'site');
  assert.equal(result.updates.TURNSTILE_SECRET_KEY, 'hidden');
  assert.match(result.files['origin/origin.pem'], /BEGIN CERTIFICATE/);
  assert.equal(result.files['origin/origin.key'], 'KEY');
  assert.deepEqual(result.failed, []);
});

test('the game and www go through the proxy to the server, and nothing paid is touched', async () => {
  const cloudflare = fakeCloudflare();
  await run(cloudflare);
  const apex = cloudflare.state.dns.find((r) => r.type === 'A' && r.name === 'hexhold.example');
  assert.deepEqual([apex.content, apex.proxied], ['203.0.113.10', true]);
  const www = cloudflare.state.dns.find((r) => r.name === 'www.hexhold.example');
  assert.deepEqual([www.type, www.content, www.proxied], ['CNAME', 'hexhold.example', true]);
  for (const call of cloudflare.calls) assert.doesNotMatch(call.path, /r2|cfd_tunnel|billing|subscriptions/);
});

test('the origin is told the request came through Cloudflare, by a secret header', async () => {
  const cloudflare = fakeCloudflare();
  await run(cloudflare);
  const [rule] = cloudflare.state.rules.http_request_late_transform;
  assert.equal(rule.action_parameters.headers['X-Origin-Secret'].value, env.ORIGIN_SECRET);
  assert.match(rule.expression, /hexhold\.example/);
});

test('parking records from the registrar are replaced, other records are never deleted', async () => {
  const cloudflare = fakeCloudflare({
    dns: [
      { id: 'p1', type: 'A', name: 'hexhold.example', content: '192.0.2.50' },
      { id: 'p2', type: 'AAAA', name: 'hexhold.example', content: '2001:db8::1' },
      { id: 'p3', type: 'CNAME', name: 'www.hexhold.example', content: 'parking.example' },
      { id: 'm1', type: 'MX', name: 'hexhold.example', content: 'route1.mx.cloudflare.net' },
    ],
  });
  await run(cloudflare);
  const names = cloudflare.state.dns.map((r) => `${r.type} ${r.name} ${r.content}`);
  assert.ok(names.includes('MX hexhold.example route1.mx.cloudflare.net'), 'mail record kept');
  assert.ok(names.includes('A hexhold.example 203.0.113.10'));
  assert.ok(
    !names.some((n) => n.includes('192.0.2.50') || n.includes('2001:db8') || n.includes('parking.example')),
  );
  assert.deepEqual(
    cloudflare.calls.filter((c) => c.method === 'DELETE').map((c) => c.path),
    ['/zones/z/dns_records/p2'],
  );
});

test('running it again changes nothing and keeps the certificate it already made', async () => {
  const cloudflare = fakeCloudflare();
  await run(cloudflare);
  const count = cloudflare.state.dns.length;
  const again = await run(cloudflare, { haveCertificate: true });
  assert.equal(cloudflare.state.dns.length, count);
  assert.equal(cloudflare.state.certificates, 1);
  assert.equal(cloudflare.state.widgets.length, 1);
  assert.deepEqual(again.files, {});
});

test('rules made by someone else are kept, and its own are replaced rather than repeated', async () => {
  const mine = { description: 'my own rule', expression: 'true', action: 'log' };
  const cloudflare = fakeCloudflare({ rules: { http_request_firewall_custom: [mine] } });
  await run(cloudflare);
  await run(cloudflare);
  const rules = cloudflare.state.rules.http_request_firewall_custom;
  assert.equal(rules.filter((r) => r.description === 'my own rule').length, 1);
  assert.equal(rules.filter((r) => r.description.startsWith('hexhold:')).length, 1);
});

test('the map and the app files are cached at Cloudflare', async () => {
  const cloudflare = fakeCloudflare();
  await run(cloudflare);
  const [rule] = cloudflare.state.rules.http_request_cache_settings;
  assert.match(rule.expression, /\/world\//);
  assert.equal(rule.action_parameters.cache, true);
});

test('before the nameservers have moved it only says what to do', async () => {
  const cloudflare = fakeCloudflare({ status: 'pending' });
  const result = await run(cloudflare);
  assert.equal(result.waiting, true);
  assert.deepEqual(result.nameServers, ['one.ns.cloudflare.com', 'two.ns.cloudflare.com']);
  assert.ok(!cloudflare.calls.some((c) => c.method !== 'GET'));
});

test('settings files keep their other lines and quote what needs it', () => {
  const changed = setEnv('# note\nA=\nB=keep\n', { A: 'two words', C: 'new' });
  assert.equal(changed, '# note\nA="two words"\nB=keep\nC=new\n');
  assert.deepEqual(readEnv(changed), { A: 'two words', B: 'keep', C: 'new' });
});
