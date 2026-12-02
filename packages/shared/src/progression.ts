export const XP = {
  found: 20,
  claim: 2,
  voyage: 8,
  capture: 6,
  fortify: 1,
  depot: 5,
  wonder: 60,
  discovery: 120,
  seasonPlace: [600, 400, 250],
} as const;

export const TITLES: readonly [level: number, title: string][] = [
  [1, 'Drifter'],
  [3, 'Scout'],
  [6, 'Pathfinder'],
  [10, 'Surveyor'],
  [15, 'Warden'],
  [22, 'Margrave'],
  [30, 'Cartographer'],
  [40, 'Worldholder'],
];

const XP_CURVE = 40;

export const levelFor = (xp: number) => Math.floor(Math.sqrt(Math.max(0, xp) / XP_CURVE)) + 1;
export const xpForLevel = (level: number) => (level - 1) ** 2 * XP_CURVE;

export function titleFor(level: number): string {
  let title = TITLES[0]?.[1] ?? '';
  for (const [from, name] of TITLES) if (level >= from) title = name;
  return title;
}
