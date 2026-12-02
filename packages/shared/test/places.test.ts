import assert from 'node:assert/strict';
import { test } from 'node:test';
import { searchKey, searchShard, searchText } from '../src';

test('place names are found whatever the accents or spacing', () => {
  assert.equal(searchText('Zürich-West'), 'zurich west');
  assert.equal(searchKey('Machu Picchu'), searchKey('Machupicchu'));
});

test('a name picks its search file by its first two or three letters', () => {
  assert.equal(searchShard('Machu Picchu'), 'ma');
  assert.equal(searchShard('Machu Picchu', 3), 'mac');
  assert.equal(searchShard('La Paz', 3), 'lap');
  assert.equal(searchShard('Q'), null);
  assert.equal(searchShard('Ma', 3), null);
});
