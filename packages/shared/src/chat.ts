import { z } from 'zod';
import type { Avatar } from './avatar';
import { block } from './profile';

export const CHAT_MAX = 500;
export const CHAT_PAGE = 50;
/** How long after sending a message its author may still change it. */
export const CHAT_EDIT_MS = 15 * 60_000;
export const CHAT_REACTIONS = ['👍', '❤️', '😂', '🎉', '🔥', '👀', '💪', '✅'] as const;
export type ChatReaction = (typeof CHAT_REACTIONS)[number];
/** A message is hidden once this many different people report it, until a moderator looks. */
export const CHAT_HIDE_AFTER_REPORTS = 4;
export const MAX_OPEN_CHANNELS = 12;

/** Lounges anyone signed in can use, wherever they are playing. */
export const LOUNGES = {
  'lounge:general': { name: 'Everyone', about: 'The whole of holdyour.space. Say hello.' },
  'lounge:study': { name: 'Study lounge', about: 'Revision, exams and keeping each other going.' },
  'lounge:coding': { name: 'Coding lounge', about: 'What you are building and where you are stuck.' },
  'lounge:help': { name: 'Help', about: 'Questions about how holdyour.space works.' },
} as const;
export type LoungeId = keyof typeof LOUNGES;

export const roomChannel = (roomId: string) => `room:${roomId}`;
export const teamChannel = (roomId: string, bannerId: string) => `team:${roomId}:${bannerId}`;

export type ChannelRef =
  | { kind: 'lounge'; id: LoungeId }
  | { kind: 'room'; roomId: string }
  | { kind: 'team'; roomId: string; bannerId: string };

export function parseChannel(channel: string): ChannelRef | null {
  if (Object.hasOwn(LOUNGES, channel)) return { kind: 'lounge', id: channel as LoungeId };
  const room = /^room:([A-Za-z0-9_-]{1,40})$/.exec(channel);
  if (room) return { kind: 'room', roomId: room[1] as string };
  const team = /^team:([A-Za-z0-9_-]{1,40}):([A-Za-z0-9_-]{1,40})$/.exec(channel);
  return team ? { kind: 'team', roomId: team[1] as string, bannerId: team[2] as string } : null;
}

export const channelId = z
  .string()
  .max(90)
  .refine((value) => parseChannel(value) !== null, 'invalid');

export const chatPostBody = z.object({
  body: block(CHAT_MAX, 1),
  replyTo: z.number().int().positive().nullable().default(null),
});
export const chatEditBody = z.object({ body: block(CHAT_MAX, 1) });
export const chatReactBody = z.object({ reaction: z.enum(CHAT_REACTIONS), on: z.boolean() });
export const chatPinBody = z.object({ on: z.boolean() });
export const chatReportBody = z.object({ reason: z.enum(['spam', 'abuse', 'impersonation', 'other']) });
export const chatReadBody = z.object({ lastId: z.number().int().min(0) });

export type ChatRole = 'owner' | 'moderator' | null;

export interface ChatMessage {
  id: number;
  channel: string;
  author: { gameId: string; name: string; color: string; avatar: Avatar };
  role: ChatRole;
  /** Empty once removed or hidden. */
  body: string;
  at: number;
  editedAt: number | null;
  removed: boolean;
  /** Reported by several people and waiting for a moderator. */
  hidden: boolean;
  pinned: boolean;
  replyTo: { id: number; name: string; excerpt: string } | null;
  /** For each reaction, the game IDs of those who gave it. */
  reactions: Partial<Record<ChatReaction, string[]>>;
}

export interface ChatChannel {
  id: string;
  name: string;
  about: string;
  unread: number;
  /** The newest message's time, for ordering the list. */
  lastAt: number;
}

export interface ChatPage {
  channel: string;
  messages: ChatMessage[];
  pins: ChatMessage[];
  /** True when there is older history to load. */
  more: boolean;
  canModerate: boolean;
  /** Why the viewer cannot post here, if they cannot. */
  refusal: string | null;
  slowSeconds: number;
}

/** True when the text carries a web address. */
export const hasLink = (text: string) =>
  /(https?:\/\/|www\.)\S+|\b[a-z0-9-]+\.(com|net|org|io|xyz|ru|cn|top|info|link)\b/i.test(text);

/** The names mentioned with @ in a message. */
export const mentionsIn = (text: string): string[] =>
  [...new Set([...text.matchAll(/(?:^|\s)@([\p{L}\p{N}_]{3,24})/gu)].map((m) => m[1] as string))].slice(0, 5);
