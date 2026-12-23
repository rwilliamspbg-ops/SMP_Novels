import { buildUnits } from '/src/scene/text-units.mjs';
import { resolveCue } from '/src/scene/engine.mjs';
import { humPath } from '/src/scene/hum.mjs';
import { createWalkthroughStore } from '/src/walkthrough/store.mjs';

const store = createWalkthroughStore();

const BACKGROUND_KEYS = {
  prologue: 'prologue',
  F1: 'f1-machine-hall',
  F2: 'f2-quorum-chamber',
  F3: 'f3-null-sink-relay',
  F4: 'f4-glass-office',
  F5: 'f5-green-engine-room',
  F6: 'f6-quorum-rings',
  F7: 'f7-mirror-shards',
  F8: 'f8-triage-grid',
  F9: 'f9-audit-stack',
  F10: 'f10-ledger-graph',
  F11: 'f11-quantum-fringe',
  F12: 'f12-court-sunrise',
};

const state = {
  manifest: null,
  beats: null,
  lessons: [],
  lessonById: new Map(),
  entry: null,
  units: null,
  lineMode: store.getState().prefs.lineMode,
  editorPromise: null,
  frame: 0
};

const $ = (selector) => document.querySelector(selector);
const els = {
  rail: $('[data-rail]'),
  railCount: $('[data-rail-count]'),
  scene: $('[data-scene]'),
  sceneBg: $('[data-scene-bg]'),
  reader: $('[data-reader], #reader'),
  prose: $('[data-prose]'),
  title: $('[data-title]'),
  chapterLabel: $('[data-chapter-label]'),
  sceneLabel: $('[data-scene-label]'),
  cueLabel: $('[data-cue-label]'),
  humPath: $('[data-hum-path]'),
  progress: $('[data-progress]'),
  progressBar: $('[data-progress-bar]'),
  progressText: $('[data-progress-text]'),
  guideBody: $('[data-guide-body]'),
  codebeatBody: $('[data-codebeat-body]'),
  lineBtn: $('[data-action="line"]'),
  guideBtn: $('[data-action="guide"]'),
  guideClose: $('[data-action="guide-close"]'),
  prev: $('[data-action="prev"]'),
  next: $('[data-action="next"]'),
  complete: $('[data-action="complete"]'),
  completeStatus: $('[data-complete-status]'),
  editorPanel: $('[data-editor-panel]'),
  editorClose: $('[data-action-close]')
};

function isNarrow() {
  return window.matchMedia('(max-width: 1180px)').matches;
}

async function fetchJson(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url} returned ${response.status}`);
  return response.json();
}

function displayTitle(entry) {
  if (entry.id === 'prologue' || entry.id === 'epilogue') return entry.title;
  return `${entry.number}. ${entry.title}`;
}

function renderRail() {
  const fragment = document.createDocumentFragment();
  for (const entry of state.manifest.entries) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'wt-chapter';
    button.dataset.id = entry.id;

    const number = document.createElement('span');
    number.className = 'wt-chapter-num';
    number.textContent = String(entry.number);

    const title = document.createElement('span');
    title.className = 'wt-chapter-title';
    title.textContent = entry.title;

    const mark = document.createElement('span');
    mark.className = 'wt-chapter-state';
    mark.setAttribute('aria-hidden', 'true');

    button.append(number, title, mark);
    button.addEventListener('click', () => loadEntry(entry.id));
    fragment.append(button);
  }
  els.rail.replaceChildren(fragment);
  els.railCount.textContent = `${state.manifest.entries.length} entries`;
}

function updateRail() {
  const completed = new Set(store.getState().completedEntries);
  for (const button of els.rail.querySelectorAll('.wt-chapter')) {
    const active = button.dataset.id === state.entry?.id;
    button.setAttribute('aria-current', active ? 'true' : 'false');
    button.classList.toggle('is-complete', completed.has(button.dataset.id));
    const mark = button.querySelector('.wt-chapter-state');
    if (mark) mark.textContent = completed.has(button.dataset.id) ? '✓' : '';
  }
}

function renderProse() {
  const fragment = document.createDocumentFragment();
  const paragraphCues = new Map(
    state.entry.cues
      .filter((cue) => cue.at === 'paragraph')
      .map((cue) => [cue.index, cue])
  );

  for (const paragraph of state.units.paragraphs) {
    if (state.lineMode) {
      const wrap = document.createElement('div');
      wrap.className = 'wt-line-paragraph';
      wrap.dataset.paragraphIndex = String(paragraph.index);

      paragraph.sentences.forEach((sentence, sentenceIndex) => {
        const row = document.createElement('div');
        row.className = 'wt-sentence';
        row.dataset.paragraphIndex = String(paragraph.index);
        row.dataset.sentenceIndex = String(sentence.sentenceIndex);

        const cue = paragraphCues.get(paragraph.index);
        if (sentenceIndex === 0 && cue) {
          row.dataset.cueId = cue.id;
          const tag = document.createElement('span');
          tag.className = 'wt-sentence-tag';
          tag.setAttribute('aria-hidden', 'true');
          tag.textContent = '¶';
          row.append(tag);
        }

        row.append(document.createTextNode(sentence.text));
        wrap.append(row);
      });

      fragment.append(wrap);
    } else {
      const paragraphElement = document.createElement('p');
      paragraphElement.className = 'wt-paragraph';
      paragraphElement.dataset.paragraphIndex = String(paragraph.index);
      const cue = paragraphCues.get(paragraph.index);
      if (cue) paragraphElement.dataset.cueId = cue.id;
      paragraphElement.textContent = paragraph.text;
      fragment.append(paragraphElement);
    }
  }

  els.prose.replaceChildren(fragment);
}

function renderGuide() {
  els.guideBody.replaceChildren();
  const guide = state.entry.guide || {};
  const hasSummary = typeof guide.summary === 'string' && guide.summary.trim() !== '';
  const hasWhy = typeof guide.why === 'string' && guide.why.trim() !== '';
  const hasTerms = Array.isArray(guide.terms) && guide.terms.some((term) => typeof term === 'string' && term.trim() !== '');

  if (!hasSummary && !hasWhy && !hasTerms) {
    const pending = document.createElement('p');
    pending.className = 'wt-pending';
    pending.textContent = 'Guide pending content review.';
    els.guideBody.append(pending);
  }

  if (hasSummary) {
    const paragraph = document.createElement('p');
    paragraph.textContent = guide.summary.trim();
    els.guideBody.append(paragraph);
  }
  if (hasWhy) {
    const paragraph = document.createElement('p');
    paragraph.textContent = guide.why.trim();
    els.guideBody.append(paragraph);
  }
  if (hasTerms) {
    const list = document.createElement('ul');
    list.className = 'wt-terms';
    for (const term of guide.terms) {
      const item = document.createElement('li');
      item.textContent = term;
      list.append(item);
    }
    els.guideBody.append(list);
  }

  renderCodeBeat();
}

function renderCodeBeat() {
  els.codebeatBody.replaceChildren();
  const beat = state.beats?.beats?.find((candidate) => candidate.id === state.entry.codeBeatId);

  if (!beat) {
    const paragraph = document.createElement('p');
    paragraph.textContent = 'No code beat for this chapter.';
    els.codebeatBody.append(paragraph);
    return;
  }

  const lesson = beat.lessonId ? state.lessonById?.get(beat.lessonId) : null;
  const title = document.createElement('p');
  title.className = 'wt-beat-title';
  title.textContent = beat.title;

  const meta = document.createElement('p');
  meta.className = 'wt-beat-meta';

  const note = document.createElement('p');

  if (lesson) {
    meta.textContent = `Wired lesson · status: ${beat.status} · scene ${beat.scene} · ${lesson.objectives?.length || 0} objectives`;
    note.textContent = 'Lesson and guide authored. Open the studio, then Run/Check to verify the solution.';
    const actions = document.createElement('div');
    actions.className = 'wt-beat-actions';
    const open = document.createElement('button');
    open.type = 'button';
    open.textContent = 'Open code studio';
    open.addEventListener('click', () => openEditor(lesson));
    actions.append(open);
    els.codebeatBody.append(title, meta, note, actions);
    return;
  }

  if (beat.lessonId) {
    meta.textContent = `Lesson reference · scene ${beat.scene}`;
    note.textContent = 'The beat references a lesson that is not available. Check the lesson catalog and retry.';
    els.codebeatBody.append(title, meta, note);
    return;
  }

  if (state.entry.id === '1') {
    meta.textContent = `Proposed beat · status: ${beat.status} · scene ${beat.scene}`;
    note.textContent = 'Lesson fixture from the editor spike. The full lesson catalog and backend wiring are a later phase.';
    const actions = document.createElement('div');
    actions.className = 'wt-beat-actions';
    const open = document.createElement('button');
    open.type = 'button';
    open.textContent = 'Open code studio';
    open.addEventListener('click', () => openEditor());
    actions.append(open);
    els.codebeatBody.append(title, meta, note, actions);
    return;
  }

  meta.textContent = `Proposed beat · status: ${beat.status} · scene ${beat.scene}`;
  note.textContent = 'Lesson authoring pending. This beat is proposed, not wired to a backend lesson.';
  els.codebeatBody.append(title, meta, note);
}
function currentPosition() {
  const nodes = state.lineMode
    ? [...els.prose.querySelectorAll('.wt-sentence')]
    : [...els.prose.querySelectorAll('.wt-paragraph')];

  if (nodes.length === 0) return { paragraphIndex: 0, sentenceIndex: 0, node: null };

  const readerRect = els.reader.getBoundingClientRect();
  const reference = readerRect.top + Math.min(280, window.innerHeight * 0.35);
  let active = nodes[0];

  for (const node of nodes) {
    if (node.getBoundingClientRect().top <= reference) active = node;
    else break;
  }

  return {
    paragraphIndex: Number(active.dataset.paragraphIndex ?? 0),
    sentenceIndex: state.lineMode ? Number(active.dataset.sentenceIndex ?? 0) : 0,
    node: active
  };
}

function updateVisual() {
  if (!state.entry || !state.units) return;

  const position = currentPosition();
  const resolved = resolveCue(state.entry, state.units, {
    mode: state.lineMode ? 'line' : 'spread',
    paragraphIndex: position.paragraphIndex,
    sentenceIndex: position.sentenceIndex
  });

  els.cueLabel.textContent = resolved.cue
    ? `Cue · ${resolved.cue.motif}`
    : 'Cue · ambient';

  document.querySelectorAll('.is-active-cue').forEach((element) => {
    element.classList.remove('is-active-cue');
  });

  if (resolved.cue) {
    const active = els.prose.querySelector(`[data-cue-id="${CSS.escape(resolved.cue.id)}"]`);
    active?.classList.add('is-active-cue');
  }

  const max = document.documentElement.scrollHeight - window.innerHeight;
  const readPercent = max > 0
    ? Math.min(100, Math.max(0, (window.scrollY / max) * 100))
    : 0;
  const index = state.manifest.entries.findIndex((entry) => entry.id === state.entry.id);
  const overall = ((index + readPercent / 100) / state.manifest.entries.length) * 100;

  els.progressBar.style.setProperty('--progress', `${overall}%`);
  els.progressText.textContent = `Entry ${index + 1} of ${state.manifest.entries.length} · ${Math.round(readPercent)}% read`;
  els.progress.setAttribute('aria-valuenow', String(Math.round(overall)));

  const seed = [...state.entry.id].reduce((total, character) => total + character.charCodeAt(0), 0);
  els.humPath.setAttribute('d', humPath({
    width: 800,
    height: 120,
    progress: readPercent / 100,
    energy: Math.min(1, state.entry.words / 900),
    seed
  }));

  if (
    !store.getState().completedEntries.includes(state.entry.id) &&
    window.scrollY > 240 &&
    window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4
  ) {
    store.completeEntry(state.entry.id);
    updateRail();
    els.completeStatus.textContent = 'Chapter marked complete.';
  }
  syncCompleteButton();
}

function setLineMode(next) {
  state.lineMode = next;
  document.body.dataset.lineMode = next ? 'true' : 'false';
  els.lineBtn.setAttribute('aria-pressed', String(next));
  store.setPref('lineMode', next);
  renderProse();
  updateVisual();
}

function setGuide(open) {
  if (isNarrow()) {
    document.body.classList.toggle('guide-open', open);
    document.body.classList.remove('guide-closed');
  } else {
    document.body.classList.toggle('guide-closed', !open);
    document.body.classList.remove('guide-open');
  }
  els.guideBtn.setAttribute('aria-pressed', String(open));
}

function updateGuideState() {
  const open = isNarrow()
    ? document.body.classList.contains('guide-open')
    : !document.body.classList.contains('guide-closed');
  els.guideBtn.setAttribute('aria-pressed', String(open));
}

async function loadEntry(id, options = {}) {
  if (state.entry && state.entry.id !== id) closeEditor();
  const entry = await fetchJson(`/api/walkthrough/${encodeURIComponent(id)}`);
  state.entry = entry;
  state.units = buildUnits(entry.text);
  store.setCurrentEntry(entry.id);

  els.scene.dataset.scene = entry.scene;
  const bgKey = entry.id === 'prologue' ? 'prologue' : BACKGROUND_KEYS[entry.scene] || 'generic-background';
  els.sceneBg.src = `/novel/assets/backgrounds/${bgKey}.svg`;
  els.sceneBg.dataset.key = bgKey;
  els.scene.classList.add('has-bg');
  els.title.textContent = displayTitle(entry);
  els.chapterLabel.textContent = `Chapter ${entry.number} · ${entry.words} words`;
  els.sceneLabel.textContent = `Scene ${entry.scene}`;

  renderProse();
  renderGuide();
  updateRail();
  window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
  updateVisual();

  if (options.focus !== false) {
    els.title.focus({ preventScroll: true });
  }
}

function navigate(delta) {
  const index = state.manifest.entries.findIndex((entry) => entry.id === state.entry?.id);
  const next = state.manifest.entries[index + delta];
  if (next) loadEntry(next.id);
}

function syncCompleteButton() {
  const button = document.querySelector('[data-action="complete"]');
  if (!button) return;
  const completed = Boolean(state.entry && store.getState().completedEntries.includes(state.entry.id));
  button.textContent = completed ? 'Completed' : 'Mark complete';
  button.disabled = completed;
}

function markComplete() {
  if (!state.entry) return;
  store.completeEntry(state.entry.id);
  updateRail();
  syncCompleteButton();
  els.completeStatus.textContent = 'Chapter marked complete.';
}

async function openEditor(lesson) {
  if (!state.entry) return;
  els.editorPanel.hidden = false;
  document.body.classList.add('editor-open');

  if (!state.editorPromise) {
    state.editorPromise = import('/walkthrough/dist/editor.js');
  }

  try {
    const editor = await state.editorPromise;
    const mounted = editor.init(lesson ? { lesson } : undefined);
    requestAnimationFrame(() => mounted?.editorView?.focus());
  } catch (error) {
    els.completeStatus.textContent = `Code studio failed to load: ${error.message}`;
  }
}

function closeEditor() {
  els.editorPanel.hidden = true;
  document.body.classList.remove('editor-open');
}

function bindEvents() {
  els.lineBtn.addEventListener('click', () => setLineMode(!state.lineMode));
  els.guideBtn.addEventListener('click', () => {
    if (isNarrow()) {
      setGuide(!document.body.classList.contains('guide-open'));
    } else {
      setGuide(document.body.classList.contains('guide-closed'));
    }
  });
  els.guideClose.addEventListener('click', () => setGuide(false));
  els.prev.addEventListener('click', () => navigate(-1));
  els.next.addEventListener('click', () => navigate(1));
  els.complete.addEventListener('click', markComplete);
  els.editorClose.addEventListener('click', closeEditor);

  window.addEventListener('scroll', () => {
    if (state.frame) return;
    state.frame = requestAnimationFrame(() => {
      state.frame = 0;
      updateVisual();
    });
  }, { passive: true });

  window.addEventListener('resize', () => {
    updateGuideState();
    updateVisual();
  });

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !els.editorPanel.hidden) closeEditor();
  });
}

function showFatal(error) {
  els.title.textContent = 'Walkthrough unavailable';
  els.chapterLabel.textContent = 'The content service did not respond';
  els.prose.replaceChildren();
  const paragraph = document.createElement('p');
  paragraph.textContent = String(error?.message || error);
  els.prose.append(paragraph);
}

async function init() {
  bindEvents();
  updateGuideState();

  try {
    const [manifest, beats, lessonsResponse] = await Promise.all([
      fetchJson('/api/walkthrough'),
      fetchJson('/api/walkthrough/beats'),
      fetchJson('/api/walkthrough/lessons')
    ]);
    state.manifest = manifest;
    state.beats = beats;
    state.lessons = lessonsResponse.lessons || [];
    state.lessonById = new Map(state.lessons.map((lesson) => [lesson.id, lesson]));
    renderRail();

    const saved = store.getState().currentEntryId;
    const start = manifest.entries.some((entry) => entry.id === saved)
      ? saved
      : manifest.entries[0].id;

    await loadEntry(start, { focus: false });
  } catch (error) {
    showFatal(error);
  }
}

init();
