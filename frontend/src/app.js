const state = {
  user: null,
  progress: null,
  chapter: null,
  mode: 'login'
};

const el = (id) => document.getElementById(id);

function showAuth(message) {
  el('auth-panel').hidden = false;
  el('story-panel').hidden = true;
  el('session').hidden = true;
  el('story-error').hidden = true;
  if (message) showError(message);
  else hideError();
  el('password').value = '';
  el('username').focus();
}

function showApp() {
  el('auth-panel').hidden = true;
  el('story-panel').hidden = false;
  el('session').hidden = false;
  el('user-label').textContent = state.user ? state.user.username : '';
}

function showError(message) {
  const node = el('auth-error');
  node.textContent = message;
  node.hidden = false;
}

function showStoryError(message) {
  const node = el('story-error');
  node.textContent = message;
  node.hidden = false;
}

function hideError() {
  el('auth-error').hidden = true;
}

function setStatus(message) {
  el('status').textContent = message || '';
}

async function api(path, options = {}) {
  const response = await fetch(path, {
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
    ...options
  });

  if (response.status === 204) return null;
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(data.error || `Request failed (${response.status})`);
    error.status = response.status;
    throw error;
  }
  return data;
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
        } catch {
          copy.textContent = 'Copy failed';
        }
      });

      panel.append(title, code, copy);
      zone.append(panel);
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

async function choose(index, button) {
  if (!state.chapter) return;
  button.disabled = true;
  setStatus('Recording choice...');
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
  } catch (error) {
    button.disabled = false;
    setStatus('');
    if (error.status === 401) {
      showAuth('Your session expired. Please sign in again.');
    } else {
      showStoryError(error.message);
    }
  }
}

async function loadProgress() {
  const data = await api('/progress');
  state.progress = data.progress;
  const chapter = await api(`/chapter/${state.progress.currentChapter}`);
  state.chapter = chapter;
  showApp();
  renderChapter(chapter);
  updateMetrics();
}

async function boot() {
  try {
    const me = await api('/auth/me');
    state.user = me.user;
    await loadProgress();
  } catch (error) {
    if (error.status === 401) {
      showAuth();
    } else {
      const fatal = el('fatal');
      fatal.textContent = `Unable to reach the server: ${error.message}`;
      fatal.hidden = false;
    }
  }
}

el('auth-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  hideError();
  const username = el('username').value.trim();
  const password = el('password').value;
  const mode = state.mode;

  el('auth-submit').disabled = true;
  try {
    const data = await api(`/auth/${mode}`, {
      method: 'POST',
      body: JSON.stringify({ username, password })
    });
    state.user = data.user;
    await loadProgress();
  } catch (error) {
    showError(error.message);
  } finally {
    el('auth-submit').disabled = false;
  }
});

el('toggle-mode').addEventListener('click', () => {
  state.mode = state.mode === 'login' ? 'register' : 'login';
  el('toggle-mode').textContent = state.mode === 'login'
    ? 'Create an account'
    : 'Back to sign in';
  el('auth-submit').textContent = state.mode === 'login' ? 'Sign in' : 'Create account';
  el('password').autocomplete = state.mode === 'login' ? 'current-password' : 'new-password';
  hideError();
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

boot();