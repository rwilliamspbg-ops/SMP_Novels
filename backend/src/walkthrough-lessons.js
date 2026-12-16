'use strict';

/**
 * Loader for the 37 walkthrough lessons authored for chapters 2-38.
 *
 * Each source file under content/walkthrough/lessons/ contains a chapter
 * envelope with a lesson object. This module reads the directory, returns the
 * lesson objects sorted by chapter, and caches the result. The Fastify route
 * /api/walkthrough/lessons and the dev server use the same contract.
 */

const fs = require('node:fs');
const path = require('node:path');

const lessonsDir = path.resolve(__dirname, '../../content/walkthrough/lessons');
const FILE_PATTERN = /^ch-\d{2}\.json$/;

let cache = null;

function readLessonFile(file) {
  const data = JSON.parse(fs.readFileSync(file, 'utf8'));
  const lesson = data?.lesson;
  if (!lesson || typeof lesson !== 'object') {
    throw new Error(`Walkthrough lesson file ${path.basename(file)} is missing a lesson object`);
  }
  if (lesson.kind !== 'story') {
    throw new Error(`Walkthrough lesson ${lesson.id} must have kind "story"`);
  }
  if (lesson.referenceLanguage !== 'javascript' || lesson.practiceLanguage !== 'javascript') {
    throw new Error(`Walkthrough lesson ${lesson.id} must use JavaScript`);
  }
  if (!Array.isArray(lesson.tests) || lesson.tests.length === 0) {
    throw new Error(`Walkthrough lesson ${lesson.id} must define at least one test`);
  }
  if (typeof lesson.referenceCode !== 'string' || lesson.referenceCode.trim() === '') {
    throw new Error(`Walkthrough lesson ${lesson.id} is missing referenceCode`);
  }
  if (typeof lesson.practiceStarter !== 'string' || lesson.practiceStarter.trim() === '') {
    throw new Error(`Walkthrough lesson ${lesson.id} is missing practiceStarter`);
  }
  return lesson;
}

function loadWalkthroughLessons() {
  if (cache) return cache;

  const files = fs.readdirSync(lessonsDir).filter((file) => FILE_PATTERN.test(file)).sort();
  if (files.length === 0) {
    throw new Error('No walkthrough lesson files found in content/walkthrough/lessons/');
  }

  const lessons = [];
  const seenIds = new Set();
  const seenChapters = new Set();

  for (const file of files) {
    const lesson = readLessonFile(path.join(lessonsDir, file));
    if (seenIds.has(lesson.id)) throw new Error(`Duplicate walkthrough lesson id ${lesson.id}`);
    if (seenChapters.has(String(lesson.chapterId))) {
      throw new Error(`Duplicate walkthrough lesson chapter ${lesson.chapterId}`);
    }
    seenIds.add(lesson.id);
    seenChapters.add(String(lesson.chapterId));
    lessons.push(lesson);
  }

  lessons.sort((left, right) => {
    const leftRank = Number.isInteger(left.chapterId) ? left.chapterId : Number.MAX_SAFE_INTEGER;
    const rightRank = Number.isInteger(right.chapterId) ? right.chapterId : Number.MAX_SAFE_INTEGER;
    return leftRank - rightRank || left.id.localeCompare(right.id);
  });

  cache = lessons;
  return cache;
}

function resetWalkthroughLessonCache() {
  cache = null;
}

module.exports = {
  loadWalkthroughLessons,
  resetWalkthroughLessonCache
};
