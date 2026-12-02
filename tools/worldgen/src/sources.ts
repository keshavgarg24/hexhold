import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fromFile } from 'geotiff';
import { PNG } from 'pngjs';

export const CACHE = new URL('../.cache/', import.meta.url).pathname;
export const OUT = new URL('../../../apps/web/public/world/', import.meta.url).pathname;

type Ring = [number, number][];

interface Feature {
  properties: Record<string, unknown>;
  geometry:
    | { type: 'Polygon'; coordinates: Ring[] }
    | { type: 'MultiPolygon'; coordinates: Ring[][] }
    | { type: 'LineString'; coordinates: Ring }
    | { type: 'MultiLineString'; coordinates: Ring[] }
    | null;
}

export function features(name: string): Feature[] {
  return JSON.parse(readFileSync(join(CACHE, 'ne', `${name}.geojson`), 'utf8')).features;
}

export const MASK_WIDTH = 28800;
export const SHORES = ['ne_10m_land', 'ne_10m_minor_islands', 'ne_10m_antarctic_ice_shelves_polys'];

export class Mask {
  private readonly height: number;
  private readonly perDegree: number;
  readonly data: Uint8Array;

  /** Shared memory lets every worker thread read one copy. */
  constructor(
    private readonly width: number = MASK_WIDTH,
    buffer: SharedArrayBuffer = new SharedArrayBuffer(width * (width / 2)),
  ) {
    this.height = width / 2;
    this.perDegree = width / 360;
    this.data = new Uint8Array(buffer);
  }

  paint(names: string[], value = 1) {
    for (const name of names) {
      for (const { geometry } of features(name)) {
        if (geometry?.type === 'Polygon') this.fill(geometry.coordinates, value);
        else if (geometry?.type === 'MultiPolygon') {
          for (const polygon of geometry.coordinates) this.fill(polygon, value);
        }
      }
    }
    return this;
  }

  // Even-odd scanline fill, so inner rings cut holes.
  private fill(rings: Ring[], value: number) {
    const crossings = new Map<number, number[]>();
    for (const ring of rings) {
      for (let i = 1; i < ring.length; i++) {
        const [ax, ay] = ring[i - 1] as [number, number];
        const [bx, by] = ring[i] as [number, number];
        const y0 = (90 - ay) * this.perDegree;
        const y1 = (90 - by) * this.perDegree;
        if (y0 === y1) continue;
        const from = Math.max(0, Math.ceil(Math.min(y0, y1) - 0.5));
        const to = Math.min(this.height - 1, Math.ceil(Math.max(y0, y1) - 0.5) - 1);
        for (let row = from; row <= to; row++) {
          const t = (row + 0.5 - y0) / (y1 - y0);
          const x = (ax + (bx - ax) * t + 180) * this.perDegree;
          let list = crossings.get(row);
          if (!list) crossings.set(row, (list = []));
          list.push(x);
        }
      }
    }
    for (const [row, list] of crossings) {
      list.sort((a, b) => a - b);
      for (let i = 0; i + 1 < list.length; i += 2) {
        const start = Math.max(0, Math.round(list[i] as number));
        const end = Math.min(this.width, Math.round(list[i + 1] as number));
        if (end > start) this.data.fill(value, row * this.width + start, row * this.width + end);
      }
    }
  }

  at(lat: number, lng: number): number {
    const x = Math.min(this.width - 1, Math.max(0, Math.floor((lng + 180) * this.perDegree)));
    const y = Math.min(this.height - 1, Math.max(0, Math.floor((90 - lat) * this.perDegree)));
    return this.data[y * this.width + x] as number;
  }
}

const BASEMAP_TILES = 64;
/** The painted relief behind the map only needs the older, coarser heights. */
export const DEM_SIZE = BASEMAP_TILES * 256;

export function loadElevation(): Int16Array {
  const out = new Int16Array(DEM_SIZE * DEM_SIZE);
  for (let tx = 0; tx < BASEMAP_TILES; tx++) {
    for (let ty = 0; ty < BASEMAP_TILES; ty++) {
      const png = PNG.sync.read(readFileSync(join(CACHE, 'dem6', `${tx}_${ty}.png`)));
      const step = png.data.length / 65536;
      for (let i = 0; i < 65536; i++) {
        const at = i * step;
        out[(ty * 256 + (i >> 8)) * DEM_SIZE + tx * 256 + (i & 255)] = Math.round(
          (png.data[at] as number) * 256 +
            (png.data[at + 1] as number) +
            (png.data[at + 2] as number) / 256 -
            32768,
        );
      }
    }
  }
  return out;
}

export const DEM_TILES = 128;
export const DEM_DIR = join(CACHE, 'dem7');
const DEM_PIXELS = DEM_TILES * 256;

export const mercatorY = (lat: number, size = DEM_PIXELS) => {
  const phi = (Math.max(-85.05, Math.min(85.05, lat)) * Math.PI) / 180;
  return (0.5 - Math.log(Math.tan(Math.PI / 4 + phi / 2)) / (2 * Math.PI)) * size;
};

/** The latitude at a fraction of the way down the mercator square. */
export const mercatorLat = (fraction: number) =>
  (Math.atan(Math.sinh(Math.PI * (1 - 2 * fraction))) * 180) / Math.PI;

/**
 * Heights in metres, about 1.2 km apart. The whole planet would need two gigabytes, so each worker
 * keeps only the tiles it used most recently. Tiles that hold no land were never fetched.
 */
export class Elevation {
  private readonly tiles = new Map<number, Int16Array | null>();

  constructor(private readonly limit = 220) {}

  private tile(x: number, y: number): Int16Array | null {
    const key = y * DEM_TILES + x;
    let tile = this.tiles.get(key);
    if (tile === undefined) {
      const path = join(DEM_DIR, `${x}_${y}.png`);
      tile = null;
      if (existsSync(path)) {
        const png = PNG.sync.read(readFileSync(path));
        const step = png.data.length / 65536;
        tile = new Int16Array(65536);
        for (let i = 0; i < 65536; i++) {
          const at = i * step;
          tile[i] = Math.round(
            (png.data[at] as number) * 256 +
              (png.data[at + 1] as number) +
              (png.data[at + 2] as number) / 256 -
              32768,
          );
        }
      }
      this.tiles.set(key, tile);
      if (this.tiles.size > this.limit) this.tiles.delete(this.tiles.keys().next().value as number);
    }
    return tile;
  }

  private pixel(x: number, y: number): number {
    const tile = this.tile(x >> 8, y >> 8);
    return tile ? (tile[(y & 255) * 256 + (x & 255)] as number) : 0;
  }

  /** Height blended between the four nearest samples. */
  at(lat: number, lng: number): number {
    const fx = (((((lng + 180) % 360) + 360) % 360) / 360) * DEM_PIXELS - 0.5;
    const fy = Math.max(0, Math.min(DEM_PIXELS - 1.001, mercatorY(lat) - 0.5));
    const x0 = (Math.floor(fx) + DEM_PIXELS) % DEM_PIXELS;
    const x1 = (x0 + 1) % DEM_PIXELS;
    const y0 = Math.floor(fy);
    const tx = fx - Math.floor(fx);
    const ty = fy - y0;
    const top = this.pixel(x0, y0) * (1 - tx) + this.pixel(x1, y0) * tx;
    const bottom = this.pixel(x0, y0 + 1) * (1 - tx) + this.pixel(x1, y0 + 1) * tx;
    return top * (1 - ty) + bottom * ty;
  }
}

export interface ClimateRaster {
  data: Uint8Array;
  width: number;
  height: number;
}

/** The 1 km Köppen-Geiger climate map, in shared memory. */
export async function loadClimateRaster(): Promise<ClimateRaster> {
  const tiff = await fromFile(join(CACHE, 'climate', 'Beck_KG_V1_present_0p0083.tif'));
  const image = await tiff.getImage();
  const width = image.getWidth();
  const height = image.getHeight();
  const data = new Uint8Array(new SharedArrayBuffer(width * height));
  data.set((await image.readRasters({ interleave: true })) as unknown as Uint8Array);
  return { data, width, height };
}

/** Köppen class at a point, borrowing from a nearby classified pixel along coasts. */
export function climateSampler({ data, width, height }: ClimateRaster) {
  const read = (x: number, y: number) =>
    data[Math.min(height - 1, Math.max(0, y)) * width + ((x + width) % width)] as number;
  return (lat: number, lng: number): number => {
    const x = Math.floor(((lng + 180) / 360) * width);
    const y = Math.floor(((90 - lat) / 180) * height);
    const direct = read(x, y);
    if (direct) return direct;
    for (let r = 2; r <= 48; r += 2) {
      for (const [dx, dy] of [
        [r, 0],
        [-r, 0],
        [0, r],
        [0, -r],
        [r, r],
        [-r, -r],
        [r, -r],
        [-r, r],
      ] as const) {
        const value = read(x + dx, y + dy);
        if (value) return value;
      }
    }
    return lat < -60 ? 30 : 29;
  };
}

export const loadClimate = async () => climateSampler(await loadClimateRaster());
