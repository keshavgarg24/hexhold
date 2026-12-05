import {
  CHAT_EDIT_MS,
  CHAT_HIDE_AFTER_REPORTS,
  CHAT_PAGE,
  type ChannelRef,
  type ChatChannel,
  type ChatMessage,
  type ChatPage,
  type ChatReaction,
  type ChatRole,
  LOUNGES,
  PUBLIC_ROOM_ID,
  hasLink,
  mentionsIn,
  nameKey,
  parseChannel,
  roomChannel,
  teamChannel,
} from '@hexhold/shared';
import type { Db } from '../db/db';
import { HttpError } from '../http/errors';
import { log } from '../log';
import { TokenBucket } from '../realtime/rateLimit';
import type { Rooms } from '../rooms/rooms';
import type { Social } from '../social/social';
import type { ChatBus } from './bus';

const LOUNGE_SLOW_SECONDS = 3;
/** A brand new account waits this long before it may post links in public. Spam bots rarely do. */
const NEW_ACCOUNT_MS = 24 * 3_600_000;
const REPEAT_WINDOW_MS = 30_000;
const MESSAGES_KEPT_PER_LOUNGE = 2000;
const SENDERS_REMEMBERED = 20_000;
/** How long a page of messages is reused. Any change to the channel drops it at once. */
const PAGE_TTL_MS = 20_000;
const PAGES_KEPT = 500;

/** The newest messages of one channel, shared by everyone who opens it. */
interface Latest {
  rows: Row[];
  messages: ChatMessage[];
  pins: ChatMessage[];
  authors: Map<number, string>;
}

type Row = Record<string, any>;

/** What one person may do in one channel, worked out afresh for every action. */
export interface Access {
  ref: ChannelRef;
  role: ChatRole;
  canModerate: boolean;
  /** Why posting is not allowed, or null when it is. */
  refusal: string | null;
  slowSeconds: number;
  linksAllowed: boolean;
  blockedWords: string[];
}

export class Chat {
  /** A burst of eight messages, then one every second and a half, wherever they are sent. */
  private readonly buckets = new Map<string, TokenBucket>();
  private readonly lastSent = new Map<string, { at: number; body: string }>();

  /** Keyed by channel and by whether the reader moderates it, since moderators see hidden words. */
  private readonly latest = new Map<string, { until: number; page: Promise<Latest> }>();

  constructor(
    private readonly db: Db,
    private readonly rooms: Rooms,
    private readonly social: Social,
    private readonly bus: ChatBus,
    private readonly now: () => number = Date.now,
  ) {}

  /** Throws unless the viewer may read the channel. */
  async access(accountId: string, channel: string): Promise<Access> {
    const ref = parseChannel(channel);
    const gone = () => new HttpError(404, 'That conversation is not open to you.');
    if (!ref) throw gone();
    if (ref.kind === 'lounge') {
      return {
        ref,
        role: null,
        canModerate: false,
        refusal: null,
        slowSeconds: LOUNGE_SLOW_SECONDS,
        linksAllowed: true,
        blockedWords: [],
      };
    }
    // The public world has too many people for one room channel; the lounges serve it.
    if (ref.roomId === PUBLIC_ROOM_ID && ref.kind === 'room') throw gone();
    const record = await this.rooms.find(ref.roomId);
    if (!record || !(await this.rooms.isMember(ref.roomId, accountId))) throw gone();
    if (ref.kind === 'team') {
      const engine = await this.rooms.engine(ref.roomId);
      if (engine?.world.bannerOf(accountId)?.banner.id !== ref.bannerId) throw gone();
    }
    const role = await this.rooms.roleOf(record, accountId);
    const canModerate = role !== null;
    let refusal: string | null = null;
    if (!canModerate) {
      const [mute] = await this.db.query<Row>(
        'SELECT until FROM room_mutes WHERE room_id = $1 AND account_id = $2 AND until > $3',
        [ref.roomId, accountId, this.now()],
      );
      if (mute) {
        const minutes = Math.ceil((Number(mute.until) - this.now()) / 60_000);
        refusal = `A moderator muted you for ${minutes} more minute${minutes === 1 ? '' : 's'}.`;
      } else if (record.chatLocked && ref.kind === 'room') {
        refusal = 'Only the owner and moderators can post here right now.';
      }
    }
    return {
      ref,
      role,
      canModerate,
      refusal,
      slowSeconds: canModerate ? 0 : record.slowSeconds,
      linksAllowed: canModerate || record.linksAllowed,
      blockedWords: canModerate ? [] : record.blockedWords,
    };
  }

  async page(accountId: string, channel: string, before: number | null): Promise<ChatPage> {
    const access = await this.access(accountId, channel);
    const found = before
      ? await this.load(channel, before, access.canModerate)
      : await this.newest(channel, access.canModerate);
    // What one person has blocked is filtered per reader, so the shared copy stays the same for all.
    const visible = (m: ChatMessage) => {
      const author = found.authors.get(m.id);
      return !author || author === accountId || !this.social.separated(accountId, author);
    };
    return {
      channel,
      messages: found.messages.filter(visible),
      pins: found.pins.filter(visible),
      more: found.rows.length > CHAT_PAGE,
      canModerate: access.canModerate,
      refusal: access.refusal,
      slowSeconds: access.slowSeconds,
    };
  }

  /** Many people opening a busy channel at once cost the database one read between them. */
  private newest(channel: string, moderating: boolean): Promise<Latest> {
    const key = `${channel}|${moderating}`;
    const held = this.latest.get(key);
    if (held && held.until > this.now()) return held.page;
    const page = this.load(channel, null, moderating);
    if (this.latest.size >= PAGES_KEPT) this.latest.clear();
    this.latest.set(key, { until: this.now() + PAGE_TTL_MS, page });
    page.catch(() => this.latest.delete(key));
    return page;
  }

  private async load(channel: string, before: number | null, moderating: boolean): Promise<Latest> {
    const rows = await this.select(
      'm.channel = $1 AND ($2::bigint IS NULL OR m.id < $2)',
      [channel, before],
      `ORDER BY m.id DESC LIMIT ${CHAT_PAGE + 1}`,
    );
    const pinned = before
      ? []
      : await this.select(
          'm.channel = $1 AND m.pinned_at IS NOT NULL AND NOT m.removed',
          [channel],
          'ORDER BY m.pinned_at DESC LIMIT 5',
        );
    return {
      rows,
      messages: await this.build(rows.slice(0, CHAT_PAGE).reverse(), moderating),
      pins: await this.build(pinned, moderating),
      authors: new Map([...rows, ...pinned].map((r) => [Number(r.id), r.author_id as string])),
    };
  }

  /** Called after anything that changes what a channel shows. */
  private stale(channel: string) {
    this.latest.delete(`${channel}|true`);
    this.latest.delete(`${channel}|false`);
  }

  /** The channels worth listing for someone, with how much they have not read. */
  async channels(accountId: string): Promise<ChatChannel[]> {
    const list: { id: string; name: string; about: string }[] = Object.entries(LOUNGES).map(
      ([id, lounge]) => ({ id, ...lounge }),
    );
    const mine = await this.db.query<Row>(
      `SELECT r.id, r.name, p.banner_id, b.name AS banner_name FROM players p
       JOIN rooms r ON r.id = p.room_id LEFT JOIN banners b ON b.id = p.banner_id
       WHERE p.id = $1 ORDER BY r.created_at DESC`,
      [accountId],
    );
    for (const room of mine) {
      if (room.id !== PUBLIC_ROOM_ID) {
        list.push({ id: roomChannel(room.id), name: room.name, about: 'Everyone in this room' });
      }
      if (room.banner_id) {
        list.push({
          id: teamChannel(room.id, room.banner_id),
          name: room.banner_name ?? 'Banner',
          about: `Your banner in ${room.name}`,
        });
      }
    }
    const ids = JSON.stringify(list.map((c) => c.id));
    const latest = await this.db.query<Row>(
      `SELECT c.channel, max(c.at) AS last_at,
         count(*) FILTER (WHERE c.id > COALESCE(r.last_id, 0) AND c.author_id <> $1 AND NOT c.removed) AS unread
       FROM chat_messages c LEFT JOIN chat_reads r ON r.account_id = $1 AND r.channel = c.channel
       WHERE c.channel IN (SELECT json_array_elements_text($2)) GROUP BY c.channel`,
      [accountId, ids],
    );
    const known = new Map(latest.map((r) => [r.channel as string, r]));
    const opened = new Set(
      (await this.db.query<Row>('SELECT channel FROM chat_reads WHERE account_id = $1', [accountId])).map(
        (r) => r.channel as string,
      ),
    );
    return list.map((c) => {
      const row = known.get(c.id);
      // A lounge you have never opened should not shout about its whole history.
      const quiet = c.id.startsWith('lounge:') && !opened.has(c.id);
      return {
        ...c,
        unread: quiet ? 0 : Math.min(99, Number(row?.unread ?? 0)),
        lastAt: Number(row?.last_at ?? 0),
      };
    });
  }

  async post(accountId: string, channel: string, body: string, replyTo: number | null): Promise<ChatMessage> {
    const access = await this.access(accountId, channel);
    if (access.refusal) throw new HttpError(403, access.refusal);
    await this.screen(accountId, channel, body, access);
    if (replyTo) {
      const [target] = await this.db.query<Row>(
        'SELECT 1 FROM chat_messages WHERE id = $1 AND channel = $2 AND NOT removed',
        [replyTo, channel],
      );
      if (!target) throw new HttpError(404, 'The message you are replying to is gone.');
    }
    const at = this.now();
    const [row] = await this.db.query<{ id: string }>(
      'INSERT INTO chat_messages (channel, author_id, body, reply_to, at) VALUES ($1, $2, $3, $4, $5) RETURNING id',
      [channel, accountId, body, replyTo, at],
    );
    const id = Number(row?.id);
    this.stale(channel);
    this.remember(accountId, channel, body, at);
    await this.markRead(accountId, channel, id);
    const message = await this.one(id, true);
    this.bus.publish(channel, { type: 'chat.message', message }, accountId);
    // The sender does not wait for housekeeping or for other people's notifications.
    const later = (work: Promise<unknown>) =>
      void work.catch((error) => log.warn('chat follow-up failed', { error: (error as Error).message }));
    if (access.ref.kind === 'lounge' && id % 200 === 0) later(this.trim(channel));
    later(this.notifyMentions(accountId, access.ref, message));
    return message;
  }

  /** Spam, flooding and room rules, checked before a message is accepted. */
  private async screen(accountId: string, channel: string, body: string, access: Access) {
    let bucket = this.buckets.get(accountId);
    if (!bucket) {
      if (this.buckets.size >= SENDERS_REMEMBERED) this.buckets.clear();
      this.buckets.set(accountId, (bucket = new TokenBucket(8, 0.7, this.now)));
    }
    if (!bucket.take()) throw new HttpError(429, 'You are sending messages very fast. Wait a moment.');

    const previous = this.lastSent.get(`${accountId}:${channel}`);
    if (previous) {
      const since = this.now() - previous.at;
      if (previous.body === body && since < REPEAT_WINDOW_MS)
        throw new HttpError(429, 'You just sent exactly that.');
      if (since < access.slowSeconds * 1000) {
        const wait = Math.ceil((access.slowSeconds * 1000 - since) / 1000);
        throw new HttpError(429, `Slow mode: wait ${wait} more second${wait === 1 ? '' : 's'}.`);
      }
    }
    await this.checkWords(accountId, body, access);
  }

  private async checkWords(accountId: string, body: string, access: Access) {
    const lowered = body.toLocaleLowerCase();
    if (access.blockedWords.some((word) => lowered.includes(word.toLocaleLowerCase()))) {
      throw new HttpError(400, 'That message uses a word this room does not allow.');
    }
    if (!hasLink(body)) return;
    if (!access.linksAllowed) throw new HttpError(400, 'Links are turned off in this room.');
    if (access.ref.kind !== 'lounge') return;
    const [account] = await this.db.query<Row>('SELECT created_at FROM accounts WHERE id = $1', [accountId]);
    if (this.now() - Number(account?.created_at ?? 0) < NEW_ACCOUNT_MS) {
      throw new HttpError(400, 'New explorers can share links in the lounges after their first day.');
    }
  }

  private remember(accountId: string, channel: string, body: string, at: number) {
    if (this.lastSent.size >= SENDERS_REMEMBERED) this.lastSent.clear();
    this.lastSent.set(`${accountId}:${channel}`, { at, body });
  }

  async edit(accountId: string, id: number, body: string): Promise<ChatMessage> {
    const row = await this.row(id);
    const access = await this.access(accountId, row.channel);
    if (row.author_id !== accountId) throw new HttpError(403, 'You can only edit your own messages.');
    if (row.removed) throw new HttpError(404, 'That message is gone.');
    if (access.refusal) throw new HttpError(403, access.refusal);
    if (this.now() - Number(row.at) > CHAT_EDIT_MS) {
      throw new HttpError(409, 'Messages can be edited for 15 minutes.');
    }
    await this.checkWords(accountId, body, access);
    await this.db.query('UPDATE chat_messages SET body = $2, edited_at = $3 WHERE id = $1', [
      id,
      body,
      this.now(),
    ]);
    return this.changed(id);
  }

  async remove(accountId: string, id: number): Promise<ChatMessage> {
    const row = await this.row(id);
    const access = await this.access(accountId, row.channel);
    if (row.author_id !== accountId && !access.canModerate) {
      throw new HttpError(403, 'You can only remove your own messages.');
    }
    // The words are erased, not just hidden; the gap stays so replies still make sense.
    await this.db.query(
      "UPDATE chat_messages SET removed = TRUE, body = '', pinned_at = NULL WHERE id = $1",
      [id],
    );
    if (row.author_id !== accountId && access.ref.kind !== 'lounge') {
      await this.rooms.audit(access.ref.roomId, accountId, 'removed a message', '');
    }
    return this.changed(id);
  }

  /** The site operator may remove anything, including from rooms they do not belong to. */
  async removeByOperator(id: number) {
    await this.row(id);
    await this.db.query(
      "UPDATE chat_messages SET removed = TRUE, body = '', pinned_at = NULL WHERE id = $1",
      [id],
    );
    await this.changed(id);
  }

  /** Reported messages that are still up, the most reported first. */
  reported() {
    return this.db.query(
      `SELECT m.id, m.channel, m.body, a.game_id AS "authorGameId", a.name AS "authorName",
              count(r.reporter_id)::int AS reports, string_agg(r.reason, ' | ') AS reasons, max(r.at) AS "lastAt"
         FROM chat_reports r
         JOIN chat_messages m ON m.id = r.message_id
         JOIN accounts a ON a.id = m.author_id
        WHERE NOT m.removed
        GROUP BY m.id, a.game_id, a.name
        ORDER BY reports DESC, "lastAt" DESC LIMIT 100`,
    );
  }

  async react(accountId: string, id: number, reaction: ChatReaction, on: boolean): Promise<ChatMessage> {
    const row = await this.row(id);
    await this.access(accountId, row.channel);
    if (row.removed) throw new HttpError(404, 'That message is gone.');
    await this.db.query(
      on
        ? 'INSERT INTO chat_reactions VALUES ($1, $2, $3) ON CONFLICT DO NOTHING'
        : 'DELETE FROM chat_reactions WHERE message_id = $1 AND account_id = $2 AND reaction = $3',
      [id, accountId, reaction],
    );
    return this.changed(id);
  }

  async pin(accountId: string, id: number, on: boolean): Promise<ChatMessage> {
    const row = await this.row(id);
    const access = await this.access(accountId, row.channel);
    if (!access.canModerate) throw new HttpError(403, 'Only the owner and moderators can pin messages.');
    if (row.removed) throw new HttpError(404, 'That message is gone.');
    await this.db.query('UPDATE chat_messages SET pinned_at = $2 WHERE id = $1', [
      id,
      on ? this.now() : null,
    ]);
    return this.changed(id);
  }

  async report(accountId: string, id: number, reason: string) {
    const row = await this.row(id);
    await this.access(accountId, row.channel);
    if (row.author_id === accountId) throw new HttpError(400, 'You cannot report your own message.');
    await this.db.query(
      'INSERT INTO chat_reports VALUES ($1, $2, $3, $4) ON CONFLICT (message_id, reporter_id) DO NOTHING',
      [id, accountId, reason, this.now()],
    );
    this.stale(row.channel);
    const [count] = await this.db.query<{ n: string }>(
      'SELECT count(*) AS n FROM chat_reports WHERE message_id = $1',
      [id],
    );
    if (Number(count?.n) === CHAT_HIDE_AFTER_REPORTS) await this.changed(id);
  }

  async markRead(accountId: string, channel: string, lastId: number) {
    await this.db.query(
      `INSERT INTO chat_reads VALUES ($1, $2, $3)
       ON CONFLICT (account_id, channel) DO UPDATE SET last_id = GREATEST(chat_reads.last_id, EXCLUDED.last_id)`,
      [accountId, channel, lastId],
    );
  }

  private async notifyMentions(authorId: string, ref: ChannelRef, message: ChatMessage) {
    const names = mentionsIn(message.body).map(nameKey);
    if (!names.length) return;
    const found = await this.db.query<{ id: string }>(
      'SELECT id FROM accounts WHERE name_key IN (SELECT json_array_elements_text($1))',
      [JSON.stringify(names)],
    );
    for (const { id } of found) {
      if (id === authorId || this.social.separated(authorId, id)) continue;
      // A mention must not tell outsiders what is said in a private room.
      if (ref.kind !== 'lounge' && !(await this.rooms.isMember(ref.roomId, id))) continue;
      this.bus.toPlayer(id, {
        type: 'chat.mention',
        channel: message.channel,
        from: message.author.name,
        excerpt: message.body.slice(0, 120),
      });
      this.bus.notify?.(id, {
        title: 'You were mentioned',
        body: `${message.author.name} mentioned you.`,
        channel: 'messages',
        data: { kind: 'mention' },
      });
    }
  }

  /** Who wrote each message recently built, so blocked people can be filtered out of a page. */
  private readonly authors = new Map<number, string>();

  private select(where: string, params: unknown[], tail: string) {
    return this.db.query<Row>(
      `SELECT m.*, a.game_id, a.name, a.color, a.avatar, o.owner_id AS room_owner,
         (md.account_id IS NOT NULL) AS moderator,
         q.id AS quoted_id, q.body AS quoted_body, q.removed AS quoted_removed, qa.name AS quoted_name
       FROM chat_messages m
       JOIN accounts a ON a.id = m.author_id
       LEFT JOIN rooms o ON o.id = CASE WHEN m.channel LIKE 'room:%' OR m.channel LIKE 'team:%'
         THEN split_part(m.channel, ':', 2) END
       LEFT JOIN room_moderators md ON md.room_id = o.id AND md.account_id = m.author_id
       LEFT JOIN chat_messages q ON q.id = m.reply_to
       LEFT JOIN accounts qa ON qa.id = q.author_id
       WHERE ${where} ${tail}`,
      params,
    );
  }

  /** `fresh` marks a message just written, which cannot have reactions or reports yet. */
  private async build(rows: Row[], moderating: boolean, fresh = false): Promise<ChatMessage[]> {
    if (!rows.length) return [];
    const ids = JSON.stringify(rows.map((r) => Number(r.id)));
    const [extras, reports] = fresh
      ? [[], []]
      : await Promise.all([
          this.db.query<Row>(
            `SELECT r.message_id, r.reaction, a.game_id FROM chat_reactions r JOIN accounts a ON a.id = r.account_id
             WHERE r.message_id IN (SELECT json_array_elements_text($1)::bigint)`,
            [ids],
          ),
          this.db.query<Row>(
            `SELECT message_id, count(*) AS n FROM chat_reports
             WHERE message_id IN (SELECT json_array_elements_text($1)::bigint) GROUP BY message_id`,
            [ids],
          ),
        ]);
    const reported = new Map(reports.map((r) => [Number(r.message_id), Number(r.n)]));
    const reactions = new Map<number, ChatMessage['reactions']>();
    for (const r of extras) {
      const id = Number(r.message_id);
      let entry = reactions.get(id);
      if (!entry) reactions.set(id, (entry = {}));
      const reaction = r.reaction as ChatReaction;
      let people = entry[reaction];
      if (!people) entry[reaction] = people = [];
      people.push(r.game_id);
    }
    return rows.map((r) => {
      const id = Number(r.id);
      if (this.authors.size >= SENDERS_REMEMBERED) this.authors.clear();
      this.authors.set(id, r.author_id);
      const hidden = !r.removed && (reported.get(id) ?? 0) >= CHAT_HIDE_AFTER_REPORTS;
      return {
        id,
        channel: r.channel,
        author: { gameId: r.game_id, name: r.name, color: r.color, avatar: r.avatar },
        role: r.room_owner === r.author_id ? 'owner' : r.moderator ? 'moderator' : null,
        body: r.removed || (hidden && !moderating) ? '' : r.body,
        at: Number(r.at),
        editedAt: r.edited_at === null ? null : Number(r.edited_at),
        removed: r.removed,
        hidden,
        pinned: r.pinned_at !== null,
        replyTo: r.quoted_id
          ? {
              id: Number(r.quoted_id),
              name: r.quoted_name,
              excerpt: r.quoted_removed ? 'Removed message' : String(r.quoted_body).slice(0, 90),
            }
          : null,
        reactions: reactions.get(id) ?? {},
      };
    });
  }

  private async one(id: number, fresh = false): Promise<ChatMessage> {
    const [message] = await this.build(await this.select('m.id = $1', [id], 'LIMIT 1'), false, fresh);
    if (!message) throw new HttpError(404, 'That message is gone.');
    return message;
  }

  private async changed(id: number): Promise<ChatMessage> {
    const message = await this.one(id);
    this.stale(message.channel);
    this.bus.publish(message.channel, { type: 'chat.update', message }, this.authors.get(id) ?? null);
    return message;
  }

  private async row(id: number): Promise<Row> {
    const [row] = await this.db.query<Row>('SELECT * FROM chat_messages WHERE id = $1', [id]);
    if (!row) throw new HttpError(404, 'That message is gone.');
    return row;
  }

  private async trim(channel: string) {
    await this.db.query(
      `DELETE FROM chat_messages WHERE channel = $1 AND id < (
         SELECT id FROM chat_messages WHERE channel = $1 ORDER BY id DESC OFFSET $2 LIMIT 1)`,
      [channel, MESSAGES_KEPT_PER_LOUNGE],
    );
  }

  /** Forgets what a deleted room said. */
  async forgetRoom(roomId: string) {
    this.latest.clear();
    await this.db.query(
      "DELETE FROM chat_messages WHERE channel = $1 OR channel LIKE 'team:' || $2 || ':%'",
      [roomChannel(roomId), roomId],
    );
  }
}
