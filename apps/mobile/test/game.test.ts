import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CHUNK_RESOLUTION, type CellRecord, type PlayerView, chunkOf } from '@hexhold/shared';
import { getResolution, latLngToCell } from 'h3-js';
import { visibleChunks } from '../src/game/geo';
import { cells, notifier, players, useGame } from '../src/game/store';

const cell = latLngToCell(30.9, 75.85, 9);
const record = (owner: string): CellRecord => ({ cell, owner, wall: 0, depot: false, supply: 3 });
const player = (id: string, capital: string | null = null): PlayerView => ({
  id,
  gameId: `HX-${id}`,
  name: id,
  color: '#e5383b',
  bannerId: null,
  bannerName: null,
  capital,
  avatar: {
    figure: 0,
    coat: 0,
    eyes: 0,
    mouth: 0,
    hat: 0,
    outfit: 0,
    extra: 0,
    scene: 0,
    sky: 0,
    backdrop: 0,
  } as never,
  level: 1,
  shieldUntil: 0,
});

test('visible chunks cover the view, nearest the middle first, never more than the server allows', () => {
  const chunks = visibleChunks([75.8, 30.85, 75.9, 30.95], { lat: 30.9, lng: 75.85 });
  assert.ok(chunks.length > 0 && chunks.length <= 90);
  assert.equal(getResolution(chunks[0] as string), CHUNK_RESOLUTION);
  assert.ok(chunks.includes(chunkOf(cell)));
  assert.equal(new Set(chunks).size, chunks.length);
});

test('a chunk, a change and a removal keep the local copy of the world in step', () => {
  useGame.getState().reset();
  useGame
    .getState()
    .apply({ type: 'chunk', chunk: chunkOf(cell), cells: [record('a')], players: [player('a')] });
  assert.equal(cells.get(cell)?.owner, 'a');
  assert.equal(players.get('a')?.name, 'a');
  useGame
    .getState()
    .apply({ type: 'cells', changes: [record('b')], removed: [], players: [player('b')], action: null });
  assert.equal(cells.get(cell)?.owner, 'b');
  useGame.getState().apply({ type: 'cells', changes: [], removed: [cell], players: [], action: null });
  assert.equal(cells.has(cell), false);
});

test('leaving the area forgets its cells, and signing out forgets everything', () => {
  useGame.getState().reset();
  useGame
    .getState()
    .apply({ type: 'chunk', chunk: chunkOf(cell), cells: [record('a')], players: [player('a')] });
  useGame.getState().keepChunks(new Set(['somewhere-else']));
  assert.equal(cells.size, 0);
  useGame
    .getState()
    .apply({ type: 'chunk', chunk: chunkOf(cell), cells: [record('a')], players: [player('a')] });
  useGame.getState().reset();
  assert.equal(cells.size + players.size, 0);
});

test('notices and errors from the server reach the player as messages', () => {
  useGame.getState().reset();
  const seen: string[] = [];

  notifier.toast = (text: string) => seen.push(text);
  useGame.getState().apply({ type: 'notice', text: 'You took it', tone: 'good' });
  useGame.getState().apply({ type: 'error', code: 'no_energy', message: 'Not enough energy' });
  assert.deepEqual(seen, ['You took it', 'Not enough energy']);
});
