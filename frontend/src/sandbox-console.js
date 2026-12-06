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
      context = 'sandbox'
    } = options;

    const hasReference = Boolean(lesson.referenceCode && lesson.referenceLanguage);
    const tests = Array.isArray(lesson.tests) ? lesson.tests : [];
    const objectives = Array.isArray(lesson.objectives) ? lesson.objectives : [];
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

    outputPanel.append(outputHead, output);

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

    aiActions.append(useButton, copyButton);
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

    function renderOutput(text, tone) {
      output.textContent = text;
      setStatus(
        tone === 'error' ? 'Action failed' : tone === 'warn' ? 'Action needs attention' : 'Complete',
        tone
      );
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

    function renderResult(result, mode) {
      const lines = [];
      lines.push(`${mode === 'check' ? 'check' : 'run'} · ${new Date().toLocaleTimeString()}`);

      if (result.logs?.length) {
        for (const entry of result.logs) {
          const prefix = entry.type === 'error' || entry.type === 'warn' ? `[${entry.type}] ` : '';
          lines.push(`${prefix}${entry.text}`);
        }
      } else if (result.stdout?.trim()) {
        lines.push(result.stdout.trimEnd());
      }

      if (result.stderr?.trim()) {
        lines.push('', 'stderr:', result.stderr.trimEnd());
      }

      if (result.testResults?.length) {
        lines.push('', 'checks:');
        for (const test of result.testResults) {
          lines.push(test.passed
            ? `PASS  ${test.name}`
            : `FAIL  ${test.name}\n      ${test.error || 'Assertion failed'}`);
        }
      }

      if (result.result) {
        lines.push('', result.result.hasSolution ? 'solution function: defined' : 'solution function: not defined');
      }

      if (result.error) lines.push('', `error: ${result.error}`);

      if (lines.length === 1) lines.push('(no output)');

      const tone = result.timedOut
        ? 'warn'
        : result.ok === false || result.passed === false
          ? 'error'
          : 'ok';
      renderOutput(lines.join('\n'), tone);

      if (mode === 'check') {
        const passedCount = (result.testResults || []).filter((test) => test.passed).length;
        const total = result.testResults?.length || 0;
        if (result.ok === false) setStatus('Check failed', 'error');
        else if (result.passed) setStatus(`Passed ${passedCount}/${total}`, 'ok');
        else if (total) setStatus(`Failed ${passedCount}/${total}`, 'error');
        else setStatus('No checks ran', 'warn');
      }

      if (mode === 'check' && onChecked) {
        onChecked({
          lessonId: lesson.id,
          passed: result.passed === true,
          at: new Date().toISOString()
        });
      }
    }

    async function runCode() {
      if (busy) return;
      if (!editor.value.trim()) {
        renderOutput('The practice editor is empty. Add some code or reset to the starter.', 'warn');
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
        renderResult(result, 'run');
      } catch (error) {
        renderOutput(`Sandbox error: ${error.message}`, 'error');
        setStatus('Sandbox error', 'error');
      } finally {
        setBusy(false);
      }
    }

    async function checkCode() {
      if (busy) return;
      if (tests.length === 0) {
        renderOutput('This lab has no automated checks. Use Run to observe behavior.', 'warn');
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
        renderResult(result, 'check');
      } catch (error) {
        renderOutput(`Sandbox error: ${error.message}`, 'error');
        setStatus('Sandbox error', 'error');
      } finally {
        setBusy(false);
      }
    }

    function resetCode() {
      editor.value = lesson.practiceStarter || '';
      updateEditorMeta();
      renderOutput('Starter code restored. Run or Check to test it.', 'ok');
      setStatus('Starter restored', 'ok');
      editor.focus();
    }

    function clearAi() {
      aiBody.textContent = 'Ask Elias to explain, hint, review, or fix the code in the practice editor.';
      aiBody.dataset.state = '';
      useButton.hidden = true;
      copyButton.hidden = true;
      useButton.onclick = null;
      setStatus('AI response cleared', 'ok');
    }

    async function ask(mode) {
      if (busy) return;
      setBusy(true, 'Elias is reviewing…');
      aiBody.textContent = 'Elias is reviewing the code…';
      aiBody.dataset.state = 'loading';
      useButton.hidden = true;
      copyButton.hidden = true;
      useButton.onclick = null;

      try {
        const content = await assist({
          lessonId: lesson.id,
          mode,
          referenceCode: lesson.referenceCode || '',
          userCode: editor.value,
          language: lesson.practiceLanguage || 'javascript',
          chapterId: lesson.chapterId ?? null,
          objective: (lesson.objectives || []).join(' ')
        });

        const text = typeof content === 'string' ? content : content?.content;
        if (!text || !String(text).trim()) {
          throw new Error('The assistant returned an empty response.');
        }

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
            renderOutput('Suggested code applied. Run or Check to test it.', 'ok');
            setStatus('Suggested code applied', 'ok');
            editor.focus();
          };
        } else {
          useButton.hidden = true;
        }

        setStatus('Elias responded', 'ok');
      } catch (error) {
        const message = String(error?.message || error);
        const unconfigured = /not configured|AI_NOT_CONFIGURED/i.test(message);
        aiBody.textContent = unconfigured
          ? 'AI assist is not configured. Set SANDBOX_AI_BASE_URL and SANDBOX_AI_API_KEY in the backend environment, then restart the server. Run and Check still work.'
          : `Elias could not respond: ${message}`;
        aiBody.dataset.state = 'error';
        copyButton.hidden = true;
        useButton.hidden = true;
        useButton.onclick = null;
        setStatus('Assist unavailable', 'error');
      } finally {
        setBusy(false);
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
      destroy: () => root.remove()
    };
  }

  window.CognoscentSandboxConsole = { create: createConsole, modes: MODES };
})();