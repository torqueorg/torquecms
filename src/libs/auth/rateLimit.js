const FIFTEEN_MINUTES = 15 * 60 * 1000;

// In-memory failure counter. Each key counts failures inside a window that
// starts at the first failure. Once `max` failures are reached, the key is
// blocked until the window ends. Success clears the key.
function createRateLimiter({
  max = 5,
  windowMs = FIFTEEN_MINUTES,
  now = () => Date.now()
} = {}) {
  const entries = new Map();

  function prune() {
    const current = now();

    for (const [key, entry] of entries) {
      if (entry.resetAt <= current) {
        entries.delete(key);
      }
    }
  }

  function live(key) {
    const entry = entries.get(key);

    if (!entry) {
      return undefined;
    }

    if (entry.resetAt <= now()) {
      entries.delete(key);
      return undefined;
    }

    return entry;
  }

  return {
    isBlocked(key) {
      const entry = live(key);

      return !!entry && entry.count >= max;
    },

    recordFailure(key) {
      prune();

      const entry = live(key);

      if (entry) {
        entry.count += 1;
        return;
      }

      entries.set(key, { count: 1, resetAt: now() + windowMs });
    },

    reset(key) {
      entries.delete(key);
    },

    get size() {
      prune();

      return entries.size;
    }
  };
}

export { createRateLimiter };

export default createRateLimiter;
