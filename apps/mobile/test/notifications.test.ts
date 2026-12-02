import assert from 'node:assert/strict';
import { test } from 'node:test';
import { routeFor } from '../src/lib/notificationRoutes';

test('a presence check opens the timer and a message opens chat', () => {
  assert.equal(routeFor({ kind: 'checkin' }), '/focus/running');
  assert.equal(routeFor({ kind: 'message' }), '/(tabs)/chat');
});

test('anything unknown or malformed goes nowhere', () => {
  assert.equal(routeFor({ kind: 'other' }), null);
  assert.equal(routeFor(null), null);
  assert.equal(routeFor(undefined), null);
});
