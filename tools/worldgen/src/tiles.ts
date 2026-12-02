import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import sharp from 'sharp';
import { DEM_SIZE, Mask, OUT, loadClimate, loadElevation } from './sources';

const MAX_ZOOM = 6;
/** The elevation view is painted at half the detail. */
const HEIGHT_ZOOM = 5;
const TILE = 256;
const WEBP = { quality: 76, effort: 3 };

type Rgb = [number, number, number];

console.log('Reading coastlines, elevation and climate…');
const surface = new Mask()
  .paint(['ne_10m_land', 'ne_10m_minor_islands', 'ne_10m_antarctic_ice_shelves_polys'], 1)
  .paint(['ne_10m_glaciated_areas'], 3)
  .paint(['ne_10m_lakes'], 2);
const urban = new Mask().paint(['ne_10m_urban_areas'], 1);
const dem = loadElevation();
const climateAt = await loadClimate();

const hex = (value: string): Rgb => [
  Number.parseInt(value.slice(1, 3), 16),
  Number.parseInt(value.slice(3, 5), 16),
  Number.parseInt(value.slice(5, 7), 16),
];

const BIOME: Record<number, Rgb> = Object.fromEntries(
  (
    [
      [1, '#2e7343'],
      [2, '#357b45'],
      [3, '#a5a350'],
      [4, '#e3c383'],
      [5, '#cdb78c'],
      [6, '#cbac67'],
      [7, '#bcad71'],
      [8, '#a3a258'],
      [9, '#8d9c55'],
      [10, '#84945c'],
      [11, '#82a34f'],
      [12, '#6f9a50'],
      [13, '#678c55'],
      [14, '#80a84e'],
      [15, '#6c9b4c'],
      [16, '#5d8855'],
      [17, '#a1a464'],
      [18, '#949c64'],
      [19, '#59775a'],
      [20, '#627a62'],
      [21, '#8ea456'],
      [22, '#719454'],
      [23, '#4c6f52'],
      [24, '#566f5a'],
      [25, '#8aa654'],
      [26, '#668f50'],
      [27, '#466b4e'],
      [28, '#4f6b55'],
      [29, '#a2a38b'],
      [30, '#e9f0ee'],
    ] as [number, string][]
  ).map(([code, color]) => [code, hex(color)]),
);

const ramp = (stops: [number, string][]) => {
  const parsed = stops.map(([at, color]) => [at, hex(color)] as const);
  return (value: number): Rgb => {
    let previous = parsed[0] as (typeof parsed)[number];
    for (const stop of parsed) {
      if (value <= stop[0]) {
        const t = stop[0] === previous[0] ? 0 : (value - previous[0]) / (stop[0] - previous[0]);
        return mix(previous[1], stop[1], Math.max(0, t));
      }
      previous = stop;
    }
    return previous[1];
  };
};

function mix(a: Rgb, b: Rgb, t: number): Rgb {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}

const seaColor = ramp([
  [-9000, '#0d2f4a'],
  [-6000, '#12405e'],
  [-4000, '#175272'],
  [-2500, '#1b5d7f'],
  [-1000, '#21698a'],
  [-200, '#2c7d9a'],
  [-60, '#4398aa'],
  [0, '#62b1b6'],
]);

function hash(x: number, y: number): number {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1103515245);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

const smooth = (t: number) => t * t * (3 - 2 * t);

function noise(x: number, y: number): number {
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const tx = smooth(x - x0);
  const ty = smooth(y - y0);
  const top = hash(x0, y0) + (hash(x0 + 1, y0) - hash(x0, y0)) * tx;
  const bottom = hash(x0, y0 + 1) + (hash(x0 + 1, y0 + 1) - hash(x0, y0 + 1)) * tx;
  return top + (bottom - top) * ty;
}

const lngOfPixel = (x: number) => (x / DEM_SIZE) * 360 - 180;
const latOfPixel = (y: number) => (Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / DEM_SIZE))) * 180) / Math.PI;

const pixels = Buffer.alloc(DEM_SIZE * DEM_SIZE * 3);
const HALF = DEM_SIZE / 2;
const heights = Buffer.alloc(HALF * HALF * 3);
const heightColor = ramp([
  [0, '#2f7d5b'],
  [200, '#6fa653'],
  [500, '#c3c261'],
  [1000, '#e0a74a'],
  [2000, '#c8693a'],
  [3000, '#9a4a3c'],
  [4500, '#8d6f78'],
  [5500, '#d9cfd8'],
  [7000, '#ffffff'],
]);
const depthColor = ramp([
  [-8000, '#0a1c38'],
  [-4000, '#15325c'],
  [-1000, '#25528a'],
  [0, '#4b86b8'],
]);
const heightAt = (x: number, y: number) =>
  dem[Math.min(DEM_SIZE - 1, Math.max(0, y)) * DEM_SIZE + ((x + DEM_SIZE) % DEM_SIZE)] as number;

console.log('Painting the world…');
for (let y = 0; y < DEM_SIZE; y++) {
  const lat = latOfPixel(y + 0.5);
  const latAbove = latOfPixel(y + 0.25);
  const latBelow = latOfPixel(y + 0.75);
  const metresPerPixel = (40_075_000 / DEM_SIZE) * Math.cos((lat * Math.PI) / 180);
  for (let x = 0; x < DEM_SIZE; x++) {
    const lng = lngOfPixel(x + 0.5);
    const height = heightAt(x, y);

    let land = 0;
    let lake = 0;
    let glacier = 0;
    for (const sampleLat of [latAbove, latBelow]) {
      for (const offset of [0.25, 0.75]) {
        const kind = surface.at(sampleLat, lngOfPixel(x + offset));
        if (kind === 1) land++;
        else if (kind === 3) glacier++;
        else if (kind === 2) lake++;
      }
    }
    const dryShare = (land + glacier) / 4;
    const lakeShare = lake / 4;

    const dx = (heightAt(x + 1, y) - heightAt(x - 1, y)) / (2 * metresPerPixel);
    const dy = (heightAt(x, y + 1) - heightAt(x, y - 1)) / (2 * metresPerPixel);
    const exaggeration = dryShare > 0 ? 9 : 2.5;
    // Light from the north-west.
    const slope = (dx + dy) * exaggeration;
    const lit =
      (slope * 0.5 + Math.SQRT1_2) / Math.sqrt(1 + (dx * dx + dy * dy) * exaggeration * exaggeration);
    const shade = Math.max(-1, Math.min(1, (lit - Math.SQRT1_2) * 1.5));

    let color = seaColor(Math.min(-1, height));
    if (lakeShare > 0) color = mix(color, hex('#4f9fb4'), lakeShare);

    if (dryShare > 0) {
      const wobble = noise(x / 9, y / 9) - 0.5;
      const wobbleY = noise(x / 9 + 71, y / 9 + 13) - 0.5;
      let ground = BIOME[climateAt(lat + wobbleY * 0.35, lng + wobble * 0.35)] as Rgb;
      const polar = glacier > 0 || (BIOME[30] === ground && Math.abs(lat) > 55);
      if (polar) ground = hex('#e9f0ee');
      else {
        const rocky = Math.max(0, Math.min(1, (height - 1100) / 2600));
        ground = mix(ground, hex('#8f7761'), rocky * 0.85);
        const snowline = 6000 - Math.max(0, Math.abs(lat) - 25) * 90;
        const snow = Math.max(0, Math.min(1, (height - snowline + noise(x / 5, y / 5) * 500) / 500));
        ground = mix(ground, hex('#f4f6f2'), snow);
      }
      // Broad, middling and fine variation, so no two valleys are the same green.
      const grain =
        (noise(x / 2.4, y / 2.4) - 0.5) * 13 +
        (noise(x / 11, y / 11) - 0.5) * 15 +
        (noise(x / 70, y / 70) - 0.5) * 18;
      const hue = noise(x / 27 + 31, y / 27 + 77) - 0.5;
      ground = [
        ground[0] + grain + hue * 16,
        ground[1] + grain - hue * 4,
        ground[2] + grain * 0.8 - hue * 12,
      ];
      if (urban.at(lat, lng))
        ground = mix(ground, noise(x / 1.3, y / 1.3) > 0.5 ? hex('#cfc6ba') : hex('#9d968f'), 0.78);
      color = mix(color, ground, dryShare);
    }

    const light = shade * (dryShare > 0 ? 78 : 22);
    const o = (y * DEM_SIZE + x) * 3;
    pixels[o] = Math.max(0, Math.min(255, color[0] + light));
    pixels[o + 1] = Math.max(0, Math.min(255, color[1] + light));
    pixels[o + 2] = Math.max(0, Math.min(255, color[2] + light * 0.9));

    if (x % 2 === 0 && y % 2 === 0) {
      let tint = dryShare > 0.5 ? heightColor(Math.max(0, height)) : depthColor(Math.min(0, height));
      const relief = shade * (dryShare > 0.5 ? 70 : 26);
      tint = [tint[0] + relief, tint[1] + relief, tint[2] + relief];
      const h = ((y / 2) * HALF + x / 2) * 3;
      for (let k = 0; k < 3; k++) heights[h + k] = Math.max(0, Math.min(255, tint[k] as number));
    }
  }
  if (y % 1024 === 0) console.log(`  row ${y}`);
}

async function pyramid(folder: string, base: Buffer, maxZoom: number) {
  const root = `${OUT}${folder}`;
  rmSync(root, { recursive: true, force: true });
  let level = base;
  let written = 0;
  for (let zoom = maxZoom; zoom >= 0; zoom--) {
    const size = TILE * 2 ** zoom;
    if (zoom < maxZoom) {
      level = await sharp(level, {
        raw: { width: size * 2, height: size * 2, channels: 3 },
        limitInputPixels: false,
      })
        .resize(size, size, { kernel: 'lanczos2' })
        .raw()
        .toBuffer();
    }
    console.log(`Writing ${folder} zoom ${zoom}…`);
    const image = { raw: { width: size, height: size, channels: 3 as const }, limitInputPixels: false };
    for (let tx = 0; tx < 2 ** zoom; tx++) {
      mkdirSync(`${root}/${zoom}/${tx}`, { recursive: true });
      // One column of the full image at a time keeps memory use flat.
      const column = await sharp(level, image)
        .extract({ left: tx * TILE, top: 0, width: TILE, height: size })
        .raw()
        .toBuffer();
      await Promise.all(
        Array.from({ length: 2 ** zoom }, async (_, ty) => {
          const tile = await sharp(column.subarray(ty * TILE * TILE * 3, (ty + 1) * TILE * TILE * 3), {
            raw: { width: TILE, height: TILE, channels: 3 },
          })
            .webp(WEBP)
            .toBuffer();
          writeFileSync(`${root}/${zoom}/${tx}/${ty}.webp`, tile);
          written++;
        }),
      );
    }
  }
  console.log(`Wrote ${written} ${folder} tiles.`);
}

await pyramid('tiles', pixels, MAX_ZOOM);
await pyramid('heights', heights, HEIGHT_ZOOM);
