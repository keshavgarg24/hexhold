import { randomBytes } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import {
  MAX_ROOMS_PER_OWNER,
  MAX_SCHEDULES,
  type MemberAction,
  PUBLIC_ROOM_ID,
  type RoomAdmin,
  type RoomMember,
  type RoomSettings,
  type ScheduleInput,
  levelFor,
  parseGameId,
} from '@hexhold/shared';
import type { Db } from '../db/db';
import { HttpError } from '../http/errors';
import type { Gateway } from '../realtime/gateway';
import { type RoomRecord, type Rooms, newInviteCode } from './rooms';

type Row = Record<string, any>;
type Role = 'owner' | 'moderator';

const WEEK_MS = 7 * 86_400_000;
const EXPORT_DAYS = 90;
const EXPORT_LIMIT = 5000;
/** Settings a moderator may change; the rest belong to the owner. */
const MODERATOR_SETTINGS = new Set(['announcement', 'chatLocked', 'slowSeconds', 'blockedWords']);

/** A spreadsheet treats a leading =, +, - or @ as a formula, so such text is defused. */
export const csvCell = (value: string | number) => {
  const text = String(value);
  const safe = /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
  return `"${safe.replaceAll('"', '""')}"`;
};

/** Everything the people running a room can do after creating it. */
export class RoomAdministration {
  constructor(
    private readonly db: Db,
    private readonly rooms: Rooms,
    private readonly gateway: Gateway,
    private readonly forgetChat: (roomId: string) => Promise<void>,
    private readonly now: () => number = Date.now,
  ) {}

  private async require(actorId: string, roomId: string, need: Role = 'moderator') {
    const record = roomId === PUBLIC_ROOM_ID ? null : await this.rooms.find(roomId);
    const role = record ? await this.rooms.roleOf(record, actorId) : null;
    // The same answer whether the room is missing or simply not theirs to run.
    if (!record || !role) throw new HttpError(404, 'You do not run a room with that ID.');
    if (need === 'owner' && role !== 'owner') throw new HttpError(403, 'Only the owner can do that.');
    return { record, role };
  }

  async view(actorId: string, roomId: string): Promise<RoomAdmin> {
    const { record } = await this.require(actorId, roomId);
    const since = this.now() - WEEK_MS;
    const rows = await this.db.query<Row>(
      `SELECT a.id, a.game_id, a.name, a.color, a.avatar, p.last_seen,
         (md.account_id IS NOT NULL) AS moderator, mu.until AS muted_until,
         COALESCE(f.minutes, 0) AS week_minutes, COALESCE(f.verified, 0) AS verified_minutes
       FROM players p JOIN accounts a ON a.id = p.id
       LEFT JOIN room_moderators md ON md.room_id = p.room_id AND md.account_id = p.id
       LEFT JOIN room_mutes mu ON mu.room_id = p.room_id AND mu.account_id = p.id AND mu.until > $3
       LEFT JOIN (SELECT account_id, sum(focused) AS minutes, sum(verified) AS verified FROM focus_sessions
                  WHERE room_id = $1 AND finished_at > $2 GROUP BY account_id) f ON f.account_id = p.id
       WHERE p.room_id = $1 ORDER BY week_minutes DESC, a.name LIMIT 500`,
      [roomId, since, this.now()],
    );
    const members = rows.map(
      (r): RoomMember => ({
        gameId: r.game_id,
        name: r.name,
        color: r.color,
        avatar: r.avatar,
        role: r.id === record.ownerId ? 'owner' : r.moderator ? 'moderator' : 'member',
        online: this.gateway.isOnline(r.id),
        lastSeen: Number(r.last_seen),
        weekMinutes: Number(r.week_minutes),
        verifiedMinutes: Number(r.verified_minutes),
        mutedUntil: r.muted_until === null ? null : Number(r.muted_until),
      }),
    );
    const banned = await this.db.query<Row>(
      `SELECT a.game_id, a.name, b.reason, b.at FROM room_bans b JOIN accounts a ON a.id = b.account_id
       WHERE b.room_id = $1 ORDER BY b.at DESC LIMIT 200`,
      [roomId],
    );
    const requests = await this.db.query<Row>(
      `SELECT a.game_id, a.name, a.color, q.note, q.at FROM room_requests q JOIN accounts a ON a.id = q.account_id
       WHERE q.room_id = $1 ORDER BY q.at LIMIT 200`,
      [roomId],
    );
    const audit = await this.db.query<Row>(
      `SELECT l.at, l.action, l.detail, a.name FROM room_audit l LEFT JOIN accounts a ON a.id = l.actor_id
       WHERE l.room_id = $1 ORDER BY l.id DESC LIMIT 80`,
      [roomId],
    );
    const schedules = await this.db.query<Row>(
      'SELECT * FROM room_schedules WHERE room_id = $1 ORDER BY minute_of_day',
      [roomId],
    );
    const reports = await this.db.query<Row>(
      `SELECT m.id, a.name, m.body, count(*) AS n FROM chat_reports r
       JOIN chat_messages m ON m.id = r.message_id JOIN accounts a ON a.id = m.author_id
       WHERE (m.channel = 'room:' || $1 OR m.channel LIKE 'team:' || $1 || ':%') AND NOT m.removed
       GROUP BY m.id, a.name, m.body ORDER BY n DESC, m.id DESC LIMIT 50`,
      [roomId],
    );
    return {
      room: await this.rooms.summary(roomId, actorId),
      settings: {
        chatLocked: record.chatLocked,
        slowSeconds: record.slowSeconds,
        linksAllowed: record.linksAllowed,
        blockedWords: record.blockedWords,
      },
      members,
      banned: banned.map((r) => ({ gameId: r.game_id, name: r.name, reason: r.reason, at: Number(r.at) })),
      requests: requests.map((r) => ({
        gameId: r.game_id,
        name: r.name,
        color: r.color,
        note: r.note,
        at: Number(r.at),
      })),
      audit: audit.map((r) => ({
        at: Number(r.at),
        actor: r.name ?? 'Someone who left',
        action: r.action,
        detail: r.detail,
      })),
      schedules: schedules.map((r) => ({
        id: r.id,
        title: r.title,
        minutes: r.minutes,
        weekdays: r.weekdays,
        minuteOfDay: r.minute_of_day,
      })),
      reports: reports.map((r) => ({
        messageId: Number(r.id),
        author: r.name,
        body: r.body,
        count: Number(r.n),
      })),
    };
  }

  async update(actorId: string, roomId: string, settings: RoomSettings): Promise<RoomAdmin> {
    const { record, role } = await this.require(actorId, roomId);
    // The settings form sends every field, so only real differences count and reach the history.
    const changed = (Object.keys(settings) as (keyof RoomSettings)[]).filter(
      (key) => settings[key] !== undefined && !isDeepStrictEqual(settings[key], record[key]),
    );
    if (!changed.length) return this.view(actorId, roomId);
    if (role !== 'owner' && changed.some((key) => !MODERATOR_SETTINGS.has(key))) {
      throw new HttpError(403, 'Moderators can change chat settings and the announcement only.');
    }
    const columns: Record<keyof RoomSettings, [string, (value: any) => unknown]> = {
      name: ['name', (v) => v],
      description: ['description', (v) => v],
      purpose: ['purpose', (v) => v],
      visibility: ['visibility', (v) => v],
      verification: ['verification', (v) => v],
      announcement: ['announcement', (v) => v],
      chatLocked: ['chat_locked', (v) => v],
      slowSeconds: ['slow_seconds', (v) => v],
      linksAllowed: ['links_allowed', (v) => v],
      blockedWords: ['blocked_words', (v) => JSON.stringify(v)],
      rules: ['rules', (v) => JSON.stringify(v)],
    };
    // Only names from the table above ever reach the statement; values are always parameters.
    const sets = changed.map((key, i) => `${columns[key][0]} = $${i + 2}`).join(', ');
    await this.db.query(`UPDATE rooms SET ${sets} WHERE id = $1`, [
      roomId,
      ...changed.map((key) => columns[key][1](settings[key])),
    ]);
    if (settings.visibility && settings.visibility !== 'request') {
      await this.db.query('DELETE FROM room_requests WHERE room_id = $1', [roomId]);
    }
    await this.rooms.audit(roomId, actorId, 'changed settings', changed.join(', '));

    // Anything the running game or its welcome message depends on needs a fresh load.
    const needsReload = changed.some((key) => ['name', 'purpose', 'rules', 'verification'].includes(key));
    const loaded = this.rooms.peek(roomId);
    if (needsReload) {
      await this.rooms.reload(roomId, 'The room settings changed. Reconnecting.');
    } else if (loaded) {
      Object.assign(loaded.record, (await this.rooms.find(roomId)) as RoomRecord);
      if (settings.announcement !== undefined && changed.includes('announcement')) {
        loaded.hub.broadcast({ type: 'announcement', text: settings.announcement });
      }
    }
    return this.view(actorId, roomId);
  }

  private async target(gameId: string): Promise<{ id: string; name: string }> {
    const canonical = parseGameId(gameId);
    const [row] = canonical
      ? await this.db.query<{ id: string; name: string }>(
          'SELECT id, name FROM accounts WHERE game_id = $1',
          [canonical],
        )
      : [];
    if (!row) throw new HttpError(404, 'No player has that game ID.');
    return row;
  }

  async member(
    actorId: string,
    roomId: string,
    input: { action: MemberAction; gameId: string; minutes: number; reason: string },
  ): Promise<RoomAdmin> {
    const ownerOnly = ['promote', 'demote', 'transfer'].includes(input.action);
    const { record, role } = await this.require(actorId, roomId, ownerOnly ? 'owner' : 'moderator');
    const target = await this.target(input.gameId);
    if (target.id === actorId) throw new HttpError(400, 'You cannot do that to yourself.');
    const theirs = await this.rooms.roleOf(record, target.id);
    // A moderator may act on members only.
    if (theirs === 'owner' || (theirs === 'moderator' && role !== 'owner')) {
      throw new HttpError(403, 'You cannot act on someone at or above your own role.');
    }
    const member = await this.rooms.isMember(roomId, target.id);
    const needMember = () => {
      if (!member) throw new HttpError(409, `${target.name} is not a member of this room.`);
    };
    const tell = (text: string) => this.gateway.toPlayer(target.id, { type: 'notice', text, tone: 'info' });

    switch (input.action) {
      case 'kick':
        needMember();
        await this.rooms.evict(roomId, target.id, `You were removed from ${record.name}.`);
        break;
      case 'ban':
        await this.db.query(
          'INSERT INTO room_bans VALUES ($1, $2, $3, $4) ON CONFLICT (room_id, account_id) DO UPDATE SET reason = $3',
          [roomId, target.id, input.reason, this.now()],
        );
        await this.db.query('DELETE FROM room_requests WHERE room_id = $1 AND account_id = $2', [
          roomId,
          target.id,
        ]);
        if (member) await this.rooms.evict(roomId, target.id, `You were removed from ${record.name}.`);
        break;
      case 'unban':
        await this.db.query('DELETE FROM room_bans WHERE room_id = $1 AND account_id = $2', [
          roomId,
          target.id,
        ]);
        break;
      case 'mute':
        needMember();
        await this.db.query(
          'INSERT INTO room_mutes VALUES ($1, $2, $3) ON CONFLICT (room_id, account_id) DO UPDATE SET until = $3',
          [roomId, target.id, this.now() + input.minutes * 60_000],
        );
        tell(`You are muted in ${record.name} for ${input.minutes} minutes.`);
        break;
      case 'unmute':
        await this.db.query('DELETE FROM room_mutes WHERE room_id = $1 AND account_id = $2', [
          roomId,
          target.id,
        ]);
        break;
      case 'promote':
        needMember();
        await this.db.query('INSERT INTO room_moderators VALUES ($1, $2) ON CONFLICT DO NOTHING', [
          roomId,
          target.id,
        ]);
        tell(`You are now a moderator of ${record.name}.`);
        break;
      case 'demote':
        await this.db.query('DELETE FROM room_moderators WHERE room_id = $1 AND account_id = $2', [
          roomId,
          target.id,
        ]);
        break;
      case 'transfer': {
        needMember();
        const [owned] = await this.db.query<{ n: string }>(
          'SELECT count(*) AS n FROM rooms WHERE owner_id = $1',
          [target.id],
        );
        if (Number(owned?.n) >= MAX_ROOMS_PER_OWNER) {
          throw new HttpError(409, `${target.name} already runs the most rooms one person can.`);
        }
        await this.db.transaction(async (sql) => {
          await sql.query('UPDATE rooms SET owner_id = $2 WHERE id = $1', [roomId, target.id]);
          await sql.query('DELETE FROM room_moderators WHERE room_id = $1 AND account_id = $2', [
            roomId,
            target.id,
          ]);
          // The former owner stays on as a moderator.
          await sql.query('INSERT INTO room_moderators VALUES ($1, $2) ON CONFLICT DO NOTHING', [
            roomId,
            actorId,
          ]);
        });
        const loaded = this.rooms.peek(roomId);
        if (loaded) loaded.record.ownerId = target.id;
        tell(`You now run ${record.name}.`);
        break;
      }
      case 'approve': {
        const waiting = await this.db.query(
          'SELECT 1 FROM room_requests WHERE room_id = $1 AND account_id = $2',
          [roomId, target.id],
        );
        if (!waiting.length) throw new HttpError(409, 'That request is no longer waiting.');
        const engine = await this.rooms.engine(roomId);
        if (!engine) throw new HttpError(404, 'That room no longer exists.');
        await this.rooms.enroll(engine, target.id);
        await this.db.query('DELETE FROM room_requests WHERE room_id = $1 AND account_id = $2', [
          roomId,
          target.id,
        ]);
        tell(`You can now enter ${record.name}.`);
        this.gateway.notify(target.id, {
          title: 'The gate is open',
          body: `You were let into ${record.name}. Come and plant your flag.`,
          channel: 'rooms',
          data: { kind: 'approved', room: roomId },
        });
        break;
      }
      case 'deny':
        await this.db.query('DELETE FROM room_requests WHERE room_id = $1 AND account_id = $2', [
          roomId,
          target.id,
        ]);
        break;
    }
    await this.rooms.audit(
      roomId,
      actorId,
      input.action,
      [target.name, input.action === 'mute' ? `${input.minutes} min` : '', input.reason]
        .filter(Boolean)
        .join(', '),
    );
    // The actor may have just given the room away.
    return this.view(actorId, roomId);
  }

  /** The old invite code stops working at once. */
  async newCode(actorId: string, roomId: string): Promise<RoomAdmin> {
    await this.require(actorId, roomId, 'owner');
    const code = newInviteCode();
    await this.db.query('UPDATE rooms SET code = $2 WHERE id = $1', [roomId, code]);
    const loaded = this.rooms.peek(roomId);
    if (loaded) loaded.record.code = code;
    await this.rooms.audit(roomId, actorId, 'made a new invite code', '');
    return this.view(actorId, roomId);
  }

  /** Ends the season now; results are kept and a fresh one begins. */
  async newSeason(actorId: string, roomId: string): Promise<RoomAdmin> {
    await this.require(actorId, roomId, 'owner');
    const engine = await this.rooms.engine(roomId);
    if (!engine) throw new HttpError(404, 'That room no longer exists.');
    engine.world.endSeason();
    engine.hub.tick();
    await engine.persister.flush();
    await this.rooms.audit(roomId, actorId, 'started a new season', '');
    return this.view(actorId, roomId);
  }

  async archive(actorId: string, roomId: string, archived: boolean): Promise<RoomAdmin> {
    await this.require(actorId, roomId, 'owner');
    await this.db.query('UPDATE rooms SET archived = $2 WHERE id = $1', [roomId, archived]);
    if (archived) await this.db.query('DELETE FROM room_requests WHERE room_id = $1', [roomId]);
    const loaded = this.rooms.peek(roomId);
    if (loaded) loaded.record.archived = archived;
    await this.rooms.audit(roomId, actorId, archived ? 'archived the room' : 'reopened the room', '');
    return this.view(actorId, roomId);
  }

  async remove(actorId: string, roomId: string) {
    await this.require(actorId, roomId, 'owner');
    await this.rooms.remove(actorId, roomId);
    await this.forgetChat(roomId);
  }

  async addSchedule(actorId: string, roomId: string, input: ScheduleInput): Promise<RoomAdmin> {
    await this.require(actorId, roomId);
    const [count] = await this.db.query<{ n: string }>(
      'SELECT count(*) AS n FROM room_schedules WHERE room_id = $1',
      [roomId],
    );
    if (Number(count?.n) >= MAX_SCHEDULES) {
      throw new HttpError(409, `A room can have up to ${MAX_SCHEDULES} repeating sprints.`);
    }
    await this.db.query(
      'INSERT INTO room_schedules (id, room_id, created_by, title, minutes, weekdays, minute_of_day) VALUES ($1, $2, $3, $4, $5, $6, $7)',
      [
        randomBytes(9).toString('base64url'),
        roomId,
        actorId,
        input.title,
        input.minutes,
        input.weekdays,
        input.minuteOfDay,
      ],
    );
    await this.rooms.audit(roomId, actorId, 'added a repeating sprint', input.title);
    return this.view(actorId, roomId);
  }

  async removeSchedule(actorId: string, roomId: string, id: string): Promise<RoomAdmin> {
    await this.require(actorId, roomId);
    await this.db.query('DELETE FROM room_schedules WHERE id = $1 AND room_id = $2', [id, roomId]);
    await this.rooms.audit(roomId, actorId, 'removed a repeating sprint', '');
    return this.view(actorId, roomId);
  }

  /** Focus records for a class register or a team report. Goals appear only where they were shared. */
  async exportCsv(actorId: string, roomId: string): Promise<string> {
    await this.require(actorId, roomId);
    const rows = await this.db.query<Row>(
      `SELECT a.name, a.game_id, f.started_at, f.minutes, f.focused, f.verified, f.level, f.reached,
         f.share_goal, f.goal, f.proof_note, f.proof_link, f.flags, p.xp
       FROM focus_sessions f JOIN accounts a ON a.id = f.account_id
       LEFT JOIN players p ON p.id = a.id AND p.room_id = '${PUBLIC_ROOM_ID}'
       WHERE f.room_id = $1 AND f.finished_at > $2 ORDER BY f.started_at DESC LIMIT $3`,
      [roomId, this.now() - EXPORT_DAYS * 86_400_000, EXPORT_LIMIT],
    );
    const head = [
      'name',
      'game_id',
      'level',
      'started_utc',
      'planned_minutes',
      'focused_minutes',
      'verified_minutes',
      'verification',
      'goal_reached',
      'goal',
      'evidence_note',
      'evidence_link',
      'flags',
    ];
    const lines = rows.map((r) =>
      [
        r.name,
        r.game_id,
        levelFor(r.xp ?? 0),
        new Date(Number(r.started_at)).toISOString(),
        r.minutes,
        r.focused,
        r.verified,
        r.level,
        r.reached ?? '',
        r.share_goal ? r.goal : '(private)',
        r.share_goal ? r.proof_note : '',
        r.share_goal ? r.proof_link : '',
        (r.flags as string[]).join(' '),
      ]
        .map(csvCell)
        .join(','),
    );
    await this.rooms.audit(roomId, actorId, 'exported focus records', `${rows.length} rows`);
    return [head.join(','), ...lines].join('\r\n');
  }
}
