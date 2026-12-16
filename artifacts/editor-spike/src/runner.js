/**
 * Client-side bridge to the sandboxed runner.
 *
 * The hard 2.5s timeout lives here, on the main thread: a worker blocked in a
 * tight loop cannot be interrupted from inside itself, so the worker is
 * terminated and replaced. This mirrors the app's execution model.
 */

export const TIMEOUT_MS = 2500;

let worker = null;
let nextId = 1;

function getWorker() {
  if (worker) return worker;
  worker = new Worker('dist/worker.js', { type: 'module' });
  return worker;
}

function teardown() {
  if (worker) {
    worker.onmessage = null;
    worker.onerror = null;
    worker.terminate();
    worker = null;
  }
}

function unmappedError(message, reason) {
  return {
    message,
    name: 'Error',
    line: null,
    column: null,
    inUserCode: false,
    reason,
    source: 'client',
    lineOffset: 1,
    stack: null
  };
}

/**
 * @param {{code: string, mode: 'run'|'check', tests?: Array<{name: string, code: string}>}} options
 * @returns {Promise<object>} Structured result from the worker, or a timed-out/error result.
 */
export function runSandbox({ code, mode, tests = [] }) {
  return new Promise((resolve) => {
    let active = true;
    const w = getWorker();
    const id = nextId++;

    const finish = (payload) => {
      if (!active) return;
      active = false;
      clearTimeout(timer);
      w.onmessage = null;
      w.onerror = null;
      resolve(payload);
    };

    const timer = setTimeout(() => {
      // The worker is the execution boundary; killing it is the only way to
      // reclaim a thread stuck in an infinite loop.
      w.terminate();
      worker = null;
      finish({
        id,
        ok: false,
        mode,
        timedOut: true,
        logs: [],
        stdout: '',
        stderr: '',
        testResults: [],
        passed: false,
        result: null,
        error: unmappedError(
          `Execution exceeded the ${TIMEOUT_MS / 1000}s hard limit and was terminated.`,
          'timeout'
        ),
        durationMs: TIMEOUT_MS
      });
    }, TIMEOUT_MS);

    w.onmessage = (event) => {
      const data = event.data;
      if (data && data.id === id) finish(data);
    };

    w.onerror = (event) => {
      finish({
        id,
        ok: false,
        mode,
        timedOut: false,
        logs: [],
        stdout: '',
        stderr: '',
        testResults: [],
        passed: false,
        result: null,
        error: unmappedError(event.message || 'Sandbox worker failed to start.', 'worker-error'),
        durationMs: null
      });
    };

    w.postMessage({ id, code, mode, tests });
  });
}
