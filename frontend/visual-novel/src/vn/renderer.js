/**
 * Renderer for the Visual Novel pilot: title, play, and Ledger of Gaps views.
 * All narrative text is inserted as textContent; only generated SVG art and
 * trusted static markup use innerHTML. The UI module owns modal dialogs.
 */

import {
  chapterStatuses,
  getChapter,
  getScene,
  isEndingScene,
  summarizeRun
} from './resolve.js';
import {
  assetCandidates,
  backgroundSVG,
  portraitKeyFromRef as portraitKeyFromRefArt,
  portraitSVG
} from './art.js';
import { mountCodeChallenge } from './code-challenge.js';

const ASSET_BASE = () => new URL('./', document.baseURI);

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function button(label, action, className = 'vn-btn', extra = {}) {
  const node = el('button', className, label);
  node.type = 'button';
  node.dataset.action = action;
  Object.assign(node.dataset, extra);
  return node;
}

function clear(node) {
  while (node.firstChild) node.removeChild(node.firstChild);
}

function artImage(kind, ref, content) {
  const candidates = assetCandidates(ASSET_BASE().href, kind, ref);
  if (!candidates.length) return null;
  const image = document.createElement('img');
  image.className = `vn-art-img vn-art-img--${kind}`;
  image.alt = kind === 'portrait' ? 'Character portrait' : 'Scene background';
  image.loading = 'lazy';
  image.decoding = 'async';
  image.addEventListener('error', () => image.remove(), { once: true });
  image.src = candidates[0];
  return image;
}

function stageArt(scene, content, chapter) {
  const wrap = el('div', 'vn-stage');
  const bg = el('div', 'vn-art vn-art--bg');
  bg.innerHTML = backgroundSVG(scene.background || '', scene.chapter || chapter || 1);
  const bgImage = artImage('background', scene.background, content);
  if (bgImage) bg.append(bgImage);
  wrap.append(bg);

  const portrait = el('div', 'vn-art vn-art--portrait');
  const key = portraitKeyFromRefArt(scene.portrait, content) || 'echo';
  portrait.innerHTML = portraitSVG(key, scene.alt || key);
  const portraitImage = artImage('portrait', scene.portrait, content);
  if (portraitImage) portrait.append(portraitImage);
  wrap.append(portrait);
  return wrap;
}

export class Renderer {
  constructor(options = {}) {
    this.root = options.root || document.getElementById('vn-root');
    this.content = options.content;
    this.onAction = options.onAction || (() => {});
    this.ui = options.ui;
    this.currentSceneId = null;
    this.currentRun = null;
    this.codeController = null;
    this.views = {};
    this.buildViews();
  }

  buildViews() {
    this.titleView = el('section', 'vn-view vn-view--title');
    this.titleView.id = 'vn-title-view';
    this.playView = el('section', 'vn-view vn-view--play');
    this.playView.id = 'vn-play-view';
    this.ledgerView = el('section', 'vn-view vn-view--ledger');
    this.ledgerView.id = 'vn-ledger-view';
    for (const view of [this.titleView, this.playView, this.ledgerView]) {
      view.hidden = true;
      this.root.append(view);
    }
    this.showTitle();
  }

  setContent(content) {
    this.content = content;
    this.currentRun = null;
    this.currentSceneId = null;
  }

  setSyncLabel(text) {
    const label = document.querySelector('[data-sync-label]');
    if (label) label.textContent = text || 'Sync off';
  }

  setAudioLabel(text) {
    const label = document.querySelector('[data-audio-label]');
    if (label) label.textContent = text || 'Audio off';
  }

  setExportStatus(text) {
    const status = document.querySelector('.vn-export-status');
    if (status) status.textContent = text || 'Export downloads a JSON summary of this run.';
  }

  showTitle({ hasSave = false } = {}) {
    this.hideAll();
    const view = this.titleView;
    clear(view);
    const frame = el('div', 'vn-title-frame');
    const eyebrow = el('p', 'vn-eyebrow', 'Interactive narrative · pilot');
    const title = el('h1', 'vn-title', this.content?.manifest?.title || 'The Brass Protocol');
    const subtitle = el('p', 'vn-title-subtitle', this.content?.manifest?.subtitle || 'A steampunk techno visual novel in five chapters.');
    const blurb = el('p', 'vn-title-blurb', 'A memory leak, a quorum vote, and a ledger of what was traded for speed. A short, playable pilot with a browser-side engineering challenge and a governance decision.');
    frame.append(eyebrow, title, subtitle, blurb);

    const actions = el('div', 'vn-title-actions');
    actions.append(
      button(hasSave ? 'Continue saved run' : 'Begin the pilot', hasSave ? 'continue-run' : 'begin', 'vn-btn vn-btn-primary vn-btn-large'),
      button('How to play', 'help', 'vn-btn'),
      button('Settings', 'settings', 'vn-btn'),
      button('Journal', 'journal', 'vn-btn'),
      button('Codex', 'codex', 'vn-btn'),
      button('Chapter map', 'map', 'vn-btn')
    );
    frame.append(actions);

    const meta = el('p', 'vn-title-meta', 'Chapters 1–5 · local-first saves · no server-side code execution · audio off by default');
    frame.append(meta);
    view.append(frame);
    view.hidden = false;
    const start = view.querySelector('[data-action="begin"], [data-action="continue-run"]');
    if (start) start.focus({ preventScroll: true });
  }

  showPlay({ scene, run, pendingVote = null, codeStatus = null } = {}) {
    if (!scene) return this.showTitle();
    this.hideAll();
    this.currentSceneId = scene.id;
    this.currentRun = run;
    const view = this.playView;
    view.hidden = false;
    clear(view);

    const topbar = el('div', 'vn-topbar');
    const chapter = getChapter(this.content, scene.chapter);
    const titleWrap = el('div', 'vn-topbar-title');
    titleWrap.append(el('p', 'vn-eyebrow', `Chapter ${scene.chapter || chapter?.number || '?'}`));
    titleWrap.append(el('h2', 'vn-topbar-heading', chapter?.title || `Chapter ${scene.chapter || '?'}`));
    const controls = el('div', 'vn-topbar-controls');
    controls.append(
      button('Journal', 'journal', 'vn-btn vn-btn-small'),
      button('Codex', 'codex', 'vn-btn vn-btn-small'),
      button('Map', 'map', 'vn-btn vn-btn-small'),
      button('Save', 'save', 'vn-btn vn-btn-small'),
      button('Settings', 'settings', 'vn-btn vn-btn-small'),
      button('Audio off', 'toggle-audio', 'vn-btn vn-btn-small', { audioLabel: 'true' }),
      button('Help', 'help', 'vn-btn vn-btn-small'),
      button('Restart', 'restart', 'vn-btn vn-btn-small vn-btn-danger')
    );
    const sync = el('span', 'vn-sync-label', 'Sync off');
    sync.dataset.syncLabel = 'true';
    controls.append(sync);
    topbar.append(titleWrap, controls);
    view.append(topbar);

    view.append(stageArt(scene, this.content, scene.chapter));

    const reading = el('div', 'vn-reading');
    const heading = el('h2', 'vn-scene-heading', scene.scene || `Scene ${scene.chapter}`);
    heading.id = 'vn-play-heading';
    heading.tabIndex = -1;
    const textNode = el('div', 'vn-text', scene.text || '');
    const captions = el('div', 'vn-captions', scene.text || '');
    reading.append(heading, textNode, captions);
    view.append(reading);

    const codeMount = el('div', 'vn-code-mount');
    view.append(codeMount);

    if (pendingVote) {
      const banner = el('div', 'vn-vote-banner');
      banner.append(el('p', 'vn-eyebrow', 'Vote recorded'));
      banner.append(el('h3', 'vn-vote-title', pendingVote.proposalId || 'Governance vote'));
      banner.append(el('p', 'vn-vote-option', pendingVote.label || 'Your selection'));
      view.append(banner);
    }

    if (isEndingScene(scene, chapter) || run?.ending != null) {
      return this.showLedger({ run, scene });
    }

    const choices = el('div', 'vn-choices');
    if (scene.vote) {
      const prompt = el('div', 'vn-vote-prompt');
      prompt.append(el('p', 'vn-eyebrow', 'Governance vote'));
      prompt.append(el('h3', 'vn-vote-title', scene.vote.proposalId || 'Proposal'));
      prompt.append(el('p', null, scene.vote.description || 'Choose an option below. Your vote is recorded with the choice.'));
      choices.append(prompt);
    }
    if (!scene.choices.length) {
      choices.append(el('p', 'vn-empty', 'The scene ends here. Open the chapter map or restart to continue.'));
    }
    for (const choice of scene.choices) {
      const card = el('button', 'vn-choice');
      card.type = 'button';
      card.dataset.action = 'choice';
      card.dataset.choiceId = choice.id;
      const label = el('span', 'vn-choice-text', choice.text);
      const meta = el('span', 'vn-choice-meta', choice.voteOption !== null && choice.voteOption !== undefined
        ? `Vote option ${choice.voteOption}`
        : (choice.next && typeof choice.next === 'object' ? 'Link to the wider Simulation' : 'Continue'));
      card.append(label, meta);
      choices.append(card);
    }
    view.append(choices);

    const footer = el('div', 'vn-play-footer');
    footer.append(el('p', 'vn-play-hint', 'Choose a response. Journal, codex, map, and save are always available.'));
    view.append(footer);

    const beat = scene.codeBeat;
    if (beat) {
      const completed = (run?.codeBeats || []).some((entry) => entry.id === beat && entry.status === 'completed');
      const skipped = (run?.codeBeats || []).some((entry) => entry.id === beat && entry.status === 'skipped');
      if (completed || skipped) {
        const status = el('div', `vn-code-status vn-code-status--${completed ? 'completed' : 'skipped'}`);
        status.append(el('h3', 'vn-code-status-title', completed ? 'Code beat complete' : 'Code beat skipped'));
        status.append(el('p', null, completed
          ? 'Your run records this engineering challenge as completed. The story is playable either way.'
          : 'Your run records this engineering challenge as skipped. The story remains playable.'));
        codeMount.append(status);
      } else {
        this.codeController = mountCodeChallenge(codeMount, {
          lessonId: beat,
          language: 'go',
          onStatus: (beatId, status) => this.onAction('code-status', { beatId, status })
        });
      }
    }

    const headingEl = view.querySelector('#vn-play-heading');
    if (headingEl) headingEl.focus({ preventScroll: true });
  }

  showLedger({ run, scene } = {}) {
    this.hideAll();
    const view = this.ledgerView;
    clear(view);
    const summary = summarizeRun(this.content, run);
    const chapter = getChapter(this.content, scene?.chapter || summary.ending);
    const endingNumber = summary.ending || (scene?.ending === true || (Number(scene?.ending) > 0 ? Number(scene.ending) : null) ? scene?.chapter : null);
    const endingTitle = endingNumber ? `Ending ${endingNumber}: ${chapter?.title || 'The Ledger of Gaps'}` : 'The Ledger of Gaps';
    const head = el('div', 'vn-ledger-head');
    head.append(
      el('p', 'vn-eyebrow', 'Ledger of Gaps'),
      el('h2', 'vn-ledger-title', endingTitle),
      el('p', 'vn-ledger-subtitle', endingNumber ? `Ending ${endingNumber}` : 'The story continues')
    );
    view.append(head);

    const stage = el('div', 'vn-ledger-stage');
    stage.innerHTML = backgroundSVG(scene?.background || '', scene?.chapter || endingNumber || 1);
    view.append(stage);

    const body = el('div', 'vn-ledger-body');
    body.append(el('div', 'vn-ledger-text', scene?.text || ''));

    const stats = el('dl', 'vn-ledger-stats');
    const rows = [
      ['Chapters visited', String(summary.chaptersVisited)],
      ['Choices made', String(summary.choicesMade)],
      ['Code beats completed', String(summary.codeBeatsCompleted)],
      ['Code beats skipped', String(summary.codeBeatsSkipped)],
      ['Hints used', String(summary.hintsUsed)],
      ['AI-assisted', summary.aiUsed ? 'Yes' : 'No'],
      ['Ending', endingNumber ? String(endingNumber) : 'In progress']
    ];
    for (const [label, value] of rows) {
      const row = el('div', 'vn-ledger-row');
      row.append(el('dt', null, label), el('dd', null, value));
      stats.append(row);
    }
    body.append(stats);

    const vote = run?.vote;
    if (vote) {
      const voteBox = el('div', 'vn-ledger-vote');
      voteBox.append(el('h3', 'vn-ledger-subheading', 'Governance vote'));
      voteBox.append(el('p', null, `${vote.proposalId || 'Vote'} — ${vote.label || 'Your selection'}`));
      body.append(voteBox);
    }

    const beats = el('div', 'vn-ledger-beats');
    beats.append(el('h3', 'vn-ledger-subheading', 'Engineering beats'));
    const beatList = el('ul', 'vn-ledger-list');
    const codeBeats = (run?.codeBeats || []).length
      ? run.codeBeats
      : (this.content?.manifest?.codeBeats || []).map((beat) => ({ id: beat.id, status: 'pending' }));
    for (const beat of codeBeats) {
      beatList.append(el('li', null, `${beat.id} · ${beat.status || 'pending'}`));
    }
    beats.append(beatList);
    body.append(beats);

    const exportRow = el('div', 'vn-ledger-export');
    exportRow.append(button('Export summary', 'export-summary', 'vn-btn vn-btn-primary'));
    const status = el('p', 'vn-export-status', 'Export downloads a JSON summary of this run.');
    exportRow.append(status);
    body.append(exportRow);

    const actions = el('div', 'vn-dialog-actions');
    actions.append(
      button('New run', 'new-run', 'vn-btn vn-btn-danger'),
      button('Chapter map', 'map', 'vn-btn'),
      button('Journal', 'journal', 'vn-btn'),
      button('Codex', 'codex', 'vn-btn'),
      button('Save / Load', 'save', 'vn-btn'),
      button('Settings', 'settings', 'vn-btn'),
      button('Audio off', 'toggle-audio', 'vn-btn', { audioLabel: 'true' }),
      button('Restart', 'restart', 'vn-btn vn-btn-danger')
    );
    body.append(actions);
    view.append(body);
    view.hidden = false;
    const heading = view.querySelector('.vn-ledger-title');
    if (heading) heading.setAttribute('tabindex', '-1');
  }

  hideAll() {
    for (const view of [this.titleView, this.playView, this.ledgerView]) {
      if (view) view.hidden = true;
    }
    if (this.codeController) {
      this.codeController.destroy?.();
      this.codeController = null;
    }
  }

  updateCodeStatus(beatId, status) {
    if (!this.playView || this.playView.hidden) return;
    const mount = this.playView.querySelector('[data-code-mount]');
    if (!mount) return;
    if (this.codeController) {
      this.codeController.setStatus?.(status);
      return;
    }
    const existing = mount.querySelector('[data-code-status]');
    if (existing) {
      existing.classList.remove('vn-code-status--completed', 'vn-code-status--skipped');
      existing.classList.add(`vn-code-status--${status}`);
      existing.querySelector('.vn-code-status-title').textContent = status === 'completed' ? 'Code beat complete' : 'Code beat skipped';
      return;
    }
    const statusEl = el('div', `vn-code-status vn-code-status--${status}`);
    statusEl.setAttribute('data-code-status', 'true');
    statusEl.append(el('h3', 'vn-code-status-title', status === 'completed' ? 'Code beat complete' : 'Code beat skipped'));
    statusEl.append(el('p', null, 'Your run records this engineering challenge. The story is playable either way.'));
    mount.append(statusEl);
  }
}