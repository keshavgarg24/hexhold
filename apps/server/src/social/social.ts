import { randomBytes } from 'node:crypto';
import {
  type Avatar,
  type Conversation,
  type DirectMessage,
  EMPTY_PROFILE,
  type Emote,
  type Me,
  PUBLIC_ROOM_ID,
  type PlayerSummary,
  type Post,
  type Profile,
  type PublicProfile,
  avatarKey,
  dayKey,
  levelFor,
  nameKey,
  parseGameId,
  streaks,
} from '@hexhold/shared';
import type { Db } from '../db/db';
import { HttpError } from '../http/errors';
import type { Rooms } from '../rooms/rooms';

const SEARCH_LIMIT = 12;
const PROFILE_POSTS = 20;
const FEED_LIMIT = 50;
const POSTS_KEPT = 100;
const THREAD_LIMIT = 100;
const LIST_LIMIT = 200;
const MAX_FOLLOWING = 500;

export interface SocialEvents {
  isOnline(playerId: string): boolean;
  followed(followeeId: string, follower: PlayerSummary): void;
  message(recipientId: string, message: DirectMessage, from: PlayerSummary): void;
}

interface AccountRow {
  id: string;
  game_id: string;
  name: string;
  color: string;
  profile: Partial<Profile>;
  tour_done: boolean;
  created_at: string | number;
  xp: number;
  avatar: Avatar;
  emotes: Emote[];
}

const ACCOUNT_SELECT = `SELECT a.id, a.game_id, a.name, a.color, a.profile, a.tour_done, a.created_at, a.avatar, a.emotes, p.xp
  FROM accounts a JOIN players p ON p.id = a.id AND p.room_id = '${PUBLIC_ROOM_ID}'`;

const profileOf = (row: AccountRow): Profile => ({ ...EMPTY_PROFILE, ...row.profile });

export class Social {
  /** Who each player has blocked, held in memory because live delivery checks it constantly. */
  private readonly blocks = new Map<string, Set<string>>();

  constructor(
    private readonly db: Db,
    private readonly rooms: Rooms,
    private readonly events: SocialEvents,
  ) {}

  private get world() {
    return this.rooms.publicWorld.world;
  }

  async load() {
    for (const row of await this.db.query<{ blocker_id: string; blocked_id: string }>(
      'SELECT * FROM blocks',
    )) {
      this.blockedBy(row.blocker_id).add(row.blocked_id);
    }
  }

  /** Clears what is remembered about an erased account. */
  forget(id: string) {
    this.blocks.delete(id);
    for (const blocked of this.blocks.values()) blocked.delete(id);
  }

  /** True when either player has blocked the other. */
  separated(a: string, b: string): boolean {
    return !!this.blocks.get(a)?.has(b) || !!this.blocks.get(b)?.has(a);
  }

  async summary(id: string): Promise<PlayerSummary> {
    return this.toSummary(await this.row(id));
  }

  async summaries(ids: string[]): Promise<Map<string, PlayerSummary>> {
    const rows = await this.db.query<AccountRow>(
      `${ACCOUNT_SELECT} WHERE a.id IN (SELECT json_array_elements_text($1))`,
      [JSON.stringify(ids)],
    );
    return new Map(rows.map((r) => [r.id, this.toSummary(r)]));
  }

  async me(id: string): Promise<Me> {
    const row = await this.row(id);
    return {
      avatar: row.avatar,
      emotes: row.emotes,
      gameId: row.game_id,
      name: row.name,
      color: row.color,
      profile: profileOf(row),
      tourDone: row.tour_done,
      discoveries: this.world.discoveries(id),
      joinedAt: Number(row.created_at),
    };
  }

  async updateProfile(id: string, profile: Profile) {
    await this.db.query('UPDATE accounts SET profile = $2 WHERE id = $1', [id, JSON.stringify(profile)]);
  }

  async updateSettings(id: string, settings: { color?: string; tourDone?: boolean }) {
    await this.db.query(
      'UPDATE accounts SET color = COALESCE($2, color), tour_done = COALESCE($3, tour_done) WHERE id = $1',
      [id, settings.color ?? null, settings.tourDone ?? null],
    );
    if (settings.color) this.rooms.updateIdentity(id, { color: settings.color });
  }

  /** A figure belongs to exactly one player; the database enforces it. */
  async updateAvatar(id: string, avatar: Avatar) {
    try {
      await this.db.query('UPDATE accounts SET avatar = $2, avatar_key = $3 WHERE id = $1', [
        id,
        JSON.stringify(avatar),
        avatarKey(avatar),
      ]);
    } catch (error) {
      if ((error as { code?: string }).code === '23505') {
        throw new HttpError(
          409,
          'Another explorer already wears exactly that figure. Change any one detail.',
        );
      }
      throw error;
    }
    this.rooms.updateIdentity(id, { avatar });
  }

  async updateEmotes(id: string, emotes: Emote[]) {
    await this.db.query('UPDATE accounts SET emotes = $2 WHERE id = $1', [id, JSON.stringify(emotes)]);
  }

  private async focusSummary(id: string) {
    const rows = await this.db.query<{ finished_at: string; focused: number; utc_offset: number }>(
      `SELECT f.finished_at, f.focused, a.utc_offset FROM focus_sessions f JOIN accounts a ON a.id = f.account_id
       WHERE f.account_id = $1 AND f.focused > 0`,
      [id],
    );
    const offset = rows[0]?.utc_offset ?? 0;
    const week = Date.now() - 7 * 86_400_000;
    return {
      streak: streaks(
        new Set(rows.map((r) => dayKey(Number(r.finished_at), offset))),
        dayKey(Date.now(), offset),
      ).current,
      weekMinutes: rows.reduce((sum, r) => sum + (Number(r.finished_at) > week ? r.focused : 0), 0),
      totalMinutes: rows.reduce((sum, r) => sum + r.focused, 0),
    };
  }

  async search(query: string, viewer: string | null): Promise<PlayerSummary[]> {
    const gameId = parseGameId(query);
    const prefix = nameKey(query).replace(/[^a-z0-9]/g, '');
    if (!gameId && !prefix) return [];
    const rows = gameId
      ? await this.db.query<AccountRow>(`${ACCOUNT_SELECT} WHERE a.game_id = $1`, [gameId])
      : await this.db.query<AccountRow>(
          `${ACCOUNT_SELECT} WHERE a.name_key LIKE $1 ORDER BY length(a.name_key), a.name_key LIMIT $2`,
          [`${prefix}%`, SEARCH_LIMIT],
        );
    return rows.filter((r) => !viewer || !this.separated(viewer, r.id)).map((r) => this.toSummary(r));
  }

  async publicProfile(gameId: string, viewer: string | null): Promise<PublicProfile> {
    const row = await this.byGameId(gameId);
    const { messagePolicy: _policy, showOnline: _online, ...fields } = profileOf(row);
    const [counts] = await this.db.query<{ followers: string; following: string }>(
      `SELECT (SELECT count(*) FROM follows WHERE followee_id = $1) AS followers,
              (SELECT count(*) FROM follows WHERE follower_id = $1) AS following`,
      [row.id],
    );
    const state = this.world.profileState(row.id);
    const other = viewer && viewer !== row.id ? viewer : null;
    const blockedByViewer = !!other && !!this.blocks.get(other)?.has(row.id);
    const hidden = !!other && this.separated(other, row.id);

    let relationship: PublicProfile['relationship'] = null;
    if (other) {
      relationship = {
        following: await this.follows(other, row.id),
        followsYou: await this.follows(row.id, other),
        blocked: blockedByViewer,
        canMessage: (await this.messageRefusal(other, row)) === null,
      };
    }
    return {
      ...this.toSummary(row),
      level: levelFor(state.xp),
      xp: state.xp,
      joinedAt: Number(row.created_at),
      profile: hidden ? { ...EMPTY_PROFILE, socials: {}, lookingFor: [] } : fields,
      motto: hidden ? '' : fields.motto,
      stats: state.stats,
      discoveries: Object.keys(state.discoveries).length,
      banner: state.banner,
      capital: state.capital,
      followers: Number(counts?.followers ?? 0),
      following: Number(counts?.following ?? 0),
      relationship,
      emotes: hidden ? [] : row.emotes,
      focus: hidden ? { streak: 0, weekMinutes: 0, totalMinutes: 0 } : await this.focusSummary(row.id),
      posts: hidden ? [] : await this.posts('p.author_id = $1', [row.id], PROFILE_POSTS),
    };
  }

  async follow(id: string, gameId: string) {
    const target = await this.byGameId(gameId);
    if (target.id === id) throw new HttpError(400, 'You cannot follow yourself.');
    if (this.separated(id, target.id)) throw new HttpError(403, 'You cannot follow this player.');
    const [count] = await this.db.query<{ n: string }>(
      'SELECT count(*) AS n FROM follows WHERE follower_id = $1',
      [id],
    );
    if (Number(count?.n) >= MAX_FOLLOWING)
      throw new HttpError(400, `You can follow up to ${MAX_FOLLOWING} players.`);
    const added = await this.db.query(
      'INSERT INTO follows VALUES ($1, $2, $3) ON CONFLICT DO NOTHING RETURNING 1',
      [id, target.id, Date.now()],
    );
    if (added.length) this.events.followed(target.id, await this.summary(id));
  }

  async unfollow(id: string, gameId: string) {
    const target = await this.byGameId(gameId);
    await this.db.query('DELETE FROM follows WHERE follower_id = $1 AND followee_id = $2', [id, target.id]);
  }

  async connections(id: string) {
    const list = async (mine: string, theirs: string) => {
      const rows = await this.db.query<AccountRow>(
        `${ACCOUNT_SELECT} JOIN follows f ON f.${theirs} = a.id WHERE f.${mine} = $1 ORDER BY f.at DESC LIMIT $2`,
        [id, LIST_LIMIT],
      );
      return rows.map((r) => this.toSummary(r));
    };
    const blocked = [...(this.blocks.get(id) ?? [])];
    return {
      following: await list('follower_id', 'followee_id'),
      followers: await list('followee_id', 'follower_id'),
      blocked: [...(await this.summaries(blocked)).values()],
    };
  }

  async block(id: string, gameId: string) {
    const target = await this.byGameId(gameId);
    if (target.id === id) throw new HttpError(400, 'You cannot block yourself.');
    await this.db.transaction(async (sql) => {
      await sql.query('INSERT INTO blocks VALUES ($1, $2) ON CONFLICT DO NOTHING', [id, target.id]);
      await sql.query(
        'DELETE FROM follows WHERE (follower_id = $1 AND followee_id = $2) OR (follower_id = $2 AND followee_id = $1)',
        [id, target.id],
      );
    });
    this.blockedBy(id).add(target.id);
  }

  async unblock(id: string, gameId: string) {
    const target = await this.byGameId(gameId);
    await this.db.query('DELETE FROM blocks WHERE blocker_id = $1 AND blocked_id = $2', [id, target.id]);
    this.blocks.get(id)?.delete(target.id);
  }

  async report(id: string, gameId: string, reason: string, detail: string) {
    const target = await this.byGameId(gameId);
    if (target.id === id) throw new HttpError(400, 'You cannot report yourself.');
    await this.db.query(
      'INSERT INTO reports (reporter_id, target_id, reason, detail, at) VALUES ($1, $2, $3, $4, $5)',
      [id, target.id, reason, detail, Date.now()],
    );
  }

  async createPost(id: string, body: string): Promise<Post> {
    const postId = randomBytes(9).toString('base64url');
    const at = Date.now();
    await this.db.query('INSERT INTO posts VALUES ($1, $2, $3, $4)', [postId, id, body, at]);
    await this.db.query(
      `DELETE FROM posts WHERE author_id = $1 AND id NOT IN
         (SELECT id FROM posts WHERE author_id = $1 ORDER BY at DESC LIMIT $2)`,
      [id, POSTS_KEPT],
    );
    const { game_id, name, color, avatar } = await this.row(id);
    return { id: postId, author: { gameId: game_id, name, color, avatar }, body, at };
  }

  async deletePost(id: string, postId: string) {
    await this.db.query('DELETE FROM posts WHERE id = $1 AND author_id = $2', [postId, id]);
  }

  feed(id: string): Promise<Post[]> {
    return this.posts(
      'p.author_id = $1 OR p.author_id IN (SELECT followee_id FROM follows WHERE follower_id = $1)',
      [id],
      FEED_LIMIT,
    );
  }

  async conversations(id: string): Promise<Conversation[]> {
    const rows = await this.db.query<Record<string, any>>(
      `SELECT DISTINCT ON (other) other, m.id, m.sender_id, m.recipient_id, m.body, m.at,
         (SELECT count(*) FROM messages u WHERE u.recipient_id = $1 AND u.sender_id = other AND u.read_at IS NULL) AS unread
       FROM (SELECT *, CASE WHEN sender_id = $1 THEN recipient_id ELSE sender_id END AS other
             FROM messages WHERE sender_id = $1 OR recipient_id = $1) m
       ORDER BY other, m.id DESC`,
      [id],
    );
    const visible = rows.filter((r) => !this.separated(id, r.other));
    const people = await this.summaries([id, ...visible.map((r) => r.other)]);
    const mine = people.get(id) as PlayerSummary;
    return visible
      .flatMap((r) => {
        const other = people.get(r.other);
        if (!other) return [];
        const fromMe = r.sender_id === id;
        return [
          {
            with: other,
            unread: Number(r.unread),
            last: {
              id: Number(r.id),
              from: fromMe ? mine.gameId : other.gameId,
              to: fromMe ? other.gameId : mine.gameId,
              body: r.body,
              at: Number(r.at),
            },
          },
        ];
      })
      .sort((a, b) => b.last.id - a.last.id);
  }

  async thread(id: string, gameId: string) {
    const other = await this.byGameId(gameId);
    const me = await this.row(id);
    await this.db.query(
      'UPDATE messages SET read_at = $3 WHERE recipient_id = $1 AND sender_id = $2 AND read_at IS NULL',
      [id, other.id, Date.now()],
    );
    const rows = await this.db.query<Record<string, any>>(
      // Written to match the messages_pair index, so one conversation never reads everyone's.
      `SELECT * FROM messages WHERE LEAST(sender_id, recipient_id) = LEAST($1::text, $2::text)
         AND GREATEST(sender_id, recipient_id) = GREATEST($1::text, $2::text)
       ORDER BY id DESC LIMIT $3`,
      [id, other.id, THREAD_LIMIT],
    );
    const messages: DirectMessage[] = rows.reverse().map((r) => ({
      id: Number(r.id),
      from: r.sender_id === id ? me.game_id : other.game_id,
      to: r.sender_id === id ? other.game_id : me.game_id,
      body: r.body,
      at: Number(r.at),
    }));
    return { with: this.toSummary(other), messages, refusal: await this.messageRefusal(id, other) };
  }

  async send(id: string, gameId: string, body: string): Promise<DirectMessage> {
    const target = await this.byGameId(gameId);
    const refusal = await this.messageRefusal(id, target);
    if (refusal) throw new HttpError(403, refusal);
    const me = await this.row(id);
    const at = Date.now();
    const [row] = await this.db.query<{ id: string }>(
      'INSERT INTO messages (sender_id, recipient_id, body, at) VALUES ($1, $2, $3, $4) RETURNING id',
      [id, target.id, body, at],
    );
    const message = { id: Number(row?.id), from: me.game_id, to: target.game_id, body, at };
    this.events.message(target.id, message, this.toSummary(me));
    return message;
  }

  async unreadCount(id: string): Promise<number> {
    const rows = await this.db.query<{ sender_id: string; n: string }>(
      'SELECT sender_id, count(*) AS n FROM messages WHERE recipient_id = $1 AND read_at IS NULL GROUP BY sender_id',
      [id],
    );
    return rows.filter((r) => !this.separated(id, r.sender_id)).reduce((sum, r) => sum + Number(r.n), 0);
  }

  private async messageRefusal(senderId: string, recipient: AccountRow): Promise<string | null> {
    if (senderId === recipient.id) return 'You cannot message yourself.';
    if (this.separated(senderId, recipient.id)) return 'You cannot message this player.';
    const policy = profileOf(recipient).messagePolicy;
    if (policy === 'nobody') return `${recipient.name} is not accepting messages.`;
    if (policy === 'following' && !(await this.follows(recipient.id, senderId))) {
      return `${recipient.name} only accepts messages from people they follow.`;
    }
    return null;
  }

  private async posts(where: string, params: unknown[], limit: number): Promise<Post[]> {
    const rows = await this.db.query<Record<string, any>>(
      `SELECT p.id, p.body, p.at, a.game_id, a.name, a.color, a.avatar
       FROM posts p JOIN accounts a ON a.id = p.author_id WHERE ${where} ORDER BY p.at DESC LIMIT ${limit}`,
      params,
    );
    return rows.map((r) => ({
      id: r.id,
      body: r.body,
      at: Number(r.at),
      author: { gameId: r.game_id, name: r.name, color: r.color, avatar: r.avatar },
    }));
  }

  private async follows(follower: string, followee: string) {
    const rows = await this.db.query('SELECT 1 FROM follows WHERE follower_id = $1 AND followee_id = $2', [
      follower,
      followee,
    ]);
    return rows.length > 0;
  }

  private blockedBy(id: string) {
    let set = this.blocks.get(id);
    if (!set) this.blocks.set(id, (set = new Set()));
    return set;
  }

  private async row(id: string): Promise<AccountRow> {
    const [row] = await this.db.query<AccountRow>(`${ACCOUNT_SELECT} WHERE a.id = $1`, [id]);
    if (!row) throw new HttpError(404, 'No player found.');
    return row;
  }

  private async byGameId(gameId: string): Promise<AccountRow> {
    const canonical = parseGameId(gameId);
    const [row] = canonical
      ? await this.db.query<AccountRow>(`${ACCOUNT_SELECT} WHERE a.game_id = $1`, [canonical])
      : [];
    if (!row) throw new HttpError(404, 'No player has that game ID.');
    return row;
  }

  private toSummary(row: AccountRow): PlayerSummary {
    const profile = profileOf(row);
    return {
      gameId: row.game_id,
      name: row.name,
      color: row.color,
      level: levelFor(row.xp),
      motto: profile.motto,
      avatar: row.avatar,
      online: profile.showOnline && this.events.isOnline(row.id),
    };
  }
}
