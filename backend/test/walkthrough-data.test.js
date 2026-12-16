'use strict';

/**
 * Loader contract tests for the walkthrough pilot.
 *
 * Covers content/walkthrough/manifest.json plus the normalized manuscript
 * bodies under src/content/manuscript/bodies/. These run without PostgreSQL
 * and guard entry order, totals, and hashes so content pipeline regressions
 * fail here instead of in the UI.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');

const { sha256 } = require('../src/manuscript-normalize');
const {
  loadWalkthroughData,
  resetWalkthroughDataCache,
  resolveBodyPath,
  getManifest,
  getEntry,
  getAllEntries
} = require('../src/walkthrough-data');

const EXPECTED_ENTRY_COUNT = 40;
const EXPECTED_WORD_COUNT = 19674;
const CHAPTER_1_SHA256 = 'c63238a4f49e3cc899c6b0bef40c7a0478258289315da98abf83a3ef5a677ace';

function wordCount(text) {
  return text.trim().split(/\s+/).filter(Boolean).length;
}

function expectedIds() {
  return ['prologue', ...Array.from({ length: 38 }, (_, index) => String(index + 1)), 'epilogue'];
}

test('manifest declares 40 entries totalling 19674 words', () => {
  const manifest = getManifest();

  assert.equal(manifest.entryCount, EXPECTED_ENTRY_COUNT);
  assert.equal(manifest.entries.length, EXPECTED_ENTRY_COUNT);
  assert.equal(manifest.wordCount, EXPECTED_WORD_COUNT);
});

test('entries load in order: prologue, chapters 1-38, epilogue', () => {
  const entries = getAllEntries();
  const ids = entries.map((entry) => entry.id);

  assert.equal(entries.length, EXPECTED_ENTRY_COUNT);
  assert.deepEqual(ids, expectedIds());

  for (const entry of entries) {
    assert.equal(typeof entry.text, 'string', `${entry.id} should carry its body text`);
    assert.ok(entry.text.length > 0, `${entry.id} should not be empty`);
  }
});

test('chapters 1-38 are keyed by their number with prologue and epilogue flanking them', () => {
  const entries = getAllEntries();

  assert.equal(entries[0].kind, 'prologue');
  assert.equal(entries[0].id, 'prologue');
  assert.equal(entries[entries.length - 1].kind, 'epilogue');
  assert.equal(entries[entries.length - 1].id, 'epilogue');

  for (const entry of entries.slice(1, 39)) {
    assert.equal(entry.kind, 'chapter', `entry ${entry.id} should be a chapter`);
    assert.equal(entry.number, Number(entry.id), `entry ${entry.id} number should match its id`);
  }
});

test('entries total 19674 words, per manifest and per body text', () => {
  const entries = getAllEntries();

  const fromManifest = entries.reduce((total, entry) => total + entry.words, 0);
  const fromText = entries.reduce((total, entry) => total + wordCount(entry.text), 0);

  assert.equal(fromManifest, EXPECTED_WORD_COUNT);
  assert.equal(fromText, EXPECTED_WORD_COUNT);
  assert.equal(fromManifest, fromText, 'manifest word counts must match body text');
});

test('every entry hash equals the sha256 of its body text', () => {
  for (const entry of getAllEntries()) {
    assert.equal(sha256(entry.text), entry.sha256, `hash mismatch for entry ${entry.id}`);
  }
});

test('chapter 1 has 697 words, 4185 characters, and the pinned sha256', () => {
  const chapter1 = getEntry('1');

  assert.ok(chapter1, 'chapter 1 should exist');
  assert.equal(chapter1.id, '1');
  assert.equal(chapter1.words, 697);
  assert.equal(wordCount(chapter1.text), 697);
  assert.equal(chapter1.text.length, 4185);
  assert.equal(sha256(chapter1.text), CHAPTER_1_SHA256);
  assert.equal(chapter1.sha256, CHAPTER_1_SHA256);
});

test('getEntry returns null for unknown or missing ids', () => {
  assert.equal(getEntry('does-not-exist'), null);
  assert.equal(getEntry('39'), null);
  assert.equal(getEntry(''), null);
  assert.equal(getEntry(undefined), null);
  assert.equal(getEntry(null), null);
});

test('data cache is reused until reset, and reset rebuilds equivalent data', () => {
  resetWalkthroughDataCache();
  const first = loadWalkthroughData();

  assert.equal(loadWalkthroughData(), first, 'loadWalkthroughData should reuse the cache');

  resetWalkthroughDataCache();
  const rebuilt = loadWalkthroughData();

  assert.notEqual(rebuilt, first, 'resetWalkthroughDataCache should clear the cache');
  assert.equal(rebuilt.entries.length, EXPECTED_ENTRY_COUNT);
  assert.deepEqual(
    rebuilt.entries.map((entry) => [entry.id, entry.words, entry.sha256]),
    first.entries.map((entry) => [entry.id, entry.words, entry.sha256]),
    'rebuilt entries should match the previously cached entries'
  );
  assert.equal(rebuilt.byId.get('1').text, first.byId.get('1').text);
  assert.equal(getEntry('prologue').sha256, first.byId.get('prologue').sha256);
});

test('body paths resolve inside the bodies tree, including subdirectories', () => {
  assert.ok(
    resolveBodyPath('bodies/sub/01.json').endsWith(path.join('bodies', 'sub', '01.json')),
    'nested body paths should keep their subdirectory'
  );
  assert.throws(
    () => resolveBodyPath('bodies/../../etc/passwd'),
    /escapes the bodies directory/,
    'body paths must not escape the bodies directory'
  );
});