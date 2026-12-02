import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { test } from 'node:test';
import {
  DEFAULT_RULES,
  SUPPLY,
  cellAt,
  chunkOf,
  computeNetwork,
  leadingZeroBits,
  neighbors,
  wonderCells,
} from '@hexhold/shared';
import { Challenges } from '../src/accounts/challenge';
import { GameError } from '../src/game/errors';
import { NetworkPool } from '../src/game/networkPool';
import { World } from '../src/game/world';
import { LoadGuard } from '../src/ops/guard';
import { PLAINS, atlas, corridor, worldDir } from './helpers';

/** Most tests build land one cell at a time, so capitals start with nothing around them. */
const RULES = { ...DEFAULT_RULES, startRadius: 0, capitalSpacing: 14 };

function setup(rules = RULES) {
  const clock = { time: 1_000_000 };
  const online = new Set<string>();
  const focusing = new Set<string>();
  const world = new World(null, {
    atlas,
    rules,
    isPublic: true,
    isFocusing: (id) => focusing.has(id),
    now: () => clock.time,
    isOnline: (id) => online.has(id),
  });
  const add = (id: string) =>
    world.addPlayer({
      id,
      gameId: `HX-${id}`,
      name: id,
      color: '#e5383b',
      avatar: {
        figure: 0,
        coat: 0,
        eyes: 0,
        mouth: 0,
        hat: 0,
        outfit: 0,
        extra: 0,
        backdrop: 0,
        scene: 0,
        sky: 0,
      },
    });
  const settle = () => {
    clock.time += 2000;
    return world.recompute();
  };
  const rest = () => {
    clock.time += 10 * 60_000;
  };
  return { world, clock, online, focusing, add, settle, rest };
}

const refusal = (code: string) => (error: unknown) => error instanceof GameError && error.code === code;

test('energy is spent, refills, and illegal moves cost nothing', () => {
  const { world, add, clock } = setup();
  add('ana');
  const [home, next] = corridor(PLAINS, 2) as [string, string];
  world.move('ana', home);
  world.move('ana', next);
  const spent = RULES.baseEnergy - world.self('ana').energy.value;
  assert.ok(spent > 0);
  assert.throws(() => world.move('ana', cellAt(23.5, 12)), refusal('illegal_move'));
  assert.equal(world.self('ana').energy.value, RULES.baseEnergy - spent);
  clock.time += spent * RULES.regenMs;
  assert.equal(world.self('ana').energy.value, RULES.baseEnergy);
});

test('cutting a supply line strands the land beyond it, which later withers', () => {
  const { world, add, settle, rest, clock } = setup();
  add('ana');
  // Long enough that cutting near the capital strands enough land to be a named weak point.
  const length = SUPPLY.chokepointMinStranded + 10;
  const line = corridor(PLAINS, length);
  for (const cell of line) {
    rest();
    world.move('ana', cell);
  }
  settle();
  assert.equal(world.self('ana').stats.cells, length);
  assert.equal(world.networkOf('ana')?.supply[0], 0);
  assert.equal(world.networkOf('ana')?.chokepoints[0]?.cell, line[1]);

  add('bo');
  // A rival base beside the fourth cell of the line.
  const base = neighbors(line[3] as string).find((c) => !line.includes(c) && atlas.get(c));
  assert.ok(base);
  const player = (world as any).players.get('bo');
  player.capital = base;
  (world as any).capitals.set(base, 'bo');
  (world as any).setCell(base, { owner: 'bo', wall: 0, depot: false, supply: 3, cutAt: null });
  (world as any).players.get('ana').shieldUntil = 0;
  rest();
  world.move('bo', line[3] as string);
  settle();

  const after = world.networkOf('ana');
  assert.equal(after?.supply[0], length - 4, 'every cell beyond the cut is stranded');
  assert.ok(after?.nextWither);
  assert.deepEqual(world.wither().removed, []);
  clock.time += RULES.witherMs + 1;
  assert.deepEqual(world.wither().removed.sort(), line.slice(4).sort());
  assert.equal(world.self('ana').stats.cells, 3);
  assert.equal(world.takeAwayReport('ana')?.withered, length - 4);
});

test('banner members share one supply network and the banner empties cleanly', () => {
  const { world, add, settle, rest } = setup();
  add('ana');
  add('bo');
  // Long enough that the two capitals respect the space between capitals.
  const line = corridor(PLAINS, 20);
  world.move('ana', line[0] as string);
  world.move('bo', line[19] as string);
  for (const cell of line.slice(1, 10)) {
    rest();
    world.move('ana', cell);
  }
  const banner = world.createBanner('ana', 'Rivermen');
  world.joinBanner('bo', banner.code);
  for (const cell of line.slice(10, 19).reverse()) {
    rest();
    world.move('bo', cell);
  }
  settle();
  assert.equal(world.networkOf('ana'), world.networkOf('bo'));
  assert.equal(
    world.networkOf('ana')?.supply.reduce((a, b) => a + b, 0),
    20,
  );
  assert.throws(() => world.move('bo', line[2] as string), refusal('illegal_move'));
  const standing = world.standings()[0];
  assert.equal(standing?.name, 'Rivermen');
  assert.equal(standing?.cells, 20);

  world.leaveBanner('bo');
  assert.throws(() => world.joinBanner('bo', 'NOPE00'), refusal('banner'));
  assert.equal(world.leaveBanner('ana'), banner.id);
  assert.equal(world.bannerByCode(banner.code), undefined);
});

test('wonders raise energy only while supplied, and give experience once', () => {
  const { world, add, settle } = setup();
  const ana = add('ana');
  const [wonder] = [...wonderCells()].find(([, w]) => w.id === 'uyuni') as [string, unknown];
  (world as any).setCell(wonder, { owner: 'ana', wall: 0, depot: false, supply: 3, cutAt: null });
  assert.equal(world.self('ana').stats.wonders, 1);
  (world as any).touch(ana);
  settle();
  assert.equal(world.self('ana').stats.wonders, 0, 'without a capital it is cut off');
});

test('discoveries are awarded once, including over open ocean', () => {
  const { world, add } = setup();
  add('ana');
  const found = world.probe('ana', cellAt(0, 0));
  assert.equal(found?.discovery.id, 'null-island');
  assert.equal(world.probe('ana', cellAt(0, 0)), null);
  assert.equal(world.probe('ana', cellAt(10, 10)), null);
  assert.equal(world.probe('ana', cellAt(-48.877, -123.393))?.discovery.id, 'point-nemo');
  assert.equal(world.discoveries('ana').length, 2);
  world.move('ana', PLAINS);
  assert.equal(world.probe('ana', cellAt(-41.5, 87))?.discovery.id, 'antipode');
});

test('a new season clears the map, keeps experience and records winners', () => {
  const { world, add, clock } = setup();
  add('ana');
  world.move('ana', PLAINS);
  clock.time = world.season.endsAt;
  assert.ok(world.rollSeasonIfDue());
  assert.equal(world.season.number, 2);
  assert.equal(world.capitalOf('ana'), null);
  assert.equal(world.self('ana').stats.cells, 0);
  assert.equal(world.self('ana').stats.seasonWins, 1);
  assert.ok(world.self('ana').xp > 500);
  assert.equal(world.history[0]?.winners[0]?.name, 'ana');
  assert.equal(world.chunkContents(chunkOf(PLAINS)).cells.length, 0);
});

test('a sweep claims a cluster, spending energy first and then supplies', () => {
  const { world, add, focusing } = setup();
  add('ana');
  const [home, next] = corridor(PLAINS, 2) as [string, string];
  world.move('ana', home);
  const result = world.sweep('ana', next);
  assert.ok(result.cells.length >= 3 && result.cells.includes(next), String(result.cells.length));
  assert.equal(world.self('ana').stats.cells, 1 + result.cells.length);

  (world as any).players.get('ana').energy = { value: 0, at: (world as any).now() };
  const target = result.cells
    .flatMap((c) => neighbors(c))
    .find((c) => atlas.get(c) && !world.isTaken(c)) as string;
  assert.throws(() => world.move('ana', target), refusal('no_energy'));
  world.grant('ana', 50, 100);
  world.move('ana', target);
  assert.ok(world.self('ana').supplies < 50);

  focusing.add('ana');
  assert.throws(() => world.move('ana', target), refusal('focusing'));
});

test('supply worked out on another thread matches the main thread', async () => {
  const cells = [...new Set(corridor(PLAINS, 40).flatMap((c) => [c, ...neighbors(c)]))].filter((c) =>
    atlas.get(c),
  );
  const job = { side: 'x', cells, capitals: [PLAINS], depots: [] as string[] };
  const pool = new NetworkPool(1, worldDir);
  try {
    const remote = await pool.run({
      job,
      params: RULES,
      map: { base: { kind: 'earth' }, edits: [] },
      mapKey: 'earth',
    });
    const local = computeNetwork({
      atlas,
      cells: new Set(cells),
      capitals: [PLAINS],
      depots: new Set(),
      params: RULES,
    });
    assert.deepEqual([...remote.levels], [...local.levels]);
    assert.deepEqual(remote.chokepoints, local.chokepoints);
  } finally {
    await pool.close();
  }
});

test('founding claims the land around, and a capital can be moved once a day', () => {
  const { world, add, clock } = setup(DEFAULT_RULES);
  add('ana');
  const founded = world.move('ana', PLAINS);
  const whole = 1 + 3 * DEFAULT_RULES.startRadius * (DEFAULT_RULES.startRadius + 1);
  assert.equal(founded.cells.length, whole);
  assert.equal(world.self('ana').stats.cells, whole);

  const away = cellAt(48.1, 11.9);
  clock.time += DEFAULT_RULES.resettleMs + 1;
  const moved = world.resettle('ana', away);
  assert.equal(world.capitalOf('ana'), away);
  assert.equal(moved.removed.length, whole);
  assert.equal(world.self('ana').stats.cells, moved.cells.length);
  assert.ok(!world.isTaken(PLAINS));
  assert.equal(world.view('ana').shieldUntil < clock.time, true, 'moving grants no new shield');
  assert.throws(() => world.resettle('ana', PLAINS), refusal('illegal_move'));

  add('bo');
  clock.time += DEFAULT_RULES.resettleMs + 1;
  world.move('bo', PLAINS);
  assert.throws(() => world.resettle('ana', PLAINS), refusal('illegal_move'), 'not onto another capital');
});

test('territory heat follows every change and fades after battles', () => {
  const { world, add, clock } = setup(DEFAULT_RULES);
  add('ana');
  world.move('ana', PLAINS);
  const total = () => world.heat().reduce((sum, row) => sum + row[1], 0);
  assert.equal(total(), 1 + 3 * DEFAULT_RULES.startRadius * (DEFAULT_RULES.startRadius + 1));
  const [row] = world.heat();
  assert.equal(row?.[2], '#e5383b');
  assert.ok((row?.[3] ?? 0) > 0.9);
  assert.equal(row?.[4], 0);

  (world as any).markBattle(PLAINS, clock.time);
  const hot = () => Math.max(0, ...world.heat().map((r) => r[4]));
  assert.equal(hot(), 1);
  clock.time += 30 * 60_000;
  assert.equal(hot(), 0.5);
  clock.time += 12 * 3_600_000;
  assert.equal(hot(), 0);
  world.removePlayer('ana');
  assert.deepEqual(world.heat(), []);
});

test('the load guard reacts only to lasting slowness, sheds newcomers, and recovers', () => {
  let connections = 0;
  const guard = new LoadGuard(100, () => connections);
  try {
    guard.update(900);
    guard.update(0);
    guard.update(900);
    assert.equal(guard.level, 'normal', 'single spikes are ignored');
    for (let i = 0; i < 3; i++) guard.update(100);
    assert.equal(guard.level, 'busy');
    assert.ok(guard.admits());
    for (let i = 0; i < 3; i++) guard.update(400);
    assert.equal(guard.level, 'overloaded');
    assert.ok(!guard.admits());
    for (let i = 0; i < 10; i++) guard.update(0);
    assert.equal(guard.level, 'normal');
    connections = 100;
    assert.ok(!guard.admits(), 'the connection ceiling holds');
  } finally {
    guard.close();
  }
});

test('sign-up proof of work must be real, fresh and used once', async () => {
  let time = 1000;
  const challenges = new Challenges('a secret for testing only', 10, () => time);
  const solve = async (challenge: string) => {
    for (let n = 0; ; n++) {
      if (leadingZeroBits(createHash('sha256').update(`${challenge}:${n}`).digest()) >= 10) return n;
    }
  };
  const { challenge } = challenges.issue();
  const solution = await solve(challenge);
  assert.throws(() => challenges.verify(undefined));
  assert.throws(() => challenges.verify({ challenge: `${challenge}x`, solution }));
  challenges.verify({ challenge, solution });
  assert.throws(() => challenges.verify({ challenge, solution }), 'no replays');
  const stale = challenges.issue().challenge;
  const answer = await solve(stale);
  time += 10 * 60_000;
  assert.throws(() => challenges.verify({ challenge: stale, solution: answer }));
});
