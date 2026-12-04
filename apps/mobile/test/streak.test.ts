import assert from 'node:assert/strict';
import { test } from 'node:test';
import { streakScene } from '../src/lib/streak';

test('the greeting follows the streak, the day and the hour', () => {
  const morning = new Date(2026, 0, 5, 8);
  const night = new Date(2026, 0, 5, 20);
  assert.match(streakScene(0, false, morning).line, /start a streak/);
  assert.match(streakScene(5, false, night).line, /5-day/);
  assert.equal(streakScene(5, true, night).mood, 'cheer');
  assert.notEqual(streakScene(1, false, morning).background, streakScene(40, false, morning).background);
});
