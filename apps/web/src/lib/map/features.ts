import {
  type Atlas,
  CHUNK_RESOLUTION,
  type HeatRow,
  type LandTerrain,
  type MapBase,
  TERRAIN,
  neighbors,
  wonderCells,
} from '@hexhold/shared';
import type { Feature, FeatureCollection, Geometry, Position } from 'geojson';
import { cellToBoundary, cellToLatLng, cellToParent, cellsToMultiPolygon, latLngToCell } from 'h3-js';
import { game } from '../state/game.svelte';

const MAX_WATCHED = 90;
const SAMPLE_DEGREES = 0.028;
const MAX_SAMPLES = 64;
const FRONTIER_LIMIT = 700;

export const collection = (features: Feature[]): FeatureCollection => ({
  type: 'FeatureCollection',
  features,
});

const feature = (geometry: Geometry, properties: Record<string, unknown> = {}): Feature => ({
  type: 'Feature',
  geometry,
  properties,
});

/** Keeps shapes that straddle the date line from wrapping the whole way round. */
function unwrap(ring: Position[]): Position[] {
  let low = 180;
  let high = -180;
  for (const [lng] of ring as [number, number][]) {
    low = Math.min(low, lng);
    high = Math.max(high, lng);
  }
  return high - low > 180 ? ring.map(([lng = 0, lat = 0]) => [lng < 0 ? lng + 360 : lng, lat]) : ring;
}

const ringOf = (cell: string): Position[] => unwrap(cellToBoundary(cell, true));

export function lngLatOf(cell: string): [number, number] {
  const [lat, lng] = cellToLatLng(cell);
  return [lng, lat];
}

const point = (cell: string, properties: Record<string, unknown> = {}) =>
  feature({ type: 'Point', coordinates: lngLatOf(cell) }, properties);

const polygon = (cell: string, properties: Record<string, unknown> = {}) =>
  feature({ type: 'Polygon', coordinates: [ringOf(cell)] }, properties);

export const cellShape = (cell: string | null) => collection(cell ? [polygon(cell)] : []);

export const cellShapes = (cells: readonly string[]) => collection(cells.map((cell) => polygon(cell)));

/** The chunks covering the visible area, nearest the middle first. */
export function visibleChunks(
  bounds: { west: number; east: number; south: number; north: number },
  centre: { lat: number; lng: number },
): string[] {
  const south = Math.max(-85, bounds.south);
  const north = Math.min(85, bounds.north);
  const width = Math.min(360, bounds.east - bounds.west);
  const columns = Math.min(MAX_SAMPLES, Math.max(2, Math.ceil(width / SAMPLE_DEGREES)));
  const rows = Math.min(MAX_SAMPLES, Math.max(2, Math.ceil((north - south) / SAMPLE_DEGREES)));
  const found = new Map<string, number>();
  for (let r = 0; r <= rows; r++) {
    const lat = south + ((north - south) * r) / rows;
    for (let c = 0; c <= columns; c++) {
      const raw = bounds.west + (width * c) / columns;
      const lng = ((((raw + 180) % 360) + 360) % 360) - 180;
      const chunk = latLngToCell(lat, lng, CHUNK_RESOLUTION);
      const gap = Math.hypot(lat - centre.lat, (raw - centre.lng) * Math.cos((lat * Math.PI) / 180));
      if (gap < (found.get(chunk) ?? Number.POSITIVE_INFINITY)) found.set(chunk, gap);
    }
  }
  return [...found]
    .sort((a, b) => a[1] - b[1])
    .slice(0, MAX_WATCHED)
    .map(([chunk]) => chunk);
}

export function territoryFeatures(atlas: Atlas) {
  const walls: Feature[] = [];
  const cutOff: Feature[] = [];
  const buildings: Feature[] = [];
  const holdings = new Map<string, string[]>();

  for (const record of game.cells.values()) {
    const held = holdings.get(record.owner);
    if (held) held.push(record.cell);
    else holdings.set(record.owner, [record.cell]);
    if (record.supply === 0) cutOff.push(polygon(record.cell));
    if (record.wall > 0) {
      const [x, y] = lngLatOf(record.cell);
      const inner = ringOf(record.cell).map(([lng = 0, lat = 0]) => [
        x + (lng - x) * 0.78,
        y + (lat - y) * 0.78,
      ]);
      walls.push(feature({ type: 'LineString', coordinates: inner }, { level: record.wall }));
    }
    if (record.depot) {
      const color = game.players.get(record.owner)?.color ?? '#f4f1e8';
      buildings.push(point(record.cell, { icon: `depot-${color}`, order: 1 }));
    }
  }

  for (const player of game.players.values()) {
    if (player.capital && game.cells.get(player.capital)?.owner === player.id) {
      buildings.push(point(player.capital, { icon: `castle-${player.color}`, order: 2 }));
    }
  }

  // One merged outline per player serves as both fill and border, however many cells they hold.
  const realms = [...holdings].map(([owner, cells]) =>
    feature(
      {
        type: 'MultiPolygon',
        coordinates: cellsToMultiPolygon(cells, true).map((shape) => shape.map(unwrap)),
      },
      { color: game.players.get(owner)?.color ?? '#f4f1e8', mine: owner === game.self?.id },
    ),
  );

  const weak = game.network.chokepoints.map((c) => point(c.cell, { stranded: c.stranded }));
  const lanes = game.network.seaLanes.map(([a, b]) => {
    const from = lngLatOf(a);
    const to = lngLatOf(b);
    if (Math.abs(from[0] - to[0]) > 180) to[0] += to[0] < from[0] ? 360 : -360;
    return feature({ type: 'LineString', coordinates: [from, to] });
  });

  return {
    realms: collection(realms),
    walls: collection(walls),
    cutOff: collection(cutOff),
    buildings: collection(buildings),
    weak: collection(weak),
    lanes: collection(lanes),
    frontier: collection(frontierFeatures(atlas)),
  };
}

/** Dots on everything you could take right now by land. */
function frontierFeatures(atlas: Atlas): Feature[] {
  if (!game.me?.capital) return [];
  const seen = new Set<string>();
  const dots: Feature[] = [];
  for (const record of game.cells.values()) {
    if (!game.isAlly(record.owner)) continue;
    for (const next of neighbors(record.cell)) {
      if (seen.has(next) || game.isAlly(game.cells.get(next)?.owner ?? '') || !atlas.get(next)) continue;
      seen.add(next);
      const move = game.preview(next);
      if (move?.ok) dots.push(point(next, { rival: move.kind === 'capture' }));
      if (dots.length >= FRONTIER_LIMIT) return dots;
    }
  }
  return dots;
}

export const wonderFeatures = () => collection([...wonderCells().keys()].map((cell) => point(cell)));

/** Which grain of hexagon the territory heat is drawn at, from far out to close in. */
export const heatResolution = (zoom: number) => (zoom < 3.4 ? 2 : zoom < 5.6 ? 3 : 4);

/** Heat from the game itself: who holds each area, how much of it, and where it is being fought over. */
export function territoryHeat(rows: readonly HeatRow[], resolution: number) {
  const areas = new Map<string, { held: number; battle: number; colors: Map<string, number> }>();
  for (const [region, held, color, share, battle] of rows) {
    const key = resolution < 4 ? cellToParent(region, resolution) : region;
    let area = areas.get(key);
    if (!area) areas.set(key, (area = { held: 0, battle: 0, colors: new Map() }));
    area.held += held;
    area.battle += battle;
    if (held) area.colors.set(color, (area.colors.get(color) ?? 0) + held * share);
  }
  let mostHeld = 1;
  let mostBattle = 1;
  for (const area of areas.values()) {
    mostHeld = Math.max(mostHeld, area.held);
    mostBattle = Math.max(mostBattle, area.battle);
  }
  return collection(
    [...areas].map(([key, area]) => {
      const [color, own] = [...area.colors].sort((a, b) => b[1] - a[1])[0] ?? ['#f4f1e8', 0];
      return polygon(key, {
        color,
        share: area.held ? own / area.held : 0,
        // A logarithm keeps one huge empire from washing out everyone else.
        density: area.held ? 0.12 + 0.88 * (Math.log1p(area.held) / Math.log1p(mostHeld)) : 0,
        battle: area.battle ? 0.15 + 0.85 * (Math.log1p(area.battle) / Math.log1p(mostBattle)) : 0,
      });
    }),
  );
}

export const focusHeat = (points: readonly [lat: number, lng: number, minutes: number][]) => {
  const most = Math.max(1, ...points.map((p) => p[2]));
  return collection(
    points.map(([lat, lng, amount]) =>
      feature({ type: 'Point', coordinates: [lng, lat] }, { weight: 0.25 + 0.75 * (amount / most) }),
    ),
  );
};

/** A ring of the given radius around a place. */
function circleRing(lat: number, lng: number, radiusKm: number): Position[] {
  return Array.from({ length: 73 }, (_, i) => {
    const bearing = (i / 72) * Math.PI * 2;
    const dLat = (radiusKm / 111) * Math.cos(bearing);
    const dLng = (radiusKm / (111 * Math.max(0.2, Math.cos((lat * Math.PI) / 180)))) * Math.sin(bearing);
    return [lng + dLng, lat + dLat];
  });
}

/** The outline of a bounded map. */
export function boundaryFeatures(base: MapBase, centre: { lat: number; lng: number } | null) {
  if (!centre || base.kind === 'earth') return collection([]);
  return collection([
    feature({ type: 'LineString', coordinates: circleRing(centre.lat, centre.lng, base.radiusKm + 3) }),
  ]);
}

export const paintFeatures = (edits: ReadonlyMap<string, string>) =>
  collection(
    [...edits].map(([cell, terrain]) =>
      polygon(cell, {
        color:
          terrain === 'ocean'
            ? '#175272'
            : terrain === 'lake'
              ? '#4f9fb4'
              : TERRAIN[terrain as LandTerrain].color,
      }),
    ),
  );
