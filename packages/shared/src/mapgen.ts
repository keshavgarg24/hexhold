import { greatCircleDistance } from 'h3-js';
import { type Atlas, type Land, cellAt, centreOf, neighbors } from './atlas';
import type { MapBase, MapSpec } from './rooms';
import type { LandTerrain, Terrain } from './terrain';

/** Generated worlds sit in open ocean, far from any real coast. */
export const GENERATED_CENTRE = { lat: -12, lng: -128 };

export function mapCentre(base: MapBase): { lat: number; lng: number } | null {
  if (base.kind === 'region') return { lat: base.lat, lng: base.lng };
  return base.kind === 'generated' ? GENERATED_CENTRE : null;
}

const kmFrom = (cell: string, centre: { lat: number; lng: number }) =>
  greatCircleDistance(centreOf(cell), [centre.lat, centre.lng], 'km');

function hash(x: number, y: number, seed: number): number {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(seed, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1103515245);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

const smooth = (t: number) => t * t * (3 - 2 * t);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

function noise(x: number, y: number, seed: number): number {
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const tx = smooth(x - x0);
  const ty = smooth(y - y0);
  return lerp(
    lerp(hash(x0, y0, seed), hash(x0 + 1, y0, seed), tx),
    lerp(hash(x0, y0 + 1, seed), hash(x0 + 1, y0 + 1, seed), tx),
    ty,
  );
}

const layered = (x: number, y: number, seed: number) =>
  noise(x, y, seed) * 0.55 +
  noise(x * 2.1, y * 2.1, seed + 1) * 0.28 +
  noise(x * 4.3, y * 4.3, seed + 2) * 0.17;

type Generated = Extract<MapBase, { kind: 'generated' }>;

function generatedAtlas(spec: Generated): Atlas {
  const cache = new Map<string, Omit<Land, 'coast'> | null>();
  const feature = Math.max(3, spec.radiusKm / 2.6);

  const ground = (cell: string): Omit<Land, 'coast'> | null => {
    let value = cache.get(cell);
    if (value !== undefined) return value;
    const [lat, lng] = centreOf(cell);
    const edge = kmFrom(cell, GENERATED_CENTRE) / spec.radiusKm;
    value = null;
    if (edge < 1) {
      const y = ((lat - GENERATED_CENTRE.lat) * 111) / feature;
      const x = ((lng - GENERATED_CENTRE.lng) * 111 * Math.cos((lat * Math.PI) / 180)) / feature;
      // The rim sinks into the sea so every generated world has a natural shore.
      const height = layered(x, y, spec.seed) - Math.max(0, edge - 0.62) * 1.25;
      const sea = 0.28 + (spec.water / 100) * 0.34;
      if (height > sea) {
        const rise = (height - sea) / (1 - sea);
        const ridge = 1 - Math.abs(layered(x * 1.7, y * 1.7, spec.seed + 7) - 0.5) * 2;
        const wet = layered(x * 1.3, y * 1.3, spec.seed + 13) - (spec.dryness - 50) / 220;
        const wooded = layered(x * 2.6, y * 2.6, spec.seed + 23);
        const peaks = 1 - (spec.mountains / 100) * 0.3;
        let terrain: LandTerrain;
        if (ridge > peaks && rise > 0.22) terrain = 'peak';
        else if (ridge > peaks - 0.07 && rise > 0.12) terrain = 'mountain';
        else if (ridge > peaks - 0.15) terrain = 'hills';
        else if (wet < 0.36) terrain = wet < 0.28 ? 'desert' : 'steppe';
        else if (wooded > 0.78 - (spec.forests / 100) * 0.42)
          terrain = wet > 0.62 ? 'rainforest' : y > 0.6 ? 'taiga' : 'woodland';
        else if (wet < 0.46) terrain = 'savanna';
        else terrain = wet > 0.58 ? 'meadow' : 'grassland';
        const river = Math.abs(layered(x * 1.1, y * 1.1, spec.seed + 31) - 0.5) < 0.012;
        const relief = terrain === 'peak' ? 7 : terrain === 'mountain' ? 5 : terrain === 'hills' ? 3 : 1;
        value = {
          terrain,
          river,
          relief,
          climate: 0,
          elevation: Math.round(rise * 3200 + (terrain === 'peak' ? 1800 : 0)),
        };
      }
    }
    cache.set(cell, value);
    return value;
  };

  return {
    get(cell) {
      const land = ground(cell);
      return land ? { ...land, coast: neighbors(cell).some((n) => !ground(n)) } : undefined;
    },
  };
}

function regionAtlas(earth: Atlas, spec: Extract<MapBase, { kind: 'region' }>): Atlas {
  return { get: (cell) => (kmFrom(cell, spec) <= spec.radiusKm ? earth.get(cell) : undefined) };
}

function paintedAtlas(base: Atlas, edits: ReadonlyMap<string, Terrain>): Atlas {
  const water = (cell: string): boolean => {
    const painted = edits.get(cell);
    return painted ? painted === 'ocean' || painted === 'lake' : !base.get(cell);
  };
  return {
    get(cell) {
      const painted = edits.get(cell);
      const under = base.get(cell);
      if (painted === 'ocean' || painted === 'lake') return undefined;
      if (!painted && !under) return undefined;
      const coast = edits.size ? neighbors(cell).some(water) : (under?.coast ?? false);
      return {
        terrain: painted ?? (under as Land).terrain,
        river: under?.river ?? false,
        elevation: under?.elevation ?? 0,
        climate: painted ? 0 : (under?.climate ?? 0),
        relief: under?.relief ?? 0,
        coast,
      };
    },
  };
}

export function makeAtlas(earth: Atlas, spec: MapSpec): Atlas {
  const base =
    spec.base.kind === 'earth'
      ? earth
      : spec.base.kind === 'region'
        ? regionAtlas(earth, spec.base)
        : generatedAtlas(spec.base);
  return spec.edits.length ? paintedAtlas(base, new Map(spec.edits)) : base;
}

/** How a point is spread evenly over a disc: each next one turns by the golden angle. */
const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));

/**
 * Cells spread evenly over a bounded map; null for the whole Earth. A big map holds millions of cells,
 * so questions about it are answered from a sample, which costs the same whatever its size.
 */
export function sampleCells(spec: MapSpec, count = 4000): string[] | null {
  const centre = mapCentre(spec.base);
  if (!centre || spec.base.kind === 'earth') return null;
  const radius = spec.base.radiusKm;
  const cells = new Set<string>();
  const shrink = Math.max(0.2, Math.cos((centre.lat * Math.PI) / 180));
  for (let i = 0; i < count; i++) {
    const r = radius * Math.sqrt((i + 0.5) / count) * 0.98;
    const angle = i * GOLDEN_ANGLE;
    const lng = centre.lng + (r * Math.sin(angle)) / (111 * shrink);
    cells.add(cellAt(centre.lat + (r * Math.cos(angle)) / 111, ((((lng + 180) % 360) + 360) % 360) - 180));
  }
  return [...cells];
}
