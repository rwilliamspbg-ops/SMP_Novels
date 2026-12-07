(function () {
  'use strict';

  function makeEl(tag, className, text) {
    const element = document.createElement(tag);
    if (className) element.className = className;
    if (text !== undefined) element.textContent = text;
    return element;
  }

  /**
   * Per-lesson progress is stored locally first, then best-effort synced to
   * PUT /api/progress/sandbox with this exact payload:
   *
   *   {
   *     lessonId: string,
   *     completed: boolean,
   *     checksPassed: number,   // best achieved on this device
   *     checksTotal: number,    // checks in the current lesson
   *     durationMs: number,     // duration of the latest check
   *     updatedAt: string       // ISO-8601 timestamp
   *   }
   *
   * The endpoint is owned by the backend agent. Until it exists (or while the
   * user is offline), the request is allowed to fail: the local record stays
   * authoritative for this browser and the UI keeps working. A lab with no
   * automated checks has no check result to sync, so it is local-only.
   */

  const PROGRESS_STORAGE_KEY = 'cognoscent.sandbox.progress.v2';
  const PROGRESS_SYNC_URL = '/api/progress/sandbox';
  const POLISH_STYLESHEET = '/src/sandbox-polish.css';

  function injectPolishStylesheet() {
    if (document.querySelector(`link[data-sandbox-polish="true"]`)) return;
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = POLISH_STYLESHEET;
    link.dataset.sandboxPolish = 'true';
    (document.head || document.documentElement).appendChild(link);
  }

  function emptyEntry(lesson) {
    const total = Array.isArray(lesson.tests) ? lesson.tests.length : 0;
    return {
      attempts: 0,
      bestChecksPassed: 0,
      bestChecksTotal: total,
      completed: false,
      lastRunAt: null,
      lastCheckAt: null,
      lastDurationMs: 0,
      lastCheckDurationMs: 0,
      updatedAt: new Date().toISOString()
    };
  }

  /**
   * Upgrade older/partial records (including the simple { passed, at } shape
   * written by the story console) into the catalog shape. Never throw on a
   * corrupt value: that lesson simply looks untouched.
   */
  function normalizeEntry(raw, lesson) {
    if (!raw || typeof raw !== 'object') return null;
    const total = Array.isArray(lesson?.tests) ? lesson.tests.length : 0;
    const legacyPassed = typeof raw.passed === 'boolean' ? raw.passed : null;
    const storedPassed = Number.isFinite(raw.bestChecksPassed)
      ? Math.max(0, Math.floor(raw.bestChecksPassed))
      : null;
    const passed = storedPassed ?? (legacyPassed === null ? 0 : (legacyPassed ? total : 0));
    const bestTotal = Number.isFinite(raw.bestChecksTotal) && raw.bestChecksTotal > 0
      ? Math.floor(raw.bestChecksTotal)
      : total;
    const clampedPassed = Math.min(passed, bestTotal || passed);
    const completed = raw.completed === true || (bestTotal > 0 && clampedPassed >= bestTotal);
    const lastRunAt = typeof raw.lastRunAt === 'string'
      ? raw.lastRunAt
      : (typeof raw.at === 'string' ? raw.at : null);
    const lastCheckAt = typeof raw.lastCheckAt === 'string'
      ? raw.lastCheckAt
      : (typeof raw.at === 'string' ? raw.at : null);

    return {
      attempts: Number.isFinite(raw.attempts)
        ? Math.max(0, Math.floor(raw.attempts))
        : (legacyPassed === null ? 0 : 1),
      bestChecksPassed: clampedPassed,
      bestChecksTotal: bestTotal,
      completed,
      lastRunAt,
      lastCheckAt,
      lastDurationMs: Number.isFinite(raw.lastDurationMs) ? raw.lastDurationMs : 0,
      lastCheckDurationMs: Number.isFinite(raw.lastCheckDurationMs) ? raw.lastCheckDurationMs : 0,
      updatedAt: typeof raw.updatedAt === 'string'
        ? raw.updatedAt
        : (lastRunAt || new Date().toISOString())
    };
  }

  function mergeProgressEntry(existing, incoming) {
    if (!existing) return incoming;
    if (!incoming) return existing;
    if (incoming.updatedAt !== existing.updatedAt) {
      return incoming.updatedAt > existing.updatedAt ? incoming : existing;
    }
    const incomingRich = incoming.bestChecksTotal > 0 || incoming.attempts > 0;
    const existingRich = existing.bestChecksTotal > 0 || existing.attempts > 0;
    return incomingRich && !existingRich ? incoming : existing;
  }

  function createProgressStore(lessons) {
    let entries = {};
    try {
      const raw = window.localStorage.getItem(PROGRESS_STORAGE_KEY);
      const parsed = raw ? JSON.parse(raw) : {};
      entries = parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
    } catch {
      entries = {};
    }

    function readAll() {
      const result = {};
      for (const lesson of lessons) {
        const entry = normalizeEntry(entries[lesson.id], lesson);
        if (entry) result[lesson.id] = entry;
      }
      return result;
    }

    function writeAll(next) {
      entries = next;
      try {
        window.localStorage.setItem(PROGRESS_STORAGE_KEY, JSON.stringify(entries));
      } catch {
        // Private browsing or a full quota: memory-only progress is still useful.
      }
    }

    return { readAll, writeAll };
  }

  function renderSandboxView(options) {
    const {
      lessons = [],
      assist,
      progress = {},
      selectedId = null,
      onProgressChange = () => {},
      onSelect = () => {}
    } = options;

    injectPolishStylesheet();

    const byId = new Map(lessons.map((lesson) => [lesson.id, lesson]));
    const storyLessons = lessons.filter((lesson) => lesson.kind === 'story');
    const freeLessons = lessons.filter((lesson) => lesson.kind !== 'story');
    const host = document.createElement('div');
    host.className = 'sandbox-view';

    let currentId = selectedId && byId.has(selectedId)
      ? selectedId
      : storyLessons[0]?.id || lessons[0]?.id || '';
    const store = createProgressStore(lessons);
    let localProgress = {};
    for (const [id, raw] of Object.entries(progress || {})) {
      const lesson = byId.get(id);
      if (!lesson) continue;
      const entry = normalizeEntry(raw, lesson);
      if (entry) localProgress[id] = entry;
    }
    for (const [id, entry] of Object.entries(store.readAll())) {
      localProgress[id] = mergeProgressEntry(localProgress[id], entry);
    }

    let consoleInstance = null;
    let syncRequest = 0;

    const layout = makeEl('div', 'sandbox-layout');
    const sidebar = makeEl('aside', 'sandbox-sidebar');
    const main = makeEl('main', 'sandbox-main');

    // Sidebar -----------------------------------------------------------------
    const sidebarHead = makeEl('div', 'sandbox-sidebar-head');
    sidebarHead.append(
      makeEl('p', 'eyebrow', 'Protocol Lab'),
      makeEl('h2', 'sandbox-sidebar-title', 'Sandbox'),
      makeEl('p', 'sandbox-sidebar-desc', 'Free practice for the Aegis Core. Pick a challenge or open the blank lab.')
    );
    const progressSummary = makeEl('p', 'sandbox-progress-summary', '');
    sidebarHead.append(progressSummary);

    const catalog = makeEl('div', 'sandbox-catalog');

    function metaText(lesson) {
      const scope = lesson.kind === 'story' ? `Chapter ${lesson.chapterId}` : 'Free lab';
      const checks = lesson.tests?.length ? `${lesson.tests.length} check${lesson.tests.length === 1 ? '' : 's'}` : 'run only';
      return `${scope} · ${lesson.difficulty || 'foundation'} · ${checks}`;
    }

    function buildItem(lesson, index) {
      const item = makeEl('button', 'sandbox-catalog-item');
      item.type = 'button';
      item.dataset.lessonId = lesson.id;

      const indexEl = makeEl('span', 'catalog-index', String(index).padStart(2, '0'));
      const copy = makeEl('span', 'catalog-copy');
      copy.append(
        makeEl('span', 'catalog-title', lesson.title),
        makeEl('span', 'catalog-meta', metaText(lesson)),
        makeEl('span', 'catalog-progress', '')
      );

      const state = makeEl('span', 'catalog-state', '');
      state.setAttribute('aria-label', 'Not started');

      item.append(indexEl, copy, state);
      item.addEventListener('click', () => selectLesson(lesson.id));
      return item;
    }

    function buildGroup(label, items) {
      if (!items.length) return document.createDocumentFragment();
      const group = makeEl('div', 'sandbox-catalog-group');
      group.append(makeEl('p', 'sandbox-catalog-heading', label));
      const list = makeEl('div', 'sandbox-catalog-list');
      items.forEach((lesson, offset) => {
        list.append(buildItem(lesson, lessons.indexOf(lesson) + 1));
      });
      group.append(list);
      return group;
    }

    catalog.append(buildGroup('Story lessons', storyLessons), buildGroup('Free practice', freeLessons));

    sidebar.append(sidebarHead, catalog);
    const sidebarFoot = makeEl(
      'p',
      'sandbox-sidebar-foot',
      'Runs execute in a Web Worker with a hard timeout. No DOM, network, storage, or parent access.'
    );
    const syncNote = makeEl('p', 'sandbox-sync-note', '');
    syncNote.hidden = true;
    sidebar.append(sidebarFoot, syncNote);

    // Main --------------------------------------------------------------------
    const header = makeEl('header', 'sandbox-header');
    const headerCopy = makeEl('div', 'sandbox-header-copy');
    const sandboxTitle = makeEl('h2', 'sandbox-title', 'Sandbox');
    sandboxTitle.id = 'sandbox-heading';
    headerCopy.append(
      makeEl('p', 'eyebrow', 'Protocol Lab'),
      sandboxTitle,
      makeEl('p', 'sandbox-intro', 'Select a challenge to practice the concept. The reference is canonical; the practice editor runs locally.')
    );

    const currentChip = makeEl('span', 'sandbox-current-chip', 'Select a lesson');
    header.append(headerCopy, currentChip);

    const consoleHost = makeEl('div', 'sandbox-console');

    const footer = makeEl('div', 'sandbox-footer');
    footer.append(
      makeEl(
        'p',
        'sandbox-foot-note',
        'Execution is local. Your code never reaches this server, and AI assist is rate-limited.'
      ),
      makeEl('button', 'link-button', 'New blank lab')
    );

    const newLabButton = footer.querySelector('button');
    newLabButton.type = 'button';
    newLabButton.addEventListener('click', () => selectLesson('blank_lab'));

    main.append(header, consoleHost, footer);

    layout.append(sidebar, main);
    host.append(layout);

    // Progress and rendering -------------------------------------------------------
    function setSyncNote(message, tone) {
      syncNote.textContent = message;
      syncNote.dataset.tone = tone || '';
      syncNote.hidden = !message;
    }

    function persist(next) {
      localProgress = next;
      store.writeAll(localProgress);
      refreshCatalog();
      onProgressChange(localProgress);
    }

    function recordRun(detail) {
      const lesson = byId.get(detail.lessonId);
      if (!lesson) return;
      const previous = localProgress[detail.lessonId] || emptyEntry(lesson);
      const at = detail.at || new Date().toISOString();
      const duration = Number.isFinite(Number(detail.durationMs)) ? Number(detail.durationMs) : previous.lastDurationMs;
      persist({
        ...localProgress,
        [detail.lessonId]: {
          ...previous,
          attempts: previous.attempts + 1,
          lastRunAt: at,
          lastDurationMs: duration,
          updatedAt: at
        }
      });
    }

    function recordCheck(detail) {
      const lesson = byId.get(detail.lessonId);
      if (!lesson) return;
      const total = Number.isFinite(detail.checksTotal) && detail.checksTotal > 0
        ? Math.floor(detail.checksTotal)
        : (Array.isArray(lesson.tests) ? lesson.tests.length : 0);
      if (total <= 0) return;

      const previous = localProgress[detail.lessonId] || emptyEntry(lesson);
      const passed = Math.max(0, Math.min(Number.isFinite(detail.checksPassed) ? Math.floor(detail.checksPassed) : 0, total));
      const bestPassed = Math.max(previous.bestChecksPassed, passed);
      const at = detail.at || new Date().toISOString();
      const duration = Number.isFinite(Number(detail.durationMs)) ? Number(detail.durationMs) : previous.lastCheckDurationMs;

      const entry = {
        ...previous,
        attempts: previous.attempts + 1,
        bestChecksPassed: bestPassed,
        bestChecksTotal: total,
        completed: bestPassed >= total,
        lastRunAt: previous.lastRunAt || at,
        lastCheckAt: at,
        lastDurationMs: duration,
        lastCheckDurationMs: duration,
        updatedAt: at
      };

      persist({ ...localProgress, [detail.lessonId]: entry });
      syncProgress(entry, lesson);
    }

    function syncProgress(entry, lesson) {
      // Labs without automated checks have no check result to report; their
      // run/attempt history stays local.
      if (!lesson.tests?.length) return;
      if (typeof fetch !== 'function') {
        setSyncNote('Local progress saved. Server sync is unavailable; this device keeps the latest progress.', 'error');
        return;
      }

      const requestId = ++syncRequest;
      const payload = {
        lessonId: lesson.id,
        completed: Boolean(entry.completed),
        checksPassed: entry.bestChecksPassed,
        checksTotal: entry.bestChecksTotal,
        durationMs: Number.isFinite(entry.lastCheckDurationMs) ? entry.lastCheckDurationMs : 0,
        updatedAt: entry.updatedAt
      };

      setSyncNote('Saving progress…', 'pending');
      fetch(PROGRESS_SYNC_URL, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify(payload),
        keepalive: true
      })
        .then((response) => {
          if (!response.ok) throw new Error(`HTTP ${response.status}`);
          if (requestId !== syncRequest) return;
          setSyncNote('Progress saved to the server.', 'ok');
          window.setTimeout(() => {
            if (requestId === syncRequest && syncNote.dataset.tone === 'ok') setSyncNote('', '');
          }, 3000);
        })
        .catch(() => {
          if (requestId !== syncRequest) return;
          setSyncNote('Local progress saved. Server sync is unavailable; this device keeps the latest progress.', 'error');
        });
    }

    function refreshCatalog() {
      for (const item of catalog.querySelectorAll('.sandbox-catalog-item')) {
        const lesson = byId.get(item.dataset.lessonId);
        if (!lesson) continue;
        const entry = localProgress[lesson.id];
        const state = item.querySelector('.catalog-state');
        const progress = item.querySelector('.catalog-progress');

        if (state) {
          if (entry?.completed) {
            state.textContent = '✓';
            state.setAttribute('aria-label', 'Lesson completed');
          } else if (entry?.attempts > 0) {
            state.textContent = '◐';
            state.setAttribute('aria-label', 'Lesson attempted');
          } else {
            state.textContent = '';
            state.setAttribute('aria-label', 'Not started');
          }
        }

        if (progress) {
          if (!entry || entry.attempts <= 0) {
            progress.textContent = '';
          } else {
            const best = entry.bestChecksTotal > 0
              ? `best ${entry.bestChecksPassed}/${entry.bestChecksTotal}`
              : 'no checks';
            progress.textContent = entry.completed
              ? `Completed · ${best}`
              : `Attempted · ${best} · ${entry.attempts} run${entry.attempts === 1 ? '' : 's'}`;
          }
        }
      }

      const entries = lessons.map((lesson) => localProgress[lesson.id]).filter(Boolean);
      const completed = entries.filter((entry) => entry.completed).length;
      const attempted = entries.filter((entry) => entry.attempts > 0).length;
      progressSummary.textContent = `${completed} of ${lessons.length} labs completed · ${attempted} attempted`;
      refreshSelection();
    }

    function refreshSelection() {
      for (const item of catalog.querySelectorAll('.sandbox-catalog-item')) {
        if (item.dataset.lessonId === currentId) item.setAttribute('aria-current', 'true');
        else item.removeAttribute('aria-current');
      }
    }

    function renderConsole() {
      const lesson = byId.get(currentId) || lessons[0];
      if (!lesson) {
        consoleHost.textContent = 'No lessons are available.';
        return;
      }

      consoleHost.replaceChildren();
      consoleInstance = window.CognoscentSandboxConsole.create({
        lesson,
        assist,
        context: 'sandbox',
        onChecked: (detail) => recordCheck(detail),
        onRun: (detail) => recordRun(detail)
      });
      consoleHost.append(consoleInstance.element);

      currentChip.textContent = lesson.kind === 'story'
        ? `Chapter ${lesson.chapterId} · ${lesson.title}`
        : `Free lab · ${lesson.title}`;
    }

    function selectLesson(id) {
      if (!byId.has(id)) return;
      currentId = id;
      refreshSelection();
      renderConsole();
      onSelect(id);
      if (window.matchMedia('(max-width: 900px)').matches) {
        main.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    }

    refreshCatalog();
    renderConsole();

    return {
      element: host,
      selectLesson,
      getLessonId: () => currentId,
      setProgress: (next) => {
        const merged = { ...localProgress };
        for (const [id, raw] of Object.entries(next || {})) {
          const lesson = byId.get(id);
          if (!lesson) continue;
          const entry = normalizeEntry(raw, lesson);
          if (entry) merged[id] = entry;
        }
        localProgress = merged;
        store.writeAll(localProgress);
        refreshCatalog();
      }
    };
  }

  window.CognoscentSandboxView = { render: renderSandboxView };
})();