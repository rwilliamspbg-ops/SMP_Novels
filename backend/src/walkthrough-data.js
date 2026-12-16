'use strict';

/**
 * Loader for the 40-entry walkthrough manifest and its manuscript bodies.
 *
 * The manifest lives at the repo root (content/walkthrough/manifest.json) and
 * is generated/validated by content/walkthrough/validate.js. Bodies are the
 * same normalized files used by the manuscript API. Every body is checked
 * against the manifest hash and its own hash before it is served.
 */

const fs = require('node:fs');
const path = require('node:path');

const { sha256 } = require('./manuscript-normalize');

const walkthroughRoot = path.resolve(__dirname, '../../content/walkthrough');
const manifestPath = path.join(walkthroughRoot, 'manifest.json');
const beatsPath = path.join(walkthroughRoot, 'code-beats.json');
const manuscriptRoot = path.join(__dirname, 'content', 'manuscript');
const bodiesRoot = path.join(manuscriptRoot, 'bodies');

let cache = null;
let beatsCache = null;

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
        'Walkthrough manifest is missing. Run the content pipeline for content/walkthrough/.'
      );
    }
    throw error;
  }

  if (!Array.isArray(manifest.entries)) {
    throw new Error('Walkthrough manifest is malformed: "entries" must be an array');
  }

  for (const entry of manifest.entries) {
    if (typeof entry.id !== 'string' || !entry.id) {
      throw new Error('Walkthrough manifest entry is missing a string id');
    }
    if (typeof entry.body !== 'string' || !entry.body.startsWith('bodies/')) {
      throw new Error(`Walkthrough entry ${entry.id} has an invalid body path`);
    }
  }

  return manifest;
}

function resolveBodyPath(bodyPath) {
  const resolved = path.resolve(manuscriptRoot, bodyPath);
  if (!resolved.startsWith(path.resolve(bodiesRoot) + path.sep)) {
    throw new Error(`Walkthrough body ${bodyPath} escapes the bodies directory`);
  }
  return resolved;
}

function loadWalkthroughData() {
  if (cache) return cache;

  const manifest = readManifest();
  const entries = manifest.entries.map((entry) => {
    if (typeof entry.body !== 'string' || !entry.body.startsWith('bodies/')) {
      throw new Error(`Walkthrough entry ${entry.id} has an invalid body path`);
    }

    const bodyPath = resolveBodyPath(entry.body);
    const body = readJson(bodyPath);
    if (String(body.id) !== String(entry.id)) {
      throw new Error(`Walkthrough body ${entry.body} has id ${body.id}, expected ${entry.id}`);
    }
    if (body.sha256 !== entry.sha256) {
      throw new Error(
        `Walkthrough body hash mismatch for ${entry.id}: ${body.sha256} != ${entry.sha256}`
      );
    }
    if (sha256(body.text) !== entry.sha256) {
      throw new Error(`Walkthrough body text hash mismatch for ${entry.id}`);
    }

    return { ...entry, text: body.text };
  });

  const byId = new Map(entries.map((entry) => [entry.id, entry]));
  cache = { manifest, entries, byId };
  return cache;
}

function resetWalkthroughDataCache() {
  cache = null;
}

function getCodeBeats() {
  if (!beatsCache) beatsCache = readJson(beatsPath);
  return beatsCache;
}

function getManifest() {
  return readManifest();
}

function getEntry(id) {
  if (id === undefined || id === null) return null;
  return loadWalkthroughData().byId.get(String(id)) || null;
}

function getAllEntries() {
  return loadWalkthroughData().entries;
}

module.exports = {
  loadWalkthroughData,
  readManifest,
  resetWalkthroughDataCache,
  resolveBodyPath,
  getManifest,
  getCodeBeats,
  getEntry,
  getAllEntries
};
