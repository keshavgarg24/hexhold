// Fetches terrain for whoever needs it: the page and each painter thread have their own.
import {
  type EarthAtlas,
  PACK_FILE,
  PACK_HEADER_MAX,
  type PackEntry,
  TILE_FILE,
  WORLD_VERSION,
  blockOf,
  decodeBlock,
  decodeTile,
  readPackIndex,
  tileOf,
  unpack,
} from '@hexhold/shared/map';

/**
 * Where the built map lives. It is plain files, so in production it can come from a CDN such as
 * Cloudflare R2 and never touch the game server.
 */
export const WORLD_URL = (import.meta.env.VITE_WORLD_URL || '/world').replace(/\/$/, '');
export const worldFile = (path: string) => `${WORLD_URL}/${path}?v=${WORLD_VERSION}`;

export interface WorldIndex {
  version: number;
  tiles: string[];
  /** Tiles that also have a pack of fine detail. */
  packs: string[];
  landCells: number;
  places: number;
}

export async function getJson<T>(path: string): Promise<T> {
  const response = await fetch(worldFile(path));
  if (!response.ok) throw new Error(`${path} failed with ${response.status}`);
  return response.json() as Promise<T>;
}

/** Reads packs of compressed blocks with range requests, so one block costs only its own bytes. */
export class PackReader {
  private readonly indexes = new Map<string, Promise<Map<string, PackEntry>>>();
  /** Kept only for a host that ignores ranges and sends whole files. */
  private readonly whole = new Map<string, ArrayBuffer>();

  constructor(
    private readonly folder: string,
    private readonly extension: string,
  ) {}

  private async range(tile: string, from: number, length: number): Promise<ArrayBuffer> {
    const held = this.whole.get(tile);
    if (held) return held.slice(from, from + length);
    const response = await fetch(worldFile(`${this.folder}/${tile}.${this.extension}`), {
      headers: { Range: `bytes=${from}-${from + length - 1}` },
    });
    if (!response.ok) throw new Error(`Map request failed with ${response.status}`);
    const body = await response.arrayBuffer();
    if (response.status === 206) return body;
    this.whole.set(tile, body);
    if (this.whole.size > 4) this.whole.delete(this.whole.keys().next().value as string);
    return body.slice(from, from + length);
  }

  /** The block's unpacked bytes, or null if the pack does not hold it. */
  async read(tile: string, block: string): Promise<ArrayBuffer | null> {
    let index = this.indexes.get(tile);
    if (!index) {
      index = this.range(tile, 0, PACK_HEADER_MAX).then((header) => readPackIndex(tile, header));
      this.indexes.set(tile, index);
      index.catch(() => this.indexes.delete(tile));
    }
    const entry = (await index).get(block);
    return entry ? unpack(await this.range(tile, entry.offset, entry.length)) : null;
  }
}

/** Fills an atlas with whatever a set of cells needs, asking for each file once. */
export class TerrainLoader {
  private info: Promise<{ tiles: Set<string>; packs: Set<string>; index: WorldIndex }> | null = null;
  private readonly pending = new Map<string, Promise<void>>();
  /** Blocks that turned out to be open water. */
  private readonly empty = new Set<string>();
  private readonly packs = new PackReader('detail', PACK_FILE);

  constructor(public earth: EarthAtlas) {}

  start() {
    this.info ??= getJson<WorldIndex>('index.json').then((index) => {
      if (index.version !== WORLD_VERSION) throw new Error('The map files are out of date');
      return { tiles: new Set(index.tiles), packs: new Set(index.packs), index };
    });
    this.info.catch(() => {
      this.info = null;
    });
    return this.info;
  }

  private once(key: string, work: () => Promise<void>) {
    let wait = this.pending.get(key);
    if (!wait) {
      wait = work().finally(() => this.pending.delete(key));
      this.pending.set(key, wait);
    }
    return wait;
  }

  private async tile(id: string, earth: EarthAtlas) {
    const response = await fetch(worldFile(`overview/${id}.${TILE_FILE}`));
    if (!response.ok) throw new Error(`Terrain request failed with ${response.status}`);
    earth.add(id, decodeTile(await unpack(await response.arrayBuffer())));
  }

  private async block(id: string, earth: EarthAtlas) {
    const bytes = await this.packs.read(tileOf(id), id);
    if (bytes) earth.addBlock(id, decodeBlock(id, bytes));
    else this.empty.add(id);
  }

  /**
   * `coarse` are cells read from the overview; `fine` are cells whose block of game hexagons is wanted.
   * Resolves true if something new arrived.
   */
  async need(coarse: Iterable<string>, fine: Iterable<string> = []): Promise<boolean> {
    const info = await this.start();
    const earth = this.earth;
    const tiles = new Set<string>();
    const blocks = new Set<string>();
    for (const cell of coarse) tiles.add(tileOf(cell));
    for (const cell of fine) {
      blocks.add(blockOf(cell));
      tiles.add(tileOf(cell));
    }
    const waits: Promise<void>[] = [];
    for (const id of tiles) {
      if (info.tiles.has(id) && !earth.has(id)) waits.push(this.once(id, () => this.tile(id, earth)));
    }
    for (const id of blocks) {
      if (info.packs.has(tileOf(id)) && !earth.hasBlock(id) && !this.empty.has(id)) {
        waits.push(this.once(id, () => this.block(id, earth)));
      }
    }
    await Promise.all(waits);
    return waits.length > 0;
  }

  get busy() {
    return this.pending.size > 0;
  }
}
