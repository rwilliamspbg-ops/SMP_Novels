/**
 * Walkthrough progress/preference store.
 *
 * Pure logic with an injectable storage adapter so it can be tested without
 * a browser. The player owns rendering; this owns state and persistence.
 */

const STORAGE_KEY = 'cognoscent.walkthrough.v1';
const VERSION = 1;

const DEFAULT_STATE = {
  version: VERSION,
  currentEntryId: null,
  completedEntries: [],
  codeBeats: {},
  prefs: {
    lineMode: false,
    audio: false,
    textSize: 'default'
  },
  updatedAt: null
};

function memoryStorage() {
  let value = null;
  return {
    getItem(key) {
      return key === STORAGE_KEY ? value : null;
    },
    setItem(key, next) {
      if (key === STORAGE_KEY) value = next;
    },
    removeItem(key) {
      if (key === STORAGE_KEY) value = null;
    }
  };
}

function defaultStorage() {
  if (typeof localStorage !== 'undefined') return localStorage;
  return memoryStorage();
}

function normalizeState(raw) {
  if (!raw || typeof raw !== 'object') return { ...DEFAULT_STATE, updatedAt: new Date().toISOString() };

  const completedEntries = Array.isArray(raw.completedEntries)
    ? [...new Set(raw.completedEntries.filter((id) => typeof id === 'string'))]
    : [];
  const codeBeats = raw.codeBeats && typeof raw.codeBeats === 'object'
    ? raw.codeBeats
    : {};
  const prefs = raw.prefs && typeof raw.prefs === 'object'
    ? { ...DEFAULT_STATE.prefs, ...raw.prefs }
    : { ...DEFAULT_STATE.prefs };

  return {
    version: VERSION,
    currentEntryId: typeof raw.currentEntryId === 'string' ? raw.currentEntryId : null,
    completedEntries,
    codeBeats,
    prefs,
    updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : new Date().toISOString()
  };
}

function load(storage) {
  try {
    const raw = storage.getItem(STORAGE_KEY);
    return raw ? normalizeState(JSON.parse(raw)) : { ...DEFAULT_STATE, updatedAt: new Date().toISOString() };
  } catch {
    return { ...DEFAULT_STATE, updatedAt: new Date().toISOString() };
  }
}

export function createWalkthroughStore({ storage = defaultStorage(), now = () => new Date() } = {}) {
  let state = load(storage);
  const listeners = new Set();

  function persist() {
    try {
      storage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Private mode/quota: keep working in memory.
    }
  }

  function commit(updater) {
    const next = typeof updater === 'function' ? updater(state) : updater;
    if (!next || next === state) return state;
    state = normalizeState(next);
    state.updatedAt = now().toISOString();
    persist();
    for (const listener of listeners) listener(state);
    return state;
  }

  return {
    getState() {
      return state;
    },
    setCurrentEntry(entryId) {
      if (typeof entryId !== 'string') return state;
      return commit((current) => current.currentEntryId === entryId
        ? current
        : { ...current, currentEntryId: entryId });
    },
    completeEntry(entryId) {
      if (typeof entryId !== 'string') return state;
      return commit((current) => current.completedEntries.includes(entryId)
        ? current
        : { ...current, completedEntries: [...current.completedEntries, entryId] });
    },
    completeCodeBeat(beatId, meta = {}) {
      if (typeof beatId !== 'string') return state;
      return commit((current) => {
        const existing = current.codeBeats[beatId] ?? {};
        return {
          ...current,
          codeBeats: {
            ...current.codeBeats,
            [beatId]: {
              ...existing,
              completed: true,
              completedAt: now().toISOString(),
              hintsUsed: Number.isFinite(meta.hintsUsed) ? meta.hintsUsed : (existing.hintsUsed ?? 0),
              assistsUsed: Number.isFinite(meta.assistsUsed) ? meta.assistsUsed : (existing.assistsUsed ?? 0)
            }
          }
        };
      });
    },
    setPref(key, value) {
      if (!Object.prototype.hasOwnProperty.call(DEFAULT_STATE.prefs, key)) return state;
      return commit((current) => current.prefs[key] === value
        ? current
        : { ...current, prefs: { ...current.prefs, [key]: value } });
    },
    reset() {
      state = { ...DEFAULT_STATE, updatedAt: now().toISOString() };
      persist();
      for (const listener of listeners) listener(state);
      return state;
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    }
  };
}

export function computeProgress(state, totalEntries) {
  const total = Number.isFinite(totalEntries) && totalEntries > 0 ? totalEntries : 0;
  const completed = new Set(state?.completedEntries ?? []);
  const codeBeatsCompleted = Object.values(state?.codeBeats ?? {})
    .filter((beat) => beat && beat.completed === true).length;

  return {
    completed: completed.size,
    total,
    percent: total > 0 ? Math.round((completed.size / total) * 100) : 0,
    codeBeatsCompleted
  };
}
