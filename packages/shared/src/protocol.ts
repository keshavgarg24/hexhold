import { z } from 'zod';
import { type Avatar, type Emote, emoteSchema } from './avatar';
import { type ChatMessage, MAX_OPEN_CHANNELS, channelId } from './chat';
import type { FocusPeer } from './focus';
import { line } from './profile';
import type { PurposeId } from './purposes';
import type { MapSpec, Verification } from './rooms';
import type { CellState, Energy, MoveKind, Rules } from './rules';
import {
  type DirectMessage,
  type Discovery,
  type PlayerStats,
  type PlayerSummary,
  inviteCode,
} from './social';

export const MAX_WATCHED_CHUNKS = 90;

const cellId = z.string().regex(/^[0-9a-f]{15}$/);

export const clientMessage = z.discriminatedUnion('type', [
  z.object({ type: z.literal('hello'), token: z.string().max(1024).optional() }),
  z.object({ type: z.literal('watch'), chunks: z.array(cellId).max(MAX_WATCHED_CHUNKS) }),
  z.object({ type: z.literal('move'), cell: cellId }),
  z.object({ type: z.literal('sweep'), cell: cellId }),
  /** Moves the capital, giving up the old land. */
  z.object({ type: z.literal('resettle'), cell: cellId }),
  z.object({ type: z.literal('depot'), cell: cellId }),
  z.object({ type: z.literal('hover'), cell: cellId.nullable() }),
  z.object({ type: z.literal('emote'), emote: emoteSchema, channel: z.enum(['local', 'banner']) }),
  z.object({ type: z.literal('flare'), cell: cellId }),
  z.object({ type: z.literal('probe'), cell: cellId }),
  z.object({ type: z.literal('landfall'), invite: inviteCode.optional() }),
  z.object({ type: z.literal('banner.create'), name: line(24, 3) }),
  z.object({ type: z.literal('banner.join'), code: inviteCode }),
  z.object({ type: z.literal('banner.leave') }),
  /** The conversations to hear live; replaces the previous list. */
  z.object({ type: z.literal('chat.open'), channels: z.array(channelId).max(MAX_OPEN_CHANNELS) }),
  z.object({ type: z.literal('chat.typing'), channel: channelId }),
  z.object({ type: z.literal('ping') }),
]);

export type ClientMessage = z.input<typeof clientMessage>;
export type ParsedClientMessage = z.output<typeof clientMessage>;

export interface PlayerView {
  id: string;
  gameId: string;
  name: string;
  color: string;
  bannerId: string | null;
  bannerName: string | null;
  capital: string | null;
  avatar: Avatar;
  level: number;
  shieldUntil: number;
}

export interface RoomInfo {
  purpose: PurposeId;
  announcement: string;
  verification: Verification;
  id: string;
  name: string;
  map: MapSpec;
  rules: Rules;
}

export interface CellRecord extends CellState {
  cell: string;
}

export interface Self {
  id: string;
  gameId: string;
  energy: Energy;
  /** Banked from focus sessions; spent once energy runs out. */
  supplies: number;
  xp: number;
  stats: PlayerStats;
  depots: string[];
}

export interface BannerView {
  id: string;
  name: string;
  code: string;
  members: (PlayerSummary & { capital: string | null })[];
}

export interface NetworkSummary {
  supply: [cutOff: number, thin: number, steady: number, strong: number];
  chokepoints: { cell: string; stranded: number }[];
  seaLanes: [string, string][];
  /** When the next cut-off cell returns to the wild, if any are cut off. */
  nextWither: number | null;
}

/** Territory heat for one area: [area, cells held, leading colour, the leader's share, recent captures]. */
export type HeatRow = [region: string, held: number, color: string, share: number, battle: number];

export interface LeaderEntry {
  side: string;
  isBanner: boolean;
  name: string;
  color: string;
  score: number;
  cells: number;
  wonders: number;
  /** A cell to fly to, and the player to open for a lone side. */
  capital: string | null;
  gameId: string | null;
}

export interface SeasonView {
  number: number;
  startedAt: number;
  endsAt: number;
}

export interface SeasonResult {
  season: number;
  endedAt: number;
  winners: { name: string; color: string; score: number; isBanner: boolean }[];
}

export interface Shout {
  id: string;
  playerId: string;
  gameId: string;
  name: string;
  color: string;
  text: string;
  channel: 'local' | 'banner';
  cell: string | null;
  at: number;
  /** Present when the message is a figure performing an emote. */
  emote: Emote | null;
  avatar: Avatar;
}

export interface AwayReport {
  since: number;
  losses: { name: string; cells: number }[];
  withered: number;
}

export interface LandfallOption {
  cell: string;
  lat: number;
  lng: number;
  reasons: string[];
}

export type ErrorCode =
  | 'focusing'
  | 'no_room'
  | 'bad_request'
  | 'rate_limited'
  | 'unauthorized'
  | 'session_expired'
  | 'no_energy'
  | 'illegal_move'
  | 'banner'
  | 'server';

export type ServerMessage =
  | {
      type: 'hello';
      now: number;
      room: RoomInfo;
      season: SeasonView;
      history: SeasonResult[];
      leaderboard: LeaderEntry[];
    }
  | {
      type: 'welcome';
      now: number;
      self: Self;
      player: PlayerView;
      away: AwayReport | null;
      unread: number;
      shouts: Shout[];
    }
  | { type: 'self'; now: number; self: Self }
  | { type: 'chunk'; chunk: string; cells: CellRecord[]; players: PlayerView[] }
  /** Newly watched chunks that hold nothing, told together: most of any view is empty land. */
  | { type: 'empty'; chunks: string[] }
  | {
      type: 'cells';
      changes: CellRecord[];
      removed: string[];
      players: PlayerView[];
      action: { by: string; kind: MoveKind | 'depot' | 'sweep' } | null;
    }
  | { type: 'player'; player: PlayerView }
  | { type: 'network'; network: NetworkSummary }
  | { type: 'leaderboard'; entries: LeaderEntry[] }
  | { type: 'presence'; online: number; watching: number }
  /** Everyone pointing inside one chunk; replaces the previous list for it. */
  | {
      type: 'hovers';
      chunk: string;
      hovers: { name: string; color: string; playerId: string; cell: string }[];
    }
  | { type: 'shout'; shout: Shout }
  /** The room's shared music changed; fetch it again. */
  | { type: 'music' }
  /** The room's pinned note changed. */
  | { type: 'announcement'; text: string }
  | { type: 'chat.message'; message: ChatMessage }
  | { type: 'chat.update'; message: ChatMessage }
  | { type: 'chat.typing'; channel: string; gameId: string; name: string }
  | { type: 'chat.mention'; channel: string; from: string; excerpt: string }
  /** A presence check on a running focus session: answer before it expires. */
  | { type: 'checkin'; expiresAt: number }
  | { type: 'flare'; playerId: string; name: string; color: string; cell: string }
  | { type: 'banner'; banner: BannerView | null }
  | { type: 'direct'; message: DirectMessage; from: PlayerSummary }
  | { type: 'notice'; text: string; tone: 'info' | 'good' | 'bad'; cell?: string; gameId?: string }
  | { type: 'discovery'; discovery: Discovery; xp: number }
  | { type: 'landfall'; options: LandfallOption[] }
  | { type: 'season'; season: SeasonView; history: SeasonResult[] }
  | { type: 'error'; code: ErrorCode; message: string }
  | { type: 'focus'; peers: FocusPeer[] }
  /** The room's sprint changed; fetch the board again. */
  | { type: 'sprint' }
  /** The room's map or rules changed; reload it. */
  | { type: 'reload'; reason: string }
  | { type: 'pong' };
