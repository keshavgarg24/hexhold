import { z } from 'zod';
import type { Avatar } from './avatar';
import { block, line } from './profile';
import type { PurposeId } from './purposes';
import { DEFAULT_RULES, type Rules } from './rules';
import { TERRAIN_ORDER, type Terrain } from './terrain';

export const PUBLIC_ROOM_ID = 'world';
export const MAX_MAP_EDITS = 12_000;
export const MAX_ROOMS_PER_OWNER = 5;

const cellId = z.string().regex(/^[0-9a-f]{15}$/);
const latitude = z.number().min(-70).max(70);
const longitude = z.number().min(-180).max(180);
const percent = z.number().int().min(0).max(100);

export const mapBase = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('earth') }),
  z.object({
    kind: z.literal('region'),
    lat: latitude,
    lng: longitude,
    radiusKm: z.number().min(5).max(2000),
  }),
  z.object({
    kind: z.literal('generated'),
    seed: z.number().int().min(1).max(2_000_000_000),
    radiusKm: z.number().min(5).max(250),
    water: percent,
    mountains: percent,
    forests: percent,
    dryness: percent,
  }),
]);

export const mapSpec = z.object({
  base: mapBase,
  /** Hand-painted cells laid over the base. */
  edits: z.array(z.tuple([cellId, z.enum(TERRAIN_ORDER as [Terrain, ...Terrain[]])])).max(MAX_MAP_EDITS),
});

export type MapBase = z.infer<typeof mapBase>;
export type MapSpec = z.infer<typeof mapSpec>;

export const roomRules = z.object({
  durationHours: z
    .number()
    .min(0.25)
    .max(24 * 90),
  maxPlayers: z.number().int().min(2).max(500),
  energyMax: z.number().int().min(10).max(3000),
  /** Zero means energy comes only from focus sessions. */
  refillSeconds: z.number().int().min(0).max(3600),
  suppliesPerFocusMinute: z.number().min(0).max(150),
  supplyRange: z.number().int().min(40).max(1200),
  voyageRange: z.number().int().min(0).max(240),
  capitalSpacing: z.number().int().min(4).max(120),
  shieldMinutes: z.number().int().min(0).max(1440),
  witherMinutes: z.number().int().min(1).max(10_080),
  maxWall: z.number().int().min(0).max(5),
});

export type RoomRules = z.infer<typeof roomRules>;

export const STANDARD_ROOM_RULES: RoomRules = {
  durationHours: 24 * 7,
  maxPlayers: 50,
  energyMax: DEFAULT_RULES.baseEnergy,
  refillSeconds: DEFAULT_RULES.regenMs / 1000,
  suppliesPerFocusMinute: DEFAULT_RULES.suppliesPerFocusMinute,
  supplyRange: DEFAULT_RULES.supplyRange,
  voyageRange: DEFAULT_RULES.voyageRange,
  capitalSpacing: DEFAULT_RULES.capitalSpacing,
  shieldMinutes: DEFAULT_RULES.shieldMs / 60_000,
  witherMinutes: DEFAULT_RULES.witherMs / 60_000,
  maxWall: DEFAULT_RULES.maxWall,
};

export const ROOM_PRESETS: { id: string; name: string; about: string; rules: RoomRules }[] = [
  { id: 'standard', name: 'Standard', about: 'A week of steady expansion.', rules: STANDARD_ROOM_RULES },
  {
    id: 'sprint',
    name: 'Sprint',
    about: 'A fast two-hour match with quick energy and no shields.',
    rules: {
      ...STANDARD_ROOM_RULES,
      durationHours: 2,
      energyMax: 450,
      refillSeconds: 1,
      shieldMinutes: 0,
      witherMinutes: 5,
      capitalSpacing: 10,
    },
  },
  {
    id: 'study',
    name: 'Study hall',
    about: 'No passive refill. Only finished focus sessions move you forward.',
    rules: {
      ...STANDARD_ROOM_RULES,
      durationHours: 24 * 14,
      refillSeconds: 0,
      suppliesPerFocusMinute: 18,
      witherMinutes: 4320,
    },
  },
  {
    id: 'campaign',
    name: 'Long campaign',
    about: 'Thirty days, where supply lines and walls matter.',
    rules: {
      ...STANDARD_ROOM_RULES,
      durationHours: 24 * 30,
      refillSeconds: 18,
      witherMinutes: 1440,
      maxWall: 5,
    },
  },
];

export function toRules(room: RoomRules): Rules {
  const scale = room.supplyRange / DEFAULT_RULES.supplyRange;
  return {
    ...DEFAULT_RULES,
    seasonMs: Math.round(room.durationHours * 3_600_000),
    maxPlayers: room.maxPlayers,
    baseEnergy: room.energyMax,
    regenMs: room.refillSeconds * 1000,
    suppliesPerFocusMinute: room.suppliesPerFocusMinute,
    supplyRange: room.supplyRange,
    depotRange: Math.round(DEFAULT_RULES.depotRange * scale),
    voyageRange: room.voyageRange,
    harbourRange: room.voyageRange * 5,
    capitalSpacing: room.capitalSpacing,
    shieldMs: room.shieldMinutes * 60_000,
    shieldRadius: room.capitalSpacing,
    witherMs: room.witherMinutes * 60_000,
    maxWall: room.maxWall,
  };
}

export const VISIBILITIES = {
  public: { name: 'Public', about: 'Listed for everyone. Anyone can join straight away.' },
  request: {
    name: 'Private, by request',
    about: 'People can find it in search and ask to join. You approve each one.',
  },
  private: { name: 'Hidden', about: 'Not listed. Only people with the invite code or link can join.' },
} as const;
export type Visibility = keyof typeof VISIBILITIES;
const visibility = z.enum(['public', 'request', 'private']);

export const VERIFICATIONS = {
  open: { name: 'Trust everyone', about: 'Finished timers count in full, checked or not.' },
  checked: { name: 'Presence checks', about: 'Only the share of presence checks answered earns supplies.' },
  evidence: {
    name: 'Checks and evidence',
    about: 'As above, and a note or link of what was done is needed to earn more than a quarter.',
  },
} as const;
export type Verification = keyof typeof VERIFICATIONS;
const verification = z.enum(['open', 'checked', 'evidence']);

export const createRoomBody = z.object({
  purpose: z
    .enum(['study', 'coding', 'team', 'classroom', 'writing', 'hackathon', 'friends'])
    .default('friends'),
  name: line(40, 3),
  description: block(240),
  visibility,
  verification: verification.default('checked'),
  map: mapSpec,
  rules: roomRules,
});

/** Everything the owner may change afterwards. Each part is optional. */
export const roomSettingsBody = z
  .object({
    name: line(40, 3),
    description: block(240),
    purpose: createRoomBody.shape.purpose.removeDefault(),
    visibility,
    verification,
    announcement: block(400),
    chatLocked: z.boolean(),
    slowSeconds: z.number().int().min(0).max(600),
    linksAllowed: z.boolean(),
    blockedWords: z.array(line(30, 2)).max(100),
    rules: roomRules,
  })
  .partial();
export type RoomSettings = z.output<typeof roomSettingsBody>;

export const MEMBER_ACTIONS = [
  'kick',
  'ban',
  'unban',
  'mute',
  'unmute',
  'promote',
  'demote',
  'transfer',
  'approve',
  'deny',
] as const;
export type MemberAction = (typeof MEMBER_ACTIONS)[number];
export const memberActionBody = z.object({
  action: z.enum(MEMBER_ACTIONS),
  gameId: z.string().max(40),
  /** For mutes. */
  minutes: z.number().int().min(1).max(10_080).default(60),
  reason: line(200).default(''),
});

export const scheduleBody = z.object({
  title: line(80, 1),
  minutes: z.number().int().min(5).max(180),
  /** Bit 0 is Sunday. */
  weekdays: z.number().int().min(1).max(127),
  /** Minutes after midnight, in UTC. */
  minuteOfDay: z.number().int().min(0).max(1439),
});
export type ScheduleInput = z.output<typeof scheduleBody>;
export const MAX_SCHEDULES = 10;

export const onBody = z.object({ on: z.boolean() });
export const joinRequestBody = z.object({ note: line(200).default('') });

export const DIRECTORY_SORTS = ['active', 'new', 'members'] as const;
export type DirectorySort = (typeof DIRECTORY_SORTS)[number];
export const DIRECTORY_PAGE = 20;

export type RoomRole = 'owner' | 'moderator' | 'member';

export interface RoomMember {
  gameId: string;
  name: string;
  color: string;
  avatar: Avatar;
  role: RoomRole;
  online: boolean;
  lastSeen: number;
  /** Focus in this room over the last seven days, and how much of it was verified. */
  weekMinutes: number;
  verifiedMinutes: number;
  mutedUntil: number | null;
}

export interface RoomAdmin {
  room: RoomSummary;
  settings: {
    chatLocked: boolean;
    slowSeconds: number;
    linksAllowed: boolean;
    blockedWords: string[];
  };
  members: RoomMember[];
  banned: { gameId: string; name: string; reason: string; at: number }[];
  requests: { gameId: string; name: string; color: string; note: string; at: number }[];
  audit: { at: number; actor: string; action: string; detail: string }[];
  schedules: (ScheduleInput & { id: string })[];
  reports: { messageId: number; author: string; body: string; count: number }[];
}

export interface RoomPage {
  rooms: RoomSummary[];
  more: boolean;
}

export const joinRoomBody = z.object({ code: z.string().regex(/^[A-Z0-9]{8}$/) });
export const paintBody = z.object({ edits: mapSpec.shape.edits });

export interface RoomSummary {
  purpose: PurposeId;
  id: string;
  name: string;
  description: string;
  visibility: Visibility;
  verification: Verification;
  /** A note from the owner shown to everyone who comes in. */
  announcement: string;
  /** Closed to newcomers and kept for its history. */
  archived: boolean;
  role: RoomRole | null;
  /** True while the viewer's request to join waits for an answer. */
  requested: boolean;
  owner: { gameId: string; name: string } | null;
  members: number;
  online: number;
  map: MapSpec;
  rules: RoomRules;
  createdAt: number;
  /** Present only for members and the owner, since it grants entry. */
  code: string | null;
  isMember: boolean;
  isOwner: boolean;
}
