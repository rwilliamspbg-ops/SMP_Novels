/**
 * Unified novel renderer: one shell for title, play, and Ledger of Gaps views.
 * All narrative text is inserted as textContent; generated SVG art and static
 * markup use innerHTML. The terminal is a scene panel, not a separate mode.
 */

import { getEntry, isEndingEntry, summarizeRun } from './state.js';
import {
  proceduralBackground,
  proceduralPortrait
} from './art.js';
import { checkFramePool, FRAME_POOL_BEAT, framePoolScaffold } from './terminal.js';
import { createReadView, updateReadView } from './read-view.js';

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function append(parent, ...nodes) {
  for (const node of nodes) if (node) parent.append(node);
}

function button(label, action, className = 'novel-btn', dataset = {}) {
  const node = el('button', className, label);
  node.type = 'button';
  node.dataset.action = action;
  Object.assign(node.dataset, dataset);
  return node;
}

function clear(node) {
  while (node.firstChild) node.removeChild(node.firstChild);
}

function characterFromRef(ref) {
  const name = String(ref || '').split('/').pop().replace(/\.svg$/i, '') || 'neutral-witness';
  if (name.includes('elias')) return 'elias';
  if (name.includes('priya')) return 'priya';
  if (name.includes('marcus')) return 'marcus';
  if (name.includes('thorne')) return 'thorne';
  if (name.includes('echo')) return 'echo';
  return 'neutral-witness';
}

function sceneAlt(scene) {
  return scene?.alt || `${scene?.title || 'The Brass Protocol'} — ${scene?.sceneLabel || 'scene'}`;
}

function paragraphs(text) {
  return String(text || '')
    .split(/\n{2,}/)
    .map((part) => part.replace(/\s+/g, ' ').trim().replace(/--/g, '—'))
    .filter(Boolean)
    .map((part) => el('p', 'novel-paragraph', part));
}

/**
 * Conditional weave rules shown before the ledger body text.
 *
 * Rule shape: { when: { choice } | { vote, option? }, text | paragraphs[] }
 * A rule also works without the `when` wrapper ({ choice | vote, text }).
 * A rule with no condition at all is unconditional; a condition carrying an
 * unrecognized key never matches (fail closed).
 */
function hasOwn(object, key) {
  return Object.prototype.hasOwnProperty.call(object, key);
}

function weaveCondition(rule) {
  if (hasOwn(rule, 'when')) return rule.when ?? {};
  if (hasOwn(rule, 'choice') || hasOwn(rule, 'vote')) return rule;
  return {};
}

function evaluatesWeaveCondition(condition, run) {
  if (!condition || typeof condition !== 'object') return true;

  const hasChoice = hasOwn(condition, 'choice');
  const hasVote = hasOwn(condition, 'vote');
  if (!hasChoice && !hasVote) return Object.keys(condition).length === 0;

  if (hasChoice) {
    const log = Array.isArray(run?.log) ? run.log : [];
    return log.some((record) => record?.choiceId === condition.choice);
  }

  const vote = run?.votes?.[condition.vote];
  if (!vote) return false;
  if (condition.option === undefined || condition.option === null) return true;
  return Number(vote.option) === Number(condition.option);
}

function weaveParagraphs(rule) {
  const text = Array.isArray(rule.paragraphs)
    ? rule.paragraphs.map((part) => String(part ?? '')).filter((part) => part.trim()).join('\n\n')
    : rule.text ?? rule.body ?? rule.prose;
  if (typeof text !== 'string' || !text.trim()) return [];
  return paragraphs(text).map((node) => {
    node.classList.add('novel-ledger-weave');
    return node;
  });
}

function matchingWeaveParagraphs(weave, run) {
  if (!Array.isArray(weave)) return [];
  const nodes = [];
  for (const rule of weave) {
    if (!rule || typeof rule !== 'object') continue;
    if (!evaluatesWeaveCondition(weaveCondition(rule), run)) continue;
    nodes.push(...weaveParagraphs(rule));
  }
  return nodes;
}

function mountArt(container, scene, kind) {
  const isPortrait = kind === 'portrait';
  const src = isPortrait ? scene.art?.portrait : scene.art?.background;
  const fallback = () => isPortrait
    ? proceduralPortrait(scene.id, characterFromRef(scene.art?.portrait))
    : proceduralBackground(scene.id, scene.sceneFamily);

  if (!src) {
    container.innerHTML = fallback();
    return;
  }

  // The deterministic fallback is already the container's base; a loaded art
  // file paints over it, and an error removes only the image.
  const image = document.createElement('img');
  image.className = isPortrait ? 'novel-portrait-img' : 'novel-bg-img';
  image.alt = isPortrait ? '' : (scene.alt || 'Scene background');
  image.loading = 'eager';
  image.decoding = 'async';
  image.addEventListener('error', () => image.remove(), { once: true });
  image.src = src;
  container.append(image);
}

function buildStage(scene) {
  const stage = el('div', 'novel-stage');
  stage.setAttribute('role', 'img');
  stage.setAttribute('aria-label', sceneAlt(scene));

  const background = el('div', 'novel-bg');
  background.innerHTML = proceduralBackground(scene.id, scene.sceneFamily);
  mountArt(background, scene, 'background');

  const gears = el('div', 'novel-layer novel-layer--gears');
  gears.setAttribute('aria-hidden', 'true');
  const steam = el('div', 'novel-layer novel-layer--steam');
  steam.setAttribute('aria-hidden', 'true');
  const rain = el('div', 'novel-layer novel-layer--rain');
  rain.setAttribute('aria-hidden', 'true');
  background.append(gears, steam, rain);

  const portrait = el('div', 'novel-portrait');
  portrait.innerHTML = proceduralPortrait(scene.id, characterFromRef(scene.art?.portrait));
  mountArt(portrait, scene, 'portrait');

  stage.append(background, portrait);
  return stage;
}

function buildTopbar(entry, run, content) {
  const topbar = el('header', 'novel-topbar');

  const titleWrap = el('div', 'novel-topbar-title');
  const chapterLabel = entry.number === 'Prologue' ? 'Prologue' : `Chapter ${entry.number}`;
  append(
    titleWrap,
    el('p', 'novel-eyebrow', `${chapterLabel} · ${entry.sceneFamily || 'F1'}`),
    el('h2', 'novel-topbar-heading', entry.title)
  );

  const controls = el('div', 'novel-topbar-controls');
  controls.setAttribute('role', 'group');
  controls.setAttribute('aria-label', 'Novel controls');
  append(
    controls,
    button('Journal', 'journal', 'novel-btn novel-btn--small'),
    button('Codex', 'codex', 'novel-btn novel-btn--small'),
    button('Chapter map', 'map', 'novel-btn novel-btn--small'),
    button('Save', 'save', 'novel-btn novel-btn--small'),
    button('Settings', 'settings', 'novel-btn novel-btn--small'),
    button('Audio off', 'toggle-audio', 'novel-btn novel-btn--small', { audioLabel: 'true' }),
    button('Help', 'help', 'novel-btn novel-btn--small'),
    button('Restart', 'restart', 'novel-btn novel-btn--small novel-btn--danger')
  );

  const sync = el('span', 'novel-sync-label', 'Local save');
  sync.dataset.syncLabel = 'true';
  controls.append(sync);

  topbar.append(titleWrap, controls);
  return topbar;
}

function buildVoteBanner(run) {
  const proposalId = Object.keys(run.votes || {})[0];
  if (!proposalId) return null;
  const vote = run.votes[proposalId];
  const banner = el('div', 'novel-vote-banner');
  banner.setAttribute('role', 'status');
  append(
    banner,
    el('p', 'novel-eyebrow', 'Vote recorded'),
    el('h3', 'novel-vote-title', proposalId),
    el('p', 'novel-vote-option', vote?.label || 'Your selection')
  );
  return banner;
}

function buildChoices(entry, run) {
  const wrap = el('div', 'novel-choices');
  wrap.setAttribute('aria-label', 'Choose an action');

  if (entry.vote) {
    const prompt = el('div', 'novel-vote-prompt');
    append(
      prompt,
      el('p', 'novel-eyebrow', 'Governance vote'),
      el('h3', 'novel-vote-title', entry.vote.proposalId || 'Proposal'),
      el('p', 'novel-vote-description', entry.vote.description || 'Choose an option below. Your vote is recorded with the choice.')
    );
    wrap.append(prompt);
  }

  if (!entry.choices.length) {
    if (entry.continueTo) {
      wrap.append(button('Continue', 'continue', 'novel-btn novel-btn--primary'));
    } else {
      wrap.append(el('p', 'novel-empty', 'This scene is complete. Open the chapter map or start again.'));
    }
    return wrap;
  }

  for (const choice of entry.choices) {
    const card = el('button', 'novel-choice');
    card.type = 'button';
    card.dataset.action = 'choice';
    card.dataset.choiceId = choice.id;
    if (choice.voteOption !== null && choice.voteOption !== undefined) {
      card.dataset.voteOption = String(choice.voteOption);
    }
    append(card, el('span', 'novel-choice-label', choice.text));
    if (choice.link) {
      append(card, el('span', 'novel-choice-note', 'Prototype handoff'));
    }
    if (choice.voteOption !== null && choice.voteOption !== undefined) {
      append(card, el('span', 'novel-choice-meta', `Vote option ${choice.voteOption}`));
    }
    wrap.append(card);
  }

  return wrap;
}

function buildTerminal(entry, run, content, onAction) {
  const mount = el('div', 'novel-terminal-mount');
  const beatId = entry.codeBeat;
  if (!beatId) return mount;

  const status = run.codeBeats?.[beatId]?.status;
  if (status === 'completed') {
    const complete = el('div', 'novel-code-complete');
    complete.setAttribute('role', 'status');
    append(complete, el('p', 'novel-eyebrow', 'Aegis terminal'), el('p', null, `${beatId} · completed`));
    mount.append(complete);
    return mount;
  }

  const beat = (content?.meta?.codeBeats || []).find((candidate) => candidate.id === beatId);
  const terminal = el('div', 'novel-terminal');
  terminal.setAttribute('aria-label', `Diegetic Aegis terminal: ${beatId}`);

  const header = el('div', 'novel-terminal-header');
  append(
    header,
    el('p', 'novel-eyebrow', 'Aegis terminal · in-world'),
    el('h3', 'novel-terminal-title', beat?.title || 'FramePool: zero-copy buffer reuse')
  );
  terminal.append(header);
  terminal.append(el('p', 'novel-terminal-description', beat?.description || 'Implement acquire/release so a released buffer can be reused without handing the same buffer to two borrowers.'));

  const label = el('label', 'novel-terminal-label', 'FramePool implementation');
  const textarea = el('textarea', 'novel-code-editor');
  textarea.value = framePoolScaffold();
  textarea.style.color = '#f2fffb';
  textarea.style.backgroundColor = '#030607';
  textarea.caretColor = '#63e0d0';
  textarea.spellcheck = false;
  textarea.setAttribute('spellcheck', 'false');
  textarea.rows = 12;
  textarea.setAttribute('aria-describedby', 'terminal-hint terminal-status');
  label.append(textarea);
  terminal.append(label);

  const hint = el('p', 'novel-terminal-hint', 'Hint: keep a free list, pop for acquire, push only when the frame is no longer checked out, ignore frames of the wrong size, and ignore a release for a frame you did not check out.');
  hint.id = 'terminal-hint';
  terminal.append(hint);

  const actions = el('div', 'novel-terminal-actions');
  const runButton = button('Run diagnostic', 'run-code', 'novel-btn novel-btn--primary', { beatId });
  const resetButton = button('Reset', 'reset-code', 'novel-btn', { beatId });
  append(terminal, actions);
  actions.append(runButton, resetButton);

  const statusNode = el('p', 'novel-code-status', 'The diagnostic has not run yet.');
  statusNode.id = 'terminal-status';
  statusNode.setAttribute('role', 'status');
  statusNode.setAttribute('aria-live', 'polite');
  statusNode.dataset.codeStatus = beatId;
  terminal.append(statusNode);

  terminal.append(el('p', 'novel-terminal-note', 'Runs in this tab only. Nothing is sent to a server.'));

  runButton.addEventListener('click', () => {
    const result = checkFramePool(textarea.value);
    statusNode.textContent = result.message;
    statusNode.dataset.state = result.ok ? 'complete' : 'error';
    if (result.ok) onAction('code-status', { beatId, status: 'completed' });
  });

  resetButton.addEventListener('click', () => {
    textarea.value = framePoolScaffold();
    statusNode.textContent = 'The diagnostic has not run yet.';
    statusNode.dataset.state = 'idle';
    textarea.focus();
  });

  mount.append(terminal);
  return mount;
}

function buildText(entry, run, content, onAction) {
  const reading = el('section', 'novel-reading');
  reading.setAttribute('aria-labelledby', 'novel-scene-heading');

  const heading = el('h3', 'novel-scene-heading', entry.sceneLabel || `Scene ${entry.number}`);
  heading.id = 'novel-scene-heading';
  heading.tabIndex = -1;

  const text = el('div', 'novel-text');
  text.dataset.speed = 'instant';
  append(text, ...paragraphs(entry.text));

  const transcript = el('details', 'novel-transcript');
  const transcriptSummary = el('summary', null, 'Full transcript');
  append(transcript, transcriptSummary, ...paragraphs(entry.text));

  const voteBanner = buildVoteBanner(run);

  append(reading, heading, text, transcript, voteBanner, buildTerminal(entry, run, content, onAction), buildChoices(entry, run));
  return reading;
}

export class Renderer {
  constructor({ root, onAction, ui = null }) {
    this.root = root;
    this.onAction = onAction;
    this.ui = ui;
    this.content = null;
    this.run = null;
    this.views = {};
    this.buildViews();
  }

  buildViews() {
    this.titleView = el('section', 'novel-view novel-view--title');
    this.titleView.id = 'novel-title-view';
    this.titleView.dataset.view = 'title';

    this.playView = el('section', 'novel-view novel-view--play');
    this.playView.id = 'novel-play-view';
    this.playView.dataset.view = 'play';

    this.ledgerView = el('section', 'novel-view novel-view--ledger');
    this.ledgerView.id = 'novel-ledger-view';
    this.ledgerView.dataset.view = 'ledger';

    this.readView = el('section', 'novel-view novel-view--read');
    this.readView.id = 'novel-read-view';
    this.readView.dataset.view = 'read';

    for (const view of [this.titleView, this.playView, this.ledgerView, this.readView]) {
      view.hidden = true;
      this.root.append(view);
    }
    this.showTitle();
  }

  setContent(content) {
    this.content = content;
    this.run = null;
  }

  setStatus(text) {
    const status = this.root.querySelector('[data-status]');
    if (status) status.textContent = text || 'Content unavailable';
  }

  setSyncLabel(text) {
    const label = this.root.querySelector('[data-sync-label]');
    if (label) label.textContent = text || 'Local save';
  }

  setAudioLabel(text) {
    const label = this.root.querySelector('[data-audio-label]');
    if (label) label.textContent = text || 'Audio off';
  }

  setExportStatus(text) {
    const status = this.root.querySelector('[data-export-status]');
    if (status) status.textContent = text || 'Export downloads a JSON run summary.';
  }

  updateCodeStatus(beatId, status) {
    const node = this.root.querySelector(`[data-code-status="${CSS.escape(beatId)}"]`);
    if (!node) return;
    node.textContent = status === 'completed' ? 'Challenge complete' : 'Diagnostic failed';
    node.dataset.state = status === 'completed' ? 'complete' : status;
  }

  applySettings(values) {
    const playView = this.playView;
    if (!playView || playView.hidden) return;
    const captions = playView.querySelector('.novel-transcript');
    if (captions) captions.hidden = values.captions === false;
    const text = playView.querySelector('.novel-text');
    if (text) text.dataset.speed = values.textSpeed || 'instant';
    const audio = playView.querySelector('[data-audio-label]');
    if (audio) audio.textContent = values.audioEnabled ? 'Audio on' : 'Audio off';
  }

  hideAll() {
    for (const view of [this.titleView, this.playView, this.ledgerView, this.readView]) view.hidden = true;
  }

  showTitle({ hasSave = false } = {}) {
    this.hideAll();
    this.run = null;
    this.titleView.hidden = false;
    clear(this.titleView);

    const hero = this.content?.entries?.find((entry) => entry.art?.background) || this.content?.entries?.[0];
    const heroArt = el('div', 'novel-title-art');
    if (hero) {
      heroArt.innerHTML = proceduralBackground(hero.id, hero.sceneFamily);
      mountArt(heroArt, hero, 'background');
    } else {
      heroArt.innerHTML = proceduralBackground('title', 'F1');
    }

    const frame = el('div', 'novel-title-frame');
    const actions = el('div', 'novel-title-actions');
    append(
      actions,
      button(hasSave ? 'Continue saved run' : 'Begin the full story', hasSave ? 'continue-run' : 'begin', 'novel-btn novel-btn--primary'),
      button('Read the full 40 chapters', 'read-manuscript', 'novel-btn'),
      button('How to play', 'help', 'novel-btn')
    );

    const meta = el('dl', 'novel-title-meta');
    const entryCount = this.content?.entries?.length || 0;
    const choiceCount = this.content?.entries?.reduce((total, entry) => total + entry.choices.length, 0) || 0;
    const endingIds = Object.keys(this.content?.endings || {}).join('/') || '4/5';
    const rows = [
      ['Scope', 'Prologue + ch1–38/epilogue + Simulation ch7–20'],
      ['Full text', '40 chapters · 19,818 words'],
      ['Content', `${entryCount} entries · ${choiceCount} choices · endings ${endingIds}`],
      ['Checks', 'FramePool · G-2029-047/051 · save/load/export'],
      ['Audio', 'Off by default · optional in-world ambience']
    ];
    for (const [label, value] of rows) {
      const wrapper = el('div', 'novel-title-meta-row');
      wrapper.append(el('dt', null, label), el('dd', null, value));
      meta.append(wrapper);
    }

    const status = el('p', 'novel-status', 'Loading content…');
    status.dataset.status = 'true';
    append(this.titleView, heroArt, frame, status);

    const titleFrame = frame;
    append(
      titleFrame,
      el('p', 'novel-eyebrow', 'Interactive novel · a techno thriller'),
      el('h1', 'novel-title', 'The Brass Protocol'),
      el('p', 'novel-subtitle', 'You are a protocol engineer and witness inside the Aegis Core. Brass machinery, steam, quantum memory, and a machine that remembers. Read the scene, choose the action, and let the ledger remember.'),
      actions,
      meta,
      el('p', 'novel-title-note', 'Local-first saves · audio off until you choose it · the code diagnostic runs in your browser only.')
    );

    const statusLine = this.titleView.querySelector('[data-status]');
    if (statusLine) statusLine.textContent = 'Content ready · local save';

    const primary = this.titleView.querySelector('[data-action="begin"], [data-action="continue-run"]');
    if (primary) primary.focus({ preventScroll: true });
    this.titleView.classList.remove('is-entering');
    void this.titleView.offsetWidth;
    this.titleView.classList.add('is-entering');
  }

  showRead({ manuscript, state } = {}) {
    if (!manuscript) return;
    this.hideAll();
    this.readManuscript = manuscript;
    this.readState = state;
    this.readView.hidden = false;
    clear(this.readView);
    this.readView.append(createReadView(manuscript, state, this.onAction));
    window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
    this.readView.querySelector('#read-heading')?.focus({ preventScroll: true });
  }

  renderReadChapter(manuscript, state) {
    if (!manuscript || !state) return;
    this.readManuscript = manuscript;
    this.readState = state;
    if (this.readView.hidden) return;
    updateReadView(this.readView, manuscript, state, this.onAction);
    window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
    this.readView.querySelector('#read-heading')?.focus({ preventScroll: true });
  }

  showPlay({ scene, run } = {}) {
    if (!scene || !this.content) return this.showTitle();
    if (isEndingEntry(this.content, scene.id) || run?.ending) {
      return this.showLedger({ run, scene });
    }

    this.hideAll();
    this.run = run;
    this.currentSceneId = scene.id;
    this.playView.hidden = false;
    clear(this.playView);

    append(this.playView, buildTopbar(scene, run, this.content), buildStage(scene), buildText(scene, run, this.content, this.onAction));
    window.scrollTo({ top: 0, left: 0, behavior: 'auto' });

    this.playView.classList.remove('is-entering');
    void this.playView.offsetWidth;
    this.playView.classList.add('is-entering');

    const heading = this.playView.querySelector('#novel-scene-heading');
    heading?.focus({ preventScroll: true });
  }

  showLedger({ run, scene } = {}) {
    if (!this.content) return this.showTitle();
    const current = getEntry(this.content, run?.currentEntry) || scene;
    const endingSource = run?.ending != null ? this.content.endings?.[run.ending] : null;
    const ending = endingSource
      ? { id: run.ending, entry: endingSource.entry, title: endingSource.title || `Ending ${run.ending}` }
      : { id: run?.ending ?? '?', entry: current?.id, title: run?.ending ? `Ending ${run.ending}` : 'Ledger of Gaps' };
    const summary = summarizeRun(this.content, run);

    this.hideAll();
    this.run = run;
    this.ledgerView.hidden = false;
    clear(this.ledgerView);

    const stage = buildStage(current);
    const frame = el('div', 'novel-ledger-frame');

    const title = el('p', 'novel-eyebrow', `Ledger of Gaps · Ending ${ending.id}`);
    const heading = el('h2', 'novel-ledger-title', ending.title);

    const story = el('div', 'novel-ledger-story');
    append(story, ...matchingWeaveParagraphs(current?.weave, run), ...paragraphs(current?.text));

    const record = el('aside', 'novel-ledger-record');
    record.setAttribute('aria-labelledby', 'novel-record-heading');
    const recordHeading = el('h3', 'novel-record-heading', 'Your record');
    recordHeading.id = 'novel-record-heading';
    append(record, recordHeading);

    const dl = el('dl', 'novel-record-list');
    const rows = [
      ['Ending', ending.title],
      ['Entries visited', String(summary.entriesVisited)],
      ['Choices made', String(summary.choicesMade)],
      ['Flags set', String(summary.flags)],
      ['Vote', run?.votes ? Object.entries(run.votes).map(([id, vote]) => `${id}: ${vote.label}`).join(' · ') || 'None' : 'None'],
      ['Code beats', Object.entries(run?.codeBeats || {}).map(([id, beat]) => `${id}: ${beat.status}`).join(' · ') || 'None']
    ];
    for (const [label, value] of rows) {
      const row = el('div', 'novel-record-row');
      row.append(el('dt', null, label), el('dd', null, value));
      dl.append(row);
    }
    record.append(dl);

    const chapters = el('div', 'novel-record-chapters');
    chapters.append(el('h4', null, 'Chapter status'));
    const list = el('ul', 'novel-record-list');
    for (const chapter of summary.chapters) {
      const item = el('li');
      item.className = `novel-record-item is-${chapter.status}`;
      item.textContent = `Chapter ${chapter.number} · ${chapter.title} — ${chapter.status}`;
      list.append(item);
    }
    record.append(list);

    const actions = el('div', 'novel-ledger-actions');
    append(
      actions,
      button('Play again', 'restart', 'novel-btn novel-btn--primary'),
      button('Journal', 'journal', 'novel-btn'),
      button('Codex', 'codex', 'novel-btn'),
      button('Chapter map', 'map', 'novel-btn'),
      button('Save / load', 'save', 'novel-btn'),
      button('Export run', 'export-summary', 'novel-btn')
    );

    const exportStatus = el('p', 'novel-export-status', 'Export downloads a JSON run summary.');
    exportStatus.dataset.exportStatus = 'true';

    append(frame, title, heading, story, record, actions, exportStatus);
    append(this.ledgerView, stage, frame);
    window.scrollTo({ top: 0, left: 0, behavior: 'auto' });

    this.ledgerView.classList.remove('is-entering');
    void this.ledgerView.offsetWidth;
    this.ledgerView.classList.add('is-entering');

    heading.focus({ preventScroll: true });
  }

  showError(message) {
    this.hideAll();
    const view = el('section', 'novel-view novel-view--error');
    view.id = 'novel-error-view';
    view.dataset.view = 'error';
    view.append(
      el('p', 'novel-eyebrow', 'The Brass Protocol'),
      el('h1', 'novel-error-title', 'Content unavailable'),
      el('p', 'novel-error-copy', message || 'The novel content could not be loaded. Check that the content files are served, then reload.'),
      button('Reload', 'reload', 'novel-btn novel-btn--primary')
    );
    this.root.append(view);
    const reload = view.querySelector('[data-action="reload"]');
    reload?.focus({ preventScroll: true });
  }
}