const state = {
  user: null,
  progress: null,
  chapter: null,
  mode: 'login',
  manuscript: null,
  manuscriptLoaded: false,
  training: { trained: false, order: 3 },
  trainingLoaded: false,
  trainingBusy: false,
  busy: false,
  sandboxLessons: [],
  sandboxLessonsPromise: null,
  sandboxLoading: false,
  sandboxProgress: {},
  sandboxSelectedId: null,
  sandboxView: null
};

const el = (id) => document.getElementById(id);

const AUTH_LABELS = {
  login: 'Sign in',
  register: 'Create account'
};

const AUTH_LOADING_LABELS = {
  login: 'Signing in…',
  register: 'Creating account…'
};

function showBoot(message, onRetry) {
  const panel = el('boot-panel');
  panel.hidden = false;
  panel.classList.toggle('has-error', Boolean(message));
  if (message) {
    el('boot-status').textContent = 'Something went wrong.';
    el('boot-error').textContent = message;
    el('boot-error').hidden = false;
  } else {
    el('boot-status').textContent = 'Loading your session…';
    el('boot-error').textContent = '';
    el('boot-error').hidden = true;
  }
  el('boot-retry').hidden = !onRetry;
  el('boot-retry').onclick = onRetry || null;
  el('auth-panel').hidden = true;
  el('story-panel').hidden = true;
  el('manuscript-panel').hidden = true;
  el('training-panel').hidden = true;
  el('sandbox-panel').hidden = true;
  el('view-nav').hidden = true;
  el('session').hidden = true;
}

function hideBoot() {
  const panel = el('boot-panel');
  panel.hidden = true;
  panel.classList.remove('has-error');
  el('boot-retry').onclick = null;
}

function setAuthError(message) {
  const node = el('auth-error');
  node.textContent = message || '';
  node.hidden = !message;
  if (message) {
    el('username').setAttribute('aria-invalid', 'true');
    el('password').setAttribute('aria-invalid', 'true');
  } else {
    el('username').removeAttribute('aria-invalid');
    el('password').removeAttribute('aria-invalid');
  }
}

function resetAuthUi() {
  const button = el('auth-submit');
  button.disabled = false;
  button.removeAttribute('aria-busy');
  button.textContent = AUTH_LABELS[state.mode] || 'Sign in';
}

function showAuth(message) {
  hideBoot();
  el('auth-panel').hidden = false;
  el('story-panel').hidden = true;
  el('manuscript-panel').hidden = true;
  el('training-panel').hidden = true;
  el('sandbox-panel').hidden = true;
  el('view-nav').hidden = true;
  el('session').hidden = true;
  el('story-error').hidden = true;
  resetAuthUi();
  setAuthError(message || '');
  el('password').value = '';
  el('username').focus();
}

function showApp() {
  el('auth-panel').hidden = true;
  el('story-panel').hidden = false;
  el('view-nav').hidden = false;
  el('session').hidden = false;
  el('user-label').textContent = state.user ? state.user.username : '';
  showView('story', { focus: false });
  hideBoot();
}

function setCurrentView(name) {
  for (const button of [el('view-story'), el('view-manuscript'), el('view-training'), el('view-sandbox')]) {
    if (button.id === `view-${name}`) button.setAttribute('aria-current', 'page');
    else button.removeAttribute('aria-current');
  }
}

function showView(name, options = {}) {
  const isStory = name === 'story';
  el('story-panel').hidden = !isStory;
  el('manuscript-panel').hidden = name !== 'manuscript';
  el('training-panel').hidden = name !== 'training';
  el('sandbox-panel').hidden = name !== 'sandbox';
  el('view-story').classList.toggle('active', isStory);
  el('view-manuscript').classList.toggle('active', name === 'manuscript');
  el('view-training').classList.toggle('active', name === 'training');
  el('view-sandbox').classList.toggle('active', name === 'sandbox');
  setCurrentView(name);
  if (name === 'manuscript' && !state.manuscriptLoaded) loadManuscript();
  if (name === 'training' && !state.trainingLoaded) loadTrainingStatus();
  if (name === 'sandbox') prepareSandboxView();
  if (options.focus !== false) {
    const target = isStory ? el('story-panel') : el(`${name}-panel`);
    if (target) target.focus();
  }
}

function showStoryError(message) {
  const node = el('story-error');
  node.textContent = message;
  node.hidden = false;
}

const SANDBOX_PROGRESS_KEY = 'cognoscent.sandbox.progress.v1';
const SANDBOX_LESSON_KEY = 'cognoscent.sandbox.lesson.v1';

function readSandboxProgress() {
  try {
    const raw = localStorage.getItem(SANDBOX_PROGRESS_KEY);
    const parsed = raw ? JSON.parse(raw) : {};
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

function persistSandboxProgress() {
  try {
    localStorage.setItem(SANDBOX_PROGRESS_KEY, JSON.stringify(state.sandboxProgress));
  } catch {
    // Storage can be unavailable in private browsing; the lab still works in memory.
  }
}

function readSandboxSelectedId() {
  try {
    return localStorage.getItem(SANDBOX_LESSON_KEY);
  } catch {
    return null;
  }
}

state.sandboxProgress = readSandboxProgress();
state.sandboxSelectedId = readSandboxSelectedId();

function setStatus(message) {
  el('status').textContent = message || '';
}

function setTrainingStatus(message) {
  el('training-status').textContent = message || '';
}

function setTrainingError(message, onRetry) {
  const node = el('training-error');
  node.textContent = message || '';
  node.hidden = !message;
  const retry = el('training-retry');
  retry.hidden = !onRetry;
  retry.onclick = onRetry || null;
}

function setTrainingBusy(busy, message) {
  state.trainingBusy = busy;
  el('training-train').disabled = busy;
  el('training-generate').disabled = busy || !(state.training && state.training.trained);
  el('training-reset').disabled = busy;
  el('training-train').textContent = busy ? 'Training…' : 'Train on manuscript';
  el('training-generate').textContent = busy ? 'Generating…' : 'Generate passage';
  el('training-reset').textContent = busy ? 'Resetting…' : 'Reset';
  el('training-panel').setAttribute('aria-busy', String(busy));
  if (message) setTrainingStatus(message);
}

function updateTrainingUi() {
  const training = state.training || {};
  const trained = Boolean(training.trained);
  el('training-generate').disabled = !trained || state.trainingBusy;
  if (state.trainingBusy) return;
  if (!trained) {
    el('training-status').textContent = 'No model loaded. Train on the manuscript to generate a passage.';
    el('training-output').textContent = '';
    return;
  }
  const tokens = Number(training.tokens || 0).toLocaleString();
  const vocabulary = Number(training.vocabulary || 0).toLocaleString();
  el('training-status').textContent = `Model trained: ${tokens} tokens, ${vocabulary} vocabulary, order ${training.order || '-'}. Generate a passage.`;
}

function setManuscriptLoading(isLoading, message) {
  el('manuscript-status').hidden = !isLoading;
  el('manuscript-status').textContent = message || '';
  el('manuscript-panel').setAttribute('aria-busy', String(isLoading));
}

function showManuscriptError(message, onRetry) {
  const node = el('manuscript-error');
  node.textContent = message;
  node.hidden = false;
  const retry = el('manuscript-retry');
  retry.hidden = !onRetry;
  retry.onclick = onRetry || null;
}

async function loadManuscript() {
  setManuscriptLoading(true, 'Loading chapters…');
  el('manuscript-error').hidden = true;
  el('manuscript-retry').hidden = true;
  try {
    const data = await api('/api/manuscript');
    state.manuscript = data;
    state.manuscriptLoaded = true;
    const select = el('manuscript-select');
    select.replaceChildren();
    for (const chapter of data.chapters) {
      const option = document.createElement('option');
      option.value = String(chapter.id);
      option.textContent = typeof chapter.number === 'number'
        ? `${chapter.number}. ${chapter.title}`
        : chapter.title;
      select.append(option);
    }
    select.value = '1';
    // The manifest is metadata only; fetch the first body separately so the
    // picker is populated as soon as the index arrives.
    setManuscriptLoading(false);
    await loadManuscriptChapter('1');
  } catch (error) {
    setManuscriptLoading(false);
    showManuscriptError(error.message, () => loadManuscript());
  }
}

async function loadManuscriptChapter(id) {
  const entry = state.manuscript?.chapters.find(
    (candidate) => String(candidate.id) === String(id)
  );
  if (!entry) throw new Error('Chapter not found');
  const chapter = await api(`/api/manuscript/${encodeURIComponent(entry.id)}`);
  el('manuscript-text').textContent = chapter.text;
  el('manuscript-meta').textContent =
    `${chapter.title || entry.title} · page ${chapter.page ?? entry.page} · ` +
    `${Number(chapter.words ?? entry.words).toLocaleString()} words`;
  el('manuscript-error').hidden = true;
  el('manuscript-retry').hidden = true;
}

async function loadTrainingStatus() {
  try {
    state.training = await api('/api/training/status');
    state.trainingLoaded = true;
    setTrainingError('');
    updateTrainingUi();
  } catch (error) {
    state.trainingLoaded = false;
    state.training = { trained: false, order: 3 };
    updateTrainingUi();
    setTrainingError(error.message, () => loadTrainingStatus());
  }
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (character) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  }[character]));
}

function sandboxLoadingMarkup() {
  return '<div class="sandbox-state"><p class="eyebrow">Protocol Lab</p><h2>Entering the sandbox…</h2><p class="panel-lede">Loading the lesson catalog…</p></div>';
}

function sandboxErrorMarkup(message) {
  return `<div class="sandbox-state sandbox-state-error">
    <p class="eyebrow">Protocol Lab</p>
    <h2>Sandbox unavailable</h2>
    <p class="error" role="alert">${escapeHtml(message)}</p>
    <button type="button" class="retry-button" data-sandbox-retry>Retry</button>
  </div>`;
}

function attachSandboxRetry() {
  const retry = el('sandbox-workspace').querySelector('[data-sandbox-retry]');
  if (!retry) return;
  retry.addEventListener('click', () => {
    state.sandboxLessons = [];
    prepareSandboxView();
  });
}

async function loadSandboxLessons() {
  if (state.sandboxLessons.length) return state.sandboxLessons;
  if (state.sandboxLessonsPromise) return state.sandboxLessonsPromise;

  state.sandboxLessonsPromise = (async () => {
    state.sandboxLoading = true;
    try {
      const data = await api('/api/sandbox/lessons');
      state.sandboxLessons = Array.isArray(data.lessons) ? data.lessons : [];
      if (!state.sandboxLessons.length) throw new Error('The lesson catalog is empty.');

      const saved = readSandboxSelectedId();
      if (saved && state.sandboxLessons.some((lesson) => lesson.id === saved)) {
        state.sandboxSelectedId = saved;
      } else {
        state.sandboxSelectedId = state.sandboxLessons.find((lesson) => lesson.kind === 'story')?.id
          || state.sandboxLessons[0]?.id
          || null;
      }
      return state.sandboxLessons;
    } finally {
      state.sandboxLoading = false;
      state.sandboxLessonsPromise = null;
    }
  })();

  return state.sandboxLessonsPromise;
}

async function prepareSandboxView() {
  if (!state.sandboxLessons.length) {
    el('sandbox-workspace').innerHTML = sandboxLoadingMarkup();
    setStatus('Loading the protocol lab…');
    try {
      await loadSandboxLessons();
      renderSandboxView();
      setStatus('');
    } catch (error) {
      el('sandbox-workspace').innerHTML = sandboxErrorMarkup(error.message);
      attachSandboxRetry();
      setStatus('Sandbox unavailable');
    }
    return;
  }

  renderSandboxView();
  setStatus('');
}

function renderSandboxView() {
  const workspace = el('sandbox-workspace');
  if (!window.CognoscentSandboxView) {
    workspace.innerHTML = sandboxErrorMarkup('The Sandbox client failed to load.');
    attachSandboxRetry();
    return;
  }

  workspace.replaceChildren();
  state.sandboxView = window.CognoscentSandboxView.render({
    lessons: state.sandboxLessons,
    assist: askSandboxAssist,
    progress: state.sandboxProgress,
    selectedId: state.sandboxSelectedId,
    onProgressChange: (next) => {
      state.sandboxProgress = next;
      persistSandboxProgress();
    },
    onSelect: (id) => {
      state.sandboxSelectedId = id;
      try {
        localStorage.setItem(SANDBOX_LESSON_KEY, id);
      } catch {
        // The lab remains usable without the remembered selection.
      }
    }
  });
  workspace.append(state.sandboxView.element);
}

async function askSandboxAssist(payload) {
  const data = await api('/api/sandbox/assist', {
    method: 'POST',
    body: JSON.stringify(payload),
    timeout: 25000
  });
  return data.content;
}

function handleLessonChecked(detail) {
  if (!detail || !detail.lessonId) return;
  state.sandboxProgress = {
    ...state.sandboxProgress,
    [detail.lessonId]: {
      passed: Boolean(detail.passed),
      at: detail.at
    }
  };
  persistSandboxProgress();
  if (detail.passed) {
    setStatus(`Lesson checked: ${detail.lessonId}. Story progression is unaffected.`);
  } else {
    setStatus(`Check failed: ${detail.lessonId}. Refine the practice code and try again.`);
  }
}

function renderLegacyCodeSnippet(interactive, zone) {
  const panel = document.createElement('div');
  panel.className = 'code-panel';

  const title = document.createElement('p');
  title.className = 'muted';
  title.textContent = interactive.description || 'Code snippet';

  const code = document.createElement('pre');
  code.className = 'code-block';
  code.textContent = interactive.initialCode || '';

  const copy = document.createElement('button');
  copy.type = 'button';
  copy.className = 'link-button';
  copy.textContent = 'Copy code';
  copy.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(code.textContent);
      copy.textContent = 'Copied';
      window.setTimeout(() => { copy.textContent = 'Copy code'; }, 2000);
    } catch {
      copy.textContent = 'Copy failed';
    }
  });

  const note = document.createElement('p');
  note.className = 'muted';
  note.textContent = 'The practice lab is unavailable. Your story choices are unaffected.';

  panel.append(title, code, copy, note);
  zone.append(panel);
}

async function trainModel() {
  const order = Number(el('training-order').value);
  if (!Number.isInteger(order) || order < 1 || order > 5) {
    setTrainingError('Order must be a whole number from 1 to 5.', () => el('training-train').focus());
    return;
  }
  setTrainingBusy(true, 'Training on the manuscript…');
  try {
    const data = await api('/api/training/train', {
      method: 'POST',
      body: JSON.stringify({ order }),
      timeout: 60000
    });
    state.training = data;
    state.trainingLoaded = true;
    setTrainingError('');
    updateTrainingUi();
    el('training-output').textContent = `Model trained on ${data.chapters} sections (${data.elapsedMs} ms). Click Generate.`;
    setTrainingStatus('Model trained. Generate a passage when ready.');
  } catch (error) {
    setTrainingError(error.message, () => trainModel());
  } finally {
    setTrainingBusy(false);
  }
}

async function generateModel() {
  const words = Number(el('training-words').value);
  if (!Number.isInteger(words) || words < 1 || words > 2000) {
    setTrainingError('Words must be a whole number from 1 to 2000.', () => el('training-generate').focus());
    return;
  }
  const seed = el('training-seed').value.trim() || 'The hum';
  setTrainingBusy(true, 'Generating…');
  try {
    const data = await api('/api/training/generate', {
      method: 'POST',
      body: JSON.stringify({ seed, words }),
      timeout: 60000
    });
    el('training-output').textContent = data.text;
    setTrainingError('');
    setTrainingStatus(`Generated ${data.words} words (order ${data.order}).`);
  } catch (error) {
    setTrainingError(error.message, () => generateModel());
  } finally {
    setTrainingBusy(false);
  }
}

async function resetTraining() {
  setTrainingBusy(true, 'Resetting model…');
  try {
    await api('/api/training/reset', { method: 'POST', body: '{}', timeout: 60000 });
    state.training = { trained: false, order: 3 };
    state.trainingLoaded = true;
    state.trainingBusy = false;
    setTrainingError('');
    updateTrainingUi();
    setTrainingStatus('Model reset. Train to generate a passage.');
  } catch (error) {
    setTrainingError(error.message, () => resetTraining());
  } finally {
    setTrainingBusy(false);
  }
}

async function restartStory() {
  if (!window.confirm('Restart from chapter 1? This clears your current progress and training.')) return;
  const button = el('restart');
  button.disabled = true;
  setStatus('Restarting…');
  try {
    await api('/api/restart', { method: 'POST', body: '{}', timeout: 30000 });
    state.training = { trained: false, order: 3 };
    state.trainingLoaded = true;
    setTrainingError('');
    updateTrainingUi();
    await loadProgress();
    setStatus('Story restarted from chapter 1.');
    el('story-panel').focus();
  } catch (error) {
    if (error.status === 401) showAuth('Your session expired. Please sign in again.');
    else showStoryError(error.message);
    setStatus('');
  } finally {
    button.disabled = false;
  }
}

async function api(path, options = {}) {
  const { headers: optionHeaders, timeout: timeoutOption, ...rest } = options;
  const controller = new AbortController();
  const timeoutMs = timeoutOption || 15000;
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const headers = { ...(optionHeaders || {}) };
    if (rest.body !== undefined) headers['Content-Type'] = 'application/json';
    let response;
    try {
      response = await fetch(path, {
        credentials: 'same-origin',
        headers,
        ...rest,
        signal: controller.signal
      });
    } catch (error) {
      if (error.name === 'AbortError') {
        throw new Error(`Request timed out after ${Math.round(timeoutMs / 1000)} seconds. Check your connection and try again.`);
      }
      throw new Error('Network error — check your connection and try again.');
    }

    if (response.status === 204) return null;
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      const error = new Error(data.error || `Request failed (${response.status})`);
      error.status = response.status;
      throw error;
    }
    return data;
  } finally {
    clearTimeout(timer);
  }
}

function updateMetrics() {
  const metrics = state.progress?.metrics || {};
  el('metric-throughput').textContent = Math.round(metrics.throughput ?? 0);
  el('metric-latency').textContent = `${Math.round(metrics.latency ?? 0)}ms`;
  el('metric-resilience').textContent = `${Math.round(metrics.resilience ?? 0)}%`;
  el('metric-chapter').textContent = state.progress?.currentChapter ?? '-';
}

function clearStory() {
  el('story-text').replaceChildren();
  el('interactive-zone').replaceChildren();
  el('choices-container').replaceChildren();
}

function renderChapter(chapter) {
  state.chapter = chapter;
  clearStory();
  el('story-text').textContent = chapter.text;
  el('metric-chapter').textContent = chapter.id;
  el('story-error').hidden = true;

  const interactive = chapter.interactiveElement;
  if (interactive) {
    const zone = el('interactive-zone');

    if (interactive.type === 'code_snippet') {
      const lesson = state.sandboxLessons.find((candidate) =>
        candidate.id === interactive.id ||
        candidate.id === interactive.lessonId ||
        (candidate.kind === 'story' && interactive.title && candidate.title === interactive.title)
      ) || (interactive.lesson && interactive.type === 'code_snippet' ? interactive.lesson : null);

      if (lesson && window.CognoscentSandboxConsole) {
        const consoleInstance = window.CognoscentSandboxConsole.create({
          lesson,
          assist: askSandboxAssist,
          onChecked: handleLessonChecked,
          context: 'story'
        });
        zone.append(consoleInstance.element);
      } else {
        renderLegacyCodeSnippet(interactive, zone);
      }
    } else if (interactive.type === 'governance_vote') {
      const panel = document.createElement('div');
      panel.className = 'vote-panel';

      const title = document.createElement('h2');
      title.textContent = `Proposal ${interactive.proposalId}`;

      const description = document.createElement('p');
      description.className = 'muted';
      description.textContent = interactive.description;

      const note = document.createElement('p');
      note.className = 'muted';
      note.textContent = 'Your choice below records your vote and advances the story.';

      panel.append(title, description, note);
      zone.append(panel);
    }
  }

  const choices = el('choices-container');
  choices.replaceChildren();

  if (!chapter.choices || chapter.choices.length === 0) {
    const end = document.createElement('p');
    end.className = 'status';
    end.textContent = 'End of this path. Choose a different option earlier to explore another branch.';
    choices.append(end);
    setStatus('Run complete. Start a new session to explore again.');
    return;
  }

  setStatus('');

  chapter.choices.forEach((choice, index) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'choice';
    button.textContent = choice.text;
    button.addEventListener('click', () => choose(index, button));
    choices.append(button);
  });
}

function setChoicesDisabled(disabled) {
  for (const button of el('choices-container').querySelectorAll('.choice')) {
    button.disabled = disabled;
  }
}

function focusStory() {
  const firstChoice = el('choices-container').querySelector('.choice');
  if (firstChoice) firstChoice.focus();
  else el('story-panel').focus();
}

async function choose(index, button) {
  if (!state.chapter || state.busy) return;
  state.busy = true;
  el('story-panel').setAttribute('aria-busy', 'true');
  setChoicesDisabled(true);
  button.setAttribute('aria-busy', 'true');
  setStatus('Recording choice…');
  el('story-error').hidden = true;

  try {
    const result = await api('/choice', {
      method: 'POST',
      body: JSON.stringify({ chapterId: state.chapter.id, choiceIndex: index })
    });

    state.progress = result.progress;
    updateMetrics();

    if (result.chapter) {
      renderChapter(result.chapter);
    } else {
      clearStory();
      el('story-text').textContent = 'The path ends here. Your choices are saved.';
      setStatus('Run complete. Start a new session to explore again.');
    }
    focusStory();
  } catch (error) {
    if (error.status === 401) {
      showAuth('Your session expired. Please sign in again.');
    } else {
      showStoryError(error.message);
      setStatus('');
      el('story-panel').focus();
    }
  } finally {
    state.busy = false;
    el('story-panel').setAttribute('aria-busy', 'false');
    setChoicesDisabled(false);
  }
}

async function loadProgress() {
  const data = await api('/progress');
  state.progress = data.progress;
  const chapter = await api(`/chapter/${state.progress.currentChapter}`);
  state.chapter = chapter;
  showApp();
  if (!state.sandboxLessons.length) {
    try {
      await loadSandboxLessons();
    } catch {
      // The display-only snippet fallback keeps the story usable.
    }
  }
  renderChapter(chapter);
  updateMetrics();
}

async function boot() {
  showBoot(null);
  try {
    const me = await api('/auth/me');
    state.user = me.user;
    await loadProgress();
    el('story-panel').focus({ preventScroll: true });
  } catch (error) {
    if (error.status === 401) {
      showAuth('Your session expired. Please sign in again.');
    } else {
      showBoot(`Unable to load your session: ${error.message}`, () => boot());
    }
  }
}

el('auth-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  setAuthError('');
  const username = el('username').value.trim();
  const password = el('password').value;
  const mode = state.mode;
  const button = el('auth-submit');

  button.disabled = true;
  button.setAttribute('aria-busy', 'true');
  button.textContent = AUTH_LOADING_LABELS[mode] || 'Signing in…';

  let authenticated = false;
  try {
    const data = await api(`/auth/${mode}`, {
      method: 'POST',
      body: JSON.stringify({ username, password })
    });
    authenticated = true;
    state.user = data.user;
    await loadProgress();
    el('story-panel').focus({ preventScroll: true });
  } catch (error) {
    if (authenticated) {
      if (error.status === 401) showAuth('Your session expired. Please sign in again.');
      else showBoot(`Unable to load your progress: ${error.message}`, () => boot());
    } else {
      setAuthError(error.message);
    }
  } finally {
    button.disabled = false;
    button.removeAttribute('aria-busy');
    button.textContent = AUTH_LABELS[state.mode] || 'Sign in';
  }
});

el('toggle-mode').addEventListener('click', () => {
  state.mode = state.mode === 'login' ? 'register' : 'login';
  el('toggle-mode').textContent = state.mode === 'login'
    ? 'Create an account'
    : 'Back to sign in';
  el('auth-submit').textContent = AUTH_LABELS[state.mode] || 'Sign in';
  el('password').autocomplete = state.mode === 'login' ? 'current-password' : 'new-password';
  setAuthError('');
});

el('logout').addEventListener('click', async () => {
  try {
    await api('/auth/logout', { method: 'POST' });
  } catch {
    // The local UI can clear even if the session is already gone.
  }
  state.user = null;
  state.progress = null;
  state.chapter = null;
  showAuth();
});

el('view-story').addEventListener('click', () => showView('story'));
el('view-manuscript').addEventListener('click', () => showView('manuscript'));
el('view-training').addEventListener('click', () => showView('training'));
el('view-sandbox').addEventListener('click', () => showView('sandbox'));
el('manuscript-load').addEventListener('click', async () => {
  const button = el('manuscript-load');
  const label = button.textContent;
  button.disabled = true;
  button.textContent = 'Loading…';
  try {
    await loadManuscriptChapter(el('manuscript-select').value);
  } catch (error) {
    showManuscriptError(error.message, () => loadManuscript());
  } finally {
    button.disabled = false;
    button.textContent = label;
  }
});
el('training-train').addEventListener('click', trainModel);
el('training-generate').addEventListener('click', generateModel);
el('training-reset').addEventListener('click', resetTraining);
el('restart').addEventListener('click', restartStory);

boot();