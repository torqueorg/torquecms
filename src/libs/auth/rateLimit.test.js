import { createRateLimiter } from './rateLimit.js';

describe('createRateLimiter', () => {
  let clock;
  const now = () => clock;

  beforeEach(() => {
    clock = 1_000_000;
  });

  it('blocks a key after 5 failures', () => {
    const limiter = createRateLimiter({ max: 5, windowMs: 1000, now });

    for (let i = 0; i < 4; i++) {
      limiter.recordFailure('ip|a@b.co');
    }

    expect(limiter.isBlocked('ip|a@b.co')).toBe(false);

    limiter.recordFailure('ip|a@b.co');

    expect(limiter.isBlocked('ip|a@b.co')).toBe(true);
  });

  it('counts keys separately', () => {
    const limiter = createRateLimiter({ max: 2, windowMs: 1000, now });

    limiter.recordFailure('ip|one');
    limiter.recordFailure('ip|one');

    expect(limiter.isBlocked('ip|one')).toBe(true);
    expect(limiter.isBlocked('ip|two')).toBe(false);
  });

  it('unblocks when the window ends', () => {
    const limiter = createRateLimiter({ max: 2, windowMs: 1000, now });

    limiter.recordFailure('k');
    limiter.recordFailure('k');
    expect(limiter.isBlocked('k')).toBe(true);

    clock += 1000;

    expect(limiter.isBlocked('k')).toBe(false);
  });

  it('reset clears the counter', () => {
    const limiter = createRateLimiter({ max: 2, windowMs: 1000, now });

    limiter.recordFailure('k');
    limiter.recordFailure('k');
    limiter.reset('k');

    expect(limiter.isBlocked('k')).toBe(false);
  });

  it('prunes expired entries', () => {
    const limiter = createRateLimiter({ max: 5, windowMs: 1000, now });

    limiter.recordFailure('a');
    limiter.recordFailure('b');
    expect(limiter.size).toBe(2);

    clock += 1001;

    expect(limiter.size).toBe(0);
  });

  it('uses 5 failures in 15 minutes as defaults', () => {
    const limiter = createRateLimiter({ now });

    for (let i = 0; i < 5; i++) {
      limiter.recordFailure('k');
    }

    expect(limiter.isBlocked('k')).toBe(true);

    clock += 15 * 60 * 1000;

    expect(limiter.isBlocked('k')).toBe(false);
  });
});
