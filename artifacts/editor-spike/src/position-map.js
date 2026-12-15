/**
 * Position mapping between the generated runner source and editor lines.
 *
 * Execution shape (mirrors frontend/src/sandbox-worker.js):
 *
 *   new Function(...params, `"use strict";\n${code}\n;return ...`)
 *
 * The generated source has a parameter-list line, a `) {` line and the
 * `"use strict";` line before the body, so user line 1 is not on line 1 or 2.
 * This module therefore takes the generated line of user line 1 (`lineOffset`)
 * rather than assuming a fixed value. The worker detects that line at startup
 * from the constructed function's source, so a change in the Function
 * construction cannot silently shift every diagnostic by one.
 *
 * Columns are unchanged for every line after the first: the prefix and
 * parameter lines contain no user code.
 *
 * Pure module: unit-tested in Node and shared by the worker and UI.
 */

// Measured with the app's full parameter list and the strict prefix: line 1
// is the parameter list, line 2 is ") {", line 3 is "use strict";, and user
// line 1 is line 4. The worker detects the actual value at runtime and passes
// it in, so this default only applies to direct mapper calls.
export const DEFAULT_LINE_OFFSET = 4;

export function codeLineCount(code) {
  if (typeof code !== 'string') return 0;
  if (code === '') return 0;
  return code.split('\n').length;
}

/**
 * Map a 1-based generated line/column to 1-based editor line/column.
 * `lineOffset` is the generated line on which user line 1 starts.
 * Returns `inUserCode: false` for positions in the parameter lines/prefix or
 * past the trailing return, so the UI can say so instead of guessing.
 */
export function mapPosition(generatedLine, generatedColumn, code, lineOffset = DEFAULT_LINE_OFFSET) {
  const total = codeLineCount(code);
  const column =
    Number.isFinite(generatedColumn) && generatedColumn >= 1 ? generatedColumn : 1;

  if (!Number.isFinite(generatedLine) || generatedLine < 1) {
    return {
      line: null,
      column: null,
      inUserCode: false,
      reason: 'no-position',
      generatedLine: null,
      generatedColumn: Number.isFinite(generatedColumn) ? generatedColumn : null
    };
  }

  if (generatedLine < lineOffset) {
    return {
      line: 0,
      column: null,
      inUserCode: false,
      reason: generatedLine === lineOffset - 1 ? 'prefix-line' : 'before-code',
      generatedLine,
      generatedColumn: column
    };
  }

  const line = generatedLine - lineOffset + 1;

  if (line > total) {
    return {
      line,
      column: null,
      inUserCode: false,
      reason: 'after-code',
      generatedLine,
      generatedColumn: column
    };
  }

  return {
    line,
    column,
    inUserCode: true,
    reason: null,
    generatedLine,
    generatedColumn: column
  };
}

/** Pull the eval position out of a V8 stack, if there is one. */
export function findEvalPosition(stack) {
  const text = typeof stack === 'string' ? stack : '';
  if (!text) return null;

  // Chrome/V8: the user frame is rendered with an <anonymous> position.
  const evalMatch = text.match(/<anonymous>:(\d+):(\d+)/);
  if (evalMatch) {
    return { line: Number(evalMatch[1]), column: Number(evalMatch[2]) };
  }

  // Firefox/Safari-style frames that still name the eval/eval'ed script.
  const evalFrame = text
    .split('\n')
    .find((line) => /eval|<anonymous>/.test(line) && /:\d+:\d+/.test(line));
  if (evalFrame) {
    const match = evalFrame.match(/:(\d+):(\d+)/);
    if (match) return { line: Number(match[1]), column: Number(match[2]) };
  }

  return null;
}

/**
 * Build a structured, editor-friendly error from a thrown value and the source
 * that was evaluated. `error.lineNumber/columnNumber` are legacy V8 syntax
 * fields; modern V8 reports syntax errors only in the stack, which can point
 * past the bad token — the UI prefers the editor parser for those (see main.js).
 */
export function mapError(error, code, lineOffset = DEFAULT_LINE_OFFSET) {
  const message = error?.message ? String(error.message) : String(error ?? 'Unknown error');
  const name = error?.name ? String(error.name) : 'Error';

  let generatedLine = error?.lineNumber ?? null;
  let generatedColumn = error?.columnNumber ?? null;
  let source = 'syntaxError';

  if (generatedLine == null) {
    const pos = findEvalPosition(error?.stack);
    if (pos) {
      generatedLine = pos.line;
      generatedColumn = pos.column;
      source = error?.name === 'SyntaxError' ? 'syntax' : 'runtime';
    }
  }

  if (generatedLine == null) {
    return {
      message,
      name,
      line: null,
      column: null,
      inUserCode: false,
      reason: 'unmapped',
      source,
      stack: typeof error?.stack === 'string' ? error.stack : null
    };
  }

  const mapped = mapPosition(generatedLine, generatedColumn, code, lineOffset);

  return {
    message,
    name,
    ...mapped,
    source,
    stack: typeof error?.stack === 'string' ? error.stack : null
  };
}
