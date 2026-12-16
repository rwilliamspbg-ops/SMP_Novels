/**
 * Dialogs for the Visual Novel pilot: journal/codex, chapter map, save/load,
 * settings, and help. The renderer owns the story/ledger views; the UI owns
 * modal overlays and delegates actions back to the app.
 */

import { chapterStatuses, getScene, summarizeRun } from './resolve.js';

const DIALOG_ROOT_ID = 'vn-dialog-root';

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

function clearRoot() {
  const root = document.getElementById(DIALOG_ROOT_ID);
  if (!root) return null;
  while (root.firstChild) root.removeChild(root.firstChild);
  return root;
}

function ensureRoot() {
  let root = document.getElementById(DIALOG_ROOT_ID);
  if (!root) {
    root = el('div', 'vn-dialog-root');
    root.id = DIALOG_ROOT_ID;
    document.body.append(root);
  }
  return root;
}

function openDialog(title, bodyNode, { onClose } = {}) {
  const root = ensureRoot();
  clearRoot();
  const dialog = document.createElement('dialog');
  dialog.className = 'vn-dialog';
  dialog.setAttribute('aria-labelledby', 'vn-dialog-title');
  const panel = el('div', 'vn-dialog-panel');
  const head = el('div', 'vn-dialog-head');
  const heading = el('h2', 'vn-dialog-title', title);
  heading.id = 'vn-dialog-title';
  const close = button('Close', 'dialog-close', 'vn-btn vn-btn-ghost');
  head.append(heading, close);
  panel.append(head, bodyNode);
  dialog.append(panel);
  root.append(dialog);
  dialog.addEventListener('close', () => {
    if (onClose) onClose();
  });
  dialog.addEventListener('click', (event) => {
    if (event.target === dialog) dialog.close();
  });
  dialog.showModal();
  const focusTarget = panel.querySelector('[data-autofocus]') || panel.querySelector('button, [href], input, textarea, select');
  if (focusTarget) focusTarget.focus({ preventScroll: true });
  return dialog;
}

function journalEntriesFor(content, run) {
  const entries = [];
  const path = run?.path?.length ? run.path : [{ sceneId: run?.currentSceneId, choiceId: null }];
  for (const step of path) {
    const scene = getScene(content, step.sceneId);
    if (!scene) continue;
    for (const entry of scene.journal || []) {
      entries.push({ ...entry, sceneId: scene.id, sceneTitle: scene.scene || `Scene ${scene.chapter}` });
    }
  }
  return entries;
}

function codexEntries(content, run) {
  const entries = [];
  for (const character of content.manifest.characters || []) {
    entries.push({
      id: `char-${character.id}`,
      kind: 'character',
      title: character.name,
      text: character.description || `${character.role || 'Character'}.`,
      meta: character.role || ''
    });
  }
  const seen = new Set(entries.map((entry) => entry.title));
  for (const entry of journalEntriesFor(content, run)) {
    if (entry.kind === 'term' && !seen.has(entry.title)) {
      seen.add(entry.title);
      entries.push({ ...entry, meta: 'Term' });
    }
  }
  for (const beat of content.manifest.codeBeats || []) {
    if (!seen.has(beat.title)) {
      seen.add(beat.title);
      entries.push({
        id: `beat-${beat.id}`,
        kind: 'code',
        title: beat.title,
        text: beat.description || beat.storyNote || '',
        meta: `Code beat · ${beat.language || 'sandbox'}`
      });
    }
  }
  for (const vote of content.manifest.votes || []) {
    if (!seen.has(vote.proposalId)) {
      seen.add(vote.proposalId);
      entries.push({
        id: `vote-${vote.proposalId}`,
        kind: 'vote',
        title: vote.proposalId,
        text: vote.description || '',
        meta: `Governance vote · ${vote.chapter ? `Chapter ${vote.chapter}` : 'VN'}`
      });
    }
  }
  return entries;
}

export class UI {
  constructor(options = {}) {
    this.content = options.content;
    this.renderer = options.renderer;
    this.onAction = options.onAction || (() => {});
    this.onSettingsChange = options.onSettingsChange || (() => {});
    this.settings = options.settings;
    this.dialog = null;
    this.settingsDialog = null;
  }

  openJournal({ run, content = this.content } = {}) {
    const entries = journalEntriesFor(content, run);
    const body = el('div', 'vn-dialog-body');
    body.append(el('p', 'vn-dialog-lede', 'What you have seen, read, and learned. The journal follows your current path; it does not include unchosen branches.'));
    if (!entries.length) {
      body.append(el('p', 'vn-empty', 'No journal entries yet. The next scene will add them.'));
    } else {
      const list = el('div', 'vn-journal-list');
      for (const entry of entries) {
        const item = el('article', 'vn-journal-entry');
        item.append(el('p', 'vn-journal-scene', entry.sceneTitle || 'Journal'));
        item.append(el('h3', 'vn-journal-title', entry.title || 'Entry'));
        item.append(el('p', 'vn-journal-text', entry.text));
        if (entry.kind === 'clue') item.classList.add('is-clue');
        if (entry.kind === 'term') item.classList.add('is-term');
        list.append(item);
      }
      body.append(list);
    }
    this.dialog = openDialog('Journal', body);
  }

  openCodex({ run, content = this.content } = {}) {
    const entries = codexEntries(content, run);
    const body = el('div', 'vn-dialog-body');
    body.append(el('p', 'vn-dialog-lede', 'People, terms, and engineering references available across the pilot.'));
    const list = el('div', 'vn-journal-list');
    for (const entry of entries) {
      const item = el('article', 'vn-journal-entry');
      item.append(el('p', 'vn-journal-scene', entry.meta || 'Codex'));
      item.append(el('h3', 'vn-journal-title', entry.title));
      item.append(el('p', 'vn-journal-text', entry.text));
      list.append(item);
    }
    body.append(list);
    this.dialog = openDialog('Codex', body);
  }

  openMap({ run, content = this.content } = {}) {
    const statuses = chapterStatuses(content, run);
    const body = el('div', 'vn-dialog-body');
    body.append(el('p', 'vn-dialog-lede', 'Chapter map. Ending chapters stay locked until your path reaches them.'));
    const list = el('div', 'vn-chapter-map');
    for (const chapter of statuses) {
      const row = el('div', `vn-map-row vn-map-row--${chapter.status}`);
      const number = el('span', 'vn-map-number', String(chapter.number).padStart(2, '0'));
      const copy = el('div', 'vn-map-copy');
      const title = el('h3', 'vn-map-title', chapter.title);
      copy.append(title);
      const state = el('p', 'vn-map-state', chapter.status === 'current' ? 'Current chapter' : chapter.status === 'completed' ? 'Visited' : chapter.status === 'available' ? 'Available' : chapter.isEnding ? 'Locked ending' : 'Locked');
      if (chapter.isEnding && chapter.status === 'locked') {
        copy.append(el('p', 'vn-map-spoiler', 'An ending is sealed until you reach this chapter.'));
      } else {
        copy.append(state);
      }
      row.append(number, copy);
      list.append(row);
    }
    body.append(list);
    const actions = el('div', 'vn-dialog-actions');
    actions.append(button('Close map', 'dialog-close', 'vn-btn vn-btn-primary'));
    body.append(actions);
    this.dialog = openDialog('Chapter Map', body);
  }

  openSave({ run, syncLabel = 'Not synced' } = {}) {
    const body = el('div', 'vn-dialog-body');
    body.append(el('p', 'vn-dialog-lede', 'Local saves live in this browser. Authenticated runs can also sync to the server; a 401 falls back to local.'));
    const summary = summarizeRun(this.content, run);
    const stats = el('dl', 'vn-save-stats');
    const rows = [
      ['Chapter', String(summary.chaptersVisited)],
      ['Choices', String(summary.choicesMade)],
      ['Code beats', `${summary.codeBeatsCompleted} completed / ${summary.codeBeatsSkipped} skipped`],
      ['Ending', summary.ending ? String(summary.ending) : 'In progress']
    ];
    for (const [label, value] of rows) {
      const wrapper = el('div', 'vn-save-row');
      wrapper.append(el('dt', null, label), el('dd', null, value));
      stats.append(wrapper);
    }
    body.append(stats);
    body.append(el('p', 'vn-save-sync', `Sync: ${syncLabel}`));
    const actions = el('div', 'vn-dialog-actions');
    actions.append(
      button('Save now', 'save-now', 'vn-btn vn-btn-primary'),
      button('Reload from server', 'reload-save', 'vn-btn'),
      button('Delete local save', 'delete-save', 'vn-btn vn-btn-danger'),
      button('Restart', 'restart', 'vn-btn vn-btn-danger')
    );
    body.append(actions);
    this.dialog = openDialog('Save / Load', body);
  }

  openSettings() {
    const body = el('div', 'vn-dialog-body vn-settings-body');
    const values = this.settings?.values || {};
    const field = (labelText, input) => {
      const wrapper = el('label', 'vn-field');
      wrapper.append(el('span', 'vn-field-label', labelText), input);
      return wrapper;
    };
    const audio = el('input');
    audio.type = 'checkbox';
    audio.checked = Boolean(values.audioEnabled);
    audio.dataset.setting = 'audioEnabled';
    const volume = el('input');
    volume.type = 'range';
    volume.min = '0';
    volume.max = '1';
    volume.step = '0.05';
    volume.value = String(values.volume ?? 0.6);
    volume.dataset.setting = 'volume';
    const speed = el('select');
    for (const option of [['instant', 'Instant'], ['normal', 'Normal'], ['slow', 'Slow']]) {
      const node = el('option', null, option[1]);
      node.value = option[0];
      speed.append(node);
    }
    speed.value = values.textSpeed || 'instant';
    speed.dataset.setting = 'textSpeed';
    const captions = el('input');
    captions.type = 'checkbox';
    captions.checked = values.captions !== false;
    captions.dataset.setting = 'captions';
    const motion = el('select');
    for (const option of [['auto', 'System default'], ['on', 'Always reduce motion'], ['off', 'No reduce motion']]) {
      const node = el('option', null, option[1]);
      node.value = option[0];
      motion.append(node);
    }
    motion.value = values.reduceMotion || 'auto';
    motion.dataset.setting = 'reduceMotion';

    body.append(
      field('Audio (off by default)', audio),
      field('Volume', volume),
      field('Text speed', speed),
      field('Captions / transcript', captions),
      field('Reduced motion', motion)
    );
    body.append(el('p', 'vn-dialog-lede', 'Audio is never autoplayed. The AudioContext is created only when you enable it. Reduced motion is read from the system and can be forced here.'));

    const actions = el('div', 'vn-dialog-actions');
    actions.append(
      button('Apply', 'settings-apply', 'vn-btn vn-btn-primary'),
      button('Reset', 'settings-reset', 'vn-btn'),
      button('Close', 'dialog-close', 'vn-btn vn-btn-ghost')
    );
    body.append(actions);
    this.dialog = openDialog('Settings', body, {
      onClose: () => this.dialog = null
    });
    this.settingsDialog = body;
  }

  applySettings() {
    const body = this.settingsDialog;
    if (!body) return;
    const patch = {};
    for (const input of body.querySelectorAll('[data-setting]')) {
      const key = input.dataset.setting;
      if (input.type === 'checkbox') patch[key] = input.checked;
      else if (input.type === 'range') patch[key] = Number(input.value);
      else patch[key] = input.value;
    }
    const values = this.onSettingsChange(patch);
    if (values) {
      this.openSettings();
      const apply = this.dialog?.querySelector('[data-action="settings-apply"]');
      if (apply) apply.focus({ preventScroll: true });
    }
  }

  resetSettings() {
    this.onSettingsChange({ reset: true });
    this.openSettings();
    const apply = this.dialog?.querySelector('[data-action="settings-apply"]');
    if (apply) apply.focus({ preventScroll: true });
  }

  openHelp() {
    const body = el('div', 'vn-dialog-body');
    body.append(
      el('h3', 'vn-help-title', 'Keyboard and screen-reader notes'),
      el('p', null, 'Use Tab to move between choices and the challenge controls. Enter activates the focused control. Arrow keys move focus within a dialog. Escape closes a dialog.'),
      el('h3', 'vn-help-title', 'Reading pace'),
      el('p', null, 'The text box exposes the scene text as real text, so screen readers can read it. Captions are on by default. Audio is off by default and never autoplays.'),
      el('h3', 'vn-help-title', 'Saves'),
      el('p', null, 'Local saves use localStorage. Sync is attempted when the session is authenticated; a 401 falls back to local. The backend stores choices and flags; code beats and the full run path are local unless your browser supports a richer sync contract.'),
      el('h3', 'vn-help-title', 'Visuals'),
      el('p', null, 'The pilot uses procedural SVG art with no external runtime assets. Images may be swapped in from assets/ when present; missing files fall back to SVG.')
    );
    this.dialog = openDialog('Help & Accessibility', body);
  }

  close() {
    if (this.dialog && typeof this.dialog.close === 'function') this.dialog.close();
    this.dialog = null;
  }
}