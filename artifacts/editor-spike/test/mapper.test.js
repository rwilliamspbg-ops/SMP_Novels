import test from 'node:test';
import assert from 'node:assert/strict';
import {
  mapPosition,
  mapError,
  findEvalPosition,
  codeLineCount,
  DEFAULT_LINE_OFFSET
} from '../src/position-map.js';

// Same parameter list as the worker (params line + ") {" line + strict line
// before user line 1).
const OFFSET = DEFAULT_LINE_OFFSET;

const code = [
  'function solution(readings) {',
  '  return readings.map((r) => r * 2)',
  '}',
  'const boom = notDefined',
  'console.log(boom);',
  ''
].join('\n');

test('user line 1 is not generated line 1 or 2', () => {
  assert.equal(OFFSET, 4);
  assert.equal(mapPosition(OFFSET, 1, code).line, 1);
  assert.equal(mapPosition(OFFSET, 1, code).column, 1);
});

test('columns are not shifted by the prefix', () => {
  const mapped = mapPosition(OFFSET + 4, 20, code);
  assert.equal(mapped.line, 5);
  assert.equal(mapped.column, 20);
  assert.equal(mapped.inUserCode, true);
});

test('parameter lines and the strict line are not reported as editor lines', () => {
  const params = mapPosition(OFFSET - 2, 1, code);
  assert.equal(params.line, 0);
  assert.equal(params.reason, 'before-code');

  const strict = mapPosition(OFFSET - 1, 1, code);
  assert.equal(strict.line, 0);
  assert.equal(strict.reason, 'prefix-line');
});

test('positions past the trailing return are flagged', () => {
  const total = codeLineCount(code);
  const mapped = mapPosition(OFFSET + total + 1, 1, code);
  assert.equal(mapped.inUserCode, false);
  assert.equal(mapped.reason, 'after-code');
  assert.equal(mapped.line, total + 2);
});

test('runtime stack positions map by subtracting the runner offset', () => {
  const error = new Error('boom');
  error.stack =
    'TypeError: notDefined is not defined\n' +
    '    at eval (eval at <anonymous> (file:///worker.js), <anonymous>:7:14)\n' +
    '    at file:///worker.js:1:1';
  const mapped = mapError(error, code, OFFSET);
  assert.equal(mapped.line, 4);
  assert.equal(mapped.column, 14);
  assert.equal(mapped.inUserCode, true);
  assert.equal(mapped.source, 'runtime');
});

test('syntax errors use V8 lineNumber/columnNumber then shift back', () => {
  const error = new SyntaxError("Unexpected token '='");
  error.lineNumber = 5;
  error.columnNumber = 5;
  const mapped = mapError(error, code, OFFSET);
  assert.equal(mapped.line, 2);
  assert.equal(mapped.column, 5);
  assert.equal(mapped.source, 'syntaxError');
});

test('unmapped errors are explicit rather than guessed', () => {
  const error = new Error('nope');
  // A stack with no eval frame: must not be interpreted as user code.
  error.stack = 'Error: nope\n    at doWork (file:///worker.js:12:5)';
  const mapped = mapError(error, code, OFFSET);
  assert.equal(mapped.line, null);
  assert.equal(mapped.reason, 'unmapped');
});

test('findEvalPosition prefers the eval frame', () => {
  assert.deepEqual(findEvalPosition('at foo (file:///a.js:99:2)\n    at eval (eval at x, <anonymous>:4:8)'), {
    line: 4,
    column: 8
  });
});

test('empty source has no user lines', () => {
  assert.equal(codeLineCount(''), 0);
  assert.equal(mapPosition(OFFSET + 1, 1, '').reason, 'after-code');
});

test('the real runner construction yields a usable offset', () => {
  const params = [
    'console',
    'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval',
    'Math', 'JSON', 'Object', 'Array', 'String', 'Number', 'Boolean',
    'Promise', 'Map', 'Set', 'WeakMap', 'WeakSet', 'Date', 'RegExp',
    'Error', 'TypeError', 'RangeError', 'SyntaxError', 'EvalError',
    'Uint8Array', 'Int8Array', 'Uint16Array', 'Int32Array', 'Uint32Array',
    'Float32Array', 'Float64Array', 'BigInt64Array', 'BigUint64Array',
    'ArrayBuffer', 'DataView', 'TextEncoder', 'TextDecoder'
  ];
  const build = (body) => new Function(...params, body);

  const offset = (() => {
    const source = build('"use strict";\nthrow new Error("__offset_probe__");\n').toString();
    const index = source.split('\n').findIndex((line) =>
      line.includes('throw new Error("__offset_probe__")')
    );
    assert.ok(index >= 0, 'probe line should be present in the function source');
    return index + 1;
  })();

  assert.equal(offset, OFFSET);

  let thrown;
  try {
    // Match the real body shape: the strict line precedes user line 1.
    build('"use strict";\nthrow new Error("probe");\n')(console);
  } catch (error) {
    thrown = error;
  }

  const pos = findEvalPosition(thrown.stack);
  assert.ok(pos, 'stack should contain an eval frame');
  const mapped = mapPosition(pos.line, pos.column, 'throw new Error("probe");\n', offset);
  assert.equal(mapped.line, 1);
  assert.equal(mapped.inUserCode, true);
});
