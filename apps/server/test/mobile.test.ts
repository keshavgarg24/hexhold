// What the phone app needs from the server: native connections, version checks and push notifications.
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { type Account, BANNER_COLORS } from '@hexhold/shared';
import { startApp } from '../src/app';
import { loadConfig } from '../src/config';
import { type Db, openEmbedded } from '../src/db/db';
import { Push } from '../src/push/push';
import { isOriginAllowed } from '../src/security/origin';
import { atlas } from './helpers';

const config = loadConfig({
  NODE_ENV: 'test',
  PORT: '0',
  ACCOUNTS_PER_IP_PER_HOUR: '1000',
  API_REQUESTS_PER_IP_PER_MINUTE: '100000',
  MIN_APP_VERSION: '1.2.0',
});
let app: Awaited<ReturnType<typeof startApp>>;
let db: Db;

before(async () => {
  db = await openEmbedded();
  app = await startApp(config, db, { webRoot: null }, atlas);
});
after(() => app.stop());

async function call<T = any>(method: string, path: string, options: { token?: string; body?: unknown } = {}) {
  const response = await fetch(`http://127.0.0.1:${app.port}/api${path}`, {
    method,
    headers: {
      ...(options.body ? { 'Content-Type': 'application/json' } : {}),
      ...(options.token ? { Authorization: `Bearer ${options.token}` } : {}),
    },
    body: options.body ? JSON.stringify(options.body) : undefined,
  });
  const text = await response.text();
  return { status: response.status, body: (text ? JSON.parse(text) : null) as T };
}
const person = async (name: string) =>
  (await call<Account>('POST', '/accounts', { body: { name, color: BANNER_COLORS[0], agreed: true } })).body;

test('a native app, which sends no origin, may connect; a browser from another site may not', () => {
  const production = { development: false, allowed: ['https://holdyour.space'] };
  assert.equal(isOriginAllowed({ origin: undefined, host: 'holdyour.space', ...production }), true);
  assert.equal(
    isOriginAllowed({ origin: 'https://holdyour.space', host: 'holdyour.space', ...production }),
    true,
  );
  assert.equal(
    isOriginAllowed({ origin: 'https://evil.example', host: 'holdyour.space', ...production }),
    false,
  );
  assert.equal(isOriginAllowed({ origin: 'not a url', host: 'x', development: false, allowed: [] }), false);
  // During development any local page, such as the app's web preview, may connect.
  assert.equal(
    isOriginAllowed({
      origin: 'http://localhost:8081',
      host: 'localhost:3001',
      development: true,
      allowed: [],
    }),
    true,
  );
});

test('the server says which API it speaks and the oldest app it still supports', async () => {
  const { status, body } = await call('GET', '/meta');
  assert.equal(status, 200);
  assert.deepEqual(body, { api: 1, minAppVersion: '1.2.0', full: false });
});

test('a phone registers for notifications, once per device, and can stop them', async () => {
  const me = await person('Pushy_1');
  const token = 'ExponentPushToken[abcdefghijklmnopqrstuv]';
  assert.equal(
    (await call('PUT', '/devices', { token: me.token, body: { token, platform: 'ios' } })).status,
    204,
  );
  assert.equal(
    (await call('PUT', '/devices', { token: me.token, body: { token, platform: 'ios' } })).status,
    204,
  );
  assert.equal(Number((await db.query<{ n: number }>('SELECT count(*) AS n FROM push_devices'))[0]?.n), 1);
  assert.equal(
    (await call('PUT', '/devices', { token: me.token, body: { token: 'nonsense', platform: 'ios' } })).status,
    400,
  );
  assert.equal((await call('PUT', '/devices', { body: { token, platform: 'ios' } })).status, 401);
  assert.equal((await call('DELETE', '/devices', { token: me.token, body: { token } })).status, 204);
  assert.equal(Number((await db.query<{ n: number }>('SELECT count(*) AS n FROM push_devices'))[0]?.n), 0);
});

test('a device belongs to whoever signed in on it last', async () => {
  const first = await person('Pushy_2');
  const second = await person('Pushy_3');
  const token = 'ExponentPushToken[sharedphonetoken000000]';
  await call('PUT', '/devices', { token: first.token, body: { token, platform: 'android' } });
  await call('PUT', '/devices', { token: second.token, body: { token, platform: 'android' } });
  const rows = await db.query<{ account_id: string }>(
    'SELECT account_id FROM push_devices WHERE token = $1',
    [token],
  );
  assert.equal(rows.length, 1);
  const owner = JSON.parse(Buffer.from(second.token.split('.')[1] as string, 'base64url').toString()).sub;
  assert.equal(rows[0]?.account_id, owner);
});

test('sending a push posts to Expo, shows nothing private, and forgets devices Expo says are gone', async () => {
  const me = await person('Pushy_4');
  const id = JSON.parse(Buffer.from(me.token.split('.')[1] as string, 'base64url').toString()).sub;
  const good = 'ExponentPushToken[goodgoodgoodgoodgood00]';
  const gone = 'ExponentPushToken[gonegonegonegonegone00]';
  await call('PUT', '/devices', { token: me.token, body: { token: good, platform: 'ios' } });
  await call('PUT', '/devices', { token: me.token, body: { token: gone, platform: 'ios' } });
  const sent: any[] = [];
  const fake = (async (_url: string, init: RequestInit) => {
    const messages = JSON.parse(String(init.body));
    sent.push(...messages);
    return new Response(
      JSON.stringify({
        data: messages.map((m: any) =>
          m.to === gone ? { status: 'error', details: { error: 'DeviceNotRegistered' } } : { status: 'ok' },
        ),
      }),
      { status: 200 },
    );
  }) as unknown as typeof fetch;
  const push = new Push(db, fake);
  await push.toAccount(id, {
    title: 'Still focusing?',
    body: 'Tap to answer.',
    data: { kind: 'checkin' },
    channel: 'presence',
    ttl: 120,
  });
  assert.deepEqual(sent.map((m) => m.to).sort(), [gone, good].sort());
  assert.equal(sent[0].title, 'Still focusing?');
  assert.equal(sent[0].priority, 'high');
  assert.equal(sent[0].channelId, 'presence');
  assert.equal(sent[0].ttl, 120);
  assert.equal(sent[0].interruptionLevel, 'time-sensitive');
  const left = await db.query<{ token: string }>('SELECT token FROM push_devices WHERE account_id = $1', [
    id,
  ]);
  assert.deepEqual(
    left.map((r) => r.token),
    [good],
  );
});

test('an unreachable push service never breaks the game', async () => {
  const me = await person('Pushy_5');
  const id = JSON.parse(Buffer.from(me.token.split('.')[1] as string, 'base64url').toString()).sub;
  await call('PUT', '/devices', {
    token: me.token,
    body: { token: 'ExponentPushToken[downdowndowndowndown00]', platform: 'ios' },
  });
  const broken = (async () => {
    throw new Error('network down');
  }) as unknown as typeof fetch;
  await new Push(db, broken).toAccount(id, { title: 't', body: 'b' });
});

test('replacing the recovery key signs out every device, so their notifications stop too', async () => {
  const me = await person('Pushy_6');
  const id = JSON.parse(Buffer.from(me.token.split('.')[1] as string, 'base64url').toString()).sub;
  await call('PUT', '/devices', {
    token: me.token,
    body: { token: 'ExponentPushToken[rotatedrotatedrotated0]', platform: 'ios' },
  });
  assert.equal(
    Number(
      (await db.query<{ n: number }>('SELECT count(*) AS n FROM push_devices WHERE account_id = $1', [id]))[0]
        ?.n,
    ),
    1,
  );
  assert.equal((await call('POST', '/me/recovery-key', { token: me.token })).status, 200);
  assert.equal(
    Number(
      (await db.query<{ n: number }>('SELECT count(*) AS n FROM push_devices WHERE account_id = $1', [id]))[0]
        ?.n,
    ),
    0,
  );
});
