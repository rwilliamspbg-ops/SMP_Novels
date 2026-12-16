'use strict';

/**
 * Contract tests for the 37 authored walkthrough lessons (chapters 2-38).
 *
 * The lessons live as per-chapter envelopes under content/walkthrough/lessons/.
 * These tests cover the loader, cache reset, the authoring validator, the
 * Fastify route, and the beat-to-lesson wiring. They run without PostgreSQL.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const {
  loadWalkthroughLessons,
  resetWalkthroughLessonCache
} = require('../src/walkthrough-lessons');
const { createApp } = require('../src/server_fastify');

const ROOT = path.resolve(__dirname, '../..');
const EXPECTED_LESSONS = 37;

function readJson(file) {
  return JSON.parse(require('node:fs').readFileSync(file, 'utf8'));
}

test('loads 37 chapter lessons 2-38 in order with runnable content', () => {
  const lessons = loadWalkthroughLessons();

  assert.equal(lessons.length, EXPECTED_LESSONS);
  assert.deepEqual(
    lessons.map((lesson) => lesson.chapterId),
    Array.from({ length: EXPECTED_LESSONS }, (_, index) => index + 2)
  );
  assert.equal(new Set(lessons.map((lesson) => lesson.id)).size, EXPECTED_LESSONS);

  for (const lesson of lessons) {
    assert.equal(lesson.kind, 'story');
    assert.equal(lesson.referenceLanguage, 'javascript');
    assert.equal(lesson.practiceLanguage, 'javascript');
    assert.equal(typeof lesson.referenceCode, 'string');
    assert.equal(typeof lesson.practiceStarter, 'string');
    assert.match(lesson.referenceCode, /solution/);
    assert.match(lesson.practiceStarter, /\/\/\s*TODO:/);
    assert.ok(lesson.tests.length >= 3 && lesson.tests.length <= 6);
    assert.ok(lesson.objectives.length >= 3 && lesson.objectives.length <= 6);
    assert.ok(lesson.hints.length >= 3 && lesson.hints.length <= 5);
  }
});

test('lesson cache is reused until reset, and reset rebuilds equivalent lessons', () => {
  resetWalkthroughLessonCache();
  const first = loadWalkthroughLessons();

  assert.equal(loadWalkthroughLessons(), first, 'loadWalkthroughLessons should reuse the cache');

  resetWalkthroughLessonCache();
  const rebuilt = loadWalkthroughLessons();

  assert.notEqual(rebuilt, first, 'resetWalkthroughLessonCache should clear the cache');
  assert.deepEqual(
    rebuilt.map((lesson) => [lesson.id, lesson.chapterId]),
    first.map((lesson) => [lesson.id, lesson.chapterId])
  );
});

test('the authoring validator accepts all 37 lesson/guide files', () => {
  const output = execFileSync(process.execPath, [path.join(ROOT, 'content/walkthrough/validate-lesson.js')], {
    encoding: 'utf8'
  });

  assert.match(output, /37\/37 lesson\/guide files/);
});

test('every chapter 2-38 code beat is wired to its lesson', () => {
  const beatsDoc = readJson(path.join(ROOT, 'content/walkthrough/code-beats.json'));
  const beats = Array.isArray(beatsDoc) ? beatsDoc : beatsDoc.beats || beatsDoc.codeBeats;
  const lessons = loadWalkthroughLessons();
  const beatByChapter = new Map(beats.map((beat) => [String(beat.chapterId), beat]));

  assert.equal(beats.length, 38);
  for (const lesson of lessons) {
    const beat = beatByChapter.get(String(lesson.chapterId));
    assert.ok(beat, `missing beat for chapter ${lesson.chapterId}`);
    assert.equal(beat.lessonId, lesson.id);
    assert.equal(beat.backendLessonDependency, true);
    assert.equal(beat.status, 'wired');
  }
});

test('/api/walkthrough/lessons returns the full wired catalog', async () => {
  const app = createApp();
  await app.listen({ port: 0, host: '127.0.0.1' });

  try {
    const response = await fetch(`http://127.0.0.1:${app.server.address().port}/api/walkthrough/lessons`);
    assert.equal(response.status, 200);
    const body = await response.json();
    assert.equal(body.count, EXPECTED_LESSONS);
    assert.equal(body.lessons.length, EXPECTED_LESSONS);
    assert.equal(body.lessons[0].chapterId, 2);
    assert.equal(body.lessons.at(-1).chapterId, 38);
  } finally {
    await app.close();
  }
});
