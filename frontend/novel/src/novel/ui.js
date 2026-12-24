/**
 * Journal, codex, chapter map, save/load, settings, help, and prototype
 * handoff dialogs. Native <dialog> gives modal focus trapping and Escape;
 * all narrative content is inserted as textContent.
 */

import { getEntry, summarizeRun } from './state.js';

const TITLES = {
  journal: 'Journal',
  codex: 'Codex',
  map: 'Chapter map',
  save: 'Save / load',
  settings: 'Settings',
  help: 'How to play',
  handoff: 'Prototype handoff'
};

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

function list(items) {
  const node = el('ul', 'novel-panel-list');
  for (const item of items) node.append(el('li', null, item));
  return node;
}

function empty(message) {
  return el('p', 'novel-panel-empty', message);
}

function statusLine(run) {
  const ending = run?.ending != null ? ` · Ending ${run.ending}` : '';
  return `${run?.path?.length || 0} entries visited · ${run?.log?.length || 0} choices${ending}`;
}

export class UI {
  constructor({ renderer, settings, onAction, onSettingsChange }) {
    this.renderer = renderer;
    this.settings = settings;
    this.onAction = onAction;
    this.onSettingsChange = onSettingsChange;
    this.content = null;
    this.currentDialog = null;
  }

  setContent(content) {
    this.content = content;
  }

  open(name, data = {}) {
    if (!this.content) return null;
    this.close();

    const dialog = el('dialog', 'novel-dialog');
    dialog.dataset.panel = name;
    dialog.setAttribute('aria-labelledby', `novel-dialog-title-${name}`);

    const shell = el('div', 'novel-dialog-shell');
    const header = el('div', 'novel-dialog-header');
    const title = el('h2', 'novel-dialog-title', TITLES[name] || name);
    title.id = `novel-dialog-title-${name}`;
    const closeButton = button('Close', 'dialog-close', 'novel-btn novel-btn--small');
    append(header, title, closeButton);

    const body = el('div', 'novel-dialog-body');
    body.id = `novel-dialog-body-${name}`;
    body.tabIndex = 0;
    shell.append(header, body);
    dialog.append(shell);

    dialog.addEventListener('close', () => {
      if (this.currentDialog === dialog) this.currentDialog = null;
      dialog.remove();
    });
    dialog.addEventListener('click', (event) => {
      if (event.target === dialog) this.close();
    });

    document.body.append(dialog);
    this.currentDialog = dialog;
    dialog.showModal();
    this.renderPanel(name, data, body);
    closeButton.focus({ preventScroll: true });
    return dialog;
  }

  close() {
    if (this.currentDialog?.open) this.currentDialog.close();
    this.currentDialog = null;
  }

  renderPanel(name, data, body) {
    clear(body);
    const run = data.run || null;

    switch (name) {
      case 'journal':
        this.renderJournal(body, run);
        break;
      case 'codex':
        this.renderCodex(body, run);
        break;
      case 'map':
        this.renderMap(body, run);
        break;
      case 'save':
        this.renderSave(body, run);
        break;
      case 'settings':
        this.renderSettings(body);
        break;
      case 'help':
        this.renderHelp(body, data);
        break;
      case 'handoff':
        this.renderHandoff(body, data);
        break;
      default:
        body.append(empty('Unknown panel.'));
    }
  }

  renderJournal(body, run) {
    if (!run?.path?.length) {
      body.append(empty('No scenes visited yet. Make a choice to add the scene to your journal.'));
      return;
    }

    const visited = new Set(run.path);
    const entries = this.content.entries.filter((entry) => visited.has(entry.id));
    if (!entries.length) {
      body.append(empty('No journal entries yet.'));
      return;
    }

    for (const entry of entries) {
      const article = el('article', 'novel-journal-entry');
      const heading = el('h3', null, `${entry.number === 'Prologue' ? 'Prologue' : `Chapter ${entry.number}`} · ${entry.title}`);
      article.append(heading);
      if (entry.journal?.entry) article.append(el('p', null, entry.journal.entry));

      const details = el('dl', 'novel-journal-meta');
      const addRow = (label, values) => {
        if (!values?.length) return;
        const wrapper = el('div');
        wrapper.append(el('dt', null, label));
        const description = el('dd');
        description.append(list(values));
        wrapper.append(description);
        details.append(wrapper);
      };
      addRow('Clues', entry.journal?.clues);
      addRow('Terms', entry.journal?.terms);
      addRow('Characters', entry.journal?.characters);
      if (details.children.length) article.append(details);
      body.append(article);
    }
  }

  renderCodex(body, run) {
    const visited = new Set(run?.path || []);
    const characters = this.content.meta?.characters || [];
    const discoveredTerms = new Set();
    const discoveredClues = new Set();
    const discoveredCharacters = new Set();

    for (const entry of this.content.entries) {
      if (!visited.has(entry.id)) continue;
      for (const term of entry.journal?.terms || []) discoveredTerms.add(term);
      for (const clue of entry.journal?.clues || []) discoveredClues.add(clue);
      for (const character of entry.journal?.characters || []) discoveredCharacters.add(character);
    }

    const charactersBlock = el('section', 'novel-codex-section');
    charactersBlock.append(el('h3', null, 'Characters'));
    if (!characters.length && !discoveredCharacters.size) {
      charactersBlock.append(empty('No character records yet.'));
    } else {
      const listNode = el('ul', 'novel-codex-characters');
      for (const character of characters) {
        const item = el('li', 'novel-codex-character');
        item.append(el('h4', null, character.name || character.id));
        if (character.role) item.append(el('p', 'novel-codex-role', character.role));
        if (character.description) item.append(el('p', null, character.description));
        listNode.append(item);
      }
      for (const name of discoveredCharacters) {
        if (characters.some((character) => character.name === name || character.id === name)) continue;
        const item = el('li', 'novel-codex-character');
        item.append(el('h4', null, name));
        listNode.append(item);
      }
      charactersBlock.append(listNode);
    }
    body.append(charactersBlock);

    const termsBlock = el('section', 'novel-codex-section');
    termsBlock.append(el('h3', null, 'Terms and clues'));
    const terms = [...discoveredTerms].sort();
    const clues = [...discoveredClues].sort();
    if (!terms.length && !clues.length) {
      termsBlock.append(empty('No terms or clues discovered yet.'));
    } else {
      if (terms.length) {
        termsBlock.append(el('h4', null, 'Terms'));
        termsBlock.append(list(terms));
      }
      if (clues.length) {
        termsBlock.append(el('h4', null, 'Clues'));
        termsBlock.append(list(clues));
      }
    }
    body.append(termsBlock);
  }

  renderMap(body, run) {
    const summary = summarizeRun(this.content, run);
    const current = run?.currentEntry;
    const currentEntry = getEntry(this.content, current);
    const visited = new Set(run?.path || []);

    const note = el('p', 'novel-panel-note', 'Endings 4, 5, 14, and 20 are reachable. The novel path runs Chapter 6 through 38 and the epilogue; the Simulation branches from the bridge and terminates at 14 or 20. Visited chapters are marked; the full scope unlocks every chapter.');
    body.append(note);

    const listNode = el('ol', 'novel-map');
    const rows = [];

    const hasPrologueChapter = summary.chapters.some((chapter) => String(chapter.number) === 'Prologue');
    if (this.content.entries.some((entry) => entry.id === 'prologue') && !hasPrologueChapter) {
      rows.push({
        key: 'prologue',
        number: 'Prologue',
        title: 'The First Success',
        status: visited.has('prologue') ? 'visited' : 'locked',
        detail: 'Cold open'
      });
    }

    for (const chapter of summary.chapters) {
      rows.push({
        key: String(chapter.number),
        number: String(chapter.number),
        title: chapter.title,
        status: chapter.status,
        detail: `${chapter.sceneCount} scene${chapter.sceneCount === 1 ? '' : 's'}${chapter.ending ? ` · Ending ${chapter.ending}` : ''}`,
        current: currentEntry && String(currentEntry.number) === String(chapter.number)
      });
    }

    for (const [id, ending] of Object.entries(this.content.endings || {})) {
      const reached = run?.ending != null && String(run.ending) === id;
      const seen = visited.has(ending.entry);
      rows.push({
        key: `ending-${id}`,
        number: `Ending ${id}`,
        title: ending.title,
        status: reached ? 'ending' : seen ? 'visited' : 'locked',
        detail: `Ledger · ${ending.entry}`,
        ending: true
      });
    }

    for (const row of rows) {
      const item = el('li', `novel-map-row is-${row.status}${row.current ? ' is-current' : ''}${row.ending ? ' novel-map-row--ending' : ''}`);
      const marker = el('span', 'novel-map-marker', row.ending ? '◆' : row.number);
      const copy = el('div', 'novel-map-copy');
      copy.append(el('p', 'novel-map-kicker', row.ending ? 'Terminal' : `Chapter ${row.number}`));
      copy.append(el('h3', null, row.title));
      copy.append(el('p', 'novel-map-detail', row.detail));
      const badge = el('span', `novel-map-status is-${row.status}`, row.status);
      item.append(marker, copy, badge);
      listNode.append(item);
    }

    body.append(listNode);
  }

  renderSave(body, run) {
    const summary = summarizeRun(this.content, run);
    body.append(el('p', 'novel-panel-note', `Local save key: localStorage["brass-protocol-novel-save-v1"]. ${statusLine(run)}. No server sync in this prototype.`));

    const status = el('p', 'novel-save-status', 'Save status will appear here.');
    status.id = 'novel-save-status';
    body.append(status);

    const actions = el('div', 'novel-save-actions');
    const deleteButton = el('button', 'novel-btn novel-btn--danger', 'Delete save');
    deleteButton.type = 'button';
    actions.append(
      button('Save now', 'save-now', 'novel-btn novel-btn--primary'),
      button('Export JSON', 'export-summary', 'novel-btn'),
      button('Import JSON…', 'import-json', 'novel-btn'),
      deleteButton,
      button('Restart run', 'restart', 'novel-btn novel-btn--danger')
    );
    body.append(actions);

    const stats = el('dl', 'novel-save-stats');
    const rows = [
      ['Entries visited', String(summary.entriesVisited)],
      ['Choices made', String(summary.choicesMade)],
      ['Flags set', String(summary.flags)],
      ['Code beats', Object.keys(run?.codeBeats || {}).length],
      ['Ending', run?.ending != null ? String(run.ending) : 'In progress']
    ];
    for (const [label, value] of rows) {
      const row = el('div');
      row.append(el('dt', null, label), el('dd', null, value));
      stats.append(row);
    }
    body.append(stats);

    const input = el('input', 'novel-file-input');
    input.type = 'file';
    input.accept = 'application/json,.json';
    input.hidden = true;
    input.addEventListener('change', async () => {
      const file = input.files?.[0];
      if (!file) return;
      try {
        const text = await file.text();
        this.onAction({ type: 'import-run', json: text });
      } catch (error) {
        status.textContent = `Import failed: ${error.message}`;
      }
    });
    body.append(input);

    const importButton = actions.querySelector('[data-action="import-json"]');
    importButton.addEventListener('click', () => input.click());

    deleteButton.addEventListener('click', () => {
      if (window.confirm('Delete this local save and start a new run?')) {
        this.onAction({ type: 'delete-save' });
      }
    });
  }

  renderSettings(body) {
    const values = this.settings.values;
    const form = el('div', 'novel-settings');

    const audioRow = el('label', 'novel-setting-row');
    const audio = el('input');
    audio.type = 'checkbox';
    audio.checked = values.audioEnabled;
    audio.dataset.setting = 'audioEnabled';
    audioRow.append(audio, el('span', null, 'Ambient audio (off by default)'));
    form.append(audioRow);

    const volumeRow = el('label', 'novel-setting-row novel-setting-row--range');
    const volume = el('input');
    volume.type = 'range';
    volume.min = '0';
    volume.max = '1';
    volume.step = '0.05';
    volume.value = String(values.volume);
    volume.dataset.setting = 'volume';
    volumeRow.append(volume, el('span', 'novel-setting-value', `${Math.round(values.volume * 100)}%`));
    form.append(volumeRow);

    const motionRow = el('label', 'novel-setting-row');
    const motion = el('input');
    motion.type = 'checkbox';
    motion.checked = values.reduceMotion;
    motion.dataset.setting = 'reduceMotion';
    motionRow.append(motion, el('span', null, 'Reduce motion (honor the OS preference)'));
    form.append(motionRow);

    const speedRow = el('label', 'novel-setting-row');
    const speed = el('select');
    speed.dataset.setting = 'textSpeed';
    for (const [value, label] of [['instant', 'Instant'], ['moderate', 'Moderate']]) {
      const option = el('option', null, label);
      option.value = value;
      speed.append(option);
    }
    speed.value = values.textSpeed;
    speedRow.append(el('span', null, 'Text speed'), speed);
    form.append(speedRow);

    const captionsRow = el('label', 'novel-setting-row');
    const captions = el('input');
    captions.type = 'checkbox';
    captions.checked = values.captions;
    captions.dataset.setting = 'captions';
    captionsRow.append(captions, el('span', null, 'Show full transcript in play view'));
    form.append(captionsRow);

    const reset = el('button', 'novel-btn', 'Reset settings');
    reset.type = 'button';
    form.append(reset);

    body.append(form);

    const apply = (patch) => this.onSettingsChange(patch);

    audio.addEventListener('change', () => apply({ audioEnabled: audio.checked, volume: Number(volume.value) }));
    volume.addEventListener('input', () => {
      volume.nextElementSibling.textContent = `${Math.round(Number(volume.value) * 100)}%`;
      if (audio.checked) apply({ volume: Number(volume.value) });
    });
    motion.addEventListener('change', () => apply({ reduceMotion: motion.checked }));
    speed.addEventListener('change', () => apply({ textSpeed: speed.value }));
    captions.addEventListener('change', () => apply({ captions: captions.checked }));
    reset.addEventListener('click', () => {
      this.settings.reset();
      apply({ ...this.settings.values });
      audio.checked = this.settings.values.audioEnabled;
      volume.value = String(this.settings.values.volume);
      volume.nextElementSibling.textContent = `${Math.round(Number(volume.value) * 100)}%`;
      motion.checked = this.settings.values.reduceMotion;
      speed.value = this.settings.values.textSpeed;
      captions.checked = this.settings.values.captions;
    });
  }

  renderHelp(body, data) {
    const source = data?.source || this.content?.source || 'unknown';
    const section = (title, ...nodes) => {
      const wrapper = el('section', 'novel-help-section');
      wrapper.append(el('h3', null, title));
      for (const node of nodes) if (node) wrapper.append(node);
      return wrapper;
    };
    const listNode = (items) => list(items);

    body.append(
      section(
        'How to play',
        el('p', null, 'Read the scene, then choose an action. Choices move the story, set flags, and can cast the G-2029-047 governance vote. The FramePool terminal is part of Chapter 1: write a createPool implementation, then run the diagnostic.'),
        el('p', null, 'There is no separate read mode or CodeStudio. The terminal is diegetic and runs only in this tab.'),
        el('p', null, `Content source: ${source}. Full scope: prologue plus chapters 1–38 and the epilogue, Simulation chapters 7–20, endings 4/5/14/20, votes G-2029-047/051, and 14 code beats.`)
      ),
      section(
        'Keyboard and accessibility',
        listNode([
          'Tab / Shift+Tab move between controls; native dialogs trap focus.',
          'Enter or ArrowRight activates the single choice when one is present.',
          'Escape closes a dialog; the skip link jumps to the novel root.',
          'Reduced motion is honored from the OS and from Settings.',
          'Audio is off by default and starts only on an explicit click.'
        ])
      ),
      section(
        'Saves, export, and restore',
        el('p', null, 'Progress autosaves to localStorage after each choice. Save / load can export a JSON run, import a JSON export, delete the local save, or restart. Importing replaces the current run after validation.'),
        el('p', null, 'The prototype is local-first; there is no backend account or server sync.')
      ),
      section(
        'Diegetic terminal',
        el('p', null, 'The FramePool check runs in the browser with a small harness. It verifies buffer reuse and rejects double-borrowing, wrong-size frames, and double release. Nothing is executed on a server.')
      ),
      section(
        'Content and scope',
        el('p', null, 'The adapter prefers content/unified when it is present and valid, otherwise the VN pilot with the canonical walkthrough prologue cold open. Prototype-only Simulation links open a handoff dialog; they do not silently leave the novel.')
      )
    );
  }

  renderHandoff(body, data) {
    const choice = data.choice || {};
    const returnTo = choice.returnTo || 'ch-02-quorum';
    body.append(
      el('p', 'novel-panel-note', 'This prototype bridge points to the wider Simulation (Chapter 6 or Chapter 8), which is not part of this build. The choice is marked prototype-only and does not advance the run.'),
      el('h3', null, choice.text || 'Open the Simulation'),
      el('p', null, choice.link?.label || 'Continue into the Simulation'),
      el('div', 'novel-panel-actions', button('Return to the quorum', 'link-return', 'novel-btn novel-btn--primary', { returnTo }), button('Close', 'dialog-close', 'novel-btn'))
    );
  }
}