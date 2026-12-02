import { type Buddy, MAX_BUDDIES, parseGameId } from '@hexhold/shared';
import type { Db } from '../db/db';
import { HttpError } from '../http/errors';
import type { Social } from '../social/social';
import type { Focus } from './focus';

type Row = Record<string, any>;

/**
 * An accountability partner: someone who agreed to see your daily and weekly progress, as you see
 * theirs. Nothing is shared until both have said yes, and either can end it at once.
 */
export class Buddies {
  constructor(
    private readonly db: Db,
    private readonly social: Social,
    private readonly focus: Focus,
    private readonly notify: (accountId: string, text: string) => void,
    private readonly now: () => number = Date.now,
  ) {}

  private async target(gameId: string) {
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

  private async links(accountId: string) {
    return this.db.query<Row>('SELECT * FROM buddies WHERE from_id = $1 OR to_id = $1 ORDER BY at', [
      accountId,
    ]);
  }

  /** Asks someone, or accepts them if they had already asked. */
  async invite(accountId: string, gameId: string) {
    const other = await this.target(gameId);
    if (other.id === accountId) throw new HttpError(400, 'You cannot be your own buddy.');
    if (this.social.separated(accountId, other.id))
      throw new HttpError(403, 'You cannot invite this player.');
    const links = await this.links(accountId);
    const theirs = links.find((l) => l.from_id === other.id);
    const mine = links.find((l) => l.to_id === other.id);
    if (theirs?.accepted || mine) {
      if (!theirs?.accepted) throw new HttpError(409, 'You have already asked them.');
      throw new HttpError(409, 'You are already buddies.');
    }
    const paired = links.filter((l) => l.accepted).length;
    const asked = links.filter((l) => !l.accepted && l.from_id === accountId).length;
    if (paired + asked >= MAX_BUDDIES) {
      throw new HttpError(409, `You can have up to ${MAX_BUDDIES} accountability buddies.`);
    }
    const [me] = await this.db.query<{ name: string }>('SELECT name FROM accounts WHERE id = $1', [
      accountId,
    ]);
    if (theirs) {
      await this.db.query('UPDATE buddies SET accepted = TRUE WHERE from_id = $1 AND to_id = $2', [
        other.id,
        accountId,
      ]);
      this.notify(other.id, `${me?.name} accepted. You are now accountability buddies.`);
    } else {
      await this.db.query('INSERT INTO buddies (from_id, to_id, at) VALUES ($1, $2, $3)', [
        accountId,
        other.id,
        this.now(),
      ]);
      this.notify(other.id, `${me?.name} asked you to be their accountability buddy. Open Focus to answer.`);
    }
  }

  async end(accountId: string, gameId: string) {
    const other = await this.target(gameId);
    await this.db.query(
      'DELETE FROM buddies WHERE (from_id = $1 AND to_id = $2) OR (from_id = $2 AND to_id = $1)',
      [accountId, other.id],
    );
  }

  async list(accountId: string, utcOffset: number): Promise<Buddy[]> {
    const links = (await this.links(accountId)).filter((l) => !this.social.separated(l.from_id, l.to_id));
    const ids = links.map((l) => (l.from_id === accountId ? l.to_id : l.from_id));
    if (!ids.length) return [];
    const people = await this.social.summaries(ids);
    const result: Buddy[] = [];
    for (const link of links) {
      const id = link.from_id === accountId ? link.to_id : link.from_id;
      const person = people.get(id);
      if (!person) continue;
      const paired = link.accepted as boolean;
      const stats = paired ? await this.focus.stats(id, utcOffset) : null;
      result.push({
        gameId: person.gameId,
        name: person.name,
        color: person.color,
        avatar: person.avatar,
        state: paired ? 'paired' : link.from_id === accountId ? 'invited' : 'invites_you',
        todayMinutes: stats?.todayMinutes ?? 0,
        weekMinutes: stats?.weekMinutes ?? 0,
        weeklyGoal: stats?.weeklyGoal ?? 0,
        streak: stats?.streak ?? 0,
        focusingUntil: paired ? this.focus.focusingUntil(id) : null,
        trust: stats?.trust ?? null,
      });
    }
    return result;
  }
}
