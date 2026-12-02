import { z } from 'zod';
import type { Avatar } from './avatar';
import { block, line } from './profile';

export const FOCUS_PRESETS = [25, 50, 90] as const;
export const FOCUS_MIN_MINUTES = 5;
export const FOCUS_MAX_MINUTES = 180;
/** Stopping early still counts after this long, at half the rate. */
export const FOCUS_PARTIAL_MINUTES = 10;
/** Rewards stop after this much focus in a day, so nobody is paid to overwork. */
export const FOCUS_DAILY_REWARDED_MINUTES = 6 * 60;
export const MAX_OPEN_TASKS = 100;

/**
 * Accountability. Nothing can prove that someone was working, so holdyour.space makes honest effort visible
 * and faking it costly: presence checks at moments only the server knows, optional evidence, review by
 * the people you work with, and a trust score built from all three.
 */
export const CHECK_MIN_MINUTES = 10;
/** About one check for each stretch this long. */
export const CHECK_EVERY_MINUTES = 22;
/** How long a check waits for an answer. */
export const CHECK_WINDOW_MS = 3 * 60_000;
export const PROOF_NOTE_MAX = 280;
/** A note this long, or a link, counts as evidence. */
export const PROOF_NOTE_MIN = 20;

/** Offsets from the start, one at a random moment in each stretch, never in its first third. */
export function planChecks(minutes: number, random: () => number): number[] {
  if (minutes < CHECK_MIN_MINUTES) return [];
  const count = Math.max(1, Math.round(minutes / CHECK_EVERY_MINUTES));
  const slice = (minutes * 60_000) / count;
  return Array.from({ length: count }, (_, i) => Math.round(slice * (i + 0.35 + random() * 0.6)));
}

export interface PresenceCheck {
  due: number;
  answeredAt: number | null;
}

export type VerificationLevel = 'verified' | 'partial' | 'self';
export const LEVEL_NAMES: Record<VerificationLevel, string> = {
  verified: 'Presence verified',
  partial: 'Partly verified',
  self: 'Self-reported',
};

export function verificationLevel(asked: number, answered: number): VerificationLevel {
  if (!asked || !answered) return 'self';
  return answered >= asked ? 'verified' : 'partial';
}

export const hasEvidence = (note: string, link: string) => note.length >= PROOF_NOTE_MIN || link !== '';

/** The part of a session's reward that is paid, under a room's verification rule. */
export function payShare(
  policy: 'open' | 'checked' | 'evidence',
  asked: number,
  answered: number,
  evidence: boolean,
): number {
  if (policy === 'open') return 1;
  // A session too short to check earns half, so chopping work into tiny timers gains nothing.
  const presence = asked ? answered / asked : 0.5;
  return policy === 'evidence' && !evidence ? Math.min(presence, 0.25) : presence;
}

export type SessionFlag = 'missed_checks' | 'marathon' | 'no_breaks';
export const FLAG_NAMES: Record<SessionFlag, string> = {
  missed_checks: 'Every presence check was missed',
  marathon: 'More than 10 hours of focus in one day',
  no_breaks: 'Hours of sessions with no break between them',
};

export interface TrustInput {
  sessions: number;
  checksAsked: number;
  checksAnswered: number;
  withEvidence: number;
  vouches: number;
  questions: number;
  flags: number;
}

export interface Trust {
  /** From 0 to 100; null until there is enough to judge. */
  score: number | null;
  label: 'New' | 'Reliable' | 'Steady' | 'Unverified';
}

const TRUST_SESSIONS = 3;

export function trustScore(input: TrustInput): Trust {
  if (input.sessions < TRUST_SESSIONS) return { score: null, label: 'New' };
  const presence = input.checksAsked ? input.checksAnswered / input.checksAsked : 0;
  const evidence = input.withEvidence / input.sessions;
  const reviews = input.vouches + input.questions;
  // With no reviews yet, people start in the middle.
  const peers = reviews ? input.vouches / reviews : 0.5;
  const penalty = Math.min(40, (input.flags / input.sessions) * 80);
  const score = Math.round(Math.max(0, Math.min(100, presence * 70 + evidence * 15 + peers * 15 - penalty)));
  return { score, label: score >= 75 ? 'Reliable' : score >= 45 ? 'Steady' : 'Unverified' };
}

const proofLink = z
  .string()
  .max(300)
  .transform((value) => value.trim())
  .refine((value) => {
    if (!value) return true;
    try {
      const url = new URL(value);
      return url.protocol === 'https:' && !url.username && !url.password && url.hostname.includes('.');
    } catch {
      return false;
    }
  }, 'invalid');

export const reviewBody = z.object({ verdict: z.enum(['vouch', 'question']), note: line(200).default('') });
export type ReviewVerdict = z.output<typeof reviewBody>['verdict'];

export const focusStartBody = z.object({
  minutes: z.number().int().min(FOCUS_MIN_MINUTES).max(FOCUS_MAX_MINUTES),
  goal: line(120, 1),
  taskId: z.string().max(40).nullable(),
  /** Whether others may read the goal. Everyone in the room can see that you are focusing. */
  shareGoal: z.boolean(),
  /** The room whose supplies this session earns. */
  roomId: z.string().max(40),
});

export const focusFinishBody = z.object({
  reached: z.enum(['yes', 'partly', 'no']),
  /** What was done, and optionally where it can be seen. */
  note: block(PROOF_NOTE_MAX).default(''),
  link: proofLink.default(''),
  rating: z.number().int().min(1).max(5).nullable().default(null),
});
const dayText = z.string().regex(/^(\d{4}-\d{2}-\d{2})?$/);
export const taskBody = z.object({
  title: line(140, 1),
  /** How many minutes it is expected to take; 0 for no guess. */
  estimate: z.number().int().min(0).max(6000).default(0),
  plannedDay: dayText.default(''),
});
export const taskPatchBody = z.object({
  title: line(140, 1).optional(),
  done: z.boolean().optional(),
  estimate: z.number().int().min(0).max(6000).optional(),
  plannedDay: dayText.optional(),
});
export const focusGoalBody = z.object({
  dailyMinutes: z.number().int().min(0).max(960).optional(),
  weeklyMinutes: z.number().int().min(0).max(6000).optional(),
});

export type FocusStatus = 'running' | 'completed' | 'partial' | 'abandoned';

export interface FocusSession {
  id: string;
  goal: string;
  taskId: string | null;
  minutes: number;
  startedAt: number;
  endsAt: number;
  finishedAt: number | null;
  status: FocusStatus;
  reached: 'yes' | 'partly' | 'no' | null;
  /** Minutes that counted, and what they earned. */
  focused: number;
  supplies: number;
  xp: number;
  roomId: string;
  /** How much of the focused time presence checks stand behind. */
  verified: number;
  level: VerificationLevel;
  checksAsked: number;
  checksAnswered: number;
  /** Set while a presence check is waiting. Future checks are never sent. */
  checkDue: { expiresAt: number } | null;
  note: string;
  link: string;
  flags: SessionFlag[];
  rating: number | null;
  distractions: number;
}

export interface Task {
  id: string;
  title: string;
  createdAt: number;
  doneAt: number | null;
  focusMinutes: number;
  estimate: number;
  plannedDay: string;
}

export interface FocusStats {
  streak: number;
  bestStreak: number;
  todayMinutes: number;
  weekMinutes: number;
  totalMinutes: number;
  sessions: number;
  dailyGoal: number;
  weeklyGoal: number;
  trust: Trust;
  /** Local calendar day (YYYY-MM-DD) and minutes focused, oldest first. */
  days: [string, number][];
}

export interface FocusPeer {
  gameId: string;
  name: string;
  color: string;
  avatar: Avatar;
  goal: string | null;
  endsAt: number;
}

export interface FocusOverview {
  current: FocusSession | null;
  recent: FocusSession[];
  tasks: Task[];
  stats: FocusStats;
}

export interface FocusInsights {
  /** Minutes focused by local hour of the day and by weekday (Sunday first), over 90 days. */
  byHour: number[];
  byWeekday: number[];
  sessions: number;
  finishedShare: number;
  goalsReachedShare: number;
  averageMinutes: number;
  distractionsPerHour: number;
  checksAnsweredShare: number | null;
  verifiedShare: number;
  averageRating: number | null;
  bestHour: number | null;
}

export interface Buddy {
  gameId: string;
  name: string;
  color: string;
  avatar: Avatar;
  /** 'paired' once both agreed; otherwise who is waiting for whom. */
  state: 'paired' | 'invited' | 'invites_you';
  /** The rest is shared only between paired buddies. */
  todayMinutes: number;
  weekMinutes: number;
  weeklyGoal: number;
  streak: number;
  focusingUntil: number | null;
  trust: Trust | null;
}
export const MAX_BUDDIES = 5;

/** What a session earns, given how long it really ran by the server's clock. */
export function focusReward(
  planned: number,
  elapsedMinutes: number,
  rewardedToday: number,
  suppliesPerMinute: number,
): { status: Exclude<FocusStatus, 'running'>; focused: number; supplies: number; xp: number } {
  const finished = elapsedMinutes >= planned;
  const focused = finished ? planned : Math.floor(elapsedMinutes);
  if (!finished && focused < FOCUS_PARTIAL_MINUTES)
    return { status: 'abandoned', focused: 0, supplies: 0, xp: 0 };
  const paid = Math.max(0, Math.min(focused, FOCUS_DAILY_REWARDED_MINUTES - rewardedToday));
  const rate = finished ? 1 : 0.5;
  return {
    status: finished ? 'completed' : 'partial',
    focused,
    supplies: Math.floor(paid * suppliesPerMinute * rate),
    xp: Math.floor(paid * 4 * rate),
  };
}

export const dayKey = (at: number, offsetMinutes: number) =>
  new Date(at + offsetMinutes * 60_000).toISOString().slice(0, 10);

/** Consecutive days with focus; today not yet started does not break a streak. */
export function streaks(days: ReadonlySet<string>, today: string): { current: number; best: number } {
  const step = (day: string, by: number) =>
    new Date(Date.parse(`${day}T00:00:00Z`) + by * 86_400_000).toISOString().slice(0, 10);
  let best = 0;
  for (const day of days) {
    if (days.has(step(day, -1))) continue;
    let length = 1;
    while (days.has(step(day, length))) length++;
    best = Math.max(best, length);
  }
  let current = 0;
  for (let day = days.has(today) ? today : step(today, -1); days.has(day); day = step(day, -1)) current++;
  return { current, best };
}

export const sprintStartBody = z.object({
  title: line(80, 1),
  minutes: z.number().int().min(FOCUS_MIN_MINUTES).max(FOCUS_MAX_MINUTES),
});
export const sprintJoinBody = z.object({ goal: line(120, 1), taskId: z.string().max(40).nullable() });

export interface SprintMember {
  gameId: string;
  name: string;
  color: string;
  avatar: Avatar;
  goal: string;
  status: FocusStatus;
  reached: 'yes' | 'partly' | 'no' | null;
  focused: number;
  sessionId: string;
  verified: number;
  level: VerificationLevel;
  note: string;
  link: string;
  flags: SessionFlag[];
  vouches: number;
  questions: number;
  /** What the viewer said about this person's session. */
  myReview: ReviewVerdict | null;
}

export interface Sprint {
  id: string;
  title: string;
  minutes: number;
  startedAt: number;
  endsAt: number;
  host: { gameId: string; name: string };
  members: SprintMember[];
  /** Whether the viewer may end it early. */
  canEnd: boolean;
}

export interface SprintBoard {
  current: Sprint | null;
  past: Sprint[];
}

/** A plain-text summary for a stand-up note, a chat message or a class record. */
export function sprintReport(sprint: Sprint): string {
  const done = sprint.members.filter((m) => m.reached === 'yes').length;
  const minutes = sprint.members.reduce((sum, m) => sum + m.focused, 0);
  const verified = sprint.members.reduce((sum, m) => sum + m.verified, 0);
  const mark = (m: SprintMember) =>
    m.reached === 'yes'
      ? 'done'
      : m.reached === 'partly'
        ? 'partly done'
        : m.reached === 'no'
          ? 'not done'
          : 'no check-in';
  return [
    `${sprint.title} (${sprint.minutes} min, ${new Date(sprint.startedAt).toISOString().slice(0, 10)})`,
    `${done} of ${sprint.members.length} reached their goal. ${minutes} focused minutes, ${verified} of them presence verified.`,
    ...sprint.members.map((m) => {
      const extra = [
        `${m.focused} min`,
        LEVEL_NAMES[m.level].toLowerCase(),
        m.vouches ? `${m.vouches} vouched` : '',
        m.questions ? `${m.questions} questioned` : '',
      ]
        .filter(Boolean)
        .join(', ');
      const proof = [m.note, m.link].filter(Boolean).join(' ');
      return `- ${m.name}: ${m.goal} [${mark(m)}; ${extra}]${proof ? `\n    Evidence: ${proof}` : ''}`;
    }),
  ].join('\n');
}
