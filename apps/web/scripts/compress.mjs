// Writes .br and .gz copies beside the built files, so the server never compresses while serving.
import { cpSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { constants, brotliCompressSync, gzipSync } from 'node:zlib';

const root = fileURLToPath(new URL('../dist/', import.meta.url));
const publicDir = fileURLToPath(new URL('../public/', import.meta.url));

// Everything in public/ except the map itself, which is deployed separately.
for (const entry of readdirSync(publicDir)) {
  if (entry !== 'world') cpSync(join(publicDir, entry), join(root, entry), { recursive: true });
}
const TEXT = /\.(js|css|html|svg|json|geojson|webmanifest)$/;

let before = 0;
let after = 0;
function walk(directory) {
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) {
      walk(path);
    } else if (TEXT.test(entry.name) && statSync(path).size > 1024) {
      const body = readFileSync(path);
      const br = brotliCompressSync(body, { params: { [constants.BROTLI_PARAM_QUALITY]: 11 } });
      writeFileSync(`${path}.br`, br);
      writeFileSync(`${path}.gz`, gzipSync(body, { level: 9 }));
      before += body.length;
      after += br.length;
    }
  }
}
walk(root);
console.log(
  `compressed ${(before / 1e6).toFixed(1)} MB of text to ${(after / 1e6).toFixed(1)} MB with brotli`,
);
