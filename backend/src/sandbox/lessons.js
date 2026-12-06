'use strict';

/**
 * Shared sandbox lesson catalog.
 *
 * This module is the single source of truth for both the Story beat and the
 * top-level Sandbox view. Chapter-linked lessons are projected from the
 * narrative graph; free labs live in FREE_LESSONS. The catalog is served by
 * GET /api/sandbox/lessons and is also what the assist endpoint validates
 * lessonId against.
 */

const { getAllNarrativeChapters } = require('../narrative-loader');
const chapter1Lesson = require('./chapter1Lesson');

const MAX_OBJECTIVES = 12;
const MAX_HINTS = 8;
const MAX_TESTS = 24;

function text(value, fallback = '') {
  return typeof value === 'string' ? value : fallback;
}

function normalizeLesson(input) {
  if (!input || typeof input !== 'object') {
    throw new Error('Lesson must be an object');
  }
  const id = text(input.id).trim();
  if (!id) throw new Error('Lesson id is required');

  const objectives = Array.isArray(input.objectives)
    ? input.objectives.map((value) => text(value)).filter(Boolean).slice(0, MAX_OBJECTIVES)
    : [];
  const hints = Array.isArray(input.hints)
    ? input.hints.map((value) => text(value)).filter(Boolean).slice(0, MAX_HINTS)
    : [];
  const tests = Array.isArray(input.tests)
    ? input.tests.slice(0, MAX_TESTS).map((test, index) => {
        if (!test || typeof test !== 'object') {
          throw new Error(`Lesson ${id} has an invalid test at index ${index}`);
        }
        return {
          name: text(test.name, `Check ${index + 1}`),
          code: text(test.code)
        };
      })
    : [];

  return {
    id,
    kind: input.kind === 'story' ? 'story' : 'free',
    chapterId: Number.isInteger(input.chapterId) ? input.chapterId : null,
    title: text(input.title, 'Untitled lesson'),
    description: text(input.description),
    difficulty: text(input.difficulty, 'foundation'),
    tags: Array.isArray(input.tags) ? input.tags.map((value) => text(value)).filter(Boolean) : [],
    objectives,
    referenceLanguage: text(input.referenceLanguage, 'text'),
    referenceCode: text(input.referenceCode),
    practiceLanguage: text(input.practiceLanguage, 'javascript'),
    practiceStarter: text(input.practiceStarter),
    tests,
    hints
  };
}


const ringBufferLesson = {
  id: 'ring_buffer',
  kind: 'free',
  chapterId: null,
  title: 'Ring buffer: wrap without losing writes',
  description: 'Implement a fixed-capacity ring buffer. write() returns false when full, read() returns null when empty, and indices wrap around the backing array.',
  difficulty: 'foundational',
  tags: ['javascript', 'buffers', 'systems'],
  objectives: [
    'Implement fixed-capacity circular writes and reads.',
    'Return false when full and null when empty.',
    'Keep indices wrapped with modulo arithmetic.'
  ],
  referenceLanguage: 'javascript',
  referenceCode: `function solution(capacity) {
  const buffer = new Array(capacity).fill(null);
  let head = 0;
  let size = 0;

  return {
    write(value) {
      if (size === buffer.length) return false;
      buffer[(head + size) % buffer.length] = value;
      size += 1;
      return true;
    },
    read() {
      if (size === 0) return null;
      const value = buffer[head];
      buffer[head] = null;
      head = (head + 1) % buffer.length;
      size -= 1;
      return value;
    },
    get size() {
      return size;
    }
  };
}`,
  practiceLanguage: 'javascript',
  practiceStarter: `function solution(capacity) {
  const buffer = new Array(capacity).fill(null);
  let head = 0;
  let size = 0;

  return {
    write(value) {
      // TODO: return false when full; otherwise store value and advance.
      return false;
    },
    read() {
      // TODO: return null when empty; otherwise return the next value and advance.
      return null;
    },
    get size() {
      return size;
    }
  };
}`,
  tests: [
    {
      name: 'Writes and reads values in order',
      code: `const ring = solution(3); assert.equal(ring.write(1), true); assert.equal(ring.write(2), true); assert.equal(ring.write(3), true); assert.equal(ring.read(), 1); assert.equal(ring.read(), 2); assert.equal(ring.read(), 3); assert.equal(ring.read(), null);`
    },
    {
      name: 'Wraps around after the buffer fills',
      code: `const ring = solution(3); ring.write(1); ring.write(2); ring.write(3); assert.equal(ring.read(), 1); ring.write(4); assert.equal(ring.read(), 2); assert.equal(ring.read(), 3); assert.equal(ring.read(), 4); assert.equal(ring.read(), null);`
    },
    {
      name: 'Reports the current occupancy',
      code: `const ring = solution(2); assert.equal(ring.size, 0); ring.write('a'); assert.equal(ring.size, 1); ring.read(); assert.equal(ring.size, 0);`
    }
  ],
  hints: [
    'Use head as the read index and size as the number of stored items. write should compute (head + size) % capacity.',
    'When full, return false before writing. When empty, read returns null; otherwise return buffer[head], clear the slot, advance head, and decrement size.',
    'The getter already exposes size. Update it on both operations and keep head and size consistent.'
  ]
};

const blankLab = {
  id: 'blank_lab',
  kind: 'free',
  chapterId: null,
  title: 'Blank lab',
  description: 'Start with an empty JavaScript workspace. Run your own code and watch the console. There are no automated checks for this lab.',
  difficulty: 'free',
  tags: ['blank', 'javascript'],
  objectives: [
    'Write and run JavaScript in the isolated worker.',
    'Use console.log to observe values.'
  ],
  referenceLanguage: 'javascript',
  referenceCode: '',
  practiceLanguage: 'javascript',
  practiceStarter: `// Write your own experiment here.
console.log('Hello, Aegis Core');
`,
  tests: [],
  hints: []
};

const FREE_LESSONS = [ringBufferLesson, blankLab];

function lessonFromInteractive(interactive, chapter) {
  if (!interactive || interactive.type !== 'code_snippet' || !interactive.lesson) return null;
  return normalizeLesson({
    ...interactive.lesson,
    chapterId: chapter.id,
    kind: 'story'
  });
}

function buildLessonCatalog() {
  const lessons = [normalizeLesson(chapter1Lesson)];
  const seen = new Set(lessons.map((lesson) => lesson.id));

  for (const chapter of Object.values(getAllNarrativeChapters())) {
    const lesson = lessonFromInteractive(chapter && chapter.interactiveElement, chapter);
    if (lesson && !seen.has(lesson.id)) {
      lessons.push(lesson);
      seen.add(lesson.id);
    }
  }

  for (const lesson of FREE_LESSONS) {
    const normalized = normalizeLesson(lesson);
    if (!seen.has(normalized.id)) {
      lessons.push(normalized);
      seen.add(normalized.id);
    }
  }

  lessons.sort((left, right) => {
    const leftRank = left.chapterId ?? Number.MAX_SAFE_INTEGER;
    const rightRank = right.chapterId ?? Number.MAX_SAFE_INTEGER;
    return leftRank - rightRank || left.title.localeCompare(right.title);
  });

  return lessons;
}

function getLessonById(lessonId) {
  if (typeof lessonId !== 'string' || lessonId.length === 0) return null;
  return buildLessonCatalog().find((lesson) => lesson.id === lessonId) || null;
}

module.exports = {
  buildLessonCatalog,
  getLessonById,
  normalizeLesson
};