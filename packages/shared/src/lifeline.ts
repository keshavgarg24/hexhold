/*
 * Lifeline: the supply network behind every territory.
 *
 * It runs after every change to a territory, which may hold tens of thousands of cells, so it works
 * on numbers rather than names: cells become indexes, links sit in flat arrays, and because every
 * cost is a whole number of twentieths, a bucket queue replaces the usual heap. That makes the flow
 * linear in the size of the territory.
 *
 * 1. Supply flows out of every capital on a side. Each step spends supply according
 *    to how hard the ground is to cross; rivers and short sea lanes carry it further.
 *    A depot that supply can reach tops it back up, so a chain of depots can reach
 *    across a continent, but only while the chain is unbroken.
 * 2. A cell's supply level decides how hard it is to take. Cells that supply cannot
 *    reach are cut off and eventually return to the wild.
 * 3. Chokepoints are the cells whose loss would sever others from every capital,
 *    found with Tarjan's articulation-point algorithm in one pass.
 */
import { cellToParent, gridDisk } from 'h3-js';
import { type Atlas, crossesSea, distance, neighbors } from './atlas';
import { TERRAIN } from './terrain';

export const SUPPLY = {
  riverFactor: 0.5,
  seaBaseCost: 4,
  seaCostPerCell: 0.35,
  strongShare: 0.55,
  steadyShare: 0.25,
  /** Smaller severances are not worth warning about. */
  chokepointMinStranded: 40,
  /** Each coast keeps only its nearest crossings, which is all supply ever needs. */
  lanesPerCoast: 4,
  /** Ships leave from a few ports on each stretch of coast, not from every shore cell. */
  portsPerStretch: 2,
  lanesPerHarbour: 16,
} as const;

export interface SupplyParams {
  supplyRange: number;
  depotRange: number;
  voyageRange: number;
  harbourRange: number;
}

/** Coastal cells are grouped into stretches at this resolution, about eighteen cells across. */
const COAST_BUCKET = 6;
const BUCKET_SPAN = 18;

export const SUPPLY_LABELS = ['Cut off', 'Thin supply', 'Steady supply', 'Strong supply'] as const;
export type SupplyLevel = 0 | 1 | 2 | 3;

export interface Link {
  to: string;
  cost: number;
  sea: boolean;
}

export type Graph = ReadonlyMap<string, readonly Link[]>;

export interface NetworkInput {
  atlas: Atlas;
  /** Every cell held by one side: a lone player, or all members of a banner. */
  cells: ReadonlySet<string>;
  capitals: readonly string[];
  depots: ReadonlySet<string>;
  params: SupplyParams;
}

export interface Chokepoint {
  cell: string;
  stranded: number;
}

export interface Network {
  levels: Map<string, SupplyLevel>;
  chokepoints: Chokepoint[];
  seaLanes: [string, string][];
}

/** Costs are counted in twentieths, which every terrain, river and sea cost divides into exactly. */
const SCALE = 20;
const units = (cost: number) => Math.max(1, Math.round(cost * SCALE));

/** A graph in flat arrays: the links of cell i are those from start[i] up to start[i + 1]. */
interface Packed {
  ids: string[];
  index: Map<string, number>;
  start: Int32Array;
  to: Int32Array;
  cost: Int32Array;
  sea: Uint8Array;
}

class Builder {
  private from: number[] = [];
  private to: number[] = [];
  private cost: number[] = [];
  private sea: number[] = [];

  link(from: number, to: number, cost: number, sea: boolean) {
    this.from.push(from);
    this.to.push(to);
    this.cost.push(units(cost));
    this.sea.push(sea ? 1 : 0);
  }

  pack(ids: string[], index: Map<string, number>): Packed {
    const links = this.from.length;
    const start = new Int32Array(ids.length + 1);
    for (const from of this.from) start[from + 1]!++;
    for (let i = 1; i <= ids.length; i++) start[i] = (start[i] as number) + (start[i - 1] as number);
    const to = new Int32Array(links);
    const cost = new Int32Array(links);
    const sea = new Uint8Array(links);
    const filled = start.slice(0, ids.length);
    for (let k = 0; k < links; k++) {
      const at = filled[this.from[k]!]!++;
      to[at] = this.to[k]!;
      cost[at] = this.cost[k]!;
      sea[at] = this.sea[k]!;
    }
    return { ids, index, start, to, cost, sea };
  }
}

function packGraph(graph: Graph): Packed {
  const ids = [...graph.keys()];
  const index = new Map(ids.map((id, i) => [id, i]));
  const builder = new Builder();
  for (let i = 0; i < ids.length; i++) {
    for (const link of graph.get(ids[i]!)!) {
      const j = index.get(link.to);
      if (j !== undefined) builder.link(i, j, link.cost, link.sea);
    }
  }
  return builder.pack(ids, index);
}

/** Every land link between held cells, plus the sea lanes between their coasts. */
function buildNetwork(
  atlas: Atlas,
  cells: ReadonlySet<string>,
  depots: ReadonlySet<string>,
  params: SupplyParams,
): Packed {
  const ids = [...cells];
  const index = new Map(ids.map((id, i) => [id, i]));
  const lands = ids.map((id) => atlas.get(id));
  const builder = new Builder();
  const coasts: string[] = [];
  /** Coastal cells grouped into stretches. */
  const stretches = new Map<string, string[]>();

  for (let i = 0; i < ids.length; i++) {
    const here = lands[i];
    if (!here) continue;
    for (const neighbour of neighbors(ids[i]!)) {
      const j = index.get(neighbour);
      if (j === undefined) continue;
      const there = lands[j];
      if (!there) continue;
      const river = here.river && there.river ? SUPPLY.riverFactor : 1;
      builder.link(i, j, TERRAIN[there.terrain].friction * river, false);
    }
    if (!here.coast) continue;
    coasts.push(ids[i]!);
    const key = cellToParent(ids[i]!, COAST_BUCKET);
    const stretch = stretches.get(key);
    if (stretch) stretch.push(ids[i]!);
    else stretches.set(key, [ids[i]!]);
  }

  const linked = new Set<string>();
  const connect = (from: string, candidates: Iterable<string>, reach: number, keep: number) => {
    const near: [number, string][] = [];
    const adjacent = neighbors(from);
    for (const to of candidates) {
      if (to === from || adjacent.includes(to)) continue;
      const span = distance(from, to);
      if (span <= reach) near.push([span, to]);
    }
    near.sort((a, b) => a[0] - b[0] || (a[1] < b[1] ? -1 : 1));
    let made = 0;
    for (const [span, to] of near) {
      if (made === keep) break;
      if (!crossesSea(atlas, from, to)) continue;
      made++;
      const key = from < to ? from + to : to + from;
      if (linked.has(key)) continue;
      linked.add(key);
      const cost = SUPPLY.seaBaseCost + SUPPLY.seaCostPerCell * span;
      const a = index.get(from)!;
      const b = index.get(to)!;
      builder.link(a, b, cost, true);
      builder.link(b, a, cost, true);
    }
  };

  // A few evenly chosen ports stand for each stretch, so a long shore costs no more than a short one.
  const ports = new Map<string, string[]>();
  for (const [key, shore] of stretches) {
    shore.sort();
    const count = Math.min(SUPPLY.portsPerStretch, shore.length);
    ports.set(
      key,
      Array.from({ length: count }, (_, k) => shore[Math.floor(((k + 0.5) * shore.length) / count)]!),
    );
  }

  if (params.voyageRange > 1) {
    const rings = Math.ceil(params.voyageRange / BUCKET_SPAN) + 1;
    for (const [key, own] of ports) {
      const nearby = gridDisk(key, rings).flatMap((b) => ports.get(b) ?? []);
      for (const port of own) connect(port, nearby, params.voyageRange, SUPPLY.lanesPerCoast);
    }
  }
  const harbours = coasts.filter((c) => depots.has(c));
  if (harbours.length) {
    const everyPort = [...ports.values()].flat();
    for (const harbour of harbours) {
      connect(harbour, everyPort, params.harbourRange, SUPPLY.lanesPerHarbour);
    }
  }
  return builder.pack(ids, index);
}

/**
 * The most supply that can reach each cell, in twentieths. This is a widest-first search: the cell
 * with the most supply left is always expanded next, taken from the highest non-empty bucket. Depots
 * raise the value along a path, so the highest bucket can move back up; each cell only ever improves,
 * which bounds the work.
 */
function spread(
  graph: Packed,
  capitals: readonly string[],
  isDepot: Uint8Array,
  capitalRange: number,
  depotRange: number,
  /** Filled with the cell each sea lane delivered from, or -1. */
  bySea: Int32Array,
): Int32Array {
  const best = new Int32Array(graph.ids.length);
  const top = Math.max(capitalRange, depotRange);
  const head = new Int32Array(top + 1).fill(-1);
  const entryCell: number[] = [];
  const entryNext: number[] = [];
  let highest = 0;
  const push = (value: number, cell: number) => {
    entryCell.push(cell);
    entryNext.push(head[value]!);
    head[value] = entryCell.length - 1;
    if (value > highest) highest = value;
  };
  bySea.fill(-1);
  for (const capital of capitals) {
    const i = graph.index.get(capital);
    if (i === undefined || capitalRange <= 0) continue;
    best[i] = capitalRange;
    push(capitalRange, i);
  }
  while (highest > 0) {
    const entry = head[highest]!;
    if (entry < 0) {
      highest--;
      continue;
    }
    head[highest] = entryNext[entry]!;
    const cell = entryCell[entry]!;
    const here = best[cell]!;
    // A better value was found after this entry was queued.
    if (here !== highest) continue;
    for (let k = graph.start[cell]!; k < graph.start[cell + 1]!; k++) {
      const to = graph.to[k]!;
      let left = here - graph.cost[k]!;
      if (left <= 0) continue;
      if (isDepot[to] && depotRange > left) left = depotRange;
      if (left <= best[to]!) continue;
      best[to] = left;
      bySea[to] = graph.sea[k] ? cell : -1;
      push(left, to);
    }
  }
  return best;
}

const depotFlags = (graph: Packed, depots: ReadonlySet<string>) => {
  const flags = new Uint8Array(graph.ids.length);
  for (const depot of depots) {
    const i = graph.index.get(depot);
    if (i !== undefined) flags[i] = 1;
  }
  return flags;
};

export function flowSupply(
  graph: Graph,
  capitals: readonly string[],
  depots: ReadonlySet<string>,
  capitalRange: number,
  depotRange: number,
): Map<string, number> {
  const packed = packGraph(graph);
  const best = spread(
    packed,
    capitals,
    depotFlags(packed, depots),
    capitalRange * SCALE,
    depotRange * SCALE,
    new Int32Array(packed.ids.length),
  );
  const result = new Map<string, number>();
  for (let i = 0; i < best.length; i++) if (best[i]! > 0) result.set(packed.ids[i]!, best[i]! / SCALE);
  return result;
}

export function supplyLevel(left: number | undefined, range: number): SupplyLevel {
  if (!left || left <= 0) return 0;
  const share = left / range;
  if (share >= SUPPLY.strongShare) return 3;
  return share >= SUPPLY.steadyShare ? 2 : 1;
}

/**
 * For each cell, how many others would lose every route to a capital without it.
 * A virtual root joined to all capitals turns this into Tarjan's articulation-point
 * problem. The walk keeps its own stack, so large territories cannot overflow.
 */
function severed(graph: Packed, capitals: readonly string[]): Int32Array {
  const count = graph.ids.length;
  const root = count;
  const roots = capitals.map((c) => graph.index.get(c)).filter((i): i is number => i !== undefined);
  const isRoot = new Uint8Array(count);
  for (const i of roots) isRoot[i] = 1;

  const order = new Int32Array(count + 1).fill(-1);
  const low = new Int32Array(count + 1);
  const size = new Int32Array(count + 1);
  const parent = new Int32Array(count + 1).fill(-1);
  /** The next link to look at; capitals have one extra, back to the root. */
  const cursor = new Int32Array(count + 1);
  const stranded = new Int32Array(count);
  const stack = new Int32Array(count + 1);
  let depth = 0;
  let visited = 0;

  const enter = (node: number, from: number) => {
    order[node] = low[node] = visited++;
    size[node] = node === root ? 0 : 1;
    parent[node] = from;
    cursor[node] = node === root ? 0 : graph.start[node]!;
    stack[depth++] = node;
  };

  enter(root, -1);
  while (depth) {
    const node = stack[depth - 1]!;
    let next = -1;
    if (node === root) {
      if (cursor[node]! < roots.length) next = roots[cursor[node]!++]!;
    } else {
      const end = graph.start[node + 1]!;
      if (cursor[node]! < end) next = graph.to[cursor[node]!++]!;
      else if (cursor[node] === end && isRoot[node]) {
        cursor[node]!++;
        next = root;
      }
    }
    if (next >= 0) {
      if (order[next]! < 0) enter(next, node);
      else if (next !== parent[node]) low[node] = Math.min(low[node]!, order[next]!);
      continue;
    }
    depth--;
    const above = parent[node]!;
    if (above < 0) continue;
    low[above] = Math.min(low[above]!, low[node]!);
    size[above] = (size[above] as number) + (size[node] as number);
    if (above !== root && low[node]! >= order[above]!)
      stranded[above] = (stranded[above] as number) + (size[node] as number);
  }
  return stranded;
}

export function strandedBy(graph: Graph, capitals: readonly string[]): Map<string, number> {
  const packed = packGraph(graph);
  const counts = severed(packed, capitals);
  const result = new Map<string, number>();
  for (let i = 0; i < counts.length; i++) if (counts[i]) result.set(packed.ids[i]!, counts[i]!);
  return result;
}

export function computeNetwork({ atlas, cells, capitals, depots, params }: NetworkInput): Network {
  const graph = buildNetwork(atlas, cells, depots, params);
  const bySea = new Int32Array(graph.ids.length);
  const range = params.supplyRange * SCALE;
  const left = spread(graph, capitals, depotFlags(graph, depots), range, params.depotRange * SCALE, bySea);

  const levels = new Map<string, SupplyLevel>();
  const seaLanes: [string, string][] = [];
  for (let i = 0; i < graph.ids.length; i++) {
    levels.set(graph.ids[i]!, supplyLevel(left[i]!, range));
    if (bySea[i]! >= 0) seaLanes.push([graph.ids[bySea[i]!]!, graph.ids[i]!]);
  }

  const counts = severed(graph, capitals);
  // A capital can never be taken, so it is not a weakness.
  const safe = new Set(capitals);
  const chokepoints: Chokepoint[] = [];
  for (let i = 0; i < counts.length; i++) {
    const cell = graph.ids[i]!;
    if (counts[i]! >= SUPPLY.chokepointMinStranded && !safe.has(cell)) {
      chokepoints.push({ cell, stranded: counts[i]! });
    }
  }
  chokepoints.sort((a, b) => b.stranded - a.stranded || (a.cell < b.cell ? -1 : 1));

  return { levels, chokepoints, seaLanes };
}
