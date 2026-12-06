'use strict';

/**
 * Loader for the normalized manuscript.
 *
 * The manifest is metadata only (ids, titles, pages, word counts, hashes).
 * Chapter bodies live in `src/content/manuscript/bodies/<id>.json` and are
 * fetched on demand by the server. Each body hash is checked against the
 * manifest so a truncated or edited body fails loudly instead of silently
 * serving stale prose.
 */

const fs = require('node:fs');
const path = require('node:path');

const { sha256 } = require('./manuscript-normalize');

const contentDir = path.join(__dirname, 'content');
const manifestPath = path.join(contentDir, 'manuscript.manifest.json');
const bodiesDir = path.join(contentDir, 'manuscript', 'bodies');

let cache = null;

function readJson(filePath) {
  return JSON.parse(fs.readFileSync(filePath, 'utf8'));
}

function readManifest() {
  let manifest;
  try {
    manifest = readJson(manifestPath);
  } catch (error) {
    if (error.code === 'ENOENT') {
      throw new Error(
        'Manuscript manifest is missing. Run `npm run content:manuscript` in backend/ to generate it.'
      );
    }
    throw error;
  }

  if (!Array.isArray(manifest.chapters)) {
    throw new Error('Manuscript manifest is malformed: "chapters" must be an array');
  }

  for (const entry of manifest.chapters) {
    if (typeof entry.body !== 'string' || !entry.body.startsWith('bodies/')) {
      throw new Error(`Manuscript manifest entry ${entry.id} has an invalid body path`);
    }
  }

  return manifest;
}

function loadManuscriptData() {
  if (cache) return cache;

  const manifest = readManifest();

  const chapters = manifest.chapters.map((entry) => {
    if (typeof entry.body !== 'string' || !entry.body.startsWith('bodies/')) {
      throw new Error(`Manuscript manifest entry ${entry.id} has an invalid body path`);
    }
    const bodyPath = path.resolve(bodiesDir, path.basename(entry.body));
    if (!bodyPath.startsWith(path.resolve(bodiesDir) + path.sep)) {
      throw new Error(`Manuscript manifest entry ${entry.id} escapes the bodies directory`);
    }
    const body = readJson(bodyPath);
    if (body.id !== entry.id) {
      throw new Error(`Manuscript body ${entry.body} has id ${body.id}, expected ${entry.id}`);
    }
    if (body.sha256 !== entry.sha256) {
      throw new Error(
        `Manuscript body hash mismatch for ${entry.id}: ` +
        `${body.sha256} != ${entry.sha256}`
      );
    }
    if (sha256(body.text) !== entry.sha256) {
      throw new Error(`Manuscript body text hash mismatch for ${entry.id}`);
    }
    return { ...entry, text: body.text };
  });

  const byId = new Map(chapters.map((chapter) => [String(chapter.id), chapter]));
  cache = { manifest, chapters, byId };
  return cache;
}

function resetManuscriptDataCache() {
  cache = null;
}

function getManifest() {
  return readManifest();
}

function getChapter(id) {
  if (id === undefined || id === null) return null;
  return loadManuscriptData().byId.get(String(id)) || null;
}

function getChapterIds() {
  return loadManuscriptData().chapters.map((chapter) => chapter.id);
}

function getAllChapters() {
  return loadManuscriptData().chapters;
}

module.exports = {
  loadManuscriptData,
  readManifest,
  resetManuscriptDataCache,
  getManifest,
  getChapter,
  getChapterIds,
  getAllChapters
};