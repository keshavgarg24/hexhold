import { gridDisk } from 'h3-js';
import { type Atlas, crossesSea, distance, neighbors } from './atlas';
import type { SupplyLevel } from './lifeline';
import { TERRAIN } from './terrain';
import { wonderAt } from './wonders';

/** Limits that are the same in every room. */
export const LIMITS = {
  shoutMax: 140,
  shoutIntervalMs: 2500,
  flareIntervalMs: 4000,
  maxBannerSize: 12,
  bannerSwitchMs: 10 * 60_000,
} as const;

/** Everything a room may tune. */
export interface Rules {
  seasonMs: number;
  maxPlayers: number;
  baseEnergy: number;
  /** Zero turns passive refill off, leaving focus sessions as the only source. */
  regenMs: number;
  /** The most supplies a player can bank from focus sessions. */
  maxSupplies: number;
  suppliesPerFocusMinute: number;
  wonderEnergyBonus: number;
  wonderRegenFactor: number;
  wonderBonusLimit: number;
  wonderPoints: number;
  wonderCostBonus: number;
  fortifyCost: number;
  maxWall: number;
  wallDefense: number;
  /** A new capital starts with all the wild land within this many cells. */
  startRadius: number;
  capitalSpacing: number;
  shieldMs: number;
  shieldRadius: number;
  supplyRange: number;
  depotRange: number;
  /** How far a ship can cross from any coast, and from a harbour (a coastal depot). */
  voyageRange: number;
  harbourRange: number;
  voyageSurcharge: number;
  voyageCellsPerEnergy: number;
  depotCost: number;
  depotSpacing: number;
  cellsPerDepot: number;
  maxDepots: number;
  witherMs: number;
  /** How long a player must wait before moving their capital again. */
  resettleMs: number;
}

// Cells are about 350 m across, so distances here are counted in many small steps.
export const DEFAULT_RULES: Rules = {
  seasonMs: 7 * 86_400_000,
  maxPlayers: 100_000,
  baseEnergy: 300,
  regenMs: 4_000,
  maxSupplies: 6000,
  suppliesPerFocusMinute: 20,
  wonderEnergyBonus: 60,
  wonderRegenFactor: 0.9,
  wonderBonusLimit: 5,
  wonderPoints: 500,
  wonderCostBonus: 6,
  fortifyCost: 4,
  maxWall: 3,
  wallDefense: 2,
  startRadius: 4,
  capitalSpacing: 24,
  shieldMs: 30 * 60_000,
  shieldRadius: 24,
  supplyRange: 320,
  depotRange: 240,
  // About 42 km from a coast, enough for the Strait of Dover, and 210 km from a harbour.
  voyageRange: 120,
  harbourRange: 600,
  voyageSurcharge: 3,
  voyageCellsPerEnergy: 100,
  depotCost: 150,
  depotSpacing: 70,
  cellsPerDepot: 900,
  maxDepots: 20,
  witherMs: 6 * 3_600_000,
  resettleMs: 24 * 3_600_000,
};

export { BANNER_COLORS } from './colors';

/** What a defender's supply level adds to the price of taking their cell. */
export const SUPPLY_DEFENSE: Record<SupplyLevel, number> = { 0: 0, 1: 0, 2: 1, 3: 2 };
export const CUT_OFF_CAPTURE_COST = 1;

export interface CellState {
  owner: string;
  wall: number;
  depot: boolean;
  supply: SupplyLevel;
}

export interface Holder {
  id: string;
  bannerId: string | null;
  capital: string | null;
  shieldUntil: number;
}

export type CellLookup = (cell: string) => CellState | undefined;
export type HolderLookup = (id: string) => Holder | undefined;

export const sideOf = (holder: Holder) => holder.bannerId ?? holder.id;

export function areAllies(a: string, b: string, holders: HolderLookup): boolean {
  if (a === b) return true;
  const banner = holders(a)?.bannerId;
  return !!banner && banner === holders(b)?.bannerId;
}

export function cellPoints(atlas: Atlas, cell: string, rules: Rules): number {
  const land = atlas.get(cell);
  if (!land) return 0;
  return wonderAt(cell) ? rules.wonderPoints : TERRAIN[land.terrain].points;
}

export function energyStats(rules: Rules, wondersHeld: number): { max: number; regenMs: number } {
  const counted = Math.min(wondersHeld, rules.wonderBonusLimit);
  return {
    max: rules.baseEnergy + counted * rules.wonderEnergyBonus,
    regenMs: Math.round(rules.regenMs * rules.wonderRegenFactor ** counted),
  };
}

export interface Energy {
  value: number;
  at: number;
}

export function regenerate(rules: Rules, energy: Energy, wondersHeld: number, now: number): Energy {
  const { max, regenMs } = energyStats(rules, wondersHeld);
  if (energy.value >= max) return { value: max, at: now };
  if (regenMs <= 0) return { value: energy.value, at: now };
  const gained = Math.max(0, Math.floor((now - energy.at) / regenMs));
  const value = energy.value + gained;
  return value >= max ? { value: max, at: now } : { value, at: energy.at + gained * regenMs };
}

export const depotAllowance = (rules: Rules, cellsHeld: number) =>
  Math.min(rules.maxDepots, 1 + Math.floor(cellsHeld / rules.cellsPerDepot));

export type MoveKind = 'found' | 'claim' | 'voyage' | 'capture' | 'fortify';

export type MoveRefusal =
  | 'water'
  | 'too_close'
  | 'occupied'
  | 'out_of_reach'
  | 'ally'
  | 'capital'
  | 'shielded'
  | 'max_wall';

export type Move = { ok: true; kind: MoveKind; cost: number } | { ok: false; reason: MoveRefusal };

export const REFUSAL_TEXT: Record<MoveRefusal, string> = {
  water: 'Nobody can hold open water.',
  too_close: 'Too close to another capital.',
  occupied: 'Found your capital on wild land.',
  out_of_reach: 'Expand from your borders, or sail from your coast.',
  ally: 'This belongs to your banner.',
  capital: 'A capital can never be taken.',
  shielded: 'A newcomer shield protects this land for now.',
  max_wall: 'These walls are as high as they go.',
};

export interface MoveInput {
  rules: Rules;
  atlas: Atlas;
  cell: string;
  playerId: string;
  at: CellLookup;
  holders: HolderLookup;
  /** The player whose capital stands on this cell, if any. */
  capitalOwner: (cell: string) => string | undefined;
  now: number;
  /** Coastal depots belonging to this side, which launch longer voyages. */
  harbours: readonly string[];
  /**
   * Held cells that might lie within this many steps. A game that indexes its land by area gives this,
   * so a long crossing is not searched cell by cell across tens of thousands of empty ones.
   */
  heldNear?: (cell: string, range: number) => Iterable<string>;
}

export function isShielded(
  input: Pick<MoveInput, 'rules' | 'cell' | 'holders' | 'now'>,
  ownerId: string,
): boolean {
  const owner = input.holders(ownerId);
  return (
    !!owner?.capital &&
    owner.shieldUntil > input.now &&
    distance(owner.capital, input.cell) <= input.rules.shieldRadius
  );
}

/** The shortest crossing from one of the side's coasts or harbours to this cell, if any. */
export function voyageDistance(input: MoveInput): number | null {
  const { atlas, cell, playerId, at, holders, rules } = input;
  if (!atlas.get(cell)?.coast) return null;
  let best: number | null = null;
  const consider = (from: string, reach: number) => {
    const span = distance(from, cell);
    if (span > 1 && span <= reach && (best === null || span < best) && crossesSea(atlas, from, cell))
      best = span;
  };
  for (const harbour of input.harbours) consider(harbour, rules.harbourRange);
  if (rules.voyageRange > 1) {
    for (const from of input.heldNear?.(cell, rules.voyageRange) ?? gridDisk(cell, rules.voyageRange)) {
      const owner = at(from)?.owner;
      if (owner && atlas.get(from)?.coast && areAllies(playerId, owner, holders))
        consider(from, rules.voyageRange);
    }
  }
  return best;
}

export function evaluateMove(input: MoveInput): Move {
  const { atlas, cell, playerId, at, holders, capitalOwner, rules } = input;
  const land = atlas.get(cell);
  if (!land) return { ok: false, reason: 'water' };

  const player = holders(playerId);
  const state = at(cell);
  const wonder = wonderAt(cell);

  if (!player?.capital) {
    if (state || wonder) return { ok: false, reason: 'occupied' };
    if (gridDisk(cell, rules.capitalSpacing - 1).some((c) => capitalOwner(c)))
      return { ok: false, reason: 'too_close' };
    return { ok: true, kind: 'found', cost: 0 };
  }

  if (state?.owner === playerId) {
    return state.wall >= rules.maxWall
      ? { ok: false, reason: 'max_wall' }
      : { ok: true, kind: 'fortify', cost: rules.fortifyCost };
  }
  if (state) {
    if (areAllies(playerId, state.owner, holders)) return { ok: false, reason: 'ally' };
    if (capitalOwner(cell) === state.owner) return { ok: false, reason: 'capital' };
    if (isShielded(input, state.owner)) return { ok: false, reason: 'shielded' };
  }

  const adjacent = neighbors(cell);
  const touching = adjacent.some((n) => {
    const owner = at(n)?.owner;
    return !!owner && areAllies(playerId, owner, holders);
  });
  let voyage = 0;
  if (!touching) {
    const span = voyageDistance(input);
    if (span === null) return { ok: false, reason: 'out_of_reach' };
    voyage = rules.voyageSurcharge + Math.ceil(span / rules.voyageCellsPerEnergy);
  }

  const terrain = TERRAIN[land.terrain];
  const base = terrain.cost + (wonder ? rules.wonderCostBonus : 0) + voyage;
  if (!state) return { ok: true, kind: voyage ? 'voyage' : 'claim', cost: base };
  if (state.supply === 0) return { ok: true, kind: 'capture', cost: CUT_OFF_CAPTURE_COST + voyage };

  const supporters = adjacent.filter((n) => {
    const owner = at(n)?.owner;
    return !!owner && areAllies(state.owner, owner, holders);
  }).length;

  return {
    ok: true,
    kind: 'capture',
    cost:
      base +
      1 +
      terrain.defense +
      state.wall * rules.wallDefense +
      SUPPLY_DEFENSE[state.supply] +
      Math.floor(supporters / 2),
  };
}

/** The wild land a capital founded here would start with, the capital itself first. */
export function startingLand(
  atlas: Atlas,
  cell: string,
  rules: Rules,
  taken: (cell: string) => boolean,
): string[] {
  const around = gridDisk(cell, rules.startRadius).filter(
    (c) => c !== cell && atlas.get(c) && !taken(c) && !wonderAt(c),
  );
  return [cell, ...around];
}

export interface Sweep {
  cells: string[];
  cost: number;
}

/** Claiming a wild cell together with every wild neighbour, in one move. */
export function evaluateSweep(input: MoveInput): Sweep | null {
  const centre = evaluateMove(input);
  if (!centre.ok || centre.kind !== 'claim') return null;
  const sweep: Sweep = { cells: [input.cell], cost: centre.cost };
  for (const next of neighbors(input.cell)) {
    const land = input.atlas.get(next);
    if (!land || input.at(next)) continue;
    sweep.cells.push(next);
    sweep.cost += TERRAIN[land.terrain].cost + (wonderAt(next) ? input.rules.wonderCostBonus : 0);
  }
  return sweep.cells.length > 1 ? sweep : null;
}

export type DepotRefusal = 'not_yours' | 'capital' | 'has_depot' | 'cut_off' | 'too_close' | 'limit';

export const DEPOT_REFUSAL_TEXT: Record<DepotRefusal, string> = {
  not_yours: 'Build depots on your own land.',
  capital: 'Your capital already supplies this cell.',
  has_depot: 'A depot already stands here.',
  cut_off: 'Supply has to reach a cell before a depot can pass it on.',
  too_close: 'Too close to another of your depots.',
  limit: 'Hold more land to run another depot.',
};

export function evaluateDepot(input: {
  rules: Rules;
  cell: string;
  playerId: string;
  at: CellLookup;
  isCapital: boolean;
  cellsHeld: number;
  depots: readonly string[];
}): { ok: true; cost: number } | { ok: false; reason: DepotRefusal } {
  const state = input.at(input.cell);
  if (state?.owner !== input.playerId) return { ok: false, reason: 'not_yours' };
  if (input.isCapital) return { ok: false, reason: 'capital' };
  if (state.depot) return { ok: false, reason: 'has_depot' };
  if (state.supply === 0) return { ok: false, reason: 'cut_off' };
  if (input.depots.some((d) => distance(d, input.cell) < input.rules.depotSpacing)) {
    return { ok: false, reason: 'too_close' };
  }
  if (input.depots.length >= depotAllowance(input.rules, input.cellsHeld))
    return { ok: false, reason: 'limit' };
  return { ok: true, cost: input.rules.depotCost };
}
