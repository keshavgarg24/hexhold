// Reads the 100 m land-cover raster, a square of pixels at a time. The whole map is about 51 billion
// pixels, so only the squares around the hexagons being classified are ever decoded.
import { join } from 'node:path';
import { type GeoTIFF, type GeoTIFFImage, fromFile } from 'geotiff';
import { CACHE } from './sources';

export const COVER_PATH = join(CACHE, 'landcover', 'lc100_2019.tif');
const CHUNK_BITS = 9;
const CHUNK = 1 << CHUNK_BITS;

export class LandCover {
  private readonly chunks = new Map<number, Uint8Array>();
  private lastKey = -1;
  private last: Uint8Array | undefined;

  private constructor(
    private readonly image: GeoTIFFImage,
    private readonly width: number,
    private readonly height: number,
    private readonly west: number,
    private readonly north: number,
    private readonly perDegreeX: number,
    private readonly perDegreeY: number,
    private readonly limit: number,
  ) {}

  static async open(limit = 260): Promise<LandCover> {
    const tiff: GeoTIFF = await fromFile(COVER_PATH);
    const image = await tiff.getImage();
    const [west, north] = image.getOrigin() as [number, number, number];
    const [dx, dy] = image.getResolution() as [number, number, number];
    return new LandCover(
      image,
      image.getWidth(),
      image.getHeight(),
      west,
      north,
      1 / dx,
      1 / Math.abs(dy),
      limit,
    );
  }

  private pixelX(lng: number) {
    const x = Math.floor((lng - this.west) * this.perDegreeX);
    return ((x % this.width) + this.width) % this.width;
  }

  private pixelY(lat: number) {
    return Math.floor((this.north - lat) * this.perDegreeY);
  }

  private key(cx: number, cy: number) {
    return cy * 100_000 + cx;
  }

  /** Decodes every square needed for these points, so that `at` can then answer at once. */
  async load(points: Iterable<readonly [lat: number, lng: number]>) {
    const wanted = new Set<number>();
    for (const [lat, lng] of points) {
      const y = this.pixelY(lat);
      if (y >= 0 && y < this.height) wanted.add(this.key(this.pixelX(lng) >> CHUNK_BITS, y >> CHUNK_BITS));
    }
    for (const key of wanted) {
      const held = this.chunks.get(key);
      if (held) {
        // Moved to the back of the queue, so squares in use are the last to be dropped.
        this.chunks.delete(key);
        this.chunks.set(key, held);
        continue;
      }
      const cx = key % 100_000;
      const cy = Math.floor(key / 100_000);
      const window = [
        cx * CHUNK,
        cy * CHUNK,
        Math.min(this.width, (cx + 1) * CHUNK),
        Math.min(this.height, (cy + 1) * CHUNK),
      ];
      const data = (await this.image.readRasters({ window, interleave: true })) as unknown as Uint8Array;
      const w = (window[2] as number) - (window[0] as number);
      const square = new Uint8Array(CHUNK * CHUNK);
      for (let row = 0; row * w < data.length; row++)
        square.set(data.subarray(row * w, (row + 1) * w), row * CHUNK);
      this.chunks.set(key, square);
    }
    while (this.chunks.size > Math.max(this.limit, wanted.size)) {
      this.chunks.delete(this.chunks.keys().next().value as number);
    }
    this.lastKey = -1;
  }

  /** The class at a point, or 0 outside the map. Points must have been loaded. */
  at(lat: number, lng: number): number {
    const y = this.pixelY(lat);
    if (y < 0 || y >= this.height) return 0;
    const x = this.pixelX(lng);
    const key = this.key(x >> CHUNK_BITS, y >> CHUNK_BITS);
    if (key !== this.lastKey) {
      this.lastKey = key;
      this.last = this.chunks.get(key);
    }
    return this.last?.[(y & (CHUNK - 1)) * CHUNK + (x & (CHUNK - 1))] ?? 0;
  }

  describe() {
    const tiled = this.image.isTiled;
    return `${this.width} x ${this.height}, ${tiled ? 'tiled' : 'stripped'} ${this.image.getTileWidth()} x ${this.image.getTileHeight()}, from ${this.west}E ${this.north}N, ${(1 / this.perDegreeX).toFixed(6)} degrees per pixel`;
  }
}
