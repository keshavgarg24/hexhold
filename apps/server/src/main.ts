import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { startApp } from './app';
import { loadConfig } from './config';
import { openEmbedded, openPostgres } from './db/db';
import { DiskEarth } from './earth/earth';
import { log } from './log';

async function main() {
  try {
    process.loadEnvFile();
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
  }
  const config = loadConfig(process.env);

  // These paths resolve the same way from src/ in development and from dist/ in production.
  const web = (path: string) => fileURLToPath(new URL(`../../web/${path}`, import.meta.url));
  const built = existsSync(web('dist/index.html'));
  const worldDir = config.WORLD_DIR || web('public/world');
  const paths = {
    webRoot: built ? web('dist') : null,
    // With a CDN in front of the map, this server does not hand the files out itself.
    worldRoot: built && !config.WORLD_PUBLIC_URL ? worldDir : null,
  };
  const earth = new DiskEarth(worldDir);
  log.info('world ready', { landCells: earth.landCells });

  let shutdown: (code: number) => void = (code) => process.exit(code);
  const db = config.DATABASE_URL
    ? await openPostgres(config.DATABASE_URL, () => {
        log.error('lost the database lock, stopping');
        shutdown(1);
      })
    : await openEmbedded(config.DATA_DIR);
  if (!config.DATABASE_URL) log.info('using the embedded database', { directory: config.DATA_DIR });

  const app = await startApp(config, db, paths, earth);
  log.info('listening', { port: app.port, season: app.rooms.publicWorld.world.season.number });

  let stopping = false;
  shutdown = (code) => {
    if (stopping) return;
    stopping = true;
    setTimeout(() => process.exit(1), 10_000).unref();
    void app.stop().then(() => process.exit(code));
  };
  // After an unexpected fault the process cannot be trusted: save, exit and let the supervisor restart it.
  process.on('uncaughtException', (error) => {
    log.error('uncaught exception', { error: error.stack });
    shutdown(1);
  });
  process.on('unhandledRejection', (reason) => {
    log.error('unhandled rejection', { error: reason instanceof Error ? reason.stack : String(reason) });
    shutdown(1);
  });
  process.on('SIGTERM', () => shutdown(0));
  process.on('SIGINT', () => shutdown(0));
}

main().catch((error: Error) => {
  log.error('failed to start', { error: error.message });
  process.exit(1);
});
