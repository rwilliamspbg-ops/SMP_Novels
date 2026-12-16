/**
 * Content loading with a local pilot fallback.
 *
 * The backend content endpoint is authoritative. If it is unavailable, the
 * built-in pilot keeps the app playable. If it is valid but does not cover
 * chapters 1-5, missing pilot scenes/chapters are merged in from the fallback
 * so the shell can still demonstrate the full arc.
 */

import { fallbackContent } from './fallback-content.js';
import { normalizeContent, validateContent } from './resolve.js';

export const CONTENT_ENDPOINT = '/api/visual-novel/content';

function chaptersCoverPilot(content) {
  const numbers = new Set((content?.manifest?.chapters ?? []).map((chapter) => chapter.number));
  return [1, 2, 3, 4, 5].every((number) => numbers.has(number));
}

function hasStart(content) {
  return Boolean(content?.manifest?.startScene && content.sceneIndex?.has(content.manifest.startScene));
}

export function mergeFallback(content, fallback = fallbackContent) {
  const primary = normalizeContent(content);
  const local = normalizeContent(fallback);
  if (chaptersCoverPilot(primary) && hasStart(primary)) return primary;

  const scenes = [...primary.scenes];
  const seen = new Set(scenes.map((scene) => scene.id));
  for (const scene of local.scenes) {
    if (seen.has(scene.id)) continue;
    scenes.push(scene);
    seen.add(scene.id);
  }

  const chapters = primary.manifest.chapters.map((chapter) => ({ ...chapter, scenes: [...chapter.scenes] }));
  for (const localChapter of local.manifest.chapters) {
    let chapter = chapters.find((candidate) => candidate.number === localChapter.number);
    if (!chapter) {
      chapters.push({ ...localChapter, scenes: [...localChapter.scenes] });
      continue;
    }
    for (const sceneId of localChapter.scenes) {
      if (!chapter.scenes.includes(sceneId)) chapter.scenes.push(sceneId);
    }
    if (!chapter.ending && localChapter.ending) chapter.ending = localChapter.ending;
    if (!chapter.title) chapter.title = localChapter.title;
  }
  chapters.sort((a, b) => a.number - b.number);

  const manifest = {
    ...primary.manifest,
    chapters,
    characters: primary.manifest.characters.length
      ? primary.manifest.characters
      : local.manifest.characters,
    assets: {
      backgrounds: primary.manifest.assets.backgrounds.length
        ? primary.manifest.assets.backgrounds
        : local.manifest.assets.backgrounds,
      portraits: primary.manifest.assets.portraits.length
        ? primary.manifest.assets.portraits
        : local.manifest.assets.portraits
    },
    codeBeats: primary.manifest.codeBeats.length
      ? primary.manifest.codeBeats
      : local.manifest.codeBeats,
    votes: primary.manifest.votes.length
      ? primary.manifest.votes
      : local.manifest.votes,
    startScene: primary.manifest.startScene || local.manifest.startScene,
    startChapter: primary.manifest.startChapter || local.manifest.startChapter
  };

  const merged = normalizeContent({ manifest, scenes });
  return merged;
}

export async function loadContent({ fetchImpl = fetch, fallback = fallbackContent, signal } = {}) {
  const response = await fetchImpl(CONTENT_ENDPOINT, {
    headers: { Accept: 'application/json' },
    signal
  });
  if (!response.ok) {
    throw new Error(`Content request failed with ${response.status} ${response.statusText}`.trim());
  }
  const payload = await response.json();
  const content = normalizeContent(payload);
  const validation = validateContent(content);
  if (!validation.ok) {
    throw new Error(validation.errors.join(' '));
  }
  const merged = mergeFallback(content);
  return {
    content: merged,
    validation: {
      ok: true,
      errors: [],
      warnings: [...content.warnings, ...merged.warnings]
    },
    source: 'api'
  };
}

export async function loadContentWithFallback(options = {}) {
  try {
    return await loadContent(options);
  } catch (error) {
    const content = normalizeContent(options.fallback || fallbackContent);
    return {
      content,
      validation: validateContent(content),
      source: 'fallback',
      error: error instanceof Error ? error.message : String(error)
    };
  }
}