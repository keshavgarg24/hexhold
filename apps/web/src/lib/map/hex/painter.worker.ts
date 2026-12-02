// Paints one map square of hexagons off the main thread.
import {
  type Atlas,
  EarthAtlas,
  type Land,
  type LandTerrain,
  OVERVIEW_RESOLUTION,
  TERRAIN,
  WORLD_RESOLUTION,
  makeAtlas,
} from '@hexhold/shared/map';
import { cellToBoundary, cellToCenterChild, cellToChildren, cellToLatLng, polygonToCells } from 'h3-js';
import { sceneryStamp } from '../icons';
import { TerrainLoader } from '../loader';
import type { FromWorker, TileView, ToWorker } from './messages';
import { heightColor, patch, seedOf, tone } from './palette';

const TILE = 512;
/** Fine blocks a painter keeps; the oldest are dropped, so a long session does not grow for ever. */
const BLOCKS_KEPT = 160;

/** How often each kind of ground gets a symbol: one cell in this many. */
const SCENERY_SPACING: Partial<Record<LandTerrain, number>> = {
  city: 2,
  town: 2,
  peak: 1,
  mountain: 1,
  mountainforest: 1,
  rainforest: 2,
  monsoon: 2,
  taiga: 2,
  larch: 2,
  broadleaf: 2,
  evergreen: 2,
  coldwoods: 2,
  woodland: 2,
  mangrove: 2,
  hills: 2,
  farmland: 3,
  wetland: 3,
  openwoods: 3,
};
const DEFAULT_SPACING = 4;

/** Far out, each drawn hexagon stands for many real ones. */
const resolutionFor = (z: number) =>
  z <= 6 ? 5 : z === 7 ? 6 : z <= 9 ? OVERVIEW_RESOLUTION : z === 10 ? 8 : WORLD_RESOLUTION;

const earth = new EarthAtlas(BLOCKS_KEPT);
const loader = new TerrainLoader(earth);
const maps = new Map<string, Atlas>();
const specs = new Map<string, Parameters<typeof makeAtlas>[1]>();
const cancelled = new Set<number>();
const stamps = new Map<LandTerrain, CanvasImageSource>();

function atlasFor(key: string): Atlas {
  let atlas = maps.get(key);
  if (!atlas) {
    const spec = specs.get(key);
    atlas = spec ? makeAtlas(earth, spec) : earth;
    maps.set(key, atlas);
  }
  return atlas;
}

const lngAt = (x: number, size: number) => (x / size) * 360 - 180;
const latAt = (y: number, size: number) =>
  (Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / size))) * 180) / Math.PI;

function cellsIn(z: number, x: number, y: number, resolution: number): string[] {
  const size = TILE * 2 ** z;
  const margin = TILE * 0.09;
  const west = Math.max(-180, lngAt(x * TILE - margin, size));
  const east = Math.min(180, lngAt((x + 1) * TILE + margin, size));
  const north = latAt(y * TILE - margin, size);
  const south = latAt((y + 1) * TILE + margin, size);
  return polygonToCells(
    [
      [north, west],
      [north, east],
      [south, east],
      [south, west],
    ],
    resolution,
  );
}

/**
 * The cells whose terrain decides how a drawn hexagon looks. Down to the overview's grain they come
 * from the coarse copy of the Earth; only close in are fine blocks fetched.
 */
function samplesOf(cell: string, resolution: number): string[] {
  if (resolution >= WORLD_RESOLUTION || resolution === OVERVIEW_RESOLUTION) return [cell];
  if (resolution > OVERVIEW_RESOLUTION) return [cellToCenterChild(cell, WORLD_RESOLUTION)];
  return cellToChildren(cell, resolution + 1);
}

function summarise(atlas: Atlas, samples: string[]): Land | undefined {
  if (samples.length === 1) return atlas.get(samples[0] as string);
  const lands: Land[] = [];
  for (const sample of samples) {
    const land = atlas.get(sample);
    if (land) lands.push(land);
  }
  if (lands.length * 2 < samples.length) return undefined;
  const counts = new Map<LandTerrain, number>();
  for (const land of lands) counts.set(land.terrain, (counts.get(land.terrain) ?? 0) + 1);
  const terrain = [...counts].sort((a, b) => b[1] - a[1])[0]?.[0] as LandTerrain;
  const elevation = lands.reduce((sum, l) => sum + l.elevation, 0) / lands.length;
  return { ...(lands.find((l) => l.terrain === terrain) as Land), elevation };
}

async function paint(job: Extract<ToWorker, { type: 'draw' }>) {
  const started = performance.now();
  const resolution = resolutionFor(job.z);
  const cells = cellsIn(job.z, job.x, job.y, resolution);
  const samples = cells.map((cell) => samplesOf(cell, resolution));
  const flat = samples.flat();
  await loader.need(
    resolution <= OVERVIEW_RESOLUTION ? flat : [],
    resolution > OVERVIEW_RESOLUTION ? flat : [],
  );
  if (cancelled.delete(job.id)) return null;

  const atlas = atlasFor(job.key);
  const view: TileView = job.view;
  const pixels = TILE * job.scale;
  const canvas = new OffscreenCanvas(pixels, pixels);
  const ctx = canvas.getContext('2d') as OffscreenCanvasRenderingContext2D;
  const size = TILE * 2 ** job.z;
  const project = (lat: number, lng: number): [number, number] => {
    const phi = (lat * Math.PI) / 180;
    return [
      (((lng + 180) / 360) * size - job.x * TILE) * job.scale,
      ((0.5 - Math.log(Math.tan(Math.PI / 4 + phi / 2)) / (2 * Math.PI)) * size - job.y * TILE) * job.scale,
    ];
  };

  const outlines = new Path2D();
  const symbols: { x: number; y: number; terrain: LandTerrain }[] = [];
  let hexWidth = 0;
  let drawn = 0;

  for (let i = 0; i < cells.length; i++) {
    const cell = cells[i] as string;
    const land = summarise(atlas, samples[i] as string[]);
    if (!land) continue;
    drawn++;
    const [lat, lng] = cellToLatLng(cell);
    const shape = new Path2D();
    let low = Number.POSITIVE_INFINITY;
    let high = Number.NEGATIVE_INFINITY;
    cellToBoundary(cell).forEach(([a, b], k) => {
      const [px, py] = project(a, Math.abs(b - lng) > 180 ? b + Math.sign(lng) * 360 : b);
      if (k) shape.lineTo(px, py);
      else shape.moveTo(px, py);
      low = Math.min(low, px);
      high = Math.max(high, px);
    });
    shape.closePath();
    hexWidth = high - low;

    const seed = seedOf(cell);
    const jitter = ((seed % 23) - 11) * 1.25;
    // Higher ground weathers paler and broken ground darker.
    const lift = Math.min(24, Math.max(-6, (land.elevation - 300) / 95)) - land.relief * 1.6;
    let color: string;
    if (view === 'elevation') color = tone(heightColor(land.elevation), jitter * 0.5 - land.relief * 3);
    else {
      const drift = patch(lat, lng, 6) * 28 + patch(lat + 40, lng + 11, 21) * 17;
      const warmth =
        land.terrain === 'city' || land.terrain === 'ice' ? 0 : patch(lat - 17, lng + 63, 11) * 36;
      color = tone(TERRAIN[land.terrain].color, jitter + drift + lift * 0.7, warmth);
    }
    ctx.fillStyle = color;
    ctx.fill(shape);
    // A hairline in the same colour closes the seam anti-aliasing leaves between neighbours.
    ctx.strokeStyle = color;
    ctx.lineWidth = job.scale;
    ctx.stroke(shape);
    outlines.addPath(shape);

    if (view === 'atlas' && seed % (SCENERY_SPACING[land.terrain] ?? DEFAULT_SPACING) === 0) {
      const [px, py] = project(lat, lng);
      symbols.push({ x: px, y: py, terrain: land.terrain });
    }
  }

  const cssWidth = hexWidth / job.scale;
  if (cssWidth > 11) {
    ctx.strokeStyle = `rgba(22, 36, 22, ${Math.min(0.24, (cssWidth - 11) / 70)})`;
    ctx.lineWidth = job.scale;
    ctx.stroke(outlines);
  }
  if (cssWidth > 24) {
    // Nearer symbols are stamped last so they overlap those behind.
    symbols.sort((a, b) => a.y - b.y);
    const stampSize = hexWidth * 1.08;
    for (const symbol of symbols) {
      let stamp = stamps.get(symbol.terrain);
      if (!stamp) stamps.set(symbol.terrain, (stamp = sceneryStamp(symbol.terrain)));
      ctx.drawImage(stamp, symbol.x - stampSize / 2, symbol.y - stampSize * 0.6, stampSize, stampSize);
    }
  }
  const image = canvas.transferToImageBitmap();
  return { image, cells: drawn, milliseconds: performance.now() - started };
}

const reply = (message: FromWorker, transfer: Transferable[] = []) =>
  (self as unknown as Worker).postMessage(message, transfer);

self.onmessage = async ({ data }: MessageEvent<ToWorker>) => {
  if (data.type === 'map') {
    specs.set(data.key, data.spec);
    maps.delete(data.key);
  } else if (data.type === 'cancel') {
    cancelled.add(data.id);
  } else {
    try {
      const result = await paint(data);
      if (result) reply({ type: 'drawn', id: data.id, ...result }, [result.image]);
    } catch (error) {
      reply({ type: 'failed', id: data.id, message: (error as Error).message });
    }
  }
};
