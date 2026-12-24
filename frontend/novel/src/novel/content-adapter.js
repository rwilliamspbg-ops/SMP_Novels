/**
 * Content adapter: one normalized entry model for the unified novel.
 *
 * Preference order:
 *   1. /content/unified/manifest.json  (canonical 40-entry content, when present)
 *   2. /content/visual-novel/*         (VN pilot ch1-5, plus the walkthrough prologue cold open)
 *   3. built-in error/retry (no fabricated content)
 *
 * The app never renders two different scene shapes: both sources are normalized
 * to the same entries/choices/endings contract before the renderer sees them.
 */

import { sha256Hex, resolveLegacyAsset, resolveNovelAsset } from './art.js';

const UNIFIED_MANIFEST = '/content/unified/manifest.json';
const UNIFIED_FULL_MANIFEST = '/content/unified/manifest.full.json';
const VN_MANIFEST = '/content/visual-novel/manifest.json';
const VN_SCENES = (number) => `/content/visual-novel/scenes/ch-${String(number).padStart(2, '0')}.json`;
const WALKTHROUGH_MANIFEST = '/content/walkthrough/manifest.json';
const BODIES_PREFIX = '/backend/src/content/manuscript/bodies/';

const FAMILY_BY_CHAPTER = { 1: 'F1', 2: 'F2', 3: 'F3', 4: 'F4', 5: 'F5' };

async function fetchJson(fetchImpl, url, options) {
  const response = await fetchImpl(url, options);
  if (!response.ok) {
    throw new Error(`${url} returned ${response.status}`);
  }
  return response.json();
}

async function maybeFetchJson(fetchImpl, url) {
  try {
    return await fetchJson(fetchImpl, url);
  } catch {
    return null;
  }
}

function uniqueById(entries) {
  const seen = new Set();
  for (const entry of entries) {
    if (seen.has(entry.id)) throw new Error(`Duplicate entry id: ${entry.id}`);
    seen.add(entry.id);
  }
}

function isLink(value) {
  return Boolean(value && typeof value === 'object' && value.type === 'link');
}

function mapChoice(raw, index) {
  if (!raw || typeof raw !== 'object') return null;
  const link = isLink(raw.next) || isLink(raw.target);
  const target = link ? raw.next || raw.target : raw.next ?? raw.entry ?? raw.target;
  return {
    id: String(raw.id || `choice-${index + 1}`),
    text: raw.text || raw.label || 'Continue',
    next: link ? undefined : target ? String(target) : undefined,
    link: link ? { href: raw.next?.href || raw.target?.href, label: raw.next?.label || raw.target?.label || raw.text || 'Continue' } : undefined,
    flags: Array.isArray(raw.flags) ? raw.flags : [],
    voteOption: raw.voteOption === null || raw.voteOption === undefined ? null : Number(raw.voteOption),
    proposalId: raw.proposalId || raw.vote?.proposalId || null,
    prototype: Boolean(raw.prototype || raw.legacy)
  };
}

function normalizeArt(art, fallback = {}) {
  const background = art?.background || fallback.background || null;
  const portrait = art?.portrait || fallback.portrait || null;
  return {
    background: background ? resolveNovelAsset(background) : null,
    portrait: portrait ? resolveNovelAsset(portrait) : null,
    mood: art?.mood || fallback.mood || 'amber-cyan',
    ambient: art?.ambient || fallback.ambient || 'steam-hum'
  };
}

function normalizeJournal(journal) {
  return {
    entry: journal?.entry || journal?.summary || '',
    clues: Array.isArray(journal?.clues) ? journal.clues : [],
    terms: Array.isArray(journal?.terms) ? journal.terms : [],
    characters: Array.isArray(journal?.characters) ? journal.characters : []
  };
}

function normalizeEndings(raw) {
  const endings = {};
  const add = (id, entry, title) => {
    if (!id || !entry) return;
    endings[String(id)] = { entry, title: title || `Ending ${id}` };
  };

  if (Array.isArray(raw)) {
    for (const item of raw) {
      if (!item) continue;
      const id = item.id ?? item.ending ?? item.code;
      const entry = item.entry || item.scene || item.target;
      add(id, entry, item.title);
    }
  } else if (raw && typeof raw === 'object') {
    for (const [id, value] of Object.entries(raw)) {
      if (!value) continue;
      if (typeof value === 'string') {
        add(id, value, null);
      } else {
        add(id, value.entry || value.scene || value.target, value.title);
      }
    }
  }
  return endings;
}

function buildChapters(manifest, entries) {
  if (Array.isArray(manifest.chapters) && manifest.chapters.length) {
    return manifest.chapters.map((chapter) => ({
      number: chapter.number,
      title: chapter.title || `Chapter ${chapter.number}`,
      ending: chapter.ending ? String(chapter.ending) : null,
      scenes: chapter.scenes || []
    }));
  }

  const byNumber = new Map();
  for (const entry of entries) {
    const key = String(entry.number);
    if (!byNumber.has(key)) {
      byNumber.set(key, {
        number: entry.number,
        title: entry.title || `Chapter ${entry.number}`,
        ending: entry.ending || null,
        scenes: []
      });
    }
    byNumber.get(key).scenes.push(entry.id);
  }
  return [...byNumber.values()];
}

function validateEntries(entries, startEntry, endings) {
  const errors = [];
  const warnings = [];

  if (!Array.isArray(entries) || entries.length === 0) errors.push('Content has no entries.');
  if (!startEntry) errors.push('Content has no start entry.');
  else if (!entries.some((entry) => entry.id === startEntry)) {
    errors.push(`Start entry not found: ${startEntry}`);
  }

  const ids = new Set(entries.map((entry) => entry.id));
  for (const entry of entries) {
    if (!entry.text || !entry.text.trim()) {
      if (!entry.choices?.length && !entry.ending) {
        errors.push(`Entry ${entry.id} has no prose and no choices.`);
      }
    }
    for (const choice of entry.choices || []) {
      if (choice.link) {
        if (!choice.link.href) errors.push(`Choice ${choice.id} in ${entry.id} has no link target.`);
      } else if (choice.next && !ids.has(choice.next)) {
        errors.push(`Choice ${choice.id} in ${entry.id} points to missing entry ${choice.next}.`);
      }
    }
    if (entry.codeBeat && typeof entry.codeBeat !== 'string') {
      errors.push(`Entry ${entry.id} has an invalid code beat.`);
    }
  }

  for (const [id, ending] of Object.entries(endings)) {
    if (!ids.has(ending.entry)) errors.push(`Ending ${id} points to missing entry ${ending.entry}.`);
  }

  return { errors, warnings };
}

/**
 * Normalize the content/unified contract:
 * { schemaVersion, novelId, title, startEntry, entries: [{ id, kind, number,
 *   title, sceneFamily, body: {ref|text}, art: {background, portrait},
 *   choices: [{id,text,next,flags}], codeBeat, ending }], endings }
 */
export async function normalizeUnifiedContent(manifest, options = {}) {
  const fetchImpl = options.fetch || fetch;
  const warnings = [];
  const rawEntries = Array.isArray(manifest.entries)
    ? manifest.entries
    : Array.isArray(manifest.scenes)
      ? manifest.scenes
      : null;

  if (!rawEntries) throw new Error('Unified manifest has no entries or scenes array.');

  const entries = [];
  const backgroundArtMap = manifest.artKeys || {};
  const portraitArtMap = manifest.portraitKeys || {};

  const artPath = (value, map) => {
    if (!value) return null;
    const entry = map[value];
    if (entry) {
      const ref = typeof entry === 'string' ? entry : entry.path;
      return ref ? resolveNovelAsset(ref) : null;
    }
    return resolveNovelAsset(value);
  };

  const artAlt = (value, map) => {
    if (!value) return null;
    const entry = map[value];
    return entry && typeof entry === 'object' ? entry.alt || null : null;
  };

  for (const raw of rawEntries) {
    if (!raw || typeof raw !== 'object') continue;
    const id = String(raw.id || raw.sceneId || raw.id_ || '');
    if (!id) {
      warnings.push('Skipped an entry without an id.');
      continue;
    }

    let text = raw.text || '';
    let sha256 = raw.body?.sha256 || null;

    if (raw.body && typeof raw.body === 'object' && raw.body.ref) {
      const ref = String(raw.body.ref);
      const url = ref.startsWith('/') ? ref : `/content/unified/${ref.replace(/^content\/unified\//, '')}`;
      const body = await fetchJson(fetchImpl, url);
      text = typeof body === 'string' ? body : body.text || body.body || '';
      sha256 = sha256 || raw.body.sha256 || null;
    } else if (typeof raw.body === 'string') {
      const body = await fetchJson(fetchImpl, `/content/unified/${raw.body.replace(/^content\/unified\//, '')}`);
      text = typeof body === 'string' ? body : body.text || body.body || '';
      sha256 = raw.bodySha256 || null;
    } else if (raw.body && typeof raw.body.text === 'string') {
      text = raw.body.text;
      sha256 = raw.body.sha256 || null;
    }

    if (sha256 && globalThis.crypto?.subtle?.digest) {
      const computed = await sha256Hex(text);
      if (computed && computed !== sha256) {
        warnings.push(`Hash mismatch for ${id}; content may have changed.`);
      }
    }

    const art = normalizeArt({
      background: artPath(raw.art?.background, backgroundArtMap),
      portrait: artPath(raw.art?.portrait, portraitArtMap),
      mood: raw.art?.mood,
      ambient: raw.art?.ambient
    }, {
      background: raw.background ? resolveNovelAsset(raw.background) : null,
      portrait: raw.portrait ? resolveNovelAsset(raw.portrait) : null,
      mood: raw.mood,
      ambient: raw.ambient
    });

    const choices = (raw.choices || []).map(mapChoice).filter(Boolean);
    for (const choice of choices) {
      if (choice.link && id === 'ch-03-bridge') choice.returnTo = 'ch-02-quorum';
    }
    const entry = {
      id,
      kind: raw.kind || 'scene',
      number: raw.number ?? raw.chapter ?? null,
      chapterNumber: raw.chapterNumber ?? raw.number ?? null,
      title: raw.title || `Entry ${id}`,
      sceneLabel: raw.sceneLabel || raw.scene || id,
      sceneFamily: raw.sceneFamily || raw.family || 'F1',
      text,
      body: { text, sha256 },
      art,
      alt: raw.alt || artAlt(raw.art?.background, backgroundArtMap) || artAlt(raw.art?.portrait, portraitArtMap) || undefined,
      choices,
      journal: normalizeJournal(raw.journal),
      codeBeat: raw.codeBeat || raw.codeBeatId || null,
      vote: raw.vote || null,
      ...(Array.isArray(raw.weave) ? { weave: raw.weave } : {}),
      ending: raw.ending ? String(raw.ending) : null,
      continueTo: raw.continueTo ? String(raw.continueTo) : null,
      prototype: Boolean(raw.prototype || raw.legacy),
      source: 'unified'
    };

    if (entry.number === null && entry.kind === 'chapter') {
      entry.number = entries.length + 1;
    }
    entries.push(entry);
  }

  const endings = normalizeEndings(manifest.endings);
  for (const entry of entries) {
    if (endings[entry.ending]?.entry === entry.id) entry.ending = entry.ending;
    if (entry.ending && endings[entry.ending]) entry.ending = entry.ending;
  }

  const startEntry = manifest.startEntry || manifest.startScene || entries[0]?.id || null;
  const chapters = buildChapters(manifest, entries);
  const content = {
    schemaVersion: manifest.schemaVersion || 1,
    novelId: manifest.novelId || 'the-brass-protocol',
    title: manifest.title || 'The Brass Protocol',
    subtitle: manifest.subtitle || '',
    version: manifest.version || null,
    source: 'unified',
    startEntry,
    entries,
    chapters,
    endings,
    meta: {
      characters: Array.isArray(manifest.characters) ? manifest.characters : [],
      codeBeats: Array.isArray(manifest.codeBeats) ? manifest.codeBeats : [],
      votes: Array.isArray(manifest.votes) ? manifest.votes : [],
      prototype: false
    }
  };

  uniqueById(entries);
  const { errors, warnings: validationWarnings } = validateEntries(entries, startEntry, endings);
  warnings.push(...validationWarnings);
  if (errors.length) throw new Error(errors.join(' '));

  return { content, warnings };
}

const VN_BACKGROUND_FILES = {
  'ch-01-machine-hall.svg': 'f1-machine-hall.svg',
  'ch-02-quorum-chamber.svg': 'f2-quorum-chamber.svg',
  'ch-03-null-sink-relay.svg': 'f3-null-sink-relay.svg',
  'ch-04-glass-office.svg': 'f4-glass-office.svg',
  'ch-05-green-engine-room.svg': 'f5-green-engine-room.svg'
};

const VN_PORTRAIT_FILES = {
  'elias-neutral.svg': 'elias-neutral.svg',
  'elias-focused.svg': 'elias-focused.svg',
  'neutral-witness.svg': 'witness-neutral.svg',
  'echo-murmur.svg': 'echo-murmur.svg'
};

function resolveVNAsset(ref, kind) {
  if (!ref) return null;
  const name = ref.split('/').pop();
  const file = (kind === 'backgrounds' ? VN_BACKGROUND_FILES : VN_PORTRAIT_FILES)[name];
  return file ? `/novel/assets/${kind}/${file}` : null;
}

/** Normalize one VN chapter file (an array of scenes) into unified entries. */
async function normalizeVNScenes(chapter, scenes, fetchImpl, warnings) {
  const entries = [];
  for (const scene of scenes) {
    if (!scene || !scene.id) {
      warnings.push(`Chapter ${chapter.number} contains a scene without an id.`);
      continue;
    }

    const choices = (scene.choices || []).map((raw, index) => {
      const choice = mapChoice(raw, index);
      if (!choice) return null;
      if (choice.link && chapter.number === 3 && scene.id === 'ch-03-bridge') {
        choice.returnTo = 'ch-02-quorum';
      }
      return choice;
    }).filter(Boolean);

    const isEnding = chapter.ending && !(scene.choices || []).length;
    entries.push({
      id: scene.id,
      kind: 'scene',
      number: chapter.number,
      chapterNumber: chapter.number,
      title: chapter.title,
      sceneLabel: scene.scene || `VN-${chapter.number}`,
      sceneFamily: FAMILY_BY_CHAPTER[chapter.number] || 'F1',
      text: scene.text || '',
      art: {
        background: resolveVNAsset(scene.background, 'backgrounds') || resolveLegacyAsset(scene.background),
        portrait: scene.portrait ? (resolveVNAsset(scene.portrait, 'portraits') || resolveLegacyAsset(scene.portrait)) : null,
        mood: ['amber-cyan', 'amber-violet', 'cyan-amber', 'violet-brass', 'amber-cyan'][chapter.number - 1] || 'amber-cyan',
        ambient: ['steam-hum', 'quorum-hum', 'relay-hum', 'office-tone', 'engine-hum'][chapter.number - 1] || 'steam-hum'
      },
      choices,
      journal: normalizeJournal(scene.journal),
      codeBeat: scene.codeBeat || null,
      vote: scene.vote || null,
      ending: isEnding ? String(chapter.ending) : null,
      continueTo: null,
      prototype: true,
      source: 'visual-novel'
    });
  }
  return entries;
}

/**
 * Normalize content/visual-novel (14 scenes, 27 choices, endings 4/5) and
 * prepend the canonical walkthrough prologue as an atmospheric cold open.
 * The prologue is optional: if its body is unavailable, the pilot still
 * starts at ch-01-open with a warning rather than failing.
 */
export async function normalizeVNContent(manifest, options = {}) {
  const fetchImpl = options.fetch || fetch;
  const warnings = [];
  const includePrologue = options.includePrologue !== false;

  if (!manifest || !Array.isArray(manifest.chapters)) throw new Error('VN manifest has no chapters.');

  const chapterFiles = await Promise.all(
    manifest.chapters.map(async (chapter) => {
      const scenes = await fetchJson(fetchImpl, VN_SCENES(chapter.number));
      if (!Array.isArray(scenes)) throw new Error(`${VN_SCENES(chapter.number)} must be an array of scenes.`);
      return { chapter, scenes };
    })
  );

  const scenesById = new Map();
  for (const { scenes } of chapterFiles) {
    for (const scene of scenes) scenesById.set(scene.id, scene);
  }

  const entries = [];
  for (const { chapter } of chapterFiles) {
    const chapterScenes = (chapter.scenes || []).map((id) => scenesById.get(id)).filter(Boolean);
    if (chapterScenes.length !== (chapter.scenes || []).length) {
      warnings.push(`Chapter ${chapter.number} references a scene missing from its JSON file.`);
    }
    entries.push(...(await normalizeVNScenes(chapter, chapterScenes, fetchImpl, warnings)));
  }

  let prologue = null;
  if (includePrologue) {
    const walkthrough = await maybeFetchJson(fetchImpl, WALKTHROUGH_MANIFEST);
    const prologueEntry = Array.isArray(walkthrough?.entries)
      ? walkthrough.entries.find((entry) => entry.id === 'prologue')
      : null;

    if (prologueEntry) {
      const bodyName = typeof prologueEntry.body === 'string'
        ? prologueEntry.body.split('/').pop()
        : prologueEntry.body?.ref?.split('/').pop();
      const bodyUrl = bodyName ? `${BODIES_PREFIX}${bodyName}` : null;
      const body = bodyUrl ? await maybeFetchJson(fetchImpl, bodyUrl) : null;
      const text = body?.text || '';
      if (text.trim()) {
        const startExists = entries.some((entry) => entry.id === 'ch-01-open');
        prologue = {
          id: 'prologue',
          kind: 'prologue',
          number: 'Prologue',
          chapterNumber: 'Prologue',
          title: prologueEntry.title || 'Prologue: The First Success',
          sceneLabel: 'Cold open',
          sceneFamily: 'F1',
          text,
          art: {
            background: resolveVNAsset('assets/visual-novel/bg/ch-01-machine-hall.svg', 'backgrounds') ||
              resolveLegacyAsset('assets/visual-novel/bg/ch-01-machine-hall.svg'),
            portrait: null,
            mood: 'amber-cyan',
            ambient: 'steam-hum'
          },
          choices: [],
          journal: {
            entry: 'The first success: the hum is heard before it is understood, in a basement beneath the frost line.',
            clues: ['the hum', 'the Aegis Core', 'Elias Vance'],
            terms: ['hum', 'Aegis Core'],
            characters: ['Elias Vance']
          },
          codeBeat: null,
          vote: null,
          ending: null,
          continueTo: startExists ? 'ch-01-open' : null,
          prototype: true,
          source: 'visual-novel'
        };
      } else {
        warnings.push('Walkthrough prologue body was unavailable; starting at ch-01-open.');
      }
    } else {
      warnings.push('Walkthrough prologue entry was unavailable; starting at ch-01-open.');
    }
  }

  if (prologue) entries.unshift(prologue);

  const startEntry = prologue?.id || manifest.startScene || entries[0]?.id || null;
  const endings = normalizeEndings(
    Object.fromEntries(
      manifest.chapters
        .filter((chapter) => chapter.ending)
        .map((chapter) => [String(chapter.ending), { entry: entries.find((entry) => entry.ending === String(chapter.ending))?.id, title: `Ending ${chapter.ending}` }])
        .filter(([, value]) => value?.entry)
    )
  );

  const content = {
    schemaVersion: 1,
    novelId: manifest.novelId || 'the-brass-protocol',
    title: manifest.title || 'The Brass Protocol',
    subtitle: manifest.subtitle || 'A visual-novel pilot in five chapters',
    version: manifest.version || null,
    source: 'visual-novel',
    startEntry,
    entries,
    chapters: manifest.chapters.map((chapter) => ({
      number: chapter.number,
      title: chapter.title,
      ending: chapter.ending ? String(chapter.ending) : null,
      scenes: chapter.scenes || []
    })),
    endings,
    meta: {
      characters: Array.isArray(manifest.characters) ? manifest.characters : [],
      codeBeats: Array.isArray(manifest.codeBeats) ? manifest.codeBeats : [],
      votes: Array.isArray(manifest.votes) ? manifest.votes : [],
      prototype: true
    }
  };

  uniqueById(entries);
  const { errors, warnings: validationWarnings } = validateEntries(entries, startEntry, endings);
  warnings.push(...validationWarnings);
  if (errors.length) throw new Error(errors.join(' '));

  return { content, warnings };
}

/** Built-in error content is never fabricated; the shell shows a retry state. */
export function createUnavailableContent(error) {
  return {
    schemaVersion: 1,
    novelId: 'the-brass-protocol',
    title: 'The Brass Protocol',
    subtitle: 'Content unavailable',
    version: null,
    source: 'error',
    startEntry: null,
    entries: [],
    chapters: [],
    endings: {},
    meta: { characters: [], codeBeats: [], votes: [], prototype: false },
    error: error?.message || 'Content could not be loaded.'
  };
}

export async function loadNovelContent(options = {}) {
  const fetchImpl = options.fetch || fetch;
  const warnings = [];
  const fullManifest = await maybeFetchJson(fetchImpl, UNIFIED_FULL_MANIFEST);
  const unifiedManifest = fullManifest || await maybeFetchJson(fetchImpl, UNIFIED_MANIFEST);

  if (unifiedManifest) {
    try {
      const result = await normalizeUnifiedContent(unifiedManifest, { fetch: fetchImpl });
      result.warnings = [...warnings, ...result.warnings];
      result.source = 'unified';
      return result;
    } catch (error) {
      warnings.push(`Unified content unavailable (${error.message}); falling back to the visual-novel pilot.`);
    }
  }

  const vnManifest = await maybeFetchJson(fetchImpl, VN_MANIFEST);
  if (vnManifest) {
    try {
      const result = await normalizeVNContent(vnManifest, { fetch: fetchImpl, includePrologue: options.includePrologue !== false });
      result.warnings = [...warnings, ...result.warnings];
      result.source = 'visual-novel';
      return result;
    } catch (error) {
      warnings.push(`Visual-novel content unavailable (${error.message}).`);
    }
  }

  return {
    content: createUnavailableContent(new Error(warnings.join(' ') || 'No content source responded.')),
    warnings,
    source: 'error',
    validation: { ok: false, errors: warnings }
  };
}