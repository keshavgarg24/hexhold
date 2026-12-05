import { timingSafeEqual } from 'node:crypto';
import type { AddressInfo } from 'node:net';
import { join } from 'node:path';
import rateLimit from '@fastify/rate-limit';
import fastifyStatic from '@fastify/static';
import websocket from '@fastify/websocket';
import { MUSIC_FRAMES, PUBLIC_ROOM_ID } from '@hexhold/shared';
import Fastify, { type FastifyError, type FastifyRequest } from 'fastify';
import type { WebSocket } from 'ws';
import { Accounts } from './accounts/accounts';
import { Challenges } from './accounts/challenge';
import { Lifecycle } from './accounts/lifecycle';
import { Chat } from './chat/chat';
import type { Config } from './config';
import type { Db } from './db/db';
import type { DiskEarth } from './earth/earth';
import { Buddies } from './focus/buddies';
import { Focus } from './focus/focus';
import { Sprints } from './focus/sprints';
import { NetworkPool } from './game/networkPool';
import { Assistant } from './guide/assistant';
import { liveFacts } from './guide/live';
import { registerApi } from './http/api';
import { HttpError } from './http/errors';
import { registerOps } from './http/ops';
import { log } from './log';
import { LoadGuard } from './ops/guard';
import { Metrics } from './ops/metrics';
import { Fcm, readServiceAccount } from './push/fcm';
import { Nudges } from './push/nudges';
import { Push } from './push/push';
import { Gateway } from './realtime/gateway';
import { RoomAdministration } from './rooms/admin';
import { RoomExtras } from './rooms/extras';
import { type Engine, Rooms } from './rooms/rooms';
import { clientAddress, limitKey } from './security/clientIp';
import { isOriginAllowed } from './security/origin';
import { turnstile } from './security/turnstile';
import { Social } from './social/social';
import { Support } from './support/support';

const MAX_MESSAGE_BYTES = 4096;
const MAX_BUFFERED_BYTES = 4_000_000;
const HEARTBEAT_MS = 30_000;

/**
 * The browser may load code and data only from the site itself, plus, where configured, the map's
 * own host and Cloudflare's bot check.
 */
export function securityHeaders(config: Pick<Config, 'WORLD_PUBLIC_URL' | 'TURNSTILE_SITE_KEY'>) {
  const map = config.WORLD_PUBLIC_URL ? ` ${new URL(config.WORLD_PUBLIC_URL).origin}` : '';
  const check = config.TURNSTILE_SITE_KEY ? ' https://challenges.cloudflare.com' : '';
  return {
    'Content-Security-Policy': [
      "default-src 'self'",
      `script-src 'self'${check}`,
      `frame-src 'self' ${MUSIC_FRAMES.join(' ')}${check}`,
      "worker-src 'self' blob:",
      `img-src 'self' data: blob:${map}`,
      "style-src 'self' 'unsafe-inline'",
      `connect-src 'self'${map}${check}`,
      "object-src 'none'",
      "base-uri 'none'",
      "form-action 'self'",
      "frame-ancestors 'none'",
    ].join('; '),
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Cross-Origin-Opener-Policy': 'same-origin',
    'Cross-Origin-Resource-Policy': 'same-origin',
    'Referrer-Policy': 'no-referrer',
    // Location is asked for only when the player presses the button, and never leaves the browser.
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=(self)',
  };
}

export interface AppPaths {
  /** The built web app; the API still runs without it. */
  webRoot: string | null;
  /** Map files for this server to serve itself; absent when a CDN does it. */
  worldRoot?: string | null;
}

export async function startApp(config: Config, db: Db, paths: AppPaths, earth: DiskEarth) {
  const gateway = new Gateway();
  const rooms = new Rooms({ db, earth, gateway, publicSeasonDays: config.SEASON_DAYS });
  gateway.attach(rooms);
  const serviceAccount = readServiceAccount(config.FCM_SERVICE_ACCOUNT);
  const push = new Push(db, fetch, serviceAccount && new Fcm(serviceAccount));
  const nudges = new Nudges(db, push);
  gateway.away = (id, note) => void push.toAccount(id, note);
  gateway.unseenMessage = (id, from) =>
    void push.toAccount(id, {
      title: 'New message',
      body: `From ${from}`,
      data: { kind: 'message', from },
      channel: 'messages',
    });
  const focus = new Focus(db, rooms, (id, message) => {
    gateway.toPlayer(id, message);
    // A phone with the app closed cannot see the prompt, so it is sent as a notification too.
    if (message.type === 'checkin') {
      void push.toAccount(id, {
        title: 'Still focusing?',
        body: 'Tap to say you are here.',
        data: { kind: 'checkin' },
        channel: 'presence',
        ttl: 120,
      });
    }
  });
  gateway.isFocusing = focus.isFocusing;
  const sprints = new Sprints(db, rooms, focus);
  sprints.onStarted = (roomId, hostId, minutes) =>
    void (async () => {
      const room = await rooms.find(roomId);
      if (!room || roomId === PUBLIC_ROOM_ID) return;
      const members = await db.query<{ id: string }>(
        'SELECT id FROM players WHERE room_id = $1 AND id <> $2 ORDER BY last_seen DESC LIMIT 100',
        [roomId, hostId],
      );
      for (const { id } of members) {
        gateway.notify(id, {
          title: `${room.name} is starting together`,
          body: `A ${minutes}-minute block just began. Join before it ends.`,
          channel: 'rooms',
          ttl: minutes * 60,
          data: { kind: 'sprint', room: roomId },
        });
      }
    })().catch((error) => log.warn('sprint notice failed', { error: (error as Error).message }));
  const extras = new RoomExtras(db, rooms);
  const assistant = new Assistant(config.GROQ_API_KEY, config.GUIDE_MODEL);
  const accounts = new Accounts(db, rooms, config.JWT_SECRET);
  const social = new Social(db, rooms, gateway);
  const pool = config.NETWORK_WORKERS ? new NetworkPool(config.NETWORK_WORKERS, earth.directory) : null;
  const chat = new Chat(db, rooms, social, gateway);
  const admin = new RoomAdministration(db, rooms, gateway, (roomId) => chat.forgetRoom(roomId));
  const buddies = new Buddies(db, social, focus, (id, text) => {
    gateway.toPlayer(id, { type: 'notice', text, tone: 'info' });
    gateway.notify(id, { title: 'Focus buddies', body: text, channel: 'rooms', data: { kind: 'buddy' } });
  });
  gateway.shared = { accounts, social, focus, chat, pool };
  const support = new Support(db, config.JWT_SECRET);
  const lifecycle = new Lifecycle(db, rooms, accounts, admin, focus, social, chat);
  const live = liveFacts(rooms, focus, extras, () => rooms.peek(PUBLIC_ROOM_ID)?.world.season.endsAt ?? null);
  await social.load();
  await focus.load();
  await rooms.open();

  // Exactly one proxy hop is trusted, so a client cannot forge its own address.
  const app = Fastify({
    trustProxy: config.TRUST_PROXY ? (_address: string, hop: number) => hop === 0 : false,
    bodyLimit: 16_384,
    forceCloseConnections: true,
    // A client that dribbles its request in cannot hold a connection open.
    requestTimeout: 20_000,
  });

  const headers = securityHeaders(config);
  app.addHook('onRequest', async (_request, reply) => {
    reply.headers(headers);
    // Once a browser has reached the site securely, it should never try it any other way.
    if (config.NODE_ENV === 'production') reply.header('Strict-Transport-Security', 'max-age=31536000');
  });

  // While developing, the app's web preview runs on another port and needs to be allowed to call the API.
  if (config.NODE_ENV === 'development') {
    app.addHook('onRequest', async (request, reply) => {
      reply.headers({
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Headers': 'authorization, content-type, x-utc-offset',
        'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
      });
      if (request.method === 'OPTIONS') return reply.code(204).send();
    });
  }

  app.setErrorHandler((error: FastifyError, _request, reply) => {
    const status = error instanceof HttpError ? error.status : (error.statusCode ?? 500);
    if (status >= 500) log.error('request failed', { error: error.stack });
    const message =
      status === 429
        ? 'Too many requests. Please wait a moment.'
        : status < 500 || error instanceof HttpError
          ? error.message
          : 'Something went wrong. Try again.';
    reply.code(status).send({ error: message });
  });

  const addressOf = (request: FastifyRequest) => limitKey(clientAddress(request, config.CLIENT_IP_HEADER));
  const humanCheck = config.TURNSTILE_SECRET_KEY
    ? turnstile(
        config.TURNSTILE_SECRET_KEY,
        config.ALLOWED_ORIGINS.map((origin) => new URL(origin).hostname),
      )
    : null;

  const metrics = new Metrics();
  let liveConnections = 0;
  const guard = new LoadGuard(config.MAX_CONNECTIONS, () => liveConnections);
  gateway.load = () => guard.level;
  gateway.count = (name, by) => metrics.count(name, by);
  metrics.gauge('connections', () => liveConnections);
  metrics.gauge('rooms_loaded', () => rooms.loaded().length);
  metrics.gauge('players_online', () => rooms.loaded().reduce((sum, e) => sum + e.hub.playersOnline, 0));
  metrics.gauge('event_loop_delay_ms', () => Math.round(guard.delay));
  metrics.gauge('memory_rss_bytes', () => process.memoryUsage.rss());
  metrics.gauge('uptime_seconds', () => Math.round(process.uptime()));

  app.addHook('onResponse', async (_request, reply) => {
    metrics.count('http_requests_total');
    if (reply.statusCode >= 500) metrics.count('http_errors_total');
  });

  await app.register(rateLimit, {
    max: config.API_REQUESTS_PER_IP_PER_MINUTE,
    keyGenerator: (request) => addressOf(request),
    timeWindow: '1 minute',
    // Map files are cheap and cacheable, and a whole classroom may share one address while loading them.
    // Judged by the route that matched: the raw address can be spelled many ways, such as /%61pi/.
    allowList: (request) => !request.routeOptions.url?.startsWith('/api/'),
  });
  await app.register(websocket, { options: { maxPayload: MAX_MESSAGE_BYTES } });

  if (config.METRICS_TOKEN) {
    const expected = Buffer.from(`Bearer ${config.METRICS_TOKEN}`);
    app.get('/metrics', { config: { rateLimit: false } }, async (request, reply) => {
      const given = Buffer.from(request.headers.authorization ?? '');
      if (given.length !== expected.length || !timingSafeEqual(given, expected)) {
        return reply.code(404).send({ error: 'Not found.' });
      }
      reply.type('text/plain; version=0.0.4');
      return metrics.render();
    });
  }

  // Lets Android open this site's room links in the app, once its signing certificate is listed.
  app.get('/.well-known/assetlinks.json', { config: { rateLimit: false } }, () =>
    config.ANDROID_CERT_SHA256.length
      ? [
          {
            relation: ['delegate_permission/common.handle_all_urls'],
            target: {
              namespace: 'android_app',
              package_name: 'com.holdyour.space',
              sha256_cert_fingerprints: config.ANDROID_CERT_SHA256,
            },
          },
        ]
      : [],
  );

  app.get('/health', { config: { rateLimit: false } }, () => ({ ok: true }));
  app.get('/ready', { config: { rateLimit: false } }, async (_request, reply) => {
    const ok = rooms.loaded().every((e) => e.persister.healthy) && (await db.healthy());
    reply.code(ok ? 200 : 503);
    return { ok };
  });

  const originAllowed = (origin: string | undefined, host: string | undefined) =>
    isOriginAllowed({
      origin,
      host,
      allowed: config.ALLOWED_ORIGINS,
      development: config.NODE_ENV === 'development',
    });

  const perIp = new Map<string, number>();
  const alive = new WeakSet<WebSocket>();

  const engines = new WeakMap<object, Engine>();

  app.get(
    '/ws',
    {
      websocket: true,
      config: { rateLimit: false },
      preValidation: async (request: FastifyRequest<{ Querystring: { room?: string } }>, reply) => {
        if (!originAllowed(request.headers.origin, request.headers.host)) {
          return reply.code(403).send({ error: 'Origin not allowed.' });
        }
        if (!guard.admits()) {
          metrics.count('connections_refused_total');
          return reply
            .code(503)
            .header('Retry-After', '15')
            .send({ error: 'The server is full. Please try again shortly.' });
        }
        if ((perIp.get(addressOf(request)) ?? 0) >= config.MAX_CONNECTIONS_PER_IP) {
          return reply.code(429).send({ error: 'Too many connections.' });
        }
        const roomId = String(request.query.room ?? PUBLIC_ROOM_ID).slice(0, 40);
        const engine = await rooms.engine(roomId);
        if (!engine) return reply.code(404).send({ error: 'No such room.' });
        engines.set(request, engine);
      },
    },
    (socket, request) => {
      const engine = engines.get(request) as Engine;
      const { hub } = engine;
      // The room may have been repainted or deleted while the handshake finished.
      if (rooms.peek(engine.record.id) !== engine) return socket.close(1012, 'Room reloading');
      const ip = addressOf(request);
      perIp.set(ip, (perIp.get(ip) ?? 0) + 1);
      liveConnections++;
      metrics.count('connections_total');
      alive.add(socket);
      const client = hub.connect(
        {
          send(data) {
            if (socket.readyState !== socket.OPEN) return;
            if (socket.bufferedAmount > MAX_BUFFERED_BYTES) socket.terminate();
            else socket.send(data);
          },
          close: () => socket.close(1000),
        },
        ip,
      );
      socket.on('message', (data) => {
        metrics.count('messages_received_total');
        void hub.receive(client, data.toString());
      });
      socket.on('pong', () => alive.add(socket));
      socket.on('error', (error) => log.warn('socket error', { error: error.message }));
      socket.on('close', () => {
        liveConnections--;
        const remaining = (perIp.get(ip) ?? 1) - 1;
        if (remaining > 0) perIp.set(ip, remaining);
        else perIp.delete(ip);
        hub.disconnect(client);
      });
    },
  );

  const signupBits = config.SIGNUP_WORK_BITS ?? (config.NODE_ENV === 'test' ? 0 : 16);
  const challenges = new Challenges(config.JWT_SECRET, signupBits);
  await app.register(
    async (api) =>
      registerApi(api, {
        config,
        accounts,
        social,
        focus,
        sprints,
        chat,
        admin,
        buddies,
        rooms,
        guard,
        challenges,
        humanCheck,
        addressOf,
        support,
        lifecycle,
        push,
        extras,
        assistant,
        live,
        db,
        connections: () => liveConnections,
      }),
    {
      prefix: '/api',
    },
  );

  const { OPS_TOKEN } = config;
  if (OPS_TOKEN) {
    await app.register(
      async (ops) =>
        registerOps(ops, {
          token: OPS_TOKEN,
          publicHeader: config.CLIENT_IP_HEADER,
          support,
          lifecycle,
          chat,
        }),
      { prefix: '/api/ops' },
    );
  }

  // Map files change only when the whole world is rebuilt, and their addresses carry its version.
  const cacheFor = (relative: string) =>
    relative.startsWith('/assets/')
      ? 'public, max-age=31536000, immutable'
      : /^\/(world\/)?(tiles|heights|overview|detail|places|search)\//.test(relative)
        ? 'public, max-age=604800'
        : 'no-cache';

  if (paths.worldRoot) {
    const root = paths.worldRoot;
    await app.register(fastifyStatic, {
      root,
      prefix: '/world/',
      decorateReply: false,
      preCompressed: true,
      cacheControl: false,
      setHeaders(response, path) {
        response.header(
          'Cache-Control',
          cacheFor(`/world${path.slice(join(root).length).replaceAll('\\', '/')}`),
        );
      },
    });
  }

  if (paths.webRoot) {
    const root = paths.webRoot;
    await app.register(fastifyStatic, {
      root,
      preCompressed: true,
      cacheControl: false,
      setHeaders(response, path) {
        response.header('Cache-Control', cacheFor(path.slice(join(root).length).replaceAll('\\', '/')));
      },
    });
    // Room and invite links open the game itself, which reads the address.
    app.get('/r/:id', (_request, reply) => reply.sendFile('index.html'));
    app.get('/join/:code', (_request, reply) => reply.sendFile('index.html'));
    // Single static pages with addresses of their own.
    app.get('/guide', (_request, reply) => reply.sendFile('guide/index.html'));
    for (const page of ['privacy', 'terms']) {
      app.get(`/${page}`, (_request, reply) => reply.sendFile(`${page}/index.html`));
    }
  }

  const sockets = () => app.websocketServer.clients;
  const every = (ms: number, job: () => unknown) =>
    setInterval(() => {
      try {
        job();
      } catch (error) {
        log.error('scheduled job failed', { error: (error as Error).stack });
      }
    }, ms);

  const eachRoom = (job: (engine: Engine) => unknown) => () => {
    for (const engine of rooms.loaded()) {
      try {
        job(engine);
      } catch (error) {
        log.error('room job failed', { room: engine.record.id, error: (error as Error).stack });
      }
    }
  };
  const timers = [
    every(
      150,
      eachRoom((e) => e.hub.flushHovers()),
    ),
    every(
      50,
      eachRoom((e) => e.hub.flushNetworks()),
    ),
    every(
      500,
      eachRoom((e) => void e.persister.flush()),
    ),
    every(
      1000,
      eachRoom((e) => e.hub.tick()),
    ),
    every(
      5000,
      eachRoom((e) => e.hub.publishStandings()),
    ),
    every(
      20_000,
      eachRoom((e) => e.hub.witherLand()),
    ),
    // Finished timers drop off everyone's co-working list.
    every(
      30_000,
      eachRoom((e) => e.hub.size && void focus.announce(e.record.id)),
    ),
    every(60_000, () => void rooms.unloadIdle()),
    // Presence checks are asked within seconds of falling due.
    every(5000, () => focus.tick()),
    every(
      20_000,
      () =>
        void sprints.runSchedules().catch((error) => log.error('schedules failed', { error: error.message })),
    ),
    // Several changes to one player within a moment go out as a single update.
    every(
      100,
      eachRoom((e) => e.hub.flushSelves()),
    ),
    every(1000, () => guard.sample()),
    every(
      6 * 3_600_000,
      () => void support.prune().catch((error) => log.error('pruning failed', { error: error.message })),
    ),
    every(
      15 * 60_000,
      () => void nudges.run().catch((error) => log.error('nudges failed', { error: error.message })),
    ),
    every(HEARTBEAT_MS, () => {
      for (const socket of sockets()) {
        if (!alive.has(socket)) socket.terminate();
        else {
          alive.delete(socket);
          socket.ping();
        }
      }
    }),
  ];

  await app.listen({ port: config.PORT, host: '0.0.0.0' });

  void support.prune().catch((error) => log.error('pruning failed', { error: error.message }));

  return {
    port: (app.server.address() as AddressInfo).port,
    rooms,
    focus,
    support,
    pool,
    async stop() {
      timers.forEach(clearInterval);
      guard.close();
      for (const socket of sockets()) socket.close(1001, 'Server restarting');
      setTimeout(() => {
        for (const socket of sockets()) socket.terminate();
      }, 1000).unref();
      await app.close();
      await rooms.close();
      await pool?.close();
      await db.close();
    },
  };
}
