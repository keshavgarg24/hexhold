import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Assistant, GUIDE_DOCS } from '../src/guide/assistant';
import { readServiceAccount } from '../src/push/fcm';
import { chooseNudge } from '../src/push/nudges';
import { Push } from '../src/push/push';

const habits = { idleDays: 1, streak: 4, usualHour: 19, cutOff: 0, accountAgeDays: 30 };

test('a streak reminder waits for the usual hour and never comes at night', () => {
  assert.equal(chooseNudge(habits, 14, 0), null);
  assert.equal(chooseNudge(habits, 10, 0)?.kind, 'plan');
  assert.equal(chooseNudge(habits, 21, 0, ['streak'])?.kind, 'lastcall');
  assert.equal(chooseNudge(habits, 19, 0)?.kind, 'streak');
  assert.equal(chooseNudge(habits, 23, 0), null);
  assert.equal(chooseNudge({ ...habits, idleDays: 0 }, 19, 0), null);
  assert.equal(chooseNudge({ ...habits, idleDays: 5, streak: 0 }, 19, 0), null);
});

test('the guide answers from its own chapters without any key', async () => {
  assert.ok(GUIDE_DOCS.length > 20);
  const answer = await new Assistant('', 'none').ask('how do I create a room?');
  assert.equal(answer.by, 'guide');
  assert.ok(answer.sources.length > 0);
  assert.ok(!answer.answer.includes('<'));
});

test('Hinglish questions find the right chapter', async () => {
  const guide = new Assistant('', 'none');
  const music = await guide.ask('bhai gaane kaise chalau room me');
  assert.ok(
    music.sources.some((s) => s.title === 'Music in rooms'),
    JSON.stringify(music.sources),
  );
});

test('a model failure falls back to the guide', async () => {
  const failing = async () => new Response('no', { status: 500 });
  const answer = await new Assistant('key', 'm', failing as typeof fetch).ask('how do walls work?');
  assert.equal(answer.by, 'guide');
});

test('both kinds of phone token are accepted and a bad service account is refused', () => {
  assert.ok(Push.valid(`ExponentPushToken[${'a'.repeat(22)}]`));
  assert.ok(Push.valid(`${'a'.repeat(22)}:${'b'.repeat(140)}`));
  assert.ok(!Push.valid('hello'));
  assert.equal(readServiceAccount(''), null);
  assert.throws(() => readServiceAccount('not-a-key'), /service account/);
});
