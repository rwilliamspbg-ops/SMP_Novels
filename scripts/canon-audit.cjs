#!/usr/bin/env node
'use strict';

/**
 * canon-audit.cjs — repeatable content-canon audit for The Brass Protocol.
 *
 * Read-only. Compares the walkthrough manifest, unified manifest, visual-novel
 * manifest, canonical manuscript, and the narrative graph. Exits 0 when the
 * bundle is structurally valid with zero hash mismatches and zero duplicate ids
 * (known prototype scope such as unmapped ch6-38 is reported, not fatal).
 *
 * Usage: node scripts/canon-audit.cjs [--json]
 */

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const ROOT = path.resolve(__dirname, '..');

const PATHS = {
  walkthroughManifest: 'content/walkthrough/manifest.json',
  unifiedManifest: 'content/unified/manifest.json',
  visualNovelManifest: 'content/visual-novel/manifest.json',
  manuscript: 'backend/src/content/manuscript.json',
  narrativeData: 'backend/src/narrativeData.js',
  narrativeLoader: 'backend/src/narrative-loader.js',
};

const EXPECTED = {
  walkthroughEntries: 40,
  unifiedEntries: 15,
  unifiedCanonicalEntries: 6,
  visualNovelChapters: 5,
  visualNovelScenes: 14,
  manuscriptChapters: 40,
};

const errors = [];
const warnings = [];
const hashMismatches = [];
const duplicates = [];
const walkChecks = [];
const unifiedChecks = [];

function addError(type, message, detail = {}) {
  errors.push({ type, message, ...detail, message });
}

function addWarning(type, message, detail = {}) {
  warnings.push({ type, message, ...detail });
}

function sha256(data) {
  return crypto.createHash('sha256').update(data).digest('hex');
}

function readJsonFile(rel) {
  const abs = path.join(ROOT, rel);
  if (!fs.existsSync(abs)) {
    addError('missing-file', `Required file not found: ${rel}`, { path: rel });
    return null;
  }
  let text;
  try {
    text = fs.readFileSync(abs, 'utf8');
  } catch (e) {
    addError('unreadable-file', `Could not read ${rel}: ${e.message}`, { path: rel, message: e.message });
    return null;
  }
  try {
    return JSON.parse(text);
  } catch (e) {
    addError('malformed-json', `Invalid JSON in ${rel}: ${e.message}`, { path: rel, message: e.message });
    return null;
  }
}

/**
 * Hash the prose payload of a body file. The repo's bodies embed their own
 * sha256 of the `text` field, and content/unified/tools/build.mjs validates
 * sha256(body.text) against the manifest — so that is the canonical target.
 * Fall back to raw file bytes for bodies without a text field.
 */
function inspectBody(abs, displayRel) {
  if (!fs.existsSync(abs)) {
    addError('missing-file', `Body file not found: ${displayRel}`, { path: displayRel });
    return { exists: false };
  }
  let raw;
  try {
    raw = fs.readFileSync(abs);
  } catch (e) {
    addError('unreadable-file', `Could not read ${displayRel}: ${e.message}`, { path: displayRel, message: e.message });
    return { exists: false };
  }
  let parsed;
  try {
    parsed = JSON.parse(raw.toString('utf8'));
  } catch (e) {
    addError('malformed-json-body', `Body file is not valid JSON: ${displayRel}`, {
      path: displayRel,
      message: e.message,
    });
    return { exists: false, rawHash: sha256(raw) };
  }
  if (parsed && typeof parsed.text === 'string') {
    return {
      exists: true,
      hash: sha256(parsed.text),
      target: 'body.text',
      parsed,
      declaredSha256: typeof parsed.sha256 === 'string' ? parsed.sha256 : null,
    };
  }
  return {
    exists: true,
    hash: sha256(raw),
    target: 'raw-file-bytes',
    parsed,
    declaredSha256: typeof parsed.sha256 === 'string' ? parsed.sha256 : null,
  };
}

function findDuplicates(items, keyOf) {
  const counts = new Map();
  for (const item of items) {
    const key = String(keyOf(item));
    counts.set(key, (counts.get(key) || 0) + 1);
  }
  return [...counts.entries()]
    .filter(([, count]) => count > 1)
    .map(([id, count]) => ({ id, count }));
}

function collectDuplicates(source, items, keyOf) {
  for (const group of findDuplicates(items, keyOf)) {
    duplicates.push({ source, id: group.id, count: group.count });
  }
}

function isChapterLike(value) {
  return (
    value &&
    typeof value === 'object' &&
    !Array.isArray(value) &&
    (value.id !== undefined || value.number !== undefined) &&
    Array.isArray(value.choices)
  );
}

function normalizeChapters(mod) {
  if (Array.isArray(mod)) return mod.filter(isChapterLike);
  if (mod && Array.isArray(mod.chapters)) return mod.chapters.filter(isChapterLike);
  if (mod && mod.chapters && typeof mod.chapters === 'object') {
    return Object.values(mod.chapters).filter(isChapterLike);
  }
  if (mod && typeof mod.getAllChapters === 'function') {
    try {
      return normalizeChapters(mod.getAllChapters());
    } catch {
      return [];
    }
  }
  // A raw graph object (e.g. getAllNarrativeChapters()) keyed by chapter number.
  if (mod && typeof mod === 'object') {
    const values = Object.values(mod);
    if (values.length > 0 && values.every(isChapterLike)) return values;
  }
  return [];
}

function requireNarrativeBaseline() {
  const abs = path.join(ROOT, PATHS.narrativeData);
  if (!fs.existsSync(abs)) {
    addError('missing-file', `Required narrative module not found: ${PATHS.narrativeData}`, { path: PATHS.narrativeData });
    return null;
  }
  let mod;
  try {
    mod = require(abs);
  } catch (e) {
    addError('narrative-load-failed', `Failed to load ${PATHS.narrativeData}: ${e.message}`, { message: e.message });
    return null;
  }
  const chapters = normalizeChapters(mod);
  if (chapters.length === 0) {
    addError('narrative-empty', `${PATHS.narrativeData} exports no chapters`, { module: PATHS.narrativeData });
    return null;
  }
  const ids = chapters.map((c) => c.id ?? c.number);
  const dupGroups = findDuplicates(chapters, (c) => c.id ?? c.number);
  if (dupGroups.length > 0) {
    addError('duplicate-ids', `${PATHS.narrativeData} has duplicate chapter ids`, { ids: dupGroups });
  }
  const choices = chapters.reduce((total, c) => total + (Array.isArray(c.choices) ? c.choices.length : 0), 0);
  const terminals = chapters
    .filter((c) => !Array.isArray(c.choices) || c.choices.length === 0)
    .map((c) => c.id ?? c.number);
  return {
    module: PATHS.narrativeData,
    status: 'loaded',
    exportKeys: Object.keys(mod),
    shape: mod && mod.chapters && !Array.isArray(mod.chapters) ? 'object map keyed by chapter number' : 'array',
    chapters: chapters.length,
    choices,
    terminals,
    chapterList: chapters,
  };
}

function requireComposedNarrative() {
  const abs = path.join(ROOT, PATHS.narrativeLoader);
  if (!fs.existsSync(abs)) {
    return { status: 'unavailable', module: PATHS.narrativeLoader, reason: `${PATHS.narrativeLoader} not found` };
  }
  let loader;
  try {
    loader = require(abs);
  } catch (e) {
    return { status: 'unavailable', module: PATHS.narrativeLoader, reason: `require failed: ${e.message}` };
  }
  if (typeof loader.getNarrativeManifest !== 'function') {
    return { status: 'unavailable', module: PATHS.narrativeLoader, reason: 'getNarrativeManifest export not found' };
  }
  let manifest;
  try {
    manifest = loader.getNarrativeManifest();
  } catch (e) {
    return { status: 'unavailable', module: PATHS.narrativeLoader, reason: `getNarrativeManifest failed: ${e.message}` };
  }
  let chapters = null;
  if (typeof loader.getAllNarrativeChapters === 'function') {
    try {
      chapters = normalizeChapters(loader.getAllNarrativeChapters());
    } catch {
      chapters = null;
    }
  }
  if (!chapters || chapters.length === 0) {
    return { status: 'unavailable', module: PATHS.narrativeLoader, reason: 'could not materialize the composed chapter list', manifest };
  }
  const dupGroups = findDuplicates(chapters, (c) => c.id ?? c.number);
  if (dupGroups.length > 0) {
    addError('duplicate-ids', 'composed narrative graph has duplicate chapter ids', { ids: dupGroups });
  }
  const choices = chapters.reduce((total, c) => total + (Array.isArray(c.choices) ? c.choices.length : 0), 0);
  const terminals = chapters
    .filter((c) => !Array.isArray(c.choices) || c.choices.length === 0)
    .map((c) => c.id ?? c.number);
  return {
    status: 'loaded',
    module: PATHS.narrativeLoader,
    source: manifest.source || 'expanded',
    enabled: manifest.enabled !== false,
    chapters: chapters.length,
    choices,
    terminals,
    manifest,
    chapterList: chapters,
  };
}

// ---------------------------------------------------------------------------
// Load and validate sources
// ---------------------------------------------------------------------------

const walkManifest = readJsonFile(PATHS.walkthroughManifest);
let walkEntries = [];
if (walkManifest) {
  if (!Array.isArray(walkManifest.entries)) {
    addError('malformed-manifest', 'walkthrough manifest has no entries array', { path: PATHS.walkthroughManifest });
  } else {
    walkEntries = walkManifest.entries;
    if (walkEntries.length !== EXPECTED.walkthroughEntries) {
      addError(
        'unexpected-count',
        `walkthrough manifest has ${walkEntries.length} entries; expected ${EXPECTED.walkthroughEntries}`,
        { expected: EXPECTED.walkthroughEntries, actual: walkEntries.length }
      );
    }
    if (typeof walkManifest.bodyRoot !== 'string' || walkManifest.bodyRoot.length === 0) {
      addError('malformed-manifest', 'walkthrough manifest has no bodyRoot', { path: PATHS.walkthroughManifest });
    }
    const bodyRoot = walkManifest.bodyRoot || 'backend/src/content/manuscript';
    walkEntries.forEach((entry, index) => {
      const label = `walkthrough entry ${entry && entry.id !== undefined ? entry.id : `#${index}`}`;
      if (!entry || typeof entry !== 'object') {
        addError('malformed-entry', `${label} is not an object`);
        return;
      }
      for (const field of ['id', 'title', 'body', 'sha256', 'scene']) {
        if (typeof entry[field] !== 'string' || entry[field].length === 0) {
          addError('malformed-entry', `${label} missing non-empty string field "${field}"`, { field });
        }
      }
      if (entry.number === undefined || entry.number === null) {
        addError('malformed-entry', `${label} missing "number"`);
      }
      if (entry.codeBeatId !== undefined && entry.codeBeatId !== null && typeof entry.codeBeatId !== 'string') {
        addError('malformed-entry', `${label} has a non-string codeBeatId`);
      }
      if (typeof entry.sha256 === 'string' && !/^[0-9a-f]{64}$/.test(entry.sha256)) {
        addError('malformed-entry', `${label} sha256 is not a 64-character lowercase hex digest`);
      }
      if (typeof entry.body === 'string' && entry.body.length > 0) {
        const abs = path.resolve(ROOT, bodyRoot, entry.body);
        const display = path.relative(ROOT, abs).split(path.sep).join('/');
        const info = inspectBody(abs, display);
        const ok = info.exists && info.hash === entry.sha256;
        walkChecks.push({
          id: entry.id,
          body: display,
          expected: entry.sha256,
          actual: info.hash || null,
          target: info.target || null,
          ok,
        });
        if (info.exists && info.hash !== entry.sha256) {
          hashMismatches.push({
            source: 'walkthrough',
            id: entry.id,
            path: display,
            expected: entry.sha256,
            actual: info.hash,
            target: info.target,
          });
          addError(
            'hash-mismatch',
            `walkthrough ${entry.id}: sha256(${info.target}) ${info.hash} != manifest ${entry.sha256}`,
            { id: entry.id, path: display, expected: entry.sha256, actual: info.hash }
          );
        }
        if (info.declaredSha256 && info.declaredSha256 !== entry.sha256) {
          addError(
            'body-declared-hash-mismatch',
            `walkthrough ${entry.id}: body declares ${info.declaredSha256}, manifest says ${entry.sha256}`,
            { id: entry.id, path: display }
          );
        }
      }
    });
  }
}

const unifiedManifest = readJsonFile(PATHS.unifiedManifest);
let unifiedEntries = [];
let canonicalEntries = [];
if (unifiedManifest) {
  if (!Array.isArray(unifiedManifest.entries)) {
    addError('malformed-manifest', 'unified manifest has no entries array', { path: PATHS.unifiedManifest });
  } else {
    unifiedEntries = unifiedManifest.entries;
    if (unifiedEntries.length !== EXPECTED.unifiedEntries) {
      addError(
        'unexpected-count',
        `unified manifest has ${unifiedEntries.length} entries; expected ${EXPECTED.unifiedEntries}`,
        { expected: EXPECTED.unifiedEntries, actual: unifiedEntries.length }
      );
    }
    if (Array.isArray(unifiedManifest.canonicalEntries)) {
      canonicalEntries = unifiedManifest.canonicalEntries;
      if (canonicalEntries.length !== EXPECTED.unifiedCanonicalEntries) {
        addWarning(
          'unexpected-canonical-entries',
          `unified manifest has ${canonicalEntries.length} canonicalEntries; expected ${EXPECTED.unifiedCanonicalEntries}`,
          { expected: EXPECTED.unifiedCanonicalEntries, actual: canonicalEntries.length }
        );
      }
    } else {
      addWarning(
        'no-canonical-entries',
        'unified manifest has no canonicalEntries; falling back to per-entry chapterNumber/anchorEntry'
      );
    }
    unifiedEntries.forEach((entry, index) => {
      const label = `unified entry ${entry && entry.id !== undefined ? entry.id : `#${index}`}`;
      if (!entry || typeof entry !== 'object') {
        addError('malformed-entry', `${label} is not an object`);
        return;
      }
      if (typeof entry.id !== 'string' || entry.id.length === 0) {
        addError('malformed-entry', `${label} missing non-empty string "id"`);
      }
      if (entry.chapterNumber === undefined && entry.number === undefined) {
        addError('malformed-entry', `${label} missing "chapterNumber"/"number"`);
      }
      if (!entry.body || typeof entry.body !== 'object') {
        addError('malformed-entry', `${label} missing "body" object`);
      } else {
        if (typeof entry.body.ref !== 'string' || entry.body.ref.length === 0) {
          addError('malformed-entry', `${label} body missing non-empty string "ref"`);
        }
        if (typeof entry.body.sha256 !== 'string' || !/^[0-9a-f]{64}$/.test(entry.body.sha256)) {
          addError('malformed-entry', `${label} body.sha256 is not a 64-character lowercase hex digest`);
        }
      }
      if (!entry.source || typeof entry.source !== 'object' || typeof entry.source.path !== 'string' || entry.source.path.length === 0) {
        addError('malformed-entry', `${label} missing "source.path"`);
      }
      if (entry.art === undefined || entry.art === null || typeof entry.art !== 'object') {
        addError('malformed-entry', `${label} missing "art" object`);
      }
      if (!Array.isArray(entry.choices)) {
        addError('malformed-entry', `${label} missing "choices" array`);
      }
      if (typeof entry.body?.ref === 'string' && entry.body.ref.length > 0) {
        const abs = path.resolve(ROOT, entry.body.ref);
        const display = path.relative(ROOT, abs).split(path.sep).join('/');
        const info = inspectBody(abs, display);
        const ok = info.exists && info.hash === entry.body.sha256;
        unifiedChecks.push({
          id: entry.id,
          body: display,
          expected: entry.body.sha256,
          actual: info.hash || null,
          target: info.target || null,
          ok,
        });
        if (info.exists && info.hash !== entry.body.sha256) {
          hashMismatches.push({
            source: 'unified',
            id: entry.id,
            path: display,
            expected: entry.body.sha256,
            actual: info.hash,
            target: info.target,
          });
          addError(
            'hash-mismatch',
            `unified ${entry.id}: sha256(${info.target}) ${info.hash} != manifest ${entry.body.sha256}`,
            { id: entry.id, path: display, expected: entry.body.sha256, actual: info.hash }
          );
        }
        if (info.declaredSha256 && info.declaredSha256 !== entry.body.sha256) {
          addError(
            'body-declared-hash-mismatch',
            `unified ${entry.id}: body declares ${info.declaredSha256}, manifest says ${entry.body.sha256}`,
            { id: entry.id, path: display }
          );
        }
      }
      if (typeof entry.source?.path === 'string' && entry.source.path.length > 0) {
        const srcAbs = path.resolve(ROOT, entry.source.path);
        if (!fs.existsSync(srcAbs)) {
          addError('missing-file', `unified ${entry.id} source path not found: ${entry.source.path}`, {
            path: entry.source.path,
          });
        } else if (typeof entry.source.sceneId === 'string' && entry.source.sceneId.length > 0) {
          let doc;
          try {
            doc = JSON.parse(fs.readFileSync(srcAbs, 'utf8'));
          } catch (e) {
            addError('malformed-json-source', `unified ${entry.id} source is not valid JSON: ${entry.source.path}`, {
              path: entry.source.path,
              message: e.message,
            });
            doc = null;
          }
          if (doc) {
            const ids = Array.isArray(doc)
              ? doc.map((s) => s && s.id)
              : Object.values(doc).map((v) => v && v.id);
            if (!ids.includes(entry.source.sceneId)) {
              addError('source-scene-missing', `unified ${entry.id}: source scene ${entry.source.sceneId} not found in ${entry.source.path}`, {
                id: entry.id,
                path: entry.source.path,
                sceneId: entry.source.sceneId,
              });
            }
          }
        } else if (typeof entry.source.entryId === 'string' && entry.source.entryId.length > 0) {
          if (!walkEntries.some((e) => e && e.id === entry.source.entryId)) {
            addError('source-entry-missing', `unified ${entry.id}: source entry ${entry.source.entryId} not found in ${entry.source.path}`, {
              id: entry.id,
              path: entry.source.path,
              entryId: entry.source.entryId,
            });
          }
        }
      }
    });
  }
}

const vnManifest = readJsonFile(PATHS.visualNovelManifest);
let vnChapters = [];
let vnScenes = [];
if (vnManifest) {
  if (!Array.isArray(vnManifest.chapters)) {
    addError('malformed-manifest', 'visual-novel manifest has no chapters array', { path: PATHS.visualNovelManifest });
  } else {
    vnChapters = vnManifest.chapters;
    if (vnChapters.length !== EXPECTED.visualNovelChapters) {
      addError(
        'unexpected-count',
        `visual-novel manifest has ${vnChapters.length} chapters; expected ${EXPECTED.visualNovelChapters}`,
        { expected: EXPECTED.visualNovelChapters, actual: vnChapters.length }
      );
    }
    vnChapters.forEach((chapter, index) => {
      const label = `visual-novel chapter ${chapter && chapter.number !== undefined ? chapter.number : `#${index}`}`;
      if (!chapter || typeof chapter !== 'object') {
        addError('malformed-entry', `${label} is not an object`);
        return;
      }
      if (!Number.isInteger(chapter.number)) {
        addError('malformed-entry', `${label} has a non-integer "number"`);
      }
      if (typeof chapter.title !== 'string' || chapter.title.length === 0) {
        addError('malformed-entry', `${label} missing non-empty string "title"`);
      }
      if (!Array.isArray(chapter.scenes) || chapter.scenes.length === 0) {
        addError('malformed-entry', `${label} missing non-empty "scenes" array`);
        return;
      }
      chapter.scenes.forEach((sceneId, sceneIndex) => {
        if (typeof sceneId !== 'string' || sceneId.length === 0) {
          addError('malformed-entry', `${label} scenes[${sceneIndex}] is not a non-empty string`);
        }
      });
      const fileRel = `content/visual-novel/scenes/ch-${String(chapter.number).padStart(2, '0')}.json`;
      const fileAbs = path.join(ROOT, fileRel);
      if (!fs.existsSync(fileAbs)) {
        addError('missing-file', `visual-novel chapter ${chapter.number} scene file not found: ${fileRel}`, {
          path: fileRel,
        });
        return;
      }
      let doc;
      try {
        doc = JSON.parse(fs.readFileSync(fileAbs, 'utf8'));
      } catch (e) {
        addError('malformed-json-source', `visual-novel scene file is not valid JSON: ${fileRel}`, {
          path: fileRel,
          message: e.message,
        });
        return;
      }
      const ids = Array.isArray(doc) ? doc.map((s) => s && s.id) : Object.values(doc).map((v) => v && v.id);
      for (const sceneId of chapter.scenes) {
        if (!ids.includes(sceneId)) {
          addError('source-scene-missing', `visual-novel chapter ${chapter.number}: scene ${sceneId} not found in ${fileRel}`, {
            chapter: chapter.number,
            sceneId,
            path: fileRel,
          });
        }
      }
    });
    vnScenes = vnChapters.flatMap((chapter) => (Array.isArray(chapter.scenes) ? chapter.scenes : []));
    if (vnScenes.length !== EXPECTED.visualNovelScenes) {
      addError(
        'unexpected-count',
        `visual-novel manifest has ${vnScenes.length} scenes; expected ${EXPECTED.visualNovelScenes}`,
        { expected: EXPECTED.visualNovelScenes, actual: vnScenes.length }
      );
    }
  }
}

const manuscriptDoc = readJsonFile(PATHS.manuscript);
let msChapters = [];
if (manuscriptDoc) {
  if (!Array.isArray(manuscriptDoc.chapters)) {
    addError('malformed-manifest', 'manuscript.json has no chapters array', { path: PATHS.manuscript });
  } else {
    msChapters = manuscriptDoc.chapters;
    if (msChapters.length !== EXPECTED.manuscriptChapters) {
      addError(
        'unexpected-count',
        `manuscript.json has ${msChapters.length} chapters; expected ${EXPECTED.manuscriptChapters}`,
        { expected: EXPECTED.manuscriptChapters, actual: msChapters.length }
      );
    }
    msChapters.forEach((chapter, index) => {
      const label = `manuscript chapter ${chapter && chapter.id !== undefined ? chapter.id : `#${index}`}`;
      if (!chapter || typeof chapter !== 'object') {
        addError('malformed-entry', `${label} is not an object`);
        return;
      }
      if (chapter.id === undefined || chapter.id === null) {
        addError('malformed-entry', `${label} missing "id"`);
      }
      if (chapter.number === undefined || chapter.number === null) {
        addError('malformed-entry', `${label} missing "number"`);
      }
      if (typeof chapter.title !== 'string' || chapter.title.length === 0) {
        addError('malformed-entry', `${label} missing non-empty string "title"`);
      }
      if (typeof chapter.text !== 'string' || chapter.text.trim().length === 0) {
        addError('malformed-entry', `${label} has empty "text"`);
      }
      if (typeof chapter.words !== 'number' || !Number.isFinite(chapter.words)) {
        addError('malformed-entry', `${label} missing numeric "words"`);
      }
    });
    collectDuplicates('manuscript:chapters', msChapters, (c) => c.id);
  }
}

const narrativeBaseline = requireNarrativeBaseline();
const narrativeComposed = requireComposedNarrative();
if (narrativeComposed?.status !== 'loaded') {
  addWarning(
    'narrative-composed-unavailable',
    `Composed narrative graph unavailable: ${narrativeComposed?.reason || 'unknown reason'}`
  );
}

// ---------------------------------------------------------------------------
// Chapter-level mapping
// ---------------------------------------------------------------------------

const msByKey = new Map();
const msByNumber = new Map();
for (const chapter of msChapters) {
  if (chapter && chapter.id !== undefined && chapter.id !== null) msByKey.set(String(chapter.id), chapter);
  if (chapter && chapter.number !== undefined && chapter.number !== null) {
    msByNumber.set(String(chapter.number), chapter);
  }
}

const rows = msChapters.map((chapter) => {
  const isPrologue = chapter.id === 'prologue' || chapter.number === 'Prologue';
  const isEpilogue = chapter.id === 'epilogue' || chapter.number === 'Epilogue';
  return {
    _chapter: chapter,
    manuscript: {
      id: chapter.id,
      number: chapter.number,
      title: chapter.title,
      words: chapter.words,
    },
    kind: isPrologue ? 'prologue' : isEpilogue ? 'epilogue' : 'chapter',
    isPrologue,
    isEpilogue,
    unifiedScenes: [],
    prototypeOnlyScenes: [],
    narrativeChapter: null,
    flags: [],
  };
});
const rowByChapter = new Map(rows.map((row) => [row._chapter, row]));

const mappedScenes = new Set();
const prototypeOnlySceneIds = new Set();

function resolveCanonicalChapter(ce) {
  if (ce.sourceId !== undefined && ce.sourceId !== null) {
    const byId = msByKey.get(String(ce.sourceId));
    if (byId) return byId;
  }
  const match = /^manuscript-ch-(\d+)$/.exec(String(ce.id || ''));
  if (match) {
    const byNumber = msByNumber.get(match[1]);
    if (byNumber) return byNumber;
  }
  if (ce.number !== undefined && ce.number !== null) {
    return msByNumber.get(String(ce.number)) || null;
  }
  return null;
}

if (canonicalEntries.length > 0) {
  for (const ce of canonicalEntries) {
    const target = resolveCanonicalChapter(ce);
    if (!target) {
      addWarning('canonical-target-missing', `canonicalEntry ${ce.id} does not resolve to a manuscript chapter`, {
        canonicalId: ce.id,
        sourceId: ce.sourceId,
      });
      continue;
    }
    const row = rowByChapter.get(target);
    for (const sceneId of Array.isArray(ce.scenes) ? ce.scenes : []) {
      if (!row.unifiedScenes.includes(sceneId)) row.unifiedScenes.push(sceneId);
      mappedScenes.add(sceneId);
    }
    for (const sceneId of Array.isArray(ce.prototypeOnlyScenes) ? ce.prototypeOnlyScenes : []) {
      if (!row.prototypeOnlyScenes.includes(sceneId)) row.prototypeOnlyScenes.push(sceneId);
      prototypeOnlySceneIds.add(sceneId);
    }
  }
} else {
  // Fallback: use each playable entry's chapter number / ch-NN anchor.
  for (const entry of unifiedEntries) {
    if (entry.kind === 'prologue' || entry.id === 'prologue') {
      const row = rowByChapter.get(msByKey.get('prologue'));
      if (row) {
        if (!row.unifiedScenes.includes(entry.id)) row.unifiedScenes.push(entry.id);
        mappedScenes.add(entry.id);
      } else {
        addWarning('unified-scene-orphan', `unified entry ${entry.id} does not resolve to the prologue`, { id: entry.id });
      }
      continue;
    }
    if (entry.prototypeOnly) {
      prototypeOnlySceneIds.add(entry.id);
      continue;
    }
    let key = null;
    if (typeof entry.anchorEntry === 'string' && /^ch-(\d+)$/.test(entry.anchorEntry)) {
      key = String(Number(entry.anchorEntry.slice(3)));
    } else if (
      entry.chapterNumber !== undefined &&
      entry.chapterNumber !== null &&
      entry.chapterNumber !== 'Prologue' &&
      entry.chapterNumber !== 'Epilogue'
    ) {
      key = String(entry.chapterNumber);
    }
    const row = key ? rowByChapter.get(msByKey.get(key)) : null;
    if (row) {
      if (!row.unifiedScenes.includes(entry.id)) row.unifiedScenes.push(entry.id);
      mappedScenes.add(entry.id);
    } else {
      addWarning('unified-scene-orphan', `unified entry ${entry.id} does not resolve to a manuscript chapter`, { id: entry.id });
    }
  }
}

const unifiedSceneEntries = unifiedEntries.filter(
  (entry) => entry && entry.id !== 'prologue' && entry.kind !== 'prologue'
);
const allSceneIds = unifiedSceneEntries.map((entry) => entry.id);
const orphans = allSceneIds
  .filter((id) => !mappedScenes.has(id))
  .map((id) => {
    const entry = unifiedSceneEntries.find((e) => e.id === id);
    const expected = entry?.prototypeOnly === true || prototypeOnlySceneIds.has(id);
    return {
      id,
      reason: expected ? 'prototype-only' : 'no-manuscript-chapter',
      expected,
    };
  });
const unexpectedOrphans = orphans.filter((orphan) => !orphan.expected);
if (unexpectedOrphans.length > 0) {
  addError(
    'unexpected-orphan',
    'unified scene(s) have no manuscript chapter and are not marked prototype-only',
    { scenes: unexpectedOrphans.map((o) => o.id) }
  );
}

const unmappedRows = rows.filter((row) => row.unifiedScenes.length === 0);
const unmappedChapters = unmappedRows.map((row) => ({
  id: row.manuscript.id,
  number: row.manuscript.number,
  title: row.manuscript.title,
  kind: row.kind,
}));
const unmappedBreakdown = {
  prologue: unmappedRows.filter((row) => row.isPrologue).length,
  epilogue: unmappedRows.filter((row) => row.isEpilogue).length,
  ch6_38: unmappedRows.filter(
    (row) => !row.isPrologue && !row.isEpilogue && Number(row.manuscript.number) >= 6
  ).length,
  other: unmappedRows.filter(
    (row) => !row.isPrologue && !row.isEpilogue && Number(row.manuscript.number) < 6
  ).length,
};

// ---------------------------------------------------------------------------
// Narrative graph
// ---------------------------------------------------------------------------

const narrativeGraph =
  narrativeComposed?.status === 'loaded'
    ? narrativeComposed.chapterList
    : narrativeBaseline?.status === 'loaded'
      ? narrativeBaseline.chapterList
      : [];
const narrativeByKey = new Map(narrativeGraph.map((chapter) => [String(chapter.id ?? chapter.number), chapter]));
for (const row of rows) {
  if (row.isPrologue || row.isEpilogue) continue;
  const key = String(row.manuscript.number ?? row.manuscript.id);
  const nc = narrativeByKey.get(key);
  if (nc) {
    row.narrativeChapter = {
      id: nc.id ?? nc.number,
      choices: Array.isArray(nc.choices) ? nc.choices.length : 0,
      terminal: !Array.isArray(nc.choices) || nc.choices.length === 0,
    };
  }
}

function rowFlags(row) {
  if (row.isPrologue) return ['prologue'];
  if (row.isEpilogue) return ['epilogue'];
  if (row.unifiedScenes.length === 0) return ['full-only (not in prototype)'];
  const flags = ['prototype'];
  if (row.prototypeOnlyScenes.length > 0) {
    flags.push(`proto-only: ${row.prototypeOnlyScenes.join(', ')}`);
  }
  return flags;
}
for (const row of rows) row.flags = rowFlags(row);

// ---------------------------------------------------------------------------
// Duplicate id scans across every indexed source
// ---------------------------------------------------------------------------

collectDuplicates('walkthrough:entries', walkEntries, (entry) => entry?.id);
collectDuplicates('unified:entries', unifiedEntries, (entry) => entry?.id);
collectDuplicates('unified:canonicalEntries', canonicalEntries, (ce) => ce?.id);
collectDuplicates('visual-novel:scenes', vnScenes, (id) => id);
collectDuplicates('manuscript:chapters', msChapters, (chapter) => chapter?.id);
if (narrativeBaseline?.status === 'loaded') {
  collectDuplicates('narrativeData:chapters', narrativeBaseline.chapterList, (c) => c.id ?? c.number);
}
if (narrativeComposed?.status === 'loaded') {
  collectDuplicates('narrative:composed', narrativeComposed.chapterList, (c) => c.id ?? c.number);
}

// ---------------------------------------------------------------------------
// Counts and verdict
// ---------------------------------------------------------------------------

const walkVerified = walkChecks.filter((check) => check.ok).length;
const unifiedVerified = unifiedChecks.filter((check) => check.ok).length;
const unexpectedOrphanIds = unexpectedOrphans.map((orphan) => orphan.id);

const ok =
  errors.length === 0 &&
  hashMismatches.length === 0 &&
  duplicates.length === 0 &&
  unexpectedOrphanIds.length === 0;
const exitCode = ok ? 0 : 1;

const counts = {
  manuscriptChapters: msChapters.length,
  chaptersWithUnified: rows.filter((row) => row.unifiedScenes.length > 0).length,
  chaptersWithoutUnified: rows.filter((row) => row.unifiedScenes.length === 0).length,
  unmappedBreakdown,
  unifiedEntries: unifiedEntries.length,
  unifiedSceneEntries: unifiedSceneEntries.length,
  mappedScenes: mappedScenes.size,
  prototypeOnlyScenes: prototypeOnlySceneIds.size,
  orphanScenes: orphans.length,
  duplicateIds: duplicates.length,
  hashMismatches: hashMismatches.length,
  walkthroughHashChecks: { checked: walkChecks.length, verified: walkVerified },
  unifiedHashChecks: { checked: unifiedChecks.length, verified: unifiedVerified },
  narrativeBaseline: narrativeBaseline
    ? { chapters: narrativeBaseline.chapters, choices: narrativeBaseline.choices, terminals: narrativeBaseline.terminals }
    : null,
  narrativeComposed: narrativeComposed?.status === 'loaded'
    ? { chapters: narrativeComposed.chapters, choices: narrativeComposed.choices, terminals: narrativeComposed.terminals }
    : null,
};

const report = {
  tool: 'scripts/canon-audit.cjs',
  generatedAt: new Date().toISOString(),
  root: ROOT,
  ok,
  exitCode,
  counts,
  errors,
  warnings,
  hash: {
    target:
      'sha256(body.text) — the prose text field. Raw JSON bytes are not hashed because each body embeds its own sha256 of text.',
    walkthrough: {
      checked: walkChecks.length,
      verified: walkVerified,
      mismatches: hashMismatches.filter((m) => m.source === 'walkthrough'),
    },
    unified: {
      checked: unifiedChecks.length,
      verified: unifiedVerified,
      mismatches: hashMismatches.filter((m) => m.source === 'unified'),
    },
    mismatches: hashMismatches,
  },
  duplicates: {
    total: duplicates.length,
    items: duplicates,
  },
  mapping: {
    method: canonicalEntries.length > 0
      ? 'unified manifest canonicalEntries[].scenes / prototypeOnlyScenes'
      : 'per-entry chapterNumber / anchorEntry fallback',
    canonicalEntries: canonicalEntries.length,
    mappedSceneIds: [...mappedScenes].sort(),
    prototypeOnlySceneIds: [...prototypeOnlySceneIds].sort(),
    orphans,
    unmappedChapters,
  },
  chapters: rows.map((row) => ({
    manuscript: row.manuscript,
    kind: row.kind,
    hasUnifiedScene: row.unifiedScenes.length > 0,
    unifiedScenes: row.unifiedScenes,
    prototypeOnlyScenes: row.prototypeOnlyScenes,
    narrativeChapter: row.narrativeChapter,
    flags: row.flags,
  })),
  narrative: {
    baseline: narrativeBaseline
      ? {
          module: narrativeBaseline.module,
          status: narrativeBaseline.status,
          exportKeys: narrativeBaseline.exportKeys,
          shape: narrativeBaseline.shape,
          chapters: narrativeBaseline.chapters,
          choices: narrativeBaseline.choices,
          terminals: narrativeBaseline.terminals,
        }
      : { module: PATHS.narrativeData, status: 'unavailable', reason: 'not loaded' },
    composed: narrativeComposed?.status === 'loaded'
      ? {
          module: narrativeComposed.module,
          status: narrativeComposed.status,
          source: narrativeComposed.source,
          enabled: narrativeComposed.enabled,
          chapters: narrativeComposed.chapters,
          choices: narrativeComposed.choices,
          terminals: narrativeComposed.terminals,
          expansion: narrativeComposed.manifest?.expansion || null,
        }
      : {
          module: narrativeComposed?.module || PATHS.narrativeLoader,
          status: 'unavailable',
          reason: narrativeComposed?.reason || 'not loaded',
        },
    usedForTable:
      narrativeGraph.length > 0
        ? narrativeComposed?.status === 'loaded' && narrativeComposed.chapterList.length >= (narrativeBaseline?.chapters || 0)
          ? 'composed'
          : 'baseline'
        : 'none',
    note:
      'narrativeData.js exports the six-chapter Aegis baseline (7 choices, terminals 4/5); ' +
      'backend/src/narrative-loader.js composes the staged chapters 7-20 and two inserted choices for the full 20/34/4 graph.',
  },
  manifests: {
    walkthrough: {
      path: PATHS.walkthroughManifest,
      entries: walkEntries.length,
      bodyRoot: walkManifest?.bodyRoot || null,
    },
    unified: {
      path: PATHS.unifiedManifest,
      entries: unifiedEntries.length,
      canonicalEntries: canonicalEntries.length,
    },
    visualNovel: {
      path: PATHS.visualNovelManifest,
      chapters: vnChapters.length,
      scenes: vnScenes.length,
    },
    manuscript: {
      path: PATHS.manuscript,
      chapters: msChapters.length,
    },
  },
};

// ---------------------------------------------------------------------------
// Human-readable summary (<=80 lines)
// ---------------------------------------------------------------------------

function pad(value, width) {
  const text = value === undefined || value === null ? '—' : String(value);
  return text.length > width ? `${text.slice(0, width - 1)}~` : text.padEnd(width);
}

function terminalList(terminals) {
  return terminals && terminals.length > 0 ? terminals.join(', ') : 'none';
}

function renderText(report) {
  const lines = [];
  const c = report.counts;
  lines.push('CANON AUDIT — The Brass Protocol');
  lines.push(`repo: ${report.root}`);
  lines.push('');
  lines.push('SUMMARY');
  lines.push(`  manuscript chapters .................... ${c.manuscriptChapters}`);
  const mappedNumbers = report.chapters
    .filter((row) => row.hasUnifiedScene)
    .map((row) => row.manuscript.number);
  lines.push(
    `  chapters with >=1 unified scene ....... ${c.chaptersWithUnified}  (${mappedNumbers.join(', ')})`
  );
  lines.push(
    `  chapters without unified scene ........ ${c.chaptersWithoutUnified}  ` +
      `(ch6-38: ${c.unmappedBreakdown.ch6_38}, epilogue: ${c.unmappedBreakdown.epilogue})`
  );
  lines.push(
    `  unified entries / scenes ............... ${c.unifiedEntries} / ${c.unifiedSceneEntries}  ` +
      `(${c.mappedScenes} mapped, ${c.orphanScenes} prototype-only orphan)`
  );
  const orphanLabels =
    report.mapping.orphans.map((orphan) =>
      orphan.expected ? `${orphan.id} (prototype-only)` : orphan.id
    ).join(', ') || 'none';
  lines.push(`  unified scenes w/o manuscript chapter . ${c.orphanScenes}  ${orphanLabels}`);
  lines.push(`  duplicate ids .......................... ${c.duplicateIds}`);
  lines.push(
    `  hash mismatches ....................... ${c.hashMismatches}  ` +
      `(walkthrough ${c.walkthroughHashChecks.verified}/${c.walkthroughHashChecks.checked}, ` +
      `unified ${c.unifiedHashChecks.verified}/${c.unifiedHashChecks.checked})`
  );
  lines.push(
    c.narrativeBaseline
      ? `  narrative narrativeData.js ............. ${c.narrativeBaseline.chapters} chapters / ` +
        `${c.narrativeBaseline.choices} choices / ${c.narrativeBaseline.terminals.length} terminals ` +
        `(${c.narrativeBaseline.terminals.join(', ')})`
      : '  narrative narrativeData.js ............. unavailable'
  );
  lines.push(
    c.narrativeComposed
      ? `  narrative composed w/ expansions ....... ${c.narrativeComposed.chapters} chapters / ` +
        `${c.narrativeComposed.choices} choices / ${c.narrativeComposed.terminals.length} terminals ` +
        `(${c.narrativeComposed.terminals.join(', ')})`
      : '  narrative composed w/ expansions ....... unavailable'
  );
  lines.push(`  exit code .............................. ${report.exitCode}`);

  lines.push('');
  lines.push('CHAPTER MAP (manuscript order; — = none)');
  lines.push(
    '  ' +
      [
        pad('id', 8),
        pad('num', 9),
        pad('title', 34),
        pad('words', 6),
        pad('unified scenes', 50),
        pad('narr', 6),
        pad('flags', 44),
      ].join(' ')
  );
  lines.push('  ' + '-'.repeat(145));
  for (const row of report.chapters) {
    const scenes = row.unifiedScenes.length > 0 ? row.unifiedScenes.join(', ') : '—';
    const narr = row.narrativeChapter ? String(row.narrativeChapter.id) : '—';
    lines.push(
      '  ' +
        [
          pad(row.manuscript.id, 8),
          pad(row.manuscript.number, 9),
          pad(row.manuscript.title, 34),
          pad(row.manuscript.words, 6),
          pad(scenes, 50),
          pad(narr, 6),
          pad(row.flags.join('; '), 44),
        ].join(' ')
    );
  }

  lines.push('');
  lines.push('ISSUES / NOTES');
  const blocking = report.errors;
  if (blocking.length === 0 && c.hashMismatches === 0 && c.duplicateIds === 0 && unexpectedOrphanIds.length === 0) {
    lines.push('  no blocking issues; hash mismatches and duplicate ids are zero.');
  } else {
    for (const error of blocking.slice(0, 8)) {
      lines.push(`  ERROR [${error.type}] ${error.message}`);
    }
    if (blocking.length > 8) lines.push(`  ... ${blocking.length - 8} more errors in the JSON report`);
  }
  lines.push(
    `  known prototype scope: ${c.chaptersWithoutUnified} manuscript chapters have no unified scene ` +
      `(${c.unmappedBreakdown.ch6_38} ch6-38 + ${c.unmappedBreakdown.epilogue} epilogue).`
  );
  if (orphans.length > 0) {
    lines.push(
      `  prototype-only scene(s) without a manuscript chapter: ${orphans.map((orphan) => orphan.id).join(', ')}.`
    );
  }
  lines.push(
    '  narrativeData.js exports the 6-chapter baseline (7 choices, terminals 4/5); ' +
      'backend/src/narrative-loader.js composes ch7-20 and 2 inserted choices for the 20/34/4 graph.'
  );
  if (report.warnings.length > 0) {
    lines.push(`  ${report.warnings.length} warning(s) recorded; see JSON report.`);
  }
  return lines.join('\n');
}

// ---------------------------------------------------------------------------
// Output
// ---------------------------------------------------------------------------

const args = process.argv.slice(2);
if (args.includes('--help') || args.includes('-h')) {
  process.stdout.write(
    'Usage: node scripts/canon-audit.cjs [--json]\n' +
      '  --json   append the full JSON report as the final line (compact)\n'
  );
  process.exit(0);
}

const jsonMode = args.includes('--json');
const text = renderText(report);

if (jsonMode) {
  process.stdout.write(`${text}\n`);
  process.stdout.write(`${JSON.stringify(report)}\n`);
} else {
  process.stdout.write(`${text}\n\nJSON REPORT (pretty)\n${JSON.stringify(report, null, 2)}\n`);
}

process.exitCode = exitCode;
