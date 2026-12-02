import { ROOM_PRESETS, type RoomRules, STANDARD_ROOM_RULES } from './rooms';

export const PURPOSE_IDS = [
  'study',
  'coding',
  'team',
  'classroom',
  'writing',
  'hackathon',
  'friends',
] as const;
export type PurposeId = (typeof PURPOSE_IDS)[number];

export interface Purpose {
  name: string;
  tagline: string;
  /** What a shared timed block is called here. */
  block: string;
  /** Lengths offered when starting one, the first being the default. */
  lengths: readonly number[];
  /** What each person is asked when joining. */
  goalPrompt: string;
  rules: RoomRules;
}

const preset = (id: string) => ROOM_PRESETS.find((p) => p.id === id)?.rules ?? STANDARD_ROOM_RULES;

export const PURPOSES: Record<PurposeId, Purpose> = {
  study: {
    name: 'Study hall',
    tagline: 'Revise together in timed blocks. Only finished focus moves you forward.',
    block: 'Study block',
    lengths: [25, 50, 90],
    goalPrompt: 'What will you finish this block?',
    rules: preset('study'),
  },
  coding: {
    name: 'Coding sprint',
    tagline: 'One timer for the team, a goal each, and a report you can paste into stand-up.',
    block: 'Sprint',
    lengths: [50, 25, 90, 120],
    goalPrompt: 'What are you shipping this sprint?',
    rules: { ...preset('study'), durationHours: 24 * 14, maxPlayers: 30 },
  },
  team: {
    name: 'Team workspace',
    tagline: 'Quiet deep-work blocks for colleagues, with a light game between them.',
    block: 'Focus block',
    lengths: [50, 25, 90],
    goalPrompt: 'What is your one outcome for this block?',
    rules: { ...preset('campaign'), maxPlayers: 60 },
  },
  classroom: {
    name: 'Classroom',
    tagline: 'The teacher starts the lesson timer; students set goals and check in.',
    block: 'Lesson block',
    lengths: [25, 15, 40],
    goalPrompt: 'What will you learn or complete?',
    rules: { ...preset('study'), durationHours: 24 * 30, maxPlayers: 60, maxWall: 2 },
  },
  writing: {
    name: 'Writing circle',
    tagline: 'Sit down together, write, and say how it went.',
    block: 'Writing sprint',
    lengths: [25, 15, 45],
    goalPrompt: 'What are you writing?',
    rules: preset('study'),
  },
  hackathon: {
    name: 'Hackathon',
    tagline: 'Long build blocks over a weekend, with a busy map to unwind on.',
    block: 'Build block',
    lengths: [90, 50, 120, 180],
    goalPrompt: 'What are you building next?',
    rules: {
      ...preset('sprint'),
      durationHours: 48,
      suppliesPerFocusMinute: 30,
      maxPlayers: 200,
      witherMinutes: 360,
    },
  },
  friends: {
    name: 'Friends match',
    tagline: 'Mainly the game: set the pace and the map, and play.',
    block: 'Focus round',
    lengths: [25, 50],
    goalPrompt: 'Anything to get done first?',
    rules: preset('sprint'),
  },
};
