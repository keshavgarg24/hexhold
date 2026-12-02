import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import {
  type Account,
  BANNER_COLORS,
  type Conversation,
  type Me,
  PURPOSES,
  type Post,
  type PublicProfile,
  ROOM_PRESETS,
  cellAt,
  chunkOf,
  parseGameId,
  sprintReport,
} from '@hexhold/shared';
import { gridDisk } from 'h3-js';
import { startApp } from '../src/app';
import { loadConfig } from '../src/config';
import { type Db, openEmbedded, openPostgres } from '../src/db/db';
import { PLAINS, Peer, atlas, corridor } from './helpers';

const PG = process.env.TEST_DATABASE_URL;
const config = loadConfig({ NODE_ENV: 'test', PORT: '0', ACCOUNTS_PER_IP_PER_HOUR: '1000' });
const paths = { webRoot: null };
const dataDir = new URL('../.data/test-db', import.meta.url).pathname;

let testDb: Db;
const open = async (): Promise<Db> =>
  (testDb = PG ? await openPostgres(PG, () => {}) : await openEmbedded(dataDir));

let app: Awaited<ReturnType<typeof startApp>>;

before(async () => {
  const { rmSync } = await import('node:fs');
  rmSync(dataDir, { recursive: true, force: true });
  if (PG) {
    const db = await openPostgres(PG, () => {});
    await db.query(
      'TRUNCATE rooms, tasks, focus_sessions, accounts, players, cells, banners, season, season_results, shouts, follows, blocks, posts, messages, reports, support_requests CASCADE',
    );
    await db.close();
  }
  app = await startApp(config, await open(), paths, atlas);
});

after(() => app.stop());

async function api<T = any>(method: string, path: string, options: { token?: string; body?: unknown } = {}) {
  const response = await fetch(`http://127.0.0.1:${app.port}/api${path}`, {
    method,
    headers: {
      ...(options.body ? { 'Content-Type': 'application/json' } : {}),
      ...(options.token ? { Authorization: `Bearer ${options.token}` } : {}),
    },
    body: options.body ? JSON.stringify(options.body) : undefined,
  });
  const text = await response.text();
  return { status: response.status, body: (text ? JSON.parse(text) : null) as T, headers: response.headers };
}

const register = async (name: string) => {
  const result = await api<Account>('POST', '/accounts', {
    body: { name, color: BANNER_COLORS[0], agreed: true },
  });
  assert.equal(result.status, 201, JSON.stringify(result.body));
  return result.body;
};

/** Makes the running session's next presence check fall due this instant. */
function bringCheckForward(token: string) {
  const id = JSON.parse(Buffer.from(token.split('.')[1] as string, 'base64url').toString()).sub as string;
  const session = (app.focus as any).running.get(id);
  session.checks[0].due = Date.now() - 1000;
}

let ana: Account;
let bo: Account;
const path = corridor(PLAINS, 9);
/** The capital, then three cells that lead out of the ring it starts with. */
const line = [path[0], path[5], path[6], path[7]] as [string, string, string, string];
const START = 61;
const lineChunks = [...new Set(path.flatMap((c) => gridDisk(c, 5)).map(chunkOf))];

test('names and game IDs are unique, and the recovery key signs back in', async () => {
  ana = await register('Ana_Maps');
  bo = await register('Bo_Sails');
  assert.equal(parseGameId(ana.gameId), ana.gameId);
  assert.notEqual(ana.gameId, bo.gameId);

  for (const clash of ['Ana_Maps', 'ANAMAPS', 'ana_maps']) {
    const result = await api('POST', '/accounts', {
      body: { name: clash, color: BANNER_COLORS[1], agreed: true },
    });
    assert.equal(result.status, 409, clash);
  }
  const same = await Promise.all(
    [1, 2, 3].map(() =>
      api('POST', '/accounts', { body: { name: 'Racer', color: BANNER_COLORS[2], agreed: true } }),
    ),
  );
  assert.deepEqual(same.map((r) => r.status).sort(), [201, 409, 409]);
  assert.equal((await api('GET', '/names/bo_sails')).body.available, false);

  const signedIn = await api('POST', '/sessions', {
    body: { gameId: ana.gameId.toLowerCase(), recoveryKey: ana.recoveryKey.toLowerCase() },
  });
  assert.equal(signedIn.status, 200);
  const wrong = await api('POST', '/sessions', { body: { gameId: ana.gameId, recoveryKey: bo.recoveryKey } });
  assert.equal(wrong.status, 401);

  const rotated = await api<Account>('POST', '/me/recovery-key', { token: bo.token });
  assert.equal((await api('GET', '/me', { token: bo.token })).status, 401, 'old session ends');
  bo = rotated.body;
  assert.equal((await api('GET', '/me', { token: bo.token })).status, 200);
});

test('moves reach only the players looking at that part of the world', async () => {
  const anaPeer = await Peer.open(app.port, ana.token);
  await anaPeer.next('welcome');
  const near = await Peer.open(app.port);
  const far = await Peer.open(app.port);
  near.send({ type: 'watch', chunks: lineChunks });
  far.send({ type: 'watch', chunks: [chunkOf(cellAt(-25, 134))] });
  // Nothing is held yet, so each hears one note that everything it watches is empty.
  assert.equal((await near.next('empty')).chunks.length, lineChunks.length);
  await far.next('empty');

  anaPeer.send({ type: 'watch', chunks: lineChunks });
  anaPeer.send({ type: 'move', cell: line[0] as string });
  const seen = await near.next('cells');
  assert.equal(seen.changes[0]?.cell, line[0]);
  assert.equal(seen.players[0]?.name, 'Ana_Maps');
  assert.equal(seen.action?.kind, 'found');
  const startCells = (await anaPeer.next('self', (m) => m.self.stats.cells > 0)).self.stats.cells;
  assert.equal(startCells, START, 'a capital starts with the land around it');

  anaPeer.send({ type: 'move', cell: line[1] as string });
  anaPeer.send({ type: 'move', cell: line[2] as string });
  await near.next('cells', (m) => m.changes.some((c) => c.cell === line[2]));
  const network = await anaPeer.next('network', (m) => m.network.supply[3] === START + 2);
  assert.equal(network.network.supply[0], 0);
  assert.ok(!far.inbox.some((m) => m.type === 'cells'));

  anaPeer.send({ type: 'move', cell: cellAt(23.5, 12) });
  assert.match((await anaPeer.next('error')).message, /borders|coast/);
  near.send({ type: 'move', cell: line[3] });
  assert.equal((await near.next('error')).code, 'unauthorized');
  for (const peer of [anaPeer, near, far]) peer.close();
});

test('the world survives a restart', async () => {
  await app.stop();
  app = await startApp(config, await open(), paths, atlas);
  const peer = await Peer.open(app.port, ana.token);
  const welcome = await peer.next('welcome');
  assert.equal(welcome.self.stats.cells, START + 2);
  assert.equal(welcome.player.capital, line[0]);
  peer.send({ type: 'watch', chunks: lineChunks });
  // Areas holding land arrive one message each; any empty ones are listed together.
  await new Promise((r) => setTimeout(r, 500));
  const restored = peer.inbox.flatMap((m) => (m.type === 'chunk' ? m.cells : []));
  const covered = peer.inbox.reduce(
    (sum, m) => sum + (m.type === 'chunk' ? 1 : m.type === 'empty' ? m.chunks.length : 0),
    0,
  );
  assert.equal(covered, lineChunks.length);
  assert.equal(restored.length, START + 2);
  for (const cell of line.slice(0, 3)) assert.ok(restored.some((c) => c.cell === cell));
  peer.close();
});

test('profiles accept real links and refuse unsafe ones', async () => {
  const base = (await api<Me>('GET', '/me', { token: ana.token })).body.profile;
  const unsafe = await api('PUT', '/me/profile', {
    token: ana.token,
    body: { ...base, socials: { website: 'javascript:alert(1)' } },
  });
  assert.equal(unsafe.status, 400);

  const saved = await api<Me>('PUT', '/me/profile', {
    token: ana.token,
    body: {
      ...base,
      motto: 'Maps first',
      about: 'I draw rivers.\n\n\n\nAnd mountains.',
      timeZone: 'Asia/Kolkata',
      lookingFor: ['allies'],
      socials: {
        x: 'https://x.com/ana_maps',
        github: '@ana-maps',
        website: 'ana.example.com',
        discord: 'ana.maps',
      },
    },
  });
  assert.equal(saved.status, 200, JSON.stringify(saved.body));
  const seen = await api<PublicProfile>('GET', `/players/${ana.gameId}`, { token: bo.token });
  assert.deepEqual(seen.body.profile.socials, {
    x: 'ana_maps',
    github: 'ana-maps',
    website: 'https://ana.example.com/',
    discord: 'ana.maps',
  });
  assert.equal(seen.body.profile.about, 'I draw rivers.\n\nAnd mountains.');
  assert.equal(seen.body.stats.cells, START + 2);
  assert.ok(!('messagePolicy' in seen.body.profile));
  assert.equal(seen.headers.get('x-content-type-options'), 'nosniff');

  const found = await api('GET', '/players?q=ana');
  assert.equal(found.body[0].gameId, ana.gameId);
  const byId = await api('GET', `/players?q=${ana.gameId}`);
  assert.equal(byId.body[0].name, 'Ana_Maps');
});

test('follows, posts, messages and blocking', async () => {
  const anaPeer = await Peer.open(app.port, ana.token);
  await anaPeer.next('welcome');
  assert.equal((await api('PUT', `/follows/${ana.gameId}`, { token: bo.token })).status, 204);
  assert.match((await anaPeer.next('notice')).text, /Bo_Sails/);

  await api('POST', '/me/posts', { token: ana.token, body: { body: 'Heading north.' } });
  const feed = await api<Post[]>('GET', '/feed', { token: bo.token });
  assert.equal(feed.body[0]?.body, 'Heading north.');

  const sent = await api('POST', `/messages/${ana.gameId}`, { token: bo.token, body: { body: 'Truce?' } });
  assert.equal(sent.status, 201);
  assert.equal((await anaPeer.next('direct')).message.body, 'Truce?');
  const inbox = await api<Conversation[]>('GET', '/conversations', { token: ana.token });
  assert.equal(inbox.body[0]?.unread, 1);
  await api('GET', `/messages/${bo.gameId}`, { token: ana.token });
  assert.equal((await api<Conversation[]>('GET', '/conversations', { token: ana.token })).body[0]?.unread, 0);

  const me = (await api<Me>('GET', '/me', { token: ana.token })).body;
  await api('PUT', '/me/profile', { token: ana.token, body: { ...me.profile, messagePolicy: 'following' } });
  const refused = await api('POST', `/messages/${ana.gameId}`, { token: bo.token, body: { body: 'Again' } });
  assert.equal(refused.status, 403);

  await api('PUT', `/blocks/${bo.gameId}`, { token: ana.token });
  assert.equal((await api('PUT', `/follows/${ana.gameId}`, { token: bo.token })).status, 403);
  assert.equal((await api<Post[]>('GET', '/feed', { token: bo.token })).body.length, 0);
  assert.equal((await api<Conversation[]>('GET', '/conversations', { token: bo.token })).body.length, 0);
  assert.equal(
    (await api<PublicProfile>('GET', `/players/${ana.gameId}`, { token: bo.token })).body.posts.length,
    0,
  );

  const report = await api('POST', `/reports/${bo.gameId}`, {
    token: ana.token,
    body: { reason: 'spam', detail: 'x' },
  });
  assert.equal(report.status, 204);
  assert.equal((await api('GET', '/follows', { token: ana.token })).body.blocked[0].gameId, bo.gameId);
  assert.equal((await api('GET', '/feed')).status, 401);
  anaPeer.close();
});

test('banners, discoveries and Landfall work over the live connection', async () => {
  const cai = await register('Cai_North');
  const anaPeer = await Peer.open(app.port, ana.token);
  const caiPeer = await Peer.open(app.port, cai.token);
  await anaPeer.next('welcome');
  await caiPeer.next('welcome');

  anaPeer.send({ type: 'banner.create', name: 'Cartographers' });
  const raised = await anaPeer.next('banner', (m) => !!m.banner);
  assert.match(raised.banner?.code ?? '', /^[A-Z0-9]{6}$/);

  caiPeer.send({ type: 'landfall', invite: raised.banner?.code });
  const options = (await caiPeer.next('landfall')).options;
  assert.equal(options.length, 3);
  assert.ok(
    options[0]?.reasons.some((r) => /friend/.test(r)),
    options[0]?.reasons.join(),
  );

  caiPeer.send({ type: 'banner.join', code: raised.banner?.code as string });
  const joined = await caiPeer.next('banner', (m) => m.banner?.members.length === 2);
  assert.ok(joined.banner?.members.some((m) => m.name === 'Ana_Maps'));
  caiPeer.send({ type: 'move', cell: options[0]?.cell as string });
  await caiPeer.next('cells', (m) => m.action?.kind === 'found');
  // The banner has its own chat channel, heard by whoever has it open.
  const team = `team:world:${raised.banner?.id}`;
  anaPeer.send({ type: 'chat.open', channels: [team] });
  await new Promise((r) => setTimeout(r, 200));
  await api('POST', `/chat/messages?channel=${team}`, { token: cai.token, body: { body: 'Hello banner' } });
  assert.equal((await anaPeer.next('chat.message')).message.body, 'Hello banner');
  // Leaving the banner stops its chat at once, even on a connection that was listening.
  anaPeer.send({ type: 'banner.leave' });
  await anaPeer.next('banner', (m) => !m.banner);
  anaPeer.forget();
  await api('POST', `/chat/messages?channel=${team}`, { token: cai.token, body: { body: 'After you left' } });
  await new Promise((r) => setTimeout(r, 300));
  assert.ok(!anaPeer.inbox.some((m) => m.type === 'chat.message' && m.message.body === 'After you left'));

  caiPeer.send({ type: 'probe', cell: cellAt(0, 0) });
  assert.equal((await caiPeer.next('discovery')).discovery.id, 'null-island');
  assert.equal((await api<Me>('GET', '/me', { token: cai.token })).body.discoveries.length, 1);
  anaPeer.close();
  caiPeer.close();
});

test('bad input and foreign origins are refused', async () => {
  const peer = await Peer.open(app.port);
  peer.socket.send('not json');
  assert.equal((await peer.next('error')).code, 'bad_request');
  peer.send({ type: 'hello', token: 'forged' });
  assert.equal((await peer.next('error')).code, 'session_expired');
  peer.close();

  const { default: WebSocket } = await import('ws');
  const status = await new Promise<number | string>((resolve) => {
    const socket = new WebSocket(`ws://127.0.0.1:${app.port}/ws`, { origin: 'https://evil.example' });
    socket.on('open', () => resolve('opened'));
    socket.on('unexpected-response', (_req, response) => resolve(response.statusCode ?? 0));
    socket.on('error', () => {});
  });
  assert.equal(status, 403);
  assert.equal((await api('POST', '/accounts', { body: { name: 'x', color: 'red' } })).status, 400);
});

test('every explorer wears a figure nobody else can copy', async () => {
  const anaMe = (await api<Me>('GET', '/me', { token: ana.token })).body;
  const boMe = (await api<Me>('GET', '/me', { token: bo.token })).body;
  assert.notDeepEqual(anaMe.avatar, boMe.avatar);
  const copy = await api('PUT', '/me/avatar', { token: bo.token, body: anaMe.avatar });
  assert.equal(copy.status, 409);
  const changed = await api<Me>('PUT', '/me/avatar', {
    token: bo.token,
    body: { ...anaMe.avatar, hat: (anaMe.avatar.hat + 1) % 10 },
  });
  assert.equal(changed.status, 200);
  assert.equal(
    (await api('PUT', '/me/avatar', { token: bo.token, body: { ...anaMe.avatar, figure: 999 } })).status,
    400,
  );

  const emotes = [{ name: 'Map time', eyes: 1, mouth: 1, prop: 13, motion: 3 }];
  assert.equal((await api('PUT', '/me/emotes', { token: bo.token, body: { emotes } })).status, 200);
  assert.deepEqual((await api<PublicProfile>('GET', `/players/${bo.gameId}`)).body.emotes, emotes);
});

test('focus sessions lock the map and pay only for time that really passed', async () => {
  const dee = await register('Dee_Focus');
  const peer = await Peer.open(app.port, dee.token);
  await peer.next('welcome');
  const task = await api('POST', '/tasks', { token: dee.token, body: { title: 'Write chapter two' } });
  assert.equal(task.status, 201);

  const body = {
    minutes: 25,
    goal: 'Draft the outline',
    taskId: task.body.id,
    shareGoal: false,
    roomId: 'world',
  };
  assert.equal((await api('POST', '/focus', { token: dee.token, body })).status, 201);
  assert.equal((await api('POST', '/focus', { token: dee.token, body })).status, 409);
  const peers = await peer.next('focus', (m) => m.peers.length > 0);
  assert.equal(peers.peers[0]?.goal, null, 'a private goal is not shared');
  peer.send({ type: 'move', cell: cellAt(48.1, 11.5) });
  assert.equal((await peer.next('error')).code, 'focusing');

  const early = await api('POST', '/focus/finish', { token: dee.token, body: { reached: 'yes' } });
  assert.equal(early.body.status, 'abandoned');
  assert.equal(early.body.supplies, 0, 'claiming success early earns nothing');

  await api('POST', '/focus', { token: dee.token, body });
  // The presence check is brought forward to now, and answered.
  assert.equal(
    (await api('POST', '/focus/checkin', { token: dee.token })).body.accepted,
    false,
    'nothing to answer yet',
  );
  bringCheckForward(dee.token);
  assert.equal((await api('POST', '/focus/checkin', { token: dee.token })).body.accepted, true);
  await testDb.query("UPDATE focus_sessions SET started_at = started_at - 1560000 WHERE status = 'running'");
  const twice = await Promise.all(
    [1, 2].map(() => api('POST', '/focus/finish', { token: dee.token, body: { reached: 'yes' } })),
  );
  assert.deepEqual(twice.map((r) => r.status).sort(), [200, 409], 'a session is paid once');
  const done = twice.find((r) => r.status === 200)?.body;
  assert.equal(done.status, 'completed');
  assert.equal(done.supplies, 500);
  assert.equal(done.level, 'verified');
  assert.equal(done.verified, 25);
  const self = await peer.next('self', (m) => m.self.supplies === 500);
  assert.ok(self.self.xp >= 100);

  const overview = await api('GET', '/focus', { token: dee.token });
  assert.equal(overview.body.stats.todayMinutes, 25);
  assert.equal(overview.body.stats.streak, 1);
  assert.equal(overview.body.tasks[0].focusMinutes, 25);
  const ticked = await api('PATCH', `/tasks/${task.body.id}`, { token: dee.token, body: { done: true } });
  assert.ok(ticked.body.doneAt, JSON.stringify(ticked.body));
  assert.equal(
    (await api('PATCH', `/tasks/${task.body.id}`, { token: bo.token, body: { done: false } })).status,
    404,
  );
  peer.close();
});

test('custom rooms keep their own map, rules and members', async () => {
  const eve = await register('Eve_Rooms');
  const fin = await register('Fin_Guest');
  const room = await api('POST', '/rooms', {
    token: eve.token,
    body: {
      name: 'Island match',
      description: 'Friends only',
      visibility: 'private',
      map: {
        base: {
          kind: 'generated',
          seed: 42,
          radiusKm: 20,
          water: 35,
          mountains: 30,
          forests: 50,
          dryness: 40,
        },
        edits: [],
      },
      rules: ROOM_PRESETS[1]?.rules,
    },
  });
  assert.equal(room.status, 201, JSON.stringify(room.body));
  assert.match(room.body.code, /^[A-Z0-9]{8}$/);
  assert.equal(
    (await api('GET', `/rooms/${room.body.id}`, { token: fin.token })).status,
    404,
    'private rooms are hidden',
  );

  const intruder = await Peer.open(app.port, undefined, room.body.id);
  intruder.send({ type: 'hello', token: fin.token });
  assert.equal((await intruder.next('error')).code, 'no_room');
  assert.ok(
    !intruder.inbox.some((m) => m.type === 'hello' || m.type === 'chunk'),
    'nothing leaks to outsiders',
  );
  intruder.close();

  const joined = await api('POST', '/rooms/join', { token: fin.token, body: { code: room.body.code } });
  assert.equal(joined.body.members, 2);

  const guest = await Peer.open(app.port, fin.token, room.body.id);
  const hello = await guest.next('hello');
  assert.equal(hello.room.rules.baseEnergy, ROOM_PRESETS[1]?.rules.energyMax);
  assert.equal((await guest.next('welcome')).self.energy.value, ROOM_PRESETS[1]?.rules.energyMax);
  guest.send({ type: 'landfall' });
  const start = (await guest.next('landfall')).options[0]?.cell as string;
  assert.ok(start, 'a generated map offers a start');
  guest.send({ type: 'move', cell: start });
  await guest.next('cells', (m) => m.action?.kind === 'found');
  guest.send({ type: 'move', cell: PLAINS });
  assert.match((await guest.next('error')).message, /water/, 'the real Earth is not on this map');

  const repaint = await api('PUT', `/rooms/${room.body.id}/map`, { token: eve.token, body: { edits: [] } });
  assert.equal(repaint.status, 409, 'the map is fixed while land is held');

  await new Promise((r) => setTimeout(r, 900));
  guest.close();
  await new Promise((r) => setTimeout(r, 200));
  await app.rooms.unloadIdle(Date.now() + 1000, 0);
  assert.equal(app.rooms.peek(room.body.id), undefined);
  const back = await Peer.open(app.port, fin.token, room.body.id);
  assert.ok((await back.next('welcome')).self.stats.cells >= 1);

  assert.equal((await api('DELETE', `/rooms/${room.body.id}`, { token: fin.token })).status, 404);
  assert.equal((await api('DELETE', `/rooms/${room.body.id}`, { token: eve.token })).status, 204);
  assert.equal((await back.next('error')).code, 'no_room');
  assert.equal((await api('GET', '/rooms', { token: fin.token })).body.mine.length, 0);
});

test('territory heat is public for the world and private for rooms', async () => {
  const heat = await api<[string, number, string, number, number][]>('GET', '/rooms/world/heat');
  assert.equal(heat.status, 200);
  assert.ok(heat.body.reduce((sum, row) => sum + row[1], 0) > 0);
  assert.match(heat.headers.get('cache-control') ?? '', /max-age=5/);

  const gus = await register('Gus_Heat');
  const room = await api('POST', '/rooms', {
    token: gus.token,
    body: {
      name: 'Quiet room',
      description: '',
      visibility: 'private',
      map: { base: { kind: 'earth' }, edits: [] },
      rules: ROOM_PRESETS[0]?.rules,
    },
  });
  assert.equal((await api('GET', `/rooms/${room.body.id}/heat`, { token: gus.token })).status, 200);
  assert.equal((await api('GET', `/rooms/${room.body.id}/heat`, { token: ana.token })).status, 404);
  assert.equal((await api('GET', `/rooms/${room.body.id}/heat`)).status, 404);
});

test('moving the capital works over the live connection, once a day', async () => {
  const hal = await register('Hal_Mover');
  const peer = await Peer.open(app.port, hal.token);
  await peer.next('welcome');
  peer.send({ type: 'move', cell: cellAt(52.2, 21.0) });
  await peer.next('cells', (m) => m.action?.kind === 'found');
  peer.send({ type: 'resettle', cell: cellAt(50.06, 19.94) });
  const moved = await peer.next(
    'cells',
    (m) => m.removed.length > 0 || m.changes.some((c) => c.cell === cellAt(50.06, 19.94)),
  );
  assert.ok(moved);
  await peer.next('player', (m) => m.player.capital === cellAt(50.06, 19.94));
  peer.send({ type: 'resettle', cell: cellAt(52.2, 21.0) });
  assert.match((await peer.next('error')).message, /again in/);
  peer.close();
});

test('a team sprint has one timer, a goal each, and ends as a report', async () => {
  const ivy = await register('Ivy_Lead');
  const jon = await register('Jon_Dev');
  const outsider = await register('Kim_Out');
  const made = await api('POST', '/rooms', {
    token: ivy.token,
    body: {
      name: 'Platform team',
      description: '',
      visibility: 'private',
      purpose: 'coding',
      map: { base: { kind: 'earth' }, edits: [] },
      rules: PURPOSES.coding.rules,
    },
  });
  assert.equal(made.status, 201, JSON.stringify(made.body));
  assert.equal(made.body.purpose, 'coding');
  await api('POST', '/rooms/join', { token: jon.token, body: { code: made.body.code } });
  const path = `/rooms/${made.body.id}/sprint`;

  assert.equal(
    (await api('POST', '/rooms/world/sprint', { token: ivy.token, body: { title: 'x', minutes: 25 } }))
      .status,
    400,
  );
  assert.equal((await api('GET', path, { token: outsider.token })).status, 404);

  const peer = await Peer.open(app.port, jon.token, made.body.id);
  await peer.next('welcome');
  const both = await Promise.all(
    [ivy, jon].map((who) =>
      api('POST', path, { token: who.token, body: { title: 'Sprint 12', minutes: 50 } }),
    ),
  );
  assert.deepEqual(both.map((r) => r.status).sort(), [201, 409], 'only one sprint at a time');
  await peer.next('sprint');

  const ivyJoin = await api('POST', `${path}/join`, {
    token: ivy.token,
    body: { goal: 'Ship the login fix', taskId: null },
  });
  assert.equal(ivyJoin.body.minutes, 50);
  await api('POST', `${path}/join`, {
    token: jon.token,
    body: { goal: 'Write the migration', taskId: null },
  });
  let board = (await api('GET', path, { token: jon.token })).body;
  assert.deepEqual(board.current.members.map((m: { goal: string }) => m.goal).sort(), [
    'Ship the login fix',
    'Write the migration',
  ]);

  await testDb.query(
    "UPDATE focus_sessions SET started_at = started_at - 3100000 WHERE status = 'running' AND sprint_id IS NOT NULL",
  );
  assert.equal(
    (await api('POST', '/focus/finish', { token: ivy.token, body: { reached: 'yes' } })).body.status,
    'completed',
  );
  await api('POST', '/focus/finish', { token: jon.token, body: { reached: 'partly' } });
  const host = board.current.host.gameId === ivy.gameId ? ivy : jon;
  const other = host === ivy ? jon : ivy;
  if (other !== ivy) assert.equal((await api('POST', `${path}/end`, { token: other.token })).status, 403);
  board = (await api('POST', `${path}/end`, { token: ivy.token })).body;
  assert.equal(board.current, null);
  const report = sprintReport(board.past[0]);
  assert.match(report, /1 of 2 reached their goal\. 100 focused minutes/);
  assert.match(report, /Ivy_Lead: Ship the login fix \[done; 50 min, self-reported\]/);
  peer.close();
});

test('a shared address can load map files freely while data requests stay limited', async () => {
  const { mkdtempSync, rmSync, writeFileSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const webRoot = mkdtempSync(join(tmpdir(), 'hexhold-web-'));
  writeFileSync(join(webRoot, 'tile.txt'), 'map');
  const limited = loadConfig({ NODE_ENV: 'test', PORT: '0', API_REQUESTS_PER_IP_PER_MINUTE: '3' });
  const second = await startApp(limited, await openEmbedded(), { webRoot }, atlas);
  try {
    const status = async (path: string) => (await fetch(`http://127.0.0.1:${second.port}${path}`)).status;
    for (let i = 0; i < 12; i++) assert.equal(await status('/tile.txt'), 200);
    const calls: number[] = [];
    for (let i = 0; i < 5; i++) calls.push(await status('/api/me'));
    assert.deepEqual(calls, [401, 401, 401, 429, 429]);
  } finally {
    await second.stop();
    rmSync(webRoot, { recursive: true, force: true });
  }
});
