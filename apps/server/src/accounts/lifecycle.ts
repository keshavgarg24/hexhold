import { PUBLIC_ROOM_ID, parseGameId } from '@hexhold/shared';
import type { Chat } from '../chat/chat';
import type { Db } from '../db/db';
import type { Focus } from '../focus/focus';
import { HttpError } from '../http/errors';
import { log } from '../log';
import type { RoomAdministration } from '../rooms/admin';
import type { Rooms } from '../rooms/rooms';
import type { Social } from '../social/social';
import type { Accounts } from './accounts';

const FORMER = 'Former explorer';

/** What belongs to one account, for taking away, erasing or shutting out. */
export class Lifecycle {
  constructor(
    private readonly db: Db,
    private readonly rooms: Rooms,
    private readonly accounts: Accounts,
    private readonly admin: RoomAdministration,
    private readonly focus: Focus,
    private readonly social: Social,
    private readonly chat: Chat,
  ) {}

  /** Everything held about a player, without the secrets that protect the account. */
  async export(id: string) {
    const rows = (text: string) => this.db.query(text, [id]);
    const [account] = await rows(
      `SELECT game_id AS "gameId", name, color, profile, avatar, emotes, daily_goal AS "dailyGoal",
              weekly_goal AS "weeklyGoal", utc_offset AS "utcOffset", created_at AS "createdAt",
              terms_version AS "termsVersion", terms_agreed_at AS "termsAgreedAt"
         FROM accounts WHERE id = $1`,
    );
    return {
      exportedAt: new Date().toISOString(),
      account,
      places: await rows(
        `SELECT r.name AS room, p.capital, p.supplies, p.xp, p.stats, p.last_seen AS "lastSeen"
           FROM players p JOIN rooms r ON r.id = p.room_id WHERE p.id = $1`,
      ),
      hexagons: await rows('SELECT room_id AS "roomId", cell FROM cells WHERE owner_id = $1'),
      tasks: await rows('SELECT title, created_at, done_at, focus_minutes FROM tasks WHERE account_id = $1'),
      focusSessions: await rows(
        `SELECT goal, minutes, started_at, finished_at, status, reached, focused, verified, level, proof_note,
                proof_link, rating, distractions, checks FROM focus_sessions WHERE account_id = $1`,
      ),
      posts: await rows('SELECT body, at FROM posts WHERE author_id = $1'),
      chatMessages: await rows('SELECT channel, body, at FROM chat_messages WHERE author_id = $1'),
      directMessagesSent: await rows('SELECT body, at FROM messages WHERE sender_id = $1'),
      roomsYouRun: await rows('SELECT name, description, created_at FROM rooms WHERE owner_id = $1'),
      reportsYouSent: await rows(
        'SELECT reason, email, message, created_at FROM support_requests WHERE account_id = $1',
      ),
    };
  }

  /**
   * Erases an account for good. Land and rooms are removed through the running game first: deleting
   * only the database rows would let the next save bring the player back.
   */
  async erase(id: string) {
    this.accounts.shut(id);
    try {
      const [account] = await this.db.query<{ name: string; gameId: string }>(
        'SELECT name, game_id AS "gameId" FROM accounts WHERE id = $1',
        [id],
      );
      if (!account) return;
      this.focus.forget(id);
      const owned = await this.db.query<{ id: string }>('SELECT id FROM rooms WHERE owner_id = $1', [id]);
      for (const room of owned) await this.admin.remove(id, room.id);
      const joined = await this.db.query<{ room_id: string }>('SELECT room_id FROM players WHERE id = $1', [
        id,
      ]);
      const rooms = new Set([...joined.map((r) => r.room_id), PUBLIC_ROOM_ID]);
      for (const room of rooms) await this.rooms.evict(room, id, 'Your account was deleted.');
      await this.forgetName(account.name);
      await this.db.query('DELETE FROM support_requests WHERE account_id = $1', [id]);
      await this.db.query('DELETE FROM accounts WHERE id = $1', [id]);
      this.social.forget(id);
      // The game ID only, which says nothing about a person. After a restore it names what to erase again.
      log.info('account erased', { gameId: account.gameId });
    } finally {
      this.accounts.reopen(id);
    }
  }

  /** The hall of fame keeps only names, so the name is taken out of it. */
  private async forgetName(name: string) {
    const results = await this.db.query<{ room_id: string; season: number; winners: Winner[] }>(
      'SELECT room_id, season, winners FROM season_results WHERE winners @> $1',
      [JSON.stringify([{ name, isBanner: false }])],
    );
    for (const result of results) {
      await this.db.query('UPDATE season_results SET winners = $3 WHERE room_id = $1 AND season = $2', [
        result.room_id,
        result.season,
        JSON.stringify(result.winners.map((w) => rename(w, name))),
      ]);
    }
    for (const engine of this.rooms.loaded()) {
      for (const result of engine.world.history) result.winners = result.winners.map((w) => rename(w, name));
    }
  }

  private async idOf(gameId: string) {
    const canonical = parseGameId(gameId);
    const [row] = canonical
      ? await this.db.query<{ id: string }>('SELECT id FROM accounts WHERE game_id = $1', [canonical])
      : [];
    if (!row) throw new HttpError(404, 'No player has that game ID.');
    return row.id;
  }

  /** Signs a player out everywhere and keeps them out until restored. */
  async suspend(gameId: string, reason: string) {
    const id = await this.idOf(gameId);
    await this.db.query(
      `UPDATE accounts SET suspended_at = now(), suspended_reason = $2, token_version = token_version + 1
        WHERE id = $1`,
      [id, reason],
    );
    await this.db.query('DELETE FROM push_devices WHERE account_id = $1', [id]);
    for (const engine of this.rooms.loaded()) engine.hub.expel(id, 'This account is suspended.');
  }

  async restore(gameId: string) {
    await this.db.query("UPDATE accounts SET suspended_at = NULL, suspended_reason = '' WHERE id = $1", [
      await this.idOf(gameId),
    ]);
  }

  async eraseByGameId(gameId: string) {
    await this.erase(await this.idOf(gameId));
  }

  /** Messages players reported, worst first, for whoever runs the site to decide about. */
  reportedMessages() {
    return this.chat.reported();
  }

  /** Reports about players rather than single messages. */
  reportedPlayers() {
    return this.db.query(
      `SELECT r.id, t.game_id AS "gameId", t.name, r.reason, r.detail, r.at
         FROM reports r JOIN accounts t ON t.id = r.target_id ORDER BY r.id DESC LIMIT 100`,
    );
  }
}

type Winner = { name: string; color: string; score: number; isBanner: boolean };
const rename = (winner: Winner, name: string): Winner =>
  !winner.isBanner && winner.name === name ? { ...winner, name: FORMER } : winner;
