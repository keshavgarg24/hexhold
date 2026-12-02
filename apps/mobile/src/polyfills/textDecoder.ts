/*
 * The hexagon library builds a UTF-16 text decoder when it loads, and the phone's JavaScript engine
 * (Hermes) either has no TextDecoder or refuses that label, which stops the whole app at launch
 * (https://github.com/uber/h3-js/issues/203). This is a small, complete stand-in for the two encodings
 * anything here needs.
 */
const LABELS: Record<string, 'utf-8' | 'utf-16le'> = {
  'utf-8': 'utf-8',
  utf8: 'utf-8',
  'unicode-1-1-utf-8': 'utf-8',
  'utf-16le': 'utf-16le',
  'utf-16': 'utf-16le',
  'ucs-2': 'utf-16le',
  unicode: 'utf-16le',
};
const REPLACEMENT = 0xfffd;

const toBytes = (input?: ArrayBuffer | ArrayBufferView): Uint8Array => {
  if (!input) return new Uint8Array(0);
  return ArrayBuffer.isView(input)
    ? new Uint8Array(input.buffer, input.byteOffset, input.byteLength)
    : new Uint8Array(input);
};

const fromCodePoints = (points: number[]) => {
  let text = '';
  // In slices, because spreading a huge array into one call overflows the stack.
  for (let i = 0; i < points.length; i += 4096) text += String.fromCodePoint(...points.slice(i, i + 4096));
  return text;
};

function decodeUtf8(bytes: Uint8Array): string {
  const points: number[] = [];
  for (let i = 0; i < bytes.length; ) {
    const first = bytes[i] as number;
    let needed = 0;
    let point = 0;
    let lower = 0x80;
    let upper = 0xbf;
    if (first <= 0x7f) {
      points.push(first);
      i++;
      continue;
    }
    if (first >= 0xc2 && first <= 0xdf) [needed, point] = [1, first & 0x1f];
    else if (first >= 0xe0 && first <= 0xef) {
      [needed, point] = [2, first & 0xf];
      if (first === 0xe0) lower = 0xa0;
      if (first === 0xed) upper = 0x9f;
    } else if (first >= 0xf0 && first <= 0xf4) {
      [needed, point] = [3, first & 0x7];
      if (first === 0xf0) lower = 0x90;
      if (first === 0xf4) upper = 0x8f;
    } else {
      points.push(REPLACEMENT);
      i++;
      continue;
    }
    i++;
    let bad = false;
    for (let k = 0; k < needed; k++) {
      const next = bytes[i];
      if (next === undefined || next < lower || next > upper) {
        bad = true;
        break;
      }
      lower = 0x80;
      upper = 0xbf;
      point = (point << 6) | (next & 0x3f);
      i++;
    }
    points.push(bad ? REPLACEMENT : point);
  }
  return fromCodePoints(points);
}

function decodeUtf16le(bytes: Uint8Array): string {
  const units: number[] = [];
  for (let i = 0; i + 1 < bytes.length; i += 2)
    units.push((bytes[i] as number) | ((bytes[i + 1] as number) << 8));
  let text = '';
  for (let i = 0; i < units.length; i += 4096) text += String.fromCharCode(...units.slice(i, i + 4096));
  // A lone surrogate becomes the replacement character, as a real decoder does.
  return text.toWellFormed();
}

export class SafeTextDecoder {
  readonly encoding: string;
  readonly fatal = false;
  readonly ignoreBOM = false;
  private readonly kind: 'utf-8' | 'utf-16le';

  constructor(label = 'utf-8') {
    const kind = LABELS[String(label).trim().toLowerCase()];
    if (!kind) throw new RangeError(`The encoding label provided ('${label}') is invalid.`);
    this.kind = kind;
    this.encoding = kind;
  }

  decode(input?: ArrayBuffer | ArrayBufferView): string {
    const bytes = toBytes(input);
    const text = this.kind === 'utf-8' ? decodeUtf8(bytes) : decodeUtf16le(bytes);
    return text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
  }
}

/** Replaces the global decoder unless it already handles both encodings. */
export function installTextDecoder(scope: { TextDecoder?: unknown } = globalThis): void {
  try {
    const Native = scope.TextDecoder as (new (label: string) => unknown) | undefined;
    if (Native) {
      new Native('utf-8');
      new Native('utf-16le');
      return;
    }
  } catch {
    // Missing, or refuses a label: replaced below.
  }
  scope.TextDecoder = SafeTextDecoder;
}
