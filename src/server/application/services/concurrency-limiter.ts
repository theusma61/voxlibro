import { RateLimitError } from '../../../shared/domain/errors.js';

interface Waiter {
  key: string;
  resolve: () => void;
  reject: (err: Error) => void;
  timer: ReturnType<typeof setTimeout>;
}

/**
 * Fair multi-user concurrency governor.
 * Guarantees that 2+ simultaneous users share server resources smoothly without
 * one user's batch export starving another user's live playback.
 */
export class MultiUserConcurrencyLimiter {
  private readonly maxGlobal: number;
  private readonly maxPerUser: number;
  private readonly queueTimeoutMs: number;

  private activeGlobal = 0;
  private readonly activeByUser = new Map<string, number>();
  private readonly queue: Waiter[] = [];

  constructor(options: { maxGlobal: number; maxPerUser: number; queueTimeoutMs?: number }) {
    this.maxGlobal = options.maxGlobal;
    this.maxPerUser = options.maxPerUser;
    this.queueTimeoutMs = options.queueTimeoutMs ?? 25_000;
  }

  public async run<T>(userKey: string, task: () => Promise<T>): Promise<T> {
    await this.acquire(userKey);
    try {
      return await task();
    } finally {
      this.release(userKey);
    }
  }

  public getStats(): { activeGlobal: number; queued: number } {
    return { activeGlobal: this.activeGlobal, queued: this.queue.length };
  }

  private canAcquire(userKey: string): boolean {
    const userActive = this.activeByUser.get(userKey) ?? 0;
    return this.activeGlobal < this.maxGlobal && userActive < this.maxPerUser;
  }

  private acquire(userKey: string): Promise<void> {
    if (this.canAcquire(userKey)) {
      this.increment(userKey);
      return Promise.resolve();
    }

    if (this.queue.length >= this.maxGlobal * 4) {
      return Promise.reject(new RateLimitError('Servidor ocupado com várias narrações simultâneas. Tente em instantes.'));
    }

    return new Promise<void>((resolve, reject) => {
      const waiter: Waiter = {
        key: userKey,
        resolve,
        reject,
        timer: setTimeout(() => {
          const idx = this.queue.indexOf(waiter);
          if (idx !== -1) this.queue.splice(idx, 1);
          reject(new RateLimitError('Tempo de espera excedido na fila de narração. Tente novamente.'));
        }, this.queueTimeoutMs),
      };
      this.queue.push(waiter);
    });
  }

  private increment(userKey: string): void {
    this.activeGlobal += 1;
    this.activeByUser.set(userKey, (this.activeByUser.get(userKey) ?? 0) + 1);
  }

  private release(userKey: string): void {
    this.activeGlobal = Math.max(0, this.activeGlobal - 1);
    const current = (this.activeByUser.get(userKey) ?? 1) - 1;
    if (current <= 0) {
      this.activeByUser.delete(userKey);
    } else {
      this.activeByUser.set(userKey, current);
    }
    this.drainQueue();
  }

  private drainQueue(): void {
    for (let i = 0; i < this.queue.length; i += 1) {
      const waiter = this.queue[i];
      if (this.canAcquire(waiter.key)) {
        this.queue.splice(i, 1);
        clearTimeout(waiter.timer);
        this.increment(waiter.key);
        waiter.resolve();
        i -= 1;
      }
    }
  }
}
