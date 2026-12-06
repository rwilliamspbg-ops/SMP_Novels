'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const {
  KEEP_COMPOUNDS,
  buildManuscriptPackage,
  countWords,
  normalizeManuscriptText,
  sha256
} = require('../src/manuscript-normalize');
const {
  loadManuscriptData,
  resetManuscriptDataCache
} = require('../src/manuscript-data');

const root = path.join(__dirname, '..');
const contentDir = path.join(root, 'src', 'content');
const manuscriptPath = path.join(contentDir, 'manuscript.json');
const manifestPath = path.join(contentDir, 'manuscript.manifest.json');
const reviewPath = path.join(contentDir, 'manuscript.dehyphenation-review.json');
const bodiesDir = path.join(contentDir, 'manuscript', 'bodies');

test('joins hard wraps but preserves short block paragraphs', () => {
  const prose = 'This is a long enough prose line that it should be joined with the next line without inserting a break.\nAnd this is the continuation of the same sentence.';
  const { text, review } = normalizeManuscriptText(prose);
  assert.equal(
    text,
    'This is a long enough prose line that it should be joined with the next line without inserting a break. And this is the continuation of the same sentence.'
  );
  assert.equal(review.hardWrapsJoined, 1);
  assert.equal(review.blockParagraphs, 0);

  const block = [
    'Zero-Proof Verification: Complete',
    'PQC Session Established',
    'eBPF Steering Active',
    'Multi-Krum Filter Passed'
  ].join('\n');
  const blocked = normalizeManuscriptText(block);
  assert.equal(
    blocked.text,
    'Zero-Proof Verification: Complete\n\nPQC Session Established\n\neBPF Steering Active\n\nMulti-Krum Filter Passed'
  );
  assert.equal(blocked.review.blockParagraphs, 1);
  assert.equal(blocked.review.hardWrapsJoined, 0);
});

test('joins soft hyphens, keeps allowlisted compounds, and preserves em dashes', () => {
  assert.equal(normalizeManuscriptText('some-\nthing').text, 'something');

  const kept = normalizeManuscriptText('half-\nsleep');
  assert.equal(kept.text, 'half-sleep');
  assert.equal(kept.review.softHyphenBreaks, 1);
  assert.equal(kept.review.softHyphensJoined, 0);
  assert.equal(kept.review.softHyphensKept, 1);
  assert.equal(kept.review.breaks[0].action, 'keep');
  assert.equal(kept.review.breaks[0].token, 'half-sleep');

  const joined = normalizeManuscriptText('some-\nthing');
  assert.equal(joined.review.softHyphensJoined, 1);
  assert.equal(joined.review.breaks[0].action, 'join');

  const emDash = normalizeManuscriptText('somewhere--\nprobably');
  assert.equal(emDash.text, 'somewhere--probably');
  assert.equal(emDash.review.emDashLineBreaks, 1);
  assert.equal(emDash.review.breaks[0].action, 'em-dash');
  assert.equal(emDash.review.breaks[0].token, 'somewhere--probably');
});

test('normalization is idempotent for already-normalized prose', () => {
  const source = fs.readFileSync(manuscriptPath, 'utf8');
  const manuscript = JSON.parse(source);
  for (const entry of manuscript.chapters) {
    const first = normalizeManuscriptText(entry.text);
    const second = normalizeManuscriptText(first.text);
    assert.equal(second.text, first.text, `normalization is not idempotent for ${entry.id}`);
    assert.equal(second.review.softHyphenBreaks, 0);
    assert.equal(second.review.hardWrapsJoined, 0);
  }
});

test('committed manifest, bodies, and review list are complete and hash-linked', () => {
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  const review = JSON.parse(fs.readFileSync(reviewPath, 'utf8'));
  const source = fs.readFileSync(manuscriptPath);

  assert.equal(manifest.entryCount, 40);
  assert.equal(manifest.chapters.length, 40);
  assert.equal(manifest.wordCount, manifest.chapters.reduce((total, chapter) => total + chapter.words, 0));
  assert.equal(manifest.source.sha256, sha256(source));
  assert.equal(manifest.source.bytes, source.length);
  assert.equal(manifest.chapters.some((chapter) => Object.prototype.hasOwnProperty.call(chapter, 'text')), false);

  assert.equal(review.entries, 40);
  assert.equal(review.breaks.length, 118);
  assert.equal(review.softHyphenBreaks, 108);
  assert.equal(review.softHyphensJoined, 101);
  assert.equal(review.softHyphensKept, 7);
  assert.equal(review.emDashLineBreaks, 10);
  assert.deepEqual(
    review.breaks.filter((entry) => entry.action === 'keep').map((entry) => entry.token).sort(),
    [...KEEP_COMPOUNDS].sort()
  );

  for (const entry of manifest.chapters) {
    const bodyPath = path.join(bodiesDir, path.basename(entry.body));
    const body = JSON.parse(fs.readFileSync(bodyPath, 'utf8'));
    assert.equal(body.id, entry.id);
    assert.equal(body.sha256, entry.sha256);
    assert.equal(sha256(body.text), entry.sha256);
    assert.equal(countWords(body.text), entry.words);
    assert.ok(!body.text.includes('-\n'), `${entry.id} still has a soft-hyphen line break`);
  }
});

test('buildManuscriptPackage is deterministic and the committed build is current', () => {
  const manuscript = JSON.parse(fs.readFileSync(manuscriptPath, 'utf8'));
  const first = buildManuscriptPackage(manuscript, { sourcePath: manuscriptPath, root: contentDir });
  const second = buildManuscriptPackage(manuscript, { sourcePath: manuscriptPath, root: contentDir });

  assert.equal(first.bodies.size, 40);
  assert.deepEqual(first.manifest, second.manifest);
  assert.deepEqual(first.review, second.review);

  const output = execFileSync(
    process.execPath,
    [path.join(root, 'scripts', 'build-manuscript.js'), '--check'],
    { cwd: root, encoding: 'utf8' }
  );
  assert.match(output, /manifest is current/);
});

test('loader serves manifest metadata and normalized bodies without embedding text in the manifest', () => {
  resetManuscriptDataCache();
  const { manifest, chapters } = loadManuscriptData();

  assert.equal(chapters.length, 40);
  assert.equal(manifest.entryCount, 40);
  assert.equal(manifest.chapters.some((chapter) => typeof chapter.text === 'string'), false);
  assert.equal(chapters.every((chapter) => typeof chapter.text === 'string' && chapter.text.length > 0), true);

  const one = loadManuscriptData().byId.get('1');
  assert.ok(one.text.includes("The sound wasn't loud"));
  assert.equal(one.sha256, manifest.chapters.find((chapter) => chapter.id === 1).sha256);
  assert.equal(loadManuscriptData().byId.get('999'), undefined);
  assert.equal(loadManuscriptData().byId.get('prologue').title, 'Prologue: The First Success');
});