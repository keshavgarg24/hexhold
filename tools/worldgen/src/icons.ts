// Home-screen icons, rendered from the crest.
import { readFileSync } from 'node:fs';
import sharp from 'sharp';

const publicDir = new URL('../../../apps/web/public/', import.meta.url).pathname;
const crest = readFileSync(`${publicDir}crest.svg`);
const NAVY = '#10283b';

async function icon(file: string, size: number, inset: number) {
  const art = await sharp(crest, { density: 1200 })
    .resize(Math.round(size * inset), Math.round(size * inset))
    .png()
    .toBuffer();
  await sharp({ create: { width: size, height: size, channels: 4, background: NAVY } })
    .composite([{ input: art, gravity: 'centre' }])
    .png()
    .toFile(`${publicDir}${file}`);
}

await icon('icon-192.png', 192, 0.86);
await icon('icon-512.png', 512, 0.86);
// Maskable icons are cropped to a circle on some phones, so the art sits well inside.
await icon('icon-maskable-512.png', 512, 0.62);
console.log('Icons written.');
