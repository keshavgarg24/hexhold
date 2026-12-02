import { randomBytes, randomInt } from 'node:crypto';
import {
  type Atlas,
  type Avatar,
  type AwayReport,
  type CellRecord,
  DEPOT_REFUSAL_TEXT,
  type Discovery,
  type Emote,
  type HeatRow,
  LIMITS,
  type LeaderEntry,
  type MoveInput,
  type MoveKind,
  type Network,
  type NetworkSummary,
  type PlayerView,
  REFUSAL_TEXT,
  type Rules,
  type SeasonResult,
  type SeasonView,
  type Self,
  type Shout,
  XP,
  cellPoints,
  chunkOf,
  chunksWithin,
  computeNetwork,
  evaluateDepot,
  evaluateMove,
  evaluateSweep,
  heatRegionOf,
  isShielded,
  levelFor,
  regenerate,
  sideOf,
  startingLand,
  tileOf,
  wonderAt,
  wonderCells,
} from '@hexhold/shared';
import { GameError } from './errors';
import { SECRETS, secretById } from './secrets';
import {
  type BannerState,
  type CellData,
  type ChangeBatch,
  type Identity,
  type PlayerState,
  RESULT_HISTORY,
  SHOUT_HISTORY,
  type ShoutState,
  type WorldSnapshot,
  emptyStats,
} from './state';

const INVITE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const FALLBACK_COLOR = '#f4f1e8';
/** A side's supply is recalculated at most this often, however fast it moves. */
const RECOMPUTE_GAP_MS = 800;
/** Taking the same cell back and forth earns experience only this often. */
const XP_COOLDOWN_MS = 30 * 60_000;
const CHOKEPOINTS_SHOWN = 12;
const SEA_LANES_SHOWN = 80;
const LEADERS_SHOWN = 20;
/** A capture's mark on the battle heat halves this often. */
const BATTLE_HALF_LIFE_MS = 30 * 60_000;

const newId = () => randomBytes(9).toString('base64url');
const newInviteCode = () =>
  Array.from({ length: 6 }, () => INVITE_ALPHABET[randomInt(INVITE_ALPHABET.length)]).join('');

export interface WorldOptions {
  atlas: Atlas;
  rules: Rules;
  /** Only the public world counts towards levels and hides secrets, so private rooms cannot be farmed. */
  isPublic: boolean;
  now?: () => number;
  isOnline?: (playerId: string) => boolean;
  /** Moves are refused while a focus session runs. */
  isFocusing?: (playerId: string) => boolean;
}

/** A supply calculation, plain enough to hand to another thread. */
export interface NetworkJob {
  side: string;
  cells: string[];
  capitals: string[];
  depots: string[];
}

export interface CellChanges {
  cells: string[];
  removed: string[];
  /** Players whose own numbers changed. */
  players: string[];
}

export interface MoveResult extends CellChanges {
  kind: MoveKind | 'depot' | 'sweep';
}

export interface NetworkUpdate {
  members: string[];
  summary: NetworkSummary;
  changed: string[];
}

const addTo = <K>(index: Map<K, Set<string>>, key: K, value: string) => {
  const set = index.get(key);
  if (set) set.add(value);
  else index.set(key, new Set([value]));
};

const removeFrom = <K>(index: Map<K, Set<string>>, key: K, value: string) => {
  const set = index.get(key);
  set?.delete(value);
  if (set && !set.size) index.delete(key);
};

export class World {
  season: SeasonView;
  history: SeasonResult[];
  private readonly atlas: Atlas;
  private readonly players = new Map<string, PlayerState>();
  private readonly banners = new Map<string, BannerState>();
  private readonly cells = new Map<string, CellData>();
  private readonly capitals = new Map<string, string>();
  private readonly owned = new Map<string, Set<string>>();
  private readonly chunks = new Map<string, Set<string>>();
  private readonly members = new Map<string, Set<string>>();
  private readonly cutCells = new Set<string>();
  private readonly staleSides = new Set<string>();
  private readonly computedAt = new Map<string, number>();
  private readonly networks = new Map<string, NetworkSummary>();
  private readonly xpClaims = new Map<string, number>();
  private shouts: ShoutState[];
  /** Raised whenever standings or the world overview may have moved. */
  revision = 1;

  private dirtySeason = false;
  private clearedCells = false;
  private readonly dirtyPlayers = new Set<string>();
  private readonly dirtyBanners = new Set<string>();
  private readonly removedBanners = new Set<string>();
  private readonly dirtyCells = new Set<string>();
  private readonly removedCells = new Set<string>();
  private readonly depotIndex = new Map<string, Set<string>>();
  /** Cells held in each area, by owner. Kept up to date so heat never needs a full scan. */
  private readonly areas = new Map<string, Map<string, number>>();
  private readonly battles = new Map<string, { heat: number; at: number }>();
  private readonly computing = new Set<string>();
  /** Raised when a season clears the map, so late results from before are discarded. */
  private epoch = 0;
  private newShouts: ShoutState[] = [];
  private newResults: SeasonResult[] = [];

  private readonly now: () => number;
  private readonly isOnline: (playerId: string) => boolean;
  readonly rules: Rules;
  private readonly isPublic: boolean;
  private readonly isFocusing: (playerId: string) => boolean;

  constructor(snapshot: WorldSnapshot | null, options: WorldOptions) {
    this.atlas = options.atlas;
    this.now = options.now ?? Date.now;
    this.isOnline = options.isOnline ?? (() => false);
    this.rules = options.rules;
    this.isPublic = options.isPublic;
    this.isFocusing = options.isFocusing ?? (() => false);
    const started = this.now();
    this.season = snapshot?.season ?? {
      number: 1,
      startedAt: started,
      endsAt: started + this.rules.seasonMs,
    };
    this.dirtySeason = !snapshot?.season;
    this.history = snapshot?.history ?? [];
    this.shouts = snapshot?.shouts ?? [];
    for (const banner of snapshot?.banners ?? []) this.banners.set(banner.id, banner);
    for (const player of snapshot?.players ?? []) {
      this.players.set(player.id, player);
      if (player.bannerId) addTo(this.members, player.bannerId, player.id);
      if (player.capital) this.capitals.set(player.capital, player.id);
      player.stats = { ...player.stats, cells: 0, points: 0 };
    }
    for (const [cell, data] of snapshot?.cells ?? []) {
      this.index(cell, data);
      this.staleSides.add(this.sideOfPlayer(data.owner));
    }
  }

  // ───── reading

  hasPlayer(id: string) {
    return this.players.has(id);
  }

  playerCount() {
    return this.players.size;
  }

  cellRecord(cell: string): CellRecord | null {
    const data = this.cells.get(cell);
    if (!data) return null;
    const { owner, wall, depot, supply } = data;
    return { cell, owner, wall, depot, supply };
  }

  view(id: string): PlayerView {
    const p = this.require(id);
    return {
      id,
      gameId: p.gameId,
      name: p.name,
      color: p.color,
      bannerId: p.bannerId,
      bannerName: p.bannerId ? (this.banners.get(p.bannerId)?.name ?? null) : null,
      capital: p.capital,
      avatar: p.avatar,
      level: levelFor(p.xp),
      shieldUntil: p.shieldUntil,
    };
  }

  self(id: string): Self {
    const player = this.settle(this.require(id));
    return {
      id,
      gameId: player.gameId,
      energy: { ...player.energy },
      supplies: player.supplies,
      xp: player.xp,
      stats: { ...player.stats, wonders: this.suppliedWonders(id) },
      depots: this.depotsOf(id),
    };
  }

  profileState(id: string) {
    const player = this.require(id);
    return {
      xp: player.xp,
      capital: player.capital,
      banner: player.bannerId ? (this.banners.get(player.bannerId)?.name ?? null) : null,
      stats: { ...player.stats, wonders: this.suppliedWonders(id) },
      discoveries: { ...player.discoveries },
    };
  }

  discoveries(id: string): Discovery[] {
    return Object.entries(this.require(id).discoveries).flatMap(([secretId, at]) => {
      const secret = secretById(secretId);
      return secret ? [{ id: secret.id, title: secret.title, text: secret.text, at }] : [];
    });
  }

  get secretCount() {
    return SECRETS.length;
  }

  bannerOf(id: string): { banner: BannerState; members: PlayerState[] } | null {
    const bannerId = this.require(id).bannerId;
    const banner = bannerId ? this.banners.get(bannerId) : undefined;
    if (!banner) return null;
    return { banner, members: this.memberIds(banner.id).map((m) => this.require(m)) };
  }

  bannerByCode(code: string) {
    return [...this.banners.values()].find((b) => b.code === code);
  }

  memberIds(side: string): string[] {
    if (this.banners.has(side)) return [...(this.members.get(side) ?? [])];
    return this.players.has(side) ? [side] : [];
  }

  chunkContents(chunk: string): { cells: CellRecord[]; players: PlayerView[] } {
    const cells = [...(this.chunks.get(chunk) ?? [])].map((c) => this.cellRecord(c) as CellRecord);
    return { cells, players: [...new Set(cells.map((c) => c.owner))].map((id) => this.view(id)) };
  }

  capitalCells(): string[] {
    return [...this.capitals.keys()];
  }

  capitalOf(id: string) {
    return this.players.get(id)?.capital ?? null;
  }

  isTaken = (cell: string) => this.cells.has(cell);

  networkOf(id: string): NetworkSummary | null {
    return this.networks.get(this.sideOfPlayer(id)) ?? null;
  }

  recentShouts(id: string, limit = 30): Shout[] {
    const player = this.require(id);
    const home = player.capital ? tileOf(player.capital) : null;
    return this.shouts
      .filter((s) =>
        s.channel === 'banner'
          ? !!player.bannerId && s.bannerId === player.bannerId
          : !!home && !!s.cell && tileOf(s.cell) === home,
      )
      .slice(-limit)
      .flatMap((s) => (this.players.has(s.playerId) ? [this.shoutView(s)] : []));
  }

  standings(): LeaderEntry[] {
    const sides = new Map<string, LeaderEntry & { best: number }>();
    for (const player of this.players.values()) {
      if (!player.stats.cells) continue;
      const side = sideOf(player);
      let entry = sides.get(side);
      if (!entry) {
        const banner = player.bannerId ? this.banners.get(player.bannerId) : undefined;
        entry = {
          side,
          isBanner: !!banner,
          name: banner?.name ?? player.name,
          color: player.color,
          score: 0,
          cells: 0,
          wonders: 0,
          capital: player.capital,
          gameId: banner ? null : player.gameId,
          best: -1,
        };
        sides.set(side, entry);
      }
      entry.score += player.stats.points;
      entry.cells += player.stats.cells;
      entry.wonders += this.suppliedWonders(player.id);
      // A banner flies the colour of whoever holds the most for it.
      if (player.stats.points > entry.best) {
        entry.best = player.stats.points;
        entry.color = player.color;
        entry.capital = player.capital;
      }
    }
    return [...sides.values()]
      .sort((a, b) => b.score - a.score || b.cells - a.cells || a.side.localeCompare(b.side))
      .slice(0, LEADERS_SHOWN)
      .map(({ best: _best, ...entry }) => entry);
  }

  /** Who holds each area, how much, and where captures have been happening. */
  heat(): HeatRow[] {
    const rows = new Map<string, HeatRow>();
    for (const [region, tally] of this.areas) {
      let leader = '';
      let most = 0;
      let held = 0;
      for (const [owner, count] of tally) {
        held += count;
        if (count > most) {
          most = count;
          leader = owner;
        }
      }
      const color = this.players.get(leader)?.color ?? FALLBACK_COLOR;
      rows.set(region, [region, held, color, Math.round((most / held) * 100) / 100, 0]);
    }
    const now = this.now();
    for (const [region, battle] of this.battles) {
      const heat = battle.heat * 0.5 ** ((now - battle.at) / BATTLE_HALF_LIFE_MS);
      if (heat < 0.1) {
        this.battles.delete(region);
        continue;
      }
      const row = rows.get(region) ?? [region, 0, FALLBACK_COLOR, 0, 0];
      row[4] = Math.round(heat * 10) / 10;
      rows.set(region, row);
    }
    return [...rows.values()];
  }

  // ───── players

  addPlayer(identity: Identity): PlayerState {
    const now = this.now();
    const player: PlayerState = {
      ...identity,
      bannerId: null,
      capital: null,
      energy: { value: this.rules.baseEnergy, at: now },
      supplies: 0,
      xp: 0,
      shieldUntil: 0,
      bannerChangedAt: 0,
      resettledAt: 0,
      lastSeen: now,
      stats: emptyStats(),
      discoveries: {},
      losses: {},
      withered: 0,
    };
    this.players.set(player.id, player);
    this.dirtyPlayers.add(player.id);
    return player;
  }

  setIdentity(id: string, change: { color?: string; avatar?: Avatar }) {
    const player = this.players.get(id);
    if (!player) return;
    Object.assign(player, change);
    this.revision++;
  }

  /** Takes a player and everything they hold out of the room. Returns the cells freed. */
  removePlayer(id: string): string[] {
    const player = this.players.get(id);
    if (!player) return [];
    if (player.bannerId) this.leaveBanner(id);
    const freed = [...(this.owned.get(id) ?? [])];
    for (const cell of freed) this.deleteCell(cell);
    if (player.capital) this.capitals.delete(player.capital);
    this.players.delete(id);
    this.dirtyPlayers.delete(id);
    this.networks.delete(id);
    this.staleSides.delete(id);
    this.shouts = this.shouts.filter((s) => s.playerId !== id);
    this.newShouts = this.newShouts.filter((s) => s.playerId !== id);
    this.revision++;
    return freed;
  }

  /** Rewards from a finished focus session. */
  grant(id: string, supplies: number, xp: number) {
    const player = this.players.get(id);
    if (!player) return;
    player.supplies = Math.min(this.rules.maxSupplies, player.supplies + supplies);
    if (this.isPublic) player.xp += xp;
    this.dirtyPlayers.add(id);
  }

  takeAwayReport(id: string): AwayReport | null {
    const player = this.require(id);
    const losses = Object.entries(player.losses)
      .map(([name, cells]) => ({ name, cells }))
      .sort((a, b) => b.cells - a.cells);
    if (!losses.length && !player.withered) return null;
    const report = { since: player.lastSeen, losses, withered: player.withered };
    player.losses = {};
    player.withered = 0;
    this.dirtyPlayers.add(id);
    return report;
  }

  markSeen(id: string) {
    const player = this.players.get(id);
    if (!player) return;
    player.lastSeen = this.now();
    this.dirtyPlayers.add(id);
  }

  // ───── moves

  move(playerId: string, cell: string): MoveResult {
    const player = this.mover(playerId);
    const now = this.now();
    const move = evaluateMove(this.moveInput(player, cell));
    if (!move.ok) throw new GameError('illegal_move', REFUSAL_TEXT[move.reason]);

    const previous = this.cells.get(cell);
    const rival = previous && previous.owner !== playerId ? this.players.get(previous.owner) : undefined;
    this.spend(player, move.cost);
    if (rival) this.settle(rival);

    if (move.kind === 'fortify') {
      const current = previous as CellData;
      this.setCell(cell, { ...current, wall: current.wall + 1 });
    } else {
      const founding = move.kind === 'found';
      if (founding) {
        player.capital = cell;
        player.shieldUntil = now + this.rules.shieldMs;
        this.capitals.set(cell, playerId);
      }
      // Supply starts as an estimate; the next network pass replaces it within a second.
      this.setCell(cell, { owner: playerId, wall: 0, depot: false, supply: founding ? 3 : 2, cutAt: null });
    }

    const affected = [playerId];
    if (rival) {
      affected.push(rival.id);
      // Attacking ends your own protection.
      player.shieldUntil = 0;
      player.stats.captured++;
      this.markBattle(cell, now);
      rival.stats.lost++;
      if (!this.isOnline(rival.id)) rival.losses[player.name] = (rival.losses[player.name] ?? 0) + 1;
      this.settle(rival);
      this.touch(rival);
    } else if (move.kind === 'claim' || move.kind === 'voyage') player.stats.claimed++;
    if (move.kind === 'voyage') player.stats.voyages++;

    const claimed = move.kind === 'found' ? this.claimStart(playerId, cell) : [cell];
    this.awardMoveXp(player, cell, move.kind);
    this.touch(player);
    return { kind: move.kind, cells: claimed, removed: [], players: affected };
  }

  /** Gives a new capital the wild land around it. Returns every cell it now holds, itself first. */
  private claimStart(playerId: string, capital: string): string[] {
    const land = startingLand(this.atlas, capital, this.rules, (c) => this.cells.has(c));
    for (const cell of land.slice(1)) {
      this.setCell(cell, { owner: playerId, wall: 0, depot: false, supply: 3, cutAt: null });
    }
    return land;
  }

  /** Moves a capital somewhere new, such as to where the player really is. The old land is given up. */
  resettle(playerId: string, cell: string): MoveResult {
    const player = this.mover(playerId);
    const now = this.now();
    if (!player.capital) throw new GameError('illegal_move', 'Found your capital first.');
    const wait = player.resettledAt + this.rules.resettleMs - now;
    if (wait > 0) {
      throw new GameError(
        'illegal_move',
        `You can move your capital again in ${Math.ceil(wait / 3_600_000)} h.`,
      );
    }
    const old = player.capital;
    // Judged as a founding, as though the player held nothing yet.
    const input = this.moveInput(player, cell);
    const verdict = evaluateMove({
      ...input,
      holders: (id) => (id === playerId ? { ...player, capital: null } : this.players.get(id)),
      at: (c) => (this.cells.get(c)?.owner === playerId ? undefined : this.cells.get(c)),
      capitalOwner: (c) => {
        const owner = this.capitals.get(c);
        return owner === playerId ? undefined : owner;
      },
    });
    const shelter = this.cells.get(cell);
    if (!verdict.ok) throw new GameError('illegal_move', REFUSAL_TEXT[verdict.reason]);
    if (shelter && shelter.owner !== playerId && isShielded(input, shelter.owner)) {
      throw new GameError('illegal_move', REFUSAL_TEXT.shielded);
    }

    const removed = [...(this.owned.get(playerId) ?? [])];
    for (const held of removed) this.deleteCell(held);
    this.capitals.delete(old);
    player.capital = cell;
    player.resettledAt = now;
    // Moving is not a way to get a fresh shield.
    this.capitals.set(cell, playerId);
    this.setCell(cell, { owner: playerId, wall: 0, depot: false, supply: 3, cutAt: null });
    const claimed = this.claimStart(playerId, cell);
    this.touch(player);
    return {
      kind: 'found',
      cells: claimed,
      removed: removed.filter((c) => !claimed.includes(c)),
      players: [playerId],
    };
  }

  /** Claims a wild cell and all its wild neighbours at once. */
  sweep(playerId: string, cell: string): MoveResult {
    const player = this.mover(playerId);
    const sweep = evaluateSweep(this.moveInput(player, cell));
    if (!sweep) throw new GameError('illegal_move', 'A sweep needs wild land next to your border.');
    this.spend(player, sweep.cost);
    for (const target of sweep.cells) {
      this.setCell(target, { owner: playerId, wall: 0, depot: false, supply: 2, cutAt: null });
      player.stats.claimed++;
      this.awardMoveXp(player, target, 'claim');
    }
    this.touch(player);
    return { kind: 'sweep', cells: sweep.cells, removed: [], players: [playerId] };
  }

  buildDepot(playerId: string, cell: string): MoveResult {
    const player = this.mover(playerId);
    const verdict = evaluateDepot({
      rules: this.rules,
      cell,
      playerId,
      at: (c) => this.cells.get(c),
      isCapital: this.capitals.has(cell),
      cellsHeld: player.stats.cells,
      depots: this.depotsOf(playerId),
    });
    if (!verdict.ok) throw new GameError('illegal_move', DEPOT_REFUSAL_TEXT[verdict.reason]);
    this.spend(player, verdict.cost);
    this.setCell(cell, { ...(this.cells.get(cell) as CellData), depot: true });
    if (this.isPublic) player.xp += XP.depot;
    this.touch(player);
    return { kind: 'depot', cells: [cell], removed: [], players: [playerId] };
  }

  /** Takes up to `limit` supply calculations that are due. Each must be passed back to applyNetwork. */
  pendingNetworks(limit = Number.POSITIVE_INFINITY): {
    jobs: NetworkJob[];
    epoch: number;
    empty: NetworkUpdate[];
  } {
    const now = this.now();
    const jobs: NetworkJob[] = [];
    const empty: NetworkUpdate[] = [];
    for (const side of this.staleSides) {
      // The rest wait their turn; the queue keeps its order, so none is starved.
      if (jobs.length >= limit) break;
      if (this.computing.has(side)) continue;
      if (now - (this.computedAt.get(side) ?? Number.NEGATIVE_INFINITY) < RECOMPUTE_GAP_MS) continue;
      this.staleSides.delete(side);
      this.computedAt.set(side, now);
      const members = this.memberIds(side);
      const cells: string[] = [];
      const depots: string[] = [];
      for (const member of members) {
        for (const cell of this.owned.get(member) ?? []) cells.push(cell);
        for (const cell of this.depotIndex.get(member) ?? []) depots.push(cell);
      }
      if (!cells.length) {
        this.networks.delete(side);
        if (members.length) {
          empty.push({
            members,
            changed: [],
            summary: { supply: [0, 0, 0, 0], chokepoints: [], seaLanes: [], nextWither: null },
          });
        }
        continue;
      }
      this.computing.add(side);
      jobs.push({
        side,
        cells,
        depots,
        capitals: members.flatMap((m) => this.players.get(m)?.capital ?? []),
      });
    }
    return { jobs, epoch: this.epoch, empty };
  }

  compute(job: NetworkJob): Network {
    return computeNetwork({
      atlas: this.atlas,
      cells: new Set(job.cells),
      capitals: job.capitals,
      depots: new Set(job.depots),
      params: this.rules,
    });
  }

  /** Records a finished calculation. A null result puts the side back in the queue. */
  applyNetwork(job: NetworkJob, epoch: number, network: Network | null): NetworkUpdate | null {
    this.computing.delete(job.side);
    if (epoch !== this.epoch) return null;
    if (!network) {
      this.staleSides.add(job.side);
      return null;
    }
    const now = this.now();
    const members = this.memberIds(job.side);
    if (!members.length) return null;
    const changed: string[] = [];
    const supply: NetworkSummary['supply'] = [0, 0, 0, 0];
    let nextWither: number | null = null;
    for (const [cell, level] of network.levels) {
      const data = this.cells.get(cell);
      // The map may have moved on while this was being worked out.
      if (!data || this.sideOfPlayer(data.owner) !== job.side) continue;
      supply[level]++;
      const cutAt = level === 0 ? (data.cutAt ?? now) : null;
      if (cutAt !== null) {
        this.cutCells.add(cell);
        nextWither = Math.min(nextWither ?? Number.POSITIVE_INFINITY, cutAt + this.rules.witherMs);
      } else this.cutCells.delete(cell);
      if (level === data.supply && cutAt === data.cutAt) continue;
      if (level !== data.supply) changed.push(cell);
      data.supply = level;
      data.cutAt = cutAt;
      this.dirtyCells.add(cell);
    }
    const summary: NetworkSummary = {
      supply,
      chokepoints: network.chokepoints.slice(0, CHOKEPOINTS_SHOWN),
      seaLanes: network.seaLanes.slice(0, SEA_LANES_SHOWN),
      nextWither,
    };
    this.networks.set(job.side, summary);
    return { members, changed, summary };
  }

  /** Recalculates supply here and now. */
  recompute(): NetworkUpdate[] {
    const { jobs, epoch, empty } = this.pendingNetworks();
    return [...empty, ...jobs.flatMap((job) => this.applyNetwork(job, epoch, this.compute(job)) ?? [])];
  }

  /** Returns long cut-off land to the wild. */
  wither(): CellChanges {
    const now = this.now();
    const removed: string[] = [];
    const affected = new Set<string>();
    for (const cell of this.cutCells) {
      const data = this.cells.get(cell);
      if (!data || data.cutAt === null) {
        this.cutCells.delete(cell);
        continue;
      }
      if (now - data.cutAt < this.rules.witherMs || this.capitals.has(cell)) continue;
      const owner = this.require(data.owner);
      this.settle(owner);
      if (!this.isOnline(owner.id)) owner.withered++;
      this.deleteCell(cell);
      removed.push(cell);
      affected.add(owner.id);
      this.touch(owner);
    }
    return { cells: [], removed, players: [...affected] };
  }

  probe(playerId: string, cell: string): { discovery: Discovery; xp: number } | null {
    const player = this.require(playerId);
    if (!this.isPublic) return null;
    const secret = SECRETS.find((s) => !player.discoveries[s.id] && s.found(cell, player.capital));
    if (!secret) return null;
    const at = this.now();
    player.discoveries[secret.id] = at;
    player.xp += XP.discovery;
    this.dirtyPlayers.add(playerId);
    return { discovery: { id: secret.id, title: secret.title, text: secret.text, at }, xp: XP.discovery };
  }

  shout(
    playerId: string,
    text: string,
    channel: 'local' | 'banner',
    emote: Emote | null = null,
  ): { shout: Shout; bannerId: string | null } {
    const player = this.require(playerId);
    if (channel === 'banner' && !player.bannerId)
      throw new GameError('banner', 'Join a banner to talk to it.');
    if (channel === 'local' && !player.capital) {
      throw new GameError('illegal_move', 'Found your capital before calling out.');
    }
    const state: ShoutState = {
      id: newId(),
      playerId,
      channel,
      bannerId: channel === 'banner' ? player.bannerId : null,
      cell: channel === 'local' ? player.capital : null,
      text,
      emote,
      at: this.now(),
    };
    this.shouts = [...this.shouts, state].slice(-SHOUT_HISTORY);
    this.newShouts.push(state);
    return { shout: this.shoutView(state), bannerId: state.bannerId };
  }

  // ───── banners

  createBanner(playerId: string, name: string): BannerState {
    const player = this.require(playerId);
    this.assertCanSwitchBanner(player);
    if (player.bannerId) throw new GameError('banner', 'Leave your banner before raising a new one.');
    if ([...this.banners.values()].some((b) => b.name.toLowerCase() === name.toLowerCase())) {
      throw new GameError('banner', 'A banner with that name already flies.');
    }
    let code = newInviteCode();
    while (this.bannerByCode(code)) code = newInviteCode();
    const banner = { id: newId(), name, code };
    this.banners.set(banner.id, banner);
    this.dirtyBanners.add(banner.id);
    this.setBanner(player, banner.id);
    return banner;
  }

  joinBanner(playerId: string, code: string): BannerState {
    const player = this.require(playerId);
    const banner = this.bannerByCode(code);
    if (!banner) throw new GameError('banner', 'That invite no longer works.');
    if (player.bannerId === banner.id) return banner;
    this.assertCanSwitchBanner(player);
    if (player.bannerId) throw new GameError('banner', 'Leave your current banner first.');
    if (this.memberIds(banner.id).length >= LIMITS.maxBannerSize) {
      throw new GameError('banner', `That banner is full (${LIMITS.maxBannerSize} members).`);
    }
    this.setBanner(player, banner.id);
    return banner;
  }

  /** Returns the banner left behind, so its remaining members can be told. */
  leaveBanner(playerId: string): string | null {
    const player = this.require(playerId);
    const bannerId = player.bannerId;
    if (!bannerId) return null;
    this.setBanner(player, null);
    if (!this.memberIds(bannerId).length) {
      this.banners.delete(bannerId);
      this.members.delete(bannerId);
      this.networks.delete(bannerId);
      this.staleSides.delete(bannerId);
      this.dirtyBanners.delete(bannerId);
      this.removedBanners.add(bannerId);
    }
    return bannerId;
  }

  // ───── seasons

  /** Closes the current season now; the next tick records it and begins another. */
  endSeason() {
    this.season.endsAt = this.now();
  }

  rollSeasonIfDue(): boolean {
    const now = this.now();
    if (now < this.season.endsAt) return false;

    const top = this.standings().slice(0, XP.seasonPlace.length);
    top.forEach((entry, place) => {
      for (const id of this.memberIds(entry.side)) {
        const player = this.require(id);
        if (!player.stats.cells) continue;
        if (this.isPublic) player.xp += XP.seasonPlace[place] ?? 0;
        if (place === 0) player.stats.seasonWins++;
        this.dirtyPlayers.add(id);
      }
    });
    if (top.length) {
      const result: SeasonResult = {
        season: this.season.number,
        endedAt: now,
        winners: top.map(({ name, color, score, isBanner }) => ({ name, color, score, isBanner })),
      };
      this.history = [result, ...this.history].slice(0, RESULT_HISTORY);
      this.newResults.push(result);
    }

    this.season = { number: this.season.number + 1, startedAt: now, endsAt: now + this.rules.seasonMs };
    this.epoch++;
    this.computing.clear();
    this.dirtySeason = true;
    for (const index of [
      this.cells,
      this.capitals,
      this.owned,
      this.chunks,
      this.networks,
      this.computedAt,
      this.depotIndex,
      this.areas,
      this.battles,
    ]) {
      index.clear();
    }
    this.cutCells.clear();
    this.staleSides.clear();
    this.xpClaims.clear();
    this.dirtyCells.clear();
    this.removedCells.clear();
    this.clearedCells = true;
    for (const player of this.players.values()) {
      if (!player.capital && !player.stats.cells) continue;
      player.capital = null;
      player.shieldUntil = 0;
      player.losses = {};
      player.withered = 0;
      player.energy = { value: this.rules.baseEnergy, at: now };
      player.stats.cells = 0;
      player.stats.points = 0;
      player.resettledAt = 0;
      this.dirtyPlayers.add(player.id);
    }
    this.revision++;
    return true;
  }

  // ───── saving

  drainChanges(): ChangeBatch | null {
    const batch: ChangeBatch = {
      season: this.dirtySeason ? { ...this.season } : null,
      clearCells: this.clearedCells,
      players: [...this.dirtyPlayers].flatMap((id) => {
        const p = this.players.get(id);
        return p ? [structuredClone(p)] : [];
      }),
      banners: [...this.dirtyBanners].flatMap((id) => {
        const b = this.banners.get(id);
        return b ? [{ ...b }] : [];
      }),
      removedBanners: [...this.removedBanners],
      cells: [...this.dirtyCells].flatMap((cell): [string, CellData][] => {
        const data = this.cells.get(cell);
        return data ? [[cell, { ...data }]] : [];
      }),
      removedCells: [...this.removedCells],
      shouts: this.newShouts,
      results: this.newResults,
    };
    const lists = [
      batch.players,
      batch.banners,
      batch.removedBanners,
      batch.cells,
      batch.removedCells,
      batch.shouts,
      batch.results,
    ];
    if (!batch.season && !batch.clearCells && lists.every((l) => !l.length)) return null;

    this.dirtySeason = false;
    this.clearedCells = false;
    for (const set of [
      this.dirtyPlayers,
      this.dirtyBanners,
      this.removedBanners,
      this.dirtyCells,
      this.removedCells,
    ]) {
      set.clear();
    }
    this.newShouts = [];
    this.newResults = [];
    return batch;
  }

  // ───── internals

  private require(id: string): PlayerState {
    const player = this.players.get(id);
    if (!player) throw new GameError('unauthorized', 'Sign in to start playing.');
    return player;
  }

  private sideOfPlayer(id: string): string {
    const player = this.players.get(id);
    return player ? sideOf(player) : id;
  }

  private shoutView(state: ShoutState): Shout {
    const player = this.require(state.playerId);
    return {
      id: state.id,
      playerId: state.playerId,
      gameId: player.gameId,
      name: player.name,
      color: player.color,
      text: state.text,
      channel: state.channel,
      cell: state.cell,
      emote: state.emote,
      avatar: player.avatar,
      at: state.at,
    };
  }

  private suppliedWonders(id: string): number {
    let held = 0;
    for (const cell of wonderCells().keys()) {
      const data = this.cells.get(cell);
      if (data?.owner === id && data.supply > 0) held++;
    }
    return held;
  }

  private depotsOf(id: string): string[] {
    return [...(this.depotIndex.get(id) ?? [])];
  }

  private markBattle(cell: string, now: number) {
    const region = heatRegionOf(cell);
    const previous = this.battles.get(region);
    const faded = previous ? previous.heat * 0.5 ** ((now - previous.at) / BATTLE_HALF_LIFE_MS) : 0;
    this.battles.set(region, { heat: faded + 1, at: now });
  }

  private mover(id: string): PlayerState {
    const player = this.require(id);
    if (this.isFocusing(id)) {
      throw new GameError('focusing', 'You are in a focus session. The map will wait until your timer ends.');
    }
    return player;
  }

  private *heldNear(cell: string, range: number): Iterable<string> {
    for (const chunk of chunksWithin(cell, range)) yield* this.chunks.get(chunk) ?? [];
  }

  private moveInput(player: PlayerState, cell: string): MoveInput {
    const holders = (id: string) => this.players.get(id);
    const members = player.bannerId ? this.memberIds(player.bannerId) : [player.id];
    return {
      rules: this.rules,
      atlas: this.atlas,
      cell,
      playerId: player.id,
      at: (c) => this.cells.get(c),
      holders,
      capitalOwner: (c) => this.capitals.get(c),
      now: this.now(),
      heldNear: (from, range) => this.heldNear(from, range),
      harbours: members.flatMap((m) =>
        this.depotsOf(m).filter((c) => this.atlas.get(c)?.coast && (this.cells.get(c)?.supply ?? 0) > 0),
      ),
    };
  }

  private settle(player: PlayerState): PlayerState {
    player.energy = regenerate(this.rules, player.energy, this.suppliedWonders(player.id), this.now());
    return player;
  }

  private spend(player: PlayerState, cost: number) {
    this.settle(player);
    if (player.energy.value + player.supplies < cost) {
      throw new GameError('no_energy', `You need ${cost} energy or supplies for that.`);
    }
    // Energy goes first because it refills by itself; supplies were earned.
    const fromEnergy = Math.min(cost, player.energy.value);
    player.energy.value -= fromEnergy;
    player.supplies -= cost - fromEnergy;
  }

  private touch(player: PlayerState) {
    this.dirtyPlayers.add(player.id);
    this.staleSides.add(sideOf(player));
    this.revision++;
  }

  private awardMoveXp(player: PlayerState, cell: string, kind: MoveKind) {
    if (!this.isPublic) return;
    if (kind === 'fortify') {
      player.xp += XP.fortify;
      return;
    }
    const key = `${player.id}:${cell}`;
    const now = this.now();
    if (now - (this.xpClaims.get(key) ?? Number.NEGATIVE_INFINITY) < XP_COOLDOWN_MS) return;
    this.xpClaims.set(key, now);
    player.xp += XP[kind] + (wonderAt(cell) && kind !== 'found' ? XP.wonder : 0);
  }

  private index(cell: string, data: CellData) {
    this.cells.set(cell, data);
    addTo(this.owned, data.owner, cell);
    addTo(this.chunks, chunkOf(cell), cell);
    const region = heatRegionOf(cell);
    let tally = this.areas.get(region);
    if (!tally) this.areas.set(region, (tally = new Map()));
    tally.set(data.owner, (tally.get(data.owner) ?? 0) + 1);
    if (data.depot) addTo(this.depotIndex, data.owner, cell);
    if (data.cutAt !== null) this.cutCells.add(cell);
    const owner = this.players.get(data.owner);
    if (owner) {
      owner.stats.cells++;
      owner.stats.points += cellPoints(this.atlas, cell, this.rules);
    }
  }

  private unindex(cell: string) {
    const data = this.cells.get(cell);
    if (!data) return;
    this.cells.delete(cell);
    removeFrom(this.owned, data.owner, cell);
    removeFrom(this.chunks, chunkOf(cell), cell);
    const region = heatRegionOf(cell);
    const tally = this.areas.get(region);
    const left = (tally?.get(data.owner) ?? 0) - 1;
    if (left > 0) tally?.set(data.owner, left);
    else {
      tally?.delete(data.owner);
      if (!tally?.size) this.areas.delete(region);
    }
    removeFrom(this.depotIndex, data.owner, cell);
    this.cutCells.delete(cell);
    const owner = this.players.get(data.owner);
    if (owner) {
      owner.stats.cells--;
      owner.stats.points -= cellPoints(this.atlas, cell, this.rules);
    }
  }

  private setCell(cell: string, data: CellData) {
    this.unindex(cell);
    this.index(cell, data);
    this.dirtyCells.add(cell);
    this.removedCells.delete(cell);
  }

  private deleteCell(cell: string) {
    this.unindex(cell);
    this.dirtyCells.delete(cell);
    this.removedCells.add(cell);
  }

  private assertCanSwitchBanner(player: PlayerState) {
    const wait = player.bannerChangedAt + LIMITS.bannerSwitchMs - this.now();
    if (wait > 0) {
      throw new GameError('banner', `You can change banners again in ${Math.ceil(wait / 60_000)} min.`);
    }
  }

  private setBanner(player: PlayerState, bannerId: string | null) {
    const before = sideOf(player);
    if (player.bannerId) removeFrom(this.members, player.bannerId, player.id);
    player.bannerId = bannerId;
    if (bannerId) addTo(this.members, bannerId, player.id);
    // Only leaving starts the cooldown, so a fresh invite always works.
    else player.bannerChangedAt = this.now();
    if (!this.banners.has(before)) this.networks.delete(before);
    this.staleSides.add(before);
    this.staleSides.add(sideOf(player));
    this.dirtyPlayers.add(player.id);
    this.revision++;
  }
}
