import type { MapSpec } from '@hexhold/shared/map';
import type { FromWorker, TileView, ToWorker } from './messages';

interface Waiting {
  resolve: (image: ImageBitmap) => void;
  reject: (error: Error) => void;
  worker: number;
}

/** A few painter threads shared by every map square; one core is always left for the page. */
export class PainterPool {
  private readonly workers: Worker[];
  private readonly load: number[];
  private readonly waiting = new Map<number, Waiting>();
  private nextId = 0;
  /** Measured painting times, for the curious and for debugging. */
  readonly stats = { tiles: 0, cells: 0, milliseconds: 0 };

  constructor() {
    const count = Math.max(1, Math.min(4, (navigator.hardwareConcurrency || 4) - 1));
    this.workers = Array.from({ length: count }, () => {
      const worker = new Worker(new URL('./painter.worker.ts', import.meta.url), { type: 'module' });
      worker.onmessage = ({ data }: MessageEvent<FromWorker>) => {
        const job = this.waiting.get(data.id);
        if (!job) {
          if (data.type === 'drawn') data.image.close();
          return;
        }
        this.finish(data.id, job);
        if (data.type === 'failed') return job.reject(new Error(data.message));
        this.stats.tiles++;
        this.stats.cells += data.cells;
        this.stats.milliseconds += data.milliseconds;
        job.resolve(data.image);
      };
      return worker;
    });
    this.load = this.workers.map(() => 0);
  }

  setMap(key: string, spec: MapSpec) {
    for (const worker of this.workers) worker.postMessage({ type: 'map', key, spec } satisfies ToWorker);
  }

  draw(
    request: { key: string; view: TileView; z: number; x: number; y: number; scale: number },
    signal: AbortSignal,
  ): Promise<ImageBitmap> {
    const worker = this.load.indexOf(Math.min(...this.load));
    const id = ++this.nextId;
    this.load[worker] = (this.load[worker] ?? 0) + 1;
    return new Promise((resolve, reject) => {
      this.waiting.set(id, { resolve, reject, worker });
      signal.addEventListener('abort', () => {
        const job = this.waiting.get(id);
        if (!job) return;
        this.finish(id, job);
        this.workers[worker]?.postMessage({ type: 'cancel', id } satisfies ToWorker);
        reject(new DOMException('Aborted', 'AbortError'));
      });
      this.workers[worker]?.postMessage({ type: 'draw', id, ...request } satisfies ToWorker);
    });
  }

  private finish(id: number, job: Waiting) {
    this.waiting.delete(id);
    this.load[job.worker] = (this.load[job.worker] ?? 1) - 1;
  }

  close() {
    for (const worker of this.workers) worker.terminate();
  }
}
