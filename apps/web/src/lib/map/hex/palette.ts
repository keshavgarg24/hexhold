// How a hexagon is coloured. Every cell gets its own shade so no two fields look alike.
const smooth = (t: number) => t * t * (3 - 2 * t);

const speck = (x: number, y: number) => {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1103515245);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};

/** Smooth noise over the globe, so neighbouring cells drift in colour together like fields and woods. */
export function patch(lat: number, lng: number, perDegree: number): number {
  const x = lng * perDegree;
  const y = lat * perDegree;
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const tx = smooth(x - x0);
  const ty = smooth(y - y0);
  const top = speck(x0, y0) + (speck(x0 + 1, y0) - speck(x0, y0)) * tx;
  const bottom = speck(x0, y0 + 1) + (speck(x0 + 1, y0 + 1) - speck(x0, y0 + 1)) * tx;
  return top + (bottom - top) * ty - 0.5;
}

// Neighbouring IDs share their last digits, so the high bits of the product are the ones that vary.
export const seedOf = (cell: string) =>
  Math.imul(Number.parseInt(cell.slice(3, 11), 16) | 0, 2654435761) >>> 12;

export function tone(hex: string, amount: number, warmth = 0): string {
  const value = Number.parseInt(hex.slice(1), 16);
  const channel = (v: number) => Math.max(0, Math.min(255, Math.round(v + amount)));
  const r = channel(((value >> 16) & 255) + warmth);
  const g = channel(((value >> 8) & 255) + warmth * 0.15);
  const b = channel((value & 255) - warmth * 0.75);
  return `rgb(${r},${g},${b})`;
}

const HEIGHT_STOPS: readonly (readonly [number, string])[] = [
  [0, '#2f7d5b'],
  [200, '#6fa653'],
  [500, '#c3c261'],
  [1000, '#e0a74a'],
  [2000, '#c8693a'],
  [3000, '#9a4a3c'],
  [4500, '#8d6f78'],
  [5500, '#d9cfd8'],
  [7000, '#ffffff'],
];

export function heightColor(metres: number): string {
  let color = '#2f7d5b';
  for (const [at, next] of HEIGHT_STOPS) if (metres >= at) color = next;
  return color;
}
