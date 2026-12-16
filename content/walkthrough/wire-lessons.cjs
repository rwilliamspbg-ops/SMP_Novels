#!/usr/bin/env node
'use strict';

/**
 * Wire the 37 authored chapter 2-38 lessons/guides into the walkthrough manifest
 * and code beats.
 *
 * The per-chapter files under content/walkthrough/lessons/ are the source of
 * truth. This script checks all 37 with validate-lesson.js, then:
 *   - replaces each expansion entry's placeholder guide with the authored guide
 *   - sets each expansion beat to wired with its lessonId and backendLessonDependency
 *   - leaves chapter 1 as the proposed pilot fixture
 *   - marks the beats document as a mixed/proposed+wired set
 *
 * Run from the repository root: node content/walkthrough/wire-lessons.cjs
 */

const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const ROOT = path.resolve(__dirname, '../..');
const LESSONS_DIR = path.join(__dirname, 'lessons');
const MANIFEST_PATH = path.join(__dirname, 'manifest.json');
const BEATS_PATH = path.join(__dirname, 'code-beats.json');
const EXPECTED_CHAPTERS = Array.from({ length: 37 }, (_, index) => index + 2);

function readJson(file) {
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

function writeJson(file, value) {
  fs.writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`);
}

const files = fs.readdirSync(LESSONS_DIR).filter((file) => /^ch-\d{2}\.json$/.test(file)).sort();
if (files.length !== EXPECTED_CHAPTERS.length) {
  throw new Error(`Expected 37 lesson/guide files, found ${files.length}`);
}

execFileSync(process.execPath, [path.join(__dirname, 'validate-lesson.js')], { stdio: 'inherit' });

const chapters = new Map();
for (const file of files) {
  const data = readJson(path.join(LESSONS_DIR, file));
  if (!data?.chapter || !data?.lesson || !data?.guide) {
    throw new Error(`${file} is missing chapter, lesson, or guide data`);
  }
  chapters.set(String(data.chapter.number), data);
}

const missing = EXPECTED_CHAPTERS.filter((number) => !chapters.has(String(number)));
if (missing.length > 0) throw new Error(`Missing chapters: ${missing.join(', ')}`);

const manifest = readJson(MANIFEST_PATH);
const beatsDoc = readJson(BEATS_PATH);
const entries = new Map(manifest.entries.map((entry) => [String(entry.id), entry]));
const beats = new Map(beatsDoc.beats.map((beat) => [String(beat.chapterId), beat]));

for (const number of EXPECTED_CHAPTERS) {
  const data = chapters.get(String(number));
  const entry = entries.get(String(number));
  const beat = beats.get(String(number));
  if (!entry) throw new Error(`Manifest entry ${number} not found`);
  if (!beat) throw new Error(`Code beat ${number} not found`);
  if (entry.codeBeatId !== data.chapter.codeBeatId) {
    throw new Error(`Manifest/code-beat mismatch for chapter ${number}`);
  }

  entry.guide = {
    summary: data.guide.summary,
    why: data.guide.why,
    terms: data.guide.terms,
    status: 'authored'
  };

  beat.status = 'wired';
  beat.lessonId = data.lesson.id;
  beat.backendLessonDependency = true;
  beat.notes = `Wired to walkthrough lesson ${data.lesson.id}; guide authored.`;
}

const pilotBeat = beats.get('1');
if (
  !pilotBeat ||
  pilotBeat.status !== 'proposed' ||
  pilotBeat.lessonId != null ||
  pilotBeat.backendLessonDependency !== false
) {
  throw new Error('Chapter 1 beat must remain the proposed pilot fixture');
}

beatsDoc.status = 'mixed';
beatsDoc.lessonDependency = 'per-beat';
beatsDoc.wired = EXPECTED_CHAPTERS.length;
beatsDoc.proposed = 1;

writeJson(MANIFEST_PATH, manifest);
writeJson(BEATS_PATH, beatsDoc);

console.log(
  `Wired ${EXPECTED_CHAPTERS.length} lessons/guides for chapters 2-38; chapter 1 remains the proposed pilot.`
);
