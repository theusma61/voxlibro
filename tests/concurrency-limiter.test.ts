import { describe, expect, it } from 'vitest';
import { MultiUserConcurrencyLimiter } from '../src/server/application/services/concurrency-limiter.js';

describe('MultiUserConcurrencyLimiter', () => {
  it('allows two distinct users to run concurrently while capping per-user burst', async () => {
    const limiter = new MultiUserConcurrencyLimiter({ maxGlobal: 4, maxPerUser: 2 });
    const events: string[] = [];

    const delay = (ms: number) => new Promise((r) => setTimeout(r, ms));

    const tasks = [
      limiter.run('userA', async () => {
        events.push('A1-start');
        await delay(40);
        events.push('A1-end');
      }),
      limiter.run('userA', async () => {
        events.push('A2-start');
        await delay(40);
        events.push('A2-end');
      }),
      limiter.run('userA', async () => {
        events.push('A3-start');
        await delay(10);
        events.push('A3-end');
      }),
      limiter.run('userB', async () => {
        events.push('B1-start');
        await delay(20);
        events.push('B1-end');
      }),
    ];

    await Promise.all(tasks);

    // User B must start immediately even though User A queued a 3rd task
    expect(events.indexOf('B1-start')).toBeLessThan(events.indexOf('A3-start'));
    expect(limiter.getStats()).toEqual({ activeGlobal: 0, queued: 0 });
  });
});
