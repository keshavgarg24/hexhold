// Turns the GeoNames dump into label packs, a search index and the list of large cities.
import { spawn } from 'node:child_process';
import { appendFileSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { constants, brotliCompressSync, gzipSync } from 'node:zlib';
import { cellToParent, latLngToCell } from 'h3-js';
import {
  PLACE_KINDS,
  type PlaceKindId,
  type PlaceRow,
  searchKey,
  searchShard,
} from '../../../packages/shared/src/places';
import { type SearchRow, placeImportance } from '../../../packages/shared/src/search';
import { BLOCK_RESOLUTION, TILE_RESOLUTION } from '../../../packages/shared/src/terrain';
import { writePack } from './pack';
import { CACHE, OUT } from './sources';

const PER_BLOCK = 1500;
/** A file holding more than this is divided by one more letter. */
const PER_SEARCH_FILE = 6_000;
/** What the shorter file keeps once divided: enough to answer while the next letter is typed. */
const HEAD_OF_SPLIT = 1_500;
const DEEPEST_SPLIT = 6;
/** The one file fetched when search opens, used to forgive typos. */
const TOP_PLACES = 9_000;
const TOP_WITH_ALIASES = 2_500;
const TOP_ALIASES = 8;
/** Other names are indexed only for places well known enough for people to use them. */
const ALIAS_FAME = 15;
const ALIAS_POPULATION = 200_000;
const MAX_ALIASES = 40;
const LATIN_NAME = /^[\p{Script=Latin}\p{M}\d .'’-]{3,60}$/u;
const CITY_POPULATION = 100_000;
const TOWN_POPULATION = 5_000;
const MAP_CITY_POPULATION = 40_000;
const SEARCH_VILLAGE_POPULATION = 400;
const FLUSH_BYTES = 48_000_000;

const kind = (id: PlaceKindId) => PLACE_KINDS.findIndex((k) => k.id === id);

/** GeoNames feature codes and the kind of place each one is shown as. */
const CODES: Record<string, PlaceKindId> = {
  'T.MT': 'peak',
  'T.PK': 'peak',
  'T.PKS': 'peak',
  'T.MTS': 'peak',
  'T.VLC': 'volcano',
  'T.PASS': 'pass',
  'T.ISL': 'island',
  'T.ISLS': 'island',
  'T.CAPE': 'cape',
  'T.VAL': 'valley',
  'T.CNYN': 'valley',
  'T.GRGE': 'valley',
  'T.DSRT': 'desert',
  'H.LK': 'lake',
  'H.LKS': 'lake',
  'H.RSV': 'lake',
  'H.FLLS': 'waterfall',
  'H.SPNG': 'spring',
  'H.GLCR': 'glacier',
  'H.BAY': 'bay',
  'H.HBR': 'port',
  'L.PRK': 'park',
  'L.RESN': 'park',
  'L.RESF': 'park',
  'L.RESV': 'park',
  'L.RESW': 'park',
  'L.PRT': 'port',
  'S.AIRP': 'airport',
  'S.RSTN': 'station',
  'S.CSTL': 'castle',
  'S.FT': 'castle',
  'S.PAL': 'castle',
  'S.MNMT': 'monument',
  'S.RUIN': 'monument',
  'S.ANS': 'monument',
  'S.PYRS': 'monument',
  'S.HSTS': 'monument',
  'S.MUS': 'museum',
  'S.UNIV': 'university',
  'S.STDM': 'stadium',
  'S.LTHSE': 'lighthouse',
  'S.DAM': 'dam',
  'S.TMPL': 'shrine',
  'S.SHRN': 'shrine',
  'S.MSTY': 'shrine',
  'S.AMTH': 'monument',
  'S.ARCH': 'monument',
  'V.FRST': 'forest',
};
/**
 * Mostly ordinary buildings, so only the well-known ones are kept: this is where the Taj Mahal, the
 * Burj Khalifa and the great mosques and churches are filed.
 */
const FAMOUS_ONLY: Record<string, PlaceKindId> = {
  'S.BLDG': 'monument',
  'S.TOWR': 'monument',
  'S.TOMB': 'monument',
  'S.BDG': 'monument',
  'S.OPRA': 'monument',
  'S.THTR': 'monument',
  'S.SQR': 'monument',
  'S.MSQE': 'shrine',
  'S.CH': 'shrine',
  'S.GDN': 'park',
  'S.ZOO': 'park',
  'L.AMUS': 'park',
};
const FAMOUS_FROM = 12;
/** Less-searched kinds of place need at least this many other names, as the Golden Temple has. */
const KNOWN_FROM = 2;
/** Areas, found by search but not labelled on the map. */
const AREAS: Record<string, PlaceKindId> = {
  'A.PCLI': 'country',
  'A.PCLD': 'country',
  'A.PCLS': 'country',
  'A.PCLF': 'country',
  'A.ADM1': 'region',
};
/** Settlements that no longer exist, or are only a part of one already listed. */
const SKIPPED_SETTLEMENTS = new Set(['PPLH', 'PPLQ', 'PPLW', 'PPLX', 'PPLCH']);
const SEARCHED = new Set<number>(
  (
    [
      'capital',
      'city',
      'town',
      'peak',
      'volcano',
      'island',
      'lake',
      'waterfall',
      'glacier',
      'desert',
      'park',
      'airport',
      'castle',
      'monument',
      'university',
      'country',
      'region',
    ] as const
  ).map(kind),
);

/** Which names win room on the map: the kind of place, then its size and fame. */
const weight = (row: [...PlaceRow, fame: number]) =>
  (PLACE_KINDS[row[1]]?.weight ?? 0) * 1e8 + row[4] + row[5] * 1000;

const scratch = join(CACHE, 'places-tmp');
rmSync(scratch, { recursive: true, force: true });
mkdirSync(join(scratch, 'tiles'), { recursive: true });
mkdirSync(join(scratch, 'search'), { recursive: true });

// Millions of rows are sorted into small files on disk, so memory stays flat.
const buffers = new Map<string, string[]>();
let buffered = 0;
function queue(path: string, line: string) {
  let list = buffers.get(path);
  if (!list) buffers.set(path, (list = []));
  list.push(line);
  buffered += line.length;
  if (buffered > FLUSH_BYTES) flush();
}
function flush() {
  for (const [path, lines] of buffers) appendFileSync(path, `${lines.join('\n')}\n`);
  buffers.clear();
  buffered = 0;
}

/** The everyday name of each country, which is shorter than its official one. */
const countryNames = new Map<string, string>(
  readFileSync(join(CACHE, 'geonames', 'countryInfo.txt'), 'utf8')
    .split('\n')
    .filter((line) => line && !line.startsWith('#'))
    .map((line) => line.split('\t'))
    .map((field) => [field[16] as string, field[4] as string]),
);

/** Other names written in Latin letters, each once. */
function aliasesOf(name: string, others: string[]): string[] {
  const seen = new Set([searchKey(name)]);
  const found: string[] = [];
  for (const other of others) {
    if (found.length >= MAX_ALIASES) break;
    if (!LATIN_NAME.test(other)) continue;
    const key = searchKey(other);
    if (key.length < 3 || seen.has(key)) continue;
    seen.add(key);
    found.push(other);
  }
  return found;
}

const top: { score: number; row: SearchRow; aliases: string[] }[] = [];
function offerToTop(row: SearchRow, aliases: string[]) {
  top.push({ score: placeImportance(row[1], row[4], row[5]), row, aliases });
  // Trimmed as it grows, so millions of rows never sit in memory.
  if (top.length >= TOP_PLACES * 4) {
    top.sort((a, b) => b.score - a.score);
    top.length = TOP_PLACES;
  }
}

console.log('Reading GeoNames…');
const unzip = spawn('unzip', ['-p', join(CACHE, 'geonames', 'allCountries.zip'), 'allCountries.txt']);
const failed = new Promise<never>((_, reject) => {
  unzip.on('error', reject);
  unzip.on('exit', (code) => code && reject(new Error(`unzip failed with ${code}`)));
});

const cities: PlaceRow[] = [];
let kept = 0;
let read = 0;
const tally = new Array<number>(PLACE_KINDS.length).fill(0);
const lines = createInterface({ input: unzip.stdout, crlfDelay: Number.POSITIVE_INFINITY });
await Promise.race([
  (async () => {
    for await (const line of lines) {
      if (++read % 2_000_000 === 0) console.log(`  ${read / 1e6} million rows, ${kept} kept`);
      const field = line.split('\t');
      const name = field[1] as string;
      const featureClass = field[6] as string;
      const code = field[7] as string;
      const population = Number(field[14]) || 0;
      const others = field[3] ? (field[3] as string).split(',') : [];
      const fame = others.length;
      const feature = `${featureClass}.${code}`;
      let type: PlaceKindId | undefined;
      if (featureClass === 'P') {
        if (SKIPPED_SETTLEMENTS.has(code)) continue;
        type =
          code === 'PPLC'
            ? 'capital'
            : population >= CITY_POPULATION
              ? 'city'
              : population >= TOWN_POPULATION
                ? 'town'
                : 'village';
      } else if (AREAS[feature]) type = AREAS[feature];
      else type = CODES[feature] ?? (fame >= FAMOUS_FROM ? FAMOUS_ONLY[feature] : undefined);
      const lat = Number(field[4]);
      const lng = Number(field[5]);
      if (!type || !name || name.length > 80 || !Number.isFinite(lat) || !Number.isFinite(lng)) continue;
      const area = featureClass === 'A';
      const shownName = (type === 'country' && countryNames.get(field[0] as string)) || name;
      const row: PlaceRow = [
        shownName,
        kind(type),
        Math.round(lat * 1e4) / 1e4,
        Math.round(lng * 1e4) / 1e4,
        population,
      ];
      kept++;
      tally[row[1]]!++;
      if (!area) {
        queue(
          join(scratch, 'tiles', latLngToCell(lat, lng, TILE_RESOLUTION)),
          JSON.stringify([...row, fame]),
        );
      }
      if (type === 'capital' || population >= MAP_CITY_POPULATION) {
        if (featureClass === 'P') cities.push(row);
      }
      if (type === 'village') {
        if (population < SEARCH_VILLAGE_POPULATION && fame < FAMOUS_FROM) continue;
      } else if (!SEARCHED.has(row[1]) && fame < KNOWN_FROM) continue;
      const entry: SearchRow = [...row, fame, field[8] ?? ''];
      const aliases =
        area || fame >= ALIAS_FAME || population >= ALIAS_POPULATION
          ? aliasesOf(shownName, shownName === name ? others : [name, ...others])
          : [];
      for (const alias of [undefined, ...aliases]) {
        const shard = searchShard(alias ?? shownName);
        if (shard) {
          queue(join(scratch, 'search', shard), JSON.stringify(alias ? [...entry, alias] : entry));
        }
      }
      offerToTop(entry, aliases);
    }
    flush();
  })(),
  failed,
]);

const readRows = <T>(path: string): T[] =>
  readFileSync(path, 'utf8')
    .split('\n')
    .filter(Boolean)
    .map((line) => JSON.parse(line) as T);

console.log('Writing label packs…');
rmSync(`${OUT}places`, { recursive: true, force: true });
mkdirSync(`${OUT}places`, { recursive: true });
let shown = 0;
for (const tile of readdirSync(join(scratch, 'tiles'))) {
  const blocks = new Map<string, [...PlaceRow, fame: number][]>();
  for (const row of readRows<[...PlaceRow, fame: number]>(join(scratch, 'tiles', tile))) {
    const cell = latLngToCell(row[2], row[3], BLOCK_RESOLUTION + 2);
    // Grouped by the block that contains it in the grid's own sense.
    const block = cellToParent(cell, BLOCK_RESOLUTION);
    let list = blocks.get(block) as [...PlaceRow, fame: number][] | undefined;
    if (!list) blocks.set(block, (list = []));
    list.push(row);
  }
  const packed = new Map<string, Uint8Array>();
  for (const [block, rows] of blocks) {
    if (cellToParent(block, TILE_RESOLUTION) !== tile) continue;
    rows.sort((a, b) => weight(b) - weight(a) || a[0].localeCompare(b[0]));
    // Fame only decides the order; the map files carry the five fields the labels need.
    const best = rows.slice(0, PER_BLOCK).map((row) => row.slice(0, 5) as PlaceRow);
    shown += best.length;
    packed.set(block, gzipSync(JSON.stringify(best), { level: 9 }));
  }
  if (packed.size) writePack(`${OUT}places/${tile}.hxp`, tile, packed);
}

console.log('Writing the search index…');
rmSync(`${OUT}search`, { recursive: true, force: true });
mkdirSync(`${OUT}search`, { recursive: true });
let searchable = 0;
const shards = readdirSync(join(scratch, 'search'));
const split: string[] = [];
let dropped = 0;
let files = 0;
const importance = (row: SearchRow) => placeImportance(row[1], row[4], row[5]);
const writeShard = (key: string, rows: SearchRow[]) => {
  files++;
  searchable += rows.reduce((count, row) => count + (row.length < 8 ? 1 : 0), 0);
  writeFileSync(`${OUT}search/${key}.json.gz`, gzipSync(JSON.stringify(rows), { level: 9 }));
};

/** Writes one prefix, dividing it by another letter while it is too big. */
function divide(key: string, rows: SearchRow[], letters: number) {
  if (rows.length <= PER_SEARCH_FILE) return writeShard(key, rows);
  if (letters >= DEEPEST_SPLIT) {
    dropped += rows.length - PER_SEARCH_FILE;
    return writeShard(key, rows.slice(0, PER_SEARCH_FILE));
  }
  split.push(key);
  const finer = new Map<string, SearchRow[]>();
  // Names with no further letter can only ever be found here.
  const ending: SearchRow[] = [];
  for (const row of rows) {
    const next = searchShard(row[7] ?? row[0], letters + 1);
    if (!next) {
      ending.push(row);
      continue;
    }
    let list = finer.get(next);
    if (!list) finer.set(next, (list = []));
    list.push(row);
  }
  const head = rows.slice(0, HEAD_OF_SPLIT);
  const inHead = new Set(head);
  // The head repeats names found in the finer files, so only the ones nowhere else are counted.
  const extra = ending.filter((row) => !inHead.has(row));
  files++;
  searchable += ending.reduce((count, row) => count + (row.length < 8 ? 1 : 0), 0);
  writeFileSync(`${OUT}search/${key}.json.gz`, gzipSync(JSON.stringify([...head, ...extra]), { level: 9 }));
  for (const [next, list] of finer) divide(next, list, letters + 1);
}

for (const shard of shards) {
  const rows = readRows<SearchRow>(join(scratch, 'search', shard)).sort(
    (a, b) => importance(b) - importance(a) || a[0].localeCompare(b[0]),
  );
  divide(shard, rows, 2);
}

top.sort((a, b) => b.score - a.score);
const topRows: SearchRow[] = top.slice(0, TOP_PLACES).flatMap(({ row, aliases }, rank) => [
  row,
  ...(rank < TOP_WITH_ALIASES
    ? aliases.slice(0, TOP_ALIASES).map((alias): SearchRow => {
        const [name, kindOf, lat, lng, population, fame, country] = row;
        return [name, kindOf, lat, lng, population, fame, country, alias];
      })
    : []),
]);
writeFileSync(`${OUT}search/top.json.gz`, gzipSync(JSON.stringify(topRows), { level: 9 }));
writeFileSync(`${OUT}search/split.json`, JSON.stringify(split.sort()));
console.log(
  `${split.length} prefixes divided; ${dropped} entries did not fit; ${topRows.length} in the top file`,
);

cities.sort((a, b) => b[4] - a[4]);
const body = Buffer.from(JSON.stringify(cities));
writeFileSync(`${OUT}cities.json`, body);
writeFileSync(
  `${OUT}cities.json.br`,
  brotliCompressSync(body, { params: { [constants.BROTLI_PARAM_QUALITY]: 11 } }),
);
writeFileSync(
  `${OUT}places-summary.json`,
  JSON.stringify({
    rows: read,
    places: shown,
    searchable,
    cities: cities.length,
    kinds: Object.fromEntries(PLACE_KINDS.map((k, i) => [k.id, tally[i]])),
  }),
);
rmSync(scratch, { recursive: true, force: true });
console.log(
  `Read ${read} rows. Places on the map: ${shown}. Searchable: ${searchable} in ${files} files. Large cities: ${cities.length}.`,
);
console.log(Object.fromEntries(PLACE_KINDS.map((k, i) => [k.id, tally[i]])));
