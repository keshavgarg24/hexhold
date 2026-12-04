import { createHash, randomBytes, randomInt } from 'node:crypto';
import {
  type Atlas,
  CELL_SPACING_KM,
  DEFAULT_RULES,
  DIRECTORY_PAGE,
  type DirectorySort,
  MAX_ROOMS_PER_OWNER,
  type MapSpec,
  PUBLIC_ROOM_ID,
  type PurposeId,
  type RegionSummary,
  type RoomPage,
  type RoomRules,
  type RoomSummary,
  type Rules,
  STANDARD_ROOM_RULES,
  type Verification,
  type Visibility,
  cellAt,
  distance,
  makeAtlas,
  sampleCells,
  summariseCells,
  toRules,
} from '@hexhold/shared';
import type { Db } from '../db/db';
import type { DiskEarth } from '../earth/earth';
import { Persister } from '../game/persister';
import { loadWorld, saveWorld } from '../game/repository';
import type { Identity } from '../game/state';
import { World } from '../game/world';
import { HttpError } from '../http/errors';
import { log } from '../log';
import type { Gateway } from '../realtime/gateway';
import { Hub } from '../realtime/hub';

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const newInviteCode = () =>
  Array.from({ length: 8 }, () => CODE_ALPHABET[randomInt(CODE_ALPHABET.length)]).join('');
const AUDIT_KEPT = 500;
const IDLE_UNLOAD_MS = 10 * 60_000;
/** How many of the sampled points must be land for a map to be worth playing. */
const MIN_LAND_SAMPLES = 30;
const LISTED_LIMIT = 40;
const MAX_OPEN_REQUESTS = 200;
const MEMBERSHIP_LIMIT = 30;

export interface RoomRecord {
  id: string;
  code: string | null;
  name: string;
  description: string;
  visibility: Visibility;
  verification: Verification;
  announcement: string;
  archived: boolean;
  chatLocked: boolean;
  slowSeconds: number;
  linksAllowed: boolean;
  blockedWords: string[];
  purpose: PurposeId;
  ownerId: string | null;
  map: MapSpec;
  rules: RoomRules;
  createdAt: number;
}

/** A room that is loaded and running. */
export interface Engine {
  record: RoomRecord;
  rules: Rules;
  atlas: Atlas;
  mapKey: string;
  regions: () => RegionSummary[];
  world: World;
  hub: Hub;
  persister: Persister;
  idleSince: number;
}

type Row = Record<string, any>;

const recordOf = (r: Row): RoomRecord => ({
  id: r.id,
  code: r.code,
  name: r.name,
  description: r.description,
  visibility: r.visibility,
  verification: r.verification,
  announcement: r.announcement,
  archived: r.archived,
  chatLocked: r.chat_locked,
  slowSeconds: r.slow_seconds,
  linksAllowed: r.links_allowed,
  blockedWords: r.blocked_words,
  purpose: r.purpose,
  ownerId: r.owner_id,
  map: r.map,
  rules: r.rules,
  createdAt: Number(r.created_at),
});

export interface RoomsOptions {
  db: Db;
  earth: DiskEarth;
  gateway: Gateway;
  publicSeasonDays: number;
  now?: () => number;
}

export class Rooms {
  private readonly engines = new Map<string, Engine>();
  private readonly loading = new Map<string, Promise<Engine | null>>();

  constructor(private readonly options: RoomsOptions) {}

  get db() {
    return this.options.db;
  }

  loaded(): Engine[] {
    return [...this.engines.values()];
  }

  peek(id: string) {
    return this.engines.get(id);
  }

  get publicWorld(): Engine {
    return this.engines.get(PUBLIC_ROOM_ID) as Engine;
  }

  /** Creates the public world on first run and loads it. */
  async open() {
    const rules: RoomRules = {
      ...STANDARD_ROOM_RULES,
      durationHours: this.options.publicSeasonDays * 24,
      maxPlayers: 500,
    };
    await this.db.query(
      `INSERT INTO rooms (id, name, description, map, rules, created_at)
       VALUES ($1, 'The World', 'The public game on the whole Earth.', $2, $3, $4) ON CONFLICT (id) DO NOTHING`,
      [
        PUBLIC_ROOM_ID,
        JSON.stringify({ base: { kind: 'earth' }, edits: [] }),
        JSON.stringify(rules),
        Date.now(),
      ],
    );
    if (!(await this.engine(PUBLIC_ROOM_ID))) throw new Error('The public world could not be loaded');
  }

  engine(id: string): Promise<Engine | null> {
    const ready = this.engines.get(id);
    if (ready) return Promise.resolve(ready);
    let pending = this.loading.get(id);
    if (!pending) {
      pending = this.load(id).finally(() => this.loading.delete(id));
      this.loading.set(id, pending);
    }
    return pending;
  }

  async find(id: string): Promise<RoomRecord | null> {
    const [row] = await this.db.query<Row>('SELECT * FROM rooms WHERE id = $1', [id]);
    return row ? recordOf(row) : null;
  }

  private async load(id: string): Promise<Engine | null> {
    const record = await this.find(id);
    if (!record) return null;
    const isPublic = id === PUBLIC_ROOM_ID;
    const rules: Rules = isPublic
      ? { ...DEFAULT_RULES, seasonMs: this.options.publicSeasonDays * 86_400_000 }
      : toRules(record.rules);
    const atlas = makeAtlas(this.options.earth, record.map);
    const hub = new Hub(this.options.gateway);
    const world = new World(await loadWorld(this.db, id), {
      atlas,
      rules,
      isPublic,
      now: this.options.now,
      isOnline: (player) => hub.isOnline(player),
      isFocusing: (player) => this.options.gateway.isFocusing(player),
    });
    const persister = new Persister(
      (batch) => saveWorld(this.db, id, batch),
      () => world.drainChanges(),
    );
    let regions: RegionSummary[] | null = null;
    const engine: Engine = {
      record,
      rules,
      atlas,
      mapKey: `${id}:${createHash('sha1').update(JSON.stringify(record.map)).digest('base64url')}`,
      regions: () => {
        regions ??= this.regionsFor(record.map, atlas);
        return regions;
      },
      world,
      hub,
      persister,
      idleSince: Date.now(),
    };
    hub.attach(engine);
    this.engines.set(id, engine);
    await persister.flush();
    log.info('room loaded', { room: id, players: world.playerCount() });
    return engine;
  }

  /** Saves and releases rooms nobody has been in for a while. */
  async unloadIdle(now = Date.now(), after = IDLE_UNLOAD_MS) {
    for (const engine of this.loaded()) {
      if (engine.record.id === PUBLIC_ROOM_ID) continue;
      if (engine.hub.size > 0) engine.idleSince = now;
      else if (now - engine.idleSince >= after) {
        await engine.persister.flush();
        if (engine.persister.healthy && engine.hub.size === 0) this.engines.delete(engine.record.id);
      }
    }
  }

  async isMember(roomId: string, accountId: string) {
    return (
      (await this.db.query('SELECT 1 FROM players WHERE room_id = $1 AND id = $2', [roomId, accountId]))
        .length > 0
    );
  }

  private async identity(accountId: string): Promise<Identity> {
    const [row] = await this.db.query<Row>(
      'SELECT id, game_id, name, color, avatar FROM accounts WHERE id = $1',
      [accountId],
    );
    if (!row) throw new HttpError(404, 'Account not found.');
    return { id: row.id, gameId: row.game_id, name: row.name, color: row.color, avatar: row.avatar };
  }

  /** Puts a player into a room, creating their state there. */
  async enroll(engine: Engine, accountId: string) {
    if (engine.world.hasPlayer(accountId)) return;
    const identity = await this.identity(accountId);
    // Checked again after the wait, so two requests cannot both take the last place.
    if (engine.world.hasPlayer(accountId)) return;
    if (engine.world.playerCount() >= engine.rules.maxPlayers) throw new HttpError(409, 'This room is full.');
    engine.world.addPlayer(identity);
    await engine.persister.flush();
  }

  async create(
    ownerId: string,
    input: {
      name: string;
      description: string;
      visibility: Visibility;
      verification: Verification;
      purpose: PurposeId;
      map: MapSpec;
      rules: RoomRules;
    },
  ): Promise<RoomSummary> {
    const [owned] = await this.db.query<{ n: string }>(
      'SELECT count(*) AS n FROM rooms WHERE owner_id = $1',
      [ownerId],
    );
    if (Number(owned?.n) >= MAX_ROOMS_PER_OWNER) {
      throw new HttpError(409, `You can run up to ${MAX_ROOMS_PER_OWNER} rooms. Delete one first.`);
    }
    this.assertPlayable(input.map);
    const id = `r_${randomBytes(9).toString('base64url')}`;
    const code = newInviteCode();
    await this.db.query(
      `INSERT INTO rooms (id, code, name, description, visibility, owner_id, map, rules, created_at, purpose, verification)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
      [
        id,
        code,
        input.name,
        input.description,
        input.visibility,
        ownerId,
        JSON.stringify(input.map),
        JSON.stringify(input.rules),
        Date.now(),
        input.purpose,
        input.verification,
      ],
    );
    const engine = (await this.engine(id)) as Engine;
    await this.enroll(engine, ownerId);
    return this.summary(id, ownerId);
  }

  private assertPlayable(map: MapSpec) {
    const cells = sampleCells(map);
    if (!cells) return;
    const atlas = makeAtlas(this.options.earth, map);
    let land = 0;
    for (const cell of cells) if (atlas.get(cell) && ++land >= MIN_LAND_SAMPLES) return;
    throw new HttpError(400, 'That map has too little land to play on. Widen it or choose another place.');
  }

  /** What Landfall needs to know about a room's ground. */
  private regionsFor(map: MapSpec, atlas: Atlas): RegionSummary[] {
    const base = map.base;
    if (base.kind === 'earth') return this.options.earth.regions();
    if (base.kind === 'region') {
      const centre = cellAt(base.lat, base.lng);
      const reach = base.radiusKm / CELL_SPACING_KM;
      return this.options.earth.regions().flatMap((region) => {
        const samples = region.samples.filter((c) => distance(centre, c) <= reach && atlas.get(c));
        return samples.length ? [{ samples, richness: region.richness }] : [];
      });
    }
    return summariseCells(atlas, sampleCells(map, 8000) ?? []);
  }

  async join(accountId: string, code: string): Promise<RoomSummary> {
    const [row] = await this.db.query<{ id: string }>('SELECT id FROM rooms WHERE code = $1', [code]);
    if (!row) throw new HttpError(404, 'No room uses that invite code.');
    return this.joinById(accountId, row.id);
  }

  async isBanned(roomId: string, accountId: string) {
    return (
      (
        await this.db.query('SELECT 1 FROM room_bans WHERE room_id = $1 AND account_id = $2', [
          roomId,
          accountId,
        ])
      ).length > 0
    );
  }

  private async assertOpenTo(record: RoomRecord, accountId: string) {
    if (await this.isBanned(record.id, accountId)) {
      throw new HttpError(403, 'You have been removed from this room.');
    }
    if (record.archived) throw new HttpError(409, 'This room is archived and takes no new members.');
  }

  private async joinById(accountId: string, id: string) {
    const record = await this.find(id);
    if (!record) throw new HttpError(404, 'That room no longer exists.');
    if (!(await this.isMember(id, accountId))) {
      await this.assertOpenTo(record, accountId);
      const [joined] = await this.db.query<{ n: string }>('SELECT count(*) AS n FROM players WHERE id = $1', [
        accountId,
      ]);
      if (Number(joined?.n) > MEMBERSHIP_LIMIT)
        throw new HttpError(409, 'You are in too many rooms. Leave one first.');
    }
    const engine = await this.engine(id);
    if (!engine) throw new HttpError(404, 'That room no longer exists.');
    await this.enroll(engine, accountId);
    await this.db.query('DELETE FROM room_requests WHERE room_id = $1 AND account_id = $2', [id, accountId]);
    return this.summary(id, accountId);
  }

  /** A public room can be joined without its code; one that asks for approval records a request. */
  async joinListed(accountId: string, id: string, note = ''): Promise<RoomSummary> {
    const record = await this.find(id);
    if (!record || record.visibility === 'private')
      throw new HttpError(404, 'That room is private. Ask for its invite code.');
    if (record.visibility === 'public' || (await this.isMember(id, accountId))) {
      return this.joinById(accountId, id);
    }
    await this.assertOpenTo(record, accountId);
    const [waiting] = await this.db.query<{ n: string }>(
      'SELECT count(*) AS n FROM room_requests WHERE room_id = $1',
      [id],
    );
    if (Number(waiting?.n) >= MAX_OPEN_REQUESTS) {
      throw new HttpError(409, 'This room has too many requests waiting. Try again later.');
    }
    await this.db.query(
      'INSERT INTO room_requests VALUES ($1, $2, $3, $4) ON CONFLICT (room_id, account_id) DO UPDATE SET note = $3',
      [id, accountId, note, Date.now()],
    );
    if (record.ownerId) {
      this.options.gateway.toPlayer(record.ownerId, {
        type: 'notice',
        text: `Someone asked to join ${record.name}.`,
        tone: 'info',
      });
      this.options.gateway.notify(record.ownerId, {
        title: 'Someone is at the gate',
        body: `A new request to join ${record.name}.`,
        channel: 'rooms',
        data: { kind: 'request', room: record.id },
      });
    }
    return this.summary(id, accountId);
  }

  /** Owner, moderator, or neither. */
  async roleOf(record: RoomRecord, accountId: string): Promise<'owner' | 'moderator' | null> {
    if (record.ownerId === accountId) return 'owner';
    const rows = await this.db.query('SELECT 1 FROM room_moderators WHERE room_id = $1 AND account_id = $2', [
      record.id,
      accountId,
    ]);
    return rows.length ? 'moderator' : null;
  }

  /** A record of what the people running a room did, so its owner can check. */
  async audit(roomId: string, actorId: string, action: string, detail: string) {
    await this.db.query(
      'INSERT INTO room_audit (room_id, actor_id, action, detail, at) VALUES ($1, $2, $3, $4, $5)',
      [roomId, actorId, action, detail.slice(0, 300), Date.now()],
    );
    await this.db.query(
      `DELETE FROM room_audit WHERE room_id = $1 AND id < (
         SELECT id FROM room_audit WHERE room_id = $1 ORDER BY id DESC OFFSET $2 LIMIT 1)`,
      [roomId, AUDIT_KEPT],
    );
  }

  /** Takes a player out of a room, whether they chose to go or were removed. */
  async evict(id: string, accountId: string, reason: string) {
    this.options.gateway.revoke(accountId, id);
    const engine = await this.engine(id);
    if (!engine) return;
    engine.hub.expel(accountId, reason);
    engine.world.removePlayer(accountId);
    // Pending changes are written first, so nothing can recreate the player afterwards.
    await engine.persister.flush();
    await this.db.query('DELETE FROM players WHERE room_id = $1 AND id = $2', [id, accountId]);
    await this.db.query('DELETE FROM room_moderators WHERE room_id = $1 AND account_id = $2', [
      id,
      accountId,
    ]);
  }

  /** Saves a room and loads it again, so changed settings or ground take effect. */
  async reload(id: string, reason: string) {
    const engine = this.engines.get(id);
    if (!engine) return;
    await engine.persister.flush();
    this.engines.delete(id);
    engine.hub.close(reason, true);
  }

  async leave(accountId: string, id: string) {
    if (id === PUBLIC_ROOM_ID) throw new HttpError(400, 'Everyone belongs to the public world.');
    const record = await this.find(id);
    if (record?.ownerId === accountId) {
      throw new HttpError(400, 'You run this room. Hand it to someone else or delete it.');
    }
    await this.evict(id, accountId, 'You left this room.');
  }

  async remove(accountId: string, id: string) {
    const record = await this.find(id);
    if (!record || record.ownerId !== accountId)
      throw new HttpError(404, 'You do not run a room with that ID.');
    const engine = this.engines.get(id);
    if (engine) {
      engine.hub.close('This room was deleted by its owner.');
      this.engines.delete(id);
      await engine.persister.flush();
    }
    await this.db.query('DELETE FROM rooms WHERE id = $1', [id]);
  }

  /** The owner can repaint the map while nobody holds land. */
  async paint(accountId: string, id: string, edits: MapSpec['edits']) {
    const record = await this.find(id);
    if (!record || record.ownerId !== accountId)
      throw new HttpError(404, 'You do not run a room with that ID.');
    const engine = (await this.engine(id)) as Engine;
    if (engine.world.capitalCells().length) {
      throw new HttpError(409, 'The map can only change while nobody holds land. Wait for the next season.');
    }
    const map: MapSpec = { base: record.map.base, edits };
    this.assertPlayable(map);
    await engine.persister.flush();
    await this.db.query('UPDATE rooms SET map = $2 WHERE id = $1', [id, JSON.stringify(map)]);
    await this.reload(id, 'The map was repainted. Reconnecting.');
    return this.summary(id, accountId);
  }

  async summary(id: string, viewer: string | null): Promise<RoomSummary> {
    const [found] = await this.summaries('r.id = $1', [id], viewer, 1);
    if (!found) throw new HttpError(404, 'That room no longer exists.');
    return found;
  }

  async overview(viewer: string | null) {
    const mine = viewer
      ? await this.summaries(
          'r.id <> $1 AND EXISTS (SELECT 1 FROM players m WHERE m.room_id = r.id AND m.id = $2)',
          [PUBLIC_ROOM_ID, viewer],
          viewer,
          MEMBERSHIP_LIMIT,
        )
      : [];
    const listed = await this.summaries(
      "r.visibility <> 'private' AND NOT r.archived",
      [],
      viewer,
      LISTED_LIMIT,
    );
    return { mine, listed };
  }

  /** Every public room, searchable by name or description. */
  async directory(
    viewer: string | null,
    query: { q: string; purpose: string; sort: DirectorySort; page: number },
  ): Promise<RoomPage> {
    const order = {
      new: 'r.created_at DESC',
      members: 'members DESC, r.created_at DESC',
      active: 'active DESC, members DESC, r.created_at DESC',
    }[query.sort];
    // The wildcards are escaped, so a search for "100%" means just that.
    const like = query.q ? `%${query.q.replace(/[\\%_]/g, '\\$&')}%` : '';
    const found = await this.summaries(
      `r.visibility <> 'private' AND NOT r.archived
       AND ($1 = '' OR r.name ILIKE $1 OR r.description ILIKE $1) AND ($2 = '' OR r.purpose = $2)`,
      [like, query.purpose],
      viewer,
      DIRECTORY_PAGE + 1,
      order,
      query.page * DIRECTORY_PAGE,
    );
    return { rooms: found.slice(0, DIRECTORY_PAGE), more: found.length > DIRECTORY_PAGE };
  }

  private async summaries(
    where: string,
    params: unknown[],
    viewer: string | null,
    limit: number,
    order = 'r.created_at DESC',
    offset = 0,
  ): Promise<RoomSummary[]> {
    // One query for the whole list, including what the viewer is to each room.
    const who = `$${params.length + 1}::text`;
    const rows = await this.db.query<Row>(
      `SELECT r.*, a.game_id AS owner_game_id, a.name AS owner_name,
         EXISTS (SELECT 1 FROM players v WHERE v.room_id = r.id AND v.id = ${who}) AS is_member,
         EXISTS (SELECT 1 FROM room_moderators d WHERE d.room_id = r.id AND d.account_id = ${who}) AS is_moderator,
         EXISTS (SELECT 1 FROM room_requests q WHERE q.room_id = r.id AND q.account_id = ${who}) AS has_requested,
         (SELECT count(*) FROM players p WHERE p.room_id = r.id) AS members,
         (SELECT count(*) FROM players p WHERE p.room_id = r.id AND p.last_seen > ${Date.now() - 7 * 86_400_000}) AS active
       FROM rooms r LEFT JOIN accounts a ON a.id = r.owner_id
       WHERE ${where} ORDER BY ${order} LIMIT ${Math.floor(limit)} OFFSET ${Math.floor(offset)}`,
      [...params, viewer],
    );
    return rows.map((row): RoomSummary => {
      const record = recordOf(row);
      const isMember: boolean = row.is_member;
      const isOwner = !!viewer && record.ownerId === viewer;
      const role = isOwner ? 'owner' : row.is_moderator ? 'moderator' : isMember ? 'member' : null;
      // A private room's map and details are for its members.
      return {
        id: record.id,
        name: record.name,
        description: record.description,
        visibility: record.visibility,
        verification: record.verification,
        announcement: record.visibility === 'private' && !isMember ? '' : record.announcement,
        archived: record.archived,
        role,
        requested: !isMember && row.has_requested,
        purpose: record.purpose,
        owner: row.owner_game_id ? { gameId: row.owner_game_id, name: row.owner_name } : null,
        members: Number(row.members),
        online: this.engines.get(record.id)?.hub.playersOnline ?? 0,
        map: record.map,
        rules: record.rules,
        createdAt: record.createdAt,
        code: isMember || isOwner ? record.code : null,
        isMember,
        isOwner,
      };
    });
  }

  updateIdentity(accountId: string, change: { color?: string; avatar?: Identity['avatar'] }) {
    for (const engine of this.loaded()) {
      if (!engine.world.hasPlayer(accountId)) continue;
      engine.world.setIdentity(accountId, change);
      engine.hub.playerChanged(accountId);
    }
  }

  async close() {
    await Promise.all(this.loaded().map((e) => e.persister.shutdown()));
    this.engines.clear();
  }
}
