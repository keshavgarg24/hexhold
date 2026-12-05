import type { Db } from '../db/db';
import { log } from '../log';
import type { Notification, Push } from './push';

// Reminders the server decides on by itself, from what each player actually does: up to three a day,
// each of a different kind and hours apart, never at night, and never after they switch them off.
const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const BATCH = 500;
const PER_DAY = 3;
const GAP = 4 * HOUR;
const QUIET_BEFORE = 9;
const QUIET_FROM = 22;
const DEFAULT_HOUR = 18;

export interface Habits {
  /** Local calendar days since the last focused session; null when there has never been one. */
  idleDays: number | null;
  streak: number;
  usualHour: number | null;
  /** Hexagons that are cut off and will soon return to the wild. */
  cutOff: number;
  accountAgeDays: number;
}

const pick = <T>(list: T[], seed: number) => list[seed % list.length] as T;

/** What to say, if anything, given the player's habits and their local hour. */
export function chooseNudge(
  habits: Habits,
  localHour: number,
  seed: number,
  sent: readonly string[] = [],
): (Notification & { kind: string }) | null {
  if (localHour < QUIET_BEFORE || localHour >= QUIET_FROM) return null;
  const idle = habits.idleDays !== 0;
  // A morning invitation to plan, and a last call in the evening, around the main reminder.
  if (localHour < 12 && idle && habits.idleDays !== null && habits.idleDays <= 3 && !sent.includes('plan')) {
    const [title, body] = pick<[string, string]>(
      [
        ['Good morning, keeper', 'Pick the one thing that matters today. Pip will time it.'],
        ['A fresh day on your land', 'One small session now makes the rest easier.'],
        ['What are we finishing today?', 'Write one task and take your first hexagon of the day.'],
      ],
      seed,
    );
    return { kind: 'plan', channel: 'game', title, body, data: { kind: 'plan' } };
  }
  if (localHour >= 20 && idle && habits.streak >= 1 && habits.idleDays === 1 && !sent.includes('lastcall')) {
    return {
      kind: 'lastcall',
      channel: 'streak',
      title: 'Last call for your flame',
      body: `Fifteen minutes saves your ${habits.streak}-day streak.`,
      data: { kind: 'lastcall' },
    };
  }
  const hour = Math.max(QUIET_BEFORE, Math.min(QUIET_FROM - 1, habits.usualHour ?? DEFAULT_HOUR));
  if (localHour < hour) return null;
  const note = (kind: string, channel: 'streak' | 'game', lines: [string, string][]) => {
    const [title, body] = pick(lines, seed);
    return { kind, channel, title, body, data: { kind } };
  };
  const { idleDays, streak, cutOff } = habits;
  if (idleDays === 1 && streak >= 2 && !sent.includes('streak')) {
    return note('streak', 'streak', [
      [`Your ${streak}-day flame is flickering`, 'One focus session keeps it lit. Even a short one.'],
      [`Day ${streak + 1} is waiting`, 'Your explorer packed the bags. Only you are missing.'],
      ['Pip is staring at the timer', `${streak} days in a row. Shall we make it ${streak + 1}?`],
    ]);
  }
  if (cutOff > 0 && idleDays !== 0 && !sent.includes('defend')) {
    return note('defend', 'game', [
      ['Your border is cut off', `${cutOff} hexagons will go wild unless you reconnect them.`],
      ['The wilds are creeping in', `${cutOff} of your hexagons have lost supply.`],
    ]);
  }
  if (!sent.includes('comeback') && [2, 3, 4, 7, 10, 14, 21, 30].includes(idleDays ?? 0)) {
    return note('comeback', 'game', [
      ['Your castle misses you', 'The torches are still lit. Twenty-five minutes is plenty.'],
      ['It has been quiet on your land', 'Come back, finish one thing and claim another hexagon.'],
      ['Pip kept your seat', 'Pick one small task and we will start together.'],
    ]);
  }
  if (idleDays === null && habits.accountAgeDays === 1) {
    return note('first', 'streak', [
      ['Your first flag is waiting', 'Finish one focus session to earn the supplies to plant it.'],
    ]);
  }
  return null;
}

export class Nudges {
  constructor(
    private readonly db: Db,
    private readonly push: Push,
    private readonly now: () => number = Date.now,
  ) {}

  async run() {
    const now = this.now();
    await this.db.query('DELETE FROM nudges WHERE at < $1', [now - 30 * DAY]);
    const due = await this.db.query<{ id: string; utc_offset: number; created_at: string }>(
      `SELECT a.id, a.utc_offset, a.created_at FROM accounts a
       WHERE a.nudges AND a.suspended_at IS NULL
         AND EXISTS (SELECT 1 FROM push_devices d WHERE d.account_id = a.id)
         AND NOT EXISTS (SELECT 1 FROM nudges n WHERE n.account_id = a.id AND n.at > $1)
         AND (SELECT count(*) FROM nudges n WHERE n.account_id = a.id AND n.at > $2) < $3
       ORDER BY random() LIMIT $4`,
      [now - GAP, now - 20 * HOUR, PER_DAY, BATCH],
    );
    let sent = 0;
    for (const account of due) {
      const offset = account.utc_offset * 60_000;
      const localHour = new Date(now + offset).getUTCHours();
      if (localHour < QUIET_BEFORE || localHour >= QUIET_FROM) continue;
      const habits = await this.habits(account.id, offset, Number(account.created_at));
      const earlier = await this.db.query<{ kind: string }>(
        'SELECT kind FROM nudges WHERE account_id = $1 AND at > $2',
        [account.id, now - 20 * HOUR],
      );
      const nudge = chooseNudge(
        habits,
        localHour,
        Math.floor((now + offset) / DAY),
        earlier.map((n) => n.kind),
      );
      if (!nudge) continue;
      const { kind, ...note } = nudge;
      // Recorded first, so a failure to send is not retried into a stream of messages.
      await this.db.query('INSERT INTO nudges VALUES ($1, $2, $3)', [account.id, kind, now]);
      await this.push.toAccount(account.id, { ...note, ttl: 6 * 3600 });
      sent++;
    }
    if (sent) log.info('nudges sent', { sent });
    return sent;
  }

  private async habits(accountId: string, offset: number, createdAt: number): Promise<Habits> {
    const now = this.now();
    const dayOf = (at: number) => Math.floor((at + offset) / DAY);
    const sessions = await this.db.query<{ started_at: string }>(
      `SELECT started_at FROM focus_sessions
       WHERE account_id = $1 AND focused > 0 AND started_at > $2 ORDER BY started_at DESC LIMIT 400`,
      [accountId, now - 60 * DAY],
    );
    const starts = sessions.map((s) => Number(s.started_at));
    const days = [...new Set(starts.map(dayOf))];
    let streak = 0;
    while (streak < days.length && days[streak] === (days[0] as number) - streak) streak++;
    const hours = new Map<number, number>();
    for (const at of starts) {
      const hour = new Date(at + offset).getUTCHours();
      hours.set(hour, (hours.get(hour) ?? 0) + 1);
    }
    const [cut] = await this.db.query<{ n: string }>(
      'SELECT count(*) AS n FROM cells WHERE owner_id = $1 AND cut_at IS NOT NULL',
      [accountId],
    );
    return {
      idleDays: days.length ? dayOf(now) - (days[0] as number) : null,
      streak,
      usualHour: [...hours].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null,
      cutOff: Number(cut?.n ?? 0),
      accountAgeDays: dayOf(now) - dayOf(createdAt),
    };
  }
}
