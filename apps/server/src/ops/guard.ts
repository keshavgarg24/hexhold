import { monitorEventLoopDelay } from 'node:perf_hooks';
import { log } from '../log';

/** How hard the server is working, judged by how late its own timers run. */
export type Load = 'normal' | 'busy' | 'overloaded';

const BUSY_MS = 60;
const OVERLOADED_MS = 220;
const SAMPLE_RESOLUTION_MS = 10;
/** One slow moment is not overload: the delay must last this many samples in a row. */
const SUSTAINED_SAMPLES = 3;

/**
 * Keeps the server answering when more arrives than it can handle. When busy it drops what nobody
 * will miss; when overloaded it also turns newcomers away politely, so those already playing stay smooth.
 */
export class LoadGuard {
  level: Load = 'normal';
  /** The 99th percentile delay over the last sample, in milliseconds. */
  delay = 0;
  private readonly histogram = monitorEventLoopDelay({ resolution: SAMPLE_RESOLUTION_MS });
  private calm = 0;
  private rising = 0;

  constructor(
    private readonly maxConnections: number,
    private readonly connections: () => number,
  ) {
    this.histogram.enable();
  }

  sample() {
    const p99 = this.histogram.percentile(99) / 1e6 - SAMPLE_RESOLUTION_MS;
    this.histogram.reset();
    this.update(Math.max(0, p99));
  }

  update(delay: number) {
    this.delay = delay;
    const seen: Load = delay >= OVERLOADED_MS ? 'overloaded' : delay >= BUSY_MS ? 'busy' : 'normal';
    const rank = { normal: 0, busy: 1, overloaded: 2 };
    if (rank[seen] > rank[this.level]) {
      this.calm = 0;
      if (++this.rising < SUSTAINED_SAMPLES) return;
      this.rising = 0;
      this.level = seen;
      log.warn('load rising', { level: seen, delayMs: Math.round(delay) });
      return;
    }
    this.rising = 0;
    if (rank[seen] < rank[this.level] && ++this.calm >= 5) {
      // Step down only after several quiet samples, so it does not flap.
      this.level = this.level === 'overloaded' ? 'busy' : 'normal';
      this.calm = 0;
      log.info('load falling', { level: this.level });
    } else if (seen === this.level) this.calm = 0;
  }

  /** Whether another live connection can be taken on. */
  admits() {
    return this.level !== 'overloaded' && this.connections() < this.maxConnections;
  }

  close() {
    this.histogram.disable();
  }
}
