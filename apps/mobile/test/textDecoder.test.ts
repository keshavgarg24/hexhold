import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SafeTextDecoder, installTextDecoder } from '../src/polyfills/textDecoder';

const samples = ['', 'hello', 'Zürich', 'Tāj Mahal', '東京', '🗺️ hexagons 🦉', 'a'.repeat(20_000)];

test('it decodes UTF-8 exactly as the platform does', () => {
  for (const text of samples) {
    const bytes = new TextEncoder().encode(text);
    assert.equal(new SafeTextDecoder('utf-8').decode(bytes), new TextDecoder('utf-8').decode(bytes));
  }
});

test('it decodes UTF-16 little-endian, which the hexagon library asks for', () => {
  for (const text of samples) {
    const bytes = Buffer.from(text, 'utf16le');
    assert.equal(new SafeTextDecoder('utf-16le').decode(bytes), text);
  }
});

test('broken UTF-8 becomes replacement characters, never an error', () => {
  const broken = Uint8Array.from([0x61, 0xff, 0xc3, 0x28, 0xe2, 0x82, 0x62, 0xf0, 0x9f]);
  assert.equal(new SafeTextDecoder().decode(broken), new TextDecoder().decode(broken));
});

test('a byte-order mark is dropped and a view into a bigger buffer is respected', () => {
  const bom = Uint8Array.from([0xef, 0xbb, 0xbf, 0x68, 0x69]);
  assert.equal(new SafeTextDecoder().decode(bom), 'hi');
  const big = new Uint8Array(10).fill(0x7a);
  big.set([0x6f, 0x6b], 4);
  assert.equal(new SafeTextDecoder().decode(big.subarray(4, 6)), 'ok');
});

test('an unknown label is refused like the real thing', () => {
  assert.throws(() => new SafeTextDecoder('klingon'), RangeError);
});

test('it is installed only where the engine cannot already do both encodings', () => {
  const lacking: { TextDecoder?: unknown } = {};
  installTextDecoder(lacking);
  assert.equal(lacking.TextDecoder, SafeTextDecoder);

  class OnlyUtf8 {
    constructor(label: string) {
      if (label !== 'utf-8') throw new Error('Unknown encoding: utf-16le');
    }
  }
  const hermes = { TextDecoder: OnlyUtf8 };
  installTextDecoder(hermes);
  assert.equal(hermes.TextDecoder, SafeTextDecoder);

  const capable = { TextDecoder };
  installTextDecoder(capable);
  assert.equal(capable.TextDecoder, TextDecoder);
});
