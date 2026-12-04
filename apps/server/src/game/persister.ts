import { log } from '../log';
import type { ChangeBatch } from './state';

const RETRY_LIMIT_BEFORE_UNHEALTHY = 5;

export class Persister {
  private readonly queue: ChangeBatch[] = [];
  private active: Promise<void> | null = null;
  private following: Promise<void> | null = null;
  private failures = 0;

  constructor(
    private readonly save: (batch: ChangeBatch) => Promise<void>,
    private readonly drain: () => ChangeBatch | null,
  ) {}

  get healthy() {
    return this.failures < RETRY_LIMIT_BEFORE_UNHEALTHY;
  }

  /** Resolves once everything changed before this call has been offered to the database. */
  flush(): Promise<void> {
    if (!this.active) {
      this.active = this.write().finally(() => {
        this.active = null;
      });
      return this.active;
    }
    // A save already under way may have missed the newest changes, so another follows it.
    this.following ??= this.active.then(() => {
      this.following = null;
      return this.flush();
    });
    return this.following;
  }

  private async write() {
    const next = this.drain();
    if (next) this.queue.push(next);
    while (this.queue[0]) {
      try {
        await this.save(this.queue[0]);
        this.queue.shift();
        this.failures = 0;
      } catch (error) {
        this.failures += 1;
        log.error('save failed, will retry', { error: (error as Error).message, queued: this.queue.length });
        return;
      }
    }
  }

  async shutdown() {
    await this.active;
    await this.flush();
    if (this.queue.length) log.error('shutting down with unsaved changes', { batches: this.queue.length });
  }
}
