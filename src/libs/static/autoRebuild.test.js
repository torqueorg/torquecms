import { createRebuilder } from './autoRebuild.js';

const DELAY = 20;

// Small spy: records calls and runs impl. Keeps the test free of runner imports.
function fakeFn(impl = () => {}) {
  const fn = (...args) => {
    fn.calls.push(args);
    return fn.impl(...args);
  };

  fn.calls = [];
  fn.impl = impl;

  return fn;
}

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

describe('createRebuilder', () => {
  it('rejects a missing run function', () => {
    expect(() => createRebuilder({})).toThrow(TypeError);
  });

  it('is idle before any trigger', async () => {
    const rebuilder = createRebuilder({ run: fakeFn(), delayMs: DELAY });

    await expect(rebuilder.idle()).resolves.toBeUndefined();
  });

  it('debounces many triggers into one run', async () => {
    const run = fakeFn(async () => {});
    const rebuilder = createRebuilder({ run, delayMs: DELAY });

    for (let i = 0; i < 10; i++) {
      rebuilder.trigger();
      await sleep(5);
    }

    expect(run.calls).toHaveLength(0);

    await rebuilder.idle();

    expect(run.calls).toHaveLength(1);
  });

  it('never runs two builds at the same time', async () => {
    let active = 0;
    let maxActive = 0;
    let runs = 0;

    const run = async () => {
      runs++;
      active++;
      maxActive = Math.max(maxActive, active);
      await sleep(40);
      active--;
    };
    const rebuilder = createRebuilder({ run, delayMs: 5 });

    rebuilder.trigger();
    await sleep(15); // first run has started
    rebuilder.trigger();
    rebuilder.trigger();
    await sleep(15);
    rebuilder.trigger();
    await rebuilder.idle();

    expect(maxActive).toBe(1);
    expect(runs).toBe(2);
  });

  it('runs once more after a trigger that arrives during a run', async () => {
    const order = [];
    let call = 0;

    const run = async () => {
      call++;
      order.push(`start ${call}`);
      await sleep(40);
      order.push(`end ${call}`);
    };
    const rebuilder = createRebuilder({ run, delayMs: 5 });

    rebuilder.trigger();
    await sleep(15);
    rebuilder.trigger();
    await rebuilder.idle();

    expect(order).toEqual(['start 1', 'end 1', 'start 2', 'end 2']);
  });

  it('sends errors to onError and never throws from trigger', async () => {
    const onError = fakeFn();
    const outcomes = [new Error('boom')];
    const run = fakeFn(async () => {
      const next = outcomes.shift();

      if (next) {
        throw next;
      }
    });
    const rebuilder = createRebuilder({ run, delayMs: DELAY, onError });

    expect(() => rebuilder.trigger()).not.toThrow();
    await rebuilder.idle();

    expect(onError.calls).toHaveLength(1);
    expect(onError.calls[0][0].message).toBe('boom');

    // The scheduler still works after a failed run.
    rebuilder.trigger();
    await rebuilder.idle();

    expect(run.calls).toHaveLength(2);
    expect(onError.calls).toHaveLength(1);
  });

  it('handles a run that throws synchronously', async () => {
    const onError = fakeFn();
    const run = () => {
      throw new Error('sync');
    };
    const rebuilder = createRebuilder({ run, delayMs: DELAY, onError });

    rebuilder.trigger();
    await rebuilder.idle();

    expect(onError.calls).toHaveLength(1);
    expect(onError.calls[0][0].message).toBe('sync');
  });

  it('does not stop when onError itself throws', async () => {
    const run = fakeFn(async () => {
      throw new Error('x');
    });
    const rebuilder = createRebuilder({
      run,
      delayMs: DELAY,
      onError: () => {
        throw new Error('handler broke');
      }
    });

    rebuilder.trigger();
    await expect(rebuilder.idle()).resolves.toBeUndefined();

    rebuilder.trigger();
    await rebuilder.idle();

    expect(run.calls).toHaveLength(2);
  });

  it('flush runs a pending build now, without the delay', async () => {
    const run = fakeFn(async () => {});
    const rebuilder = createRebuilder({ run, delayMs: 60_000 });

    rebuilder.trigger();
    await rebuilder.flush();

    expect(run.calls).toHaveLength(1);
  });

  it('flush with nothing pending resolves at once', async () => {
    const run = fakeFn(async () => {});
    const rebuilder = createRebuilder({ run, delayMs: DELAY });

    await rebuilder.flush();

    expect(run.calls).toHaveLength(0);
  });

  it('idle waits for a pending debounce and for an active run', async () => {
    let finished = false;
    const run = async () => {
      await sleep(20);
      finished = true;
    };
    const rebuilder = createRebuilder({ run, delayMs: DELAY });

    rebuilder.trigger();
    await rebuilder.idle();

    expect(finished).toBe(true);
  });
});
