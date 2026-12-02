/*
 * Place search that runs entirely in the browser over small static files, so it costs the server
 * nothing. A query is matched against whole names, the start of names, single words inside names and,
 * failing those, names one or two typos away. Fame decides between places that match equally well.
 */
import { PLACE_KINDS, searchKey, searchText } from './places';

/**
 * One entry in the search files. `fame` is how many other names GeoNames records for the place, a good
 * sign of how well known it is. `alias` is the other name this entry is found by.
 */
export type SearchRow = [
  name: string,
  kind: number,
  lat: number,
  lng: number,
  population: number,
  fame?: number,
  /** Two-letter country code. */
  country?: string,
  alias?: string,
];

export interface PreparedRow {
  row: SearchRow;
  key: string;
  words: string[];
  importance: number;
  /**
   * True for a nickname or foreign name. An everyday name that is part of the official one, as "Goa"
   * is of "State of Goa", counts as the place's own.
   */
  other: boolean;
}

export interface FoundPlace {
  name: string;
  kind: number;
  lat: number;
  lng: number;
  population: number;
  country: string;
  /** The other name that matched, if it was not the usual one. */
  alias?: string;
  /** True when nothing matched exactly and this is only spelled like what was typed. */
  similar: boolean;
}

export const placeImportance = (kind: number, population: number, fame = 0) =>
  (PLACE_KINDS[kind]?.weight ?? 0) + Math.log10(population + 1) * 20 + Math.log2(fame + 1) * 18;

/** Short all-capital names are codes such as "GOA", which only mean something for an airport. */
const CODE = /^[A-Z]{2,4}$/;
const isCode = (row: SearchRow) =>
  row[7] !== undefined && CODE.test(row[7]) && PLACE_KINDS[row[1]]?.id !== 'airport';

export const prepareRows = (rows: SearchRow[]): PreparedRow[] =>
  rows
    .filter((row) => !isCode(row))
    .map((row) => {
      const name = row[7] ?? row[0];
      return {
        row,
        key: searchKey(name),
        words: searchText(name).split(' '),
        importance: placeImportance(row[1], row[4], row[5]),
        other: row[7] !== undefined && !` ${searchText(row[0])} `.endsWith(` ${searchText(row[7])} `),
      };
    });

/** Whether `a` becomes `b` in at most `limit` edits. Swapping two neighbouring letters is one edit. */
export function editsWithin(a: string, b: string, limit: number): boolean {
  if (Math.abs(a.length - b.length) > limit) return false;
  let before: number[] = [];
  let previous = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const current = [i];
    let best = i;
    for (let j = 1; j <= b.length; j++) {
      const same = a[i - 1] === b[j - 1] ? 0 : 1;
      let cost = Math.min(
        (previous[j] as number) + 1,
        (current[j - 1] as number) + 1,
        (previous[j - 1] as number) + same,
      );
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        cost = Math.min(cost, (before[j - 2] as number) + 1);
      }
      current[j] = cost;
      if (cost < best) best = cost;
    }
    if (best > limit) return false;
    before = previous;
    previous = current;
  }
  return (previous[b.length] as number) <= limit;
}

/** How much a way of matching is worth, added to the place's own importance. */
const SCORE = { exact: 120, start: 60, word: 20, similar: -80, similarStart: -200 } as const;
/** Taken off a match on a nickname or foreign name: a little when typed in full, more when not. */
const OTHER_NAME = { exact: 30, partial: 150 } as const;
/** Short words are too close to everything for guessing to help. */
const GUESS_FROM = 4;
const TWO_TYPOS_FROM = 8;

function matchScore(wanted: string, wantedWords: string, item: PreparedRow): number | null {
  if (item.key === wanted) return SCORE.exact;
  if (item.key.startsWith(wanted)) return SCORE.start;
  for (let i = 1; i < item.words.length; i++) {
    if (item.words.slice(i).join(' ').startsWith(wantedWords)) return SCORE.word;
  }
  return null;
}

/** What a misspelt match is worth, or null if the name is not close to what was typed. */
function similarScore(wanted: string, item: PreparedRow): number | null {
  if (wanted.length < GUESS_FROM) return null;
  const limit = wanted.length >= TWO_TYPOS_FROM ? 2 : 1;
  if (editsWithin(wanted, item.key, limit)) return SCORE.similar;
  // The start of a longer name, for one still being typed.
  return item.key.length > wanted.length && editsWithin(wanted, item.key.slice(0, wanted.length), 1)
    ? SCORE.similarStart
    : null;
}

const identity = (row: SearchRow) => `${row[0]}|${row[1]}|${row[2].toFixed(2)}|${row[3].toFixed(2)}`;

/**
 * The best places for a query. Guesses at a misspelling are made only when fewer than three places
 * match as typed, which also keeps ordinary typing fast.
 */
export function rankPlaces(
  query: string,
  items: Iterable<PreparedRow>,
  limit = 8,
  prefer: { country?: string; near?: { lat: number; lng: number } } = {},
): FoundPlace[] {
  const wanted = searchKey(query);
  if (wanted.length < 2) return [];
  const wantedWords = searchText(query);
  const found = new Map<string, { score: number; place: FoundPlace }>();
  const missed: PreparedRow[] = [];

  const keep = (item: PreparedRow, points: number, similar: boolean) => {
    const [name, kind, lat, lng, population, , country = '', alias] = item.row;
    let score = points + item.importance;
    if (item.other) score -= points === SCORE.exact ? OTHER_NAME.exact : OTHER_NAME.partial;
    // "London, Canada" prefers that country; "Springfield, Chicago" the one nearest the second part.
    if (prefer.country && country === prefer.country) score += 400;
    if (prefer.near) {
      score -= Math.min(150, Math.hypot(lat - prefer.near.lat, (lng - prefer.near.lng) * 0.7) * 6);
    }
    const id = identity(item.row);
    const held = found.get(id);
    if (held && held.score >= score) return;
    found.set(id, { score, place: { name, kind, lat, lng, population, country, alias, similar } });
  };

  for (const item of items) {
    const points = matchScore(wanted, wantedWords, item);
    if (points === null) missed.push(item);
    else keep(item, points, false);
  }
  if (found.size < 3) {
    for (const item of missed) {
      const points = similarScore(wanted, item);
      if (points !== null && !found.has(identity(item.row))) keep(item, points, true);
    }
  }
  return [...found.values()]
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((entry) => entry.place);
}

/** Reads "30.9, 75.85" or "-33.86 151.2". */
export function parseCoordinates(query: string): { lat: number; lng: number } | null {
  const parts = /^\s*(-?\d{1,2}(?:\.\d+)?)\s*[, ]\s*(-?\d{1,3}(?:\.\d+)?)\s*$/.exec(query);
  if (!parts) return null;
  const lat = Number(parts[1]);
  const lng = Number(parts[2]);
  return Math.abs(lat) <= 90 && Math.abs(lng) <= 180 ? { lat, lng } : null;
}
