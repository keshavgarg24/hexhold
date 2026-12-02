import assert from 'node:assert/strict';
import { test } from 'node:test';
import { olderThan } from '../src/lib/version';

test('versions compare by number, not by text', () => {
  assert.equal(olderThan('1.0.0', '1.0.1'), true);
  assert.equal(olderThan('1.9.0', '1.10.0'), true);
  assert.equal(olderThan('2.0.0', '1.99.99'), false);
  assert.equal(olderThan('1.2.3', '1.2.3'), false);
});
