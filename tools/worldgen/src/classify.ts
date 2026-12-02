// Runs on a worker thread. An "overview" job classifies one tile at the coarse grain; a "block" job
// classifies the game hexagons of one block.
import { parentPort, workerData } from 'node:worker_threads';
import { gzipSync } from 'node:zlib';
import { cellToBoundary, cellToCenterChild, cellToChildren, cellToLatLng } from 'h3-js';
import { encodeBlock } from '../../../packages/shared/src/atlas';
import {
  COAST_BIT,
  HEIGHT_RESOLUTION,
  type LandTerrain,
  OVERVIEW_RESOLUTION,
  RELIEF_SHIFT,
  RELIEF_STEPS,
  RIVER_BIT,
  TERRAIN_BITS,
  TERRAIN_ORDER,
  type Terrain,
  WORLD_RESOLUTION,
} from '../../../packages/shared/src/terrain';
import { LandCover } from './cover';
import { LC, isForest, isWater, terrainOf } from './ground';
import { type ClimateRaster, Elevation, Mask, climateSampler } from './sources';

export const OPEN_WATER = 0;
export const LAND = 1;
export const LAKE = 2;
export const GLACIER = 3;

export interface Shared {
  surface: SharedArrayBuffer;
  urban: SharedArrayBuffer;
  urbanWidth: number;
  climate: ClimateRaster;
}

export interface BlockJob {
  type: 'block';
  block: string;
  /** For each coarse cell under the block, in H3 child order: its climate byte. */
  climates: Uint8Array;
  /** Game cells a mapped river runs through. */
  rivers: string[];
  /** Coarse cells for which one example game cell is wanted. */
  wanted: string[];
}
export type Job = { type: 'overview'; tile: string } | BlockJob;

const shared = workerData as Shared;
const surface = new Mask(undefined, shared.surface);
const urban = new Mask(shared.urbanWidth, shared.urban);
const climateAt = climateSampler(shared.climate);
const elevation = new Elevation();
const cover = await LandCover.open();
const code = (terrain: Terrain) => TERRAIN_ORDER.indexOf(terrain);

type Point = [number, number];

/** A land-cover class, falling back to the vector coastline where the raster has no data. */
function classAt(lat: number, lng: number): number {
  const value = cover.at(lat, lng);
  if (value !== LC.none) return value;
  const mask = surface.at(lat, lng);
  if (mask === OPEN_WATER) return LC.sea;
  return mask === LAKE ? LC.freshWater : LC.none;
}

/** A point part of the way from a centre to somewhere else, safe across the date line. */
function toward([lat, lng]: Point, [a, b]: Point, share: number): Point {
  const unwrapped = Math.abs(b - lng) > 180 ? b + Math.sign(lng) * 360 : b;
  return [lat + (a - lat) * share, lng + (unwrapped - lng) * share];
}

/** The commonest class among land samples; all kinds of forest vote together. */
function dominant(samples: readonly number[]): number {
  // Most hexagons are one thing throughout, which needs no counting.
  const first = samples[0]!;
  let uniform = !isWater(first);
  for (let i = 1; uniform && i < samples.length; i++) uniform = samples[i] === first;
  if (uniform) return first;
  const counts = new Map<number, number>();
  let forests = 0;
  for (const value of samples) {
    if (isWater(value)) continue;
    counts.set(value, (counts.get(value) ?? 0) + 1);
    if (isForest(value)) forests++;
  }
  let best = 0;
  let most = 0;
  let bestForest = 0;
  let mostForest = 0;
  for (const [value, count] of counts) {
    if (isForest(value)) {
      if (count > mostForest) [bestForest, mostForest] = [value, count];
    } else if (count > most) [best, most] = [value, count];
  }
  return forests >= most && forests > 0 ? bestForest : best;
}

async function overview(tile: string) {
  const cells = cellToChildren(tile, OVERVIEW_RESOLUTION);
  const kinds = new Uint8Array(cells.length);
  const climates = new Uint8Array(cells.length);
  const heights = new Int16Array(cells.length);
  let anything = false;

  const shapes = cells.map((cell) => {
    const centre = cellToLatLng(cell) as Point;
    const ring = cellToBoundary(cell) as Point[];
    const corners = ring.map((corner) => toward(centre, corner, 0.85));
    // The centre, the corners and two inner rings, for a fair vote on what covers the hexagon.
    const votes: Point[] = [
      centre,
      ...corners,
      ...ring.map((corner) => toward(centre, corner, 0.42)),
      ...ring.map((corner, i) => toward(centre, toward(corner, ring[(i + 1) % ring.length]!, 0.5), 0.74)),
    ];
    return { centre, corners: [centre, ...corners], votes };
  });
  await cover.load(shapes.flatMap((s) => s.votes));

  for (let i = 0; i < cells.length; i++) {
    const { centre, corners, votes } = shapes[i]!;
    const samples = votes.map(([lat, lng]) => classAt(lat, lng));
    let sea = 0;
    let fresh = 0;
    for (const value of samples) {
      if (value === LC.sea) sea++;
      else if (value === LC.freshWater) fresh++;
    }
    if (samples.length - sea - fresh < samples.length * 0.4) {
      if (fresh > sea) {
        kinds[i] = code('lake');
        anything = true;
      }
      continue;
    }

    // Ruggedness is measured over this cell and its immediate surroundings, about 5 km across.
    let low = 9000;
    let high = -500;
    let sum = 0;
    let built = false;
    let ice = 0;
    for (let p = 0; p < corners.length; p++) {
      const [a, b] = corners[p]!;
      const inside = elevation.at(a, b);
      sum += inside;
      const outer = p ? elevation.at(...toward(centre, [a, b], 2.2)) : inside;
      low = Math.min(low, inside, outer);
      high = Math.max(high, inside, outer);
      if (urban.at(a, b)) built = true;
      if (surface.at(a, b) === GLACIER) ice++;
    }
    const mean = sum / corners.length;
    const relief = Math.max(
      0,
      RELIEF_STEPS.findIndex((limit) => high - low < limit),
    );
    const climate = climateAt(centre[0], centre[1]);
    const kind = terrainOf({
      cover: dominant(samples),
      climate,
      relief,
      elevation: mean,
      latitude: centre[0],
      coast: sea > 0,
      urbanArea: built,
      glacier: ice >= corners.length / 2,
    });
    kinds[i] = code(kind) | (sea || fresh >= 4 ? COAST_BIT : 0) | (fresh ? RIVER_BIT : 0);
    climates[i] = climate | (relief << RELIEF_SHIFT);
    heights[i] = Math.max(-430, Math.round(mean));
    anything = true;
  }
  return anything ? { tile, kinds, climates, heights } : { tile, kinds: null, climates: null, heights: null };
}

/** Steps in degrees to the sample points inside a game hexagon (about 100 m out). */
const INNER: Point[] = [
  [0, 0],
  [0.0009, 0],
  [-0.0009, 0],
  [0, 0.0011],
  [0, -0.0011],
];
/** And to where the neighbouring hexagons are, to find shores. */
const AROUND: Point[] = Array.from({ length: 6 }, (_, i) => [
  0.0031 * Math.cos((i * Math.PI) / 3),
  0.0031 * Math.sin((i * Math.PI) / 3),
]);

async function block(job: BlockJob) {
  const cells = cellToChildren(job.block, WORLD_RESOLUTION);
  const centres = cells.map((cell) => cellToLatLng(cell) as Point);
  // East-west steps are widened towards the poles, so the samples keep their distance on the ground.
  const widen = (lat: number) => 1 / Math.max(0.15, Math.cos((lat * Math.PI) / 180));
  const at = ([lat, lng]: Point, [dy, dx]: Point): Point => [lat + dy, lng + dx * widen(lat)];
  await cover.load(
    (function* () {
      for (const centre of centres) {
        yield centre;
        for (const step of AROUND) yield at(centre, step);
      }
    })(),
  );

  const heightCells = cellToChildren(job.block, HEIGHT_RESOLUTION);
  const heights = new Int16Array(heightCells.length);
  for (let i = 0; i < heightCells.length; i++) {
    const [lat, lng] = cellToLatLng(heightCells[i]!);
    const step = 0.0028 * widen(lat);
    const sum =
      elevation.at(lat, lng) * 2 +
      elevation.at(lat + 0.0028, lng) +
      elevation.at(lat - 0.0028, lng) +
      elevation.at(lat, lng + step) +
      elevation.at(lat, lng - step);
    heights[i] = Math.max(-430, Math.round(sum / 6));
  }

  const parents = cellToChildren(job.block, OVERVIEW_RESOLUTION);
  const perParent = 7 ** (WORLD_RESOLUTION - OVERVIEW_RESOLUTION);
  const hexagon = cells.length === 7 ** 5;
  // Pentagon blocks number their children unevenly, so the coarse parent is looked up the slow way.
  const slowParent = hexagon
    ? null
    : new Map(parents.flatMap((p, i) => cellToChildren(p, WORLD_RESOLUTION).map((c) => [c, i] as const)));
  const rivers = new Set(job.rivers);
  const kinds = new Uint8Array(cells.length);
  const tally = new Array<number>(TERRAIN_ORDER.length).fill(0);
  let land = 0;
  const samples = new Array<number>(INNER.length);

  for (let i = 0; i < cells.length; i++) {
    const centre = centres[i]!;
    let sea = 0;
    let fresh = 0;
    for (let p = 0; p < INNER.length; p++) {
      const [a, b] = at(centre, INNER[p]!);
      const value = classAt(a, b);
      samples[p] = value;
      if (value === LC.sea) sea++;
      else if (value === LC.freshWater) fresh++;
    }
    if (sea + fresh >= 3) {
      kinds[i] = fresh > sea ? code('lake') : code('ocean');
      continue;
    }
    let shore = sea + fresh > 0;
    for (let p = 0; p < AROUND.length && !shore; p++) {
      const [a, b] = at(centre, AROUND[p]!);
      shore = isWater(classAt(a, b));
    }
    const parent = hexagon ? Math.floor(i / perParent) : slowParent!.get(cells[i]!)!;
    const climateByte = job.climates[parent]!;
    const climate = climateByte & 0x1f || climateAt(centre[0], centre[1]);
    const kind: LandTerrain = terrainOf({
      cover: dominant(samples),
      climate,
      relief: climateByte >> RELIEF_SHIFT,
      elevation: heights[Math.min(heights.length - 1, Math.floor(i / 7))]!,
      latitude: centre[0],
      coast: shore,
      urbanArea: urban.at(centre[0], centre[1]) !== 0,
      glacier: surface.at(centre[0], centre[1]) === GLACIER,
    });
    kinds[i] = code(kind) | (shore ? COAST_BIT : 0) | (fresh || rivers.has(cells[i]!) ? RIVER_BIT : 0);
    tally[code(kind)]!++;
    land++;
  }

  // One dry game cell for each coarse cell asked about, the middle one where possible.
  const reps: [string, string][] = [];
  if (job.wanted.length) {
    const position = new Map(cells.map((c, i) => [c, i] as const));
    const dry = (cell: string) => (kinds[position.get(cell)!]! & TERRAIN_BITS) > code('lake');
    for (const coarse of job.wanted) {
      const middle = cellToCenterChild(coarse, WORLD_RESOLUTION);
      const chosen = dry(middle) ? middle : cellToChildren(coarse, WORLD_RESOLUTION).find(dry);
      if (chosen) reps.push([coarse, chosen]);
    }
  }
  const anything = kinds.some((k) => k !== 0);
  return {
    block: job.block,
    data: anything ? gzipSync(encodeBlock({ kinds, heights }), { level: 8 }) : null,
    land,
    tally,
    reps,
  };
}

parentPort?.on('message', async (job: Job) => {
  try {
    if (job.type === 'overview') {
      const result = await overview(job.tile);
      const transfer = result.kinds
        ? [result.kinds.buffer, result.climates.buffer, result.heights.buffer]
        : [];
      parentPort?.postMessage(result, transfer as ArrayBuffer[]);
    } else parentPort?.postMessage(await block(job));
  } catch (error) {
    parentPort?.postMessage({ error: (error as Error).stack });
  }
});
