import { z } from 'zod';
import type { Avatar, Emote } from './avatar';
import { NAME_MAX } from './ids';
import { SUPPORT_MESSAGE_MAX, SUPPORT_REASONS, type SupportReason } from './legal';
import { type Profile, block, line } from './profile';
import { BANNER_COLORS } from './rules';

export const POST_MAX = 500;
export const MESSAGE_MAX = 1000;

export const REPORT_REASONS = {
  spam: 'Spam',
  abuse: 'Abuse or harassment',
  impersonation: 'Pretending to be someone else',
  other: 'Something else',
} as const;

export const inviteCode = z.string().regex(/^[A-Z0-9]{6}$/);

export const registerBody = z.object({
  name: z.string().max(NAME_MAX * 2),
  color: z.enum(BANNER_COLORS),
  proof: z.object({ challenge: z.string().max(200), solution: z.number().int().min(0) }).optional(),
  turnstile: z.string().max(2048).optional(),
  /** The player confirms their age and accepts the terms and privacy notice. */
  agreed: z.literal(true),
});
export const signInBody = z.object({
  gameId: z.string().max(40),
  recoveryKey: z.string().max(60),
  turnstile: z.string().max(2048).optional(),
});
export const supportBody = z.object({
  reason: z.enum(Object.keys(SUPPORT_REASONS) as [SupportReason]),
  email: z
    .string()
    .trim()
    .max(254)
    .pipe(z.email())
    .transform((v) => v.toLowerCase()),
  message: block(SUPPORT_MESSAGE_MAX, 0),
  /** Agreement to be written to at this address about this report. */
  consent: z.literal(true),
  turnstile: z.string().max(2048).optional(),
  context: z
    .object({ cause: line(60), page: line(120) })
    .partial()
    .optional(),
});
export const deviceBody = z.object({
  token: z.string().max(200),
  platform: z.enum(['ios', 'android']),
});
export const deviceRemovalBody = z.object({ token: z.string().max(200) });
export const eraseBody = z.object({ recoveryKey: z.string().max(60) });
export const suspendBody = z.object({ reason: line(200) });
export const postBody = z.object({ body: block(POST_MAX, 1) });
export const messageBody = z.object({ body: block(MESSAGE_MAX, 1) });
export const reportBody = z.object({
  reason: z.enum(Object.keys(REPORT_REASONS) as [keyof typeof REPORT_REASONS]),
  detail: line(300),
});
export const settingsBody = z.object({
  color: z.enum(BANNER_COLORS).optional(),
  tourDone: z.boolean().optional(),
});

export interface PlayerSummary {
  gameId: string;
  name: string;
  color: string;
  level: number;
  motto: string;
  online: boolean;
  avatar: Avatar;
}

export interface Post {
  id: string;
  author: Pick<PlayerSummary, 'gameId' | 'name' | 'color' | 'avatar'>;
  body: string;
  at: number;
}

export interface DirectMessage {
  id: number;
  from: string;
  to: string;
  body: string;
  at: number;
}

export interface Conversation {
  with: PlayerSummary;
  last: DirectMessage;
  unread: number;
}

export interface PlayerStats {
  cells: number;
  points: number;
  wonders: number;
  claimed: number;
  captured: number;
  lost: number;
  voyages: number;
  seasonWins: number;
}

export interface Discovery {
  id: string;
  title: string;
  text: string;
  at: number;
}

export type PublicProfileFields = Omit<Profile, 'messagePolicy' | 'showOnline'>;

export interface PublicProfile extends PlayerSummary {
  xp: number;
  joinedAt: number;
  profile: PublicProfileFields;
  stats: PlayerStats;
  discoveries: number;
  banner: string | null;
  capital: string | null;
  followers: number;
  following: number;
  /** Null for visitors and for your own profile. */
  relationship: { following: boolean; followsYou: boolean; blocked: boolean; canMessage: boolean } | null;
  emotes: Emote[];
  focus: { streak: number; weekMinutes: number; totalMinutes: number };
  posts: Post[];
}

export interface Me {
  avatar: Avatar;
  emotes: Emote[];
  gameId: string;
  name: string;
  color: string;
  profile: Profile;
  tourDone: boolean;
  discoveries: Discovery[];
  joinedAt: number;
}

export interface Account {
  token: string;
  gameId: string;
  /** Shown once, at registration or when replaced. */
  recoveryKey: string;
}
