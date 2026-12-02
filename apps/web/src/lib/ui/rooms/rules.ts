import type { RoomRules } from '@hexhold/shared';

/** Every rule an owner can set: its name, and the range the server accepts. */
export const RULE_FIELDS: [key: keyof RoomRules, label: string, min: number, max: number, step: number][] = [
  ['durationHours', 'Season length (hours)', 0.25, 2160, 0.25],
  ['maxPlayers', 'Most players', 2, 500, 1],
  ['energyMax', 'Energy limit', 10, 3000, 1],
  ['refillSeconds', 'Seconds per energy (0: focus only)', 0, 3600, 1],
  ['suppliesPerFocusMinute', 'Supplies per focused minute', 0, 150, 1],
  ['supplyRange', 'Supply reach', 40, 1200, 1],
  ['voyageRange', 'Sailing reach (hexagons)', 0, 240, 1],
  ['capitalSpacing', 'Space between capitals (hexagons)', 4, 120, 1],
  ['shieldMinutes', 'Newcomer shield (minutes)', 0, 1440, 1],
  ['witherMinutes', 'Cut-off land lasts (minutes)', 1, 10080, 1],
  ['maxWall', 'Highest wall', 0, 5, 1],
];
