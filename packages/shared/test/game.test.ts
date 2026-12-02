import assert from 'node:assert/strict';
import { test } from 'node:test';
import { gridDisk } from 'h3-js';
import {
  AVATAR_COMBINATIONS,
  CLIMATES,
  type CellState,
  DEFAULT_RULES,
  EMPTY_PROFILE,
  EarthAtlas,
  type Holder,
  STANDARD_ROOM_RULES,
  WONDERS,
  avatarKey,
  cellAt,
  chatPostBody,
  clientMessage,
  createRoomBody,
  decodeTile,
  distance,
  encodeTile,
  evaluateMove,
  evaluateSweep,
  focusReward,
  makeAtlas,
  makeGameId,
  nameProblem,
  neighbors,
  parseGameId,
  profileSchema,
  randomAvatar,
  sampleCells,
  socialHandle,
  startingLand,
  streaks,
  suggestLandfall,
  toRules,
  websiteUrl,
  wonderCells,
} from '../src';
import { landCells, regions, world } from './atlas';

const RULES = DEFAULT_RULES;

const terrainAt = (lat: number, lng: number) => world.get(cellAt(lat, lng))?.terrain;

test('the world matches real geography', () => {
  assert.ok(landCells > 1_300_000_000 && landCells < 1_420_000_000, String(landCells));
  assert.equal(terrainAt(23.5, 12), 'desert');
  assert.equal(terrainAt(-4, -63), 'rainforest');
  assert.equal(terrainAt(27.99, 86.93), 'glacier');
  assert.equal(terrainAt(30.7, 75.6), 'farmland');
  assert.equal(terrainAt(42.05, -93.45), 'farmland');
  assert.equal(terrainAt(62, 100), 'larch');
  assert.equal(terrainAt(73, -40), 'ice');
  assert.equal(terrainAt(43, 105), 'barren');
  assert.equal(terrainAt(32, 86), 'alpine');
  assert.equal(terrainAt(-2.3, 34.8), 'savanna');
  assert.equal(terrainAt(35.68, 139.69), 'city');
  assert.equal(terrainAt(51.507, -0.128), 'city');
  assert.equal(terrainAt(0, -140), undefined);
  assert.equal(terrainAt(47.6, -87.5), undefined);
  assert.equal(new EarthAtlas().get(cellAt(51.5, -0.1)), undefined, 'unloaded tiles read as water');
});

test('every wonder stands on its own land cell', () => {
  assert.equal(wonderCells().size, WONDERS.length);
  const wet = [...wonderCells()].filter(([cell]) => !world.get(cell)).map(([, w]) => w.name);
  assert.deepEqual(wet, []);
});

const PLAINS = cellAt(41.5, -93);
const holder = (id: string, extra: Partial<Holder> = {}): Holder => ({
  id,
  bannerId: null,
  capital: null,
  shieldUntil: 0,
  ...extra,
});

function setup() {
  const board = new Map<string, CellState>();
  const holders = new Map<string, Holder>();
  const move = (playerId: string, cell: string) =>
    evaluateMove({
      rules: RULES,
      harbours: [],
      atlas: world,
      cell,
      playerId,
      at: (c) => board.get(c),
      holders: (id) => holders.get(id),
      capitalOwner: (c) => [...holders.values()].find((h) => h.capital === c)?.id,
      now: 1000,
    });
  const own = (cell: string, owner: string, extra: Partial<CellState> = {}) =>
    board.set(cell, { owner, wall: 0, depot: false, supply: 3, ...extra });
  return { board, holders, move, own };
}

test('founding, expanding, fortifying and capturing', () => {
  const { holders, move, own } = setup();
  holders.set('a', holder('a'));
  holders.set('b', holder('b'));
  assert.deepEqual(move('a', PLAINS), { ok: true, kind: 'found', cost: 0 });

  holders.set('a', holder('a', { capital: PLAINS }));
  own(PLAINS, 'a');
  const [next] = gridDisk(PLAINS, 1).filter((c) => c !== PLAINS && world.get(c)) as [string];
  const claim = move('a', next);
  assert.equal(claim.ok && claim.kind, 'claim');
  assert.deepEqual(move('a', cellAt(23.5, 12)), { ok: false, reason: 'out_of_reach' });
  assert.deepEqual(move('b', next), { ok: false, reason: 'too_close' });

  own(next, 'a', { wall: 2 });
  assert.deepEqual(move('a', next), { ok: true, kind: 'fortify', cost: RULES.fortifyCost });

  const rivalBase = gridDisk(next, 1).find((c) => world.get(c) && distance(c, PLAINS) === 2) as string;
  holders.set('b', holder('b', { capital: rivalBase }));
  own(rivalBase, 'b');
  const strong = move('b', next);
  own(next, 'a', { wall: 2, supply: 0 });
  const stranded = move('b', next);
  assert.ok(
    strong.ok && stranded.ok && stranded.cost === 1 && strong.cost > 5,
    JSON.stringify([strong, stranded]),
  );
  assert.deepEqual(move('b', PLAINS).ok, false);
});

test('a newcomer shield and banners protect land', () => {
  const { holders, move, own } = setup();
  const [next, other] = gridDisk(PLAINS, 1).filter((c) => c !== PLAINS && world.get(c)) as [string, string];
  holders.set('a', holder('a', { capital: PLAINS, shieldUntil: 5000 }));
  holders.set('b', holder('b', { capital: other }));
  own(PLAINS, 'a');
  own(next, 'a');
  own(other, 'b');
  assert.deepEqual(move('b', next), { ok: false, reason: 'shielded' });
  holders.set('a', holder('a', { capital: PLAINS, bannerId: 'x' }));
  holders.set('b', holder('b', { capital: other, bannerId: 'x' }));
  assert.deepEqual(move('b', next), { ok: false, reason: 'ally' });
});

test('a voyage crosses a strait but not an ocean, and a harbour reaches farther', () => {
  const coasts = (lat: number, lng: number, ring: number) =>
    gridDisk(cellAt(lat, lng), ring).filter((c) => world.get(c)?.coast);
  const { holders, own, board } = setup();
  const dover = coasts(50.1, -5.07, 30)[0] as string;
  assert.ok(dover, 'a Cornish shore');
  holders.set('a', holder('a', { capital: dover }));
  own(dover, 'a');
  const attempt = (cell: string, harbours: string[]) =>
    evaluateMove({
      rules: RULES,
      harbours,
      atlas: world,
      cell,
      playerId: 'a',
      at: (c) => board.get(c),
      holders: (id) => holders.get(id),
      capitalOwner: () => undefined,
      now: 1000,
    });
  const french = coasts(48.68, -4.0, 30);
  assert.deepEqual(
    attempt(french[0] as string, []).ok,
    false,
    'the western Channel is too wide for a plain coast',
  );
  assert.ok(
    french.some((c) => {
      const r = attempt(c, [dover]);
      return r.ok && r.kind === 'voyage';
    }),
    'a harbour crosses it',
  );
  assert.deepEqual(attempt(coasts(40.6, -73.9, 30)[0] as string, [dover]), {
    ok: false,
    reason: 'out_of_reach',
  });
});

test('a sweep takes a cell and its wild neighbours', () => {
  const { holders, own, board } = setup();
  const [next] = neighbors(PLAINS).filter((c) => world.get(c)) as [string];
  holders.set('a', holder('a', { capital: PLAINS }));
  own(PLAINS, 'a');
  const plan = evaluateSweep({
    rules: RULES,
    harbours: [],
    atlas: world,
    cell: next,
    playerId: 'a',
    at: (c) => board.get(c),
    holders: (id) => holders.get(id),
    capitalOwner: () => undefined,
    now: 1000,
  });
  assert.ok(plan && plan.cells.length >= 4 && plan.cost >= plan.cells.length);
  assert.ok(!plan.cells.includes(PLAINS));
});

test('landfall offers distinct, legal places and heads toward friends', () => {
  let seed = 1;
  const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  const base = { atlas: world, regions, spacing: RULES.capitalSpacing, taken: () => false, random };
  const options = suggestLandfall({ ...base, capitals: [], friends: [] });
  assert.equal(options.length, 3);
  for (const option of options) assert.ok(world.get(option.cell) && option.reasons.length);
  assert.ok(distance(options[0]?.cell as string, options[1]?.cell as string) >= 260);
  const started = performance.now();
  const friend = cellAt(48, 20);
  const near = suggestLandfall({
    ...base,
    capitals: [friend],
    friends: [friend],
    taken: (c) => c === friend,
  });
  console.log(`  landfall in ${(performance.now() - started).toFixed(0)} ms`);
  const gap = distance(near[0]?.cell as string, friend);
  assert.ok(gap >= RULES.capitalSpacing && gap <= 190, `friend gap ${gap}`);
});

test('custom maps crop the Earth, invent land and take paint', () => {
  const region = { base: { kind: 'region' as const, lat: 48.1, lng: 11.6, radiusKm: 60 }, edits: [] };
  const cropped = makeAtlas(world, region);
  assert.ok(cropped.get(cellAt(48.1, 11.6)));
  assert.equal(cropped.get(cellAt(52.5, 13.4)), undefined);
  assert.ok((sampleCells(region) as string[]).length > 200);

  const invented = {
    base: {
      kind: 'generated' as const,
      seed: 7,
      radiusKm: 20,
      water: 40,
      mountains: 40,
      forests: 50,
      dryness: 40,
    },
    edits: [],
  };
  const first = makeAtlas(world, invented);
  const again = makeAtlas(world, invented);
  const cells = sampleCells(invented, 1500) as string[];
  const land = cells.filter((c) => first.get(c));
  assert.ok(land.length > 200 && land.length < cells.length);
  assert.deepEqual(
    land.slice(0, 50).map((c) => first.get(c)),
    land.slice(0, 50).map((c) => again.get(c)),
  );
  assert.ok(new Set(land.map((c) => first.get(c)?.terrain)).size >= 5, 'varied ground');

  const sea = cells.find((c) => !first.get(c)) as string;
  const painted = makeAtlas(world, {
    base: invented.base,
    edits: [
      [sea, 'mountain'],
      [land[0] as string, 'ocean'],
    ],
  });
  assert.equal(painted.get(sea)?.terrain, 'mountain');
  assert.equal(painted.get(land[0] as string), undefined);

  const room = {
    name: 'x room',
    description: '',
    visibility: 'private',
    map: region,
    rules: STANDARD_ROOM_RULES,
  };
  assert.ok(createRoomBody.safeParse(room).success);
  assert.ok(
    !createRoomBody.safeParse({ ...room, rules: { ...STANDARD_ROOM_RULES, energyMax: 1e9 } }).success,
  );
  assert.equal(toRules({ ...STANDARD_ROOM_RULES, refillSeconds: 0 }).regenMs, 0);
});

test('focus rewards follow real time and a daily ceiling, and streaks count days', () => {
  assert.deepEqual(focusReward(25, 3, 0, 4), { status: 'abandoned', focused: 0, supplies: 0, xp: 0 });
  assert.deepEqual(focusReward(25, 25, 0, 4), { status: 'completed', focused: 25, supplies: 100, xp: 100 });
  assert.deepEqual(focusReward(50, 20.5, 0, 4), { status: 'partial', focused: 20, supplies: 40, xp: 40 });
  assert.equal(focusReward(90, 500, 330, 4).supplies, 120);
  assert.equal(focusReward(25, 25, 999, 4).supplies, 0);
  const days = new Set(['2026-01-01', '2026-01-02', '2026-01-03', '2026-01-05', '2026-01-06']);
  assert.deepEqual(streaks(days, '2026-01-07'), { current: 2, best: 3 });
  assert.deepEqual(streaks(days, '2026-01-09'), { current: 0, best: 3 });
  assert.ok(AVATAR_COMBINATIONS > 1e10);
  let n = 0;
  assert.ok(avatarKey(randomAvatar((max) => n++ % max)).split('.').length === 10);
});

test('game IDs are checked and forgive lookalike letters', () => {
  let n = 3;
  const random = (max: number) => (n = (n * 31 + 7) % 1009) % max;
  for (let i = 0; i < 500; i++) {
    const id = makeGameId(random);
    assert.equal(parseGameId(id), id);
    assert.equal(parseGameId(id.toLowerCase().replaceAll('-', ' ')), id);
    const at = 3 + (i % 4);
    const wrong = id.slice(0, at) + (id[at] === 'Z' ? 'Y' : 'Z') + id.slice(at + 1);
    assert.equal(parseGameId(wrong), null, `${id} accepted ${wrong}`);
  }
});

test('names, links and messages are validated', () => {
  assert.equal(nameProblem('Aman_01'), null);
  for (const bad of ['ab', '1abc', 'a__b', 'abc_', 'Аman', 'admin', 'has space'])
    assert.ok(nameProblem(bad), bad);

  assert.equal(socialHandle('x', '@hexhold'), 'hexhold');
  assert.equal(socialHandle('instagram', 'https://www.instagram.com/some.one/?x=1'), 'some.one');
  assert.equal(socialHandle('linkedin', 'linkedin.com/in/some-one'), 'some-one');
  assert.equal(socialHandle('github', 'https://evil.example/github'), null);
  assert.equal(websiteUrl('example.com/me'), 'https://example.com/me');
  for (const bad of ['javascript:alert(1)', 'http://example.com', 'data:text/html,x', 'https://a@b.com']) {
    assert.equal(websiteUrl(bad), null, bad);
  }
  assert.ok(
    !profileSchema.safeParse({ ...EMPTY_PROFILE, socials: { website: 'javascript:alert(1)' } }).success,
  );
  assert.ok(profileSchema.safeParse({ ...EMPTY_PROFILE, timeZone: 'Asia/Kolkata' }).success);
  assert.ok(!profileSchema.safeParse({ ...EMPTY_PROFILE, timeZone: 'Moon/Base' }).success);

  const said = chatPostBody.parse({ body: ' hi\u0000\ud800 there ' });
  assert.equal(said.body, 'hi there');
  assert.ok(!chatPostBody.safeParse({ body: '   ' }).success);
  assert.ok(!clientMessage.safeParse({ type: 'move', cell: 'drop table' }).success);
});

test('tiles survive being packed and unpacked, including big jumps in height', () => {
  const tile = {
    kinds: Uint8Array.from([0, 2, 65, 34]),
    climates: Uint8Array.from([0, 14, 255, 7]),
    heights: Int16Array.from([-430, 8848, 0, -1]),
  };
  const back = decodeTile(encodeTile(tile).buffer as ArrayBuffer);
  assert.deepEqual([...back.kinds], [...tile.kinds]);
  assert.deepEqual([...back.climates], [...tile.climates]);
  assert.deepEqual([...back.heights], [...tile.heights]);
});

test('cells carry climate and ruggedness', () => {
  const everest = world.get(cellAt(27.99, 86.93));
  const amazon = world.get(cellAt(-4, -63));
  assert.ok(everest && amazon);
  assert.ok(everest.relief >= 5, `relief ${everest.relief}`);
  assert.equal(CLIMATES[amazon.climate]?.[0].startsWith('A'), true);
  assert.ok(amazon.relief <= 3);
});

test('a new capital takes the wild land around it', () => {
  const land = startingLand(world, PLAINS, RULES, () => false);
  assert.equal(land[0], PLAINS);
  assert.equal(land.length, 61);
  assert.equal(startingLand(world, PLAINS, RULES, (c) => c !== PLAINS).length, 1);
});
