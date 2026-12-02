import assert from 'node:assert/strict';
import { test } from 'node:test';
import { gzipSync } from 'node:zlib';
import { unpackBytes } from '../src/lib/unpack';

test('a gzip file is unpacked, and plain data that the server already unpacked is left alone', () => {
  const text = new TextEncoder().encode('[["Mumbai",1,19.07,72.88,12691836]]');
  assert.deepEqual(unpackBytes(new Uint8Array(gzipSync(text))), text);
  assert.deepEqual(unpackBytes(text), text);
});
