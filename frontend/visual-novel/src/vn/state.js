/**
 * Run state and persistence for the Visual Novel pilot.
 *
 * A run is an ordered path of scenes. Choices, flags, votes, endings, and code
 * beats are derived from that path so a save cannot drift from the story. The
 * localStorage key is part of the contract: `ce-vn-save-v1`.
 *
 * The backend uses a flatter run shape (`currentScene`, `choices`, `flags`,
 * `ending`). `backendRunToLocalRun` converts that shape into the path-based
 * run so the same renderer/save logic works authenticated and offline.
 */

import {
  getChapter,
  getScene,
  isEndingScene,
  normalizeContent,
  resolveChoice,
  resolveEnding,
  resolveStartScene
} from './resolve.js';

export const SAVE_KEY = 'ce-vn-save-v1';
export const SAVE_VERSION = 1;

const nowIso = (now) => (now instanceof Date ? now.toISOString() : new Date(now || Date.now()).toISOString());

function asArray(value) {
  return Array.isArray(value) ? value : [];
}

function dedupe(values) {
  return [...new Set(values.filter((value) => value !== null && value !== undefined && value !== ''))];
}

function ensureNormalized(content) {
  return content && content.sceneIndex instanceof Map ? content : normalizeContent(content);
}

export function createRun(content, startSceneId, options = {}) {
  const normalized = ensureNormalized(content);
  const start = startSceneId || resolveStartScene(normalized);
  if (!start) throw new Error('Cannot create a run: no start scene.');
  const scene = getScene(normalized, start);
  if (!scene) throw new Error(`Unknown start scene: ${start}`);
  return {
    version: SAVE_VERSION,
    currentSceneId: scene.id,
    path: [{ sceneId: scene.id, choiceId: null, flags: [], at: nowIso(options.now) }],
    flags: [],
    codeBeats: [],
    vote: null,
    ending: null,
    hintsUsed: 0,
    aiUsed: false,
    savedAt: nowIso(options.now)
  };
}

export function currentSceneId(run) {
  return run?.path?.length ? run.path[run.path.length - 1].sceneId : run?.currentSceneId || null;
}

function deriveRun(content, base) {
  const normalized = ensureNormalized(content);
  const path = base.path || [];
  const flags = dedupe(path.flatMap((step) => asArray(step.flags)));
  const voteStep = [...path].reverse().find((step) => step.voteOption !== null && step.voteOption !== undefined);
  const vote = voteStep
    ? {
        proposalId: voteStep.voteProposalId || '',
        option: voteStep.voteOption,
        label: voteStep.voteLabel || '',
        choiceId: voteStep.choiceId || null,
        at: voteStep.at || null
      }
    : null;
  const current = getScene(normalized, path[path.length - 1]?.sceneId);
  const chapter = getChapter(normalized, current?.chapter);
  const ending = isEndingScene(current, chapter)
    ? (base.ending ?? resolveEnding(current, chapter))
    : null;
  return {
    ...base,
    currentSceneId: current?.id || null,
    flags,
    vote,
    ending,
    savedAt: base.savedAt || nowIso()
  };
}

/**
 * Apply a choice. Link-only choices do not advance the path; they return a
 * navigation object for the caller to follow.
 */
export function applyChoice(run, content, choice, sceneId, options = {}) {
  const normalized = ensureNormalized(content);
  const resolved = resolveChoice(choice, normalized.sceneIndex);
  if (resolved.next.kind === 'link') {
    return { run, next: resolved.next, advanced: false };
  }
  if (resolved.next.kind !== 'scene') {
    throw new Error(`Choice ${choice?.id} in ${sceneId} targets an unknown scene.`);
  }
  const scene = getScene(normalized, sceneId);
  const step = {
    sceneId: resolved.next.sceneId,
    choiceId: choice.id,
    flags: asArray(choice.flags).map(String),
    voteOption: resolved.voteOption,
    voteProposalId: choice.voteProposalId || scene?.vote?.proposalId || null,
    voteLabel: choice.text,
    at: nowIso(options.now)
  };
  const next = deriveRun(normalized, {
    ...run,
    path: [...run.path, step],
    savedAt: step.at
  });
  return { run: next, next: resolved.next, advanced: true };
}

export function recordCodeBeat(run, content, beatId, status, options = {}) {
  if (status !== 'completed' && status !== 'skipped') {
    throw new Error('Code beat status must be "completed" or "skipped".');
  }
  const normalized = ensureNormalized(content);
  const codeBeats = asArray(run.codeBeats).filter((beat) => beat.id !== beatId);
  codeBeats.push({
    id: beatId,
    status,
    at: nowIso(options.now)
  });
  return deriveRun(normalized, {
    ...run,
    codeBeats,
    savedAt: codeBeats[codeBeats.length - 1].at
  });
}

export function serializeRun(run) {
  return JSON.stringify(run);
}

function isValidRun(run, content) {
  if (!run || typeof run !== 'object') return false;
  if (run.version !== SAVE_VERSION) return false;
  const path = Array.isArray(run.path) ? run.path : [];
  if (path.length === 0) return false;
  for (const step of path) {
    if (!step || !step.sceneId || !getScene(content, step.sceneId)) return false;
  }
  if (!Array.isArray(run.flags) || !Array.isArray(run.codeBeats)) return false;
  if (run.vote !== null && typeof run.vote !== 'object') return false;
  return true;
}

function migrateLegacyRun(run, content) {
  if (!run || typeof run !== 'object') return null;
  if (Array.isArray(run.path)) return isValidRun(run, content) ? run : null;
  if (run.currentScene && Array.isArray(run.choices) && !run.path) {
    return backendRunToLocalRun(run, content);
  }
  if (run.version !== undefined && run.version !== SAVE_VERSION) return null;
  if (!run.currentSceneId && !run.currentScene) return null;

  const path = [];
  if (Array.isArray(run.choices)) {
    for (const choice of run.choices) {
      if (!choice || !choice.sceneId) continue;
      path.push({
        sceneId: choice.sceneId,
        choiceId: choice.choiceId || choice.id || null,
        flags: asArray(choice.flags),
        voteOption: choice.voteOption ?? null,
        voteProposalId: choice.voteProposalId || null,
        voteLabel: choice.voteLabel || choice.text || '',
        at: choice.at || null
      });
    }
  }
  const currentId = run.currentSceneId || run.currentScene;
  if (path.length === 0 || path[path.length - 1].sceneId !== currentId) {
    path.push({ sceneId: currentId, choiceId: null, flags: [], at: null });
  }
  const migrated = {
    version: SAVE_VERSION,
    path,
    flags: dedupe([...(run.flags || []), ...path.flatMap((step) => asArray(step.flags))]),
    codeBeats: asArray(run.codeBeats),
    vote: run.vote || null,
    ending: run.ending || null,
    hintsUsed: Number(run.hintsUsed) || 0,
    aiUsed: Boolean(run.aiUsed),
    savedAt: run.savedAt || new Date().toISOString()
  };
  return isValidRun(migrated, content) ? migrated : null;
}

export function parseSave(json, content) {
  if (typeof json !== 'string' || !json.trim()) return null;
  let parsed;
  try {
    parsed = JSON.parse(json);
  } catch {
    return null;
  }
  const normalized = ensureNormalized(content);
  const run = migrateLegacyRun(parsed, normalized);
  if (!run) return null;
  return deriveRun(normalized, run);
}

export function saveToStorage(storage, run, key = SAVE_KEY) {
  try {
    storage.setItem(key, serializeRun(run));
    return true;
  } catch {
    return false;
  }
}

export function loadFromStorage(storage, content, key = SAVE_KEY) {
  let raw = null;
  try {
    raw = storage.getItem(key);
  } catch {
    return { run: null, error: 'Storage is unavailable.' };
  }
  if (!raw) return { run: null, error: null };
  const run = parseSave(raw, content);
  if (!run) {
    return { run: null, error: 'The saved run could not be read.' };
  }
  return { run, error: null };
}

export function clearStorage(storage, key = SAVE_KEY) {
  try {
    storage.removeItem(key);
    return true;
  } catch {
    return false;
  }
}

/**
 * Convert the backend run shape (`currentScene`, `choices`, `flags`, `ending`)
 * into the path-based local run. Code beats are inferred: a code beat is
 * completed when the path has moved past its scene; a run still sitting on
 * the code scene omits it so the challenge is shown again.
 */
export function backendRunToLocalRun(backendRun, content) {
  const normalized = ensureNormalized(content);
  const startId = normalized.manifest.startScene || resolveStartScene(normalized);
  if (!startId) return null;
  const steps = [{ sceneId: startId, choiceId: null, flags: [], at: null }];
  const flags = new Set();

  for (const entry of asArray(backendRun?.choices)) {
    const scene = getScene(normalized, entry?.sceneId);
    const choice = scene?.choices.find((candidate) => candidate.id === entry?.choiceId)
      || (Number.isInteger(entry?.choiceIndex) ? scene?.choices[entry.choiceIndex] : null);
    if (!scene || !choice) continue;
    let targetId = null;
    if (choice.ending) targetId = scene.id;
    else if (choice.next) targetId = choice.next;
    if (!targetId) continue;
    const target = getScene(normalized, targetId);
    if (!target) continue;
    steps.push({
      sceneId: target.id,
      choiceId: choice.id,
      flags: asArray(choice.flags).map(String),
      voteOption: entry.voteOption ?? choice.voteOption ?? null,
      voteProposalId: choice.proposalId || scene.vote?.proposalId || null,
      voteLabel: choice.text,
      at: entry.at || null
    });
    for (const flag of asArray(choice.flags)) flags.add(flag);
  }

  const current = getScene(normalized, backendRun?.currentScene);
  if (current && steps.at(-1)?.sceneId !== current.id) {
    steps.push({ sceneId: current.id, choiceId: null, flags: [], at: null });
  }

  const codeBeats = [];
  steps.forEach((step, index) => {
    const scene = getScene(normalized, step.sceneId);
    if (scene?.codeBeat && index < steps.length - 1) {
      codeBeats.push({ id: scene.codeBeat, status: 'completed', at: step.at });
    }
  });

  const voteStep = [...steps].reverse().find((step) => step.voteOption !== null && step.voteOption !== undefined);
  const vote = voteStep
    ? {
        proposalId: voteStep.voteProposalId || '',
        option: voteStep.voteOption,
        label: voteStep.voteLabel || '',
        choiceId: voteStep.choiceId || null,
        at: voteStep.at || null
      }
    : null;

  const ending = backendRun?.ending
    || (current && (current.ending === true || positiveEndingNumber(current.ending))
      ? positiveEndingNumber(current.ending)
      : null);

  return {
    version: SAVE_VERSION,
    path: steps,
    flags: dedupe([...flags, ...Object.keys(backendRun?.flags && typeof backendRun.flags === 'object' ? backendRun.flags : {})]),
    codeBeats,
    vote,
    ending,
    hintsUsed: 0,
    aiUsed: false,
    savedAt: backendRun?.updatedAt || new Date().toISOString()
  };
}

function positiveEndingNumber(value) {
  const number = Number(value);
  return Number.isInteger(number) && number > 0 ? number : null;
}