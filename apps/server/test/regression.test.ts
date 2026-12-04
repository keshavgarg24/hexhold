// Faults found in review before the first deployment.
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { startApp } from '../src/app';
import { loadConfig } from '../src/config';
import { openEmbedded } from '../src/db/db';
import { Persister } from '../src/game/persister';
import type { ChangeBatch } from '../src/game/state';
import { atlas } from './helpers';

let app: Awaited<ReturnType<typeof startApp>>;

before(async () => {
  const config = loadConfig({ NODE_ENV: 'test', PORT: '0', NETWORK_WORKERS: '0' });
  app = await startApp(config, await openEmbedded(), { webRoot: null }, atlas);
});
after(() => app.stop());

test('spelling an API address differently does not avoid its rate limit', async () => {
  let refused = 0;
  for (let i = 0; i < 25; i++) {
    const response = await fetch(`http://127.0.0.1:${app.port}/%61pi/sessions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ gameId: 'HX-AAAA-BBBB', recoveryKey: 'x'.repeat(30) }),
    });
    if (response.status === 429) refused++;
  }
  assert.equal(refused, 5);
});

test('a save asked for during another save still writes the newest change', async () => {
  const saved: unknown[] = [];
  const pending = ['first'];
  const persister = new Persister(
    (batch) =>
      new Promise((resolve) =>
        setTimeout(() => {
          saved.push(batch);
          resolve();
        }, 20),
      ),
    () => (pending.shift() ?? null) as unknown as ChangeBatch | null,
  );
  void persister.flush();
  pending.push('second');
  await persister.flush();
  assert.deepEqual(saved, ['first', 'second']);
});
