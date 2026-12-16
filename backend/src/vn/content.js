'use strict';

/**
 * Visual Novel content loader.
 *
 * Reads `content/visual-novel/manifest.json` plus the scene files it lists
 * (repo root by default), normalizes them into a runtime shape, and validates
 * the result before anything is served or persisted against.
 *
 * The content is treated as read-only data: this module never writes it and
 * never executes content (no code beats are run here).
 */

const fs = require('node:fs');
const path = require('node:path');

const { validateVnContent } = require('./validator');

const REPO_ROOT = path.resolve(__dirname, '../../..');
const DEFAULT_CONTENT_ROOT = path.join(REPO_ROOT, 'content', 'visual-novel');
const MANIFEST_FILE = 'manifest.json';

class VnContentError extends Error {
  constructor(errors, message = 'Invalid visual novel content') {
    super(message);
    this.name = 'VnContentError';
    this.errors = Array.isArray(errors) ? errors : [String(errors)];
  }
}

function isInsideRoot(root, target) {
  const relative = path.relative(root, target);
  return relative === '' || (!relative.startsWith(`..${path.sep}`) && relative !== '..' && !path.isAbsolute(relative));
}

function resolveContentPath(root, reference) {
  const resolved = path.resolve(root, reference);
  if (!isInsideRoot(root, resolved)) {
    throw new VnContentError([`Content path escapes the content root: ${reference}`]);
  }
  return resolved;
}

function readJson(file, label) {
  let raw;
  try {
    raw = fs.readFileSync(file, 'utf8');
  } catch (error) {
    throw new VnContentError([`${label}: ${error.code === 'ENOENT' ? 'file not found' : error.message}`]);
  }
  try {
    return JSON.parse(raw);
  } catch (error) {
    throw new VnContentError([`${label}: invalid JSON: ${error.message}`]);
  }
}

function asChapterNumber(value) {
  if (value === undefined || value === null || value === '') return null;
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : null;
}

function asId(value) {
  if (value === undefined || value === null) return null;
  const text = String(value).trim();
  return text || null;
}

function normalizeVote(rawVote) {
  if (!rawVote || typeof rawVote !== 'object' || Array.isArray(rawVote)) return null;

  const proposalId = asId(
    rawVote.proposalId ?? rawVote.proposal ?? rawVote.id ?? rawVote.voteId
  );
  if (!proposalId) return null;

  const rawOptions = rawVote.options ?? rawVote.choices ?? rawVote.choicesList;
  if (!Array.isArray(rawOptions) || rawOptions.length === 0) return null;

  const options = rawOptions.map((entry, index) => {
    if (entry === null || entry === undefined) return null;
    if (typeof entry === 'number' || /^\d+$/.test(String(entry))) {
      const id = Number(entry);
      return { id, text: `Option ${id}`, voteOption: id };
    }
    if (typeof entry !== 'object') return null;

    const id = asId(entry.id ?? entry.optionId ?? entry.voteOption ?? entry.value ?? entry.key);
    if (id === null) return null;
    const numericId = Number(id);
    const voteOption = Number(entry.voteOption ?? numericId);
    return {
      ...entry,
      id: Number.isInteger(numericId) ? numericId : index + 1,
      text: String(entry.text ?? entry.label ?? entry.choiceText ?? `Option ${id}`),
      voteOption: Number.isInteger(voteOption) ? voteOption : null
    };
  }).filter(Boolean);

  const ids = new Set(options.map((option) => option.id));
  if (options.some((option) => option.id === null || option.id === undefined) || ids.size !== options.length) {
    return null;
  }

  return { proposalId, options };
}

function normalizeEnding(rawEnding, fallback) {
  if (rawEnding === true || rawEnding === 'true') {
    return {
      id: `${fallback.id}-ending`,
      chapter: fallback.chapter,
      title: fallback.title || 'Ending',
      text: fallback.text || ''
    };
  }
  if (Number.isInteger(rawEnding) && rawEnding > 0) {
    return {
      id: `${fallback.id}-ending`,
      chapter: rawEnding,
      title: fallback.title || 'Ending',
      text: fallback.text || ''
    };
  }
  if (typeof rawEnding === 'string') {
    return {
      id: rawEnding,
      chapter: fallback.chapter,
      title: fallback.title || 'Ending',
      text: fallback.text || ''
    };
  }
  if (rawEnding && typeof rawEnding === 'object') {
    const endingTitle = rawEnding.title ?? rawEnding.name ?? fallback.title ?? 'Ending';
    const endingText = rawEnding.text ?? rawEnding.body ?? fallback.text ?? '';
    return {
      id: asId(rawEnding.id) || `${fallback.id}-ending`,
      chapter: asChapterNumber(rawEnding.chapter ?? rawEnding.chapterNumber) || fallback.chapter,
      title: String(endingTitle),
      text: String(endingText)
    };
  }
  return null;
}

function normalizeChoice(rawChoice, scene, index) {
  if (!rawChoice || typeof rawChoice !== 'object') return null;

  const id = asId(rawChoice.id ?? rawChoice.choiceId ?? rawChoice.key);
  if (!id) return null;

  const voteRaw = rawChoice.vote;
  const voteObject = voteRaw && typeof voteRaw === 'object' && !Array.isArray(voteRaw) ? voteRaw : null;
  const voteOption = rawChoice.voteOption ?? rawChoice.voteOptionId
    ?? (voteObject && (voteObject.optionId ?? voteObject.option) != null
      ? Number(voteObject.optionId ?? voteObject.option)
      : null);

  const rawNext = rawChoice.next ?? rawChoice.nextScene ?? rawChoice.target ?? rawChoice.destination;
  let next = null;
  let link = null;

  if (rawNext && typeof rawNext === 'object' && !Array.isArray(rawNext)) {
    if (rawNext.type === 'link' || rawNext.href) {
      link = {
        href: rawNext.href || '/',
        label: String(rawNext.label ?? rawNext.text ?? ''),
        type: 'link'
      };
    } else {
      next = asId(rawNext.id ?? rawNext.scene ?? rawNext.target ?? rawNext.href);
    }
  } else if (rawNext !== undefined && rawNext !== null) {
    next = String(rawNext);
  }

  return {
    ...rawChoice,
    id,
    text: String(rawChoice.text ?? rawChoice.label ?? rawChoice.choiceText ?? ''),
    next,
    link,
    flags: Array.isArray(rawChoice.flags)
      ? rawChoice.flags.map((flag) => String(flag))
      : [],
    voteOption: Number.isInteger(voteOption) ? voteOption : null,
    proposalId: asId(rawChoice.proposalId ?? (voteObject && voteObject.proposalId)),
    ending: normalizeEnding(rawChoice.ending, { id, chapter: scene.chapter, title: scene.title, text: scene.text }),
    index
  };
}

function normalizeScene(rawScene, fallbackId) {
  if (!rawScene || typeof rawScene !== 'object' || Array.isArray(rawScene)) return null;

  const id = asId(rawScene.id ?? rawScene.sceneId ?? rawScene.key) || fallbackId;
  if (!id) return null;

  const chapter = asChapterNumber(
    rawScene.chapter ?? rawScene.chapterNumber ?? rawScene.chapterNo
  );
  if (chapter === null) return null;

  const title = String(rawScene.title ?? rawScene.name ?? `Chapter ${chapter}`);
  const text = String(rawScene.text ?? rawScene.body ?? rawScene.narrative ?? '');
  if (!text) return null;

  const rawChoices = Array.isArray(rawScene.choices)
    ? rawScene.choices
    : (Array.isArray(rawScene.options) ? rawScene.options : []);
  const resolvedChoices = rawChoices
    .map((rawChoice, index) => normalizeChoice(rawChoice, { id, chapter, title, text }, index))
    .filter(Boolean);

  const rawVote = rawScene.vote ?? rawScene.governanceVote ?? rawScene.voteProposal ?? null;
  const voteInfo = normalizeVote(rawVote);
  const rawEnding = rawScene.ending ?? (rawScene.isEnding ? true : null) ?? null;
  const endingInfo = normalizeEnding(rawEnding, { id, chapter, title, text });

  // Preserve the authored scene shape (raw choices, vote and ending values)
  // for clients, and expose runtime-normalized copies alongside it. The backend
  // service uses resolvedChoices/endingInfo/voteInfo so link objects, numeric
  // ending codes and extra vote metadata do not have to be reinterpreted.
  return {
    ...rawScene,
    id,
    chapter,
    scene: asId(rawScene.scene ?? rawScene.sceneIdLabel) || id,
    title,
    text,
    choices: rawChoices,
    resolvedChoices,
    vote: rawVote,
    voteInfo,
    codeBeat: asId(rawScene.codeBeat ?? rawScene.lesson ?? rawScene.codeBeatId) || null,
    ending: rawEnding,
    endingInfo
  };
}

function collectSceneEntries(manifest, root) {
  const entries = [];

  if (manifest.scenes === undefined || manifest.scenes === null) {
    // No manifest list: fall back to scenes/*.json so the directory remains the
    // single source of truth for scene files (files may hold one scene or an
    // array of scenes for a chapter).
    const scenesDir = path.resolve(root, 'scenes');
    if (fs.existsSync(scenesDir)) {
      for (const file of fs.readdirSync(scenesDir).sort()) {
        if (!file.endsWith('.json')) continue;
        entries.push({ reference: path.join('scenes', file) });
      }
    }
    return entries;
  }

  if (Array.isArray(manifest.scenes)) {
    for (const entry of manifest.scenes) {
      if (typeof entry === 'string') {
        const looksLikePath = entry.includes('/') || entry.endsWith('.json')
          || fs.existsSync(path.resolve(root, entry));
        if (looksLikePath) entries.push({ reference: entry });
        else entries.push({ id: entry });
      } else if (entry && typeof entry === 'object') {
        entries.push({ scene: entry });
      }
    }
    return entries;
  }

  if (typeof manifest.scenes === 'object') {
    for (const [id, reference] of Object.entries(manifest.scenes)) {
      if (typeof reference === 'string') entries.push({ id, reference });
      else if (reference && typeof reference === 'object') entries.push({ id, scene: reference });
    }
  }

  return entries;
}

function buildChapters(manifest, scenes) {
  const scenesById = new Map(scenes.map((scene) => [scene.id, scene]));
  const byNumber = new Map();
  for (const scene of scenes) {
    if (!byNumber.has(scene.chapter)) byNumber.set(scene.chapter, []);
    byNumber.get(scene.chapter).push(scene);
  }

  const declared = Array.isArray(manifest.chapters) ? manifest.chapters : [];
  const chapters = [];
  const seenNumbers = new Set();

  for (const entry of declared) {
    if (!entry || typeof entry !== 'object') continue;
    const number = asChapterNumber(entry.number ?? entry.chapter ?? entry.id);
    if (number === null || seenNumbers.has(number)) continue;
    seenNumbers.add(number);

    const declaredIds = Array.isArray(entry.scenes) ? entry.scenes.map(String) : null;
    const chapterScenes = declaredIds
      ? declaredIds.map((id) => scenesById.get(id)).filter(Boolean)
      : (byNumber.get(number) || []);

    chapters.push({
      id: entry.id || `ch-${String(number).padStart(2, '0')}`,
      number,
      title: String(entry.title || `Chapter ${number}`),
      startScene: entry.startScene || declaredIds?.[0] || chapterScenes[0]?.id || null,
      sceneCount: chapterScenes.length,
      scenes: declaredIds || chapterScenes.map((scene) => scene.id),
      ending: entry.ending ?? null
    });
  }

  for (const number of [...byNumber.keys()].sort((a, b) => a - b)) {
    if (seenNumbers.has(number)) continue;
    const chapterScenes = byNumber.get(number);
    chapters.push({
      id: `ch-${String(number).padStart(2, '0')}`,
      number,
      title: `Chapter ${number}`,
      startScene: chapterScenes[0]?.id || null,
      sceneCount: chapterScenes.length,
      scenes: chapterScenes.map((scene) => scene.id),
      ending: null
    });
  }

  return chapters;
}

/**
 * Load and validate the visual novel content.
 *
 * @param {{root?: string}} [options]
 * @returns {{manifest: object, scenes: object[], chapters: object[], startScene: string, root: string, validation: object}}
 * @throws {VnContentError} when the content is missing or invalid (unless strict:false)
 */
function loadVnContent(options = {}) {
  const root = path.resolve(options.root || DEFAULT_CONTENT_ROOT);
  const manifestPath = path.resolve(root, MANIFEST_FILE);

  if (!fs.existsSync(manifestPath)) {
    throw new VnContentError([`Missing visual novel manifest: ${manifestPath}`]);
  }

  const manifest = readJson(manifestPath, MANIFEST_FILE);
  if (!manifest || typeof manifest !== 'object' || Array.isArray(manifest)) {
    throw new VnContentError([`${MANIFEST_FILE} must contain a JSON object`]);
  }

  const entries = collectSceneEntries(manifest, root);
  if (entries.length === 0) {
    throw new VnContentError([`${MANIFEST_FILE} lists no scenes and no scenes/ directory was found`]);
  }

  const scenes = [];
  const seen = new Set();
  const missingIds = [];

  const addScene = (rawScene, fallbackId, label) => {
    const scene = normalizeScene(rawScene, fallbackId);
    if (!scene) {
      throw new VnContentError([`Scene entry ${label} is missing id/chapter/text`]);
    }
    if (seen.has(scene.id)) {
      throw new VnContentError([`Duplicate scene id: ${scene.id}`]);
    }
    seen.add(scene.id);
    scenes.push(scene);
  };

  const readSceneList = (file) => {
    const parsed = readJson(file, path.relative(root, file));
    if (Array.isArray(parsed)) return parsed;
    if (parsed && Array.isArray(parsed.scenes) && !parsed.id) return parsed.scenes;
    return [parsed];
  };

  for (const entry of entries) {
    if (entry.scene) {
      addScene(entry.scene, entry.id, entry.id || 'inline scene');
      continue;
    }
    if (entry.reference) {
      const file = resolveContentPath(root, entry.reference);
      const list = readSceneList(file);
      const fallbackId = entry.id || path.basename(entry.reference, '.json');
      list.forEach((rawScene, index) => {
        addScene(
          rawScene,
          fallbackId,
          `${entry.reference}${list.length > 1 ? `:#${index + 1}` : ''}`
        );
      });
      continue;
    }
    if (entry.id) missingIds.push(entry.id);
  }

  // When the manifest lists scene IDs instead of files, load the scene files
  // and resolve those IDs. Mixed lists that still miss an ID are errors.
  if (missingIds.length > 0 && !entries.some((entry) => entry.reference || entry.scene)) {
    const scenesDir = path.resolve(root, 'scenes');
    if (fs.existsSync(scenesDir)) {
      for (const file of fs.readdirSync(scenesDir).sort()) {
        if (!file.endsWith('.json')) continue;
        const filePath = path.resolve(scenesDir, file);
        const list = readSceneList(filePath);
        list.forEach((rawScene, index) => {
          addScene(
            rawScene,
            path.basename(file, '.json'),
            `${file}${list.length > 1 ? `:#${index + 1}` : ''}`
          );
        });
      }
    }
    for (const id of missingIds) {
      if (!seen.has(id)) {
        throw new VnContentError([`Scene referenced by manifest was not found: ${id}`]);
      }
    }
  } else if (missingIds.length > 0) {
    for (const id of missingIds) {
      if (!seen.has(id)) throw new VnContentError([`Scene referenced by manifest was not found: ${id}`]);
    }
  }

  const startScene = asId(manifest.startScene)
    || (Array.isArray(manifest.chapters) && manifest.chapters[0]
      ? asId(manifest.chapters[0].startScene)
      : null)
    || scenes[0]?.id
    || null;

  if (!startScene) {
    throw new VnContentError(['Unable to determine a start scene']);
  }
  if (!scenes.some((scene) => scene.id === startScene)) {
    throw new VnContentError([`Start scene does not exist: ${startScene}`]);
  }

  const chapters = buildChapters(manifest, scenes);
  const manifestChapters = chapters.map((chapter) => {
    const original = Array.isArray(manifest.chapters)
      ? manifest.chapters.find(
        (entry) => asChapterNumber(entry.number ?? entry.chapter ?? entry.id) === chapter.number
      )
      : null;

    return original
      ? {
          ...original,
          startScene: chapter.startScene,
          sceneCount: chapter.sceneCount,
          scenes: chapter.scenes,
          ending: chapter.ending ?? original.ending ?? null
        }
      : chapter;
  });

  const content = {
    manifest: {
      ...manifest,
      startScene,
      chapters: manifestChapters
    },
    scenes,
    chapters,
    startScene,
    root
  };

  const validation = validateVnContent(content);
  content.validation = validation;
  if (validation.errors.length > 0 && options.strict !== false) {
    throw new VnContentError(validation.errors);
  }
  return content;
}

/** Load content without throwing; returns { content, error } for server startup. */
function loadVnContentSafe(options = {}) {
  try {
    return { content: loadVnContent(options), error: null };
  } catch (error) {
    return {
      content: null,
      error: error instanceof VnContentError ? error : new Error(error.message)
    };
  }
}

module.exports = {
  DEFAULT_CONTENT_ROOT,
  REPO_ROOT,
  VnContentError,
  loadVnContent,
  loadVnContentSafe
};