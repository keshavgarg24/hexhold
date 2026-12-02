// Builds the Earth in two grains: a coarse overview, then every game hexagon in blocks.
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { cpus } from 'node:os';
import { Worker } from 'node:worker_threads';
import { constants, brotliCompressSync, gzipSync } from 'node:zlib';
import {
  cellToChildPos,
  cellToChildren,
  cellToLatLng,
  cellToParent,
  getRes0Cells,
  latLngToCell,
} from 'h3-js';
import { encodeTile } from '../../../packages/shared/src/atlas';
import {
  BLOCK_RESOLUTION,
  OVERVIEW_RESOLUTION,
  PACK_FILE,
  RIVER_BIT,
  TERRAIN_BITS,
  TERRAIN_ORDER,
  TILE_FILE,
  TILE_RESOLUTION,
  type Terrain,
  WORLD_RESOLUTION,
  WORLD_VERSION,
} from '../../../packages/shared/src/terrain';
import type { BlockJob, Job } from './classify';
import { LandCover } from './cover';
import { writePack } from './pack';
import { Mask, OUT, SHORES, features, loadClimateRaster } from './sources';

const REGION_RESOLUTION = 3;
const SAMPLES_PER_REGION = 8;
const MAJOR_RIVER_RANK = 9;
const LAND = 1;
const LAKE = 2;
const GLACIER = 3;
const OPEN_WATER = 0;
const URBAN_WIDTH = 14400;
// Each worker's own memory is modest; the large rasters are shared.
const WORKERS = Math.max(1, Math.min(6, cpus().length - 2));
/** A trial build of a few tiles, for checking the output quickly: ONLY=lat,lng;lat,lng */
const ONLY = process.env.ONLY?.split(';').map((pair) => {
  const [lat, lng] = pair.split(',').map(Number) as [number, number];
  return latLngToCell(lat, lng, TILE_RESOLUTION);
});

const started = Date.now();
const clock = () => `${((Date.now() - started) / 60_000).toFixed(1)} min`;

console.log('Reading coastlines, lakes, ice and cities…');
const surface = new Mask()
  .paint(SHORES, LAND)
  .paint(['ne_10m_glaciated_areas'], GLACIER)
  .paint(['ne_10m_lakes'], LAKE);
const urban = new Mask(URBAN_WIDTH).paint(['ne_10m_urban_areas'], 1);
console.log('Reading climate…');
const climate = await loadClimateRaster();
console.log(`Land cover: ${(await LandCover.open()).describe()}`);

// Every place that could hold land: any tile a coastline passes through, or whose interior is not all sea.
const candidates = new Set<string>();
for (const name of SHORES) {
  for (const { geometry } of features(name)) {
    if (geometry?.type !== 'Polygon' && geometry?.type !== 'MultiPolygon') continue;
    const polygons = geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates;
    for (const polygon of polygons) {
      for (const ring of polygon) {
        for (const [lng, lat] of ring) candidates.add(latLngToCell(lat, lng, TILE_RESOLUTION));
      }
    }
  }
}
for (const tile of getRes0Cells().flatMap((base) => cellToChildren(base, TILE_RESOLUTION))) {
  if (candidates.has(tile)) continue;
  const dry = cellToChildren(tile, TILE_RESOLUTION + 2).some((c) => {
    const [lat, lng] = cellToLatLng(c);
    return surface.at(lat, lng) !== OPEN_WATER;
  });
  if (dry) candidates.add(tile);
}

/** Runs jobs across the workers, handing each result back as it arrives. */
async function runAll<R>(jobs: (() => Job)[], each: (result: R) => void, label: string) {
  let next = 0;
  let done = 0;
  const every = Math.max(1, Math.floor(jobs.length / 20));
  await Promise.all(
    Array.from(
      { length: WORKERS },
      () =>
        new Promise<void>((resolve, reject) => {
          const worker = new Worker(new URL('./classify.boot.mjs', import.meta.url), {
            workerData: {
              surface: surface.data.buffer,
              urban: urban.data.buffer,
              urbanWidth: URBAN_WIDTH,
              climate,
            },
          });
          const give = () => {
            const job = jobs[next++];
            if (job) worker.postMessage(job());
            else {
              void worker.terminate();
              resolve();
            }
          };
          worker.on('message', (result) => {
            if (result.error) return reject(new Error(result.error));
            each(result as R);
            if (++done % every === 0) console.log(`  ${label} ${done}/${jobs.length} at ${clock()}`);
            give();
          });
          worker.on('error', reject);
          // Held for the worker until it is ready to listen.
          give();
        }),
    ),
  );
}

interface Tile {
  kinds: Uint8Array;
  climates: Uint8Array;
  heights: Int16Array;
}

const code = (terrain: Terrain) => TERRAIN_ORDER.indexOf(terrain);
const isDry = (kind: number) => kind > code('lake');
const tiles = new Map<string, Tile>();

const chosen = [...candidates].sort().filter((t) => !ONLY || ONLY.includes(t));
console.log(`Classifying ${chosen.length} overview tiles on ${WORKERS} threads…`);
await runAll<Tile & { tile: string }>(
  chosen.map((tile) => () => ({ type: 'overview', tile })),
  (result) => {
    if (result.kinds) tiles.set(result.tile, result);
  },
  'overview',
);

console.log('Tracing rivers…');
const rivers: unknown[] = [];
const riverCells = new Map<string, Set<string>>();
for (const { geometry, properties } of features('ne_10m_rivers_lake_centerlines')) {
  const rank = Number(properties.scalerank ?? 99);
  if (!geometry || rank > MAJOR_RIVER_RANK) continue;
  const lines =
    geometry.type === 'LineString'
      ? [geometry.coordinates]
      : geometry.type === 'MultiLineString'
        ? geometry.coordinates
        : [];
  for (const line of lines) {
    for (let k = 1; k < line.length; k++) {
      const [ax, ay] = line[k - 1] as [number, number];
      const [bx, by] = line[k] as [number, number];
      const steps = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / 0.0022));
      for (let s = 0; s <= steps; s++) {
        const lat = ay + ((by - ay) * s) / steps;
        const lng = ax + ((bx - ax) * s) / steps;
        const cell = latLngToCell(lat, lng, WORLD_RESOLUTION);
        const block = cellToParent(cell, BLOCK_RESOLUTION);
        let set = riverCells.get(block);
        if (!set) riverCells.set(block, (set = new Set()));
        set.add(cell);
        const coarse = cellToParent(cell, OVERVIEW_RESOLUTION);
        const tile = tiles.get(cellToParent(coarse, TILE_RESOLUTION));
        if (!tile) continue;
        const at = cellToChildPos(coarse, TILE_RESOLUTION);
        if (isDry(tile.kinds[at]! & TERRAIN_BITS)) tile.kinds[at]! |= RIVER_BIT;
      }
    }
    rivers.push({
      type: 'Feature',
      properties: { rank },
      geometry: {
        type: 'LineString',
        coordinates: line.map(([x, y]) => [Math.round(x * 1000) / 1000, Math.round(y * 1000) / 1000]),
      },
    });
  }
}

console.log('Summarising regions…');
interface Region {
  count: number;
  coast: number;
  kinds: Record<string, number>;
  samples: string[];
}
const regions = new Map<string, Region>();
for (const [id, tile] of tiles) {
  const cells = cellToChildren(id, OVERVIEW_RESOLUTION);
  for (let i = 0; i < cells.length; i++) {
    const byte = tile.kinds[i]!;
    const kind = byte & TERRAIN_BITS;
    if (!isDry(kind)) continue;
    const cell = cells[i]!;
    const name = TERRAIN_ORDER[kind]!;
    const key = cellToParent(cell, REGION_RESOLUTION);
    let region = regions.get(key);
    if (!region) regions.set(key, (region = { count: 0, coast: 0, kinds: {}, samples: [] }));
    region.count++;
    if (byte & 0x40) region.coast++;
    region.kinds[name] = (region.kinds[name] ?? 0) + 1;
    // An even spread of example cells, chosen the same way on every build.
    if (region.samples.length < SAMPLES_PER_REGION) region.samples.push(cell);
    else {
      const slot = (Math.imul(region.count, 2654435761) >>> 0) % region.count;
      if (slot < SAMPLES_PER_REGION) region.samples[slot] = cell;
    }
  }
}
const wantedByBlock = new Map<string, string[]>();
for (const region of regions.values()) {
  for (const sample of region.samples) {
    const block = cellToParent(sample, BLOCK_RESOLUTION);
    let list = wantedByBlock.get(block);
    if (!list) wantedByBlock.set(block, (list = []));
    list.push(sample);
  }
}

/** A block is built if the overview or the coastline says any of it could be dry. */
function blockJobs(id: string, tile: Tile): (() => BlockJob)[] {
  return cellToChildren(id, BLOCK_RESOLUTION).flatMap((block) => {
    const parents = cellToChildren(block, OVERVIEW_RESOLUTION);
    const positions = parents.map((p) => cellToChildPos(p, TILE_RESOLUTION));
    const maybeLand =
      positions.some((at) => tile.kinds[at] !== 0) ||
      cellToChildren(block, OVERVIEW_RESOLUTION - 1).some((c) => {
        const [lat, lng] = cellToLatLng(c);
        return surface.at(lat, lng) !== OPEN_WATER;
      });
    if (!maybeLand) return [];
    return [
      () => ({
        type: 'block' as const,
        block,
        climates: Uint8Array.from(positions, (at) => tile.climates[at]!),
        rivers: [...(riverCells.get(block) ?? [])],
        wanted: wantedByBlock.get(block) ?? [],
      }),
    ];
  });
}

// Tiles with no overview land may still hold small islands, so every candidate is looked at.
const EMPTY: Tile = {
  kinds: new Uint8Array(7 ** 5),
  climates: new Uint8Array(7 ** 5),
  heights: new Int16Array(7 ** 5),
};
const jobs = chosen.flatMap((id) => blockJobs(id, tiles.get(id) ?? EMPTY));
console.log(`Classifying game hexagons in ${jobs.length} blocks…`);

rmSync(`${OUT}overview`, { recursive: true, force: true });
rmSync(`${OUT}terrain`, { recursive: true, force: true });
rmSync(`${OUT}detail`, { recursive: true, force: true });
mkdirSync(`${OUT}overview`, { recursive: true });
mkdirSync(`${OUT}detail`, { recursive: true });

const open = new Map<string, Map<string, Uint8Array>>();
const remaining = new Map<string, number>();
for (const id of chosen) {
  const count = blockJobs(id, tiles.get(id) ?? EMPTY).length;
  if (count) remaining.set(id, count);
}
const packs: string[] = [];
const representative = new Map<string, string>();
const tally = new Array<number>(TERRAIN_ORDER.length).fill(0);
let landCells = 0;
let blocks = 0;
let bytes = 0;
await runAll<{
  block: string;
  data: Uint8Array | null;
  land: number;
  tally: number[];
  reps: [string, string][];
}>(
  jobs,
  (result) => {
    const tile = cellToParent(result.block, TILE_RESOLUTION);
    let held = open.get(tile);
    if (!held) open.set(tile, (held = new Map()));
    if (result.data) {
      held.set(result.block, result.data);
      blocks++;
      bytes += result.data.length;
    }
    landCells += result.land;
    for (let i = 0; i < tally.length; i++) tally[i] = (tally[i] as number) + (result.tally[i] as number);
    for (const [coarse, fine] of result.reps) representative.set(coarse, fine);
    // A pack is written as soon as its last block arrives, so finished work leaves memory.
    const left = remaining.get(tile)! - 1;
    remaining.set(tile, left);
    if (left === 0) {
      if (held.size) {
        writePack(`${OUT}detail/${tile}.${PACK_FILE}`, tile, held);
        packs.push(tile);
      }
      open.delete(tile);
    }
  },
  'blocks',
);

console.log('Writing files…');
const written: string[] = [];
for (const [id, tile] of tiles) {
  // One compressed copy that the browser and the server both unpack themselves.
  writeFileSync(`${OUT}overview/${id}.${TILE_FILE}`, gzipSync(encodeTile(tile), { level: 9 }));
  written.push(id);
}
written.sort();
packs.sort();

const squeeze = (data: Buffer) =>
  brotliCompressSync(data, { params: { [constants.BROTLI_PARAM_QUALITY]: 9 } });
const save = (path: string, data: Buffer) => {
  writeFileSync(`${OUT}${path}`, data);
  writeFileSync(`${OUT}${path}.br`, squeeze(data));
};
const placeSummary = existsSync(`${OUT}places-summary.json`)
  ? JSON.parse(readFileSync(`${OUT}places-summary.json`, 'utf8'))
  : { places: 0 };
save(
  'index.json',
  Buffer.from(
    JSON.stringify({ version: WORLD_VERSION, landCells, tiles: written, packs, places: placeSummary.places }),
  ),
);
save(
  'regions.json',
  Buffer.from(
    JSON.stringify(
      [...regions].flatMap(([id, r]) => {
        const samples = r.samples.flatMap((coarse) => representative.get(coarse) ?? []);
        return samples.length ? [[id, r.count, r.coast, r.kinds, samples]] : [];
      }),
    ),
  ),
);
save('rivers.geojson', Buffer.from(JSON.stringify({ type: 'FeatureCollection', features: rivers })));

const byName = Object.fromEntries(TERRAIN_ORDER.map((t, i) => [t, tally[i]!]).filter(([, n]) => n));
writeFileSync(
  `${OUT}terrain-summary.json`,
  JSON.stringify({ landCells, blocks, packs: packs.length, bytes, kinds: byName }),
);
console.log(byName);
console.log(
  `Land hexagons: ${landCells}. Blocks: ${blocks} in ${packs.length} packs, ${(bytes / 1e6).toFixed(0)} MB. Overview tiles: ${written.length}. Took ${clock()}.`,
);
