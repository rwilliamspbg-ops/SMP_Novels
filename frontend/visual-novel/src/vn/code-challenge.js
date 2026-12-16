/**
 * Chapter 1 FramePool code challenge.
 *
 * Uses the shared browser sandbox runner (/src/sandbox-runner.js + Web Worker)
 * and the existing lesson catalog from /api/sandbox/lessons. It does not
 * duplicate the lesson and never requires a pass: the reader can Skip, which
 * records "skipped" and leaves the run playable.
 *
 * Contract: mountCodeChallenge(container, {lessonId, initialStatus, onStatus})
 *   - onStatus(beatId, 'completed' | 'skipped') once per lifecycle
 *   - returns {setStatus, setUnavailable, destroy}
 */

import { asObject } from './resolve.js';

export const SANDBOX_TIMEOUT_MS = 2500;
export const SANDBOX_LESSONS_ENDPOINT = '/api/sandbox/lessons';

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function clear(node) {
  while (node.firstChild) node.removeChild(node.firstChild);
}

function lessonMatches(lesson, lessonId) {
  if (!lesson || typeof lesson !== 'object') return false;
  return lesson.id === lessonId || lesson.lessonId === lessonId || lesson.storyLessonId === lessonId;
}

function getCode(lesson) {
  if (!lesson) return '';
  const candidates = [
    lesson.practiceStarter,
    lesson.starterCode,
    lesson.code,
    lesson.referenceCode,
    lesson.starter
  ];
  return candidates.find((value) => typeof value === 'string' && value.trim()) || '';
}

function getTests(lesson) {
  if (!lesson) return [];
  if (Array.isArray(lesson.tests)) return lesson.tests.map((test, index) => ({
    name: test?.name || `Check ${index + 1}`,
    code: test?.code || ''
  })).filter((test) => test.code);
  if (typeof lesson.tests === 'string') {
    return lesson.tests.split(/\n\s*-\s*/).map((code, index) => ({
      name: `Check ${index + 1}`,
      code: code.trim()
    })).filter((test) => test.code);
  }
  return [];
}

export function mountCodeChallenge(container, options = {}) {
  const {
    lessonId,
    initialStatus = null,
    onStatus,
    lesson,
    language = 'javascript',
    timeoutMs = SANDBOX_TIMEOUT_MS
  } = options;

  if (!container) return { setStatus() {}, setUnavailable() {}, destroy() {} };

  let status = initialStatus;
  let finished = false;
  let lastResult = null;

  const panel = el('div', 'vn-code-panel');
  panel.setAttribute('data-code-mount', '');
  const head = el('div', 'vn-code-head');
  head.append(el('p', 'vn-eyebrow', 'Chapter engineering challenge'));
  const title = el('h3', 'vn-code-title', 'FramePool: zero-copy buffer reuse');
  const subtitle = el('p', 'vn-code-subtitle', 'Implement acquire()/release() so a released frame can be reused without double-borrowing.');
  head.append(title, subtitle);
  panel.append(head);

  const statusLine = el('p', 'vn-code-status', '');
  panel.append(statusLine);

  const editorWrap = el('div', 'vn-code-editor-wrap');
  const textarea = el('textarea', 'vn-code-editor');
  textarea.value = getCode(lesson);
  textarea.spellcheck = false;
  textarea.setAttribute('aria-label', 'FramePool solution code');
  textarea.rows = 14;
  editorWrap.append(textarea);
  panel.append(editorWrap);

  const actions = el('div', 'vn-code-actions');
  const runButton = el('button', 'vn-btn vn-btn-primary', 'Run');
  const checkButton = el('button', 'vn-btn vn-btn-primary', 'Check');
  const resetButton = el('button', 'vn-btn', 'Reset');
  const skipButton = el('button', 'vn-btn vn-btn-ghost', 'Skip challenge');
  actions.append(runButton, checkButton, resetButton, skipButton);
  panel.append(actions);

  const output = el('pre', 'vn-code-output');
  output.setAttribute('aria-live', 'polite');
  output.textContent = 'Run or Check to execute the Web Worker sandbox. Skip is always available.';
  panel.append(output);

  const meta = el('p', 'vn-code-meta', '');
  panel.append(meta);

  const lessonNote = el('p', 'vn-code-meta', '');
  panel.append(lessonNote);

  function setStatus(nextStatus, options = {}) {
    status = nextStatus;
    finished = nextStatus === 'completed' || nextStatus === 'skipped';
    if (finished) {
      textarea.disabled = true;
      runButton.disabled = true;
      checkButton.disabled = true;
      resetButton.disabled = false;
      skipButton.disabled = true;
      if (nextStatus === 'completed') {
        statusLine.textContent = 'Challenge complete. Your run records the code beat as completed.';
      } else {
        statusLine.textContent = 'Challenge skipped. Your run records the code beat as skipped; the story remains playable.';
      }
      output.textContent = options.output || output.textContent;
      meta.textContent = `Beat: ${lessonId} · ${status}`;
    }
    if (onStatus) onStatus(lessonId, nextStatus, { result: lastResult });
  }

  function setUnavailable(message) {
    statusLine.textContent = message;
    meta.textContent = `Beat: ${lessonId} · unavailable`;
    if (onStatus) onStatus(lessonId, 'skipped', { result: null, unavailable: true });
  }

  async function runTests(mode) {
    if (finished) return;
    if (!window.CognoscentSandboxRunner || typeof window.CognoscentSandboxRunner.run !== 'function') {
      setUnavailable('The browser sandbox runner is unavailable. Use Skip to continue.');
      return;
    }
    const code = textarea.value;
    if (!code.trim()) {
      output.textContent = 'Write a solution before running.';
      textarea.focus();
      return;
    }
    const tests = getTests(lesson);
    const button = mode === 'check' ? checkButton : runButton;
    button.disabled = true;
    output.textContent = 'Running in the browser Web Worker…';
    meta.textContent = 'Sandbox · 2.5s timeout';
    try {
      const result = await window.CognoscentSandboxRunner.run({
        code,
        tests,
        mode,
        timeoutMs
      });
      lastResult = result;
      const passed = result?.passed ?? 0;
      const total = result?.testResults?.length ?? tests.length;
      const timedOut = Boolean(result?.timedOut);
      const ok = Boolean(result?.ok) && (total === 0 || passed >= total);
      const lines = [];
      if (result?.logs?.length) lines.push(...result.logs.map((line) => String(line)));
      if (result?.stdout) lines.push(`stdout: ${result.stdout}`);
      if (result?.stderr) lines.push(`stderr: ${result.stderr}`);
      if (result?.error) lines.push(`error: ${result.error}`);
      if (result?.testResults?.length) {
        lines.push('');
        lines.push(result.testResults.map((test, index) => {
          const passedTest = test?.passed ?? test?.ok ?? false;
          return `${passedTest ? 'PASS' : 'FAIL'} ${index + 1}. ${test?.name || `Check ${index + 1}`}`;
        }));
      }
      if (timedOut) lines.unshift('Execution timed out after 2500 ms.');
      output.textContent = lines.join('\n') || 'No output.';
      meta.textContent = `${ok ? 'PASS' : 'NOT PASSED'} · ${passed}/${total} checks · ${result?.durationMs ?? timeoutMs} ms`;
      if (ok) setStatus('completed', { output: output.textContent });
    } catch (error) {
      output.textContent = `Sandbox error: ${error?.message || error}`;
      meta.textContent = 'Sandbox error';
    } finally {
      if (!finished) {
        runButton.disabled = false;
        checkButton.disabled = false;
      }
    }
  }

  function reset() {
    if (finished) return;
    textarea.value = getCode(lesson);
    textarea.disabled = false;
    runButton.disabled = false;
    checkButton.disabled = false;
    skipButton.disabled = false;
    output.textContent = 'Reset. The editor is ready.';
    meta.textContent = '';
  }

  runButton.addEventListener('click', () => runTests('run'));
  checkButton.addEventListener('click', () => runTests('check'));
  resetButton.addEventListener('click', reset);
  skipButton.addEventListener('click', () => setStatus('skipped', { output: 'Challenge skipped. Continue to the scene choices.' }));

  if (status === 'completed' || status === 'skipped' || status === 'unavailable') {
    setStatus(status, { output: status === 'completed' ? 'Challenge complete.' : status === 'skipped' ? 'Challenge skipped.' : 'Sandbox unavailable.' });
  } else {
    textarea.value = getCode(lesson);
    statusLine.textContent = 'Ready. Run or Check the solution; Skip to continue without a pass.';
    meta.textContent = `Beat: ${lessonId} · ${language || 'sandbox'} · ${SANDBOX_TIMEOUT_MS / 1000}s timeout`;
  }

  if (lesson && !getTests(lesson).length) {
    lessonNote.textContent = 'This lesson has no assertions; Run executes the code and Check behaves like Run. Skip remains available.';
  } else if (lesson) {
    lessonNote.textContent = `${lesson.title || 'Lesson'} · ${language || lesson.practiceLanguage || 'sandbox'} · ${getTests(lesson).length} check(s)`;
  }

  clear(container);
  container.append(panel);
  return { setStatus, setUnavailable, destroy: () => clear(container) };
}

export async function fetchSandboxLessons(fetchImpl = fetch, signal) {
  const response = await fetchImpl(SANDBOX_LESSONS_ENDPOINT, {
    headers: { Accept: 'application/json' },
    signal
  });
  if (!response.ok) throw new Error(`Sandbox lessons request failed with ${response.status}`.trim());
  const payload = await response.json();
  const lessons = Array.isArray(payload)
    ? payload
    : asObject(payload).lessons || asObject(payload).data || [];
  return lessons.filter((lesson) => lesson && typeof lesson === 'object');
}

export async function findSandboxLesson(lessonId, fetchImpl = fetch, signal) {
  const lessons = await fetchSandboxLessons(fetchImpl, signal);
  return lessons.find((lesson) => lessonMatches(lesson, lessonId)) || null;
}