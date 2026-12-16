/**
 * Preferences for the Visual Novel pilot. Audio is off by default; the app
 * never creates an AudioContext until the reader explicitly enables it.
 */

export const SETTINGS_KEY = 'ce-vn-settings-v1';
export const SETTINGS_VERSION = 1;

export const DEFAULT_SETTINGS = Object.freeze({
  audioEnabled: false,
  volume: 0.35,
  textSpeed: 'instant',
  captions: true,
  reduceMotion: 'auto'
});

const STORAGE_FALLBACK = {
  getItem: () => null,
  setItem: () => {},
  removeItem: () => {}
};

function normalize(raw) {
  const values = { ...DEFAULT_SETTINGS, ...raw };
  if (!['instant', 'normal', 'slow'].includes(values.textSpeed)) values.textSpeed = 'instant';
  const volume = Number(values.volume);
  values.volume = Number.isFinite(volume) ? Math.min(1, Math.max(0, volume)) : DEFAULT_SETTINGS.volume;
  if (typeof values.captions !== 'boolean') values.captions = DEFAULT_SETTINGS.captions;
  if (values.reduceMotion !== 'auto' && values.reduceMotion !== 'on' && values.reduceMotion !== 'off') {
    values.reduceMotion = DEFAULT_SETTINGS.reduceMotion;
  }
  return values;
}

export class Settings {
  constructor(storageOrOptions, listeners = []) {
    const storage = storageOrOptions && typeof storageOrOptions === 'object' && 'storage' in storageOrOptions
      ? storageOrOptions.storage
      : storageOrOptions;
    this.storage = storage || STORAGE_FALLBACK;
    this.listeners = listeners;
    this._values = this.read();
  }

  read() {
    try {
      const raw = this.storage.getItem(SETTINGS_KEY);
      if (!raw) return { ...DEFAULT_SETTINGS };
      const parsed = JSON.parse(raw);
      const values = parsed && typeof parsed === 'object' && parsed.values && typeof parsed.values === 'object'
        ? parsed.values
        : parsed;
      return normalize(values);
    } catch {
      return { ...DEFAULT_SETTINGS };
    }
  }

  get values() {
    return this._values;
  }

  update(patch) {
    this._values = normalize({ ...this._values, ...(patch || {}) });
    try {
      this.storage.setItem(SETTINGS_KEY, JSON.stringify({ version: SETTINGS_VERSION, values: this._values }));
    } catch {
      // Storage unavailable: the in-memory preference still applies for the session.
    }
    this.listeners.forEach((listener) => listener(this._values));
    return this._values;
  }

  reset() {
    this._values = { ...DEFAULT_SETTINGS };
    try {
      this.storage.removeItem(SETTINGS_KEY);
    } catch {
      // ignore
    }
    this.listeners.forEach((listener) => listener(this._values));
    return this._values;
  }
}