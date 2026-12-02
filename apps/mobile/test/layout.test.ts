import assert from 'node:assert/strict';
import { test } from 'node:test';
import { sizeClassOf } from '../src/lib/size';

test('widths map to phone, large phone or foldable, and tablet classes', () => {
  assert.equal(sizeClassOf(360), 'compact');
  assert.equal(sizeClassOf(599), 'compact');
  assert.equal(sizeClassOf(600), 'medium');
  assert.equal(sizeClassOf(899), 'medium');
  assert.equal(sizeClassOf(900), 'expanded');
});
