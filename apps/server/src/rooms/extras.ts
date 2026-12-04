import { type Castle, PUBLIC_ROOM_ID, type RoomMusicState, parseMusic } from '@hexhold/shared';
import type { Db } from '../db/db';
import { HttpError } from '../http/errors';
import type { Rooms } from './rooms';

/** Shared music and a player's own castles: small things kept apart from running the rooms. */
export class RoomExtras {
  constructor(
    private readonly db: Db,
    private readonly rooms: Rooms,
    private readonly now: () => number = Date.now,
  ) {}

  private async access(accountId: string, roomId: string) {
    const record = await this.rooms.find(roomId);
    if (!record) throw new HttpError(404, 'That room no longer exists.');
    const role = await this.rooms.roleOf(record, accountId);
    if (!role && !(await this.rooms.isMember(roomId, accountId))) {
      throw new HttpError(403, 'Join this room first.');
    }
    return { record, role };
  }

  async music(accountId: string, roomId: string): Promise<RoomMusicState> {
    const { role } = await this.access(accountId, roomId);
    const [row] = await this.db.query<{ music: RoomMusicState['music']; music_open: boolean }>(
      'SELECT music, music_open FROM rooms WHERE id = $1',
      [roomId],
    );
    const everyone = row?.music_open ?? false;
    // Nobody runs the public world, so there is no shared player to take over there.
    const shared = roomId !== PUBLIC_ROOM_ID;
    return {
      music: row?.music ?? null,
      everyone,
      canChange: shared && (role !== null || everyone),
      canSetAccess: role !== null,
    };
  }

  async setMusic(accountId: string, roomId: string, url: string): Promise<RoomMusicState> {
    const state = await this.music(accountId, roomId);
    if (!state.canChange) {
      throw new HttpError(403, 'Only the people running this room can change its music.');
    }
    const track = url ? parseMusic(url) : null;
    if (url && !track) throw new HttpError(400, 'Use a YouTube, Spotify, Apple Music or SoundCloud link.');
    const [account] = await this.db.query<{ name: string; suspended_at: string | null }>(
      'SELECT name, suspended_at FROM accounts WHERE id = $1',
      [accountId],
    );
    if (!account || account.suspended_at) throw new HttpError(403, 'You cannot do that right now.');
    const muted = await this.db.query(
      'SELECT 1 FROM room_mutes WHERE room_id = $1 AND account_id = $2 AND until > $3',
      [roomId, accountId, this.now()],
    );
    if (muted.length) throw new HttpError(403, 'You are muted in this room.');
    const music = track ? { url: track.url, setBy: account.name, at: this.now() } : null;
    await this.db.query('UPDATE rooms SET music = $2 WHERE id = $1', [
      roomId,
      music && JSON.stringify(music),
    ]);
    this.changed(roomId);
    return this.music(accountId, roomId);
  }

  async setMusicAccess(accountId: string, roomId: string, everyone: boolean): Promise<RoomMusicState> {
    const { role } = await this.access(accountId, roomId);
    if (!role) throw new HttpError(403, 'Only the people running this room can decide that.');
    await this.db.query('UPDATE rooms SET music_open = $2 WHERE id = $1', [roomId, everyone]);
    await this.rooms.audit(roomId, accountId, 'music control', everyone ? 'everyone' : 'staff only');
    this.changed(roomId);
    return this.music(accountId, roomId);
  }

  private changed(roomId: string) {
    this.rooms.peek(roomId)?.hub.broadcast({ type: 'music' });
  }

  /** Where the player's capitals stand, across every room. */
  async castles(accountId: string): Promise<Castle[]> {
    // Land held in memory is written out first, so a castle just built is already listed.
    await Promise.all(this.rooms.loaded().map((engine) => engine.persister.flush()));
    const rows = await this.db.query<{ room_id: string; name: string; capital: string; lands: string }>(
      `SELECT p.room_id, r.name, p.capital,
         (SELECT count(*) FROM cells c WHERE c.room_id = p.room_id AND c.owner_id = p.id) AS lands
       FROM players p JOIN rooms r ON r.id = p.room_id
       WHERE p.id = $1 AND p.capital IS NOT NULL ORDER BY p.last_seen DESC`,
      [accountId],
    );
    return rows.map((r) => ({
      roomId: r.room_id,
      roomName: r.name,
      cell: r.capital,
      lands: Number(r.lands),
    }));
  }
}
