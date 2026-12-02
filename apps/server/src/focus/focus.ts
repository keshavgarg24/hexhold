import { randomBytes, randomInt } from 'node:crypto';
import {
  CHECK_WINDOW_MS,
  type FocusInsights,
  type FocusOverview,
  type FocusPeer,
  type FocusSession,
  type FocusStats,
  MAX_OPEN_TASKS,
  PUBLIC_ROOM_ID,
  type PresenceCheck,
  type ReviewVerdict,
  type ServerMessage,
  type SessionFlag,
  type Task,
  type Trust,
  dayKey,
  focusReward,
  hasEvidence,
  payShare,
  planChecks,
  regionOf,
  streaks,
  trustScore,
  verificationLevel,
} from '@hexhold/shared';
import { cellToLatLng, cellToParent } from 'h3-js';
import type { Db } from '../db/db';
import { HttpError } from '../http/errors';
import { log } from '../log';
import { csvCell } from '../rooms/admin';
import type { Rooms } from '../rooms/rooms';

const RECENT = 20;
const MARATHON_MINUTES = 10 * 60;
const BREAK_GAP_MS = 2 * 60_000;
const UNBROKEN_MINUTES = 4 * 60;
const REVIEW_WINDOW_MS = 7 * 86_400_000;
const HISTORY_DAYS = 182;
const HEAT_TTL_MS = 60_000;
/** Focus heat is only ever published for areas this large (about 150 km across). */
const HEAT_RESOLUTION = 2;

type Row = Record<string, any>;

interface Running {
  id: string;
  roomId: string;
  checks: PresenceCheck[];
  /** The latest check the player has been told about. */
  asked: number;
  startedAt: number;
  endsAt: number;
  goal: string;
  shareGoal: boolean;
}

const newId = () => randomBytes(9).toString('base64url');

const sessionOf = (r: Row): FocusSession => ({
  id: r.id,
  goal: r.goal,
  taskId: r.task_id,
  minutes: r.minutes,
  startedAt: Number(r.started_at),
  endsAt: Number(r.ends_at),
  finishedAt: r.finished_at === null ? null : Number(r.finished_at),
  status: r.status,
  reached: r.reached,
  focused: r.focused,
  supplies: r.supplies,
  xp: r.xp,
  roomId: r.room_id,
  verified: r.verified,
  level: r.level,
  // While running, how many checks are planned stays secret.
  checksAsked: r.status === 'running' ? 0 : (r.checks as PresenceCheck[]).length,
  checksAnswered: (r.checks as PresenceCheck[]).filter((c) => c.answeredAt !== null).length,
  checkDue: null,
  note: r.proof_note,
  link: r.proof_link,
  flags: r.flags,
  rating: r.rating,
  distractions: r.distractions,
});

const taskOf = (r: Row): Task => ({
  id: r.id,
  title: r.title,
  createdAt: Number(r.created_at),
  doneAt: r.done_at === null ? null : Number(r.done_at),
  focusMinutes: r.focus_minutes,
  estimate: r.estimate,
  plannedDay: r.planned_day,
});

export class Focus {
  /** Running sessions, in memory because every move and room list consults them. */
  private readonly running = new Map<string, Running>();
  private heatCache: { at: number; points: [number, number, number][] } | null = null;

  constructor(
    private readonly db: Db,
    private readonly rooms: Rooms,
    private readonly notify: (accountId: string, message: ServerMessage) => void = () => {},
    private readonly now: () => number = Date.now,
    private readonly random: () => number = () => randomInt(1_000_000) / 1_000_000,
  ) {}

  async load() {
    for (const r of await this.db.query<Row>("SELECT * FROM focus_sessions WHERE status = 'running'")) {
      this.running.set(r.account_id, {
        id: r.id,
        checks: r.checks,
        // A check missed while the server was restarting is asked again.
        asked: -1,
        roomId: r.room_id,
        startedAt: Number(r.started_at),
        endsAt: Number(r.ends_at),
        goal: r.goal,
        shareGoal: r.share_goal,
      });
    }
  }

  /** Drops a running timer without rewarding it, for an account that is going away. */
  forget(accountId: string) {
    this.running.delete(accountId);
    this.heatCache = null;
  }

  focusingUntil(accountId: string): number | null {
    const session = this.running.get(accountId);
    return session && this.now() < session.endsAt ? session.endsAt : null;
  }

  /** True while the timer runs. Once it ends the map opens again, even before checking in. */
  isFocusing = (accountId: string) => {
    const session = this.running.get(accountId);
    return !!session && this.now() < session.endsAt;
  };

  async start(
    accountId: string,
    input: { minutes: number; goal: string; taskId: string | null; shareGoal: boolean; roomId: string },
    utcOffset: number,
    sprintId: string | null = null,
  ): Promise<FocusSession> {
    if (!(await this.rooms.isMember(input.roomId, accountId)))
      throw new HttpError(403, 'Join that room first.');
    if (input.taskId) {
      const own = await this.db.query('SELECT 1 FROM tasks WHERE id = $1 AND account_id = $2', [
        input.taskId,
        accountId,
      ]);
      if (!own.length) throw new HttpError(404, 'That task no longer exists.');
    }
    if (this.running.has(accountId)) throw new HttpError(409, 'A focus session is already running.');
    const startedAt = this.now();
    const endsAt = startedAt + input.minutes * 60_000;
    const id = newId();
    const checks: PresenceCheck[] = planChecks(input.minutes, this.random).map((offset) => ({
      due: startedAt + offset,
      answeredAt: null,
    }));
    // Reserved before the insert so two quick requests cannot both start one.
    this.running.set(accountId, {
      id,
      checks,
      asked: -1,
      roomId: input.roomId,
      startedAt,
      endsAt,
      goal: input.goal,
      shareGoal: input.shareGoal,
    });
    try {
      const [row] = await this.db.query<Row>(
        `INSERT INTO focus_sessions
           (id, account_id, room_id, task_id, goal, share_goal, minutes, started_at, ends_at, status, sprint_id, checks)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 'running', $10, $11) RETURNING *`,
        [
          id,
          accountId,
          input.roomId,
          input.taskId,
          input.goal,
          input.shareGoal,
          input.minutes,
          startedAt,
          endsAt,
          sprintId,
          JSON.stringify(checks),
        ],
      );
      await this.db.query('UPDATE accounts SET utc_offset = $2 WHERE id = $1', [accountId, utcOffset]);
      void this.announce(input.roomId);
      return sessionOf(row as Row);
    } catch (error) {
      this.running.delete(accountId);
      throw error;
    }
  }

  /** The check waiting for an answer right now, if any. */
  private openCheck(session: Running, now: number): number {
    return session.checks.findIndex(
      (c) => c.answeredAt === null && c.due <= now && now < c.due + CHECK_WINDOW_MS,
    );
  }

  /** Tells players about checks as they fall due. Called every few seconds. */
  tick() {
    const now = this.now();
    for (const [accountId, session] of this.running) {
      const index = this.openCheck(session, now);
      if (index < 0 || index === session.asked) continue;
      session.asked = index;
      this.notify(accountId, {
        type: 'checkin',
        expiresAt: (session.checks[index] as PresenceCheck).due + CHECK_WINDOW_MS,
      });
    }
  }

  /** "I am here." Only counts while a check is open, so answering early or often does nothing. */
  async checkIn(accountId: string): Promise<{ accepted: boolean }> {
    const session = this.running.get(accountId);
    const now = this.now();
    const index = session ? this.openCheck(session, now) : -1;
    if (!session || index < 0) return { accepted: false };
    (session.checks[index] as PresenceCheck).answeredAt = now;
    await this.db.query('UPDATE focus_sessions SET checks = $2 WHERE id = $1', [
      session.id,
      JSON.stringify(session.checks),
    ]);
    return { accepted: true };
  }

  /** Noting a distraction takes one press and helps the weekly review. */
  async distraction(accountId: string): Promise<{ distractions: number }> {
    const [row] = await this.db.query<Row>(
      `UPDATE focus_sessions SET distractions = LEAST(distractions + 1, 99)
       WHERE account_id = $1 AND status = 'running' RETURNING distractions`,
      [accountId],
    );
    if (!row) throw new HttpError(409, 'No focus session is running.');
    return { distractions: row.distractions };
  }

  /** Patterns that real work rarely produces. They lower trust; they do not accuse anyone. */
  private async flagsFor(
    accountId: string,
    startedAt: number,
    focused: number,
    asked: number,
    answered: number,
  ): Promise<SessionFlag[]> {
    const flags: SessionFlag[] = [];
    if (asked >= 2 && answered === 0) flags.push('missed_checks');
    const recent = await this.db.query<Row>(
      `SELECT started_at, finished_at, focused FROM focus_sessions
       WHERE account_id = $1 AND finished_at > $2 AND focused > 0 ORDER BY finished_at DESC`,
      [accountId, this.now() - 86_400_000],
    );
    if (recent.reduce((sum, r) => sum + r.focused, focused) > MARATHON_MINUTES) flags.push('marathon');
    let chain = focused;
    let from = startedAt;
    for (const earlier of recent) {
      if (from - Number(earlier.finished_at) > BREAK_GAP_MS) break;
      chain += earlier.focused;
      from = Number(earlier.started_at);
    }
    if (chain > UNBROKEN_MINUTES) flags.push('no_breaks');
    return flags;
  }

  async finish(
    accountId: string,
    input: { reached: 'yes' | 'partly' | 'no'; note?: string; link?: string; rating?: number | null },
  ): Promise<FocusSession> {
    const { reached, note = '', link = '', rating = null } = input;
    const active = this.running.get(accountId);
    if (!active) throw new HttpError(409, 'No focus session is running.');
    // Pressing finish while a check is open is itself proof of being there.
    await this.checkIn(accountId);
    // Taken out first, so a double click cannot be rewarded twice.
    if (!this.running.delete(accountId)) throw new HttpError(409, 'No focus session is running.');
    try {
      const [row] = await this.db.query<Row>(
        "SELECT f.*, a.utc_offset FROM focus_sessions f JOIN accounts a ON a.id = f.account_id WHERE account_id = $1 AND status = 'running'",
        [accountId],
      );
      if (!row) throw new HttpError(409, 'No focus session is running.');
      const now = this.now();
      const offset = row.utc_offset as number;
      const today = dayKey(now, offset);
      const dayStart = Date.parse(`${today}T00:00:00Z`) - offset * 60_000;
      const [sum] = await this.db.query<{ total: string | null }>(
        'SELECT sum(focused) AS total FROM focus_sessions WHERE account_id = $1 AND finished_at >= $2',
        [accountId, dayStart],
      );
      const engine = await this.rooms.engine(row.room_id);
      const member = engine?.world.hasPlayer(accountId);
      const full = focusReward(
        row.minutes,
        (now - Number(row.started_at)) / 60_000,
        Number(sum?.total ?? 0),
        engine && member ? engine.rules.suppliesPerFocusMinute : 0,
      );
      // Only checks that had fallen due before the session ended count, answered or not.
      const due = active.checks.filter((c) => c.answeredAt !== null || c.due <= Math.min(now, active.endsAt));
      const answered = due.filter((c) => c.answeredAt !== null).length;
      const share = payShare(
        engine?.record.verification ?? 'checked',
        due.length,
        answered,
        hasEvidence(note, link),
      );
      const reward = {
        ...full,
        supplies: Math.floor(full.supplies * share),
        xp: Math.floor(full.xp * share),
      };
      const verified = due.length ? Math.floor(full.focused * (answered / due.length)) : 0;
      const level = full.focused ? verificationLevel(due.length, answered) : 'self';
      const flags = full.focused
        ? await this.flagsFor(accountId, Number(row.started_at), full.focused, due.length, answered)
        : [];
      const [saved] = await this.db.query<Row>(
        `UPDATE focus_sessions SET finished_at = $2, status = $3, reached = $4, focused = $5, supplies = $6, xp = $7,
           checks = $8, verified = $9, level = $10, proof_note = $11, proof_link = $12, flags = $13, rating = $14
         WHERE id = $1 RETURNING *`,
        [
          row.id,
          now,
          reward.status,
          reached,
          reward.focused,
          reward.supplies,
          reward.xp,
          JSON.stringify(due),
          verified,
          level,
          note,
          link,
          JSON.stringify(flags),
          rating,
        ],
      );
      if (row.task_id && reward.focused) {
        await this.db.query('UPDATE tasks SET focus_minutes = focus_minutes + $2 WHERE id = $1', [
          row.task_id,
          reward.focused,
        ]);
      }
      if (engine && member) {
        engine.world.grant(accountId, reward.supplies, engine.record.id === PUBLIC_ROOM_ID ? reward.xp : 0);
        engine.hub.sendSelf(accountId);
      }
      // Experience always counts towards the profile, whichever room the supplies went to.
      if (row.room_id !== PUBLIC_ROOM_ID) {
        this.rooms.publicWorld.world.grant(accountId, 0, reward.xp);
        this.rooms.publicWorld.hub.sendSelf(accountId);
      }
      this.heatCache = null;
      if (row.sprint_id) this.rooms.peek(row.room_id)?.hub.broadcast({ type: 'sprint' });
      void this.announce(row.room_id);
      return sessionOf(saved as Row);
    } catch (error) {
      this.running.set(accountId, active);
      throw error;
    }
  }

  /** Someone who shared a room and a session vouches for it, or says they doubt it. */
  async review(accountId: string, sessionId: string, verdict: ReviewVerdict, note: string) {
    const [row] = await this.db.query<Row>('SELECT * FROM focus_sessions WHERE id = $1', [sessionId]);
    // Only work its owner chose to show can be reviewed.
    const visible =
      row &&
      row.finished_at !== null &&
      row.share_goal &&
      row.room_id !== PUBLIC_ROOM_ID &&
      (await this.rooms.isMember(row.room_id, accountId));
    if (!visible) throw new HttpError(404, 'That session cannot be reviewed.');
    if (row.account_id === accountId) throw new HttpError(400, 'You cannot review your own session.');
    if (this.now() - Number(row.finished_at) > REVIEW_WINDOW_MS) {
      throw new HttpError(409, 'Reviews close a week after the session.');
    }
    await this.db.query(
      `INSERT INTO focus_reviews VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (session_id, reviewer_id) DO UPDATE SET verdict = $3, note = $4, at = $5`,
      [sessionId, accountId, verdict, note, this.now()],
    );
    this.rooms.peek(row.room_id)?.hub.broadcast({ type: 'sprint' });
  }

  /** How much of someone's record over the last 30 days others can lean on. */
  async trust(accountId: string): Promise<Trust> {
    const since = this.now() - 30 * 86_400_000;
    const sessions = await this.db.query<Row>(
      'SELECT checks, proof_note, proof_link, flags FROM focus_sessions WHERE account_id = $1 AND finished_at > $2 AND focused > 0',
      [accountId, since],
    );
    const reviews = await this.db.query<Row>(
      `SELECT v.verdict, count(*) AS n FROM focus_reviews v JOIN focus_sessions f ON f.id = v.session_id
       WHERE f.account_id = $1 AND f.finished_at > $2 GROUP BY v.verdict`,
      [accountId, since],
    );
    const count = (verdict: string) => Number(reviews.find((r) => r.verdict === verdict)?.n ?? 0);
    const checks = sessions.flatMap((s) => s.checks as PresenceCheck[]);
    return trustScore({
      sessions: sessions.length,
      checksAsked: checks.length,
      checksAnswered: checks.filter((c) => c.answeredAt !== null).length,
      withEvidence: sessions.filter((s) => hasEvidence(s.proof_note, s.proof_link)).length,
      vouches: count('vouch'),
      questions: count('question'),
      flags: sessions.filter((s) => (s.flags as string[]).length > 0).length,
    });
  }

  /** Patterns in someone's own focus over 90 days, for them alone. */
  async insights(accountId: string, utcOffset: number): Promise<FocusInsights> {
    const rows = await this.db.query<Row>(
      `SELECT * FROM focus_sessions WHERE account_id = $1 AND status <> 'running' AND started_at > $2`,
      [accountId, this.now() - 90 * 86_400_000],
    );
    const byHour = new Array<number>(24).fill(0);
    const byWeekday = new Array<number>(7).fill(0);
    let focused = 0;
    let verified = 0;
    let distractions = 0;
    let asked = 0;
    let answered = 0;
    for (const r of rows) {
      const local = new Date(Number(r.started_at) + utcOffset * 60_000);
      byHour[local.getUTCHours()] = (byHour[local.getUTCHours()] as number) + r.focused;
      byWeekday[local.getUTCDay()] = (byWeekday[local.getUTCDay()] as number) + r.focused;
      focused += r.focused;
      verified += r.verified;
      distractions += r.distractions;
      const checks = r.checks as PresenceCheck[];
      asked += checks.length;
      answered += checks.filter((c) => c.answeredAt !== null).length;
    }
    const share = (part: number, whole: number) => (whole ? part / whole : 0);
    const rated = rows.filter((r) => r.rating !== null);
    const most = Math.max(...byHour);
    return {
      byHour,
      byWeekday,
      sessions: rows.length,
      finishedShare: share(rows.filter((r) => r.status === 'completed').length, rows.length),
      goalsReachedShare: share(rows.filter((r) => r.reached === 'yes').length, rows.length),
      averageMinutes: Math.round(share(focused, rows.length)),
      distractionsPerHour: Math.round(share(distractions, focused / 60) * 10) / 10,
      checksAnsweredShare: asked ? answered / asked : null,
      verifiedShare: share(verified, focused),
      averageRating: rated.length
        ? Math.round((rated.reduce((sum, r) => sum + r.rating, 0) / rated.length) * 10) / 10
        : null,
      bestHour: most > 0 ? byHour.indexOf(most) : null,
    };
  }

  /** Your own history as a spreadsheet. */
  async exportCsv(accountId: string): Promise<string> {
    const rows = await this.db.query<Row>(
      'SELECT * FROM focus_sessions WHERE account_id = $1 ORDER BY started_at DESC LIMIT 5000',
      [accountId],
    );
    const lines = rows.map((r) =>
      [
        new Date(Number(r.started_at)).toISOString(),
        r.goal,
        r.minutes,
        r.focused,
        r.verified,
        r.status,
        r.reached ?? '',
        r.distractions,
        r.rating ?? '',
        r.proof_note,
        r.proof_link,
      ]
        .map(csvCell)
        .join(','),
    );
    return [
      'started_utc,goal,planned_minutes,focused_minutes,verified_minutes,status,goal_reached,distractions,rating,note,link',
      ...lines,
    ].join('\r\n');
  }

  async overview(accountId: string, utcOffset: number): Promise<FocusOverview> {
    const sessions = await this.db.query<Row>(
      'SELECT * FROM focus_sessions WHERE account_id = $1 ORDER BY started_at DESC LIMIT $2',
      [accountId, RECENT + 1],
    );
    const current = sessions.find((s) => s.status === 'running');
    const active = this.running.get(accountId);
    const open = active ? this.openCheck(active, this.now()) : -1;
    const checkDue =
      open >= 0 ? { expiresAt: (active?.checks[open] as PresenceCheck).due + CHECK_WINDOW_MS } : null;
    const tasks = await this.db.query<Row>(
      `SELECT * FROM tasks WHERE account_id = $1 AND (done_at IS NULL OR done_at > $2)
       ORDER BY done_at IS NOT NULL, created_at LIMIT 200`,
      [accountId, this.now() - 86_400_000],
    );
    return {
      current: current ? { ...sessionOf(current), checkDue } : null,
      recent: sessions
        .filter((s) => s.status !== 'running')
        .slice(0, RECENT)
        .map(sessionOf),
      tasks: tasks.map(taskOf),
      stats: await this.stats(accountId, utcOffset),
    };
  }

  async stats(accountId: string, utcOffset: number): Promise<FocusStats> {
    const rows = await this.db.query<Row>(
      'SELECT finished_at, focused FROM focus_sessions WHERE account_id = $1 AND focused > 0 ORDER BY finished_at',
      [accountId],
    );
    const [account] = await this.db.query<Row>('SELECT daily_goal, weekly_goal FROM accounts WHERE id = $1', [
      accountId,
    ]);
    const days = new Map<string, number>();
    for (const r of rows) {
      const day = dayKey(Number(r.finished_at), utcOffset);
      days.set(day, (days.get(day) ?? 0) + r.focused);
    }
    const today = dayKey(this.now(), utcOffset);
    const since = (count: number) => dayKey(this.now() - (count - 1) * 86_400_000, utcOffset);
    const run = streaks(new Set(days.keys()), today);
    const sum = (from: string) =>
      [...days].reduce((total, [day, minutes]) => (day >= from ? total + minutes : total), 0);
    return {
      streak: run.current,
      bestStreak: run.best,
      todayMinutes: days.get(today) ?? 0,
      weekMinutes: sum(since(7)),
      totalMinutes: sum(''),
      sessions: rows.length,
      dailyGoal: account?.daily_goal ?? 50,
      weeklyGoal: account?.weekly_goal ?? 0,
      trust: await this.trust(accountId),
      days: [...days].filter(([day]) => day >= since(HISTORY_DAYS)).sort(),
    };
  }

  async setGoals(accountId: string, goals: { dailyMinutes?: number; weeklyMinutes?: number }) {
    await this.db.query(
      'UPDATE accounts SET daily_goal = COALESCE($2, daily_goal), weekly_goal = COALESCE($3, weekly_goal) WHERE id = $1',
      [accountId, goals.dailyMinutes ?? null, goals.weeklyMinutes ?? null],
    );
  }

  async addTask(
    accountId: string,
    { title, estimate = 0, plannedDay = '' }: { title: string; estimate?: number; plannedDay?: string },
  ): Promise<Task> {
    const [open] = await this.db.query<{ n: string }>(
      'SELECT count(*) AS n FROM tasks WHERE account_id = $1 AND done_at IS NULL',
      [accountId],
    );
    if (Number(open?.n) >= MAX_OPEN_TASKS) throw new HttpError(409, 'Finish or delete some tasks first.');
    const [row] = await this.db.query<Row>(
      'INSERT INTO tasks (id, account_id, title, created_at, estimate, planned_day) VALUES ($1, $2, $3, $4, $5, $6) RETURNING *',
      [newId(), accountId, title, this.now(), estimate, plannedDay],
    );
    return taskOf(row as Row);
  }

  async updateTask(
    accountId: string,
    id: string,
    change: { title?: string; done?: boolean; estimate?: number; plannedDay?: string },
  ): Promise<Task> {
    const [row] = await this.db.query<Row>(
      `UPDATE tasks SET title = COALESCE($3, title),
         estimate = COALESCE($6, estimate), planned_day = COALESCE($7, planned_day),
         done_at = CASE WHEN $4::boolean IS NULL THEN done_at WHEN $4::boolean THEN $5::bigint ELSE NULL END
       WHERE id = $1 AND account_id = $2 RETURNING *`,
      [
        id,
        accountId,
        change.title ?? null,
        change.done ?? null,
        this.now(),
        change.estimate ?? null,
        change.plannedDay ?? null,
      ],
    );
    if (!row) throw new HttpError(404, 'That task no longer exists.');
    return taskOf(row);
  }

  async deleteTask(accountId: string, id: string) {
    await this.db.query('DELETE FROM tasks WHERE id = $1 AND account_id = $2', [id, accountId]);
  }

  /** Who in this room is focusing right now. */
  async peers(roomId: string): Promise<FocusPeer[]> {
    const now = this.now();
    const engine = this.rooms.peek(roomId);
    if (!engine) return [];
    // A session counts for the room it was started in.
    const active = [...this.running].filter(
      ([id, s]) => s.roomId === roomId && s.endsAt > now && engine.world.hasPlayer(id),
    );
    return active
      .sort((a, b) => a[1].endsAt - b[1].endsAt)
      .slice(0, 100)
      .map(([id, s]) => {
        const view = engine.world.view(id);
        return {
          gameId: view.gameId,
          name: view.name,
          color: view.color,
          avatar: view.avatar,
          goal: s.shareGoal ? s.goal : null,
          endsAt: s.endsAt,
        };
      });
  }

  async announce(roomId: string) {
    try {
      const engine = this.rooms.peek(roomId);
      engine?.hub.broadcast({ type: 'focus', peers: await this.peers(roomId) });
    } catch (error) {
      log.error('could not announce focus', { error: (error as Error).message });
    }
  }

  /** Where in the world people have focused this week, blurred to large areas: [lat, lng, minutes]. */
  async heat(): Promise<[number, number, number][]> {
    if (this.heatCache && this.now() - this.heatCache.at < HEAT_TTL_MS) return this.heatCache.points;
    const rows = await this.db.query<Row>(
      `SELECT p.capital, sum(f.focused) AS minutes FROM focus_sessions f
       JOIN players p ON p.id = f.account_id AND p.room_id = $1
       WHERE f.focused > 0 AND f.finished_at > $2 AND p.capital IS NOT NULL GROUP BY p.capital`,
      [PUBLIC_ROOM_ID, this.now() - 7 * 86_400_000],
    );
    const areas = new Map<string, number>();
    for (const r of rows) {
      const area = cellToParent(regionOf(r.capital), HEAT_RESOLUTION);
      areas.set(area, (areas.get(area) ?? 0) + Number(r.minutes));
    }
    const points = [...areas].map(([area, minutes]): [number, number, number] => {
      const [lat, lng] = cellToLatLng(area);
      return [Math.round(lat * 10) / 10, Math.round(lng * 10) / 10, minutes];
    });
    this.heatCache = { at: this.now(), points };
    return points;
  }
}
