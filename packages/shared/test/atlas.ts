import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import {
  type DetailBlock,
  EarthAtlas,
  type RegionSummary,
  type TerrainTile,
  decodeBlock,
  decodeTile,
  readPackIndex,
  summarise,
  tileOf,
} from '../src';

const root = new URL('../../../apps/web/public/world/', import.meta.url);
const read = (path: string) => readFileSync(new URL(path, root));
const index = JSON.parse(read('index.json').toString()) as {
  tiles: string[];
  packs: string[];
  landCells: number;
};
const tiles = new Set(index.tiles);
const packs = new Set(index.packs);
const buffer = (data: Buffer) =>
  data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) as ArrayBuffer;

class TestEarth extends EarthAtlas {
  protected override loadTile(id: string): TerrainTile | undefined {
    if (!tiles.has(id)) return undefined;
    const tile = decodeTile(buffer(gunzipSync(read(`overview/${id}.hxt`))));
    this.add(id, tile);
    return tile;
  }

  protected override loadBlock(id: string): DetailBlock | undefined {
    if (!packs.has(tileOf(id))) return undefined;
    const pack = read(`detail/${tileOf(id)}.hxd`);
    const entry = readPackIndex(tileOf(id), buffer(pack)).get(id);
    if (!entry) return undefined;
    const block = decodeBlock(
      id,
      buffer(gunzipSync(pack.subarray(entry.offset, entry.offset + entry.length))),
    );
    this.addBlock(id, block);
    return block;
  }
}

export const world = new TestEarth();
export const landCells = index.landCells;
export const regions: RegionSummary[] = (
  JSON.parse(read('regions.json').toString()) as [string, number, number, Record<string, number>, string[]][]
).map(([, count, , kinds, samples]) => ({ samples, richness: summarise(count, kinds) }));
