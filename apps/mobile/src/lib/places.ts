import {
  type FoundPlace,
  type PreparedRow,
  type SearchRow,
  countryCode,
  prepareRows,
  rankPlaces,
  searchKey,
  searchShard,
} from '@hexhold/shared';
import { WORLD_URL } from '../config';
import { unpackBytes } from './unpack';

const decode = (bytes: Uint8Array) => new TextDecoder().decode(bytes);

async function rowsOf(file: string): Promise<PreparedRow[]> {
  const response = await fetch(`${WORLD_URL}/search/${file}.json.gz`);
  // No file means no names start that way.
  if (response.status === 404 || response.status === 403) return [];
  if (!response.ok) throw new Error(`Search failed with ${response.status}`);
  return prepareRows(
    JSON.parse(decode(unpackBytes(new Uint8Array(await response.arrayBuffer())))) as SearchRow[],
  );
}

const FILES_KEPT = 30;
const files = new Map<string, Promise<PreparedRow[]>>();
let top: Promise<PreparedRow[]> | null = null;
let split: Promise<Set<string>> | null = null;

const once = <T>(make: () => Promise<T>, reset: () => void) => {
  const promise = make();
  promise.catch(reset);
  return promise;
};

async function prefixRows(query: string): Promise<PreparedRow[]> {
  let shard = searchShard(query);
  if (!shard) return [];
  split ??= once(
    async () => {
      const response = await fetch(`${WORLD_URL}/search/split.json`);
      if (!response.ok) throw new Error(`Search failed with ${response.status}`);
      return new Set((await response.json()) as string[]);
    },
    () => (split = null),
  );
  const divided = await split;
  for (let letters = 3; divided.has(shard); letters++) {
    const finer: string | null = searchShard(query, letters);
    if (!finer) break;
    shard = finer;
  }
  const key = shard;
  let held = files.get(key);
  if (!held) {
    held = once(
      () => rowsOf(key),
      () => files.delete(key),
    );
    files.set(key, held);
    if (files.size > FILES_KEPT) files.delete(files.keys().next().value as string);
  }
  return held;
}

/** Warms the file of the best-known places, so the first search is not kept waiting. */
export function warmSearch() {
  top ??= once(
    () => rowsOf('top'),
    () => (top = null),
  );
  void top.catch(() => {});
}

/** The biggest places, offered before anything is typed. */
export async function suggestedPlaces(limit = 8): Promise<FoundPlace[]> {
  warmSearch();
  const rows = await (top as Promise<PreparedRow[]>);
  return rows
    .map((row) => rankPlaces(row.row[7] ?? row.row[0], [row], 1)[0])
    .filter((place): place is FoundPlace => !!place && place.population > 0)
    .sort((a, b) => b.population - a.population)
    .slice(0, limit);
}

/** Same matching as the website: typos, old names, one word of a name, and "London, Canada". */
export async function searchPlaces(query: string, limit = 12): Promise<FoundPlace[]> {
  const [head = '', ...rest] = query.split(',');
  if (searchKey(head).length < 2) return [];
  warmSearch();
  const [best, prefixed] = await Promise.all([top as Promise<PreparedRow[]>, prefixRows(head)]);
  const items = [...prefixed, ...best];
  const tail = rest.join(' ').trim();
  if (!tail) return rankPlaces(head, items, limit);
  const country = countryCode(tail);
  const near = country ? undefined : rankPlaces(tail, best, 1)[0];
  return rankPlaces(head, items, limit, { country, near });
}
