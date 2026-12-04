import { CHUNK_RESOLUTION } from '@hexhold/shared';
import type { Feature, FeatureCollection, Position } from 'geojson';
import { cellToBoundary, cellToLatLng, cellsToMultiPolygon, gridDisk, latLngToCell } from 'h3-js';
import { cells, players } from './store';

/** Hexagons are only drawn, and only watched, from this zoom in. Below it the relief is enough. */
export const WATCH_ZOOM = 11.4;
/** Close enough to pick out one hexagon and tap it. */
export const HOME_ZOOM = 13.6;
const MAX_WATCHED = 90;
const SAMPLE_DEGREES = 0.028;
const MAX_SAMPLES = 64;

export const collection = (features: Feature[]): FeatureCollection => ({
  type: 'FeatureCollection',
  features,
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

export const lngLatOf = (cell: string): [number, number] => {
  const [lat, lng] = cellToLatLng(cell);
  return [lng, lat];
};

export const cellAtPoint = (lng: number, lat: number) => latLngToCell(lat, lng, 9);

export const outline = (cell: string | null) =>
  collection(
    cell
      ? [
          {
            type: 'Feature',
            properties: {},
            geometry: { type: 'Polygon', coordinates: [unwrap(cellToBoundary(cell, true))] },
          },
        ]
      : [],
  );

const MIN_RINGS = 6;
const MAX_RINGS = 26;
/** Rough distance between neighbouring hexagon centres at the playing size, in degrees of latitude. */
const CELL_DEGREES = 0.0031;

/** The empty board: every hexagon around the middle of the screen, drawn as outlines. */
export function grid(bounds: [number, number, number, number] | null, centre: { lat: number; lng: number }) {
  if (!bounds) return collection([]);
  const [, south, , north] = bounds;
  const rings = Math.max(MIN_RINGS, Math.min(MAX_RINGS, Math.ceil((north - south) / 2 / CELL_DEGREES)));
  const lines = gridDisk(cellAtPoint(centre.lng, centre.lat), rings).map((cell) =>
    unwrap(cellToBoundary(cell, true)),
  );
  return collection([
    { type: 'Feature', properties: {}, geometry: { type: 'MultiLineString', coordinates: lines } },
  ]);
}

/** The chunks covering the visible area, nearest the middle first, so the server sends what matters first. */
export function visibleChunks(
  bounds: [west: number, south: number, east: number, north: number],
  centre: { lat: number; lng: number },
): string[] {
  const [west, southRaw, east, northRaw] = bounds;
  const south = Math.max(-85, southRaw);
  const north = Math.min(85, northRaw);
  const width = Math.min(360, east - west);
  const columns = Math.min(MAX_SAMPLES, Math.max(2, Math.ceil(width / SAMPLE_DEGREES)));
  const rows = Math.min(MAX_SAMPLES, Math.max(2, Math.ceil((north - south) / SAMPLE_DEGREES)));
  const found = new Map<string, number>();
  for (let r = 0; r <= rows; r++) {
    const lat = south + ((north - south) * r) / rows;
    for (let c = 0; c <= columns; c++) {
      const raw = west + (width * c) / columns;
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

/** One merged outline per player: both the fill and the border, however many cells they hold. */
export function territory(mineId: string | undefined) {
  const holdings = new Map<string, string[]>();
  const walls: Feature[] = [];
  const cutOff: Feature[] = [];
  const buildings: Feature[] = [];
  for (const record of cells.values()) {
    const held = holdings.get(record.owner);
    if (held) held.push(record.cell);
    else holdings.set(record.owner, [record.cell]);
    if (record.supply === 0)
      cutOff.push({
        type: 'Feature',
        properties: {},
        geometry: { type: 'Point', coordinates: lngLatOf(record.cell) },
      });
    if (record.depot)
      buildings.push({
        type: 'Feature',
        properties: { kind: 'depot', color: players.get(record.owner)?.color ?? '#f4f1e8' },
        geometry: { type: 'Point', coordinates: lngLatOf(record.cell) },
      });
    if (record.wall > 0)
      walls.push({
        type: 'Feature',
        properties: { level: record.wall },
        geometry: { type: 'Point', coordinates: lngLatOf(record.cell) },
      });
  }
  for (const player of players.values()) {
    if (player.capital && cells.get(player.capital)?.owner === player.id)
      buildings.push({
        type: 'Feature',
        properties: { kind: 'capital', color: player.color },
        geometry: { type: 'Point', coordinates: lngLatOf(player.capital) },
      });
  }
  const realms: Feature[] = [...holdings].map(([owner, list]) => ({
    type: 'Feature',
    properties: { color: players.get(owner)?.color ?? '#f4f1e8', mine: owner === mineId ? 1 : 0 },
    geometry: {
      type: 'MultiPolygon',
      coordinates: cellsToMultiPolygon(list, true).map((shape) => shape.map(unwrap)),
    },
  }));
  return {
    realms: collection(realms),
    cutOff: collection(cutOff),
    buildings: collection(buildings),
    walls: collection(walls),
  };
}
