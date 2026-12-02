// Downloads the zoom-7 elevation tiles that contain land, from the AWS Open Data terrain tiles.
// Safe to run again: tiles already on disk are skipped.
import { existsSync, mkdirSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { DEM_DIR, DEM_TILES, Mask, SHORES, mercatorLat } from './sources';

const SOURCE = 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/7';
const AT_ONCE = 12;
const SAMPLES = 40;
const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47]);

const land = new Mask(14400).paint([...SHORES, 'ne_10m_lakes'], 1);

const wanted: [number, number][] = [];
for (let x = 0; x < DEM_TILES; x++) {
  for (let y = 0; y < DEM_TILES; y++) {
    let dry = false;
    for (let i = 0; i <= SAMPLES && !dry; i++) {
      const lng = ((x + i / SAMPLES) / DEM_TILES) * 360 - 180;
      for (let j = 0; j <= SAMPLES && !dry; j++) {
        dry = land.at(mercatorLat((y + j / SAMPLES) / DEM_TILES), lng) !== 0;
      }
    }
    if (dry) wanted.push([x, y]);
  }
}
mkdirSync(DEM_DIR, { recursive: true });
const missing = wanted.filter(([x, y]) => !existsSync(join(DEM_DIR, `${x}_${y}.png`)));
console.log(`${wanted.length} tiles contain land, ${missing.length} still to fetch`);

let done = 0;
let bytes = 0;
const failed: string[] = [];
async function fetchTile([x, y]: [number, number]) {
  for (let attempt = 1; attempt <= 5; attempt++) {
    try {
      const response = await fetch(`${SOURCE}/${x}/${y}.png`, { signal: AbortSignal.timeout(30_000) });
      if (!response.ok) throw new Error(`status ${response.status}`);
      const body = Buffer.from(await response.arrayBuffer());
      if (!body.subarray(0, 4).equals(PNG_SIGNATURE)) throw new Error('not a PNG');
      // Written under another name first, so a stopped run leaves no half file behind.
      const path = join(DEM_DIR, `${x}_${y}.png`);
      writeFileSync(`${path}.part`, body);
      renameSync(`${path}.part`, path);
      bytes += body.length;
      return;
    } catch (error) {
      if (attempt === 5) failed.push(`${x}/${y}: ${(error as Error).message}`);
      else await new Promise((resolve) => setTimeout(resolve, attempt * 800));
    }
  }
}

await Promise.all(
  Array.from({ length: AT_ONCE }, async () => {
    for (let next = missing.pop(); next; next = missing.pop()) {
      await fetchTile(next);
      if (++done % 500 === 0) console.log(`  ${done} fetched, ${Math.round(bytes / 1e6)} MB`);
    }
  }),
);
console.log(`Fetched ${done} tiles, ${Math.round(bytes / 1e6)} MB. Failed: ${failed.length}`);
if (failed.length) {
  console.log(failed.slice(0, 10).join('\n'));
  process.exit(1);
}
