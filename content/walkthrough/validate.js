#!/usr/bin/env node
'use strict';

/**
 * Validate content/walkthrough/manifest.json and code-beats.json.
 *
 * Node stdlib only (fs, path, crypto). The normalization logic below is a
 * mirror of backend/src/manuscript-normalize.js (normalization v2.0.0), used
 * to prove that each body hash is the sha256 of the normalized source text,
 * not of the raw PDF extraction. Keep the mirror in sync if the backend
 * normalizer changes; `npm run content:manuscript:check` guards the backend
 * files themselves.
 */

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const ROOT = path.resolve(__dirname, '..', '..');
const MANIFEST_PATH = path.join(__dirname, 'manifest.json');
const BEATS_PATH = path.join(__dirname, 'code-beats.json');
const LESSONS_DIR = path.join(__dirname, 'lessons');
const BACKEND_MANIFEST_PATH = path.join(ROOT, 'backend/src/content/manuscript.manifest.json');
const BACKEND_SOURCE_PATH = path.join(ROOT, 'backend/src/content/manuscript.json');
const MANUSCRIPT_DIR = path.join(ROOT, 'backend/src/content/manuscript');

const errors = [];
const check = (condition, message) => {
  if (!condition) errors.push(message);
};

const sha256 = (value) => crypto.createHash('sha256').update(value).digest('hex');

// --- Mirror of backend/src/manuscript-normalize.js (v2.0.0) ---

const KEEP_COMPOUNDS = new Set([
  'half-sleep',
  'quantum-resistant',
  'meta-layer',
  'enterprise-grade',
  'memory-hard',
  'court-room',
  'strong-arming'
]);

function countWords(text) {
  return String(text).split(/\s+/).filter(Boolean).length;
}

function lastToken(line) {
  const match = String(line).match(/\S*$/);
  return match ? match[0] : '';
}

function firstToken(line) {
  const match = String(line).match(/^\s*(\S+)/);
  return match ? match[1] : '';
}

function looksLikeBlock(lines) {
  if (lines.length < 3) return false;
  const trimmed = lines.map((line) => line.trim());
  const average = trimmed.reduce((sum, line) => sum + line.length, 0) / trimmed.length;
  const shortRatio = trimmed.filter((line) => line.length < 50).length / trimmed.length;
  return average < 36 && shortRatio >= 0.75;
}

function dehyphenateText(raw) {
  const lines = String(raw).split('\n');
  let softHyphenBreaks = 0;
  let softHyphensJoined = 0;
  let softHyphensKept = 0;
  let emDashLineBreaks = 0;

  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];
    let nextIndex = index + 1;
    while (nextIndex < lines.length && lines[nextIndex].trim() === '') nextIndex += 1;
    if (nextIndex >= lines.length) continue;
    const next = lines[nextIndex];
    const removed = nextIndex - index;

    if (line.endsWith('--')) {
      emDashLineBreaks += 1;
      const left = lastToken(line).replace(/--$/, '');
      const right = firstToken(next);
      lines[index] = line + next;
      lines.splice(index + 1, removed);
      index -= 1;
      continue;
    }

    if (!line.endsWith('-')) continue;

    const left = lastToken(line).replace(/-+$/, '');
    const right = firstToken(next);
    if (!left || !right) continue;

    const hyphenated = `${left}-${right}`;
    const keep = KEEP_COMPOUNDS.has(hyphenated.toLowerCase());
    softHyphenBreaks += 1;
    if (keep) softHyphensKept += 1;
    else softHyphensJoined += 1;

    lines[index] = keep ? line + next : line.slice(0, -1) + next;
    lines.splice(index + 1, removed);
    index -= 1;
  }

  return { text: lines.join('\n'), counts: { softHyphenBreaks, softHyphensJoined, softHyphensKept, emDashLineBreaks } };
}

function normalizeManuscriptText(raw) {
  const source = String(raw).replace(/\r\n?/g, '\n');
  const dehyphenated = dehyphenateText(source);
  const paragraphs = dehyphenated.text.split(/\n{2,}/);
  const output = [];
  let hardWrapsJoined = 0;
  let blockParagraphs = 0;
  let blockLines = 0;

  for (const paragraph of paragraphs) {
    if (paragraph.trim() === '') continue;
    const lines = paragraph.split('\n').map((line) => line.trim()).filter(Boolean);
    if (lines.length === 0) continue;

    if (looksLikeBlock(lines)) {
      blockParagraphs += 1;
      blockLines += lines.length;
      output.push(...lines);
      continue;
    }

    if (lines.length > 1) hardWrapsJoined += lines.length - 1;
    output.push(lines.join(' '));
  }

  return { text: output.join('\n\n'), review: { ...dehyphenated.counts, hardWrapsJoined, blockParagraphs, blockLines } };
}

// --- Load inputs ---

function readJson(filePath, label) {
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch (error) {
    errors.push(`${label} is not valid JSON or is unreadable: ${error.message}`);
    return null;
  }
}

const manifest = readJson(MANIFEST_PATH, 'content/walkthrough/manifest.json');
const beatsDoc = readJson(BEATS_PATH, 'content/walkthrough/code-beats.json');
const backendManifest = readJson(BACKEND_MANIFEST_PATH, 'backend/src/content/manuscript.manifest.json');
const backendSource = readJson(BACKEND_SOURCE_PATH, 'backend/src/content/manuscript.json');

if (errors.length > 0) {
  console.error('Walkthrough content validation');
  console.error('\nResult: FAIL');
  for (const error of errors) console.error(`  - ${error}`);
  process.exit(1);
}

const entries = manifest.entries;
const beats = beatsDoc.beats;
const backendById = new Map(backendManifest.chapters.map((chapter) => [String(chapter.id), chapter]));
const sourceById = new Map(backendSource.chapters.map((chapter) => [String(chapter.id), chapter]));
const beatsById = new Map(beats.map((beat) => [beat.id, beat]));

const lessonFiles = fs.readdirSync(LESSONS_DIR).filter((file) => /^ch-\d{2}\.json$/.test(file)).sort();
const lessons = [];
for (const file of lessonFiles) {
  const data = readJson(path.join(LESSONS_DIR, file), `content/walkthrough/lessons/${file}`);
  if (data && data.lesson) lessons.push(data.lesson);
}
const lessonByChapter = new Map(lessons.map((lesson) => [String(lesson.chapterId), lesson]));
const lessonById = new Map(lessons.map((lesson) => [lesson.id, lesson]));
const expectedIds = ['prologue', ...Array.from({ length: 38 }, (_, index) => String(index + 1)), 'epilogue'];
const expectedBeatChapters = Array.from({ length: 38 }, (_, index) => String(index + 1));
const allCueIds = new Set();
let duplicateCueIds = false;

// --- Top-level shape and order ---

check(manifest && Array.isArray(manifest.entries), 'manifest.json must be an object with an entries array');
check(beatsDoc && Array.isArray(beatsDoc.beats), 'code-beats.json must be an object with a beats array');
check(Array.isArray(entries) && entries.length === 40, `manifest must have exactly 40 entries (found ${Array.isArray(entries) ? entries.length : 'non-array'})`);
check(Array.isArray(beats) && beats.length === 38, `code-beats.json must have exactly 38 beats (found ${Array.isArray(beats) ? beats.length : 'non-array'})`);

if (Array.isArray(entries)) {
  check(
    entries.length === expectedIds.length && entries.every((entry, index) => entry && entry.id === expectedIds[index]),
    'entries are in order: prologue, 1..38, epilogue'
  );
  const ids = entries.map((entry) => entry && entry.id);
  check(new Set(ids).size === ids.length, 'entry ids are unique');
}

check(
  manifest && manifest.entryCount === 40 && manifest.entryCount === entries.length,
  'manifest.entryCount is 40 and matches the entries array'
);

const totalWords = Array.isArray(entries) ? entries.reduce((sum, entry) => sum + (Number(entry.words) || 0), 0) : 0;
check(manifest && manifest.wordCount === totalWords, `manifest.wordCount (${manifest && manifest.wordCount}) equals the sum of entry words (${totalWords})`);
check(
  manifest && manifest.source && manifest.source.sha256 === backendManifest.source.sha256 && manifest.source.bytes === backendManifest.source.bytes,
  'manifest source sha256/bytes match the backend manuscript source'
);
check(
  manifest && manifest.normalizationVersion === backendManifest.normalizationVersion,
  `manifest normalizationVersion (${manifest && manifest.normalizationVersion}) matches the backend (${backendManifest.normalizationVersion})`
);

// --- Per-entry checks ---

let backendFieldMatches = 0;
let bodyVerified = 0;
let sceneOk = 0;
let cueOk = 0;
let authoredGuides = 0;
let placeholderGuides = 0;
let codeBeatRefOk = 0;

for (const entry of entries) {
  const label = `entry ${entry.id}`;
  const backend = backendById.get(entry.id);
  const raw = sourceById.get(entry.id);

  if (!backend) {
    errors.push(`${label}: id is not present in backend/src/content/manifest.json`);
    continue;
  }
  if (!raw) {
    errors.push(`${label}: id is not present in backend/src/content/manuscript.json`);
    continue;
  }

  const fieldsMatch =
    entry.words === backend.words &&
    entry.page === backend.page &&
    entry.body === backend.body &&
    entry.sha256 === backend.sha256 &&
    entry.number === backend.number;
  if (fieldsMatch) backendFieldMatches += 1;
  else {
    errors.push(
      `${label}: backend mismatch (words ${entry.words}/${backend.words}, page ${entry.page}/${backend.page}, ` +
      `body ${entry.body}/${backend.body}, sha256 ${entry.sha256}/${backend.sha256}, number ${entry.number}/${backend.number})`
    );
  }

  const titleOk =
    entry.title === backend.title ||
    (entry.id === '11' && entry.title === 'Bogotá Burnout' && backend.title === 'Bogot Burnout');
  if (!titleOk) {
    errors.push(`${label}: title ${JSON.stringify(entry.title)} does not match backend ${JSON.stringify(backend.title)}`);
  }

  const bodyPath = path.resolve(MANUSCRIPT_DIR, entry.body);
  if (!bodyPath.startsWith(MANUSCRIPT_DIR + path.sep)) {
    errors.push(`${label}: body path escapes the manuscript directory: ${entry.body}`);
    continue;
  }

  let body;
  try {
    body = JSON.parse(fs.readFileSync(bodyPath, 'utf8'));
  } catch (error) {
    errors.push(`${label}: body file is unreadable or invalid JSON: ${error.message}`);
    continue;
  }

  const normalized = normalizeManuscriptText(raw.text);
  const bodyChecks = [
    [body.id === backend.id, 'body id does not match backend id'],
    [body.sha256 === entry.sha256, 'body sha256 does not match the manifest entry'],
    [sha256(body.text) === entry.sha256, 'sha256(body.text) does not match the manifest entry'],
    [normalized.text === body.text, 'body text differs from the backend-normalized source text'],
    [sha256(normalized.text) === entry.sha256, 'sha256 of the re-normalized source does not match the manifest entry'],
    [countWords(normalized.text) === entry.words, 're-normalized word count does not match the manifest entry'],
    [entry.sourceSha256 === sha256(raw.text), 'sourceSha256 does not match the raw source text']
  ];
  const failed = bodyChecks.filter(([ok]) => !ok).map(([, message]) => message);
  if (failed.length > 0) errors.push(`${label}: ${failed.join('; ')}`);
  else bodyVerified += 1;

  if (/^F(?:[1-9]|1[0-2])$/.test(entry.scene)) sceneOk += 1;
  else errors.push(`${label}: scene ${JSON.stringify(entry.scene)} is not one of F1-F12`);

  const minimumCues = entry.kind === 'chapter' ? 3 : 2;
  if (!Array.isArray(entry.cues)) {
    errors.push(`${label}: cues must be an array of cue objects`);
    continue;
  }
  if (entry.cues.length < minimumCues) {
    errors.push(`${label}: has ${entry.cues.length} cue(s); expected at least ${minimumCues}`);
  }

  const paragraphs = body.text.split(/\n{2,}/).filter((paragraph) => paragraph.trim() !== '');
  const lines = body.text.split('\n');
  let cueShapeOk = true;
  for (const cue of entry.cues) {
    if (!cue || typeof cue !== 'object') {
      errors.push(`${label}: cue is not an object`);
      cueShapeOk = false;
      continue;
    }
    if (typeof cue.id !== 'string' || cue.id === '') {
      errors.push(`${label}: cue has an invalid id`);
      cueShapeOk = false;
    } else if (allCueIds.has(cue.id)) {
      errors.push(`${label}: duplicate cue id ${cue.id}`);
      duplicateCueIds = true;
      cueShapeOk = false;
    } else {
      allCueIds.add(cue.id);
    }
    if (cue.at !== 'paragraph' && cue.at !== 'line') {
      errors.push(`${label}: cue ${cue.id} has at=${JSON.stringify(cue.at)}, expected "paragraph" or "line"`);
      cueShapeOk = false;
    }
    if (!Number.isInteger(cue.index) || cue.index < 0) {
      errors.push(`${label}: cue ${cue.id} index must be a non-negative integer`);
      cueShapeOk = false;
    }
    if (typeof cue.motif !== 'string' || cue.motif === '') {
      errors.push(`${label}: cue ${cue.id} needs a non-empty string motif`);
      cueShapeOk = false;
    }
    if (cue.at === 'paragraph' && Number.isInteger(cue.index) && cue.index >= paragraphs.length) {
      errors.push(`${label}: cue ${cue.id} paragraph index ${cue.index} is outside ${paragraphs.length} paragraphs`);
      cueShapeOk = false;
    }
    if (cue.at === 'line' && Number.isInteger(cue.index) && cue.index >= lines.length) {
      errors.push(`${label}: cue ${cue.id} line index ${cue.index} is outside ${lines.length} lines`);
      cueShapeOk = false;
    }
  }
  if (cueShapeOk) cueOk += 1;

  if (entry.kind === 'chapter') {
    if (typeof entry.codeBeatId === 'string' && beatsById.has(entry.codeBeatId)) codeBeatRefOk += 1;
    else errors.push(`${label}: codeBeatId ${JSON.stringify(entry.codeBeatId)} is missing or not present in code-beats.json`);
  } else if (entry.codeBeatId !== null && entry.codeBeatId !== undefined) {
    errors.push(`${label}: prologue/epilogue must not have a codeBeatId`);
  }

  const guide = entry.guide || {};
  const guideShapeOk =
    guide &&
    typeof guide.summary === 'string' &&
    typeof guide.why === 'string' &&
    Array.isArray(guide.terms) &&
    guide.terms.every((term) => typeof term === 'string');
  if (!guideShapeOk) {
    errors.push(`${label}: guide must contain string summary/why and a terms array of strings`);
  } else if (entry.kind !== 'chapter' || Number(entry.number) < 2 || Number(entry.number) > 38) {
    if (guide.status === 'authored' || guide.summary.trim() || guide.why.trim() || guide.terms.length > 0) {
      errors.push(`${label}: non-expansion guide should remain placeholder`);
    } else {
      placeholderGuides += 1;
    }
  } else if (guide.status === 'authored' && guide.summary.trim() && guide.why.trim() && guide.terms.length > 0) {
    authoredGuides += 1;
  } else {
    errors.push(`${label}: expansion guide must be authored with non-empty summary/why/terms and status "authored"`);
  }
}

// --- Code beats ---

check(beatsDoc.status === 'mixed', 'code-beats.json top-level status is "mixed"');
check(beatsDoc.lessonDependency === 'per-beat', 'code-beats.json declares a per-beat lesson dependency');
check(beatsDoc.wired === 37, 'code-beats.json declares 37 wired beats');
check(beatsDoc.proposed === 1, 'code-beats.json declares 1 proposed pilot beat');

const beatChapterIds = beats.map((beat) => String(beat.chapterId));
check(
  beats.length === 38 &&
    new Set(beatChapterIds).size === 38 &&
    expectedBeatChapters.every((id, index) => beatChapterIds[index] === id),
  'code beats are one per numbered chapter 1..38, in order'
);
check(new Set(beats.map((beat) => beat.id)).size === beats.length, 'code beat ids are unique');

let beatFieldsOk = 0;
for (const beat of beats) {
  const problems = [];
  const chapterNumber = Number(beat.chapterId);
  const lesson = chapterNumber >= 2 ? lessonByChapter.get(String(chapterNumber)) : null;

  if (chapterNumber === 1) {
    if (beat.status !== 'proposed') problems.push('chapter 1 beat should remain proposed');
    if (beat.lessonId != null) problems.push('chapter 1 beat.lessonId must be null');
    if (beat.backendLessonDependency !== false) problems.push('chapter 1 beat.backendLessonDependency must be false');
  } else {
    if (beat.status !== 'wired') problems.push('status is not "wired"');
    if (!lesson) problems.push('no authored lesson for this chapter');
    else {
      if (beat.lessonId !== lesson.id) problems.push('lessonId does not match the chapter lesson');
      if (beat.backendLessonDependency !== true) problems.push('backendLessonDependency must be true');
    }
  }

  if (typeof beat.title !== 'string' || beat.title === '') problems.push('title is missing');
  if (typeof beat.topic !== 'string' || beat.topic !== beat.title) problems.push('topic must equal the plan title');
  if (!/^F(?:[1-9]|1[0-2])$/.test(beat.scene)) problems.push('scene is not one of F1-F12');
  const entry = entries.find((candidate) => candidate.id === String(beat.chapterId));
  if (!entry) problems.push('chapterId is not in the manifest');
  else if (entry.scene !== beat.scene) problems.push('scene does not match the manifest entry');
  if (problems.length > 0) errors.push(`code beat ${beat.id}: ${problems.join('; ')}`);
  else beatFieldsOk += 1;
}
check(beatFieldsOk === 38, '38/38 code beats are scene-matched, with 1 proposed pilot and 37 wired lessons');

check(beatsDoc.count === beats.length, 'code-beats.json count matches the beats array');

// --- Report ---

if (errors.length > 0) {
  console.error('Walkthrough content validation');
  console.error(`  manifest: ${path.relative(ROOT, MANIFEST_PATH)}`);
  console.error(`  beats:    ${path.relative(ROOT, BEATS_PATH)}`);
  console.error(`  source:   ${path.relative(ROOT, BACKEND_SOURCE_PATH)}`);
  console.error(`\nResult: FAIL (${errors.length} error${errors.length === 1 ? '' : 's'})`);
  for (const error of errors) console.error(`  - ${error}`);
  process.exit(1);
}

const cueCount = entries.reduce((sum, entry) => sum + entry.cues.length, 0);
console.log('Walkthrough content validation');
console.log(`  manifest: ${path.relative(ROOT, MANIFEST_PATH)}`);
console.log(`  beats:    ${path.relative(ROOT, BEATS_PATH)}`);
console.log(`  source:   ${path.relative(ROOT, BACKEND_SOURCE_PATH)}`);
console.log('');
console.log('  PASS  JSON parses for manifest, code beats, backend manifest, backend source, and all 40 bodies');
console.log('  PASS  order/ids: prologue, 1..38, epilogue; 40 unique entry ids');
console.log('  PASS  backend match: 40/40 words, pages, body paths, sha256 values, numbers, and titles (39 exact + documented ch11 accent)');
console.log(`  PASS  bodies: 40/40 body hashes and re-normalized source hashes match (sha256 of normalized text)`);
console.log(`  PASS  source hashes: 40/40 per-entry sourceSha256 values match the raw source text`);
console.log(`  PASS  scenes: 40/40 scene ids are in F1-F12`);
console.log(`  PASS  cues: ${cueCount} objects; >=3 per numbered chapter and >=2 for prologue/epilogue; unique ids; indices in range`);
console.log(`  PASS  code beats: 38/38 scene-matched, 1 proposed pilot + 37 wired lessons`);
console.log(`  PASS  lessons/guides: ${lessons.length} lessons; ${authoredGuides} authored guides + ${placeholderGuides} pilot/prologue/epilogue placeholders`);
console.log(`  PASS  metadata: entryCount/wordCount/beat count consistent (${entries.length} entries, ${totalWords} words, ${beats.length} beats)`);
console.log(`\nResult: PASS (${entries.length} entries, ${totalWords} words, ${cueCount} cues, ${beats.length} code beats, ${lessons.length} lessons, ${authoredGuides} authored guides)`);