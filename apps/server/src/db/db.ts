import { mkdirSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import pg from 'pg';
import { log } from '../log';
import { MIGRATIONS } from './migrations';

export interface Sql {
  query<Row = Record<string, unknown>>(text: string, params?: unknown[]): Promise<Row[]>;
}

export interface Db extends Sql {
  transaction<T>(work: (sql: Sql) => Promise<T>): Promise<T>;
  healthy(): Promise<boolean>;
  close(): Promise<void>;
}

const CONNECT_ATTEMPTS = 20;

/** The database may start a little after the app, as it does after a reboot. */
async function waitFor(pool: pg.Pool) {
  for (let attempt = 1; ; attempt++) {
    try {
      await pool.query('SELECT 1');
      return;
    } catch (error) {
      if (attempt >= CONNECT_ATTEMPTS) throw error;
      log.warn('waiting for the database', { attempt, error: (error as Error).message });
      await new Promise((resolve) => setTimeout(resolve, Math.min(5000, attempt * 500)));
    }
  }
}

const AUTHORITY_LOCK = 0x46415248;

async function migrate(exec: (text: string) => Promise<unknown>, sql: Sql) {
  await exec('CREATE TABLE IF NOT EXISTS schema_migrations (version INTEGER PRIMARY KEY)');
  const done = new Set(
    (await sql.query<{ version: number }>('SELECT version FROM schema_migrations')).map((r) => r.version),
  );
  for (const [index, statements] of MIGRATIONS.entries()) {
    const version = index + 1;
    if (done.has(version)) continue;
    await exec(`BEGIN; ${statements}; INSERT INTO schema_migrations VALUES (${version}); COMMIT;`);
    log.info('database migrated', { version });
  }
}

/** A real PostgreSQL server, for production. */
export async function openPostgres(connectionString: string, onLockLost: () => void): Promise<Db> {
  const pool = new pg.Pool({
    connectionString,
    max: 12,
    connectionTimeoutMillis: 5000,
    // A query that hangs must not hold a connection, and eventually every request, hostage.
    statement_timeout: 15_000,
    idle_in_transaction_session_timeout: 15_000,
  });
  pool.on('error', (error) => log.error('database connection error', { error: error.message }));
  await waitFor(pool);

  // The world lives in one process; a second writer on the same database would corrupt it.
  const lock = await pool.connect();
  const { rows } = await lock.query('SELECT pg_try_advisory_lock($1) AS held', [AUTHORITY_LOCK]);
  if (!rows[0]?.held) {
    lock.release();
    await pool.end();
    throw new Error('Another holdyour.space server is already running against this database');
  }
  lock.on('error', onLockLost);

  const db: Db = {
    query: async <Row>(text: string, params?: unknown[]) => (await pool.query(text, params)).rows as Row[],
    async transaction(work) {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const result = await work({
          query: async <Row>(text: string, params?: unknown[]) =>
            (await client.query(text, params)).rows as Row[],
        });
        await client.query('COMMIT');
        return result;
      } catch (error) {
        await client.query('ROLLBACK').catch(() => {});
        throw error;
      } finally {
        client.release();
      }
    },
    async healthy() {
      try {
        await pool.query('SELECT 1');
        return true;
      } catch {
        return false;
      }
    },
    async close() {
      lock.release(true);
      await pool.end();
    },
  };
  await migrate((text) => lock.query(text), db);
  return db;
}

/** PostgreSQL compiled to WebAssembly: real SQL with no server to install. */
export async function openEmbedded(directory?: string): Promise<Db> {
  if (directory) mkdirSync(directory, { recursive: true });
  const lite = await PGlite.create(directory);
  let open = true;
  const db: Db = {
    query: async <Row>(text: string, params?: unknown[]) => (await lite.query<Row>(text, params)).rows,
    transaction: (work) =>
      lite.transaction((tx) =>
        work({
          query: async <Row>(text: string, params?: unknown[]) => (await tx.query<Row>(text, params)).rows,
        }),
      ) as Promise<never>,
    healthy: async () => open,
    async close() {
      open = false;
      await lite.close();
    },
  };
  await migrate((text) => lite.exec(text), db);
  return db;
}
