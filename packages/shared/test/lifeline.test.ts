import assert from 'node:assert/strict';
import { test } from 'node:test';
import { gridDisk } from 'h3-js';
import { DEFAULT_RULES, type Link, SUPPLY, cellAt, computeNetwork, flowSupply, strandedBy } from '../src';
import { world } from './atlas';

function seeded(seed: number) {
  let state = seed;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

function randomGraph(random: () => number) {
  const size = 2 + Math.floor(random() * 28);
  const names = Array.from({ length: size }, (_, i) => `n${i}`);
  const graph = new Map<string, Link[]>(names.map((n) => [n, []]));
  const edges = Math.floor(random() * size * 1.8);
  const used = new Set<string>();
  for (let i = 0; i < edges; i++) {
    const a = names[Math.floor(random() * size)] as string;
    const b = names[Math.floor(random() * size)] as string;
    const key = [a, b].sort().join('-');
    if (a === b || used.has(key)) continue;
    used.add(key);
    // Entry cost depends on the destination, as terrain friction does.
    graph.get(a)?.push({ to: b, cost: 1 + Math.floor(random() * 6), sea: false });
    graph.get(b)?.push({ to: a, cost: 1 + Math.floor(random() * 6), sea: false });
  }
  const capitals = [
    ...new Set(
      Array.from(
        { length: 1 + Math.floor(random() * 3) },
        () => names[Math.floor(random() * size)] as string,
      ),
    ),
  ];
  const depots = new Set(names.filter(() => random() < 0.2));
  return { graph, names, capitals, depots };
}

function reachable(graph: Map<string, Link[]>, capitals: string[], without: string | null) {
  const seen = new Set(capitals.filter((c) => c !== without));
  const queue = [...seen];
  while (queue.length) {
    for (const link of graph.get(queue.pop() as string) ?? []) {
      if (link.to !== without && !seen.has(link.to)) {
        seen.add(link.to);
        queue.push(link.to);
      }
    }
  }
  return seen;
}

test('chokepoints match removing every cell one at a time', () => {
  const random = seeded(7);
  for (let round = 0; round < 3000; round++) {
    const { graph, names, capitals } = randomGraph(random);
    const stranded = strandedBy(graph, capitals);
    const before = reachable(graph, capitals, null);
    for (const cell of names) {
      const after = reachable(graph, capitals, cell);
      const lost = [...before].filter((c) => c !== cell && !after.has(c)).length;
      assert.equal(stranded.get(cell) ?? 0, lost, `round ${round}, ${cell}`);
    }
  }
});

test('supply matches exhaustive relaxation, including depot top-ups', () => {
  const random = seeded(11);
  for (let round = 0; round < 3000; round++) {
    const { graph, capitals, depots } = randomGraph(random);
    const expected = new Map(capitals.map((c) => [c, 14]));
    for (let changed = true; changed; ) {
      changed = false;
      for (const [from, links] of graph) {
        const have = expected.get(from);
        if (have === undefined) continue;
        for (const link of links) {
          let left = have - link.cost;
          if (left <= 0) continue;
          if (depots.has(link.to)) left = Math.max(left, 11);
          if (left > (expected.get(link.to) ?? 0)) {
            expected.set(link.to, left);
            changed = true;
          }
        }
      }
    }
    const actual = flowSupply(graph, capitals, depots, 14, 11);
    assert.deepEqual([...actual].sort(), [...expected].sort(), `round ${round}`);
  }
});

test('a very long chain does not overflow the stack', () => {
  const graph = new Map<string, Link[]>();
  for (let i = 0; i < 60_000; i++) graph.set(`c${i}`, []);
  for (let i = 1; i < 60_000; i++) {
    graph.get(`c${i - 1}`)?.push({ to: `c${i}`, cost: 1, sea: false });
    graph.get(`c${i}`)?.push({ to: `c${i - 1}`, cost: 1, sea: false });
  }
  assert.equal(strandedBy(graph, ['c0']).get('c1'), 59_998);
});

test('on the real world, supply fades with distance and depots extend it', () => {
  const params = { ...DEFAULT_RULES, supplyRange: 40, depotRange: 30 };
  const capital = cellAt(41.5, -93);
  const blob = new Set(gridDisk(capital, 60).filter((c) => world.get(c)));
  const plain = computeNetwork({
    atlas: world,
    cells: blob,
    capitals: [capital],
    depots: new Set(),
    params,
  });
  assert.equal(plain.levels.get(capital), 3);
  const supplied = [...plain.levels.values()].filter((level) => level > 0).length;
  assert.ok(supplied > 200 && supplied < blob.size, `supplied ${supplied} of ${blob.size}`);

  const edge = [...plain.levels].find(([, level]) => level === 1)?.[0] as string;
  const relayed = computeNetwork({
    atlas: world,
    cells: blob,
    capitals: [capital],
    depots: new Set([edge]),
    params,
  });
  assert.ok([...relayed.levels.values()].filter((level) => level > 0).length > supplied);
});

test('cutting a corridor strands the land beyond it', () => {
  const corridor: string[] = [cellAt(41.5, -93)];
  // Long enough that cutting near the capital strands a weak point worth naming.
  const length = SUPPLY.chokepointMinStranded + 6;
  while (corridor.length < length) {
    const last = corridor.at(-1) as string;
    const next = gridDisk(last, 1).find(
      (c) =>
        world.get(c) &&
        !corridor.includes(c) &&
        !corridor.slice(0, -1).some((p) => gridDisk(p, 1).includes(c)),
    ) as string;
    corridor.push(next);
  }
  const network = computeNetwork({
    atlas: world,
    cells: new Set(corridor),
    capitals: [corridor[0] as string],
    depots: new Set(),
    params: DEFAULT_RULES,
  });
  assert.equal(network.chokepoints[0]?.cell, corridor[1]);
  assert.equal(network.chokepoints[0]?.stranded, length - 2);

  const cut = new Set(corridor.filter((c) => c !== corridor[3]));
  const after = computeNetwork({
    atlas: world,
    cells: cut,
    capitals: [corridor[0] as string],
    depots: new Set(),
    params: DEFAULT_RULES,
  });
  assert.equal(after.levels.get(corridor[length - 1] as string), 0);
});

test('sea lanes carry supply across a narrow strait', () => {
  // The two shores of the Strait of Messina.
  const near = (lat: number, lng: number) => gridDisk(cellAt(lat, lng), 6).filter((c) => world.get(c));
  const sicily = near(38.195, 15.545);
  const calabria = near(38.215, 15.645);
  const apart = new Set(sicily.filter((c) => !calabria.includes(c)));
  const cells = new Set([...apart, ...calabria]);
  const network = computeNetwork({
    atlas: world,
    cells,
    capitals: [[...apart][0] as string],
    depots: new Set(),
    params: DEFAULT_RULES,
  });
  assert.ok(calabria.some((c) => (network.levels.get(c) ?? 0) > 0));
});

test('a large empire is recomputed quickly', () => {
  const capital = cellAt(48, 20);
  const cells = new Set(gridDisk(capital, 40).filter((c) => world.get(c)));
  computeNetwork({ atlas: world, cells, capitals: [capital], depots: new Set(), params: DEFAULT_RULES });
  const started = performance.now();
  computeNetwork({ atlas: world, cells, capitals: [capital], depots: new Set(), params: DEFAULT_RULES });
  const took = performance.now() - started;
  console.log(`  ${cells.size} cells in ${took.toFixed(0)} ms`);
  assert.ok(took < 2000);
});
