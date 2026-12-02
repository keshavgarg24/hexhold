import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Challenges } from '../../server/src/accounts/challenge';
import { solve } from '../src/lib/proof';

// Checked against the server's own verifier, so the two can never drift apart.
test('the answer the app finds is accepted by the server', async () => {
  const challenges = new Challenges('a-secret-for-tests-0123456789abcdef', 12);
  const { challenge, bits } = challenges.issue();
  const solution = await solve(challenge, bits);
  assert.doesNotThrow(() => challenges.verify({ challenge, solution }));
  assert.throws(() => challenges.verify({ challenge, solution }), 'each answer works once');
  const other = new Challenges('a-different-secret-0123456789abcdef', 12);
  assert.throws(() => other.verify({ challenge, solution }), 'a challenge from another server');
});

test('no work is done when the server asks for none', async () => {
  assert.equal(await solve('anything', 0), 0);
});
