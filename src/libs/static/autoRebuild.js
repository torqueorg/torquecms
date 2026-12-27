// Debounced, non-overlapping rebuild scheduler.
//
// trigger() starts a timer. Calls made within delayMs share one run.
// If trigger() is called while a run is active, one more run follows the
// active run. Runs never overlap. Errors go to onError and are not thrown.
export function createRebuilder({
  run,
  delayMs = 500,
  onError = err => console.error('static rebuild failed:', err)
} = {}) {
  if (typeof run !== 'function') {
    throw new TypeError('run must be a function');
  }

  let timer = null;
  let running = false;
  let dirty = false; // the debounce timer fired during a run
  const waiters = [];

  const isIdle = () => timer === null && !running && !dirty;

  function settle() {
    if (!isIdle()) {
      return;
    }

    while (waiters.length) {
      waiters.shift()();
    }
  }

  async function execute() {
    running = true;
    dirty = false;

    try {
      await run();
    } catch (err) {
      try {
        onError(err);
      } catch {
        // A broken onError must not stop the scheduler.
      }
    }

    running = false;

    if (dirty) {
      return execute();
    }

    settle();
  }

  function fire() {
    timer = null;

    if (running) {
      dirty = true;
      return;
    }

    execute();
  }

  function trigger() {
    if (timer !== null) {
      clearTimeout(timer);
    }

    timer = setTimeout(fire, delayMs);
  }

  function idle() {
    return new Promise(resolve => {
      waiters.push(resolve);
      settle();
    });
  }

  // Runs a pending rebuild now, without waiting for the debounce delay.
  function flush() {
    if (timer !== null) {
      clearTimeout(timer);
      fire();
    }

    return idle();
  }

  return { trigger, flush, idle };
}

export default createRebuilder;
