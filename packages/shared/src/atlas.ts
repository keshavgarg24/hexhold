import {
  cellToChildPos,
  cellToChildren,
  cellToChildrenSize,
  cellToLatLng,
  cellToParent,
  getResolution,
  greatCircleDistance,
  gridDisk,
  gridDistance,
  gridPathCells,
  isValidCell,
  latLngToCell,
} from 'h3-js';
import {
  BLOCK_RESOLUTION,
  CLIMATE_BITS,
  COAST_BIT,
  HEIGHT_RESOLUTION,
  type LandTerrain,
  OVERVIEW_RESOLUTION,
  RELIEF_SHIFT,
  RIVER_BIT,
  TERRAIN_BITS,
  TERRAIN_ORDER,
  TILE_RESOLUTION,
  WORLD_RESOLUTION,
  isLand,
} from './terrain';

/** Live territory is streamed in chunks of this resolution, 343 cells each. */
export const CHUNK_RESOLUTION = 6;
/** The grain of the far-away overview and the activity heat maps. */
export const REGION_RESOLUTION = 3;
/** The finest grain at which territory heat is counted, about 45 km across. */
export const HEAT_RESOLUTION = 4;
/** Average distance between the centres of neighbouring cells. */
export const CELL_SPACING_KM = 0.35;
/** Average area of one cell, in square kilometres. */
export const CELL_AREA_KM2 = 0.105;

export interface Land {
  terrain: LandTerrain;
  coast: boolean;
  river: boolean;
  elevation: number;
  /** Köppen class (see CLIMATES); 0 on invented or painted ground. */
  climate: number;
  /** Ruggedness class from 0 to 7 (see RELIEF_NAMES). */
  relief: number;
}

/** Whatever supplies the ground: the real Earth, a crop of it, a generated world or painted edits. */
export interface Atlas {
  get(cell: string): Land | undefined;
}

/** Roughly how many game cells one chunk spans, rounded down so no chunk is missed. */
const CHUNK_SPAN = 16;
/** Every chunk that could hold a cell within `range` steps of this one. */
export const chunksWithin = (cell: string, range: number): string[] =>
  gridDisk(cellToParent(cell, CHUNK_RESOLUTION), Math.ceil(range / CHUNK_SPAN) + 1);

const PARENT_CACHE = 600_000;

/**
 * Turning a cell into the area around it goes through text conversion, and the server asks the same
 * questions constantly, so each answer is worked out once.
 */
function parentFinder(resolution: number) {
  const known = new Map<string, string>();
  return (cell: string): string => {
    let parent = known.get(cell);
    if (parent === undefined) {
      if (known.size >= PARENT_CACHE) known.clear();
      known.set(cell, (parent = cellToParent(cell, resolution)));
    }
    return parent;
  };
}

export const chunkOf = parentFinder(CHUNK_RESOLUTION);
export const blockOf = parentFinder(BLOCK_RESOLUTION);
export const tileOf = parentFinder(TILE_RESOLUTION);
export const heatRegionOf = parentFinder(HEAT_RESOLUTION);
export const regionOf = parentFinder(REGION_RESOLUTION);
const overviewOf = parentFinder(OVERVIEW_RESOLUTION);
export const cellAt = (lat: number, lng: number) => latLngToCell(lat, lng, WORLD_RESOLUTION);
export const isWorldCell = (cell: string) => isValidCell(cell) && getResolution(cell) === WORLD_RESOLUTION;

const NEIGHBOUR_CACHE = 400_000;
const adjacency = new Map<string, readonly string[]>();

export function neighbors(cell: string): readonly string[] {
  let list = adjacency.get(cell);
  if (!list) {
    if (adjacency.size >= NEIGHBOUR_CACHE) adjacency.clear();
    adjacency.set(cell, (list = gridDisk(cell, 1).filter((c) => c !== cell)));
  }
  return list;
}

const centres = new Map<string, [number, number]>();
export function centreOf(cell: string): [number, number] {
  let point = centres.get(cell);
  if (!point) {
    if (centres.size >= NEIGHBOUR_CACHE) centres.clear();
    centres.set(cell, (point = cellToLatLng(cell) as [number, number]));
  }
  return point;
}

export const kilometres = (a: string, b: string) => greatCircleDistance(centreOf(a), centreOf(b), 'km');
const WALKABLE_KM = 400;

export function distance(a: string, b: string): number {
  const km = kilometres(a, b);
  if (km < WALKABLE_KM) {
    try {
      return gridDistance(a, b);
    } catch {
      // H3 cannot walk across some pentagon edges.
    }
  }
  return Math.round(km / CELL_SPACING_KM);
}

/** One tile of the Earth: a terrain byte, a climate byte and a height for every cell under it. */
export interface TerrainTile {
  kinds: Uint8Array;
  climates: Uint8Array;
  heights: Int16Array;
}

/**
 * The stored layout, before gzip: all terrain bytes, then all climate bytes, then each cell's change in
 * height from the one before it, low bytes and high bytes kept apart. Neighbouring cells are alike, so
 * this compresses to a fraction of the raw size.
 */
export function encodeTile(tile: TerrainTile): Uint8Array {
  const count = tile.kinds.length;
  const out = new Uint8Array(count * 4);
  out.set(tile.kinds, 0);
  out.set(tile.climates, count);
  let previous = 0;
  for (let i = 0; i < count; i++) {
    const height = tile.heights[i] as number;
    const delta = (height - previous) & 0xffff;
    previous = height;
    out[count * 2 + i] = delta & 0xff;
    out[count * 3 + i] = delta >> 8;
  }
  return out;
}

export function decodeTile(buffer: ArrayBuffer): TerrainTile {
  const count = buffer.byteLength / 4;
  const low = new Uint8Array(buffer, count * 2, count);
  const high = new Uint8Array(buffer, count * 3, count);
  const heights = new Int16Array(count);
  let previous = 0;
  for (let i = 0; i < count; i++) {
    previous = (previous + ((low[i] as number) | ((high[i] as number) << 8))) & 0xffff;
    heights[i] = previous;
  }
  return { kinds: new Uint8Array(buffer, 0, count), climates: new Uint8Array(buffer, count, count), heights };
}

export function unpackLand(byte: number, climateByte: number, elevation: number): Land | undefined {
  const terrain = TERRAIN_ORDER[byte & TERRAIN_BITS];
  if (!terrain || !isLand(terrain)) return undefined;
  return {
    terrain,
    coast: (byte & COAST_BIT) !== 0,
    river: (byte & RIVER_BIT) !== 0,
    elevation,
    climate: climateByte & CLIMATE_BITS,
    relief: climateByte >> RELIEF_SHIFT,
  };
}

/** Fine terrain for one block: a byte for every game cell and a height for every group of seven. */
export interface DetailBlock {
  kinds: Uint8Array;
  heights: Int16Array;
}

/** Stored like a tile: terrain bytes, then height changes with low and high bytes kept apart. */
export function encodeBlock(block: DetailBlock): Uint8Array {
  const cells = block.kinds.length;
  const heights = block.heights.length;
  const out = new Uint8Array(cells + heights * 2);
  out.set(block.kinds, 0);
  let previous = 0;
  for (let i = 0; i < heights; i++) {
    const height = block.heights[i] as number;
    const delta = (height - previous) & 0xffff;
    previous = height;
    out[cells + i] = delta & 0xff;
    out[cells + heights + i] = delta >> 8;
  }
  return out;
}

export function decodeBlock(id: string, buffer: ArrayBuffer): DetailBlock {
  const cells = cellToChildrenSize(id, WORLD_RESOLUTION);
  const count = cellToChildrenSize(id, HEIGHT_RESOLUTION);
  if (buffer.byteLength !== cells + count * 2) throw new Error(`Terrain block ${id} is damaged`);
  const low = new Uint8Array(buffer, cells, count);
  const high = new Uint8Array(buffer, cells + count, count);
  const heights = new Int16Array(count);
  let previous = 0;
  for (let i = 0; i < count; i++) {
    previous = (previous + ((low[i] as number) | ((high[i] as number) << 8))) & 0xffff;
    heights[i] = previous;
  }
  return { kinds: new Uint8Array(buffer, 0, cells), heights };
}

/**
 * A detail pack holds every block under one tile. It opens with a short table, so a reader can fetch
 * the table and then only the blocks it needs: magic, count, then (child position, offset, length).
 */
export const PACK_MAGIC = 0x31445848;
export const PACK_ENTRY_BYTES = 9;
export const PACK_HEADER_MAX = 6 + 49 * PACK_ENTRY_BYTES;

export interface PackEntry {
  offset: number;
  length: number;
}

export function readPackIndex(tile: string, header: ArrayBuffer): Map<string, PackEntry> {
  const view = new DataView(header);
  if (view.getUint32(0, true) !== PACK_MAGIC) throw new Error(`Terrain pack ${tile} is damaged`);
  const blocks = cellToChildren(tile, BLOCK_RESOLUTION);
  const index = new Map<string, PackEntry>();
  for (let i = 0; i < view.getUint16(4, true); i++) {
    const at = 6 + i * PACK_ENTRY_BYTES;
    index.set(blocks[view.getUint8(at)] as string, {
      offset: view.getUint32(at + 1, true),
      length: view.getUint32(at + 5, true),
    });
  }
  return index;
}

const LAND_CACHE = 500_000;
const BLOCK_CELLS = 7 ** (WORLD_RESOLUTION - BLOCK_RESOLUTION);

/**
 * The real Earth, held at two grains. The coarse overview answers for large hexagons; game cells come
 * from detail blocks. Both are added as they are needed, and the oldest blocks are dropped once the
 * limit is reached. A cell whose data is not held reads as water.
 */
export class EarthAtlas implements Atlas {
  private readonly tiles = new Map<string, TerrainTile>();
  private readonly blocks = new Map<string, DetailBlock>();
  private readonly known = new Map<string, Land | null>();

  constructor(private readonly blockLimit = Number.POSITIVE_INFINITY) {}

  has(tile: string) {
    return this.tiles.has(tile);
  }

  add(tile: string, data: TerrainTile) {
    this.tiles.set(tile, data);
  }

  hasBlock(block: string) {
    return this.blocks.has(block);
  }

  addBlock(id: string, data: DetailBlock) {
    this.blocks.set(id, data);
    while (this.blocks.size > this.blockLimit) {
      this.blocks.delete(this.blocks.keys().next().value as string);
    }
  }

  get blockCount() {
    return this.blocks.size;
  }

  /** Called for a game cell whose block is not held; a reader that can load at once overrides it. */
  protected loadBlock(_id: string): DetailBlock | undefined {
    return undefined;
  }

  protected loadTile(_id: string): TerrainTile | undefined {
    return undefined;
  }

  private tile(id: string) {
    return this.tiles.get(id) ?? this.loadTile(id);
  }

  private overviewAt(cell: string): [TerrainTile, number] | undefined {
    const tile = this.tile(tileOf(cell));
    return tile && [tile, cellToChildPos(cell, TILE_RESOLUTION)];
  }

  get(cell: string): Land | undefined {
    const cached = this.known.get(cell);
    if (cached !== undefined) return cached ?? undefined;

    if (getResolution(cell) <= OVERVIEW_RESOLUTION) {
      const found = this.overviewAt(cell);
      if (!found) return undefined;
      const [tile, at] = found;
      return unpackLand(tile.kinds[at] as number, tile.climates[at] as number, tile.heights[at] as number);
    }

    const id = blockOf(cell);
    const block = this.blocks.get(id) ?? this.loadBlock(id);
    if (!block) return undefined;
    const at = cellToChildPos(cell, BLOCK_RESOLUTION);
    const byte = block.kinds[at] as number;
    const coarse = this.overviewAt(overviewOf(cell));
    // Pentagons number their children unevenly, so only they take the long way round.
    const high =
      block.kinds.length === BLOCK_CELLS
        ? Math.floor(at / 7)
        : cellToChildPos(cellToParent(cell, HEIGHT_RESOLUTION), BLOCK_RESOLUTION);
    const land = unpackLand(
      byte,
      coarse ? (coarse[0].climates[coarse[1]] as number) : 0,
      block.heights[high] as number,
    );
    if (this.known.size >= LAND_CACHE) this.known.clear();
    this.known.set(cell, land ?? null);
    return land;
  }
}

const seaPaths = new Map<string, boolean>();
const SEA_CACHE_LIMIT = 200_000;
const OPEN_WATER_SHARE = 0.6;
const seaCaches = new WeakMap<Atlas, typeof seaPaths>();

/** True when the straight route between two coasts runs mostly over water. */
export function crossesSea(atlas: Atlas, a: string, b: string): boolean {
  let cache = seaCaches.get(atlas);
  if (!cache) seaCaches.set(atlas, (cache = new Map()));
  const key = a < b ? a + b : b + a;
  let result = cache.get(key);
  if (result === undefined) {
    try {
      const between = gridPathCells(a < b ? a : b, a < b ? b : a).slice(1, -1);
      result =
        between.length > 0 &&
        between.filter((c) => !atlas.get(c)).length / between.length >= OPEN_WATER_SHARE;
    } catch {
      result = false;
    }
    if (cache.size >= SEA_CACHE_LIMIT) cache.clear();
    cache.set(key, result);
  }
  return result;
}
