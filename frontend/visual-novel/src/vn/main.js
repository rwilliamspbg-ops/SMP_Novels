/**
 * Application shell for the standalone Visual Novel pilot.
 *
 * Loads the backend content (with a built-in fallback), restores an authenticated
 * server run or a local save, renders the play/ledger views, and wires actions,
 * settings, accessibility, and optional server sync. The sandbox stays in the
 * browser; nothing here executes code on the server.
 */

import { loadContentWithFallback } from './content-loader.js';
import { createRun, applyChoice, recordCodeBeat, saveToStorage, loadFromStorage, clearStorage, currentSceneId, backendRunToLocalRun } from './state.js';
import {
  getChapter,
  getScene,
  isEndingScene,
  resolveStartScene,
  summarizeRun
} from './resolve.js';
import { Renderer } from './renderer.js';
import { UI } from './ui.js';
import { Settings } from './settings.js';
import { A11y } from './a11y.js';
import { AudioDirector } from './audio.js';
import { SaveSync, extractBackendRun } from './save-sync.js';

export class App {
  constructor() {
    this.content = null;
    this.run = null;
    this.pendingVote = null;
    this.lastCodeStatus = null;
    this.settings = new Settings(window.localStorage, (values) => this.applySettingsValues(values));
    this.a11y = new A11y(document.documentElement, document.getElementById('vn-live'));
    this.a11y.setReduceMotion(this.settings.values.reduceMotion);
    this.audio = new AudioDirector();
    this.saveSync = new SaveSync();
    this.renderer = new Renderer({
      root: document.getElementById('vn-root'),
      content: this.content,
      onAction: (action, payload) => this.handleAction(action, payload),
      ui: null
    });
    this.ui = new UI({
      content: this.content,
      renderer: this.renderer,
      settings: this.settings,
      onAction: (action, payload) => this.handleAction(action, payload),
      onSettingsChange: (patch) => this.applySettings(patch)
    });
    this.renderer.ui = this.ui;
    this.bindKeyboard();
    this.bindGlobalActions();
    this.boot();
  }

  bindGlobalActions() {
    document.addEventListener('click', (event) => {
      const target = event.target instanceof Element ? event.target.closest('[data-action]') : null;
      if (!target) return;
      const action = target.dataset.action;
      if (action === 'choice') {
        this.choose(target.dataset.choiceId);
        return;
      }
      this.handleAction(action, { choiceId: target.dataset.choiceId });
    });
  }

  announce(message) {
    this.a11y?.announce(message);
  }

  bindKeyboard() {
    document.addEventListener('keydown', (event) => {
      if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return;
      if (document.querySelector('dialog[open]')) return;
      if (event.key === 'Enter' || event.key === 'ArrowRight') {
        const choices = this.renderer.playView?.querySelectorAll('.vn-choice');
        if (choices && choices.length === 1 && !event.repeat) {
          event.preventDefault();
          choices[0].click();
        }
      }
    });
  }

  async boot() {
    const boot = document.getElementById('vn-boot');
    if (boot) boot.hidden = true;
    try {
      const { content, validation, source } = await loadContentWithFallback();
      this.content = content;
      this.renderer.setContent(content);
      this.ui.content = content;
      this.renderer.setSyncLabel(source === 'api' ? 'Content: API' : `Content: fallback${source.error ? ` (${source.error})` : ''}`);

      const auth = await this.saveSync.checkAuth();
      let restored = null;
      if (auth.authenticated) {
        const backendRun = extractBackendRun(auth.data);
        if (backendRun?.currentScene) restored = backendRunToLocalRun(backendRun, content);
      }
      if (!restored) {
        const loaded = loadFromStorage(window.localStorage, content);
        if (loaded.run) restored = loaded.run;
      }

      if (restored) {
        this.run = restored;
        const scene = getScene(content, currentSceneId(restored));
        const atStart = currentSceneId(restored) === resolveStartScene(content) && restored.path.length <= 1;
        if (scene && (isEndingScene(scene, getChapter(content, scene.chapter)) || restored.ending != null)) {
          this.renderer.showLedger({ run: restored, scene });
        } else if (scene && !atStart) {
          this.renderer.showPlay({ scene, run: restored, pendingVote: restored.vote });
        } else {
          this.renderer.showTitle({ hasSave: true });
        }
      } else {
        this.run = null;
        this.renderer.showTitle({ hasSave: false });
      }

      this.renderer.setSyncLabel(this.saveSync.mode === 'authenticated' ? 'Sync: server' : 'Sync: local');
      this.renderer.setAudioLabel(this.settings.values.audioEnabled ? 'Audio on' : 'Audio off');
      if (validation && validation.warns) this.announce(validation.warns.join(' '));
    } catch (error) {
      this.renderer.setContent(null);
      this.renderer.showTitle();
      this.renderer.setSyncLabel('Content unavailable');
      this.announce(`Unable to load the visual novel: ${error?.message || error}`);
    }
  }

  currentScene() {
    return getScene(this.content, currentSceneId(this.run));
  }

  startNew() {
    if (!this.content) return;
    this.run = createRun(this.content);
    this.pendingVote = null;
    this.lastCodeStatus = null;
    this.persist();
    const scene = this.currentScene();
    if (scene) this.renderer.showPlay({ scene, run: this.run });
    else this.renderer.showTitle({ hasSave: false });
  }

  continueRun() {
    if (!this.run) {
      const loaded = loadFromStorage(window.localStorage, this.content);
      if (loaded.run) this.run = loaded.run;
      else return this.startNew();
    }
    const scene = this.currentScene();
    if (!scene) return this.startNew();
    if (isEndingScene(scene, getChapter(this.content, scene.chapter)) || this.run.ending != null) {
      this.renderer.showLedger({ run: this.run, scene });
    } else {
      this.renderer.showPlay({ scene, run: this.run, pendingVote: this.run.vote });
    }
  }

  async choose(choiceId) {
    const scene = this.currentScene();
    if (!scene) return;
    const choice = scene.choices.find((candidate) => candidate.id === choiceId);
    if (!choice) return;

    const sourceSceneId = currentSceneId(this.run);
    const result = applyChoice(this.run, this.content, choice, scene.id);
    if (!result.advanced) {
      if (result.next?.href) window.location.assign(result.next.href);
      return;
    }

    this.run = result.run;
    this.pendingVote = choice.voteOption !== null && choice.voteOption !== undefined
      ? {
          proposalId: choice.proposalId || scene.vote?.proposalId || '',
          option: choice.voteOption,
          label: choice.text
        }
      : null;

    if (this.saveSync.mode === 'authenticated') {
      const sync = await this.saveSync.postChoice(this.run, choice, choice.voteOption, sourceSceneId);
      if (sync.ok && sync.data) {
        const backendRun = extractBackendRun(sync.data);
        if (backendRun?.currentScene) {
          const converted = backendRunToLocalRun(backendRun, this.content);
          if (converted) this.run = converted;
        }
        if (sync.data.vote) {
          this.pendingVote = {
            proposalId: sync.data.vote.proposalId || this.pendingVote?.proposalId || '',
            option: sync.data.vote.option ?? this.pendingVote?.option ?? choice.voteOption,
            label: sync.data.vote.label || this.pendingVote?.label || choice.text
          };
        }
      } else if (sync.status === 401 || sync.status === 403) {
        this.saveSync.mode = 'local';
      } else if (sync.status === 409) {
        await this.resyncFromServer();
        return;
      } else {
        this.saveSync.mode = 'local';
      }
    }

    this.persist();
    const target = getScene(this.content, currentSceneId(this.run));
    if (target && (isEndingScene(target, getChapter(this.content, target.chapter)) || this.run.ending != null)) {
      this.renderer.showLedger({ run: this.run, scene: target });
    } else if (target) {
      this.renderer.showPlay({ scene: target, run: this.run, pendingVote: this.pendingVote });
    } else {
      this.renderer.showTitle({ hasSave: true });
    }
  }

  handleCodeStatus(beatId, status) {
    if (!beatId) return;
    if (this.lastCodeStatus?.beatId === beatId && this.lastCodeStatus?.status === status) return;
    this.lastCodeStatus = { beatId, status };
    this.run = recordCodeBeat(this.run, this.content, beatId, status);
    this.persist();
    this.renderer.updateCodeStatus(beatId, status);
    this.announce(`Code beat ${beatId} ${status}.`);
  }

  async resyncFromServer() {
    const auth = await this.saveSync.checkAuth();
    if (!auth.authenticated) {
      this.saveSync.mode = 'local';
      return false;
    }
    const backendRun = extractBackendRun(auth.data);
    if (!backendRun?.currentScene) return false;
    const converted = backendRunToLocalRun(backendRun, this.content);
    if (!converted) return false;
    this.run = converted;
    this.persist();
    const scene = this.currentScene();
    if (scene && (isEndingScene(scene, getChapter(this.content, scene.chapter)) || this.run.ending != null)) {
      this.renderer.showLedger({ run: this.run, scene });
    } else if (scene) {
      this.renderer.showPlay({ scene, run: this.run, pendingVote: this.run.vote });
    }
    return true;
  }

  persist() {
    if (!this.run) return;
    saveToStorage(window.localStorage, this.run);
    this.renderer.setSyncLabel(this.saveSync.mode === 'authenticated' ? 'Sync: server' : 'Sync: local');
  }

  async saveNow() {
    this.persist();
    if (this.saveSync.mode === 'authenticated') {
      const auth = await this.saveSync.checkAuth();
      if (auth.authenticated) {
        this.renderer.setSyncLabel('Sync: server (last choice synced)');
        this.announce('Local save written. Server state is in sync with the last choice.');
      } else {
        this.saveSync.mode = 'local';
        this.renderer.setSyncLabel('Sync: local only');
      }
    } else {
      this.renderer.setSyncLabel('Sync: local only');
    }
  }

  async reloadSave() {
    if (this.saveSync.mode === 'authenticated') {
      const auth = await this.saveSync.checkAuth();
      if (auth.authenticated) {
        const backendRun = extractBackendRun(auth.data);
        if (backendRun?.currentScene) {
          const converted = backendRunToLocalRun(backendRun, this.content);
          if (converted) {
            this.run = converted;
            this.persist();
            const scene = this.currentScene();
            if (scene && (isEndingScene(scene, getChapter(this.content, scene.chapter)) || this.run.ending != null)) {
              this.renderer.showLedger({ run: this.run, scene });
            } else if (scene) {
              this.renderer.showPlay({ scene, run: this.run, pendingVote: this.run.vote });
            }
            this.renderer.setSyncLabel('Sync: server (reloaded)');
            return;
          }
        }
      }
    }
    const loaded = loadFromStorage(window.localStorage, this.content);
    if (loaded.run) {
      this.run = loaded.run;
      const scene = this.currentScene();
      if (scene && (isEndingScene(scene, getChapter(this.content, scene.chapter)) || this.run.ending != null)) {
        this.renderer.showLedger({ run: this.run, scene });
      } else if (scene) {
        this.renderer.showPlay({ scene, run: this.run, pendingVote: this.run.vote });
      }
    }
    this.renderer.setSyncLabel('Sync: local only');
  }

  async deleteSave() {
    clearStorage(window.localStorage);
    if (this.saveSync.mode === 'authenticated') {
      const result = await this.saveSync.restart();
      if (result.ok) {
        const auth = await this.saveSync.checkAuth();
        if (auth.authenticated) {
          const backendRun = extractBackendRun(auth.data);
          if (backendRun?.currentScene) {
            this.run = backendRunToLocalRun(backendRun, this.content);
            this.persist();
            const scene = this.currentScene();
            if (scene) this.renderer.showPlay({ scene, run: this.run });
            return;
          }
        }
      }
      this.saveSync.mode = 'local';
    }
    this.startNew();
    this.renderer.setSyncLabel('Sync: local only');
  }

  async restart() {
    let synced = true;
    if (this.saveSync.mode === 'authenticated') {
      const result = await this.saveSync.restart();
      if (!result.ok) synced = false;
      else {
        const auth = await this.saveSync.checkAuth();
        const backendRun = extractBackendRun(auth.data);
        if (backendRun?.currentScene) {
          this.run = backendRunToLocalRun(backendRun, this.content);
          this.persist();
          const scene = this.currentScene();
          if (scene) {
            if (isEndingScene(scene, getChapter(this.content, scene.chapter)) || this.run.ending != null) this.renderer.showLedger({ run: this.run, scene });
            else this.renderer.showPlay({ scene, run: this.run });
            return;
          }
        }
      }
      this.saveSync.mode = 'local';
    }
    this.run = createRun(this.content);
    this.pendingVote = null;
    this.lastCodeStatus = null;
    this.persist();
    const scene = this.currentScene();
    if (scene) this.renderer.showPlay({ scene, run: this.run });
    else this.renderer.showTitle({ hasSave: false });
    if (!synced) this.renderer.setSyncLabel('Sync: unavailable (local only)');
  }

  exportSummary() {
    if (!this.run) return;
    const summary = summarizeRun(this.content, this.run);
    const payload = {
      exportedAt: new Date().toISOString(),
      title: this.content?.manifest?.title || 'The Brass Protocol',
      contentVersion: this.content?.manifest?.version || null,
      run: this.run,
      summary
    };
    try {
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = 'brass-protocol-summary.json';
      document.body.append(anchor);
      anchor.click();
      anchor.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      this.renderer.setExportStatus('Summary exported as brass-protocol-summary.json.');
      this.announce('Run summary exported.');
    } catch (error) {
      this.renderer.setExportStatus(`Export failed: ${error?.message || error}`);
    }
  }

  applySettings(patch) {
    if (patch?.reset) this.settings.reset();
    else this.settings.update(patch);
    const values = this.settings.values;
    this.applySettingsValues(values);
    return values;
  }

  applySettingsValues(values) {
    if (values.audioEnabled) this.audio.enable(values.volume);
    else this.audio.disable();
    this.renderer.setAudioLabel(values.audioEnabled ? 'Audio on' : 'Audio off');
    this.a11y.setReduceMotion(values.reduceMotion);
    if (this.renderer.playView && !this.renderer.playView.hidden) {
      const captions = this.renderer.playView.querySelector('.vn-captions');
      if (captions) captions.hidden = values.captions === false;
      const text = this.renderer.playView.querySelector('.vn-text');
      if (text) text.dataset.speed = values.textSpeed || 'instant';
    }
  }

  toggleAudio() {
    this.applySettings({ audioEnabled: !this.settings.values.audioEnabled });
  }

  handleAction(action, payload = {}) {
    switch (action) {
      case 'begin':
        this.startNew();
        return true;
      case 'continue-run':
        this.continueRun();
        return true;
      case 'choice':
        this.choose(payload.choiceId);
        return true;
      case 'code-status':
        this.handleCodeStatus(payload.beatId, payload.status);
        return true;
      case 'journal':
        this.ui.openJournal({ run: this.run });
        return true;
      case 'codex':
        this.ui.openCodex({ run: this.run });
        return true;
      case 'map':
        this.ui.openMap({ run: this.run });
        return true;
      case 'save':
        this.ui.openSave({ run: this.run, syncLabel: this.saveSync.mode === 'authenticated' ? 'Server session' : 'Local only' });
        return true;
      case 'settings':
        this.ui.openSettings();
        return true;
      case 'help':
        this.ui.openHelp();
        return true;
      case 'restart':
        this.restart();
        return true;
      case 'new-run':
        this.startNew();
        return true;
      case 'save-now':
        this.saveNow();
        return true;
      case 'reload-save':
        this.reloadSave();
        return true;
      case 'delete-save':
        this.deleteSave();
        return true;
      case 'export-summary':
        this.exportSummary();
        return true;
      case 'toggle-audio':
        this.toggleAudio();
        return true;
      case 'dialog-close':
        this.ui.close();
        return true;
      case 'settings-apply':
        this.ui.applySettings();
        return true;
      case 'settings-reset':
        this.ui.resetSettings();
        return true;
      default:
        return false;
    }
  }
}

const app = new App();
window.brassProtocolApp = app;