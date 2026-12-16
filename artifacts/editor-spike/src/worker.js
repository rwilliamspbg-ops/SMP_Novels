/**
 * Isolated JavaScript runner for the editor spike.
 *
 * Modeled on frontend/src/sandbox-worker.js: the worker is the execution
 * boundary, with no DOM/network/storage. The main thread owns the 2.5s hard
 * timeout by terminating this worker.
 *
 * Difference from the app worker: failures are returned as structured objects
 * with editor-accurate line/column, using the same `"use strict";\n` prefix the
 * app's sandbox uses. See src/position-map.js.
 */

import { mapError } from './position-map.js';

const parentPost = self.postMessage.bind(self);

const MAX_LOG_ENTRIES = 200;
const MAX_LOG_CHARS = 2000;
const MAX_FORMATTED_VALUE = 4000;

// Same parameter list as frontend/src/sandbox-worker.js. The parameter list
// occupies its own generated line, so the body does not start at line 1.
const FUNCTION_PARAMS = [
  'console',
  'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval',
  'Math', 'JSON', 'Object', 'Array', 'String', 'Number', 'Boolean',
  'Promise', 'Map', 'Set', 'WeakMap', 'WeakSet', 'Date', 'RegExp',
  'Error', 'TypeError', 'RangeError', 'SyntaxError', 'EvalError',
  'Uint8Array', 'Int8Array', 'Uint16Array', 'Int32Array', 'Uint32Array',
  'Float32Array', 'Float64Array', 'BigInt64Array', 'BigUint64Array',
  'ArrayBuffer', 'DataView', 'TextEncoder', 'TextDecoder'
];

function buildRunner(body) {
  return new Function(...FUNCTION_PARAMS, body);
}

// Detect the generated line of user line 1 from the constructed function's own
// source. Hardcoding 1 (or 2) breaks if the parameter list or wrapper changes.
// The probe throws on the first user line, so the reported frame is user line 1.
const RUNNER_LINE_OFFSET = (() => {
  // Match the real body shape: the strict line precedes user line 1.
  const source = buildRunner('"use strict";\nthrow new Error("__offset_probe__");\n').toString();
  const index = source.split('\n').findIndex((line) =>
    line.includes('throw new Error("__offset_probe__")')
  );
  if (index < 0) throw new Error('Could not locate the runner body start.');
  return index + 1;
})();

class SandboxError extends Error {}

function formatValue(value, depth = 0, seen = new WeakSet()) {
  if (typeof value === 'string') {
    return value.length > MAX_FORMATTED_VALUE
      ? `${value.slice(0, MAX_FORMATTED_VALUE)}…`
      : value;
  }
  if (value === undefined) return 'undefined';
  if (value === null) return 'null';
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  if (typeof value === 'bigint') return `${value}n`;
  if (typeof value === 'symbol') return value.toString();
  if (typeof value === 'function') return `[Function ${value.name || 'anonymous'}]`;
  if (value instanceof Error) return `${value.name}: ${value.message}`;
  if (depth > 3) return '[...]';

  if (typeof value === 'object') {
    if (seen.has(value)) return '[Circular]';
    seen.add(value);
    try {
      if (value instanceof Uint8Array) {
        const sample = Array.from(value.slice(0, 16)).join(',');
        return `Uint8Array(${value.length}) [${sample}${value.length > 16 ? ', …' : ''}]`;
      }
      if (Array.isArray(value)) {
        const items = value.slice(0, 20).map((item) => formatValue(item, depth + 1, seen));
        const omitted = value.length > 20 ? `, … (+${value.length - 20})` : '';
        return `[${items.join(', ')}${omitted}]`;
      }
      const keys = Object.keys(value);
      const shown = keys.slice(0, 20).map((key) => `${key}: ${formatValue(value[key], depth + 1, seen)}`);
      const omitted = keys.length > 20 ? `, … (+${keys.length - 20})` : '';
      return `{${shown.join(', ')}${omitted}}`;
    } finally {
      seen.delete(value);
    }
  }

  return String(value);
}

function formatConsoleArgs(args) {
  return args
    .map((value) => (typeof value === 'string' ? value : formatValue(value)))
    .join(' ');
}

function createCapturedConsole(logs) {
  const push = (type, args) => {
    if (logs.length >= MAX_LOG_ENTRIES) return;
    const formatted = formatConsoleArgs(args);
    logs.push({ type, text: formatted.slice(0, MAX_LOG_CHARS) });
  };

  return {
    log: (...args) => push('log', args),
    info: (...args) => push('info', args),
    warn: (...args) => push('warn', args),
    error: (...args) => push('error', args),
    debug: (...args) => push('debug', args),
    trace: (...args) => push('trace', args)
  };
}

const BLOCKED_GLOBALS = {
  fetch: () => { throw new SandboxError('Network access is disabled in the sandbox.'); },
  XMLHttpRequest: function () { throw new SandboxError('Network access is disabled in the sandbox.'); },
  WebSocket: function () { throw new SandboxError('Network access is disabled in the sandbox.'); },
  EventSource: function () { throw new SandboxError('Network access is disabled in the sandbox.'); },
  importScripts: function () { throw new SandboxError('importScripts is disabled in the sandbox.'); },
  indexedDB: undefined,
  caches: undefined,
  localStorage: undefined,
  sessionStorage: undefined,
  postMessage: () => { throw new SandboxError('Posting to the parent is disabled in the sandbox.'); },
  close: () => { throw new SandboxError('Closing the worker is disabled in the sandbox.'); }
};

function installSandboxGlobals() {
  const restored = [];
  for (const [key, value] of Object.entries(BLOCKED_GLOBALS)) {
    try {
      const descriptor = Object.getOwnPropertyDescriptor(self, key);
      Object.defineProperty(self, key, {
        value,
        configurable: true,
        writable: true
      });
      restored.push([key, descriptor]);
    } catch {
      // Non-configurable browser globals are still outside the worker's reach.
    }
  }

  try {
    if (self.navigator && 'sendBeacon' in self.navigator) {
      Object.defineProperty(self.navigator, 'sendBeacon', {
        value: () => { throw new SandboxError('Network access is disabled in the sandbox.'); },
        configurable: true,
        writable: true
      });
    }
  } catch {
    // Best effort; the worker still has no DOM or fetch access.
  }

  return restored;
}

function restoreSandboxGlobals(restored) {
  for (const [key, descriptor] of restored) {
    try {
      if (descriptor) Object.defineProperty(self, key, descriptor);
      else delete self[key];
    } catch {
      // Best effort; the worker is terminated after each run.
    }
  }
}

function deepEqual(left, right, seen = new WeakMap()) {
  if (Object.is(left, right)) return true;
  if (typeof left !== typeof right) return false;
  if (left === null || right === null || typeof left !== 'object') return false;

  const prior = seen.get(left);
  if (prior) return prior === right;

  const leftKeys = Object.keys(left);
  const rightKeys = Object.keys(right);
  if (leftKeys.length !== rightKeys.length) return false;

  seen.set(left, right);
  return leftKeys.every((key) => deepEqual(left[key], right[key], seen));
}

function createAssert() {
  const assertion = (operator, actual, expected, message, defaultMessage) => {
    const error = new Error(message || defaultMessage || `Expected ${formatValue(actual)} to equal ${formatValue(expected)}`);
    error.operator = operator;
    error.actual = actual;
    error.expected = expected;
    error.isAssertion = true;
    throw error;
  };

  return {
    equal(actual, expected, message) {
      if (!Object.is(actual, expected)) {
        assertion('equal', actual, expected, message, `Expected ${formatValue(actual)} to equal ${formatValue(expected)}`);
      }
    },
    notEqual(actual, expected, message) {
      if (Object.is(actual, expected)) {
        assertion('notEqual', actual, expected, message, 'Expected values to differ');
      }
    },
    deepEqual(actual, expected, message) {
      if (!deepEqual(actual, expected)) {
        assertion('deepEqual', actual, expected, message, `Expected ${formatValue(actual)} to deeply equal ${formatValue(expected)}`);
      }
    },
    ok(value, message) {
      if (!value) assertion('ok', value, true, message, 'Expected a truthy value');
    },
    throws(fn, message) {
      let threw = false;
      try {
        fn();
      } catch {
        threw = true;
      }
      if (!threw) assertion('throws', undefined, 'to throw', message, 'Expected a throw');
    }
  };
}

function runTests(solution, tests) {
  const assert = createAssert();
  const results = [];

  for (const test of tests) {
    try {
      if (typeof solution !== 'function') {
        throw new Error('No solution function found. Define solution(...).');
      }
      const testFn = new Function('solution', 'assert', `"use strict";\n${test.code}`);
      testFn(solution, assert);
      results.push({ name: test.name, passed: true });
    } catch (error) {
      results.push({
        name: test.name,
        passed: false,
        error: error?.message || String(error),
        operator: error?.isAssertion ? error.operator : null,
        assertion: error?.isAssertion === true,
        expected: error?.isAssertion ? formatValue(error.expected) : null,
        actual: error?.isAssertion ? formatValue(error.actual) : null
      });
    }
  }

  return results;
}

function executeCode(code, logs) {
  const capturedConsole = createCapturedConsole(logs);
  const originalConsole = self.console;
  self.console = capturedConsole;
  const restored = installSandboxGlobals();

  try {
    const runner = buildRunner(
      `"use strict";\n${code}\n;return (typeof solution === 'function') ? solution : null;`
    );

    return runner(
      capturedConsole,
      setTimeout, clearTimeout, setInterval, clearInterval,
      Math, JSON, Object, Array, String, Number, Boolean,
      Promise, Map, Set, WeakMap, WeakSet, Date, RegExp,
      Error, TypeError, RangeError, SyntaxError, EvalError,
      Uint8Array, Int8Array, Uint16Array, Int32Array, Uint32Array,
      Float32Array, Float64Array, BigInt64Array, BigUint64Array,
      ArrayBuffer, DataView, TextEncoder, TextDecoder
    );
  } finally {
    restoreSandboxGlobals(restored);
    self.console = originalConsole;
  }
}

function summarizeLogs(logs) {
  const isError = (entry) => entry.type === 'error' || entry.type === 'warn';
  const format = (entry) => {
    const prefix = isError(entry) ? `[${entry.type}] ` : '';
    return `${prefix}${entry.text}`;
  };
  return {
    stdout: logs.filter((entry) => !isError(entry)).map(format).join('\n'),
    stderr: logs.filter(isError).map(format).join('\n')
  };
}

self.onmessage = (event) => {
  const data = event.data || {};
  const id = data.id;
  const mode = data.mode === 'check' ? 'check' : 'run';
  const started = Date.now();
  const logs = [];
  const code = typeof data.code === 'string' ? data.code : '';

  try {
    if (typeof data.code !== 'string') {
      throw new Error('No code was provided');
    }

    const solution = executeCode(code, logs);
    let testResults = [];
    let passed = null;

    if (mode === 'check') {
      const tests = Array.isArray(data.tests) ? data.tests : [];
      testResults = runTests(solution, tests);
      passed = testResults.length > 0 && testResults.every((test) => test.passed);
    }

    const { stdout, stderr } = summarizeLogs(logs);
    parentPost({
      id,
      ok: true,
      mode,
      timedOut: false,
      logs,
      stdout,
      stderr,
      testResults,
      passed,
      result: { hasSolution: typeof solution === 'function' },
      // The prefix is part of the execution contract; the UI shows it so the
      // line/column numbers are never misread as editor coordinates.
      lineOffset: RUNNER_LINE_OFFSET,
      linesBeforeUserCode: RUNNER_LINE_OFFSET - 1,
      prefix: '"use strict";\n',
      durationMs: Date.now() - started
    });
  } catch (error) {
    // Runtime errors carry a stack with an <anonymous> frame; compile-time
    // syntax errors may only report a position in that stack (sometimes past
    // the bad token), so the UI prefers the editor parser for syntax errors.
    const mapped = mapError(error, code, RUNNER_LINE_OFFSET);
    if (error?.name === 'SyntaxError') mapped.source = 'syntax';
    const { stdout, stderr } = summarizeLogs(logs);
    parentPost({
      id,
      ok: false,
      mode,
      timedOut: false,
      logs,
      stdout,
      stderr,
      testResults: [],
      passed: false,
      result: null,
      error: {
        message: error?.message || String(error),
        name: error?.name || 'Error',
        line: mapped.line,
        column: mapped.column,
        inUserCode: mapped.inUserCode,
        reason: mapped.reason,
        source: mapped.source,
        lineOffset: RUNNER_LINE_OFFSET,
        linesBeforeUserCode: RUNNER_LINE_OFFSET - 1,
        prefix: '"use strict";\n',
        codeLines: code.split('\n').length,
        stack: typeof error?.stack === 'string' ? error.stack : null
      },
      durationMs: Date.now() - started
    });
  }
};
