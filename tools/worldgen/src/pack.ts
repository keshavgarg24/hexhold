import { writeFileSync } from 'node:fs';
import { cellToChildren } from 'h3-js';
import { PACK_ENTRY_BYTES, PACK_MAGIC } from '../../../packages/shared/src/atlas';
import { BLOCK_RESOLUTION } from '../../../packages/shared/src/terrain';

/** Writes one pack: a short table, then each block's already-compressed bytes. */
export function writePack(path: string, tile: string, blocks: ReadonlyMap<string, Uint8Array>) {
  const positions = new Map(cellToChildren(tile, BLOCK_RESOLUTION).map((block, i) => [block, i]));
  const entries = [...blocks]
    .map(([block, data]) => ({ at: positions.get(block) as number, data }))
    .sort((a, b) => a.at - b.at);
  const header = Buffer.alloc(6 + entries.length * PACK_ENTRY_BYTES);
  header.writeUInt32LE(PACK_MAGIC, 0);
  header.writeUInt16LE(entries.length, 4);
  let offset = header.length;
  entries.forEach(({ at, data }, i) => {
    const start = 6 + i * PACK_ENTRY_BYTES;
    header.writeUInt8(at, start);
    header.writeUInt32LE(offset, start + 1);
    header.writeUInt32LE(data.length, start + 5);
    offset += data.length;
  });
  writeFileSync(path, Buffer.concat([header, ...entries.map((e) => e.data)]));
}
