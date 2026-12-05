import {
  DIRECTORY_SORTS,
  type DirectorySort,
  PUBLIC_ROOM_ID,
  PURPOSE_IDS,
  type PurposeId,
  askBody,
  avatarSchema,
  channelId,
  chatEditBody,
  chatPinBody,
  chatPostBody,
  chatReactBody,
  chatReadBody,
  chatReportBody,
  createRoomBody,
  deviceBody,
  deviceRemovalBody,
  emotesBody,
  eraseBody,
  focusFinishBody,
  focusGoalBody,
  focusStartBody,
  joinRequestBody,
  joinRoomBody,
  memberActionBody,
  messageBody,
  musicAccessBody,
  musicBody,
  nudgesBody,
  onBody,
  paintBody,
  parseGameId,
  postBody,
  profileSchema,
  registerBody,
  reportBody,
  reviewBody,
  roomSettingsBody,
  scheduleBody,
  settingsBody,
  signInBody,
  sprintJoinBody,
  sprintStartBody,
  supportBody,
  taskBody,
  taskPatchBody,
} from '@hexhold/shared';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { z } from 'zod';
import type { Accounts } from '../accounts/accounts';
import type { Challenges } from '../accounts/challenge';
import type { Lifecycle } from '../accounts/lifecycle';
import type { Chat } from '../chat/chat';
import type { Config } from '../config';
import type { Db } from '../db/db';
import type { Buddies } from '../focus/buddies';
import type { Focus } from '../focus/focus';
import type { Sprints } from '../focus/sprints';
import type { Assistant } from '../guide/assistant';
import { asksAboutNow } from '../guide/live';
import type { LoadGuard } from '../ops/guard';
import { Push as PushService } from '../push/push';
import type { Push } from '../push/push';
import type { RoomAdministration } from '../rooms/admin';
import type { RoomExtras } from '../rooms/extras';
import type { Rooms } from '../rooms/rooms';
import type { HumanCheck } from '../security/turnstile';
import type { Social } from '../social/social';
import type { Support } from '../support/support';
import { HttpError } from './errors';

export interface ApiServices {
  config: Config;
  support: Support;
  lifecycle: Lifecycle;
  push: Push;
  extras: RoomExtras;
  assistant: Assistant;
  live: (viewer: string | null, utcOffset: number) => Promise<string>;
  db: Db;
  connections: () => number;
  accounts: Accounts;
  social: Social;
  focus: Focus;
  sprints: Sprints;
  chat: Chat;
  admin: RoomAdministration;
  buddies: Buddies;
  humanCheck: HumanCheck | null;
  addressOf: (request: FastifyRequest) => string;
  rooms: Rooms;
  guard: LoadGuard;
  challenges: Challenges;
}

const HEAT_TTL_MS = 5000;

function parse<T extends z.ZodTypeAny>(schema: T, input: unknown): z.output<T> {
  const result = schema.safeParse(input);
  if (result.success) return result.data;
  const issue = result.error.issues[0];
  const where = issue?.path.join(' ') || 'request';
  throw new HttpError(400, `Check the ${where} field and try again.`);
}

const bearer = (request: FastifyRequest) => /^Bearer (.+)$/.exec(request.headers.authorization ?? '')?.[1];

export async function registerApi(app: FastifyInstance, services: ApiServices) {
  const {
    config,
    accounts,
    social,
    focus,
    sprints,
    rooms,
    guard,
    challenges,
    chat,
    admin,
    buddies,
    humanCheck,
    addressOf,
    support,
    lifecycle,
    push,
    connections,
    extras,
    assistant,
    live,
    db,
  } = services;
  const publicChanged = (id: string) => rooms.updateIdentity(id, {});
  /** The browser's offset from UTC in minutes, so days begin at the player's own midnight. */
  const offsetOf = (request: FastifyRequest) => {
    const value = Math.round(Number(request.headers['x-utc-offset'] ?? 0));
    return Number.isFinite(value) ? Math.max(-720, Math.min(840, value)) : 0;
  };

  const viewer = async (request: FastifyRequest) => {
    const token = bearer(request);
    return token ? accounts.verify(token) : null;
  };
  const requireUser = async (request: FastifyRequest) => {
    const id = await viewer(request);
    if (!id) throw new HttpError(401, 'Sign in to do that.');
    return id;
  };

  const limit = (max: number, timeWindow: string) => ({ config: { rateLimit: { max, timeWindow } } });
  type WithGameId = { Params: { gameId: string } };

  app.get<{ Params: { name: string } }>('/names/:name', limit(60, '1 minute'), (request) =>
    accounts.nameStatus(request.params.name.slice(0, 40)),
  );

  app.get('/challenge', limit(60, '1 minute'), () => challenges.issue());

  app.post('/accounts', limit(config.ACCOUNTS_PER_IP_PER_HOUR, '1 hour'), async (request, reply) => {
    if (guard.level === 'overloaded') {
      reply.header('Retry-After', '30');
      throw new HttpError(503, 'holdyour.space is very busy right now. Please try again in a minute.');
    }
    const { name, color, proof, turnstile } = parse(registerBody, request.body);
    challenges.verify(proof);
    await humanCheck?.(turnstile, addressOf(request), 'register');
    reply.code(201);
    return accounts.register(name, color);
  });

  app.post('/sessions', limit(20, '10 minutes'), async (request) => {
    const { gameId, recoveryKey, turnstile } = parse(signInBody, request.body);
    await humanCheck?.(turnstile, addressOf(request), 'signin');
    return accounts.signIn(gameId, recoveryKey);
  });

  /** Why a live connection was refused cannot be seen by the page, so it asks here. */
  app.get('/status', limit(60, '1 minute'), (_request, reply) => {
    reply.header('Cache-Control', 'no-store');
    return { full: !guard.admits() };
  });

  /** What a phone app checks on start: whether it is too old for this server, and whether it is full. */
  app.get('/meta', limit(120, '1 minute'), (_request, reply) => {
    reply.header('Cache-Control', 'no-store');
    return { api: 1, minAppVersion: config.MIN_APP_VERSION, full: !guard.admits() };
  });

  app.put('/devices', limit(20, '10 minutes'), async (request, reply) => {
    const id = await requireUser(request);
    const { token, platform } = parse(deviceBody, request.body);
    if (!PushService.valid(token)) throw new HttpError(400, 'That is not a notification token.');
    await push.register(id, token, platform);
    reply.code(204);
  });

  app.delete('/devices', limit(20, '10 minutes'), async (request, reply) => {
    const id = await requireUser(request);
    await push.unregister(id, parse(deviceRemovalBody, request.body).token);
    reply.code(204);
  });

  /** Reports to whoever runs the site. Open while the server is full: that is when it is needed. */
  app.post('/support', limit(10, '10 minutes'), async (request, reply) => {
    const { reason, email, message, turnstile, context } = parse(supportBody, request.body);
    await humanCheck?.(turnstile, addressOf(request), 'support');
    await support.create({
      reason,
      email,
      message,
      accountId: await viewer(request),
      address: addressOf(request),
      context: {
        ...context,
        load: guard.level,
        connections: connections(),
        maxConnections: config.MAX_CONNECTIONS,
        browser: String(request.headers['user-agent'] ?? '').slice(0, 200),
      },
    });
    reply.code(201);
    return { received: true };
  });

  app.get('/me/export', limit(6, '10 minutes'), async (request, reply) => {
    const data = await lifecycle.export(await requireUser(request));
    reply.header('Content-Disposition', 'attachment; filename="my-holdyour-data.json"');
    return data;
  });

  app.delete('/me', limit(5, '1 hour'), async (request, reply) => {
    const id = await requireUser(request);
    await accounts.assertKey(id, parse(eraseBody, request.body).recoveryKey);
    await lifecycle.erase(id);
    reply.code(204);
  });

  /** What the page needs to know about how this server is set up. */
  app.get('/config', () => ({ turnstileSiteKey: config.TURNSTILE_SITE_KEY || null }));

  app.get('/me', async (request) => social.me(await requireUser(request)));

  app.patch('/me', async (request) => {
    const id = await requireUser(request);
    const settings = parse(settingsBody, request.body);
    await social.updateSettings(id, settings);
    return social.me(id);
  });

  app.put('/me/profile', limit(20, '1 minute'), async (request) => {
    const id = await requireUser(request);
    await social.updateProfile(id, parse(profileSchema, request.body));
    publicChanged(id);
    return social.me(id);
  });

  app.put('/me/avatar', limit(30, '1 minute'), async (request) => {
    const id = await requireUser(request);
    await social.updateAvatar(id, parse(avatarSchema, request.body));
    return social.me(id);
  });

  app.put('/me/emotes', limit(30, '1 minute'), async (request) => {
    const id = await requireUser(request);
    await social.updateEmotes(id, parse(emotesBody, request.body).emotes);
    return social.me(id);
  });

  app.post('/me/recovery-key', limit(5, '1 hour'), async (request) =>
    accounts.rotateKey(await requireUser(request)),
  );

  app.get<{ Querystring: { q?: string } }>('/players', limit(60, '1 minute'), async (request) =>
    social.search(String(request.query.q ?? '').slice(0, 40), await viewer(request)),
  );

  app.get<WithGameId>('/players/:gameId', async (request) => {
    if (!parseGameId(request.params.gameId)) throw new HttpError(404, 'No player has that game ID.');
    return social.publicProfile(request.params.gameId, await viewer(request));
  });

  app.get('/follows', async (request) => social.connections(await requireUser(request)));

  app.put<WithGameId>('/follows/:gameId', limit(40, '1 minute'), async (request, reply) => {
    await social.follow(await requireUser(request), request.params.gameId);
    reply.code(204);
  });

  app.delete<WithGameId>('/follows/:gameId', async (request, reply) => {
    await social.unfollow(await requireUser(request), request.params.gameId);
    reply.code(204);
  });

  app.put<WithGameId>('/blocks/:gameId', async (request, reply) => {
    await social.block(await requireUser(request), request.params.gameId);
    reply.code(204);
  });

  app.delete<WithGameId>('/blocks/:gameId', async (request, reply) => {
    await social.unblock(await requireUser(request), request.params.gameId);
    reply.code(204);
  });

  app.post<WithGameId>('/reports/:gameId', limit(10, '1 hour'), async (request, reply) => {
    const { reason, detail } = parse(reportBody, request.body);
    await social.report(await requireUser(request), request.params.gameId, reason, detail);
    reply.code(204);
  });

  app.get('/feed', async (request) => social.feed(await requireUser(request)));

  app.post('/me/posts', limit(6, '1 minute'), async (request, reply) => {
    const id = await requireUser(request);
    const post = await social.createPost(id, parse(postBody, request.body).body);
    reply.code(201);
    return post;
  });

  app.delete<{ Params: { id: string } }>('/me/posts/:id', async (request, reply) => {
    await social.deletePost(await requireUser(request), request.params.id);
    reply.code(204);
  });

  app.get('/conversations', async (request) => social.conversations(await requireUser(request)));

  app.get<WithGameId>('/messages/:gameId', async (request) =>
    social.thread(await requireUser(request), request.params.gameId),
  );

  app.post<WithGameId>('/messages/:gameId', limit(30, '1 minute'), async (request, reply) => {
    const id = await requireUser(request);
    const message = await social.send(id, request.params.gameId, parse(messageBody, request.body).body);
    reply.code(201);
    return message;
  });

  type WithId = { Params: { id: string } };

  app.get('/rooms', async (request) => rooms.overview(await viewer(request)));

  app.get<{ Querystring: { q?: string; purpose?: string; sort?: string; page?: string } }>(
    '/rooms/directory',
    limit(60, '1 minute'),
    async (request) => {
      const { q = '', purpose = '', sort = 'active', page = '0' } = request.query;
      return rooms.directory(await viewer(request), {
        q: String(q).trim().slice(0, 40),
        purpose: PURPOSE_IDS.includes(purpose as PurposeId) ? String(purpose) : '',
        sort: DIRECTORY_SORTS.includes(sort as DirectorySort) ? (sort as DirectorySort) : 'active',
        page: Math.max(0, Math.min(50, Math.floor(Number(page)) || 0)),
      });
    },
  );

  type RoomAction = { Params: { id: string } };

  app.get<RoomAction>('/rooms/:id/admin', limit(60, '1 minute'), async (request) =>
    admin.view(await requireUser(request), request.params.id),
  );

  app.patch<RoomAction>('/rooms/:id/admin', limit(30, '1 minute'), async (request) => {
    const id = await requireUser(request);
    return admin.update(id, request.params.id, parse(roomSettingsBody, request.body));
  });

  app.post<RoomAction>('/rooms/:id/admin/members', limit(60, '1 minute'), async (request) => {
    const id = await requireUser(request);
    return admin.member(id, request.params.id, parse(memberActionBody, request.body));
  });

  app.post<RoomAction>('/rooms/:id/admin/code', limit(5, '10 minutes'), async (request) =>
    admin.newCode(await requireUser(request), request.params.id),
  );

  app.post<RoomAction>('/rooms/:id/admin/season', limit(3, '10 minutes'), async (request) =>
    admin.newSeason(await requireUser(request), request.params.id),
  );

  app.put<RoomAction>('/rooms/:id/admin/archive', limit(10, '10 minutes'), async (request) => {
    const id = await requireUser(request);
    return admin.archive(id, request.params.id, parse(onBody, request.body).on);
  });

  app.post<RoomAction>('/rooms/:id/admin/schedules', limit(20, '10 minutes'), async (request) => {
    const id = await requireUser(request);
    return admin.addSchedule(id, request.params.id, parse(scheduleBody, request.body));
  });

  app.delete<{ Params: { id: string; schedule: string } }>(
    '/rooms/:id/admin/schedules/:schedule',
    async (request) =>
      admin.removeSchedule(await requireUser(request), request.params.id, request.params.schedule),
  );

  app.get<RoomAction>('/rooms/:id/admin/export.csv', limit(10, '10 minutes'), async (request, reply) => {
    const csv = await admin.exportCsv(await requireUser(request), request.params.id);
    reply.type('text/csv; charset=utf-8').header('Content-Disposition', 'attachment; filename="focus.csv"');
    return csv;
  });

  // ───── chat

  const messageId = (value: string) => {
    const id = Number(value);
    if (!Number.isSafeInteger(id) || id < 1) throw new HttpError(404, 'That message is gone.');
    return id;
  };
  const channelOf = (value: unknown) => parse(channelId, value);

  app.get('/chat/channels', limit(60, '1 minute'), async (request) =>
    chat.channels(await requireUser(request)),
  );

  app.get<{ Querystring: { channel?: string; before?: string } }>(
    '/chat/messages',
    limit(120, '1 minute'),
    async (request) => {
      const id = await requireUser(request);
      const before = Number(request.query.before);
      return chat.page(
        id,
        channelOf(request.query.channel),
        Number.isSafeInteger(before) && before > 0 ? before : null,
      );
    },
  );

  app.post<{ Querystring: { channel?: string } }>(
    '/chat/messages',
    limit(60, '1 minute'),
    async (request, reply) => {
      const id = await requireUser(request);
      const { body, replyTo } = parse(chatPostBody, request.body);
      const message = await chat.post(id, channelOf(request.query.channel), body, replyTo);
      reply.code(201);
      return message;
    },
  );

  app.patch<{ Params: { id: string } }>('/chat/messages/:id', limit(30, '1 minute'), async (request) => {
    const id = await requireUser(request);
    return chat.edit(id, messageId(request.params.id), parse(chatEditBody, request.body).body);
  });

  app.delete<{ Params: { id: string } }>('/chat/messages/:id', limit(60, '1 minute'), async (request) =>
    chat.remove(await requireUser(request), messageId(request.params.id)),
  );

  app.put<{ Params: { id: string } }>(
    '/chat/messages/:id/reaction',
    limit(90, '1 minute'),
    async (request) => {
      const id = await requireUser(request);
      const { reaction, on } = parse(chatReactBody, request.body);
      return chat.react(id, messageId(request.params.id), reaction, on);
    },
  );

  app.put<{ Params: { id: string } }>('/chat/messages/:id/pin', limit(30, '1 minute'), async (request) => {
    const id = await requireUser(request);
    return chat.pin(id, messageId(request.params.id), parse(chatPinBody, request.body).on);
  });

  app.post<{ Params: { id: string } }>(
    '/chat/messages/:id/report',
    limit(10, '10 minutes'),
    async (request, reply) => {
      const id = await requireUser(request);
      await chat.report(id, messageId(request.params.id), parse(chatReportBody, request.body).reason);
      reply.code(204);
    },
  );

  app.put<{ Querystring: { channel?: string } }>(
    '/chat/read',
    limit(120, '1 minute'),
    async (request, reply) => {
      const id = await requireUser(request);
      const channel = channelOf(request.query.channel);
      await chat.access(id, channel);
      await chat.markRead(id, channel, parse(chatReadBody, request.body).lastId);
      reply.code(204);
    },
  );

  // Worked out at most once every few seconds per room and sent as ready-made text, however many ask.
  const heatCache = new Map<string, { at: number; body: string }>();

  app.get<{ Params: { id: string } }>('/rooms/:id/heat', limit(40, '1 minute'), async (request, reply) => {
    const { id } = request.params;
    if (id !== PUBLIC_ROOM_ID) {
      const who = await viewer(request);
      if (!who || !(await rooms.isMember(id, who))) throw new HttpError(404, 'That room no longer exists.');
    }
    let cached = heatCache.get(id);
    if (!cached || Date.now() - cached.at > HEAT_TTL_MS) {
      const engine = await rooms.engine(id);
      if (!engine) throw new HttpError(404, 'That room no longer exists.');
      cached = { at: Date.now(), body: JSON.stringify(engine.world.heat()) };
      if (heatCache.size > 500) heatCache.clear();
      heatCache.set(id, cached);
    }
    reply.header('Cache-Control', id === PUBLIC_ROOM_ID ? 'public, max-age=5' : 'private, max-age=5');
    reply.type('application/json');
    return cached.body;
  });

  app.get<WithId>('/rooms/:id', async (request) => {
    const who = await viewer(request);
    const summary = await rooms.summary(request.params.id, who);
    if (
      summary.visibility === 'private' &&
      !summary.isMember &&
      !summary.isOwner &&
      summary.id !== PUBLIC_ROOM_ID
    ) {
      throw new HttpError(404, 'That room no longer exists.');
    }
    return summary;
  });

  app.get<WithId>('/rooms/:id/music', limit(60, '1 minute'), async (request) =>
    extras.music(await requireUser(request), request.params.id),
  );

  app.put<WithId>('/rooms/:id/music', limit(12, '1 minute'), async (request) => {
    const id = await requireUser(request);
    return extras.setMusic(id, request.params.id, parse(musicBody, request.body).url);
  });

  app.put<WithId>('/rooms/:id/music/access', limit(12, '1 minute'), async (request) => {
    const id = await requireUser(request);
    return extras.setMusicAccess(id, request.params.id, parse(musicAccessBody, request.body).everyone);
  });

  /** What a shared room link shows before joining. A hidden room tells nothing about itself. */
  app.get<WithId>('/rooms/:id/preview', limit(60, '1 minute'), async (request) => {
    const room = await rooms.summary(request.params.id, await viewer(request));
    if (room.visibility === 'private' && !room.isMember) {
      throw new HttpError(404, 'That room is hidden. Ask for its invite link.');
    }
    return room;
  });

  app.get('/me/castles', limit(30, '1 minute'), async (request) =>
    extras.castles(await requireUser(request)),
  );

  app.get('/me/nudges', limit(30, '1 minute'), async (request) => {
    const id = await requireUser(request);
    const [row] = await db.query<{ nudges: boolean }>('SELECT nudges FROM accounts WHERE id = $1', [id]);
    return { on: row?.nudges ?? true };
  });

  app.put('/me/nudges', limit(30, '1 minute'), async (request) => {
    const id = await requireUser(request);
    const { on } = parse(nudgesBody, request.body);
    await db.query('UPDATE accounts SET nudges = $2 WHERE id = $1', [id, on]);
    return { on };
  });

  app.post('/guide/ask', limit(15, '1 minute'), async (request) => {
    const { question, history } = parse(askBody, request.body);
    // Only questions that ask about the present carry live data. A stale sign-in is simply ignored.
    const facts = asksAboutNow(question)
      ? await live(await viewer(request).catch(() => null), offsetOf(request))
      : '';
    return assistant.ask(question, history, facts);
  });

  app.post('/rooms', limit(6, '10 minutes'), async (request, reply) => {
    const id = await requireUser(request);
    const room = await rooms.create(id, parse(createRoomBody, request.body));
    reply.code(201);
    return room;
  });

  app.post('/rooms/join', limit(20, '10 minutes'), async (request) => {
    const id = await requireUser(request);
    return rooms.join(id, parse(joinRoomBody, request.body).code);
  });

  app.post<WithId>('/rooms/:id/join', limit(20, '10 minutes'), async (request) =>
    rooms.joinListed(
      await requireUser(request),
      request.params.id,
      parse(joinRequestBody, request.body ?? {}).note,
    ),
  );

  app.delete<WithId>('/rooms/:id/membership', async (request, reply) => {
    await rooms.leave(await requireUser(request), request.params.id);
    reply.code(204);
  });

  app.delete<WithId>('/rooms/:id', async (request, reply) => {
    await admin.remove(await requireUser(request), request.params.id);
    reply.code(204);
  });

  app.put<WithId>('/rooms/:id/map', { bodyLimit: 600_000, ...limit(10, '1 minute') }, async (request) => {
    const id = await requireUser(request);
    return rooms.paint(id, request.params.id, parse(paintBody, request.body).edits);
  });

  app.get<{ Params: { id: string } }>('/rooms/:id/sprint', async (request) =>
    sprints.board(await requireUser(request), request.params.id),
  );

  app.post<{ Params: { id: string } }>('/rooms/:id/sprint', limit(10, '1 minute'), async (request, reply) => {
    const id = await requireUser(request);
    const board = await sprints.start(id, request.params.id, parse(sprintStartBody, request.body));
    reply.code(201);
    return board;
  });

  app.post<{ Params: { id: string } }>(
    '/rooms/:id/sprint/join',
    limit(20, '1 minute'),
    async (request, reply) => {
      const id = await requireUser(request);
      const session = await sprints.join(
        id,
        request.params.id,
        parse(sprintJoinBody, request.body),
        offsetOf(request),
      );
      reply.code(201);
      return session;
    },
  );

  app.post<{ Params: { id: string } }>('/rooms/:id/sprint/end', limit(10, '1 minute'), async (request) =>
    sprints.end(await requireUser(request), request.params.id),
  );

  app.get('/focus', async (request) => focus.overview(await requireUser(request), offsetOf(request)));

  app.post('/focus', limit(20, '1 minute'), async (request, reply) => {
    const id = await requireUser(request);
    const session = await focus.start(id, parse(focusStartBody, request.body), offsetOf(request));
    reply.code(201);
    return session;
  });

  app.post('/focus/finish', limit(20, '1 minute'), async (request) => {
    const id = await requireUser(request);
    return focus.finish(id, parse(focusFinishBody, request.body));
  });

  app.post('/focus/checkin', limit(30, '1 minute'), async (request) =>
    focus.checkIn(await requireUser(request)),
  );

  app.post('/focus/distraction', limit(30, '1 minute'), async (request) =>
    focus.distraction(await requireUser(request)),
  );

  app.post<WithId>('/focus/sessions/:id/review', limit(60, '10 minutes'), async (request, reply) => {
    const id = await requireUser(request);
    const { verdict, note } = parse(reviewBody, request.body);
    await focus.review(id, request.params.id, verdict, note);
    reply.code(204);
  });

  app.get('/focus/insights', limit(30, '1 minute'), async (request) =>
    focus.insights(await requireUser(request), offsetOf(request)),
  );

  app.get('/focus/export.csv', limit(6, '10 minutes'), async (request, reply) => {
    const csv = await focus.exportCsv(await requireUser(request));
    reply
      .type('text/csv; charset=utf-8')
      .header('Content-Disposition', 'attachment; filename="my-focus.csv"');
    return csv;
  });

  app.get('/buddies', limit(60, '1 minute'), async (request) =>
    buddies.list(await requireUser(request), offsetOf(request)),
  );

  app.put<WithGameId>('/buddies/:gameId', limit(20, '10 minutes'), async (request, reply) => {
    await buddies.invite(await requireUser(request), request.params.gameId);
    reply.code(204);
  });

  app.delete<WithGameId>('/buddies/:gameId', async (request, reply) => {
    await buddies.end(await requireUser(request), request.params.gameId);
    reply.code(204);
  });

  app.put('/focus/goal', async (request, reply) => {
    const id = await requireUser(request);
    await focus.setGoals(id, parse(focusGoalBody, request.body));
    reply.code(204);
  });

  app.post('/tasks', limit(60, '1 minute'), async (request, reply) => {
    const id = await requireUser(request);
    const task = await focus.addTask(id, parse(taskBody, request.body));
    reply.code(201);
    return task;
  });

  app.patch<WithId>('/tasks/:id', async (request) => {
    const id = await requireUser(request);
    return focus.updateTask(id, request.params.id, parse(taskPatchBody, request.body));
  });

  app.delete<WithId>('/tasks/:id', async (request, reply) => {
    await focus.deleteTask(await requireUser(request), request.params.id);
    reply.code(204);
  });

  app.get('/heat/focus', async () => focus.heat());

  app.get('/season', () => {
    const { world } = rooms.publicWorld;
    return { season: world.season, history: world.history, players: world.playerCount() };
  });
}
