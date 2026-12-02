import assert from 'node:assert/strict';
import { test } from 'node:test';
import { gzipSync } from 'node:zlib';
import { unpack } from '../src/map';
import {
  type SearchRow,
  editsWithin,
  parseCoordinates,
  placeImportance,
  prepareRows,
  rankPlaces,
} from '../src/search';

const KIND = { capital: 0, city: 1, town: 2, village: 3, peak: 4, monument: 21 };

const rows = prepareRows([
  ['Mumbai', KIND.city, 19.07, 72.88, 12_691_836, 86, 'IN'],
  ['Mumbai', KIND.city, 19.07, 72.88, 12_691_836, 86, 'IN', 'Bombay'],
  ['Bengaluru', KIND.city, 12.97, 77.59, 8_495_492, 65, 'IN', 'Bangalore'],
  ['Mount Everest', KIND.peak, -34.1, 150.2, 0, 1, 'AU'],
  ['Mount Everest', KIND.peak, 27.99, 86.93, 0, 186, 'NP'],
  ['Tour Eiffel', KIND.monument, 48.86, 2.29, 0, 61, 'FR', 'Eiffel Tower'],
  ['London', KIND.capital, 51.5, -0.12, 8_961_989, 200, 'GB'],
  ['London', KIND.city, 42.98, -81.23, 383_822, 60, 'CA'],
  ['Lond', KIND.village, 10, 10, 20, 0, 'IN'],
  ['New Delhi', KIND.capital, 28.6, 77.2, 317_797, 70, 'IN'],
] satisfies SearchRow[]);

const first = (query: string) => rankPlaces(query, rows, 5)[0];

test('a file already unpacked by the web server is not unpacked twice', async () => {
  const text = new TextEncoder().encode('[["Mumbai"]]');
  for (const input of [new Uint8Array(gzipSync(text)), text]) {
    const out = await unpack(input.slice().buffer);
    assert.equal(new TextDecoder().decode(out), '[["Mumbai"]]');
  }
});

test('an old name finds the place under its present name', () => {
  assert.equal(first('bombay')?.name, 'Mumbai');
  assert.equal(first('Eiffel Tower')?.name, 'Tour Eiffel');
});

test('the famous place comes before its small namesake', () => {
  assert.equal(first('mount everest')?.lat, 27.99);
  assert.equal(first('lond')?.name, 'London');
});

test('naming a country picks the place in that country', () => {
  assert.equal(first('london')?.country, 'GB');
  assert.equal(rankPlaces('london', rows, 5, { country: 'CA' })[0]?.country, 'CA');
});

test('a word inside a name is found', () => {
  assert.equal(first('everest')?.lat, 27.99);
  assert.equal(first('delhi')?.name, 'New Delhi');
});

test('a misspelling is offered as a similar name', () => {
  const found = first('Banglore');
  assert.equal(found?.name, 'Bengaluru');
  assert.equal(found?.similar, true);
  assert.equal(first('mumbia')?.name, 'Mumbai');
});

test('a place is listed once even when several of its names match', () => {
  assert.equal(rankPlaces('mum', rows, 5).filter((p) => p.name === 'Mumbai').length, 1);
});

test('short or unrelated words do not produce guesses', () => {
  assert.equal(rankPlaces('qzxv', rows, 5).length, 0);
});

test('typo distance counts a swapped pair as one edit and stops at the limit', () => {
  assert.equal(editsWithin('mumbia', 'mumbai', 1), true);
  assert.equal(editsWithin('abc', 'xyz', 1), false);
});

test('typed coordinates are understood, and out-of-range ones are not', () => {
  assert.deepEqual(parseCoordinates('30.9, 75.85'), { lat: 30.9, lng: 75.85 });
  assert.deepEqual(parseCoordinates('-33.86 151.2'), { lat: -33.86, lng: 151.2 });
  assert.equal(parseCoordinates('95, 20'), null);
  assert.equal(parseCoordinates('route 66'), null);
});

test('fame outweighs an unknown namesake of the same kind', () => {
  assert.ok(placeImportance(KIND.peak, 0, 186) > placeImportance(KIND.peak, 0, 1));
});

// Each of these ranked wrongly against the real index.
const awkward = prepareRows([
  ['Guatemala', 29, 15.5, -90.2, 17_247_807, 200, 'GT', 'Goa-te-ma-la'],
  ['Genoa', KIND.city, 44.4, 8.9, 580_000, 120, 'IT', 'GOA'],
  ['State of Goa', 30, 15.3, 74.0, 1_457_723, 60, 'IN'],
  ['State of Goa', 30, 15.3, 74.0, 1_457_723, 60, 'IN', 'Goa'],
  ['Paris', KIND.capital, 48.85, 2.35, 2_138_551, 200, 'FR'],
  ['Parintins', KIND.town, -2.6, -56.7, 100_000, 20, 'BR'],
  ['Warsaw', KIND.capital, 52.2, 21.0, 1_702_139, 200, 'PL', 'Paris of the North'],
  ['Jakarta', KIND.capital, -6.2, 106.8, 8_540_121, 200, 'ID', 'New York van Java'],
  ['New York City', KIND.city, 40.7, -74.0, 8_804_190, 150, 'US'],
] satisfies SearchRow[]);
const best = (query: string) => rankPlaces(query, awkward, 3).map((p) => p.name);

test('a state is found by its everyday name inside its official one', () => {
  assert.equal(best('goa')[0], 'State of Goa');
});

test('an airport code does not stand for its city', () => {
  assert.ok(!best('goa').includes('Genoa'));
});

test('a nickname does not outrank places really called that', () => {
  assert.deepEqual(best('paris').slice(0, 2), ['Paris', 'Warsaw']);
});

test('a typo is matched to whole names before the start of a nickname', () => {
  assert.equal(best('new yrok city')[0], 'New York City');
  assert.equal(best('new yrok')[0], 'New York City');
});
