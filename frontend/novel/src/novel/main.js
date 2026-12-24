/**
 * Unified novel application shell.
 *
 * One content adapter, one renderer, one save shape. The prologue/ch1-5
 * prototype is playable end to end; content/unified replaces the VN adapter
 * automatically when it is present and valid.
 */

import { loadNovelContent } from './content-adapter.js';
import {
  loadManuscript,
  loadReadState,
  openChapter,
  nextChapter,
  previousChapter,
  readProgress,
  saveReadState
} from './read-model.js';
import {
  advanceFromEntry,
  applyChoice,
  clearStorage,
  createRun,
  exportSummary,
  getEntry,
  importRun,
  isEndingEntry,
  loadFromStorage,
  recordCodeBeat,
  saveToStorage,
  STORAGE_KEY
} from './state.js';
import { fetchServerRun, pushServerRun, resolveRun } from './sync.js';
import { Renderer } from './renderer.js';
import { UI } from './ui.js';
import { Settings } from './settings.js';
import { A11y } from './a11y.js';
import { AudioDirector } from './audio.js';

class NovelApp {
  constructor() {
    const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.settings = new Settings(window.localStorage, {
      onChange: (values) => this.applySettings(values),
      defaults: { reduceMotion: prefersReducedMotion }
    });
    this.a11y = new A11y(document.documentElement, document.getElementById('novel-live'));
    this.a11y.setReduceMotion(this.settings.values.reduceMotion);
    this.audio = new AudioDirector();
    this.renderer = new Renderer({
      root: document.getElementById('novel-root'),
      onAction: (action, payload) => this.handleAction(action, payload)
    });
    this.ui = new UI({
      renderer: this.renderer,
      settings: this.settings,
      onAction: (action, payload) => this.handleAction(action, payload),
      onSettingsChange: (patch) => this.applySettings(patch)
    });
    this.renderer.ui = this.ui;
    this.content = null;
    this.source = 'error';
    this.warnings = [];
    this.run = null;
    this.manuscript = null;
    this.readState = null;
    this.localSavedAt = null;
    this.hasLocalSave = false;
    this.suppressSync = false;
    this.syncTimer = null;
    this.syncStatus = 'local-only';
    this.readMode = false;
    this.syncEnabled = Boolean(document.querySelector('meta[name="novel-api"]'));

    this.bindKeyboard();
    this.bindGlobalClicks();
    this.bindSyncLifecycle();
    this.boot();
  }

  bindKeyboard() {
    document.addEventListener('keydown', (event) => {
      if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return;
      if (document.querySelector('dialog[open]')) return;
      if (event.key !== 'Enter' && event.key !== 'ArrowRight') return;
      const choices = this.renderer.playView?.querySelectorAll('.novel-choice');
      if (choices && choices.length === 1 && !event.repeat) {
        event.preventDefault();
        choices[0].click();
      }
    });
  }

  bindGlobalClicks() {
    document.addEventListener('click', (event) => {
      const target = event.target instanceof Element ? event.target.closest('[data-action]') : null;
      if (!target) return;
      const action = target.dataset.action;
      if (action === 'choice') {
        this.choose(target.dataset.choiceId);
        return;
      }
      this.handleAction(action, {
        choiceId: target.dataset.choiceId,
        chapterId: target.dataset.chapterId,
        returnTo: target.dataset.returnTo,
        source: this.source
      });
    });
  }

  async boot() {
    const boot = document.getElementById('novel-boot');
    try {
      const result = await loadNovelContent();
      this.content = result.content;
      this.source = result.source;
      this.warnings = result.warnings || [];

      this.renderer.setContent(this.content);
      this.ui.setContent(this.content);

      const stored = loadFromStorage(window.localStorage, this.content);
      this.hasLocalSave = Boolean(stored.run);
      this.localSavedAt = stored.savedAt || null;
      if (stored.run) {
        this.run = stored.run;
        this.renderer.showTitle({ hasSave: true });
      } else {
        this.run = createRun(this.content);
        this.renderer.showTitle({ hasSave: false });
      }

      const label = this.source === 'unified'
        ? 'unified content'
        : this.source === 'visual-novel'
          ? 'VN pilot + canonical prologue'
          : 'content unavailable';

      if (!this.content?.startEntry || this.content.entries.length === 0) {
        this.renderer.showError(this.content.error || 'Content unavailable.');
      } else {
        this.renderer.setStatus(`Content: ${label} · ${stored.run ? 'saved run found' : 'new run'}`);
      }

      if (this.warnings.length) this.a11y.announce(this.warnings.join(' '));

      // Legacy links land here with ?mode=read; open the manuscript directly
      // instead of making the reader click through the title screen.
      if (new URLSearchParams(window.location.search).get('mode') === 'read') {
        this.openRead();
      }

      this.syncWithServer();
    } catch (error) {
      this.renderer.showError(error?.message || 'Content could not be loaded.');
    } finally {
      if (boot) boot.hidden = true;
      this.expose();
    }
  }

  expose() {
    const app = this;
    window.brassProtocolNovel = {
      get content() {
        return app.content;
      },
      get run() {
        return app.run;
      },
      get source() {
        return app.source;
      },
      choose: (choiceId) => app.choose(choiceId),
      startNew: () => app.startNew(),
      continueRun: () => app.continueRun(),
      exportJson: () => (app.content ? exportSummary(app.content, app.run) : null),
      openRead: () => app.openRead(),
      openChapter: (chapterId) => app.openReadChapter(chapterId),
      get manuscript() {
        return app.manuscript;
      },
      get readState() {
        return app.readState;
      },
      get syncStatus() {
        return app.syncStatus;
      },
      get run() {
        return app.run;
      },
      get hasLocalSave() {
        return app.hasLocalSave;
      },
      get localSavedAt() {
        return app.localSavedAt;
      }
    };
  }

  persist() {
    if (!this.run) return;
    const ok = saveToStorage(window.localStorage, this.run);
    this.hasLocalSave = true;
    this.localSavedAt = this.readSavedAt();
    this.renderer.setSyncLabel(ok ? 'Local save' : 'Save failed (storage unavailable)');
    if (ok && !this.suppressSync) this.scheduleSync();
  }

  readSavedAt() {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) return null;
      const payload = JSON.parse(raw);
      return payload?.savedAt || payload?.run?.updatedAt || null;
    } catch {
      return null;
    }
  }

  bindSyncLifecycle() {
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') this.flushServerSync();
    });
    window.addEventListener('pagehide', () => { this.flushServerSync(); });
  }

  scheduleSync() {
    if (!this.syncEnabled || this.suppressSync) return;
    window.clearTimeout(this.syncTimer);
    this.syncTimer = window.setTimeout(() => {
      this.syncTimer = null;
      this.flushServerSync();
    }, 350);
  }

  async flushServerSync() {
    if (!this.syncEnabled || this.suppressSync) return;
    window.clearTimeout(this.syncTimer);
    this.syncTimer = null;
    await this.pushCurrentRun();
  }

  async pushCurrentRun() {
    if (!this.run) return;
    try {
      const result = await pushServerRun(this.run);
      if (result.signedOut) {
        this.syncStatus = 'signed-out';
        this.renderer.setSyncLabel('Signed out · local only');
        return;
      }
      if (result.conflict) {
        const server = await fetchServerRun();
        if (server.run) {
          this.suppressSync = true;
          this.run = server.run;
          this.persist();
          this.suppressSync = false;
          this.renderCurrent();
          this.syncStatus = 'conflict-resolved';
          this.renderer.setSyncLabel('Synced · server newer');
        } else {
          this.syncStatus = 'conflict';
          this.renderer.setSyncLabel('Sync conflict · local save');
        }
        return;
      }
      this.syncStatus = 'synced';
      this.renderer.setSyncLabel(`Synced ${new Date(result.updatedAt).toLocaleTimeString()}`);
    } catch (error) {
      this.syncStatus = error.status === 401 ? 'signed-out' : 'offline';
      this.renderer.setSyncLabel(error.status === 401 ? 'Signed out · local only' : 'Sync offline · local save');
    }
  }

  async syncWithServer() {
    if (!this.syncEnabled) {
      this.syncStatus = 'local-only';
      return;
    }
    if (this.readMode) {
      this.syncStatus = 'read-mode';
      return;
    }
    try {
      const server = await fetchServerRun();
      if (server.signedOut) {
        this.syncStatus = 'signed-out';
        this.renderer.setSyncLabel('Signed out · local only');
        return;
      }
      if (!server.run) {
        if (this.run && this.hasLocalSave) await this.pushCurrentRun();
        else {
          this.syncStatus = 'local-unsaved';
          this.renderer.setSyncLabel('Local run · unsaved');
        }
        return;
      }

      const resolution = resolveRun({
        localRun: this.hasLocalSave ? this.run : null,
        localSavedAt: this.localSavedAt,
        serverRun: server.run,
        // The run's own updatedAt is the save clock; the row timestamp is when
        // the row was last written and would otherwise look newer than a
        // seeded/imported run.
        serverUpdatedAt: server.run?.updatedAt || server.updatedAt
      });

      if (resolution.action === 'server-newer' || resolution.action === 'server-only') {
        this.suppressSync = true;
        this.run = resolution.run;
        this.hasLocalSave = true;
        this.persist();
        this.suppressSync = false;
        this.renderCurrent();
        this.syncStatus = 'loaded-server';
        this.renderer.setSyncLabel('Loaded server save');
        return;
      }

      if (resolution.action === 'local-newer') {
        await this.pushCurrentRun();
        return;
      }
      if (resolution.action === 'in-sync') {
        this.syncStatus = 'synced';
        this.renderer.setSyncLabel('All synced');
        return;
      }
      this.syncStatus = 'local-unsaved';
      this.renderer.setSyncLabel('Local run · unsaved');
    } catch (error) {
      this.syncStatus = error.status === 401 ? 'signed-out' : 'offline';
      this.renderer.setSyncLabel(error.status === 401 ? 'Signed out · local only' : 'Sync offline · local save');
    }
  }

  renderCurrent() {
    if (!this.content || !this.run) return;
    const entry = getEntry(this.content, this.run.currentEntry);
    if (!entry) {
      this.renderer.showError('The saved scene no longer exists.');
      return;
    }
    if (isEndingEntry(this.content, entry.id) || this.run.ending) {
      this.renderer.showLedger({ run: this.run, scene: entry });
    } else {
      this.renderer.showPlay({ scene: entry, run: this.run });
    }
  }

  startNew() {
    if (!this.content?.startEntry) return;
    this.run = createRun(this.content);
    this.persist();
    this.renderCurrent();
    this.a11y.announce('New run started.');
  }

  continueRun() {
    if (!this.run) {
      const stored = loadFromStorage(window.localStorage, this.content);
      if (stored.run) this.run = stored.run;
      else return this.startNew();
    }
    this.renderCurrent();
  }

  choose(choiceId) {
    const entry = getEntry(this.content, this.run?.currentEntry);
    const choice = entry?.choices.find((candidate) => candidate.id === choiceId);
    if (!choice) {
      this.a11y.announce('That choice is not available.');
      return;
    }

    const result = applyChoice(this.run, this.content, choice);
    if (result.mode === 'link') {
      this.ui.open('handoff', { choice, run: this.run, source: this.source });
      return;
    }
    if (result.mode === 'error') {
      this.a11y.announce(result.message);
      return;
    }

    this.run = result.run;
    this.persist();
    this.renderCurrent();
  }

  advance() {
    const result = advanceFromEntry(this.run, this.content);
    if (result.mode === 'error') {
      this.a11y.announce(result.message);
      return;
    }
    this.run = result.run;
    this.persist();
    this.renderCurrent();
  }

  handleCodeStatus(beatId, status) {
    const result = recordCodeBeat(this.run, this.content, beatId, status);
    if (result.mode === 'error') {
      this.a11y.announce(result.message);
      return;
    }
    this.run = result.run;
    this.persist();
    this.renderer.updateCodeStatus(beatId, status);
    this.a11y.announce(`Code beat ${beatId} ${status}.`);
  }

  async applySettings(patch) {
    const values = { ...this.settings.values, ...(patch || {}) };
    this.settings.values = values;
    this.settings.persist();
    let enabled = Boolean(values.audioEnabled);
    if (enabled && !this.audio.supported) enabled = false;
    if (enabled) {
      const ok = await this.audio.enable(values.volume);
      if (!ok) enabled = false;
    }
    if (!enabled) this.audio.disable();
    if (enabled !== values.audioEnabled) {
      this.settings.values.audioEnabled = enabled;
      this.settings.persist();
    }
    this.a11y.setReduceMotion(values.reduceMotion);
    this.renderer.setAudioLabel(enabled ? 'Audio on' : 'Audio off');
    this.renderer.applySettings({ ...values, audioEnabled: enabled });
    return { ...values, audioEnabled: enabled };
  }

  async openRead() {
    this.readMode = true;
    if (!this.manuscript) {
      try {
        this.manuscript = await loadManuscript();
      } catch (error) {
        this.a11y.announce(`Could not load the full manuscript: ${error.message}`);
        return;
      }
    }

    this.readState = loadReadState(window.localStorage, this.manuscript);
    this.renderer.showRead({ manuscript: this.manuscript, state: this.readState });
    const { readCount, total } = readProgress(this.manuscript, this.readState);
    this.a11y.announce(`Full manuscript loaded. ${readCount} of ${total} chapters read.`);
  }

  openReadChapter(chapterId) {
    if (!this.manuscript) {
      this.openRead();
      return;
    }
    const { state, chapter } = openChapter(this.manuscript, this.readState, chapterId);
    if (!chapter) {
      this.a11y.announce('That chapter is not available.');
      return;
    }
    this.readState = state;
    saveReadState(window.localStorage, state);
    this.renderer.renderReadChapter(this.manuscript, state);
    this.a11y.announce(`Chapter ${chapter.number}: ${chapter.title}`);
  }

  openAdjacentRead(direction) {
    if (!this.manuscript || !this.readState) return;
    const target = direction === 'prev'
      ? previousChapter(this.manuscript, this.readState.lastChapterId)
      : nextChapter(this.manuscript, this.readState.lastChapterId);
    if (target) this.openReadChapter(target.id);
  }

  closeRead() {
    this.readMode = false;
    if (this.run) {
      const entry = getEntry(this.content, this.run.currentEntry);
      if (entry) this.renderer.showPlay({ scene: entry, run: this.run });
      else this.renderer.showTitle({ hasSave: true });
    } else {
      this.renderer.showTitle({ hasSave: false });
    }
    this.a11y.announce('Returned to the novel.');
    this.syncWithServer();
  }

  exportRun() {
    if (!this.content || !this.run) return;
    const payload = exportSummary(this.content, this.run);
    try {
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = 'brass-protocol-run.json';
      document.body.append(anchor);
      anchor.click();
      anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      this.renderer.setExportStatus('Run exported as brass-protocol-run.json.');
      this.a11y.announce('Run exported as JSON.');
    } catch (error) {
      this.renderer.setExportStatus(`Export failed: ${error.message}`);
      this.a11y.announce(`Export failed: ${error.message}`);
    }
  }

  handleAction(action, payload = {}) {
    if (action && typeof action === 'object') {
      payload = action;
      action = action.type;
    }

    switch (action) {
      case 'begin':
      case 'start-new':
        this.startNew();
        return true;
      case 'continue-run':
        this.continueRun();
        return true;
      case 'continue':
        this.advance();
        return true;
      case 'choice':
        this.choose(payload.choiceId);
        return true;
      case 'read-manuscript':
        this.openRead();
        return true;
      case 'read-chapter':
        this.openReadChapter(payload.chapterId);
        return true;
      case 'read-prev':
        this.openAdjacentRead('prev');
        return true;
      case 'read-next':
        this.openAdjacentRead('next');
        return true;
      case 'read-back':
        this.closeRead();
        return true;
      case 'code-status':
        this.handleCodeStatus(payload.beatId, payload.status);
        return true;
      case 'journal':
      case 'codex':
      case 'map':
      case 'save':
      case 'settings':
      case 'help':
        this.ui.open(action, { run: this.run, source: this.source });
        return true;
      case 'link-return': {
        const target = payload.returnTo || 'ch-02-quorum';
        if (!getEntry(this.content, target)) {
          this.a11y.announce('That scene is not available.');
          return false;
        }
        this.run.currentEntry = target;
        if (!this.run.path.includes(target)) this.run.path.push(target);
        this.run.updatedAt = new Date().toISOString();
        this.persist();
        this.renderCurrent();
        this.a11y.announce('Returned to the quorum.');
        return true;
      }
      case 'restart':
        if (window.confirm('Start a new run? This replaces the current local save.')) {
          this.ui.close();
          this.startNew();
          this.a11y.announce('New run started.');
        }
        return true;
      case 'save-now':
        this.persist();
        this.a11y.announce('Local save written.');
        return true;
      case 'reload-save': {
        const stored = loadFromStorage(window.localStorage, this.content);
        if (stored.run) {
          this.run = stored.run;
          this.persist();
          this.renderCurrent();
          this.a11y.announce('Local save restored.');
        } else {
          this.a11y.announce(stored.error || 'No local save found.');
        }
        return true;
      }
      case 'delete-save':
        clearStorage(window.localStorage);
        this.ui.close();
        this.run = createRun(this.content);
        this.persist();
        this.renderCurrent();
        this.a11y.announce('Local save deleted; new run started.');
        return true;
      case 'export-summary':
        this.exportRun();
        return true;
      case 'import-run': {
        const result = importRun(payload.json, this.content);
        if (result.mode === 'error' || result.error) {
          this.a11y.announce(result.error || 'Import failed.');
          return false;
        }
        this.run = result.run;
        this.persist();
        this.renderCurrent();
        this.ui.open('save', { run: this.run, source: this.source });
        this.a11y.announce('Run imported.');
        return true;
      }
      case 'toggle-audio':
        this.applySettings({ audioEnabled: !this.settings.values.audioEnabled });
        return true;
      case 'dialog-close':
        this.ui.close();
        return true;
      case 'settings-apply':
        this.applySettings({ ...this.settings.values });
        return true;
      case 'settings-reset':
        this.settings.reset();
        this.applySettings({ ...this.settings.values });
        return true;
      case 'reload':
        window.location.reload();
        return true;
      default:
        return false;
    }
  }
}

const app = new NovelApp();