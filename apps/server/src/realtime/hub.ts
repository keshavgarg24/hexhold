import {
  type BannerView,
  LIMITS,
  PUBLIC_ROOM_ID,
  type ParsedClientMessage,
  type ServerMessage,
  chunkOf,
  clientMessage,
  isWorldCell,
  suggestLandfall,
  tileOf,
} from '@hexhold/shared';
import type { Accounts } from '../accounts/accounts';
import type { Chat } from '../chat/chat';
import type { Focus } from '../focus/focus';
import { GameError } from '../game/errors';
import { type NetworkPool, OFFLOAD_CELLS } from '../game/networkPool';
import type { CellChanges, MoveResult, NetworkUpdate } from '../game/world';
import { log } from '../log';
import type { Engine } from '../rooms/rooms';
import type { Social } from '../social/social';
import type { Gateway } from './gateway';
import { TokenBucket } from './rateLimit';

const HOVERS_PER_CHUNK = 30;
const TYPING_GAP_MS = 2000;
const LANDFALL_GAP_MS = 5000;
const PROBE_GAP_MS = 300;
/** One person's tabs and devices in a room. The oldest is closed to make way for a new one. */
const CONNECTIONS_PER_PLAYER = 6;
/** Supply work is done in small slices so that moves are never kept waiting. */
const NETWORK_SLICE_MS = 12;

export interface Transport {
  send(data: string): void;
  close(): void;
}

export interface Shared {
  accounts: Accounts;
  social: Social;
  focus: Focus;
  chat: Chat;
  pool: NetworkPool | null;
}

export class Client {
  playerId: string | null = null;
  /** Private rooms show nothing until a member has signed in. */
  admitted = false;
  chunks = new Set<string>();
  /** Conversations this connection hears. */
  channels = new Set<string>();
  hover: string | null = null;
  closed = false;
  pending: Promise<void> = Promise.resolve();
  readonly messages = new TokenBucket(60, 20);

  constructor(
    readonly transport: Transport,
    readonly ip: string,
  ) {}

  send(message: ServerMessage) {
    this.transport.send(JSON.stringify(message));
  }
}

export class Hub {
  private readonly clients = new Set<Client>();
  private readonly byPlayer = new Map<string, Set<Client>>();
  private readonly byChunk = new Map<string, Set<Client>>();
  private readonly staleHovers = new Set<string>();
  private readonly staleSelves = new Set<string>();
  private readonly lastUsed = new Map<string, number>();
  private presenceDirty = false;
  private sentRevision = 0;
  private engine!: Engine;

  constructor(private readonly gateway: Gateway) {}

  attach(engine: Engine) {
    this.engine = engine;
  }

  private get services() {
    return {
      world: this.engine.world,
      atlas: this.engine.atlas,
      ...(this.gateway.shared as Shared),
    };
  }

  get size() {
    return this.clients.size;
  }

  get playersOnline() {
    return this.byPlayer.size;
  }

  isOnline = (playerId: string) => this.byPlayer.has(playerId);

  connect(transport: Transport, ip: string): Client {
    const client = new Client(transport, ip);
    this.clients.add(client);
    this.presenceDirty = true;
    if (this.engine.record.id === PUBLIC_ROOM_ID) this.admit(client);
    return client;
  }

  private admit(client: Client) {
    client.admitted = true;
    const { world } = this.services;
    const { id, name, map, purpose, announcement, verification } = this.engine.record;
    client.send({
      type: 'hello',
      now: Date.now(),
      room: { id, name, map, purpose, announcement, verification, rules: this.engine.rules },
      season: world.season,
      history: world.history,
      leaderboard: world.standings(),
    });
    client.send(this.presence());
    void this.services.focus.peers(id).then((peers) => client.send({ type: 'focus', peers }));
  }

  /** Disconnects one player from this room. */
  expel(playerId: string, reason: string) {
    for (const client of [...(this.byPlayer.get(playerId) ?? [])]) {
      client.send({ type: 'reload', reason });
      client.transport.close();
      this.disconnect(client);
    }
  }

  close(reason: string, rejoin = false) {
    for (const client of [...this.clients]) {
      client.send(rejoin ? { type: 'reload', reason } : { type: 'error', code: 'no_room', message: reason });
      client.transport.close();
      this.disconnect(client);
    }
  }

  disconnect(client: Client) {
    client.closed = true;
    if (!this.clients.delete(client)) return;
    this.watch(client, []);
    this.gateway.listen(client, []);
    const id = client.playerId;
    if (id) {
      const own = this.byPlayer.get(id);
      own?.delete(client);
      if (!own?.size) {
        this.byPlayer.delete(id);
        this.services.world.markSeen(id);
        void this.announceBanner(id).catch(logFailure);
      }
    }
    this.presenceDirty = true;
  }

  /** Handles one client's messages strictly in order, so nothing overtakes a sign-in. */
  receive(client: Client, raw: string): Promise<void> {
    if (!client.messages.take()) {
      client.send({ type: 'error', code: 'rate_limited', message: 'Slow down a little.' });
      return client.pending;
    }
    client.pending = client.pending.then(() => this.process(client, raw));
    return client.pending;
  }

  // ───── timers

  /** Pushes fresh supply levels after territory changes. */
  flushNetworks() {
    const { world, pool } = this.services;
    const started = performance.now();
    do {
      const { jobs, epoch, empty } = world.pendingNetworks(1);
      for (const update of empty) this.publishNetwork(update);
      const job = jobs[0];
      if (!job) return;
      if (!pool || job.cells.length < OFFLOAD_CELLS) {
        const update = world.applyNetwork(job, epoch, world.compute(job));
        if (update) this.publishNetwork(update);
        continue;
      }
      pool
        .run({ job, params: this.engine.rules, map: this.engine.record.map, mapKey: this.engine.mapKey })
        .then((network) => {
          const update = world.applyNetwork(job, epoch, network);
          if (update) this.publishNetwork(update);
        })
        .catch((error) => {
          logFailure(error);
          world.applyNetwork(job, epoch, null);
        });
    } while (performance.now() - started < NETWORK_SLICE_MS);
  }

  private publishNetwork(update: NetworkUpdate) {
    if (update.changed.length) this.publishCells({ cells: update.changed, removed: [], players: [] }, null);
    for (const member of update.members) {
      this.toPlayer(member, { type: 'network', network: update.summary });
      this.sendSelf(member);
    }
  }

  flushHovers() {
    // Other people's cursors are the first thing to go when the server is stretched.
    if (this.gateway.load() !== 'normal') this.staleHovers.clear();
    if (!this.staleHovers.size) return;
    // One pass over everyone, however many areas changed: the cost grows with players, not players times areas.
    const byArea = new Map<string, Extract<ServerMessage, { type: 'hovers' }>['hovers']>();
    for (const other of this.clients) {
      if (!other.playerId || !other.hover) continue;
      const chunk = chunkOf(other.hover);
      if (!this.staleHovers.has(chunk) || !this.byChunk.has(chunk)) continue;
      let hovers = byArea.get(chunk);
      if (!hovers) byArea.set(chunk, (hovers = []));
      if (hovers.length === HOVERS_PER_CHUNK) continue;
      const { name, color } = this.services.world.view(other.playerId);
      hovers.push({ playerId: other.playerId, name, color, cell: other.hover });
    }
    for (const chunk of this.staleHovers) {
      const watchers = this.byChunk.get(chunk);
      // An area with no pointers left is still sent, so old ones are cleared from screens.
      if (watchers) this.send(watchers, { type: 'hovers', chunk, hovers: byArea.get(chunk) ?? [] });
    }
    this.staleHovers.clear();
  }

  tick() {
    const { world } = this.services;
    if (world.rollSeasonIfDue()) {
      log.info('season started', { season: world.season.number });
      this.broadcast({ type: 'season', season: world.season, history: world.history });
      for (const client of this.clients) {
        for (const chunk of client.chunks) this.sendChunk(client, chunk);
      }
      for (const id of this.byPlayer.keys()) {
        this.sendSelf(id);
        this.toPlayer(id, { type: 'player', player: world.view(id) });
        this.toPlayer(id, {
          type: 'network',
          network: { supply: [0, 0, 0, 0], chokepoints: [], seaLanes: [], nextWither: null },
        });
      }
    }
    if (this.presenceDirty) {
      this.presenceDirty = false;
      this.broadcast(this.presence());
    }
  }

  publishStandings() {
    const { world } = this.services;
    if (this.sentRevision === world.revision || !this.clients.size) return;
    this.sentRevision = world.revision;
    this.broadcast({ type: 'leaderboard', entries: world.standings() });
  }

  witherLand() {
    const changes = this.services.world.wither();
    if (!changes.removed.length) return;
    this.publishCells(changes, null);
    for (const id of changes.players) {
      this.sendSelf(id);
      this.toPlayer(id, { type: 'notice', text: 'Cut-off land has returned to the wild.', tone: 'bad' });
    }
  }

  /** Call after anything about a player's public face changes. */
  playerChanged(id: string) {
    this.broadcast({ type: 'player', player: this.services.world.view(id) });
    void this.announceBanner(id).catch(logFailure);
  }

  // ───── messages

  private async process(client: Client, raw: string) {
    if (client.closed) return;
    try {
      const parsed = clientMessage.safeParse(JSON.parse(raw));
      if (!parsed.success)
        throw new GameError(
          'bad_request',
          describeInvalid(parsed.error.issues[0]?.path[0] as string | number | undefined),
        );
      await this.handle(client, parsed.data);
    } catch (error) {
      if (error instanceof GameError) {
        client.send({ type: 'error', code: error.code, message: error.message });
      } else if (error instanceof SyntaxError) {
        client.send({ type: 'error', code: 'bad_request', message: 'Unreadable message.' });
      } else {
        logFailure(error);
        client.send({ type: 'error', code: 'server', message: 'Something went wrong. Try again.' });
      }
    }
  }

  private async handle(client: Client, message: ParsedClientMessage) {
    switch (message.type) {
      case 'ping':
        return client.send({ type: 'pong' });
      case 'hello':
        if (message.token) return this.signIn(client, message.token);
        if (!client.admitted) {
          client.send({
            type: 'error',
            code: 'no_room',
            message: 'This room is private. Sign in and join with its code.',
          });
        }
        return;
      case 'watch':
        return client.admitted ? this.watch(client, message.chunks) : undefined;
    }

    const { world, social } = this.services;
    const playerId = client.playerId;
    if (!playerId) throw new GameError('unauthorized', 'Sign in to start playing.');
    if ('cell' in message && message.cell && !isWorldCell(message.cell)) {
      throw new GameError('bad_request', 'That is not a place on this map.');
    }

    switch (message.type) {
      case 'hover': {
        if (client.hover === message.cell) return;
        if (client.hover) this.staleHovers.add(chunkOf(client.hover));
        client.hover = message.cell;
        if (message.cell) this.staleHovers.add(chunkOf(message.cell));
        return;
      }
      case 'move': {
        const victim = world.cellRecord(message.cell)?.owner;
        const founded = !world.capitalOf(playerId);
        const result = world.move(playerId, message.cell);
        if (founded) this.announcePlayer(playerId, message.cell);
        this.afterMove(playerId, result);
        if (victim && victim !== playerId) {
          this.toPlayer(victim, {
            type: 'notice',
            text: `${world.view(playerId).name} took one of your cells.`,
            tone: 'bad',
            cell: message.cell,
          });
        }
        if (founded) await this.announceBanner(playerId);
        return;
      }
      case 'depot':
        return this.afterMove(playerId, world.buildDepot(playerId, message.cell));
      case 'sweep':
        return this.afterMove(playerId, world.sweep(playerId, message.cell));
      case 'resettle': {
        const result = world.resettle(playerId, message.cell);
        this.afterMove(playerId, result);
        this.announcePlayer(playerId, message.cell);
        return this.announceBanner(playerId);
      }
      case 'chat.open': {
        const { chat } = this.gateway.shared as Shared;
        const allowed: string[] = [];
        for (const channel of message.channels) {
          // One that is no longer open to them is left out rather than failing the rest.
          if (await chat.access(playerId, channel).catch(() => null)) allowed.push(channel);
        }
        if (!client.closed) this.gateway.listen(client, allowed);
        return;
      }
      case 'chat.typing': {
        if (!client.channels.has(message.channel)) return;
        this.throttle('typing', playerId, TYPING_GAP_MS, true);
        const { gameId, name } = world.view(playerId);
        this.gateway.publish(
          message.channel,
          { type: 'chat.typing', channel: message.channel, gameId, name },
          playerId,
        );
        return;
      }
      case 'emote': {
        this.throttle('shout', playerId, LIMITS.shoutIntervalMs);
        const { shout, bannerId } = world.shout(playerId, message.emote.name, message.channel, message.emote);
        const audience = new Set(this.byPlayer.get(playerId));
        if (bannerId) {
          for (const member of world.memberIds(bannerId))
            for (const c of this.byPlayer.get(member) ?? []) audience.add(c);
        } else if (shout.cell) {
          // Nearby means anyone looking there, or living in the same wider area.
          for (const c of this.byChunk.get(chunkOf(shout.cell)) ?? []) audience.add(c);
          const area = tileOf(shout.cell);
          for (const [id, own] of this.byPlayer) {
            const capital = world.capitalOf(id);
            if (capital && tileOf(capital) === area) for (const c of own) audience.add(c);
          }
        }
        for (const c of audience) {
          if (!c.playerId || !social.separated(playerId, c.playerId)) c.send({ type: 'shout', shout });
        }
        return;
      }
      case 'flare': {
        this.throttle('flare', playerId, LIMITS.flareIntervalMs);
        const { name, color, bannerId } = world.view(playerId);
        const audience = new Set([
          ...(this.byChunk.get(chunkOf(message.cell)) ?? []),
          ...(this.byPlayer.get(playerId) ?? []),
        ]);
        if (bannerId) {
          for (const member of world.memberIds(bannerId))
            for (const c of this.byPlayer.get(member) ?? []) audience.add(c);
        }
        for (const c of audience) {
          if (!c.playerId || !social.separated(playerId, c.playerId)) {
            c.send({ type: 'flare', playerId, name, color, cell: message.cell });
          }
        }
        return;
      }
      case 'probe': {
        this.throttle('probe', playerId, PROBE_GAP_MS, true);
        const found = world.probe(playerId, message.cell);
        if (found) {
          this.toPlayer(playerId, { type: 'discovery', ...found });
          this.sendSelf(playerId);
        }
        return;
      }
      case 'landfall': {
        if (world.capitalOf(playerId))
          throw new GameError('illegal_move', 'You already have a capital this season.');
        this.throttle('landfall', playerId, LANDFALL_GAP_MS);
        const own = world.bannerOf(playerId);
        const invited = message.invite ? world.bannerByCode(message.invite) : undefined;
        const friends = [
          ...(own?.members.map((m) => m.id) ?? []),
          ...(invited ? world.memberIds(invited.id) : []),
        ].flatMap((id) => (id === playerId ? [] : (world.capitalOf(id) ?? [])));
        const options = suggestLandfall({
          atlas: this.services.atlas,
          regions: this.engine.regions(),
          spacing: this.engine.rules.capitalSpacing,
          capitals: world.capitalCells(),
          friends,
          taken: world.isTaken,
          random: Math.random,
        });
        return client.send({
          type: 'landfall',
          options: options.map(({ cell, lat, lng, reasons }) => ({ cell, lat, lng, reasons })),
        });
      }
      case 'banner.create':
        world.createBanner(playerId, message.name);
        return this.bannerSwitched(playerId, null);
      case 'banner.join':
        world.joinBanner(playerId, message.code);
        return this.bannerSwitched(playerId, null);
      case 'banner.leave':
        return this.bannerSwitched(playerId, world.leaveBanner(playerId));
    }
  }

  private async signIn(client: Client, token: string) {
    if (client.playerId) throw new GameError('bad_request', 'Already signed in.');
    const { accounts, world, social } = this.services;
    const playerId = await accounts.verify(token);
    if (!playerId) throw new GameError('session_expired', 'Your session ended. Sign in again.');
    if (!world.hasPlayer(playerId)) {
      client.send({ type: 'error', code: 'no_room', message: 'You are not a member of this room.' });
      return;
    }
    if (!client.admitted) this.admit(client);
    const unread = await social.unreadCount(playerId);
    if (client.closed) return;

    const away = this.isOnline(playerId) ? null : world.takeAwayReport(playerId);
    client.playerId = playerId;
    let own = this.byPlayer.get(playerId);
    if (!own) this.byPlayer.set(playerId, (own = new Set()));
    if (own.size >= CONNECTIONS_PER_PLAYER) {
      const oldest = own.values().next().value as Client;
      oldest.send({
        type: 'error',
        code: 'rate_limited',
        message: 'Closed here because you opened holdyour.space in too many places.',
      });
      oldest.transport.close();
      this.disconnect(oldest);
      this.byPlayer.set(playerId, own);
    }
    own.add(client);
    this.presenceDirty = true;

    client.send({
      type: 'welcome',
      now: Date.now(),
      self: world.self(playerId),
      player: world.view(playerId),
      away,
      unread,
      shouts: world.recentShouts(playerId),
    });
    const network = world.networkOf(playerId);
    if (network) client.send({ type: 'network', network });
    await this.announceBanner(playerId);
    if (!world.bannerOf(playerId)) client.send({ type: 'banner', banner: null });
  }

  private watch(client: Client, chunks: string[]) {
    const next = new Set(chunks);
    for (const chunk of client.chunks) {
      if (next.has(chunk)) continue;
      const watchers = this.byChunk.get(chunk);
      watchers?.delete(client);
      if (!watchers?.size) this.byChunk.delete(chunk);
    }
    const empty: string[] = [];
    for (const chunk of next) {
      if (client.chunks.has(chunk)) continue;
      let watchers = this.byChunk.get(chunk);
      if (!watchers) this.byChunk.set(chunk, (watchers = new Set()));
      watchers.add(client);
      const contents = this.services.world.chunkContents(chunk);
      if (contents.cells.length) client.send({ type: 'chunk', chunk, ...contents });
      else empty.push(chunk);
    }
    if (empty.length) client.send({ type: 'empty', chunks: empty });
    client.chunks = next;
  }

  private sendChunk(client: Client, chunk: string) {
    client.send({ type: 'chunk', chunk, ...this.services.world.chunkContents(chunk) });
  }

  private afterMove(playerId: string, result: MoveResult) {
    this.publishCells(result, { by: playerId, kind: result.kind });
    for (const id of result.players) this.sendSelf(id);
  }

  /** Sends each chunk's changes only to the clients looking at that chunk. */
  private publishCells(changes: CellChanges, action: Extract<ServerMessage, { type: 'cells' }>['action']) {
    const { world } = this.services;
    const batches = new Map<string, { changes: string[]; removed: string[] }>();
    const batch = (cell: string) => {
      const chunk = chunkOf(cell);
      let entry = batches.get(chunk);
      if (!entry) batches.set(chunk, (entry = { changes: [], removed: [] }));
      return entry;
    };
    for (const cell of changes.cells) batch(cell).changes.push(cell);
    for (const cell of changes.removed) batch(cell).removed.push(cell);

    for (const [chunk, entry] of batches) {
      const audience = new Set(this.byChunk.get(chunk));
      // The mover always hears back, even if their view has not caught up.
      if (action) for (const c of this.byPlayer.get(action.by) ?? []) audience.add(c);
      if (!audience.size) continue;
      const records = entry.changes.flatMap((c) => world.cellRecord(c) ?? []);
      const owners = new Set(records.map((r) => r.owner));
      if (action) owners.add(action.by);
      this.send(audience, {
        type: 'cells',
        changes: records,
        removed: entry.removed,
        players: [...owners].map((id) => world.view(id)),
        action,
      });
    }
  }

  /** Tells the player, their banner and whoever is looking at the place. */
  private announcePlayer(playerId: string, cell: string) {
    const { world } = this.services;
    const view = world.view(playerId);
    const audience = new Set([
      ...(this.byChunk.get(chunkOf(cell)) ?? []),
      ...(this.byPlayer.get(playerId) ?? []),
    ]);
    if (view.bannerId) {
      for (const member of world.memberIds(view.bannerId))
        for (const c of this.byPlayer.get(member) ?? []) audience.add(c);
    }
    this.send(audience, { type: 'player', player: view });
  }

  private async bannerSwitched(playerId: string, left: string | null) {
    this.gateway.revokeTeams(
      playerId,
      this.engine.record.id,
      this.services.world.bannerOf(playerId)?.banner.id ?? null,
    );
    this.broadcast({ type: 'player', player: this.services.world.view(playerId) });
    if (left) {
      this.toPlayer(playerId, { type: 'banner', banner: null });
      const remaining = this.services.world.memberIds(left)[0];
      if (remaining) await this.announceBanner(remaining);
    } else await this.announceBanner(playerId);
    this.sendSelf(playerId);
  }

  private async announceBanner(playerId: string) {
    const { world, social } = this.services;
    const current = world.bannerOf(playerId);
    if (!current || !current.members.some((m) => this.byPlayer.has(m.id))) return;
    const people = await social.summaries(current.members.map((m) => m.id));
    const view: BannerView = {
      id: current.banner.id,
      name: current.banner.name,
      code: current.banner.code,
      members: current.members.flatMap((member) => {
        const summary = people.get(member.id);
        return summary ? [{ ...summary, capital: member.capital }] : [];
      }),
    };
    for (const member of current.members) {
      if (world.bannerOf(member.id)?.banner.id === view.id)
        this.toPlayer(member.id, { type: 'banner', banner: view });
    }
  }

  private throttle(kind: string, playerId: string, intervalMs: number, quiet = false) {
    const key = `${kind}:${playerId}`;
    const now = Date.now();
    if (now - (this.lastUsed.get(key) ?? 0) < intervalMs) {
      throw new GameError(
        'rate_limited',
        quiet ? 'Slow down a little.' : 'Give it a moment before doing that again.',
      );
    }
    if (this.lastUsed.size > 50_000) this.lastUsed.clear();
    this.lastUsed.set(key, now);
  }

  private presence(): ServerMessage {
    let watching = 0;
    for (const c of this.clients) if (!c.playerId) watching += 1;
    return { type: 'presence', online: this.byPlayer.size, watching };
  }

  /** Notes that a player's numbers changed. Several changes close together are sent as one. */
  sendSelf(playerId: string) {
    if (this.byPlayer.has(playerId)) this.staleSelves.add(playerId);
  }

  flushSelves() {
    for (const playerId of this.staleSelves) {
      if (!this.byPlayer.has(playerId) || !this.services.world.hasPlayer(playerId)) continue;
      this.toPlayer(playerId, { type: 'self', now: Date.now(), self: this.services.world.self(playerId) });
    }
    this.staleSelves.clear();
  }

  toPlayer(playerId: string, message: ServerMessage) {
    this.send(this.byPlayer.get(playerId) ?? [], message);
  }

  broadcast(message: ServerMessage) {
    this.send(
      [...this.clients].filter((c) => c.admitted),
      message,
    );
  }

  private send(audience: Iterable<Client>, message: ServerMessage) {
    const data = JSON.stringify(message);
    for (const client of audience) client.transport.send(data);
  }
}

const logFailure = (error: unknown) =>
  log.error('realtime handling failed', { error: (error as Error).stack });

function describeInvalid(field: string | number | undefined): string {
  if (field === 'name') return 'Banner names are 3 to 24 characters.';
  if (field === 'text') return `Messages are 1 to ${LIMITS.shoutMax} characters.`;
  if (field === 'code' || field === 'invite') return 'That invite code is not valid.';
  return 'That request was not valid.';
}
