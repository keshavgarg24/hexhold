import { randomBytes } from 'node:crypto';
import {
  FOCUS_MIN_MINUTES,
  type FocusSession,
  PUBLIC_ROOM_ID,
  type Sprint,
  type SprintBoard,
} from '@hexhold/shared';
import type { Db } from '../db/db';
import { HttpError } from '../http/errors';
import type { Rooms } from '../rooms/rooms';
import type { Focus } from './focus';

const PAST_SHOWN = 8;
/** A repeating sprint still starts if the server was away at the exact minute. */
const SCHEDULE_GRACE_MINUTES = 5;

type Row = Record<string, any>;

/**
 * One shared timer for a room: a team's coding sprint, a study block or a lesson. Each person who
 * joins states a goal; the board shows who is on what, and ends as a report.
 */
export class Sprints {
  /** Rooms where a sprint is being created, so two hosts cannot start at once. */
  private readonly starting = new Set<string>();

  /** Told when someone starts a block by hand, so absent members can be asked along. */
  onStarted: (roomId: string, hostId: string, minutes: number) => void = () => {};

  constructor(
    private readonly db: Db,
    private readonly rooms: Rooms,
    private readonly focus: Focus,
    private readonly now: () => number = Date.now,
  ) {}

  private async requireMember(roomId: string, accountId: string) {
    // The public world has too many people for one shared timer.
    if (roomId === PUBLIC_ROOM_ID)
      throw new HttpError(400, 'Sprints happen in rooms. Create one for your group.');
    if (!(await this.rooms.isMember(roomId, accountId)))
      throw new HttpError(404, 'That room no longer exists.');
  }

  private async running(roomId: string): Promise<Row | undefined> {
    const [row] = await this.db.query<Row>(
      'SELECT * FROM sprints WHERE room_id = $1 AND ends_at > $2 ORDER BY started_at DESC LIMIT 1',
      [roomId, this.now()],
    );
    return row;
  }

  async board(accountId: string, roomId: string): Promise<SprintBoard> {
    await this.requireMember(roomId, accountId);
    const rows = await this.db.query<Row>(
      `SELECT s.*, a.game_id AS host_game_id, a.name AS host_name FROM sprints s JOIN accounts a ON a.id = s.host_id
       WHERE s.room_id = $1 ORDER BY s.started_at DESC LIMIT $2`,
      [roomId, PAST_SHOWN + 1],
    );
    if (!rows.length) return { current: null, past: [] };
    const members = await this.db.query<Row>(
      `SELECT f.id AS session_id, f.sprint_id, f.goal, f.status, f.reached, f.focused, f.verified, f.level,
         f.proof_note, f.proof_link, f.flags,
         (SELECT count(*) FROM focus_reviews v WHERE v.session_id = f.id AND v.verdict = 'vouch') AS vouches,
         (SELECT count(*) FROM focus_reviews v WHERE v.session_id = f.id AND v.verdict = 'question') AS questions,
         (SELECT v.verdict FROM focus_reviews v WHERE v.session_id = f.id AND v.reviewer_id = $2) AS my_review,
         a.game_id, a.name, a.color, a.avatar
       FROM focus_sessions f JOIN accounts a ON a.id = f.account_id
       WHERE f.sprint_id IN (SELECT json_array_elements_text($1)) ORDER BY f.started_at`,
      [JSON.stringify(rows.map((r) => r.id)), accountId],
    );
    const record = await this.rooms.find(roomId);
    const sprints = rows.map((r): Sprint => {
      // Someone who stopped and rejoined appears once, as their latest attempt.
      const latest = new Map<string, Row>();
      for (const m of members) if (m.sprint_id === r.id) latest.set(m.game_id, m);
      return {
        id: r.id,
        title: r.title,
        minutes: r.minutes,
        startedAt: Number(r.started_at),
        endsAt: Number(r.ends_at),
        host: { gameId: r.host_game_id, name: r.host_name },
        canEnd: r.host_id === accountId || record?.ownerId === accountId,
        members: [...latest.values()].map((m) => ({
          gameId: m.game_id,
          name: m.name,
          color: m.color,
          avatar: m.avatar,
          goal: m.goal,
          status: m.status,
          reached: m.reached,
          focused: m.focused,
          sessionId: m.session_id,
          verified: m.verified,
          level: m.level,
          note: m.proof_note,
          link: m.proof_link,
          flags: m.flags,
          vouches: Number(m.vouches),
          questions: Number(m.questions),
          myReview: m.my_review ?? null,
        })),
      };
    });
    const current = sprints.find((s) => s.endsAt > this.now()) ?? null;
    return { current, past: sprints.filter((s) => s !== current).slice(0, PAST_SHOWN) };
  }

  async start(
    accountId: string,
    roomId: string,
    input: { title: string; minutes: number },
  ): Promise<SprintBoard> {
    await this.requireMember(roomId, accountId);
    if (this.starting.has(roomId)) throw new HttpError(409, 'Someone is starting one right now.');
    this.starting.add(roomId);
    try {
      if (await this.running(roomId))
        throw new HttpError(409, 'One is already running here. Join it instead.');
      const startedAt = this.now();
      await this.db.query(
        'INSERT INTO sprints (id, room_id, host_id, title, minutes, started_at, ends_at) VALUES ($1, $2, $3, $4, $5, $6, $7)',
        [
          randomBytes(9).toString('base64url'),
          roomId,
          accountId,
          input.title,
          input.minutes,
          startedAt,
          startedAt + input.minutes * 60_000,
        ],
      );
    } finally {
      this.starting.delete(roomId);
    }
    this.announce(roomId);
    this.onStarted(roomId, accountId, input.minutes);
    return this.board(accountId, roomId);
  }

  /** Joining starts a focus session for whatever whole minutes are left, with the goal on show. */
  async join(
    accountId: string,
    roomId: string,
    input: { goal: string; taskId: string | null },
    utcOffset: number,
  ): Promise<FocusSession> {
    await this.requireMember(roomId, accountId);
    const sprint = await this.running(roomId);
    if (!sprint) throw new HttpError(409, 'Nothing is running right now.');
    // A few seconds' grace, so joining right at the start still gets the full length.
    const minutes = Math.floor((Number(sprint.ends_at) - this.now() + 15_000) / 60_000);
    if (minutes < FOCUS_MIN_MINUTES) throw new HttpError(409, 'It is almost over. Join the next one.');
    const session = await this.focus.start(
      accountId,
      { minutes, goal: input.goal, taskId: input.taskId, shareGoal: true, roomId },
      utcOffset,
      sprint.id,
    );
    this.announce(roomId);
    return session;
  }

  /** Starts any repeating sprint whose time has come. Safe to call as often as liked. */
  async runSchedules(): Promise<number> {
    const now = new Date(this.now());
    const today = now.toISOString().slice(0, 10);
    const minute = now.getUTCHours() * 60 + now.getUTCMinutes();
    const due = await this.db.query<Row>(
      `SELECT s.* FROM room_schedules s JOIN rooms r ON r.id = s.room_id
       WHERE NOT r.archived AND (s.weekdays & $1) <> 0 AND s.last_run_day <> $2
         AND s.minute_of_day <= $3 AND s.minute_of_day > $3 - $4`,
      [1 << now.getUTCDay(), today, minute, SCHEDULE_GRACE_MINUTES],
    );
    let started = 0;
    for (const schedule of due) {
      // Marked first, so a slow start can never run the same day twice.
      await this.db.query('UPDATE room_schedules SET last_run_day = $2 WHERE id = $1', [schedule.id, today]);
      if (await this.running(schedule.room_id)) continue;
      const at = this.now();
      await this.db.query(
        'INSERT INTO sprints (id, room_id, host_id, title, minutes, started_at, ends_at) VALUES ($1, $2, $3, $4, $5, $6, $7)',
        [
          randomBytes(9).toString('base64url'),
          schedule.room_id,
          schedule.created_by,
          schedule.title,
          schedule.minutes,
          at,
          at + schedule.minutes * 60_000,
        ],
      );
      this.announce(schedule.room_id);
      started++;
    }
    return started;
  }

  async end(accountId: string, roomId: string): Promise<SprintBoard> {
    await this.requireMember(roomId, accountId);
    const sprint = await this.running(roomId);
    if (!sprint) throw new HttpError(409, 'Nothing is running right now.');
    const record = await this.rooms.find(roomId);
    if (sprint.host_id !== accountId && record?.ownerId !== accountId) {
      throw new HttpError(403, 'Only whoever started it, or the room owner, can end it.');
    }
    await this.db.query('UPDATE sprints SET ends_at = $2 WHERE id = $1', [sprint.id, this.now()]);
    this.announce(roomId);
    return this.board(accountId, roomId);
  }

  announce(roomId: string) {
    this.rooms.peek(roomId)?.hub.broadcast({ type: 'sprint' });
  }
}
