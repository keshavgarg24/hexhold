// Chat, room management, accountability and the defences, each end to end.
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import {
  type Account,
  BANNER_COLORS,
  CHAT_HIDE_AFTER_REPORTS,
  type ChatPage,
  PURPOSES,
  type RoomAdmin,
  payShare,
  planChecks,
  trustScore,
} from '@hexhold/shared';
import { securityHeaders, startApp } from '../src/app';
import { loadConfig } from '../src/config';
import { openEmbedded } from '../src/db/db';
import { csvCell } from '../src/rooms/admin';
import { clientAddress, limitKey } from '../src/security/clientIp';
import { turnstile } from '../src/security/turnstile';
import { Peer, atlas } from './helpers';

const config = loadConfig({
  NODE_ENV: 'test',
  PORT: '0',
  ACCOUNTS_PER_IP_PER_HOUR: '1000',
  API_REQUESTS_PER_IP_PER_MINUTE: '100000',
});
let app: Awaited<ReturnType<typeof startApp>>;

before(async () => {
  app = await startApp(config, await openEmbedded(), { webRoot: null }, atlas);
});
after(() => app.stop());

async function api<T = any>(method: string, path: string, who?: Account, body?: unknown) {
  const response = await fetch(`http://127.0.0.1:${app.port}/api${path}`, {
    method,
    headers: {
      ...(body ? { 'Content-Type': 'application/json' } : {}),
      ...(who ? { Authorization: `Bearer ${who.token}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await response.text();
  const json = response.headers.get('content-type')?.includes('json');
  return { status: response.status, body: (json && text ? JSON.parse(text) : text) as T };
}

let counter = 0;
const person = async (stem: string) => {
  const result = await api<Account>('POST', '/accounts', undefined, {
    name: `${stem}_${++counter}`,
    color: BANNER_COLORS[0],
    agreed: true,
  });
  assert.equal(result.status, 201, JSON.stringify(result.body));
  return result.body;
};
const accountId = (who: Account) =>
  JSON.parse(Buffer.from(who.token.split('.')[1] as string, 'base64url').toString()).sub as string;
const post = (who: Account, channel: string, body: string, replyTo: number | null = null) =>
  api('POST', `/chat/messages?channel=${channel}`, who, { body, replyTo });

const makeRoom = async (owner: Account, visibility: 'public' | 'request' | 'private') => {
  const room = await api('POST', '/rooms', owner, {
    name: `Room ${++counter}`,
    description: 'A study room',
    visibility,
    purpose: 'study',
    map: { base: { kind: 'earth' }, edits: [] },
    rules: PURPOSES.study.rules,
  });
  assert.equal(room.status, 201, JSON.stringify(room.body));
  return room.body as { id: string; code: string };
};

test('lounge chat reaches listeners in any room, with replies, reactions, edits and removal', async () => {
  const ada = await person('Ada');
  const ben = await person('Ben');
  const room = await makeRoom(ben, 'private');
  // Ben is playing in his own room, yet still hears the lounge.
  const listener = await Peer.open(app.port, ben.token, room.id);
  await listener.next('welcome');
  listener.send({ type: 'chat.open', channels: ['lounge:general'] });
  await new Promise((r) => setTimeout(r, 250));

  const first = await post(ada, 'lounge:general', 'Hello everyone');
  assert.equal(first.status, 201, JSON.stringify(first.body));
  assert.equal((await listener.next('chat.message')).message.body, 'Hello everyone');

  assert.equal((await post(ada, 'lounge:general', 'Straight again')).status, 429, 'slow mode');
  const reply = await post(
    ben,
    'lounge:general',
    `Welcome @${(await api('GET', '/me', ada)).body.name}`,
    first.body.id,
  );
  assert.equal(reply.body.replyTo.excerpt, 'Hello everyone');

  const reacted = await api('PUT', `/chat/messages/${first.body.id}/reaction`, ben, {
    reaction: '🔥',
    on: true,
  });
  assert.equal(reacted.body.reactions['🔥'].length, 1);
  assert.equal(
    (await api('PATCH', `/chat/messages/${first.body.id}`, ben, { body: 'not mine' })).status,
    403,
  );
  const edited = await api('PATCH', `/chat/messages/${first.body.id}`, ada, { body: 'Hello all' });
  assert.ok(edited.body.editedAt);
  assert.equal((await api('DELETE', `/chat/messages/${first.body.id}`, ben)).status, 403);
  const removed = await api('DELETE', `/chat/messages/${first.body.id}`, ada);
  assert.deepEqual([removed.body.removed, removed.body.body], [true, '']);

  const channels = await api<{ id: string; unread: number }[]>('GET', '/chat/channels', ben);
  assert.ok(channels.body.some((c) => c.id === `room:${room.id}`));
  listener.close();
});

test('spam is held back: new accounts cannot post links, and reports hide a message', async () => {
  const spammer = await person('Spam');
  assert.equal((await post(spammer, 'lounge:help', 'buy now at https://example.com')).status, 400);
  assert.equal((await post(spammer, 'lounge:nowhere', 'hi')).status, 400);
  const sent = await post(spammer, 'lounge:help', 'something rude');
  const readers: Account[] = [];
  for (let i = 0; i < CHAT_HIDE_AFTER_REPORTS; i++) readers.push(await person('Reader'));
  for (const reader of readers) {
    assert.equal(
      (await api('POST', `/chat/messages/${sent.body.id}/report`, reader, { reason: 'abuse' })).status,
      204,
    );
  }
  const page = await api<ChatPage>('GET', '/chat/messages?channel=lounge:help', readers[0]);
  const seen = page.body.messages.find((m) => m.id === sent.body.id);
  assert.deepEqual([seen?.hidden, seen?.body], [true, '']);

  // Someone you blocked disappears from your view.
  const blocker = readers[0]!;
  const spammerId = (await api('GET', '/me', spammer)).body.gameId;
  await api('PUT', `/blocks/${spammerId}`, blocker);
  const after = await api<ChatPage>('GET', '/chat/messages?channel=lounge:help', blocker);
  assert.ok(!after.body.messages.some((m) => m.author.gameId === spammerId));
});

test('public, approval and private rooms let the right people in', async () => {
  const owner = await person('Owner');
  const guest = await person('Guest');
  const open = await makeRoom(owner, 'public');
  const gated = await makeRoom(owner, 'request');
  const hidden = await makeRoom(owner, 'private');

  const found = await api('GET', '/rooms/directory?q=Room', guest);
  const ids = found.body.rooms.map((r: { id: string }) => r.id);
  assert.ok(ids.includes(open.id) && ids.includes(gated.id) && !ids.includes(hidden.id));
  assert.ok(
    found.body.rooms.every((r: { code: string | null }) => r.code === null),
    'codes are never listed',
  );
  assert.equal(
    (await api('GET', '/rooms/directory?q=100%25', guest)).body.rooms.length,
    0,
    'wildcards are literal',
  );

  assert.equal((await api('POST', `/rooms/${open.id}/join`, guest, {})).body.isMember, true);
  assert.equal((await api('POST', `/rooms/${hidden.id}/join`, guest, {})).status, 404);
  const asked = await api('POST', `/rooms/${gated.id}/join`, guest, { note: 'from class 10' });
  assert.deepEqual([asked.body.isMember, asked.body.requested], [false, true]);
  assert.equal((await post(guest, `room:${gated.id}`, 'let me in')).status, 404, 'no chat before approval');

  const guestId = (await api('GET', '/me', guest)).body.gameId;
  assert.equal((await api('GET', `/rooms/${gated.id}/admin`, guest)).status, 404);
  const panel = await api<RoomAdmin>('GET', `/rooms/${gated.id}/admin`, owner);
  assert.equal(panel.body.requests[0]?.note, 'from class 10');
  await api('POST', `/rooms/${gated.id}/admin/members`, owner, { action: 'approve', gameId: guestId });
  assert.equal((await post(guest, `room:${gated.id}`, 'thank you')).status, 201);
});

test('owners and moderators manage a room, each within their role', async () => {
  const owner = await person('Boss');
  const helper = await person('Helper');
  const member = await person('Member');
  const room = await makeRoom(owner, 'private');
  for (const who of [helper, member]) await api('POST', '/rooms/join', who, { code: room.code });
  const idOf = async (who: Account) => (await api('GET', '/me', who)).body.gameId as string;
  const act = async (by: Account, action: string, who: Account) =>
    api('POST', `/rooms/${room.id}/admin/members`, by, { action, gameId: await idOf(who) });

  assert.equal((await act(member, 'kick', helper)).status, 404);
  assert.equal((await act(owner, 'promote', helper)).status, 200);
  assert.equal((await act(helper, 'promote', member)).status, 403, 'only the owner makes moderators');
  assert.equal((await act(helper, 'kick', owner)).status, 403);
  assert.equal((await api('PATCH', `/rooms/${room.id}/admin`, helper, { name: 'Mine now' })).status, 403);
  assert.equal(
    (await api('PATCH', `/rooms/${room.id}/admin`, helper, { chatLocked: true, blockedWords: ['spoiler'] }))
      .status,
    200,
  );
  assert.equal((await post(member, `room:${room.id}`, 'locked?')).status, 403);
  assert.equal((await post(helper, `room:${room.id}`, 'I can still post')).status, 201);

  await api('PATCH', `/rooms/${room.id}/admin`, helper, { chatLocked: false });
  assert.equal((await post(member, `room:${room.id}`, 'a big SPOILER here')).status, 400);
  assert.equal((await act(helper, 'mute', member)).status, 200);
  assert.match((await post(member, `room:${room.id}`, 'muted')).body.error, /muted you/);

  const renamed = await api<RoomAdmin>('PATCH', `/rooms/${room.id}/admin`, owner, {
    announcement: 'Exams on Friday',
    visibility: 'public',
  });
  assert.equal(renamed.body.room.announcement, 'Exams on Friday');
  assert.equal(renamed.body.audit[0]?.detail, 'visibility, announcement');
  // Saving the form again with nothing different leaves no history.
  const again = await api<RoomAdmin>('PATCH', `/rooms/${room.id}/admin`, owner, {
    name: renamed.body.room.name,
    announcement: 'Exams on Friday',
    visibility: 'public',
  });
  assert.equal(again.body.audit.length, renamed.body.audit.length);

  const old = room.code;
  const fresh = await api<RoomAdmin>('POST', `/rooms/${room.id}/admin/code`, owner);
  assert.notEqual(fresh.body.room.code, old);

  assert.equal((await act(owner, 'ban', member)).status, 200);
  assert.equal((await api('POST', `/rooms/${room.id}/join`, member, {})).status, 403, 'banned');
  assert.equal((await post(member, `room:${room.id}`, 'still here?')).status, 404);

  assert.equal((await api('PUT', `/rooms/${room.id}/admin/archive`, owner, { on: true })).status, 200);
  assert.equal((await api('POST', `/rooms/${room.id}/join`, await person('Late'), {})).status, 409);
  assert.equal((await api('POST', `/rooms/${room.id}/admin/season`, owner)).status, 200);

  const schedule = await api<RoomAdmin>('POST', `/rooms/${room.id}/admin/schedules`, helper, {
    title: 'Morning block',
    minutes: 25,
    weekdays: 127,
    minuteOfDay: 0,
  });
  assert.equal(schedule.body.schedules.length, 1);

  await act(owner, 'transfer', helper);
  assert.equal((await api<RoomAdmin>('GET', `/rooms/${room.id}/admin`, helper)).body.room.role, 'owner');
  assert.equal(
    (await api('DELETE', `/rooms/${room.id}`, owner)).status,
    403,
    'the old owner cannot delete it',
  );
  const csv = await api<string>('GET', `/rooms/${room.id}/admin/export.csv`, helper);
  assert.match(csv.body, /^name,game_id/);
  assert.ok(schedule.body.audit.length > 3);
  assert.equal((await api('DELETE', `/rooms/${room.id}`, helper)).status, 204);
});

test('a missed presence check earns nothing, evidence and reviews shape trust', async () => {
  const lead = await person('Lead');
  const dev = await person('Dev');
  const room = await makeRoom(lead, 'private');
  await api('POST', '/rooms/join', dev, { code: room.code });
  const session = { minutes: 25, goal: 'Fix the bug', taskId: null, shareGoal: true, roomId: room.id };
  const backdate = () =>
    app.rooms.db.query(
      "UPDATE focus_sessions SET started_at = started_at - 1560000 WHERE status = 'running'",
    );
  const missCheck = (who: Account) => {
    const running = (app.focus as any).running.get(accountId(who));
    running.checks[0].due = Date.now() - 4 * 60_000;
  };

  assert.equal((await api('POST', '/focus', dev, session)).status, 201);
  const current = await api('GET', '/focus', dev);
  assert.equal(current.body.current.checksAsked, 0, 'planned checks are never revealed');
  missCheck(dev);
  await backdate();
  const missed = await api('POST', '/focus/finish', dev, {
    reached: 'yes',
    note: 'Fixed it and added a regression test',
    link: 'https://example.com/pr/1',
  });
  assert.deepEqual(
    [missed.body.focused, missed.body.supplies, missed.body.level, missed.body.verified],
    [25, 0, 'self', 0],
  );
  assert.equal(
    (await api('POST', '/focus/finish', dev, { reached: 'yes', link: 'javascript:alert(1)' })).status,
    400,
  );

  const reviewPath = `/focus/sessions/${missed.body.id}/review`;
  assert.equal((await api('POST', reviewPath, dev, { verdict: 'vouch' })).status, 400, 'not your own');
  assert.equal(
    (await api('POST', reviewPath, await person('Stranger'), { verdict: 'question' })).status,
    404,
  );
  assert.equal((await api('POST', reviewPath, lead, { verdict: 'question' })).status, 204);

  const insights = await api('GET', '/focus/insights', dev);
  assert.equal(insights.body.checksAnsweredShare, 0);
  const mine = await api<string>('GET', '/focus/export.csv', dev);
  assert.match(mine.body, /Fix the bug/);

  const devId = (await api('GET', '/me', dev)).body.gameId;
  const leadId = (await api('GET', '/me', lead)).body.gameId;
  await api('PUT', `/buddies/${devId}`, lead);
  const waiting = await api('GET', '/buddies', dev);
  assert.deepEqual(
    [waiting.body[0].state, waiting.body[0].todayMinutes],
    ['invites_you', 0],
    'nothing shared yet',
  );
  await api('PUT', `/buddies/${leadId}`, dev);
  assert.equal((await api('GET', '/buddies', lead)).body[0].todayMinutes, 25);
});

test('the accountability rules cannot be gamed by shape', () => {
  assert.equal(planChecks(9, Math.random).length, 0);
  assert.equal(planChecks(90, Math.random).length, 4);
  for (let i = 0; i < 200; i++) {
    const [first] = planChecks(25, Math.random) as [number];
    assert.ok(first > 25 * 60_000 * 0.3 && first < 25 * 60_000);
  }
  assert.equal(payShare('checked', 0, 0, true), 0.5, 'tiny sessions earn half');
  assert.equal(payShare('checked', 2, 0, true), 0);
  assert.equal(payShare('evidence', 2, 2, false), 0.25);
  assert.equal(payShare('open', 2, 0, false), 1);
  const honest = {
    sessions: 10,
    checksAsked: 20,
    checksAnswered: 20,
    withEvidence: 5,
    vouches: 0,
    questions: 0,
    flags: 0,
  };
  assert.deepEqual(trustScore(honest), { score: 85, label: 'Reliable' });
  assert.equal(trustScore({ ...honest, checksAnswered: 0, flags: 10 }).label, 'Unverified');
  assert.equal(trustScore({ ...honest, sessions: 2 }).score, null);
});

test('addresses, bot checks, spreadsheets and the content policy are handled safely', async () => {
  assert.equal(limitKey('203.0.113.9'), '203.0.113.9');
  assert.equal(limitKey('::ffff:203.0.113.9'), '203.0.113.9');
  assert.equal(limitKey('2001:db8:1:2:aaaa::1'), limitKey('2001:db8:1:2::ffff'), 'one /64, one limit');
  assert.notEqual(limitKey('2001:db8:1:3::1'), limitKey('2001:db8:1:2::1'));
  const request = { ip: '10.0.0.1', headers: { 'cf-connecting-ip': '198.51.100.7' } };
  assert.equal(clientAddress(request, undefined), '10.0.0.1', 'headers are ignored unless configured');
  assert.equal(clientAddress(request, 'cf-connecting-ip'), '198.51.100.7');
  assert.equal(
    clientAddress({ ip: '10.0.0.1', headers: { 'cf-connecting-ip': 'junk' } }, 'cf-connecting-ip'),
    '10.0.0.1',
  );

  const reply = (body: unknown, status = 200) =>
    (async () => new Response(JSON.stringify(body), { status })) as typeof fetch;
  const check = (answer: unknown, status?: number) =>
    turnstile('secret', ['hexhold.example'], reply(answer, status))('token', '1.1.1.1', 'register');
  await check({ success: true, hostname: 'hexhold.example', action: 'register' });
  await assert.rejects(check({ success: false }), /not a bot/);
  await assert.rejects(check({ success: true, hostname: 'evil.example' }), /not a bot/);
  await assert.rejects(check({ success: true, hostname: 'hexhold.example', action: 'signin' }), /not a bot/);
  await assert.rejects(check({}, 500), /unavailable/);

  assert.equal(csvCell('=HYPERLINK("x")'), `"'=HYPERLINK(""x"")"`);
  const policy = securityHeaders({ WORLD_PUBLIC_URL: 'https://map.example', TURNSTILE_SITE_KEY: 'key' })[
    'Content-Security-Policy'
  ];
  assert.match(policy, /connect-src 'self' https:\/\/map\.example https:\/\/challenges\.cloudflare\.com/);
  assert.match(policy, /script-src 'self' https:\/\/challenges\.cloudflare\.com/);
  assert.doesNotMatch(
    securityHeaders({ WORLD_PUBLIC_URL: '', TURNSTILE_SITE_KEY: '' })['Content-Security-Policy'],
    /cloudflare|unsafe-eval/,
  );
  assert.throws(() => loadConfig({ TURNSTILE_SITE_KEY: 'only-one' }), /together/);
});

test('a cached conversation shows changes at once and still hides blocked people', async () => {
  const ada = await person('Cache');
  const ben = await person('Reader');
  const read = async (who: Account) =>
    (
      await api<{ messages: { id: number; body: string }[] }>(
        'GET',
        '/chat/messages?channel=lounge:study',
        who,
      )
    ).body.messages;
  const sent = await post(ada, 'lounge:study', 'first words');
  assert.ok((await read(ben)).some((m) => m.id === sent.body.id));
  await api('PATCH', `/chat/messages/${sent.body.id}`, ada, { body: 'second thoughts' });
  assert.equal((await read(ben)).find((m) => m.id === sent.body.id)?.body, 'second thoughts');
  const gameId = (await api<{ gameId: string }>('GET', '/me', ada)).body.gameId;
  assert.ok((await api('PUT', `/blocks/${gameId}`, ben)).status < 300);
  assert.ok(!(await read(ben)).some((m) => m.id === sent.body.id));
  assert.ok((await read(ada)).some((m) => m.id === sent.body.id));
});
