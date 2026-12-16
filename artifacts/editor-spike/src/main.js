import './style.css';

import {EditorState, Compartment} from '@codemirror/state';
import {
  EditorView,
  keymap,
  lineNumbers,
  highlightActiveLine,
  highlightActiveLineGutter,
  highlightSpecialChars,
  drawSelection,
  dropCursor,
  rectangularSelection,
  crosshairCursor
} from '@codemirror/view';
import {javascript} from '@codemirror/lang-javascript';
import {autocompletion, completionKeymap, startCompletion} from '@codemirror/autocomplete';
import {linter, lintGutter, lintKeymap} from '@codemirror/lint';
import {syntaxTree, bracketMatching} from '@codemirror/language';
import {defaultKeymap, history, historyKeymap, indentWithTab} from '@codemirror/commands';

import {lesson} from './lesson.js';
import {runSandbox, TIMEOUT_MS} from './runner.js';

const DRAFT_PREFIX = 'editor-spike:draft:';

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined && text !== null) node.textContent = String(text);
  return node;
}

function formatDuration(ms) {
  return Number.isFinite(Number(ms)) ? `${Math.round(Number(ms))} ms` : 'duration unknown';
}

/** Syntax diagnostics straight from the Lezer tree: no parser API or lint rules needed. */
function syntaxDiagnostics(state) {
  const diagnostics = [];
  syntaxTree(state).iterate({
    enter(node) {
      if (!node.type.isError) return;
      diagnostics.push({
        from: node.from,
        to: Math.max(node.from + 1, node.to),
        severity: 'error',
        message: 'Syntax error',
        source: 'syntax'
      });
    }
  });
  return diagnostics;
}

function diagPosition(state, diag) {
  const line = state.doc.lineAt(diag.from);
  return {line: line.number, column: diag.from - line.from + 1};
}

export function mount(root, options = {}) {
  const lessonData = options.lesson || lesson;
  const draftKey = DRAFT_PREFIX + lessonData.id;

  let draftTimer = null;
  let editorView = null;
  let restoredDraft = false;
  let lastResult = null;
  let fallbackMode = false;

  const editorHost = root.querySelector('[data-editor-host]');
  const fallbackHost = root.querySelector('[data-fallback-host]');
  const fallbackText = root.querySelector('[data-fallback-text]');
  const refHost = root.querySelector('[data-ref-host]');
  const statusEl = root.querySelector('[data-status]');
  const resultsEl = root.querySelector('[data-results]');
  const consoleEl = root.querySelector('[data-console]');
  const draftEl = root.querySelector('[data-draft-status]');
  const refToggle = root.querySelector('[data-ref-toggle]');
  const wrapToggle = root.querySelector('[data-wrap-toggle]');
  const runBtn = root.querySelector('[data-action-run]');
  const checkBtn = root.querySelector('[data-action-check]');
  const resetBtn = root.querySelector('[data-action-reset]');
  const referenceBtn = root.querySelector('[data-action-reference]');
  const fallbackToggle = root.querySelector('[data-action-fallback]');

  const theme = EditorView.theme({
    '&': {
      fontSize: '14px',
      height: '100%',
      backgroundColor: '#0b0d0b',
      color: '#dfe6dd'
    },
    '.cm-gutters': {
      backgroundColor: '#0b0d0b',
      color: '#b8c2b8',
      borderRight: '1px solid #243028'
    },
    '.cm-scroller:focus': {outline: '2px solid #7dd3fc', outlineOffset: '-2px'},
    '.cm-content:focus': {outline: '2px solid #7dd3fc', outlineOffset: '-2px'},
    '.cm-activeLine': {backgroundColor: 'rgba(99, 242, 200, 0.06)'},
    '.cm-activeLineGutter': {backgroundColor: 'rgba(99, 242, 200, 0.10)'},
    '.cm-matchingBracket': {
      backgroundColor: 'rgba(99, 242, 200, 0.22)',
      outline: '1px solid #63f2c8'
    },
    '.cm-content': {padding: '10px 0'},
    '.cm-line': {padding: '0 12px'},
    '.cm-scroller': {outline: 'none'}
  }, {dark: true});

  const wrapCompartment = new Compartment();

  const currentCode = () => (fallbackMode ? fallbackText.value : editorView.state.doc.toString());

  function setCode(code) {
    if (fallbackMode) {
      fallbackText.value = code;
      return;
    }
    editorView.dispatch({
      changes: {from: 0, to: editorView.state.doc.length, insert: code},
      selection: {anchor: 0}
    });
  }

  function showStatus(text, kind = 'info') {
    statusEl.textContent = text;
    statusEl.dataset.kind = kind;
  }

  function clearResults() {
    resultsEl.replaceChildren();
    consoleEl.textContent = '';
  }

  function renderTestResults(testResults) {
    if (!Array.isArray(testResults) || testResults.length === 0) {
      resultsEl.append(el('p', 'muted', 'No tests were run.'));
      return;
    }
    const list = el('ul', 'test-list');
    for (const test of testResults) {
      const item = el('li', test.passed ? 'test pass' : 'test fail');
      item.append(el('span', 'test-name', test.name));
      item.append(el('span', 'test-mark', test.passed ? 'PASS' : 'FAIL'));
      if (!test.passed) {
        if (test.expected != null) item.append(el('code', 'test-io', `expected: ${test.expected}`));
        if (test.actual != null) item.append(el('code', 'test-io', `actual: ${test.actual}`));
        if (!test.expected && !test.actual && test.error) item.append(el('code', 'test-io', test.error));
      }
      list.append(item);
    }
    resultsEl.append(list);
  }

  function renderError(error) {
    const card = el('div', 'error-card');
    card.dataset.error = 'true';

    if (!error || error.line === null || error.line === undefined) {
      card.append(el('h3', 'error-title', 'Execution needs attention'));
      card.append(el('p', 'error-message', error?.message || 'Unknown error.'));
      card.append(
        el(
          'p',
          'error-hint',
          error?.reason === 'timeout'
            ? `The worker was terminated after ${TIMEOUT_MS / 1000}s. A hang has no editor line.`
            : 'The error has no usable editor position.'
        )
      );
    } else if (error.line === 0) {
      card.append(el('h3', 'error-title', 'Error in the runner prefix'));
      card.append(el('p', 'error-message', error.message));
      card.append(
        el('p', 'error-hint', 'The position belongs to the generated `"use strict";\n` line, not to your code.')
      );
    } else {
      card.dataset.line = String(error.line);
      card.dataset.column = String(error.column ?? 1);
      card.dataset.mapped = String(Boolean(error.inUserCode));
      card.append(el('h3', 'error-title', `Line ${error.line}, column ${error.column ?? 1}`));
      card.append(el('p', 'error-message', `${error.name}: ${error.message}`));
      card.append(
        el(
          'p',
          'error-hint',
          error.source === 'editor-parser'
            ? error.parserNote ||
                'Position from the editor parser; V8 does not report a reliable position for new Function compile errors.'
            : error.inUserCode
              ? 'Mapped from generated source by subtracting the runner offset (parameter line, ") {" line, strict line).'
              : 'Position is outside the editor (runner parameters/strict line or trailing return).'
        )
      );
    }

    if (error?.stack) {
      const details = el('details', 'error-stack');
      details.append(el('summary', null, 'Stack'));
      details.append(el('pre', null, error.stack));
      card.append(details);
    }

    resultsEl.append(card);
  }

  function renderResult(result) {
    resultsEl.replaceChildren();
    consoleEl.textContent = [result.stdout, result.stderr].filter(Boolean).join('\n');

    if (result.timedOut) {
      showStatus(`Timed out after ${TIMEOUT_MS / 1000}s — worker terminated`, 'error');
      renderError(result.error);
      return;
    }

    if (result.ok === false) {
      showStatus('Runtime or syntax error', 'error');
      renderError(result.error);
      return;
    }

    if (result.mode === 'check') {
      const total = Array.isArray(result.testResults) ? result.testResults.length : 0;
      const passed = result.testResults.filter((test) => test.passed).length;
      showStatus(
        result.passed ? `Passed ${passed}/${total}` : `Check failed — ${total - passed}/${total} failed`,
        result.passed ? 'ok' : 'error'
      );
      renderTestResults(result.testResults);
      return;
    }

    showStatus(`Ran in ${formatDuration(result.durationMs)}`, 'ok');
    if (result.result && result.result.hasSolution === false) {
      resultsEl.append(el('p', 'warn', 'No solution function found. Define solution(...).'));
    }
    const output = el('div', 'run-output');
    output.append(el('h3', null, 'Console'));
    if (result.stdout || result.stderr) {
      output.append(el('pre', 'console-inline', [result.stdout, result.stderr].filter(Boolean).join('\n')));
    } else {
      output.append(el('p', 'muted', 'No console output.'));
    }
    resultsEl.append(output);
  }

  // Syntax diagnostics come from the Lezer tree and refresh on every doc
  // change. Runtime errors are surfaced in the error card with the same
  // line/column (the worker returns them mapped), which avoids depending on
  // lint-plugin internals for a second diagnostics source.
  function syntaxLinter(input) {
    // This @codemirror/lint build invokes the source with the EditorView, not
    // the EditorState. Accept either so the linter does not depend on that.
    const state = input?.state ?? input;
    return syntaxDiagnostics(state);
  }

  async function execute(mode) {
    const code = currentCode();
    if (!code.trim()) {
      showStatus('Nothing to run — the editor is empty.', 'warn');
      return;
    }

    runBtn.disabled = true;
    checkBtn.disabled = true;
    showStatus(mode === 'check' ? 'Checking…' : 'Running…', 'info');

    try {
      const result = await runSandbox({code, mode, tests: lessonData.tests});
      lastResult = result;

      // V8 does not give a reliable token position for `new Function` compile
      // errors (its stack can point past the bad token), so syntax positions
      // come from the editor's Lezer parse; runtime positions come from the
      // worker's stack, offset by the detected runner line.
      if (result.ok === false && result.error?.source === 'syntax' && editorView) {
        const diagnostic = syntaxLinter(editorView.state)[0];
        if (diagnostic) {
          const position = diagPosition(editorView.state, diagnostic);
          result.error.line = position.line;
          result.error.column = position.column;
          result.error.inUserCode = true;
          result.error.source = 'editor-parser';
          result.error.parserNote =
            'Position from the editor parser (Lezer); V8 does not report a reliable position for new Function compile errors.';
        }
      }

      renderResult(result);
    } catch (error) {
      showStatus('Runner bridge failed.', 'error');
      renderError({
        message: error?.message || String(error),
        name: 'Error',
        line: null,
        column: null,
        inUserCode: false,
        reason: 'bridge'
      });
    } finally {
      runBtn.disabled = false;
      checkBtn.disabled = false;
    }
  }

  const runCommand = () => {
    execute('run');
    return true;
  };

  const checkCommand = () => {
    execute('check');
    return true;
  };

  const keymapExt = keymap.of([
    ...defaultKeymap,
    ...historyKeymap,
    ...completionKeymap,
    ...lintKeymap,
    indentWithTab,
    {key: 'Ctrl-Enter', run: runCommand},
    {key: 'Cmd-Enter', run: runCommand},
    {key: 'Ctrl-Shift-Enter', run: checkCommand},
    {key: 'Cmd-Shift-Enter', run: checkCommand}
  ]);

  function baseExtensions() {
    return [
      lineNumbers(),
      highlightActiveLine(),
      highlightActiveLineGutter(),
      highlightSpecialChars(),
      drawSelection(),
      dropCursor(),
      rectangularSelection(),
      crosshairCursor(),
      javascript(),
      bracketMatching(),
      autocompletion({
        activateOnTyping: true,
        maxUpcomingLen: 80
      }),
      linter(syntaxLinter),
      lintGutter(),
      history(),
      keymapExt,
      theme,
      EditorView.updateListener.of((update) => {
        if (update.docChanged) scheduleDraftSave();
      }),
      wrapCompartment.of([]),
      EditorView.contentAttributes.of({
        'aria-label': 'JavaScript code editor',
        role: 'textbox',
        'aria-multiline': 'true'
      })
    ];
  }

  function createEditor() {
    const state = EditorState.create({
      doc: lessonData.practiceStarter,
      extensions: baseExtensions()
    });
    editorView = new EditorView({
      state,
      parent: editorHost,
      attrs: {'aria-label': 'JavaScript code editor'}
    });
    editorView.scrollDOM.setAttribute('tabindex', '0');
    editorView.scrollDOM.setAttribute('role', 'region');
    editorView.scrollDOM.setAttribute('aria-label', 'Code editor scrollable area');
  }

  function createReference() {
    const state = EditorState.create({
      doc: lessonData.referenceCode,
      extensions: [
        lineNumbers(),
        highlightActiveLineGutter(),
        highlightSpecialChars(),
        javascript(),
        bracketMatching(),
        EditorView.editable.of(false),
        EditorView.theme({
          '&': {fontSize: '12.5px', backgroundColor: '#0a0c0a', color: '#b9c4b8'},
          '.cm-gutters': {backgroundColor: '#0a0c0a', color: '#b8c2b8'},
          '.cm-scroller:focus': {outline: '2px solid #7dd3fc', outlineOffset: '-2px'},
          '.cm-content:focus': {outline: '2px solid #7dd3fc', outlineOffset: '-2px'}
        }, {dark: true}),
        EditorView.contentAttributes.of({
          'aria-label': 'Reference implementation',
          role: 'textbox',
          'aria-multiline': 'true'
        })
      ]
    });
    const referenceView = new EditorView({state, parent: refHost});
    referenceView.scrollDOM.setAttribute('tabindex', '0');
    referenceView.scrollDOM.setAttribute('role', 'region');
    referenceView.scrollDOM.setAttribute('aria-label', 'Reference implementation scrollable area');
  }

  function updateFallbackUI() {
    if (fallbackMode) {
      editorHost.hidden = true;
      fallbackHost.hidden = false;
      fallbackText.value = editorView.state.doc.toString();
      fallbackToggle.setAttribute('aria-pressed', 'true');
      fallbackToggle.textContent = 'CodeMirror editor';
      fallbackText.focus();
    } else {
      fallbackHost.hidden = true;
      editorHost.hidden = false;
      fallbackToggle.setAttribute('aria-pressed', 'false');
      fallbackToggle.textContent = 'Plain textarea fallback';
      editorView.focus();
    }
  }

  function toggleFallback() {
    const goingToFallback = !fallbackMode;
    if (goingToFallback) {
      fallbackText.value = editorView.state.doc.toString();
    } else {
      // Push textarea edits back into CodeMirror before hiding it.
      fallbackMode = false;
      setCode(fallbackText.value);
    }
    fallbackMode = goingToFallback;
    updateFallbackUI();
    showStatus(
      fallbackMode ? 'Plain textarea fallback active.' : 'CodeMirror editor active.',
      'info'
    );
  }

  function scheduleDraftSave() {
    clearTimeout(draftTimer);
    draftTimer = setTimeout(() => {
      try {
        localStorage.setItem(
          draftKey,
          JSON.stringify({code: currentCode(), savedAt: new Date().toISOString()})
        );
        draftEl.textContent = restoredDraft
          ? 'Draft restored. Changes autosave locally.'
          : 'Draft saved locally.';
      } catch {
        draftEl.textContent = 'Draft unavailable (storage blocked).';
      }
    }, 500);
  }

  function restoreDraft() {
    let raw = null;
    try {
      raw = localStorage.getItem(draftKey);
    } catch {
      return false;
    }
    if (!raw) return false;
    try {
      const draft = JSON.parse(raw);
      if (typeof draft?.code !== 'string') return false;
      setCode(draft.code);
      restoredDraft = true;
      draftEl.textContent = `Draft restored from ${new Date(draft.savedAt).toLocaleTimeString()}.`;
      return true;
    } catch {
      return false;
    }
  }

  function reset() {
    setCode(lessonData.practiceStarter);
    clearResults();
    try {
      localStorage.removeItem(draftKey);
    } catch {
      // Ignore storage failures; the editor still resets.
    }
    draftEl.textContent = 'Draft cleared. Starter code restored.';
    showStatus('Reset — starter code restored.', 'info');
    editorView.focus();
  }

  // ---- wiring -------------------------------------------------------------
  runBtn.addEventListener('click', () => execute('run'));
  checkBtn.addEventListener('click', () => execute('check'));
  resetBtn.addEventListener('click', reset);

  if (referenceBtn) {
    referenceBtn.addEventListener('click', () => {
      setCode(lessonData.referenceCode);
      showStatus('Reference loaded into the editor.', 'ok');
    });
  }
  fallbackToggle.addEventListener('click', toggleFallback);

  refToggle.addEventListener('click', () => {
    const pane = root.querySelector('[data-ref-pane]');
    const hidden = pane.classList.toggle('is-hidden');
    refToggle.setAttribute('aria-expanded', String(!hidden));
    refToggle.textContent = hidden ? 'Show reference' : 'Hide reference';
  });

  wrapToggle.addEventListener('click', () => {
    const on = wrapToggle.getAttribute('aria-pressed') !== 'true';
    wrapToggle.setAttribute('aria-pressed', String(on));
    wrapToggle.textContent = on ? 'Wrap: off' : 'Wrap: on';
    const ext = on ? [EditorView.lineWrapping] : [];
    editorView.dispatch({effects: wrapCompartment.reconfigure(ext)});
  });

  // ---- init ---------------------------------------------------------------
  createEditor();
  createReference();

  if (window.matchMedia('(max-width: 700px)').matches) {
    editorView.dispatch({effects: wrapCompartment.reconfigure([EditorView.lineWrapping])});
    wrapToggle.setAttribute('aria-pressed', 'true');
    wrapToggle.textContent = 'Wrap: on';
  }

  const restored = restoreDraft();
  if (!restored) draftEl.textContent = 'No saved draft.';

  // Programmatic surface for QA/integration. The E2E still types real keystrokes.
  root.__spike = {
    getValue: currentCode,
    setValue: (code) => setCode(code),
    run: () => execute('run'),
    check: () => execute('check'),
    reset,
    toggleFallback,
    triggerCompletion: () => {
      if (editorView) startCompletion(editorView);
    },
    getDoc: () => (fallbackMode ? fallbackText.value : editorView.state.doc.toString()),
    setCursor: (offset) => {
      if (editorView) editorView.dispatch({selection: {anchor: offset}});
    },
    get lastResult() {
      return lastResult;
    },
    getDiagnostics: () => {
      if (!editorView) return [];
      return syntaxLinter(editorView.state).map((diag) => {
        const pos = diagPosition(editorView.state, diag);
        return {line: pos.line, column: pos.column, message: diag.message, severity: diag.severity};
      });
    }
  };

  showStatus(restored ? 'Ready — draft restored.' : 'Ready — starter code loaded.', 'ok');
  return {editorView, lesson: lessonData, reset, execute};
}

let activeView = null;

export function init(options = {}) {
  const root = document.querySelector('[data-editor-spike]');
  if (!root) return null;

  const lessonData = options.lesson || lesson;

  if (activeView) {
    activeView.destroy();
    activeView = null;
  }

  const title = root.querySelector('[data-lesson-title]');
  const desc = root.querySelector('[data-lesson-desc]');
  if (title) title.textContent = lessonData.title;
  if (desc) desc.textContent = ` — ${lessonData.description}`;

  const mounted = mount(root, { lesson: lessonData });
  activeView = mounted.editorView;
  return mounted;
}
