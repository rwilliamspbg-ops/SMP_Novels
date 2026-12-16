/**
 * User preferences: audio off by default, reduced motion (honoring the OS
 * unless the user overrides), text speed, and captions. Persisted locally.
 */

const STORAGE_KEY = 'brass-protocol-settings-v1';

const DEFAULTS = {
  audioEnabled: false,
  volume: 0.35,
  reduceMotion: false,
  textSpeed: 'instant',
  captions: true
};

export class Settings {
  constructor(storage, { onChange, defaults = {} } = {}) {
    this.storage = storage;
    this.onChange = onChange;
    this.values = { ...DEFAULTS, ...defaults };
    this.load();
  }

  load() {
    try {
      const raw = this.storage.getItem(STORAGE_KEY);
      if (!raw) return;
      const saved = JSON.parse(raw);
      for (const key of Object.keys(DEFAULTS)) {
        if (saved[key] !== undefined) this.values[key] = saved[key];
      }
    } catch {
      // Corrupt settings must never block the novel.
    }
  }

  persist() {
    try {
      this.storage.setItem(STORAGE_KEY, JSON.stringify(this.values));
    } catch {
      // Private mode/QUOTA: the session still works with in-memory settings.
    }
  }

  update(patch) {
    Object.assign(this.values, patch);
    this.persist();
    this.onChange?.(this.values);
    return this.values;
  }

  reset() {
    const next = { ...DEFAULTS };
    // Keep the OS reduced-motion default if the user has not chosen explicitly.
    if (typeof this.values.reduceMotion === 'boolean') next.reduceMotion = this.values.reduceMotion;
    this.values = next;
    this.persist();
    this.onChange?.(this.values);
    return this.values;
  }
}

export { DEFAULTS as SETTINGS_DEFAULTS };