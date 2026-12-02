import { z } from 'zod';
import { line } from './profile';

export const FIGURES = [
  'explorer',
  'fox',
  'owl',
  'bear',
  'cat',
  'wolf',
  'penguin',
  'octopus',
  'robot',
  'dragon',
  'yeti',
  'frog',
  'panda',
  'rabbit',
  'deer',
  'lion',
  'koala',
  'tiger',
  'astronaut',
  'ghost',
] as const;
export const COATS = [
  '#f2c9a0',
  '#d89a6a',
  '#a86b45',
  '#6f4631',
  '#e8833a',
  '#c8c3b8',
  '#f4f1e8',
  '#4b4f5c',
  '#6fb36a',
  '#5aa9d6',
  '#9a7bd1',
  '#e86a8a',
  '#f2c14e',
  '#2f2a36',
] as const;
export const EYES = [
  'round',
  'happy',
  'wink',
  'sleepy',
  'wide',
  'focused',
  'stars',
  'hearts',
  'cross',
  'dizzy',
] as const;
export const MOUTHS = [
  'smile',
  'grin',
  'flat',
  'open',
  'tongue',
  'frown',
  'smirk',
  'whistle',
  'teeth',
  'wavy',
] as const;
export const HATS = [
  'none',
  'ranger',
  'beanie',
  'crown',
  'captain',
  'wizard',
  'helmet',
  'cap',
  'flower',
  'headphones',
  'tophat',
  'bandana',
  'viking',
  'party',
  'graduate',
  'pirate',
  'chef',
  'halo',
] as const;
export const OUTFITS = [
  'scarf',
  'jacket',
  'hoodie',
  'armour',
  'cloak',
  'vest',
  'suit',
  'sweater',
  'kimono',
  'overalls',
] as const;
export const EXTRAS = [
  'none',
  'glasses',
  'shades',
  'monocle',
  'goggles',
  'moustache',
  'freckles',
  'blush',
  'eyepatch',
  'earring',
  'leaf',
  'scar',
] as const;
export const BACKDROPS = ['hex', 'circle', 'shield', 'banner', 'diamond', 'squircle'] as const;
export const SCENES = ['plain', 'mountains', 'waves', 'forest', 'dunes', 'stars', 'rays', 'grid'] as const;
export const SKIES = [
  '#1d6280',
  '#10283b',
  '#f5b841',
  '#e5383b',
  '#00bfa0',
  '#8338ec',
  '#3a56e8',
  '#ff5d8f',
  '#85a94e',
  '#8d4f2a',
  '#b4cdd6',
  '#f4f1e8',
] as const;

const pick = (list: readonly unknown[]) =>
  z
    .number()
    .int()
    .min(0)
    .max(list.length - 1);

export const avatarSchema = z.object({
  figure: pick(FIGURES),
  coat: pick(COATS),
  eyes: pick(EYES),
  mouth: pick(MOUTHS),
  hat: pick(HATS),
  outfit: pick(OUTFITS),
  extra: pick(EXTRAS),
  backdrop: pick(BACKDROPS),
  scene: pick(SCENES),
  sky: pick(SKIES),
});

export type Avatar = z.infer<typeof avatarSchema>;

export const AVATAR_PARTS = {
  figure: FIGURES,
  coat: COATS,
  eyes: EYES,
  mouth: MOUTHS,
  hat: HATS,
  outfit: OUTFITS,
  extra: EXTRAS,
  backdrop: BACKDROPS,
  scene: SCENES,
  sky: SKIES,
} as const;

export type AvatarPart = keyof typeof AVATAR_PARTS;
const ORDER = Object.keys(AVATAR_PARTS) as AvatarPart[];

export const AVATAR_COMBINATIONS = ORDER.reduce((total, part) => total * AVATAR_PARTS[part].length, 1);

/** One string per look. The database keeps it unique, so every figure belongs to one player. */
export const avatarKey = (avatar: Avatar) => ORDER.map((part) => avatar[part]).join('.');

export function randomAvatar(random: (max: number) => number): Avatar {
  return Object.fromEntries(ORDER.map((part) => [part, random(AVATAR_PARTS[part].length)])) as Avatar;
}

export const PROPS = [
  'none',
  'flag',
  'heart',
  'coffee',
  'book',
  'trophy',
  'zzz',
  'bulb',
  'fire',
  'star',
  'question',
  'exclaim',
  'music',
  'map',
  'compass',
  'sword',
  'shield',
  'check',
  'clock',
  'rocket',
  'gift',
  'umbrella',
] as const;
export const MOTIONS = ['bounce', 'shake', 'spin', 'float', 'pulse', 'wave'] as const;
export const MAX_CUSTOM_EMOTES = 12;

export const emoteSchema = z.object({
  name: line(18, 1),
  eyes: pick(EYES),
  mouth: pick(MOUTHS),
  prop: pick(PROPS),
  motion: pick(MOTIONS),
});

export type Emote = z.infer<typeof emoteSchema>;
export const emotesBody = z.object({ emotes: z.array(emoteSchema).max(MAX_CUSTOM_EMOTES) });

const emote = (
  name: string,
  eyes: (typeof EYES)[number],
  mouth: (typeof MOUTHS)[number],
  prop: (typeof PROPS)[number],
  motion: (typeof MOTIONS)[number],
): Emote => ({
  name,
  eyes: EYES.indexOf(eyes),
  mouth: MOUTHS.indexOf(mouth),
  prop: PROPS.indexOf(prop),
  motion: MOTIONS.indexOf(motion),
});

export const BUILT_IN_EMOTES: readonly Emote[] = [
  emote('Hello', 'happy', 'grin', 'none', 'wave'),
  emote('Cheer', 'stars', 'open', 'trophy', 'bounce'),
  emote('Thinking', 'wide', 'flat', 'question', 'float'),
  emote('Heads down', 'focused', 'flat', 'book', 'pulse'),
  emote('Break time', 'happy', 'smile', 'coffee', 'float'),
  emote('Sleepy', 'sleepy', 'wavy', 'zzz', 'float'),
  emote('Idea', 'wide', 'grin', 'bulb', 'bounce'),
  emote('Love it', 'hearts', 'grin', 'heart', 'pulse'),
  emote('Watch out', 'wide', 'open', 'exclaim', 'shake'),
  emote('Truce', 'happy', 'smile', 'flag', 'wave'),
  emote('Charge', 'focused', 'teeth', 'sword', 'shake'),
  emote('Done', 'wink', 'smirk', 'check', 'bounce'),
];
