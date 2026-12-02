import { closeSync, openSync, readFileSync, readSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import {
  type DetailBlock,
  EarthAtlas,
  PACK_FILE,
  PACK_HEADER_MAX,
  type PackEntry,
  type RegionSummary,
  TILE_FILE,
  type TerrainTile,
  WORLD_VERSION,
  decodeBlock,
  decodeTile,
  readPackIndex,
  summarise,
  tileOf,
} from '@hexhold/shared';

/** About 19 KB each, so the default holds the ground around many thousands of players in 80 MB. */
const BLOCKS_KEPT = 4000;

const exactBuffer = (data: Buffer) =>
  data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) as ArrayBuffer;

/**
 * The real Earth on the server. Nothing is loaded up front: each coarse tile and fine block is read
 * from disk the first time a game touches it, and the least recently added blocks are let go once the
 * limit is reached. Reading a block takes well under a millisecond.
 */
export class DiskEarth extends EarthAtlas {
  private readonly tileIds: ReadonlySet<string>;
  private readonly packIds: ReadonlySet<string>;
  private readonly indexes = new Map<string, Map<string, PackEntry>>();
  readonly landCells: number;
  private summaries: RegionSummary[] | null = null;
  blocksRead = 0;

  constructor(
    readonly directory: string,
    blockLimit = BLOCKS_KEPT,
  ) {
    super(blockLimit);
    const index = JSON.parse(readFileSync(join(directory, 'index.json'), 'utf8'));
    if (index.version !== WORLD_VERSION)
      throw new Error('World files are out of date. Run `pnpm world` to rebuild them.');
    this.tileIds = new Set(index.tiles);
    this.packIds = new Set(index.packs);
    this.landCells = index.landCells;
  }

  protected override loadTile(id: string): TerrainTile | undefined {
    if (!this.tileIds.has(id)) return undefined;
    const file = gunzipSync(readFileSync(join(this.directory, 'overview', `${id}.${TILE_FILE}`)));
    const tile = decodeTile(exactBuffer(file));
    this.add(id, tile);
    return tile;
  }

  private read(path: string, offset: number, length: number): Buffer {
    const out = Buffer.alloc(length);
    const file = openSync(path, 'r');
    try {
      const got = readSync(file, out, 0, length, offset);
      return out.subarray(0, got);
    } finally {
      closeSync(file);
    }
  }

  protected override loadBlock(id: string): DetailBlock | undefined {
    const tile = tileOf(id);
    if (!this.packIds.has(tile)) return undefined;
    const path = join(this.directory, 'detail', `${tile}.${PACK_FILE}`);
    let index = this.indexes.get(tile);
    if (!index) {
      index = readPackIndex(tile, exactBuffer(this.read(path, 0, PACK_HEADER_MAX)));
      this.indexes.set(tile, index);
    }
    const entry = index.get(id);
    if (!entry) return undefined;
    const block = decodeBlock(id, exactBuffer(gunzipSync(this.read(path, entry.offset, entry.length))));
    this.addBlock(id, block);
    this.blocksRead++;
    return block;
  }

  regions(): RegionSummary[] {
    this.summaries ??= (
      JSON.parse(readFileSync(join(this.directory, 'regions.json'), 'utf8')) as [
        string,
        number,
        number,
        Record<string, number>,
        string[],
      ][]
    ).map(([, count, , kinds, samples]) => ({ samples, richness: summarise(count, kinds) }));
    return this.summaries;
  }
}
