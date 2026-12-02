// Reports sent when the server is full, an account's own data, deleting it, and the operator's tools.
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { type Account, BANNER_COLORS, PURPOSES, TERMS_VERSION } from '@hexhold/shared';
import { startApp } from '../src/app';
import { loadConfig } from '../src/config';
import { type Db, openEmbedded, openPostgres } from '../src/db/db';
import { Peer, atlas } from './helpers';

const OPS = 'ops-token-for-tests-only-0123456789';
const config = loadConfig({
  NODE_ENV: 'test',
  PORT: '0',
  ACCOUNTS_PER_IP_PER_HOUR: '1000',
  API_REQUESTS_PER_IP_PER_MINUTE: '100000',
  OPS_TOKEN: OPS,
  CLIENT_IP_HEADER: 'cf-connecting-ip',
});
let app: Awaited<ReturnType<typeof startApp>>;
let db: Db;

// A second, empty PostgreSQL database; test files run side by side and cannot share one.
const PG = process.env.TEST_PRIVACY_DATABASE_URL;

before(async () => {
  db = PG ? await openPostgres(PG, () => {}) : await openEmbedded();
  app = await startApp(config, db, { webRoot: null }, atlas);
});
after(() => app.stop());

async function call<T = any>(
  method: string,
  path: string,
  options: { token?: string; body?: unknown; headers?: Record<string, string> } = {},
) {
  const response = await fetch(`http://127.0.0.1:${app.port}/api${path}`, {
    method,
    headers: {
      ...(options.body ? { 'Content-Type': 'application/json' } : {}),
      ...(options.token ? { Authorization: `Bearer ${options.token}` } : {}),
      ...options.headers,
    },
    body: options.body ? JSON.stringify(options.body) : undefined,
  });
  const text = await response.text();
  return { status: response.status, body: (text ? JSON.parse(text) : null) as T };
}

let counter = 0;
const person = async (stem: string) => {
  const result = await call<Account>('POST', '/accounts', {
    body: { name: `${stem}_${++counter}`, color: BANNER_COLORS[0], agreed: true },
  });
  assert.equal(result.status, 201, JSON.stringify(result.body));
  return result.body;
};
const idOf = (who: Account) =>
  JSON.parse(Buffer.from(who.token.split('.')[1] as string, 'base64url').toString()).sub as string;
const count = async (sql: string, params: unknown[]) =>
  Number((await db.query<{ n: number }>(`SELECT count(*) AS n FROM ${sql}`, params))[0]?.n);

const report = {
  reason: 'server_full',
  email: 'Waiting.Person@Example.com',
  message: 'I could not get in.',
  consent: true,
  context: { cause: 'connection_refused', page: '/' },
};

test('creating an account needs agreement to the terms, and records it with a time', async () => {
  const refused = await call('POST', '/accounts', { body: { name: 'NoAgree_x', color: BANNER_COLORS[0] } });
  assert.equal(refused.status, 400);
  const who = await person('Agree');
  const [row] = await db.query<{ terms_version: string; terms_agreed_at: Date | null }>(
    'SELECT terms_version, terms_agreed_at FROM accounts WHERE id = $1',
    [idOf(who)],
  );
  assert.equal(row?.terms_version, TERMS_VERSION);
  assert.ok(row?.terms_agreed_at);
});

test('the status says whether a newcomer can get in', async () => {
  assert.deepEqual((await call('GET', '/status')).body, { full: false });
});

test('a report is saved with its email, circumstances and times', async () => {
  assert.equal((await call('POST', '/support', { body: report })).status, 201);
  const [row] = await db.query<Record<string, any>>('SELECT * FROM support_requests');
  assert.ok(row);
  assert.equal(row.email, 'waiting.person@example.com');
  assert.equal(row.reason, 'server_full');
  assert.equal(row.message, 'I could not get in.');
  assert.equal(row.status, 'open');
  assert.equal(row.context.cause, 'connection_refused');
  assert.equal(row.context.load, 'normal');
  assert.equal(typeof row.context.connections, 'number');
  assert.ok(row.created_at instanceof Date && Math.abs(Date.now() - row.created_at.getTime()) < 60_000);
  assert.doesNotMatch(JSON.stringify(row), /127\.0\.0\.1/, 'no raw address is kept');
});

test('a report needs a real email and consent, and one address cannot flood the table', async () => {
  for (const bad of [{ email: 'nope' }, { consent: false }, { message: 'x'.repeat(2001) }]) {
    assert.equal((await call('POST', '/support', { body: { ...report, ...bad } })).status, 400);
  }
  const statuses = [];
  for (let i = 0; i < 6; i++) {
    statuses.push(
      (await call('POST', '/support', { body: { ...report, email: 'again@example.com' } })).status,
    );
  }
  assert.ok(statuses.includes(429));
});

test('a player can take their data with them, without secrets in it', async () => {
  const who = await person('Export');
  await call('POST', '/tasks', { token: who.token, body: { title: 'Read a chapter', estimate: 1 } });
  const { status, body } = await call('GET', '/me/export', { token: who.token });
  assert.equal(status, 200);
  assert.equal(body.account.gameId, who.gameId);
  assert.equal(body.tasks[0].title, 'Read a chapter');
  assert.doesNotMatch(JSON.stringify(body), /recovery_hash|recoveryHash|token_version/);
});

test('deleting an account needs its key, then removes it everywhere', async () => {
  const who = await person('Leaver');
  const friend = await person('Stayer');
  const id = idOf(who);
  const peer = await Peer.open(app.port, who.token);
  await peer.next('welcome');
  const room = await call('POST', '/rooms', {
    token: who.token,
    body: {
      name: 'Short lived',
      description: '',
      visibility: 'public',
      purpose: 'study',
      map: { base: { kind: 'earth' }, edits: [] },
      rules: PURPOSES.study.rules,
    },
  });
  await call('POST', `/rooms/${room.body.id}/join`, { token: friend.token, body: {} });
  await call('POST', '/chat/messages?channel=lounge:general', {
    token: who.token,
    body: { body: 'goodbye', replyTo: null },
  });
  await call('POST', '/support', { token: who.token, body: { ...report, email: 'leaver@example.com' } });

  const wrong = await call('DELETE', '/me', {
    token: who.token,
    body: { recoveryKey: 'AAAA-AAAA-AAAA-AAAA-AAAA' },
  });
  assert.equal(wrong.status, 401);
  assert.equal(
    (await call('DELETE', '/me', { token: who.token, body: { recoveryKey: who.recoveryKey } })).status,
    204,
  );

  assert.equal((await call('GET', '/me', { token: who.token })).status, 401);
  assert.equal((await call('POST', '/sessions', { body: who })).status, 401);
  for (const [table, column] of [
    ['accounts', 'id'],
    ['players', 'id'],
    ['chat_messages', 'author_id'],
    ['support_requests', 'account_id'],
    ['rooms', 'owner_id'],
  ]) {
    assert.equal(await count(`${table} WHERE ${column} = $1`, [id]), 0, table);
  }
  assert.equal(await count('support_requests WHERE email = $1', ['leaver@example.com']), 0);
  assert.equal(app.rooms.publicWorld.world.hasPlayer(id), false);
  assert.equal(app.rooms.peek(room.body.id), undefined);
  // The next save must not bring the player back.
  await app.rooms.publicWorld.persister.flush();
  assert.equal(await count('players WHERE id = $1', [id]), 0);
  assert.equal((await call('GET', '/me', { token: friend.token })).status, 200);
});

test('operator tools need their token and refuse anything that came through the public proxy', async () => {
  assert.equal((await call('GET', '/ops/inbox')).status, 404);
  assert.equal((await call('GET', '/ops/inbox', { token: `${OPS}x` })).status, 404);
  const through = await call('GET', '/ops/inbox', {
    token: OPS,
    headers: { 'cf-connecting-ip': '203.0.113.7' },
  });
  assert.equal(through.status, 404);
  const inbox = await call('GET', '/ops/inbox', { token: OPS });
  assert.equal(inbox.status, 200);
  assert.ok(inbox.body.support.length >= 1);
  const first = inbox.body.support[0].id;
  assert.equal((await call('POST', `/ops/support/${first}/close`, { token: OPS })).status, 204);
  const [row] = await db.query<{ status: string; closed_at: Date }>(
    'SELECT status, closed_at FROM support_requests WHERE id = $1',
    [first],
  );
  assert.equal(row?.status, 'closed');
  assert.ok(row?.closed_at);
});

test('the operator can remove a message and suspend and restore an account', async () => {
  const bad = await person('Rude');
  const witness = await person('Witness');
  const sent = await call('POST', '/chat/messages?channel=lounge:general', {
    token: bad.token,
    body: { body: 'something nasty', replyTo: null },
  });
  await call('POST', `/chat/messages/${sent.body.id}/report`, {
    token: witness.token,
    body: { reason: 'abuse' },
  });
  const inbox = await call('GET', '/ops/inbox', { token: OPS });
  assert.equal(inbox.body.chatReports[0].body, 'something nasty');

  assert.equal((await call('POST', `/ops/messages/${sent.body.id}/remove`, { token: OPS })).status, 204);
  const page = await call('GET', '/chat/messages?channel=lounge:general', { token: witness.token });
  assert.doesNotMatch(JSON.stringify(page.body), /something nasty/);

  const suspend = await call('POST', `/ops/players/${bad.gameId}/suspend`, {
    token: OPS,
    body: { reason: 'abuse in chat' },
  });
  assert.equal(suspend.status, 204);
  assert.equal((await call('GET', '/me', { token: bad.token })).status, 401);
  assert.equal((await call('POST', '/sessions', { body: bad })).status, 403);

  assert.equal((await call('POST', `/ops/players/${bad.gameId}/restore`, { token: OPS })).status, 204);
  assert.equal((await call('POST', '/sessions', { body: bad })).status, 200);
});

test('old closed and forgotten reports are thrown away', async () => {
  await db.query("UPDATE support_requests SET created_at = now() - interval '200 days'");
  await app.support.prune();
  assert.equal(await count('support_requests WHERE $1::int = 1', [1]), 0);
});

// Compose passes every listed setting, so an unused one arrives as an empty string.
test('optional settings left blank are treated as not set', () => {
  const blank = loadConfig({ METRICS_TOKEN: '', OPS_TOKEN: '', DATABASE_URL: '', SIGNUP_WORK_BITS: '' });
  assert.equal(blank.METRICS_TOKEN, undefined);
  assert.equal(blank.OPS_TOKEN, undefined);
  assert.equal(blank.DATABASE_URL, undefined);
  assert.equal(blank.SIGNUP_WORK_BITS, undefined);
});

test('suspending an account stops its phone notifications', async () => {
  const bad = await person('Pushed');
  await call('PUT', '/devices', {
    token: bad.token,
    body: { token: 'ExponentPushToken[suspendedsuspended00000]', platform: 'ios' },
  });
  const devices = () => count('push_devices WHERE account_id = $1', [idOf(bad)]);
  assert.equal(await devices(), 1);
  await call('POST', `/ops/players/${bad.gameId}/suspend`, { token: OPS, body: { reason: 'abuse' } });
  assert.equal(await devices(), 0);
});
