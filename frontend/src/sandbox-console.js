(function () {
  'use strict';

  const MODES = [
    { id: 'explain', label: 'Explain' },
    { id: 'hint', label: 'Hint' },
    { id: 'review', label: 'Review' },
    { id: 'fix', label: 'Fix' }
  ];

  let instanceCount = 0;

  function makeButton(label, className, title) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = className;
    button.textContent = label;
    if (title) button.title = title;
    button.setAttribute('aria-label', title || label);
    return button;
  }

  function extractFencedCode(content, mode) {
    if (mode !== 'fix') return '';
    const pattern = /```([a-zA-Z0-9_+-]*)\n([\s\S]*?)```/g;
    let match;
    while ((match = pattern.exec(content)) !== null) {
      const language = (match[1] || '').toLowerCase();
      if (!language || ['javascript', 'js', 'node', 'jsx', 'ts', 'typescript'].includes(language)) {
        const code = match[2].trim();
        if (code) return code;
      }
    }
    return '';
  }

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function formatDuration(durationMs) {
    const value = Number(durationMs);
    return Number.isFinite(value) ? `${value} ms` : 'duration unknown';
  }

  function classifyFailure(result) {
    if (result.timedOut) return 'timeout';
    const name = String(result?.errorName || '');
    const message = String(result?.error || '').trim();
    // A successful run carries no error field; without this guard the empty
    // message falls through to 'execution' and the report would claim the
    // run failed even though it produced output and completed.
    if (result.ok !== false && !message) return null;
    if (/^SyntaxError\s*:?/.test(name) || /^SyntaxError\s*:?/.test(message)) return 'syntax';
    if (/^(ReferenceError|TypeError|RangeError|EvalError|URIError|AggregateError|Error)\s*:?/.test(name)
      || /^(ReferenceError|TypeError|RangeError|EvalError|URIError|AggregateError|Error)\s*:?/.test(message)) {
      return 'runtime';
    }
    return 'execution';
  }

  function checkExpectation(test) {
    if (test.operator === 'notEqual') return `not ${test.expected}`;
    if (test.operator === 'throws') return 'to throw';
    if (test.operator === 'ok') return 'truthy';
    return test.expected;
  }

  function checkActual(test) {
    if (test.operator === 'throws') return 'did not throw';
    return test.actual;
  }

  function statusFor(result, mode, kind) {
    if (kind === 'timeout') return ['Action needs attention', 'warn'];
    if (kind === 'syntax') return ['Syntax error', 'error'];
    if (kind === 'runtime') return ['Runtime error', 'error'];
    if (kind === 'worker') return ['Sandbox error', 'error'];
    if (mode === 'check') {
      if (result.ok === false) return ['Check failed', 'error'];
      const tests = Array.isArray(result.testResults) ? result.testResults : [];
      const passed = tests.filter((test) => test.passed).length;
      if (result.passed) return [`Passed ${passed}/${tests.length}`, 'ok'];
      if (tests.length) return [`Failed ${passed}/${tests.length}`, 'error'];
      return ['No checks ran', 'warn'];
    }
    if (result.ok === false) return ['Action failed', 'error'];
    return ['Complete', 'ok'];
  }

  async function copyText(text) {
    if (navigator.clipboard && window.isSecureContext) {
      try {
        await navigator.clipboard.writeText(text);
        return true;
      } catch {
        // Fall through to the legacy selection path.
      }
    }

    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.top = '-1000px';
    area.style.opacity = '0';
    document.body.append(area);
    area.select();

    let copied = false;
    try {
      copied = document.execCommand('copy');
    } catch {
      copied = false;
    }
    area.remove();
    return copied;
  }

  function createConsole(options) {
    const {
      lesson,
      assist,
      onChecked,
      onRun,
      context = 'sandbox'
    } = options;

    const hasReference = Boolean(lesson.referenceCode && lesson.referenceLanguage);
    const tests = Array.isArray(lesson.tests) ? lesson.tests : [];
    const objectives = Array.isArray(lesson.objectives) ? lesson.objectives : [];
    const hints = Array.isArray(lesson.hints) ? lesson.hints : [];
    const root = document.createElement('section');
    root.className = 'lesson-console';
    root.setAttribute('aria-label', `${lesson.title} lesson`);

    const uid = `lesson-${++instanceCount}`;
    const referenceTabId = `${uid}-reference-tab`;
    const practiceTabId = `${uid}-practice-tab`;
    const referencePanelId = `${uid}-reference-panel`;
    const practicePanelId = `${uid}-practice-panel`;
    const editorId = `${uid}-editor`;

    let activeTab = context === 'story' && hasReference ? 'reference' : 'practice';
    let busy = false;
    let aiRequest = null;
    let aiElapsedTimer = null;
    let aiElapsedSeconds = 0;
    const starter = lesson.practiceStarter || '';
    let hintsRevealed = 0;

    // Header -----------------------------------------------------------------
    const header = document.createElement('header');
    header.className = 'lesson-header';

    const heading = document.createElement('div');
    heading.className = 'lesson-heading';

    const eyebrow = document.createElement('p');
    eyebrow.className = 'lesson-eyebrow';
    eyebrow.textContent = lesson.kind === 'story'
      ? `Chapter ${lesson.chapterId} · Story beat`
      : 'Free practice';

    const title = document.createElement('h3');
    title.className = 'lesson-title';
    title.textContent = lesson.title;

    const description = document.createElement('p');
    description.className = 'lesson-description';
    description.textContent = lesson.description;

    const meta = document.createElement('div');
    meta.className = 'lesson-meta';

    const difficulty = document.createElement('span');
    difficulty.className = 'lesson-chip';
    difficulty.textContent = lesson.difficulty || 'foundation';

    const languages = document.createElement('span');
    languages.className = 'lesson-chip';
    languages.textContent = `${lesson.referenceLanguage || 'text'} → ${lesson.practiceLanguage || 'javascript'}`;

    const scope = document.createElement('span');
    scope.className = 'lesson-chip';
    scope.textContent = lesson.kind === 'story'
      ? `Chapter ${lesson.chapterId}`
      : 'Free lab';

    meta.append(difficulty, languages, scope);
    heading.append(eyebrow, title, description, meta);

    const objectivesBlock = document.createElement('div');
    objectivesBlock.className = 'lesson-objectives';
    if (objectives.length) {
      const subtitle = document.createElement('p');
      subtitle.className = 'lesson-subtitle';
      subtitle.textContent = 'Objectives';

      const list = document.createElement('ol');
      for (const objective of objectives) {
        const item = document.createElement('li');
        item.textContent = objective;
        list.append(item);
      }
      objectivesBlock.append(subtitle, list);
    }

    header.append(heading, objectivesBlock);
    root.append(header);

    // Pre-run task and acceptance criteria -----------------------------------
    const taskPanel = document.createElement('section');
    taskPanel.className = 'lesson-task';

    const taskHead = document.createElement('div');
    taskHead.className = 'lesson-task-head';
    const taskTitle = document.createElement('p');
    taskTitle.className = 'lesson-subtitle';
    taskTitle.textContent = 'Before you run';
    const taskMeta = document.createElement('span');
    taskMeta.className = 'lesson-task-meta';
    taskMeta.textContent = tests.length
      ? `${tests.length} automated check${tests.length === 1 ? '' : 's'}`
      : 'No automated checks';
    taskHead.append(taskTitle, taskMeta);

    const taskText = document.createElement('p');
    taskText.className = 'lesson-task-text';
    taskText.textContent = lesson.description;

    const criteriaTitle = document.createElement('p');
    criteriaTitle.className = 'lesson-subtitle';
    criteriaTitle.textContent = 'Acceptance criteria';

    const criteria = document.createElement('ul');
    criteria.className = 'lesson-criteria';

    if (tests.length) {
      tests.forEach((test, index) => {
        const item = document.createElement('li');
        const box = document.createElement('span');
        box.className = 'criterion-box';
        box.setAttribute('aria-hidden', 'true');
        item.append(box, document.createTextNode(`${index + 1}. ${test.name}`));
        criteria.append(item);
      });
    } else {
      const item = document.createElement('li');
      item.className = 'lesson-criteria-empty';
      item.append(document.createTextNode('No automated checks. Write code, run it, and read the console; this is a blank lab.'));
      criteria.append(item);
    }

    taskPanel.append(taskHead, taskText, criteriaTitle, criteria);
    root.append(taskPanel);

    // Toolbar ----------------------------------------------------------------
    const toolbar = document.createElement('div');
    toolbar.className = 'lesson-toolbar';

    const runButton = makeButton('Run', 'button-primary lesson-run', 'Run the code in the isolated worker');
    const resetButton = makeButton('Reset', 'button-secondary lesson-reset', 'Restore the starter code');
    const checkButton = makeButton('Check', 'button-secondary lesson-check', 'Run the lesson checks');
    const askButton = makeButton('Ask AI', 'button-secondary lesson-ai-open', 'Open the assistant and ask Elias a question');
    const status = document.createElement('span');
    status.className = 'lesson-status';
    status.setAttribute('role', 'status');
    status.setAttribute('aria-live', 'polite');
    status.textContent = 'Ready';

    toolbar.append(runButton, resetButton, checkButton, askButton, status);
    root.append(toolbar);

    // Progressive hints -------------------------------------------------------
    const hintsBlock = document.createElement('section');
    hintsBlock.className = 'lesson-hints';

    const hintsHead = document.createElement('div');
    hintsHead.className = 'lesson-hints-head';
    const hintsTitle = document.createElement('p');
    hintsTitle.className = 'lesson-subtitle';
    hintsTitle.textContent = 'Progressive hints';
    const hintCounter = document.createElement('span');
    hintCounter.className = 'lesson-hint-counter';
    hintCounter.textContent = hints.length ? `0 of ${hints.length}` : '';
    hintsHead.append(hintsTitle, hintCounter);

    const hintList = document.createElement('ol');
    hintList.className = 'lesson-hint-list';
    hintList.setAttribute('aria-live', 'polite');

    const hintNote = document.createElement('p');
    hintNote.className = 'lesson-hints-note';
    hintNote.textContent = 'Hints reveal one step at a time and stop before the full implementation.';

    const nextHintButton = makeButton(
      'Show next hint',
      'link-button lesson-hint-next',
      'Reveal the next progressive hint'
    );
    nextHintButton.addEventListener('click', () => {
      if (hintsRevealed >= hints.length) return;
      const item = document.createElement('li');
      item.textContent = hints[hintsRevealed];
      hintList.append(item);
      hintsRevealed += 1;
      hintCounter.textContent = `${hintsRevealed} of ${hints.length}`;
      if (hintsRevealed >= hints.length) {
        nextHintButton.textContent = 'All hints shown';
        nextHintButton.disabled = true;
        nextHintButton.setAttribute('aria-disabled', 'true');
        hintNote.textContent = 'All hints shown. Re-read the reference and the acceptance criteria if you are still stuck.';
      } else {
        hintNote.textContent = 'Hints reveal one step at a time and stop before the full implementation.';
      }
      hintList.lastElementChild?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    });

    hintsBlock.append(hintsHead, hintList, nextHintButton, hintNote);
    if (hints.length) root.append(hintsBlock);

    // Tabs -------------------------------------------------------------------
    const tabs = document.createElement('div');
    tabs.className = 'lesson-tabs';
    tabs.setAttribute('role', 'tablist');
    tabs.setAttribute('aria-label', 'Lesson code views');

    const referenceTab = document.createElement('button');
    referenceTab.type = 'button';
    referenceTab.className = 'lesson-tab';
    referenceTab.id = referenceTabId;
    referenceTab.setAttribute('role', 'tab');
    referenceTab.setAttribute('aria-selected', 'true');
    referenceTab.setAttribute('aria-controls', referencePanelId);
    referenceTab.textContent = 'Reference';

    const practiceTab = document.createElement('button');
    practiceTab.type = 'button';
    practiceTab.className = 'lesson-tab';
    practiceTab.id = practiceTabId;
    practiceTab.setAttribute('role', 'tab');
    practiceTab.setAttribute('aria-selected', 'false');
    practiceTab.setAttribute('aria-controls', practicePanelId);
    practiceTab.textContent = 'Practice';

    if (hasReference) tabs.append(referenceTab);
    tabs.append(practiceTab);
    root.append(tabs);

    // Reference pane ----------------------------------------------------------
    const referencePanel = document.createElement('div');
    referencePanel.className = 'lesson-pane';
    referencePanel.id = referencePanelId;
    referencePanel.setAttribute('role', 'tabpanel');
    referencePanel.setAttribute('aria-labelledby', referenceTabId);
    referencePanel.tabIndex = 0;

    if (hasReference) {
      const referenceHead = document.createElement('div');
      referenceHead.className = 'lesson-pane-head';

      const language = document.createElement('span');
      language.className = 'lesson-language';
      language.textContent = lesson.referenceLanguage || 'text';

      const copyReference = makeButton('Copy reference', 'link-button lesson-copy', 'Copy the canonical reference code');
      copyReference.addEventListener('click', async () => {
        const copied = await copyText(lesson.referenceCode);
        copyReference.textContent = copied ? 'Copied' : 'Copy failed';
        window.setTimeout(() => {
          copyReference.textContent = 'Copy reference';
        }, 1800);
      });

      referenceHead.append(language, copyReference);

      const referenceCode = document.createElement('pre');
      referenceCode.className = 'code-block lesson-code lesson-reference-code';
      referenceCode.textContent = lesson.referenceCode;

      referencePanel.append(referenceHead, referenceCode);
    }

    // Practice pane -----------------------------------------------------------
    const practicePanel = document.createElement('div');
    practicePanel.className = 'lesson-pane';
    practicePanel.id = practicePanelId;
    practicePanel.setAttribute('role', 'tabpanel');
    practicePanel.setAttribute('aria-labelledby', practiceTabId);
    practicePanel.tabIndex = 0;

    const practiceHead = document.createElement('div');
    practiceHead.className = 'lesson-pane-head';

    const practiceLanguage = document.createElement('span');
    practiceLanguage.className = 'lesson-language';
    practiceLanguage.textContent = lesson.practiceLanguage || 'javascript';

    const editorMeta = document.createElement('span');
    editorMeta.className = 'editor-meta';
    editorMeta.textContent = 'Ln 1, Col 1';

    const copyCode = makeButton('Copy code', 'link-button lesson-copy', 'Copy the practice code');
    copyCode.addEventListener('click', async () => {
      const copied = await copyText(editor.value);
      copyCode.textContent = copied ? 'Copied' : 'Copy failed';
      window.setTimeout(() => {
        copyCode.textContent = 'Copy code';
      }, 1800);
    });

    practiceHead.append(practiceLanguage, editorMeta, copyCode);

    const editor = document.createElement('textarea');
    editor.id = editorId;
    editor.className = 'code-editor';
    editor.spellCheck = false;
    editor.wrap = 'off';
    editor.autocapitalize = 'off';
    editor.autocomplete = 'off';
    editor.autocorrect = 'off';
    editor.value = lesson.practiceStarter || '';
    editor.setAttribute('aria-label', `Practice code editor, ${lesson.practiceLanguage || 'javascript'}`);

    const practicePanelContent = document.createElement('div');
    practicePanelContent.className = 'lesson-editor-wrap';
    practicePanelContent.append(practiceHead, editor);
    practicePanel.append(practicePanelContent);

    // Output ------------------------------------------------------------------
    const outputPanel = document.createElement('section');
    outputPanel.className = 'lesson-output-panel';
    outputPanel.setAttribute('aria-label', 'Program output and diagnostics');

    const outputHead = document.createElement('div');
    outputHead.className = 'lesson-output-head';

    const outputTitle = document.createElement('span');
    outputTitle.className = 'lesson-output-title';
    outputTitle.textContent = 'Output / diagnostics';

    const outputState = document.createElement('span');
    outputState.className = 'lesson-output-state';
    outputState.textContent = 'Idle';

    outputHead.append(outputTitle, outputState);

    const output = document.createElement('pre');
    output.className = 'lesson-output code-block';
    output.tabIndex = 0;
    output.setAttribute('aria-label', 'Program output and diagnostics');
    output.textContent = 'Run the code to see output here.';

    const checkResults = document.createElement('div');
    checkResults.className = 'lesson-check-results';
    checkResults.hidden = true;
    checkResults.setAttribute('aria-label', 'Detailed check results');

    outputPanel.append(outputHead, output, checkResults);

    // AI ----------------------------------------------------------------------
    const aiPanel = document.createElement('section');
    aiPanel.className = 'ai-panel';
    aiPanel.setAttribute('aria-label', 'Elias AI assist');

    const aiHead = document.createElement('div');
    aiHead.className = 'ai-head';

    const aiIdentity = document.createElement('div');
    const aiKicker = document.createElement('p');
    aiKicker.className = 'ai-kicker';
    aiKicker.textContent = 'Elias · Aegis Core';
    const aiTitle = document.createElement('p');
    aiTitle.className = 'ai-title';
    aiTitle.textContent = 'Technical mentor';
    aiIdentity.append(aiKicker, aiTitle);

    const clearButton = makeButton('Clear', 'link-button ai-clear', 'Clear the assistant response');
    aiHead.append(aiIdentity, clearButton);

    const modes = document.createElement('div');
    modes.className = 'ai-modes';
    modes.setAttribute('role', 'group');
    modes.setAttribute('aria-label', 'AI assist mode');
    for (const mode of MODES) {
      const modeButton = makeButton(mode.label, 'ai-mode', `Ask Elias to ${mode.id.toLowerCase()} this code`);
      modeButton.dataset.aiMode = mode.id;
      modes.append(modeButton);
    }

    const aiBody = document.createElement('div');
    aiBody.className = 'ai-body';
    aiBody.setAttribute('aria-live', 'polite');
    aiBody.textContent = 'Ask Elias to explain, hint, review, or fix the code in the practice editor.';

    const aiActions = document.createElement('div');
    aiActions.className = 'ai-actions';

    const useButton = makeButton('Use suggested code', 'button-secondary ai-use', 'Replace the practice code with the suggested implementation');
    useButton.hidden = true;
    const copyButton = makeButton('Copy response', 'link-button ai-copy', 'Copy the assistant response');
    copyButton.hidden = true;
    const cancelButton = makeButton('Cancel', 'link-button ai-cancel', 'Cancel the assistant request');
    cancelButton.hidden = true;

    aiActions.append(useButton, copyButton, cancelButton);
    aiPanel.append(aiHead, modes, aiBody, aiActions);

    root.append(referencePanel, practicePanel, outputPanel, aiPanel);

    // Helpers -----------------------------------------------------------------
    function updateEditorMeta() {
      const before = editor.value.slice(0, editor.selectionStart || 0);
      const lines = before.split('\n');
      const line = lines.length;
      const column = (lines[lines.length - 1] || '').length + 1;
      editorMeta.textContent = `Ln ${line}, Col ${column}`;
    }

    function setStatus(message, tone) {
      status.textContent = message;
      status.dataset.tone = tone || '';
      outputState.textContent = message;
      outputState.dataset.tone = tone || '';
    }

    function renderOutput(text) {
      output.textContent = text;
    }

    function checkFailureText(test) {
      const lines = [];
      const expected = checkExpectation(test);
      const actual = checkActual(test);
      if (expected !== null && expected !== undefined) lines.push(`Expected: ${expected}`);
      if (actual !== null && actual !== undefined) lines.push(`Actual: ${actual}`);
      if (test.error) lines.push(`Message: ${test.error}`);
      return lines.join('\n');
    }

    function describeExit(result, mode) {
      if (result.timedOut) return 'timeout (worker terminated)';
      if (result.ok === false) return '1 (error)';
      if (mode === 'check') return result.passed ? '0 (all checks passed)' : '1 (checks failed)';
      return '0 (completed)';
    }

    function buildReport(result, mode, kind, failedToStart) {
      const heading = (() => {
        if (failedToStart) return `Sandbox worker error — ${result.error || 'The worker could not start.'}`;
        if (kind === 'syntax') return 'Syntax error — fix the editor before running. The worker did not execute anything.';
        if (kind === 'runtime') return `Runtime error — ${result.error || 'The code threw an exception.'}`;
        if (kind === 'timeout') return 'Timed out after 2500 ms — the code blocked the worker. Look for an infinite loop or a very long loop; the worker was terminated.';
        if (kind === 'execution') return `Execution failed — ${result.error || 'The worker returned an error.'}`;
        if (mode === 'check') return 'Check results';
        return 'Run complete';
      })();

      const lines = [heading, `exit status: ${describeExit(result, mode)} · ${formatDuration(result.durationMs)} · limit 2500 ms`];
      const stdout = String(result.stdout || '').trimEnd();
      const stderr = String(result.stderr || '').trimEnd();
      lines.push('', 'stdout:', stdout || '(empty)');
      lines.push('', 'stderr:', stderr || '(empty)');

      if (result.result) {
        lines.push('', `solution function: ${result.result.hasSolution ? 'defined' : 'not defined'}`);
      }

      const tests = Array.isArray(result.testResults) ? result.testResults : [];
      if (mode === 'check' && tests.length) {
        const passed = tests.filter((test) => test.passed).length;
        lines.push('', `checks: ${passed}/${tests.length} passed`);
        tests.forEach((test) => {
          lines.push(`${test.passed ? 'PASS' : 'FAIL'}  ${test.name}`);
          if (!test.passed) {
            const detail = checkFailureText(test);
            if (detail) lines.push(...detail.split('\n').map((line) => `  ${line}`));
          }
        });
      }

      if (!stdout && !stderr && tests.length === 0) lines.push('(no output)');
      return lines.join('\n');
    }

    function renderCheckRows(result, mode) {
      checkResults.replaceChildren();
      const tests = Array.isArray(result.testResults) ? result.testResults : [];
      if (mode !== 'check' || tests.length === 0) {
        checkResults.hidden = true;
        return;
      }

      checkResults.hidden = false;
      const passed = tests.filter((test) => test.passed).length;
      checkResults.append(el('div', 'check-summary', `${passed}/${tests.length} checks passed`));

      tests.forEach((test, index) => {
        const row = el('div', `check-row ${test.passed ? 'check-row--pass' : 'check-row--fail'}`);
        row.append(el('span', 'check-status', test.passed ? 'PASS' : 'FAIL'));
        const body = el('div', 'check-body');
        body.append(el('p', 'check-name', `${index + 1}. ${test.name}`));
        if (!test.passed) {
          const detail = checkFailureText(test);
          if (detail) body.append(el('pre', 'check-detail', detail));
        }
        row.append(body);
        checkResults.append(row);
      });
    }

    function renderExecution(result, mode, failedToStart = false) {
      const kind = failedToStart ? 'worker' : classifyFailure(result) || 'ok';
      const tone = kind === 'timeout'
        ? 'warn'
        : ['syntax', 'runtime', 'worker', 'execution'].includes(kind)
          ? 'error'
          : mode === 'check' && result.passed === false
            ? 'error'
            : 'ok';

      renderOutput(buildReport(result, mode, kind, failedToStart));
      renderCheckRows(result, mode);

      if (mode === 'check' && !failedToStart && result.ok !== false && onChecked) {
        const tests = Array.isArray(result.testResults) ? result.testResults : [];
        onChecked({
          lessonId: lesson.id,
          passed: result.passed === true,
          checksPassed: tests.filter((test) => test.passed).length,
          checksTotal: tests.length,
          durationMs: Number.isFinite(Number(result.durationMs)) ? Number(result.durationMs) : null,
          at: new Date().toISOString()
        });
      }

      const [message, statusTone] = statusFor(result, mode, kind);
      setStatus(message, statusTone);
      return tone;
    }

    function renderRunnerFailure(error, mode) {
      const message = String(error?.message || error);
      const timedOut = /timed out|timeout/i.test(message);
      renderExecution({
        ok: false,
        mode,
        timedOut,
        logs: [],
        stdout: '',
        stderr: '',
        testResults: [],
        passed: false,
        result: null,
        error: message,
        durationMs: null
      }, mode, !timedOut);
    }

    function setBusy(nextBusy, message) {
      busy = nextBusy;
      runButton.disabled = busy;
      resetButton.disabled = busy;
      checkButton.disabled = busy || tests.length === 0;
      askButton.disabled = busy;
      editor.disabled = busy;
      for (const modeButton of modes.querySelectorAll('button')) {
        modeButton.disabled = busy;
      }
      root.setAttribute('aria-busy', String(busy));
      if (message) setStatus(message);
    }

    async function runCode() {
      if (busy) return;
      if (!editor.value.trim()) {
        renderOutput('The practice editor is empty. Add some code or reset to the starter.');
        setStatus('Editor is empty', 'warn');
        return;
      }

      setBusy(true, 'Running…');
      try {
        const result = await window.CognoscentSandboxRunner.run({
          code: editor.value,
          tests: [],
          mode: 'run',
          timeoutMs: 2500
        });
        renderExecution(result, 'run');
        if (onRun) {
          onRun({
            lessonId: lesson.id,
            at: new Date().toISOString(),
            durationMs: Number.isFinite(Number(result.durationMs)) ? Number(result.durationMs) : null
          });
        }
      } catch (error) {
        renderRunnerFailure(error, 'run');
      } finally {
        setBusy(false);
      }
    }

    async function checkCode() {
      if (busy) return;
      if (tests.length === 0) {
        renderOutput('This lab has no automated checks. Use Run to observe behavior.');
        setStatus('No checks', 'warn');
        return;
      }

      setBusy(true, 'Checking…');
      try {
        const result = await window.CognoscentSandboxRunner.run({
          code: editor.value,
          tests,
          mode: 'check',
          timeoutMs: 2500
        });
        renderExecution(result, 'check');
      } catch (error) {
        renderRunnerFailure(error, 'check');
      } finally {
        setBusy(false);
      }
    }

    function resetCode() {
      editor.value = starter;
      updateEditorMeta();
      const restored = editor.value === starter;
      const lineCount = starter ? starter.split('\n').length : 0;
      renderOutput(
        restored
          ? `Starter restored exactly (${lineCount} lines, ${starter.length} characters). Run or Check to test it.`
          : 'The starter could not be restored exactly. Reload the page and try again.'
      );
      setStatus(restored ? 'Starter restored' : 'Reset failed', restored ? 'ok' : 'error');
      editor.focus();
    }

    // AI request lifecycle ------------------------------------------------------
    function stopAiElapsed() {
      if (aiElapsedTimer === null) return;
      clearInterval(aiElapsedTimer);
      aiElapsedTimer = null;
    }

    function endAiLoading() {
      stopAiElapsed();
      // Ticking seconds are announced only as one settled line, not once a second.
      aiBody.setAttribute('aria-live', 'polite');
    }

    function renderAiElapsed() {
      const base = `Elias is reviewing the code… ${aiElapsedSeconds}s`;
      aiBody.textContent = aiElapsedSeconds >= 8
        ? `${base} — a local model can take 20–40 seconds.`
        : base;
    }

    function startAiElapsed() {
      stopAiElapsed();
      aiElapsedSeconds = 0;
      renderAiElapsed();
      aiElapsedTimer = setInterval(() => {
        if (!root.isConnected) {
          // The console was replaced (lesson switch): drop the ticker and the
          // request rather than leaving an interval running against a dead panel.
          stopAiElapsed();
          cancelAi();
          return;
        }
        aiElapsedSeconds += 1;
        renderAiElapsed();
      }, 1000);
    }

    // Detaches the in-flight request so a late settle cannot paint over newer
    // state; returns whether there was one.
    function abandonAiRequest() {
      if (!aiRequest) return false;
      const request = aiRequest;
      aiRequest = null;
      request.controller.abort();
      return true;
    }

    function cancelAi() {
      if (!abandonAiRequest()) return;
      endAiLoading();
      cancelButton.hidden = true;
      showAiCancelled();
      // Released here, not in the promise's finally: the user can retry at once
      // even if the abandoned promise never settles.
      setBusy(false);
    }

    function showAiCancelled() {
      aiBody.textContent = 'Cancelled. Ask again whenever you are ready.';
      aiBody.dataset.state = 'cancelled';
      useButton.hidden = true;
      copyButton.hidden = true;
      useButton.onclick = null;
      setStatus('Assist cancelled');
    }

    function clearAi() {
      const wasLoading = abandonAiRequest();
      endAiLoading();
      cancelButton.hidden = true;
      aiBody.textContent = 'Ask Elias to explain, hint, review, or fix the code in the practice editor.';
      aiBody.dataset.state = '';
      useButton.hidden = true;
      copyButton.hidden = true;
      useButton.onclick = null;
      setStatus(wasLoading ? 'Assist cancelled' : 'AI response cleared', wasLoading ? '' : 'ok');
      if (wasLoading) setBusy(false);
    }

    async function ask(mode) {
      if (busy) return;
      const request = { controller: new AbortController() };
      aiRequest = request;
      const isCurrent = () => aiRequest === request;

      setBusy(true, 'Elias is reviewing…');
      aiBody.dataset.state = 'loading';
      aiBody.setAttribute('aria-live', 'off');
      useButton.hidden = true;
      copyButton.hidden = true;
      useButton.onclick = null;
      cancelButton.hidden = false;
      startAiElapsed();

      try {
        const content = await assist({
          lessonId: lesson.id,
          mode,
          referenceCode: lesson.referenceCode || '',
          userCode: editor.value,
          language: lesson.practiceLanguage || 'javascript',
          chapterId: lesson.chapterId ?? null,
          objective: (lesson.objectives || []).join(' ')
        }, { signal: request.controller.signal });

        if (!isCurrent()) return;

        const text = typeof content === 'string' ? content : content?.content;
        if (!text || !String(text).trim()) {
          throw new Error('The assistant returned an empty response.');
        }

        endAiLoading();
        aiBody.textContent = String(text);
        aiBody.dataset.state = 'ready';
        copyButton.hidden = false;

        const suggested = extractFencedCode(String(text), mode);
        if (suggested) {
          useButton.textContent = 'Use suggested code';
          useButton.hidden = false;
          useButton.onclick = () => {
            editor.value = suggested;
            updateEditorMeta();
            renderOutput('Suggested code applied. Run or Check to test it.');
            setStatus('Suggested code applied', 'ok');
            editor.focus();
          };
        } else {
          useButton.hidden = true;
        }

        setStatus('Elias responded', 'ok');
      } catch (error) {
        if (!isCurrent()) return;
        if (request.controller.signal.aborted) {
          endAiLoading();
          showAiCancelled();
          return;
        }

        const message = String(error?.message || error);
        const code = error?.code || '';
        // The backend tags these with a machine code and a 503; fall back to the
        // message text so an older server build still reads correctly.
        const unconfigured = code === 'AI_NOT_CONFIGURED' || /not configured|AI_NOT_CONFIGURED/i.test(message);
        const busyElsewhere = code === 'AI_BUSY'
          || /AI_BUSY|is busy|another reply|another request/i.test(message);

        endAiLoading();
        if (unconfigured) {
          aiBody.textContent = 'AI assist is not configured. Set SANDBOX_AI_BASE_URL to an OpenAI-compatible endpoint in the backend environment, then restart the server. A local runtime on that endpoint needs no API key; a hosted one may also need SANDBOX_AI_API_KEY. Run and Check still work.';
          aiBody.dataset.state = 'error';
          setStatus('Assist unavailable', 'error');
        } else if (busyElsewhere) {
          aiBody.textContent = 'Elias is busy with another request. Give it a few seconds, then ask again. Run and Check still work.';
          aiBody.dataset.state = 'busy';
          setStatus('Assistant is busy', 'warn');
        } else {
          aiBody.textContent = `Elias could not respond: ${message}`;
          aiBody.dataset.state = 'error';
          setStatus('Assist unavailable', 'error');
        }
        copyButton.hidden = true;
        useButton.hidden = true;
        useButton.onclick = null;
      } finally {
        // Only the request that still owns the panel cleans up; abandoned ones
        // (cancelled, cleared, lesson switched) already released their state.
        if (isCurrent()) {
          endAiLoading();
          aiRequest = null;
          cancelButton.hidden = true;
          setBusy(false);
        }
      }
    }

    // Events ------------------------------------------------------------------
    runButton.addEventListener('click', runCode);
    resetButton.addEventListener('click', resetCode);
    checkButton.addEventListener('click', checkCode);
    askButton.addEventListener('click', () => {
      aiPanel.scrollIntoView({ behavior: 'smooth', block: 'center' });
      const firstMode = modes.querySelector('button');
      if (firstMode) firstMode.focus();
    });
    clearButton.addEventListener('click', clearAi);
    cancelButton.addEventListener('click', cancelAi);
    copyButton.addEventListener('click', async () => {
      const copied = await copyText(aiBody.textContent || '');
      copyButton.textContent = copied ? 'Copied' : 'Copy failed';
      window.setTimeout(() => {
        copyButton.textContent = 'Copy response';
      }, 1800);
    });

    modes.addEventListener('click', (event) => {
      const modeButton = event.target.closest('button[data-ai-mode]');
      if (modeButton) ask(modeButton.dataset.aiMode);
    });

    editor.addEventListener('input', updateEditorMeta);
    editor.addEventListener('click', updateEditorMeta);
    editor.addEventListener('keyup', updateEditorMeta);
    editor.addEventListener('keydown', (event) => {
      if (event.key !== 'Tab') return;
      event.preventDefault();
      const start = editor.selectionStart;
      const end = editor.selectionEnd;
      editor.value = `${editor.value.slice(0, start)}  ${editor.value.slice(end)}`;
      editor.selectionStart = editor.selectionEnd = start + 2;
      updateEditorMeta();
    });

    tabs.addEventListener('keydown', (event) => {
      const tabButtons = Array.from(tabs.querySelectorAll('[role="tab"]'));
      const current = tabButtons.indexOf(document.activeElement);
      if (current === -1) return;
      let next = null;
      if (event.key === 'ArrowRight') next = (current + 1) % tabButtons.length;
      if (event.key === 'ArrowLeft') next = (current - 1 + tabButtons.length) % tabButtons.length;
      if (event.key === 'Home') next = 0;
      if (event.key === 'End') next = tabButtons.length - 1;
      if (next === null) return;
      event.preventDefault();
      tabButtons[next].focus();
      setTab(next === 0 ? 'reference' : 'practice', true);
    });

    tabs.addEventListener('click', (event) => {
      const tabButton = event.target.closest('[role="tab"]');
      if (!tabButton) return;
      setTab(tabButton === referenceTab ? 'reference' : 'practice', true);
    });

    function setTab(tab, focusEditor = false) {
      if (tab === 'reference' && !hasReference) tab = 'practice';
      activeTab = tab;
      const showReference = hasReference && tab === 'reference';
      const showPractice = tab === 'practice';
      if (referencePanel) referencePanel.hidden = !showReference;
      practicePanel.hidden = !showPractice;

      const referenceButton = hasReference ? referenceTab : null;
      if (referenceButton) {
        const selected = showReference;
        referenceButton.setAttribute('aria-selected', String(selected));
        referenceButton.tabIndex = selected ? 0 : -1;
      }
      practiceTab.setAttribute('aria-selected', String(showPractice));
      practiceTab.tabIndex = showPractice ? 0 : -1;

      if (showPractice && focusEditor) editor.focus({ preventScroll: true });
    }

    // Initial state -------------------------------------------------------------
    setBusy(false, 'Ready');
    updateEditorMeta();
    setTab(activeTab, false);
    if (hasReference) referenceTab.tabIndex = 0;
    practiceTab.tabIndex = activeTab === 'practice' ? 0 : -1;

    return {
      element: root,
      run: runCode,
      check: checkCode,
      reset: resetCode,
      clearAi,
      getCode: () => editor.value,
      setCode: (value) => {
        editor.value = value;
        updateEditorMeta();
      },
      destroy: () => {
        stopAiElapsed();
        cancelAi();
        root.remove();
      }
    };
  }

  window.CognoscentSandboxConsole = { create: createConsole, modes: MODES };
})();