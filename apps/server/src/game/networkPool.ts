import { Worker } from 'node:worker_threads';
import type { Network } from '@hexhold/shared';
import { log } from '../log';
import type { WorkerRequest } from './networkWorker';

/** Territories at least this large are calculated off the main thread, so one empire cannot stall everyone. */
export const OFFLOAD_CELLS = 600;
const JOB_TIMEOUT_MS = 20_000;

interface Pending {
  resolve: (network: Network) => void;
  reject: (error: Error) => void;
  timer: NodeJS.Timeout;
}

interface Slot {
  worker: Worker;
  pending: Map<number, Pending>;
}

export class NetworkPool {
  private readonly slots: (Slot | null)[];
  private nextId = 0;
  private closed = false;
  completed = 0;

  constructor(
    size: number,
    private readonly directory: string,
  ) {
    this.slots = Array.from({ length: size }, () => null);
  }

  get size() {
    return this.slots.length;
  }

  run(request: Omit<WorkerRequest, 'id'>): Promise<Network> {
    const index = this.leastBusy();
    const slot = this.slots[index] ?? this.start(index);
    const id = ++this.nextId;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        slot.pending.delete(id);
        reject(new Error('Supply calculation timed out'));
      }, JOB_TIMEOUT_MS);
      slot.pending.set(id, { resolve, reject, timer });
      slot.worker.postMessage({ ...request, id });
    });
  }

  private leastBusy() {
    let best = 0;
    for (let i = 1; i < this.slots.length; i++) {
      if ((this.slots[i]?.pending.size ?? 0) < (this.slots[best]?.pending.size ?? 0)) best = i;
    }
    return best;
  }

  private start(index: number): Slot {
    const source = import.meta.url.endsWith('.ts');
    const worker = new Worker(
      new URL(source ? './networkWorker.dev.mjs' : './networkWorker.js', import.meta.url),
      {
        workerData: { directory: this.directory },
      },
    );
    const slot: Slot = { worker, pending: new Map() };
    worker.on('message', ({ id, network, error }) => {
      const waiting = slot.pending.get(id);
      if (!waiting) return;
      slot.pending.delete(id);
      clearTimeout(waiting.timer);
      this.completed++;
      if (error) waiting.reject(new Error(error));
      else waiting.resolve(network);
    });
    const fail = (error: Error) => {
      if (this.slots[index] !== slot) return;
      this.slots[index] = null;
      for (const waiting of slot.pending.values()) {
        clearTimeout(waiting.timer);
        waiting.reject(error);
      }
      slot.pending.clear();
      if (!this.closed) log.error('supply worker stopped', { error: error.message });
    };
    worker.on('error', fail);
    worker.on('exit', () => fail(new Error('Worker exited')));
    worker.unref();
    this.slots[index] = slot;
    return slot;
  }

  async close() {
    this.closed = true;
    await Promise.all(this.slots.map((s) => s?.worker.terminate()));
  }
}
