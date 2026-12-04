import {
  type Atlas,
  type AwayReport,
  type BannerView,
  type CellRecord,
  DEFAULT_RULES,
  type Discovery,
  type FocusPeer,
  type LandfallOption,
  type LeaderEntry,
  type Move,
  type MoveInput,
  type NetworkSummary,
  PUBLIC_ROOM_ID,
  type PlayerView,
  type RoomInfo,
  type SeasonResult,
  type SeasonView,
  type Self,
  type ServerMessage,
  type Shout,
  areAllies,
  chunkOf,
  chunksWithin,
  energyStats,
  evaluateMove,
  evaluateSweep,
  levelFor,
  makeAtlas,
  regenerate,
  titleFor,
} from '@hexhold/shared';
import { alerts } from './alerts.svelte';
import { worldData } from './world.svelte';

export interface Notice {
  id: number;
  text: string;
  tone: 'info' | 'good' | 'bad';
  cell?: string;
  gameId?: string;
}

/** Things the map animates as they happen. */
export type Effect =
  | { type: 'cell'; cell: string; color: string }
  | { type: 'flare'; cell: string; color: string; name: string }
  | { type: 'shout'; shout: Shout }
  | { type: 'discovery'; cell: string; id: string };

const SHOUT_LIMIT = 60;
const NOTICE_MS = 5200;
const EMPTY_NETWORK: NetworkSummary = {
  supply: [0, 0, 0, 0],
  chokepoints: [],
  seaLanes: [],
  nextWither: null,
};

class Game {
  status = $state<'connecting' | 'online' | 'offline'>('connecting');
  room = $state.raw<RoomInfo | null>(null);
  /** Who in this room is in a focus session right now. */
  focusing = $state.raw<FocusPeer[]>([]);
  /** Bumped when the room's sprint changes. */
  sprintSignal = $state(0);
  season = $state.raw<SeasonView | null>(null);
  history = $state.raw<SeasonResult[]>([]);
  leaderboard = $state.raw<LeaderEntry[]>([]);
  online = $state(0);
  watching = $state(0);
  self = $state.raw<Self | null>(null);
  me = $state.raw<PlayerView | null>(null);
  banner = $state.raw<BannerView | null>(null);
  network = $state.raw<NetworkSummary>(EMPTY_NETWORK);
  shouts = $state.raw<Shout[]>([]);
  away = $state.raw<AwayReport | null>(null);
  /** When a presence check is waiting, the moment it expires. */
  checkDue = $state<number | null>(null);
  /** Set by the chat module, which listens for its own messages. */
  onChat: (message: ServerMessage) => void = () => {};
  discovery = $state.raw<{ discovery: Discovery; xp: number } | null>(null);
  landfall = $state.raw<LandfallOption[] | null>(null);
  unread = $state(0);
  /** Bumped by every incoming direct message so open conversations can reload. */
  inbox = $state.raw<{ from: string; at: number } | null>(null);
  notices = $state<Notice[]>([]);
  invite = $state<string | null>(null);
  /** An invite code to a room, taken from the link that opened the app. */
  roomInvite = $state<string | null>(null);
  /** A room named by the link that opened the app. */
  roomLink = $state<string | null>(null);
  /** Counts up each time the room's shared music changes. */
  musicSignal = $state(0);
  now = $state(Date.now());

  /** Only the parts of the world currently on screen. */
  readonly cells = new Map<string, CellRecord>();
  readonly players = new Map<string, PlayerView>();
  private readonly chunkCells = new Map<string, Set<string>>();
  private readonly capitals = new Map<string, string>();
  revision = $state(0);
  hovers = new Map<string, Extract<ServerMessage, { type: 'hovers' }>['hovers']>();

  private skew = 0;
  private lastProbe: string | null = null;
  private noticeId = 0;
  private readonly listeners = new Set<(effect: Effect) => void>();

  rules = $derived(this.room?.rules ?? DEFAULT_RULES);
  isPublic = $derived((this.room?.id ?? PUBLIC_ROOM_ID) === PUBLIC_ROOM_ID);
  /** The ground of this room: the Earth, a part of it, or a generated world. */
  atlas = $derived.by((): Atlas => (this.room ? makeAtlas(worldData.earth, this.room.map) : worldData.earth));
  /** My own running session, as the rest of the room sees it. */
  myFocus = $derived(
    this.focusing.find((p) => p.gameId === this.self?.gameId && p.endsAt > this.now) ?? null,
  );

  level = $derived(this.self ? levelFor(this.self.xp) : 1);
  title = $derived(titleFor(this.level));

  energy = $derived.by(() => {
    if (!this.self) return null;
    const { max, regenMs } = energyStats(this.rules, this.self.stats.wonders);
    const current = regenerate(this.rules, this.self.energy, this.self.stats.wonders, this.now);
    const progress = current.value >= max || !regenMs ? 0 : Math.min(1, (this.now - current.at) / regenMs);
    const supplies = this.self.supplies;
    return { value: current.value, max, regenMs, progress, supplies, spendable: current.value + supplies };
  });

  constructor() {
    setInterval(() => this.tickClock(), 250);
  }

  private tickClock() {
    this.now = Date.now() + this.skew;
  }

  private syncClock(serverNow: number) {
    this.skew = serverNow - Date.now();
    this.tickClock();
  }

  subscribe(listener: (effect: Effect) => void) {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  emit(effect: Effect) {
    for (const listener of this.listeners) listener(effect);
  }

  notify(text: string, tone: Notice['tone'] = 'info', extra: Pick<Notice, 'cell' | 'gameId'> = {}) {
    const id = ++this.noticeId;
    this.notices = [...this.notices.filter((n) => n.text !== text), { id, text, tone, ...extra }].slice(-3);
    setTimeout(() => this.dismiss(id), NOTICE_MS);
  }

  dismiss(id: number) {
    this.notices = this.notices.filter((n) => n.id !== id);
  }

  probed(cell: string) {
    this.lastProbe = cell;
  }

  capitalOwner = (cell: string) => this.capitals.get(cell);

  isMine(cell: string) {
    return !!this.self && this.cells.get(cell)?.owner === this.self.id;
  }

  isAlly(ownerId: string) {
    return !!this.me && areAllies(this.me.id, ownerId, (id) => this.holder(id));
  }

  private holder = (id: string) => (id === this.me?.id ? this.me : this.players.get(id));

  private harbourCache: { revision: number; list: string[] } = { revision: -1, list: [] };

  private harbours(): string[] {
    if (this.harbourCache.revision !== this.revision) {
      const list: string[] = [];
      for (const record of this.cells.values()) {
        if (
          record.depot &&
          record.supply > 0 &&
          this.isAlly(record.owner) &&
          this.atlas.get(record.cell)?.coast
        ) {
          list.push(record.cell);
        }
      }
      this.harbourCache = { revision: this.revision, list };
    }
    return this.harbourCache.list;
  }

  private moveInput(cell: string): MoveInput | null {
    if (!this.me) return null;
    return {
      rules: this.rules,
      atlas: this.atlas,
      cell,
      playerId: this.me.id,
      at: (c) => this.cells.get(c),
      holders: this.holder,
      capitalOwner: this.capitalOwner,
      now: this.now,
      heldNear: (from, range) =>
        chunksWithin(from, range).flatMap((c) => [...(this.chunkCells.get(c) ?? [])]),
      harbours: this.harbours(),
    };
  }

  /** What taking this cell would do and cost, using the same rules as the server. */
  preview(cell: string): Move | null {
    const input = this.moveInput(cell);
    return input ? evaluateMove(input) : null;
  }

  previewSweep(cell: string) {
    const input = this.moveInput(cell);
    return input ? evaluateSweep(input) : null;
  }

  /** Clears everything tied to the room being left. */
  leaveRoom() {
    this.signOut();
    this.room = null;
    this.season = null;
    this.history = [];
    this.leaderboard = [];
    this.focusing = [];
    this.cells.clear();
    this.players.clear();
    this.chunkCells.clear();
    this.capitals.clear();
    this.hovers.clear();
    this.revision++;
  }

  /** Forgets cells outside the watched area. */
  keepChunks(chunks: ReadonlySet<string>) {
    let dropped = false;
    for (const [chunk, cells] of this.chunkCells) {
      if (chunks.has(chunk)) continue;
      for (const cell of cells) this.cells.delete(cell);
      this.chunkCells.delete(chunk);
      this.hovers.delete(chunk);
      dropped = true;
    }
    if (dropped) this.revision++;
  }

  signOut() {
    this.self = null;
    this.me = null;
    this.banner = null;
    this.network = EMPTY_NETWORK;
    this.away = null;
    this.landfall = null;
    this.unread = 0;
    this.checkDue = null;
    this.shouts = [];
    this.revision++;
  }

  private remember(player: PlayerView) {
    const previous = this.players.get(player.id);
    if (previous?.capital) this.capitals.delete(previous.capital);
    this.players.set(player.id, player);
    if (player.capital) this.capitals.set(player.capital, player.id);
    if (player.id === this.self?.id) this.me = player;
  }

  private put(record: CellRecord) {
    this.cells.set(record.cell, record);
    const chunk = chunkOf(record.cell);
    let set = this.chunkCells.get(chunk);
    if (!set) this.chunkCells.set(chunk, (set = new Set()));
    set.add(record.cell);
  }

  private drop(cell: string) {
    this.cells.delete(cell);
    this.chunkCells.get(chunkOf(cell))?.delete(cell);
  }

  apply(message: ServerMessage) {
    switch (message.type) {
      case 'hello':
        this.syncClock(message.now);
        this.room = message.room;
        this.season = message.season;
        this.history = message.history;
        this.leaderboard = message.leaderboard;
        break;
      case 'welcome':
        this.syncClock(message.now);
        this.self = message.self;
        this.remember(message.player);
        this.me = message.player;
        this.away = message.away;
        this.unread = message.unread;
        this.shouts = message.shouts;
        this.revision++;
        break;
      case 'self':
        this.syncClock(message.now);
        this.self = message.self;
        break;
      case 'chunk': {
        for (const cell of this.chunkCells.get(message.chunk) ?? []) this.cells.delete(cell);
        this.chunkCells.set(message.chunk, new Set());
        for (const player of message.players) this.remember(player);
        for (const record of message.cells) this.put(record);
        this.revision++;
        break;
      }
      case 'empty':
        for (const chunk of message.chunks) {
          for (const cell of this.chunkCells.get(chunk) ?? []) this.cells.delete(cell);
          this.chunkCells.set(chunk, new Set());
        }
        this.revision++;
        break;
      case 'cells': {
        for (const player of message.players) this.remember(player);
        for (const cell of message.removed) this.drop(cell);
        for (const record of message.changes) {
          this.put(record);
          const color = message.action && this.players.get(message.action.by)?.color;
          if (color) this.emit({ type: 'cell', cell: record.cell, color });
        }
        this.revision++;
        break;
      }
      case 'player':
        this.remember(message.player);
        this.revision++;
        break;
      case 'network':
        this.network = message.network;
        this.revision++;
        break;
      case 'leaderboard':
        this.leaderboard = message.entries;
        break;
      case 'presence':
        this.online = message.online;
        this.watching = message.watching;
        break;
      case 'hovers':
        this.hovers.set(message.chunk, message.hovers);
        break;
      case 'shout':
        this.shouts = [...this.shouts, message.shout].slice(-SHOUT_LIMIT);
        this.emit({ type: 'shout', shout: message.shout });
        break;
      case 'flare':
        this.emit({ type: 'flare', cell: message.cell, color: message.color, name: message.name });
        break;
      case 'banner':
        this.banner = message.banner;
        break;
      case 'direct':
        this.unread++;
        this.inbox = { from: message.from.gameId, at: message.message.at };
        this.notify(`New message from ${message.from.name}`, 'info', { gameId: message.from.gameId });
        alerts.message(message.from.name, 'Sent you a message', `dm:${message.from.gameId}`);
        break;
      case 'notice':
        this.notify(message.text, message.tone, { cell: message.cell, gameId: message.gameId });
        break;
      case 'discovery':
        this.discovery = { discovery: message.discovery, xp: message.xp };
        if (this.lastProbe) this.emit({ type: 'discovery', cell: this.lastProbe, id: message.discovery.id });
        break;
      case 'landfall':
        this.landfall = message.options;
        break;
      case 'season':
        if (this.season && this.season.number !== message.season.number) {
          this.notify(`Season ${message.season.number} has begun. The map is wild again.`, 'good');
        }
        this.season = message.season;
        this.history = message.history;
        break;
      case 'error':
        this.notify(message.message, 'bad');
        break;
      case 'focus':
        this.focusing = message.peers;
        break;
      case 'music':
        this.musicSignal++;
        break;
      case 'sprint':
        this.sprintSignal++;
        break;
      case 'reload':
        this.notify(message.reason, 'info');
        break;
      case 'chat.message':
      case 'chat.update':
      case 'chat.typing':
      case 'chat.mention':
        this.onChat(message);
        break;
      case 'checkin':
        this.checkDue = message.expiresAt;
        break;
      case 'announcement':
        if (this.room) this.room = { ...this.room, announcement: message.text };
        if (message.text) this.notify(`Room announcement: ${message.text}`, 'info');
        break;
      case 'pong':
        break;
    }
  }
}

export const game = new Game();
