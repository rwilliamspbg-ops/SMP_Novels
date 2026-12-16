#!/usr/bin/env node
'use strict';

/**
 * Validate a walkthrough lesson/guide file (or all ch-*.json files).
 *
 * Usage:
 *   node content/walkthrough/validate-lesson.js content/walkthrough/lessons/ch-02.json
 *   node content/walkthrough/validate-lesson.js
 *
 * The no-argument mode requires all 37 chapters 2-38 and checks cross-file
 * uniqueness. A single-file mode checks that file against the manifest and
 * code-beat contract, including executing every test against the reference.
 */

const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');

const ROOT = path.resolve(__dirname, '../..');
const LESSONS_DIR = path.join(__dirname, 'lessons');
const MANIFEST_PATH = path.join(__dirname, 'manifest.json');
const BEATS_PATH = path.join(__dirname, 'code-beats.json');

function readJson(file) {
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

const manifestDoc = readJson(MANIFEST_PATH);
const entries = Array.isArray(manifestDoc)
  ? manifestDoc
  : manifestDoc.entries || manifestDoc.manifest || [];
const entryByNumber = new Map(entries.map((entry) => [String(entry.number), entry]));

const beatsDoc = readJson(BEATS_PATH);
const beats = Array.isArray(beatsDoc)
  ? beatsDoc
  : beatsDoc.beats || beatsDoc.codeBeats || [];
const beatByChapter = new Map(beats.map((beat) => [String(beat.chapterId), beat]));

const words = (value) => String(value || '').trim().split(/\s+/).filter(Boolean).length;
const hasSolution = (code) =>
  /(^|[\n;])\s*(?:function\s+solution\s*\(|(?:const|let)\s+solution\s*=)/.test(code);
const hasTodo = (code) => /\/\/\s*TODO:/.test(code);
const forbidden = /(^|[^A-Za-z0-9_])(require|fetch|XMLHttpRequest|localStorage|sessionStorage)\s*\(|\b(process|document|window)\./;
const placeholders = /\b(pending|placeholder|TBD|lorem)\b/i;

function runScript(code, label) {
  const context = vm.createContext({ assert, console, setTimeout, clearTimeout });
  try {
    return { error: null, value: vm.runInContext(code, context, { filename: label }) };
  } catch (error) {
    return { error, value: undefined };
  }
}

function checkSolution(code, label, errors) {
  if (!hasSolution(code)) {
    errors.push(`${label}: must define a callable solution`);
    return;
  }
  const probe = runScript(`${code}\n;globalThis.__solution = typeof solution;`, `${label} probe`);
  if (probe.error) errors.push(`${label}: does not execute cleanly (${probe.error.message})`);
  else if (probe.value !== 'function') errors.push(`${label}: solution is not a function`);
}

function validateFile(file, errors) {
  let data;
  try {
    data = readJson(file);
  } catch (error) {
    errors.push(`${path.basename(file)}: invalid JSON (${error.message})`);
    return;
  }

  const chapter = data?.chapter;
  const lesson = data?.lesson;
  const guide = data?.guide;
  if (!chapter || typeof chapter !== 'object') errors.push(`${path.basename(file)}: missing chapter object`);
  if (!lesson || typeof lesson !== 'object') errors.push(`${path.basename(file)}: missing lesson object`);
  if (!guide || typeof guide !== 'object') errors.push(`${path.basename(file)}: missing guide object`);
  if (!chapter || !lesson || !guide) return;

  const number = chapter.number;
  if (!Number.isInteger(number) || number < 2 || number > 38) {
    errors.push(`${path.basename(file)}: chapter.number must be an integer 2-38`);
    return;
  }
  if (chapter.id !== String(number)) {
    errors.push(`${path.basename(file)}: chapter.id must be "${number}" (the manifest id string)`);
  }

  const entry = entryByNumber.get(String(number));
  if (!entry) {
    errors.push(`${path.basename(file)}: no manifest entry for chapter ${number}`);
  } else {
    if (chapter.title !== entry.title) errors.push(`${path.basename(file)}: chapter.title does not match the manifest`);
    if (chapter.scene !== entry.scene) errors.push(`${path.basename(file)}: chapter.scene does not match the manifest`);
    if (chapter.codeBeatId !== entry.codeBeatId) {
      errors.push(`${path.basename(file)}: chapter.codeBeatId does not match the manifest`);
    }
  }

  const beat = beatByChapter.get(String(number));
  if (!beat) {
    errors.push(`${path.basename(file)}: no code beat for chapter ${number}`);
  } else {
    if (String(beat.chapterId) !== String(number)) errors.push(`${path.basename(file)}: beat chapterId mismatch`);
    if (beat.scene !== chapter.scene) errors.push(`${path.basename(file)}: beat.scene does not match the chapter`);
    if (lesson.title !== beat.title) {
      errors.push(`${path.basename(file)}: lesson.title must exactly equal the beat title`);
    }
    if (beat.status === 'wired') {
      if (beat.lessonId !== lesson.id) errors.push(`${path.basename(file)}: wired beat.lessonId does not match lesson.id`);
      if (beat.backendLessonDependency !== true) errors.push(`${path.basename(file)}: wired beat.backendLessonDependency must be true`);
    } else if (beat.status === 'proposed') {
      if (beat.lessonId != null) errors.push(`${path.basename(file)}: proposed beat.lessonId must be null`);
      if (beat.backendLessonDependency !== false) errors.push(`${path.basename(file)}: proposed beat.backendLessonDependency must be false`);
    } else {
      errors.push(`${path.basename(file)}: beat.status must be "proposed" or "wired"`);
    }
  }

  const pad = String(number).padStart(2, '0');
  if (typeof lesson.id !== 'string' || !lesson.id.startsWith(`walkthrough-chapter-${pad}-`)) {
    errors.push(`${path.basename(file)}: lesson.id must start with walkthrough-chapter-${pad}-`);
  }
  if (lesson.kind !== 'story') errors.push(`${path.basename(file)}: lesson.kind must be "story"`);
  if (lesson.chapterId !== number) errors.push(`${path.basename(file)}: lesson.chapterId must be ${number}`);
  if (lesson.referenceLanguage !== 'javascript' || lesson.practiceLanguage !== 'javascript') {
    errors.push(`${path.basename(file)}: reference/practice language must be javascript`);
  }
  if (typeof lesson.description !== 'string' || lesson.description.trim() === '') {
    errors.push(`${path.basename(file)}: lesson.description is required`);
  }
  if (!['foundation', 'intermediate', 'advanced'].includes(lesson.difficulty)) {
    errors.push(`${path.basename(file)}: lesson.difficulty is invalid`);
  }
  if (!Array.isArray(lesson.tags) || !lesson.tags.includes('javascript') || !lesson.tags.includes(`chapter-${number}`)) {
    errors.push(`${path.basename(file)}: tags must include javascript and chapter-${number}`);
  }
  if (!Array.isArray(lesson.objectives) || lesson.objectives.length < 3 || lesson.objectives.length > 6) {
    errors.push(`${path.basename(file)}: objectives must be 3-6 strings`);
  }
  if (!Array.isArray(lesson.hints) || lesson.hints.length < 3 || lesson.hints.length > 5) {
    errors.push(`${path.basename(file)}: hints must be 3-5 strings`);
  }
  if (!Array.isArray(lesson.tests) || lesson.tests.length < 3 || lesson.tests.length > 6) {
    errors.push(`${path.basename(file)}: tests must be 3-6 objects`);
  }
  if (!Array.isArray(guide.terms) || guide.terms.length < 3 || guide.terms.length > 5) {
    errors.push(`${path.basename(file)}: guide.terms must be 3-5 strings`);
  }

  if (typeof lesson.referenceCode !== 'string' || lesson.referenceCode.trim() === '') {
    errors.push(`${path.basename(file)}: referenceCode is required`);
  }
  if (typeof lesson.practiceStarter !== 'string' || lesson.practiceStarter.trim() === '') {
    errors.push(`${path.basename(file)}: practiceStarter is required`);
  }

  const reference = lesson.referenceCode || '';
  const starter = lesson.practiceStarter || '';
  if (forbidden.test(reference)) errors.push(`${path.basename(file)}: referenceCode uses a forbidden API`);
  if (forbidden.test(starter)) errors.push(`${path.basename(file)}: practiceStarter uses a forbidden API`);
  if (/\bTODO\b/.test(reference)) errors.push(`${path.basename(file)}: referenceCode contains a TODO`);
  if (!hasTodo(starter)) errors.push(`${path.basename(file)}: practiceStarter must contain a // TODO:`);
  if (reference.trim() === starter.trim()) errors.push(`${path.basename(file)}: starter must not equal the reference`);

  if (Array.isArray(lesson.tests)) {
    lesson.tests.forEach((test, index) => {
      if (!test || typeof test !== 'object') {
        errors.push(`${path.basename(file)}: test ${index + 1} is not an object`);
        return;
      }
      if (typeof test.name !== 'string' || test.name.trim() === '') {
        errors.push(`${path.basename(file)}: test ${index + 1} name is required`);
      }
      if (typeof test.code !== 'string' || test.code.trim() === '') {
        errors.push(`${path.basename(file)}: test ${index + 1} code is required`);
        return;
      }
      if (!/assert\s*\./.test(test.code)) errors.push(`${path.basename(file)}: test ${index + 1} must use assert`);
      if (!/\bsolution\b/.test(test.code)) errors.push(`${path.basename(file)}: test ${index + 1} must call solution`);
      if (forbidden.test(test.code)) errors.push(`${path.basename(file)}: test ${index + 1} uses a forbidden API`);
    });
  }

  if (typeof guide.summary !== 'string' || words(guide.summary) < 20 || words(guide.summary) > 160) {
    errors.push(`${path.basename(file)}: guide.summary must be 20-160 words`);
  }
  if (typeof guide.why !== 'string' || words(guide.why) < 20 || words(guide.why) > 160) {
    errors.push(`${path.basename(file)}: guide.why must be 20-160 words`);
  }
  if (!Array.isArray(guide.terms) || guide.terms.some((term) => typeof term !== 'string' || term.trim() === '')) {
    errors.push(`${path.basename(file)}: guide.terms must be non-empty strings`);
  }
  if (placeholders.test(guide.summary) || placeholders.test(guide.why) || placeholders.test(JSON.stringify(guide.terms))) {
    errors.push(`${path.basename(file)}: guide contains placeholder text`);
  }

  if (typeof lesson.referenceCode === 'string') {
    const referenceRun = runScript(lesson.referenceCode, `${lesson.id}: reference`);
    if (referenceRun.error) errors.push(`${path.basename(file)}: referenceCode does not execute (${referenceRun.error.message})`);
    if (Array.isArray(lesson.tests)) {
      for (const test of lesson.tests) {
        if (!test || typeof test.code !== 'string' || test.code.trim() === '') continue;
        const combined = `${lesson.referenceCode}\n${test.code}`;
        const testRun = runScript(combined, `${lesson.id}: ${test.name || 'test'}`);
        if (testRun.error) {
          errors.push(`${path.basename(file)}: reference test failed: ${test.name || 'unnamed'}: ${testRun.error.message}`);
        }
      }
    }
  }

  if (typeof lesson.practiceStarter === 'string') {
    const starterRun = runScript(lesson.practiceStarter, `${lesson.id}: starter`);
    if (starterRun.error) errors.push(`${path.basename(file)}: practiceStarter does not execute (${starterRun.error.message})`);
    checkSolution(lesson.practiceStarter, `${path.basename(file)} practiceStarter`, errors);
  }
}

const args = process.argv.slice(2);
const allFiles = fs.readdirSync(LESSONS_DIR).filter((file) => /^ch-\d{2}\.json$/.test(file)).sort();
const targets = args.length
  ? args.map((file) => path.resolve(file))
  : allFiles.map((file) => path.join(LESSONS_DIR, file));

if (targets.length === 0) {
  console.error('FAIL no lesson/guide files found under content/walkthrough/lessons/');
  process.exit(1);
}

const errors = [];
const seen = new Map();
for (const file of targets) {
  const before = errors.length;
  validateFile(file, errors);
  let data;
  try {
    data = readJson(file);
  } catch {
    continue;
  }
  const id = data?.lesson?.id;
  const number = data?.chapter?.number;
  if (id) {
    if (seen.has(id)) errors.push(`duplicate lesson id ${id} in ${file} and ${seen.get(id)}`);
    else seen.set(id, file);
  }
  if (Number.isInteger(number)) {
    const key = String(number);
    if (seen.has(`chapter:${key}`)) errors.push(`duplicate chapter ${number} in ${file} and ${seen.get(`chapter:${key}`)}`);
    else seen.set(`chapter:${key}`, file);
  }
  if (errors.length === before) console.log(`PASS ${path.relative(ROOT, file)}`);
}

if (errors.length > 0) {
  console.error(`\nFAIL (${errors.length} problem${errors.length === 1 ? '' : 's'})`);
  for (const error of errors) console.error(`  - ${error}`);
  process.exit(1);
}

if (targets.length === allFiles.length && allFiles.length === 37) {
  const chapters = new Set();
  for (const file of targets) {
    const data = readJson(file);
    chapters.add(data?.chapter?.number);
  }
  const expected = Array.from({ length: 37 }, (_, index) => index + 2);
  const missing = expected.filter((number) => !chapters.has(number));
  if (missing.length > 0) {
    console.error(`FAIL missing chapters: ${missing.join(', ')}`);
    process.exit(1);
  }
  console.log(`PASS ${targets.length}/37 lesson/guide files (chapters 2-38)`);
} else {
  console.log(`PASS ${targets.length} file(s)`);
}
