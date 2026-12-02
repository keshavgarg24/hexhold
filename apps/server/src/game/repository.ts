import type { SeasonResult, SupplyLevel } from '@hexhold/shared';
import type { Db, Sql } from '../db/db';
import {
  type ChangeBatch,
  type PlayerState,
  RESULT_HISTORY,
  SHOUT_HISTORY,
  type WorldSnapshot,
  emptyStats,
} from './state';

type Row = Record<string, any>;

export async function loadWorld(db: Db, roomId: string): Promise<WorldSnapshot> {
  const [season] = await db.query<Row>('SELECT * FROM season WHERE room_id = $1', [roomId]);
  const players = await db.query<Row>(
    'SELECT p.*, a.game_id, a.name, a.color, a.avatar FROM players p JOIN accounts a ON a.id = p.id WHERE p.room_id = $1',
    [roomId],
  );
  const banners = await db.query<Row>('SELECT id, name, code FROM banners WHERE room_id = $1', [roomId]);
  const cells = await db.query<Row>('SELECT * FROM cells WHERE room_id = $1', [roomId]);
  const shouts = await db.query<Row>('SELECT * FROM shouts WHERE room_id = $1 ORDER BY at DESC LIMIT $2', [
    roomId,
    SHOUT_HISTORY,
  ]);
  const results = await db.query<Row>(
    'SELECT * FROM season_results WHERE room_id = $1 ORDER BY season DESC LIMIT $2',
    [roomId, RESULT_HISTORY],
  );

  return {
    season: season
      ? { number: season.number, startedAt: Number(season.started_at), endsAt: Number(season.ends_at) }
      : null,
    players: players.map(playerFromRow),
    banners: banners as WorldSnapshot['banners'],
    cells: cells.map((r) => [
      r.cell,
      {
        owner: r.owner_id,
        wall: r.wall,
        depot: r.depot,
        supply: r.supply as SupplyLevel,
        cutAt: r.cut_at === null ? null : Number(r.cut_at),
      },
    ]),
    shouts: shouts.reverse().map((r) => ({
      id: r.id,
      playerId: r.player_id,
      channel: r.channel,
      bannerId: r.banner_id,
      cell: r.cell,
      text: r.body,
      emote: r.emote,
      at: Number(r.at),
    })),
    history: results.map(
      (r): SeasonResult => ({ season: r.season, endedAt: Number(r.ended_at), winners: r.winners }),
    ),
  };
}

export function playerFromRow(r: Row): PlayerState {
  return {
    id: r.id,
    gameId: r.game_id,
    name: r.name,
    color: r.color,
    avatar: r.avatar,
    supplies: r.supplies,
    bannerId: r.banner_id,
    capital: r.capital,
    energy: { value: r.energy, at: Number(r.energy_at) },
    xp: r.xp,
    shieldUntil: Number(r.shield_until),
    bannerChangedAt: Number(r.banner_changed_at),
    resettledAt: Number(r.resettled_at),
    lastSeen: Number(r.last_seen),
    stats: { ...emptyStats(), ...r.stats },
    discoveries: r.discoveries,
    losses: r.losses,
    withered: r.withered,
  };
}

const playerRow = (roomId: string, p: PlayerState) => ({
  room_id: roomId,
  id: p.id,
  supplies: p.supplies,
  banner_id: p.bannerId,
  capital: p.capital,
  energy: p.energy.value,
  energy_at: Math.round(p.energy.at),
  xp: p.xp,
  shield_until: p.shieldUntil,
  banner_changed_at: p.bannerChangedAt,
  resettled_at: p.resettledAt,
  last_seen: p.lastSeen,
  stats: p.stats,
  discoveries: p.discoveries,
  losses: p.losses,
  withered: p.withered,
});

const PLAYER_COLUMNS = Object.keys(playerRow('', { energy: {} } as PlayerState));
const BATCH_ROWS = 2000;

async function insertRows(sql: Sql, statement: string, rows: unknown[]) {
  for (let i = 0; i < rows.length; i += BATCH_ROWS) {
    await sql.query(statement, [JSON.stringify(rows.slice(i, i + BATCH_ROWS))]);
  }
}

/** Applies the whole batch or none of it. */
export async function saveWorld(db: Db, roomId: string, batch: ChangeBatch) {
  await db.transaction(async (sql) => {
    // A room deleted while its last changes were queued has nothing left to save into.
    const room = await sql.query('SELECT 1 FROM rooms WHERE id = $1 FOR UPDATE', [roomId]);
    if (!room.length) return;
    if (batch.clearCells) await sql.query('DELETE FROM cells WHERE room_id = $1', [roomId]);
    if (batch.removedCells.length) {
      await sql.query(
        'DELETE FROM cells WHERE room_id = $2 AND cell IN (SELECT json_array_elements_text($1))',
        [JSON.stringify(batch.removedCells), roomId],
      );
    }
    if (batch.season) {
      const s = batch.season;
      await sql.query(
        `INSERT INTO season (room_id, number, started_at, ends_at) VALUES ($4, $1, $2, $3)
         ON CONFLICT (room_id) DO UPDATE SET number = $1, started_at = $2, ends_at = $3`,
        [s.number, s.startedAt, s.endsAt, roomId],
      );
    }
    await insertRows(
      sql,
      `INSERT INTO banners (id, room_id, name, code)
       SELECT * FROM json_to_recordset($1) AS r(id text, room_id text, name text, code text)
       ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name`,
      batch.banners.map((b) => ({ ...b, room_id: roomId })),
    );
    await insertRows(
      sql,
      `INSERT INTO players (${PLAYER_COLUMNS}) SELECT ${PLAYER_COLUMNS} FROM json_to_recordset($1) AS r(
         room_id text, id text, supplies int, banner_id text, capital text, energy int, energy_at bigint, xp int,
         shield_until bigint, banner_changed_at bigint, last_seen bigint, stats jsonb, discoveries jsonb,
         losses jsonb, withered int, resettled_at bigint)
       ON CONFLICT (room_id, id) DO UPDATE SET ${PLAYER_COLUMNS.slice(2).map((c) => `${c} = EXCLUDED.${c}`)}`,
      batch.players.map((p) => playerRow(roomId, p)),
    );
    await insertRows(
      sql,
      `INSERT INTO cells (room_id, cell, owner_id, wall, depot, supply, cut_at)
       SELECT * FROM json_to_recordset($1) AS r(
         room_id text, cell text, owner_id text, wall smallint, depot boolean, supply smallint, cut_at bigint)
       ON CONFLICT (room_id, cell) DO UPDATE SET owner_id = EXCLUDED.owner_id, wall = EXCLUDED.wall,
         depot = EXCLUDED.depot, supply = EXCLUDED.supply, cut_at = EXCLUDED.cut_at`,
      batch.cells.map(([cell, c]) => ({
        room_id: roomId,
        cell,
        owner_id: c.owner,
        wall: c.wall,
        depot: c.depot,
        supply: c.supply,
        cut_at: c.cutAt,
      })),
    );
    for (const id of batch.removedBanners) await sql.query('DELETE FROM banners WHERE id = $1', [id]);
    await insertRows(
      sql,
      `INSERT INTO shouts (id, room_id, player_id, channel, banner_id, cell, body, emote, at)
       SELECT * FROM json_to_recordset($1) AS r(
         id text, room_id text, player_id text, channel text, banner_id text, cell text, body text, emote jsonb, at bigint)
       ON CONFLICT (id) DO NOTHING`,
      batch.shouts.map((s) => ({
        id: s.id,
        room_id: roomId,
        player_id: s.playerId,
        channel: s.channel,
        banner_id: s.bannerId,
        cell: s.cell,
        body: s.text,
        emote: s.emote,
        at: s.at,
      })),
    );
    await insertRows(
      sql,
      `INSERT INTO season_results (room_id, season, ended_at, winners)
       SELECT * FROM json_to_recordset($1) AS r(room_id text, season int, ended_at bigint, winners jsonb)
       ON CONFLICT (room_id, season) DO NOTHING`,
      batch.results.map((r) => ({
        room_id: roomId,
        season: r.season,
        ended_at: r.endedAt,
        winners: r.winners,
      })),
    );
    if (batch.shouts.length) {
      await sql.query('DELETE FROM shouts WHERE room_id = $1 AND at < $2', [
        roomId,
        Date.now() - 7 * 86_400_000,
      ]);
    }
  });
}
