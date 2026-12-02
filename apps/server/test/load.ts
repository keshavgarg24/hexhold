/*
 * Drives many simulated players against a real server running in its own process.
 *
 *   PLAYERS=500 SECONDS=60 DATABASE_URL=postgres://… pnpm load
 *
 * Without DATABASE_URL the server uses a throwaway embedded database.
 */
import { type ChildProcess, execFileSync, spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { monitorEventLoopDelay } from 'node:perf_hooks';
import {
  type Account,
  BANNER_COLORS,
  DEFAULT_RULES,
  type ServerMessage,
  cellAt,
  chunkOf,
  distance,
  neighbors,
  wonderAt,
} from '@hexhold/shared';
import { gridDisk, gridRingUnsafe } from 'h3-js';
import WebSocket from 'ws';
import { atlas } from './helpers';

const PLAYERS = Number(process.env.PLAYERS ?? 300);
const SECONDS = Number(process.env.SECONDS ?? 45);
const PORT = Number(process.env.LOAD_PORT ?? 3199);
const BASE = `http://127.0.0.1:${PORT}`;
const MOVE_EVERY_MS = 3000;
const HUBS: [number, number][] = [
  [48.1, 11.6],
  [52.5, 13.4],
  [41.9, -87.6],
  [28.6, 77.2],
  [35.7, 139.7],
  [-23.5, -46.6],
  [30.0, 31.2],
  [55.7, 37.6],
  [-33.9, 151.2],
  [19.4, -99.1],
  [6.5, 3.4],
  [39.9, 116.4],
  [39.0, -95.0],
  [47.0, 2.5],
  [23.0, 85.0],
  [-12.0, -45.0],
  [33.0, 112.0],
  [52.0, 30.0],
  [9.0, 8.0],
  [32.0, -100.0],
];

const scratch = mkdtempSync(join(tmpdir(), 'hexhold-load-'));
const server: ChildProcess = spawn(process.execPath, ['--import', 'tsx', 'src/main.ts'], {
  cwd: new URL('..', import.meta.url).pathname,
  env: {
    ...process.env,
    NODE_ENV: 'development',
    PORT: String(PORT),
    DATA_DIR: join(scratch, 'db'),
    ACCOUNTS_PER_IP_PER_HOUR: '100000',
    SIGNUP_WORK_BITS: '0',
    MAX_CONNECTIONS: process.env.MAX_CONNECTIONS ?? '20000',
    MAX_CONNECTIONS_PER_IP: '100000',
  },
  stdio: ['ignore', 'ignore', 'pipe'],
});
// The server writes its error lines to stderr.
const serverErrors: string[] = [];
server.stderr?.on('data', (chunk) => {
  process.stderr.write(chunk);
  for (const line of String(chunk).split('\n')) if (line.includes('"level":"error"')) serverErrors.push(line);
});

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const percentile = (values: number[], p: number) => {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted.length
    ? Math.round(sorted[Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length))] as number)
    : 0;
};

async function waitForServer() {
  for (let i = 0; i < 120; i++) {
    try {
      if ((await fetch(`${BASE}/ready`)).ok) return;
    } catch {
      // Not listening yet.
    }
    await sleep(500);
  }
  throw new Error('The server did not become ready');
}

interface Bot {
  socket: WebSocket;
  id: string;
  held: string[];
  waiting: Map<string, number>;
}

const latencies: number[] = [];
const health: number[] = [];
const errors = new Map<string, number>();
let received = 0;
let bytes = 0;
let moves = 0;

// Every bot gets its own patch of land, spread around many busy places. Candidates are taken from
// widening rings, and each must keep the space the rules ask for between capitals.
const SPACING = DEFAULT_RULES.capitalSpacing + 2;
const RING_STEP = 15;
const searches = HUBS.map(([lat, lng]) => ({
  centre: cellAt(lat, lng),
  ring: 0,
  waiting: [] as string[],
  homes: [] as string[],
}));

function homeFor(i: number): string {
  const search = searches[i % HUBS.length] as (typeof searches)[number];
  while (search.ring < 1500) {
    const cell = search.waiting.pop();
    if (!cell) {
      search.ring += RING_STEP;
      search.waiting = gridRingUnsafe(search.centre, search.ring).filter((_, k) => k % RING_STEP === 0);
      continue;
    }
    if (!atlas.get(cell) || wonderAt(cell) || search.homes.some((h) => distance(h, cell) < SPACING)) continue;
    search.homes.push(cell);
    return cell;
  }
  throw new Error('No room left for another capital');
}

async function join_(i: number): Promise<Bot> {
  const response = await fetch(`${BASE}/api/accounts`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: `Load_${i}`, color: BANNER_COLORS[i % BANNER_COLORS.length], agreed: true }),
  });
  if (!response.ok) throw new Error(`register failed: ${response.status} ${await response.text()}`);
  const account = (await response.json()) as Account;
  const socket = new WebSocket(`ws://127.0.0.1:${PORT}/ws`);
  const bot: Bot = { socket, id: '', held: [], waiting: new Map() };
  await new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('sign in timed out')), 30_000);
    socket.on('open', () => socket.send(JSON.stringify({ type: 'hello', token: account.token })));
    socket.on('error', reject);
    socket.on('message', (data) => {
      received++;
      bytes += (data as Buffer).length;
      const message = JSON.parse(String(data)) as ServerMessage;
      if (message.type === 'welcome') {
        bot.id = message.self.id;
        clearTimeout(timer);
        resolve();
      } else if (message.type === 'cells' && message.action?.by === bot.id) {
        for (const change of message.changes) {
          const sent = bot.waiting.get(change.cell);
          if (sent === undefined) continue;
          latencies.push(performance.now() - sent);
          bot.waiting.delete(change.cell);
          bot.held.push(change.cell);
        }
      } else if (message.type === 'error') {
        errors.set(message.message, (errors.get(message.message) ?? 0) + 1);
      }
    });
  });
  return bot;
}

function act(bot: Bot, home: string) {
  let target = home;
  if (bot.held.length) {
    const from = bot.held[Math.floor(Math.random() * bot.held.length)] as string;
    const open = neighbors(from).filter((c) => atlas.get(c) && !bot.held.includes(c));
    const next = open[Math.floor(Math.random() * open.length)];
    if (!next) return;
    target = next;
  }
  bot.waiting.set(target, performance.now());
  moves++;
  bot.socket.send(JSON.stringify({ type: 'move', cell: target }));
  bot.socket.send(JSON.stringify({ type: 'hover', cell: target }));
}

const serverCpu = () =>
  Number(
    execFileSync('ps', ['-o', '%cpu=', '-p', String(server.pid)])
      .toString()
      .trim(),
  );

const serverMemory = () =>
  Math.round(
    Number(
      execFileSync('ps', ['-o', 'rss=', '-p', String(server.pid)])
        .toString()
        .trim(),
    ) / 1024,
  );

async function run() {
  await waitForServer();
  const homes = Array.from({ length: PLAYERS }, (_, i) => homeFor(i));
  const bots: Bot[] = [];
  const joinStarted = performance.now();
  for (let i = 0; i < PLAYERS; i += 20) {
    bots.push(
      ...(await Promise.all(Array.from({ length: Math.min(20, PLAYERS - i) }, (_, k) => join_(i + k)))),
    );
  }
  const joinSeconds = (performance.now() - joinStarted) / 1000;
  bots.forEach((bot, i) => {
    const home = homes[i] as string;
    const view = [...new Set(gridDisk(home, 40).map(chunkOf))].slice(0, 90);
    bot.socket.send(JSON.stringify({ type: 'watch', chunks: view }));
  });
  await sleep(1500);
  received = 0;
  bytes = 0;

  let peakMemory = 0;
  // When this program itself falls behind, its timings overstate how slow the server is, so both are shown.
  const ownDelay = monitorEventLoopDelay({ resolution: 10 });
  ownDelay.enable();
  const cpu: number[] = [];
  const started = Date.now();
  const players = bots.map(async (bot, i) => {
    await sleep(Math.random() * MOVE_EVERY_MS);
    while (Date.now() - started < SECONDS * 1000) {
      act(bot, homes[i] as string);
      await sleep(MOVE_EVERY_MS * (0.7 + Math.random() * 0.6));
    }
  });
  const monitor = (async () => {
    while (Date.now() - started < SECONDS * 1000) {
      const at = performance.now();
      await fetch(`${BASE}/ready`).catch(() => null);
      health.push(performance.now() - at);
      peakMemory = Math.max(peakMemory, serverMemory());
      cpu.push(serverCpu());
      await sleep(1000);
    }
  })();
  await Promise.all([...players, monitor]);
  await sleep(3000);

  const connected = bots.filter((b) => b.socket.readyState === WebSocket.OPEN).length;
  const unanswered = bots.reduce((sum, b) => sum + b.waiting.size, 0);
  console.log(
    `Players: ${PLAYERS} (still connected: ${connected}). Signed up and connected in ${joinSeconds.toFixed(1)}s`,
  );
  console.log(
    `Moves sent: ${moves} over ${SECONDS}s (${(moves / SECONDS).toFixed(0)}/s). Confirmed: ${latencies.length}. Unconfirmed: ${unanswered}`,
  );
  console.log(
    `Move round trip ms: p50 ${percentile(latencies, 50)}, p95 ${percentile(latencies, 95)}, p99 ${percentile(latencies, 99)}, max ${percentile(latencies, 100)}`,
  );
  console.log(`Health check ms: p50 ${percentile(health, 50)}, p99 ${percentile(health, 99)}`);
  console.log(
    `Messages to clients: ${(received / SECONDS).toFixed(0)}/s, ${(bytes / SECONDS / 1_000_000).toFixed(1)} MB/s`,
  );
  ownDelay.disable();
  console.log(
    `Server CPU (one core is 100): typical ${percentile(cpu, 50)}, peak ${percentile(cpu, 100)}. This test program fell behind by up to ${Math.round(ownDelay.percentile(99) / 1e6)} ms (p99)`,
  );
  console.log(`Server peak memory: ${peakMemory} MB. Server errors logged: ${serverErrors.length}`);
  if (errors.size) console.log('Refusals:', Object.fromEntries(errors));
  if (serverErrors.length) console.log(serverErrors.slice(0, 3).join('\n'));
  for (const bot of bots) bot.socket.close();
}

try {
  await run();
} finally {
  server.kill('SIGTERM');
  await new Promise((r) => server.once('exit', r));
  rmSync(scratch, { recursive: true, force: true });
}
process.exit(0);
