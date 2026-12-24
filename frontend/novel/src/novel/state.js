/**
 * Run state for the unified novel shell.
 *
 * One save shape, versioned, local-first. The run records the current entry,
 * the unique visited path, flags, votes, code beats, and the ending. Choices
 * are pure: applyChoice returns a new run and never mutates the old one.
 */

export const SAVE_VERSION = 1;
export const STORAGE_KEY = 'brass-protocol-novel-save-v1';

const now = () => new Date().toISOString();

export function getEntry(content, entryId) {
  if (!content || !entryId) return null;
  return content.entries.find((entry) => entry.id === entryId) || null;
}

export function getEntriesByChapter(content) {
  const chapters = content.chapters?.length
    ? content.chapters
    : [...new Map(content.entries.map((entry) => [String(entry.number), entry])).values()].map((entry) => ({
        number: entry.number,
        title: entry.title,
        ending: entry.ending || null
      }));

  return chapters.map((chapter) => {
    const entries = content.entries.filter(
      (entry) => String(entry.number) === String(chapter.number) || entry.chapterNumber === chapter.number
    );
    return { ...chapter, entries };
  });
}

export function isEndingEntry(content, entryId) {
  const entry = getEntry(content, entryId);
  return Boolean(entry && (entry.ending || content.endings?.[entryId]));
}

export function createRun(content) {
  const startEntry = content.startEntry;
  return {
    version: SAVE_VERSION,
    novelId: content.novelId,
    startedAt: now(),
    updatedAt: now(),
    currentEntry: startEntry,
    path: startEntry ? [startEntry] : [],
    flags: {},
    votes: {},
    codeBeats: {},
    ending: null,
    log: []
  };
}

function normalizeRun(run) {
  if (!run || typeof run !== 'object') return null;
  return {
    ...run,
    version: run.version ?? SAVE_VERSION,
    path: Array.isArray(run.path) ? run.path : [],
    flags: run.flags && typeof run.flags === 'object' ? run.flags : {},
    votes: run.votes && typeof run.votes === 'object' ? run.votes : {},
    codeBeats: run.codeBeats && typeof run.codeBeats === 'object' ? run.codeBeats : {},
    log: Array.isArray(run.log) ? run.log : [],
    ending: run.ending == null ? null : String(run.ending)
  };
}

function commitAdvance(run, content, entryId, choice, entry) {
  const nextEntry = getEntry(content, entryId);
  if (!nextEntry) return { mode: 'error', message: `Unknown scene: ${entryId}` };

  const path = run.path.includes(entryId) ? run.path : [...run.path, entryId];
  const flags = { ...run.flags };
  for (const flag of Array.isArray(choice.flags) ? choice.flags : Object.keys(choice.flags || {})) {
    if (typeof flag === 'string') flags[flag] = true;
  }
  for (const [key, value] of Object.entries(choice.flags || {})) {
    if (!Array.isArray(choice.flags)) flags[key] = value;
  }
  const votes = { ...run.votes };

  if (choice.voteOption !== null && choice.voteOption !== undefined && choice.voteOption !== '') {
    const proposalId = choice.proposalId || entry.vote?.proposalId || '';
    if (proposalId) {
      votes[proposalId] = {
        option: Number(choice.voteOption),
        label: choice.text,
        entryId: entry.id,
        at: now()
      };
    }
  }

  const ending = nextEntry.ending ? String(nextEntry.ending) : null;
  const updated = {
    ...run,
    currentEntry: entryId,
    path,
    flags,
    votes,
    ending,
    updatedAt: now(),
    log: [
      ...run.log,
      { at: now(), entryId: entry.id, choiceId: choice.id, next: entryId }
    ]
  };

  return { mode: 'advance', run: updated, next: nextEntry, ending };
}

/**
 * Apply a choice in the current entry.
 * Returns:
 *   { mode: 'advance', run, next, ending }
 *   { mode: 'link', run, choice }        // prototype-only handoff, no state change
 *   { mode: 'error', message }
 */
export function applyChoice(run, content, choice) {
  const entry = getEntry(content, run.currentEntry);
  if (!entry) return { mode: 'error', message: 'Current scene is missing.' };
  if (!choice) return { mode: 'error', message: 'Missing choice.' };

  const matches = entry.choices.some((candidate) => candidate.id === choice.id);
  if (!matches) return { mode: 'error', message: `Choice not available in this scene: ${choice.id}` };

  if (choice.link) {
    return { mode: 'link', run, choice };
  }

  const target = choice.next || entry.continueTo;
  if (!target) return { mode: 'error', message: `Choice ${choice.id} has no target scene.` };

  return commitAdvance(run, content, target, choice, entry);
}

/** Continue from a non-interactive cold open (e.g. the prologue). */
export function advanceFromEntry(run, content, entryId = run.currentEntry) {
  const entry = getEntry(content, entryId);
  if (!entry) return { mode: 'error', message: 'Current scene is missing.' };
  if (entry.choices.length) {
    return { mode: 'error', message: 'This scene offers choices; choose one instead.' };
  }
  if (!entry.continueTo) return { mode: 'error', message: 'This scene has no continuation.' };
  return commitAdvance(run, content, entry.continueTo, { id: 'continue', next: entry.continueTo, flags: {}, text: 'Continue' }, entry);
}

export function recordCodeBeat(run, content, beatId, status) {
  const beatExists = content.entries.some((entry) => entry.codeBeat === beatId);
  if (!beatExists) return { mode: 'error', message: `Unknown code beat: ${beatId}` };

  if (status !== 'completed' && status !== 'failed') {
    return { mode: 'error', message: `Unknown code beat status: ${status}` };
  }

  const previous = run.codeBeats[beatId];
  const codeBeats = {
    ...run.codeBeats,
    [beatId]: {
      status,
      attempts: (previous?.attempts || 0) + (status === 'failed' ? 1 : 0),
      at: now()
    }
  };

  return {
    mode: 'advance',
    run: { ...run, codeBeats, updatedAt: now() },
    codeBeats
  };
}

export function summarizeRun(content, run) {
  const visited = new Set(run.path);
  const chapters = getEntriesByChapter(content).map((chapter) => {
    const chapterEntries = chapter.entries || content.entries.filter(
      (entry) => String(entry.number) === String(chapter.number)
    );
    const isVisited = chapterEntries.some((entry) => visited.has(entry.id));
    const endingEntry = content.endings?.[run.ending];
    const isEnding = Boolean(endingEntry && chapterEntries.some((entry) => entry.id === endingEntry.entry));
    return {
      number: chapter.number,
      title: chapter.title,
      status: isEnding ? 'ending' : isVisited ? 'visited' : 'locked',
      ending: isEnding ? run.ending : null,
      sceneCount: chapterEntries.length
    };
  });

  const endingEntry = run.ending ? content.endings?.[run.ending] : null;
  return {
    chapters,
    ending: endingEntry
      ? { id: run.ending, entry: endingEntry.entry, title: endingEntry.title || `Ending ${run.ending}` }
      : null,
    votes: run.votes,
    codeBeats: run.codeBeats,
    entriesVisited: run.path.length,
    choicesMade: run.log.length,
    flags: Object.keys(run.flags).length
  };
}

export function saveToStorage(storage, run) {
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify({ version: SAVE_VERSION, savedAt: now(), run }));
    return true;
  } catch {
    return false;
  }
}

export function loadFromStorage(storage, content) {
  let raw = null;
  try {
    raw = storage.getItem(STORAGE_KEY);
  } catch {
    return { error: 'Local storage is unavailable.' };
  }
  if (!raw) return { run: null };

  try {
    const payload = JSON.parse(raw);
    const candidate = payload?.run || payload;
    const run = normalizeRun(candidate);
    if (!run) return { error: 'Save is empty or malformed.' };
    if (run.version !== SAVE_VERSION) return { error: `Save version ${run.version} is not supported.` };
    if (content?.novelId && run.novelId !== content.novelId) {
      return { error: 'Save belongs to a different novel.' };
    }
    if (!getEntry(content, run.currentEntry)) return { error: 'Save points to a missing scene.' };
    return { run, savedAt: payload.savedAt || run.updatedAt };
  } catch (error) {
    return { error: `Save could not be read: ${error.message}` };
  }
}

export function clearStorage(storage) {
  try {
    storage.removeItem(STORAGE_KEY);
    return true;
  } catch {
    return false;
  }
}

export function exportSummary(content, run) {
  return {
    exportedAt: now(),
    novelId: content.novelId,
    title: content.title,
    contentVersion: content.version || null,
    source: content.source,
    run,
    summary: summarizeRun(content, run)
  };
}

export function importRun(json, content) {
  let payload;
  try {
    payload = typeof json === 'string' ? JSON.parse(json) : json;
  } catch (error) {
    return { error: `Export is not valid JSON: ${error.message}` };
  }
  const candidate = payload?.run || payload;
  const run = normalizeRun(candidate);
  if (!run) return { error: 'Export contains no run.' };
  if (run.version !== SAVE_VERSION) return { error: `Export version ${run.version} is not supported.` };
  if (content?.novelId && run.novelId !== content.novelId) {
    return { error: 'Export belongs to a different novel.' };
  }
  if (!getEntry(content, run.currentEntry)) return { error: 'Export points to a missing scene.' };
  return { run };
}