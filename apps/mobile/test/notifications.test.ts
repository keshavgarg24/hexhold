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

test('room notices open that room, and an odd room id never builds a path', () => {
  assert.equal(routeFor({ kind: 'sprint', room: 'r_abc' }), '/rooms/r_abc');
  assert.equal(routeFor({ kind: 'approved', room: '../settings' }), '/(tabs)/rooms');
  assert.equal(routeFor({ kind: 'streak' }), '/(tabs)/focus');
});
