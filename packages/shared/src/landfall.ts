/*
 * Landfall: matches a newcomer to a place to start, much as a dispatcher matches a
 * rider to a car.
 *
 * Stage 1 scores every region of the planet cheaply and keeps a shortlist.
 * Stage 2 scores individual cells by how much value a new capital there could
 * actually keep supplied, then weighs crowding, company and friends.
 * Stage 3 picks the best options while keeping them far apart, so the choice is real.
 */
import { cellToLatLng, cellToParent, gridDisk } from 'h3-js';
import { type Atlas, distance, neighbors } from './atlas';
import { MaxHeap } from './heap';
import { SUPPLY } from './lifeline';
import { OVERVIEW_RESOLUTION } from './terrain';
import { type LandTerrain, TERRAIN } from './terrain';
import { wonderAt } from './wonders';

/**
 * Reach is judged on the coarse overview, where one hexagon stands for 49 game cells. It gives the same
 * ranking as walking every game cell, at a hundredth of the cost and without loading fine terrain.
 */
const REACH_BUDGET = 6;
const SHORTLIST = 28;
const WILDCARDS = 10;
const CELLS_PER_REGION = 3;
const NEIGHBOURHOOD = 600;
/** Capitals are indexed by this coarse grid; two rings cover the neighbourhood. */
const BUCKET_RESOLUTION = 2;
const SEARCH_RINGS = 2;
const SPREAD = 4000;
const FRIEND_SPREAD = 150;
const REGION_CELLS = 2401;

/** What Landfall knows about one patch of the map before looking closely. */
export interface RegionSummary {
  /** Example land cells inside it. */
  samples: readonly string[];
  /** How rewarding and easy to supply its land is, from 0 up. */
  richness: number;
}

export function summarise(count: number, kinds: Partial<Record<LandTerrain, number>>): number {
  let richness = 0;
  for (const [terrain, cells] of Object.entries(kinds)) {
    const rule = TERRAIN[terrain as LandTerrain];
    richness += ((rule.points / rule.friction) * (cells ?? 0)) / REGION_CELLS;
  }
  return count ? richness : 0;
}

/** Summaries for a bounded map, built from its cells. */
export function summariseCells(atlas: Atlas, cells: readonly string[]): RegionSummary[] {
  const groups = new Map<
    string,
    { samples: string[]; count: number; kinds: Partial<Record<LandTerrain, number>> }
  >();
  for (const cell of cells) {
    const land = atlas.get(cell);
    if (!land) continue;
    const key = cellToParent(cell, 5);
    let group = groups.get(key);
    if (!group) groups.set(key, (group = { samples: [], count: 0, kinds: {} }));
    group.count++;
    group.kinds[land.terrain] = (group.kinds[land.terrain] ?? 0) + 1;
    if (group.count % 7 === 1) group.samples.push(cell);
  }
  return [...groups.values()].map((g) => ({ samples: g.samples, richness: summarise(g.count, g.kinds) }));
}

/** Points a capital here could keep supplied, weighted by how well supplied they would be. */
export function supplyableValue(atlas: Atlas, cell: string): number {
  const start = cellToParent(cell, OVERVIEW_RESOLUTION);
  const best = new Map([[start, REACH_BUDGET]]);
  const queue = new MaxHeap<string>();
  queue.push(REACH_BUDGET, start);
  let value = 0;
  while (queue.size) {
    const { priority, value: cell } = queue.pop() as { priority: number; value: string };
    if (priority < (best.get(cell) as number)) continue;
    const here = atlas.get(cell);
    if (!here) continue;
    value += TERRAIN[here.terrain].points * (0.4 + 0.6 * (priority / REACH_BUDGET));
    for (const to of neighbors(cell)) {
      const there = atlas.get(to);
      if (!there) continue;
      const river = here.river && there.river ? SUPPLY.riverFactor : 1;
      const left = priority - TERRAIN[there.terrain].friction * river;
      if (left <= (best.get(to) ?? 0)) continue;
      best.set(to, left);
      queue.push(left, to);
    }
  }
  return value;
}

export interface LandfallInput {
  atlas: Atlas;
  regions: readonly RegionSummary[];
  /** Cells that must stay free between two capitals. */
  spacing: number;
  capitals: readonly string[];
  /** Capitals of people this player wants to be near. */
  friends: readonly string[];
  taken: (cell: string) => boolean;
  random: () => number;
  limit?: number;
}

export interface Suggestion {
  cell: string;
  lat: number;
  lng: number;
  score: number;
  reasons: string[];
}

const bell = (value: number, centre: number, width: number) => Math.exp(-(((value - centre) / width) ** 2));
const clamp01 = (value: number) => Math.max(0, Math.min(1, value));

export function suggestLandfall(input: LandfallInput): Suggestion[] {
  const { atlas, capitals, friends, taken, random } = input;
  const limit = input.limit ?? 3;
  const { regions, spacing } = input;
  const capitalSet = new Set(capitals);

  const byBucket = new Map<string, string[]>();
  for (const capital of capitals) {
    const key = cellToParent(capital, BUCKET_RESOLUTION);
    const list = byBucket.get(key);
    if (list) list.push(capital);
    else byBucket.set(key, [capital]);
  }
  const capitalsAround = (cell: string) =>
    gridDisk(cellToParent(cell, BUCKET_RESOLUTION), SEARCH_RINGS).flatMap((b) => byBucket.get(b) ?? []);

  // A bounded heap would save little here: there are only some twenty thousand regions.
  const coarse = regions
    .flatMap((region) => {
      const sample = region.samples[0];
      if (!sample) return [];
      const near = friends.some((f) => distance(f, sample) <= 600);
      const crowd = byBucket.get(cellToParent(sample, BUCKET_RESOLUTION))?.length ?? 0;
      return [{ region, score: region.richness / (1 + crowd / 8) + (near ? 10 : 0) + random() * 0.5 }];
    })
    .sort((a, b) => b.score - a.score);
  const shortlist = coarse.slice(0, SHORTLIST);
  const rest = coarse.slice(SHORTLIST);
  for (let i = 0; i < WILDCARDS && rest.length; i++) {
    shortlist.push(...rest.splice(Math.floor(random() * rest.length), 1));
  }

  const tooClose = (cell: string) => gridDisk(cell, spacing - 1).some((c) => capitalSet.has(c));
  const perRegion = Math.max(CELLS_PER_REGION, Math.ceil(36 / Math.max(1, shortlist.length)));

  const candidates = shortlist.flatMap(({ region }) => {
    const picked = new Set<string>();
    for (let attempt = 0; attempt < perRegion * 3 && picked.size < perRegion; attempt++) {
      const cell = region.samples[Math.floor(random() * region.samples.length)] as string;
      if (atlas.get(cell) && !taken(cell) && !wonderAt(cell) && !tooClose(cell)) picked.add(cell);
    }
    return [...picked].map((cell) => ({ cell, value: supplyableValue(atlas, cell) }));
  });
  const richest = Math.max(1, ...candidates.map((c) => c.value));

  const scored = candidates.map(({ cell, value }) => {
    const land = atlas.get(cell);
    const supply = value / richest;
    let nearest = Number.POSITIVE_INFINITY;
    let pressure = 0;
    for (const capital of capitalsAround(cell)) {
      const d = distance(cell, capital);
      if (d < nearest) nearest = d;
      if (d <= NEIGHBOURHOOD) pressure += Math.exp(-d / 150);
    }
    const quiet = clamp01((nearest - spacing) / 250);
    const company = Number.isFinite(nearest) ? bell(nearest, 250, 180) : 0;
    const friendDistance = Math.min(...friends.map((f) => distance(cell, f)), Number.POSITIVE_INFINITY);
    const ally = Number.isFinite(friendDistance) ? bell(friendDistance, spacing + 30, 150) : 0;
    const score =
      0.5 * supply +
      0.2 * quiet -
      0.15 * clamp01(pressure / 3) +
      0.2 * company +
      0.9 * ally +
      0.05 * random();

    const reasons: string[] = [];
    if (ally > 0.4) reasons.push(`${friendDistance} cells from your friend`);
    if (supply > 0.7) reasons.push('Rich land that is easy to supply');
    else if (supply > 0.45) reasons.push('Good room to grow');
    if (nearest > NEIGHBOURHOOD) reasons.push('Open frontier with nobody close');
    else if (ally <= 0.4) reasons.push(`A neighbour about ${nearest} cells away`);
    if (land?.river) reasons.push('A river carries your supply further');
    if (land?.coast) reasons.push('On the coast, so you can sail');
    const [lat, lng] = cellToLatLng(cell);
    return { cell, lat, lng, score, reasons: reasons.slice(0, 3) };
  });

  scored.sort((a, b) => b.score - a.score);
  const chosen: Suggestion[] = [];
  let spread = friends.length ? FRIEND_SPREAD : SPREAD;
  while (chosen.length < limit && spread >= 1) {
    for (const option of scored) {
      if (chosen.length === limit) break;
      if (chosen.every((c) => c.cell !== option.cell && distance(c.cell, option.cell) >= spread))
        chosen.push(option);
    }
    // A small map cannot hold three starts far apart.
    spread = Math.floor(spread / 3);
  }
  return chosen;
}
