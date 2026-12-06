(function () {
  'use strict';

  const WORKER_URL = '/src/sandbox-worker.js';
  const MAX_CODE_LENGTH = 200000;

  function run(options = {}) {
    const {
      code,
      tests = [],
      mode = 'run',
      timeoutMs = 2500
    } = options;

    if (typeof code !== 'string') {
      return Promise.reject(new Error('No code was provided.'));
    }
    if (code.length > MAX_CODE_LENGTH) {
      return Promise.reject(new Error('Code is too large for the sandbox.'));
    }
    if (mode !== 'run' && mode !== 'check') {
      return Promise.reject(new Error('Unknown execution mode.'));
    }

    return new Promise((resolve, reject) => {
      let worker = null;
      let settled = false;
      let timer = null;

      const finish = (settle, value) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        if (worker) {
          try { worker.terminate(); } catch { /* already terminated */ }
          worker = null;
        }
        settle(value);
      };

      try {
        worker = new Worker(WORKER_URL);
      } catch (error) {
        reject(new Error('Could not start the sandbox worker. Refresh the page to retry.'));
        return;
      }

      timer = setTimeout(() => {
        finish(resolve, {
          id: null,
          ok: false,
          mode,
          timedOut: true,
          logs: [],
          stdout: '',
          stderr: '',
          testResults: [],
          passed: false,
          result: null,
          error: `Execution timed out after ${timeoutMs} ms.`,
          durationMs: timeoutMs
        });
      }, timeoutMs);

      worker.onmessage = (event) => {
        finish(resolve, event.data || {});
      };

      worker.onerror = (event) => {
        finish(reject, new Error(event?.message || 'The sandbox worker crashed.'));
      };

      worker.onmessageerror = () => {
        finish(reject, new Error('The sandbox worker returned an unreadable message.'));
      };

      worker.postMessage({ id: 1, code, tests, mode, timeoutMs });
    });
  }

  window.CognoscentSandboxRunner = { run };
})();