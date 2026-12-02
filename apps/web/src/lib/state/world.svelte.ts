import {
  EarthAtlas,
  type FoundPlace,
  type PlaceRow,
  type PreparedRow,
  type SearchRow,
  blockOf,
  cellAt,
  placeImportance,
  prepareRows,
  rankPlaces,
  searchKey,
  searchShard,
  tileOf,
  unpack,
} from '@hexhold/shared';
import { PackReader, TerrainLoader, getJson, worldFile } from '../map/loader';
import { countryCode } from './countries';

/** Fine terrain blocks the page keeps; each covers about 1,700 square kilometres. */
const BLOCKS_KEPT = 400;
const PLACE_BLOCKS_KEPT = 200;
const SEARCH_FILES_KEPT = 40;

export interface City {
  name: string;
  cell: string;
  lat: number;
  lng: number;
  population: number;
}

export interface Place {
  name: string;
  kind: number;
  lat: number;
  lng: number;
  population: number;
  cell: string;
}

const placeOf = ([name, kind, lat, lng, population]: PlaceRow): Place => ({
  name,
  kind,
  lat,
  lng,
  population,
  cell: cellAt(lat, lng),
});

class WorldData {
  /** Filled block by block as the map moves. */
  readonly earth = new EarthAtlas(BLOCKS_KEPT);
  private readonly terrain = new TerrainLoader(this.earth);
  private readonly placePacks = new PackReader('places', 'hxp');
  private readonly placeBlocks = new Map<string, Place[]>();
  private readonly placePending = new Map<string, Promise<Place[]>>();
  private readonly searchFiles = new Map<string, Promise<PreparedRow[]>>();
  ready = $state(false);
  failed = $state(false);
  /** Bumped when new terrain or places arrive, so anything that read them can look again. */
  revision = $state(0);
  /** The largest places, for labels when zoomed out. */
  cities = $state.raw<City[]>([]);
  private starting: Promise<void> | null = null;

  start(): Promise<void> {
    this.failed = false;
    this.starting ??= (async () => {
      await this.terrain.start();
      this.ready = true;
      void this.loadCities();
    })().catch((error: Error) => {
      this.starting = null;
      this.failed = true;
      throw error;
    });
    return this.starting;
  }

  private async loadCities() {
    try {
      const rows = await getJson<PlaceRow[]>('cities.json');
      this.cities = rows.map(([name, , lat, lng, population]) => ({
        name,
        cell: cellAt(lat, lng),
        lat,
        lng,
        population,
      }));
    } catch (error) {
      console.warn('City names are unavailable', error);
    }
  }

  /** Fetches what these cells need: coarse cells from the overview, game cells from detail blocks. */
  async need(coarse: Iterable<string>, fine: Iterable<string> = []): Promise<boolean> {
    await this.start();
    const arrived = await this.terrain.need(coarse, fine);
    if (arrived) this.revision++;
    return arrived;
  }

  /** The named places inside one block, most notable first. */
  async placesIn(block: string): Promise<Place[]> {
    const held = this.placeBlocks.get(block);
    if (held) return held;
    let wait = this.placePending.get(block);
    if (!wait) {
      wait = this.placePacks
        .read(tileOf(block), block)
        .then((bytes) => {
          const rows: PlaceRow[] = bytes ? JSON.parse(new TextDecoder().decode(bytes)) : [];
          const places = rows.map(placeOf);
          this.placeBlocks.set(block, places);
          if (this.placeBlocks.size > PLACE_BLOCKS_KEPT) {
            this.placeBlocks.delete(this.placeBlocks.keys().next().value as string);
          }
          this.revision++;
          return places;
        })
        // A tile with no named places at all has no pack.
        .catch(() => {
          this.placeBlocks.set(block, []);
          return [];
        })
        .finally(() => this.placePending.delete(block));
      this.placePending.set(block, wait);
    }
    return wait;
  }

  /** What is already held for a block, without fetching. */
  knownPlaces(block: string): Place[] {
    return this.placeBlocks.get(block) ?? [];
  }

  /** The most notable named place on a cell, if its block has arrived; otherwise it is fetched. */
  placeAt(cell: string): Place | undefined {
    const block = blockOf(cell);
    if (!this.placeBlocks.has(block)) void this.placesIn(block);
    return this.placeBlocks.get(block)?.find((p) => p.cell === cell);
  }

  private split: Promise<Set<string>> | null = null;
  private top: Promise<PreparedRow[]> | null = null;

  /** The prefixes that are divided into files with one more letter. */
  private splitPrefixes(): Promise<Set<string>> {
    if (!this.split) {
      this.split = fetch(worldFile('search/split.json')).then(async (response) => {
        if (!response.ok) throw new Error(`Search failed with ${response.status}`);
        return new Set((await response.json()) as string[]);
      });
      this.split.catch(() => (this.split = null));
    }
    return this.split;
  }

  private async searchRows(file: string): Promise<PreparedRow[]> {
    const response = await fetch(worldFile(`search/${file}.json.gz`));
    // No file means no names start that way.
    if (response.status === 404 || response.status === 403) return [];
    if (!response.ok) throw new Error(`Search failed with ${response.status}`);
    const text = new TextDecoder().decode(await unpack(await response.arrayBuffer()));
    return prepareRows(JSON.parse(text) as SearchRow[]);
  }

  /** The world's best-known places, fetched once. It is what forgives a typo. */
  private topPlaces(): Promise<PreparedRow[]> {
    if (!this.top) {
      this.top = this.searchRows('top');
      this.top.catch(() => (this.top = null));
    }
    return this.top;
  }

  /** Called when the search box is first used, so the first results are not kept waiting. */
  warmSearch() {
    void this.topPlaces().catch(() => {});
    void this.splitPrefixes().catch(() => {});
  }

  /** The one file that holds every name starting the way this one does. */
  private async prefixRows(query: string): Promise<PreparedRow[]> {
    let shard = searchShard(query);
    if (!shard) return [];
    const split = await this.splitPrefixes();
    for (let letters = 3; split.has(shard); letters++) {
      const finer: string | null = searchShard(query, letters);
      if (!finer) break;
      shard = finer;
    }
    let file = this.searchFiles.get(shard);
    if (!file) {
      file = this.searchRows(shard);
      this.searchFiles.set(shard, file);
      file.catch(() => this.searchFiles.delete(shard));
      if (this.searchFiles.size > SEARCH_FILES_KEPT) {
        this.searchFiles.delete(this.searchFiles.keys().next().value as string);
      }
    }
    return file;
  }

  /**
   * Searches the place names. At most two small files are downloaded: the well-known places, once,
   * and the one for the first letters typed. A part after a comma, such as a country or a nearby
   * city, picks between places with the same name.
   */
  async search(query: string, limit = 8): Promise<FoundPlace[]> {
    const [head = '', ...rest] = query.split(',');
    const tail = rest.join(' ').trim();
    if (searchKey(head).length < 2) return [];
    const [top, prefixed] = await Promise.all([this.topPlaces(), this.prefixRows(head)]);
    const items = [...prefixed, ...top];
    if (!tail) return rankPlaces(head, items, limit);
    const country = countryCode(tail);
    const near = country ? undefined : rankPlaces(tail, top, 1)[0];
    return rankPlaces(head, items, limit, { country, near });
  }

  /** Other places worth a look around one that was just found, nearest kind first. */
  async nearby(of: { name: string; kind: number; lat: number; lng: number }, limit = 5): Promise<Place[]> {
    const places = await this.placesIn(blockOf(cellAt(of.lat, of.lng)));
    const worth = (p: Place) => (p.kind === of.kind ? 60 : 0) + placeImportance(p.kind, p.population);
    return places
      .filter((p) => p.name !== of.name)
      .sort((a, b) => worth(b) - worth(a))
      .slice(0, limit);
  }
}

export const worldData = new WorldData();
