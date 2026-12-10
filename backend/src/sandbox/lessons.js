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
const chapterLessons = require('./chapterLessons');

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

const framePoolBoundsLesson = {
  id: 'frame_pool_bounds',
  kind: 'free',
  chapterId: null,
  title: 'FramePool with a bounded free list',
  description: 'A frame pool must reuse buffers, but it cannot keep every released frame forever. Implement acquire/release with a free list capped at maxFree: allocate when the list is empty, push matching frames when there is room, and count and reject releases when it is full. Track allocations and dropped releases in stats.',
  difficulty: 'intermediate',
  tags: ['javascript', 'pools', 'memory', 'systems', 'bounds'],
  objectives: [
    'Implement acquire() to reuse a free frame or allocate a new Uint8Array(frameSize).',
    'Implement release() to return only frames whose length matches frameSize.',
    'Cap the free list at maxFree and count releases that are dropped instead of retained.',
    'Expose free, dropped, allocations, and frameSize in stats().'
  ],
  referenceLanguage: 'javascript',
  referenceCode: `function solution(frameSize, maxFree = 4) {
  const free = [];
  const inFree = new Set();
  let dropped = 0;
  let allocations = 0;

  function allocate() {
    allocations += 1;
    return new Uint8Array(frameSize);
  }

  return {
    acquire() {
      const frame = free.pop();
      if (frame) inFree.delete(frame);
      return frame || allocate();
    },
    release(buffer) {
      if (!buffer || buffer.length !== frameSize) return false;
      if (inFree.has(buffer)) return false;
      if (free.length >= maxFree) {
        dropped += 1;
        return false;
      }
      free.push(buffer);
      inFree.add(buffer);
      return true;
    },
    get stats() {
      return { free: free.length, dropped, allocations, frameSize };
    }
  };
}`,
  practiceLanguage: 'javascript',
  practiceStarter: `function solution(frameSize, maxFree = 4) {
  const free = [];
  let dropped = 0;

  return {
    acquire() {
      // TODO: reuse a frame from free when one is available; otherwise allocate a new Uint8Array(frameSize).
      return new Uint8Array(frameSize);
    },
    release(buffer) {
      // TODO: return a matching frame to free when the free list has room; count and reject it when full.
      return false;
    },
    get stats() {
      return { free: free.length, dropped, allocations: 0, frameSize };
    }
  };
}`,
  tests: [
    {
      name: 'Allocates a frame of the requested size',
      code: `const pool = solution(4, 2); const frame = pool.acquire(); assert.equal(frame.length, 4); assert.equal(pool.stats.allocations, 1); assert.equal(pool.stats.free, 0);`
    },
    {
      name: 'Reuses a released frame before allocating a new one',
      code: `const pool = solution(8, 2); const first = pool.acquire(); assert.equal(pool.release(first), true); assert.equal(pool.acquire(), first); assert.equal(pool.stats.allocations, 1);`
    },
    {
      name: 'Drops releases when the free list is full',
      code: `const pool = solution(4, 2); const a = pool.acquire(); const b = pool.acquire(); const c = pool.acquire(); assert.equal(pool.release(a), true); assert.equal(pool.release(b), true); assert.equal(pool.release(c), false); assert.equal(pool.stats.free, 2); assert.equal(pool.stats.dropped, 1);`
    },
    {
      name: 'Ignores releases whose length does not match',
      code: `const pool = solution(4, 2); assert.equal(pool.release(new Uint8Array(5)), false); assert.equal(pool.stats.free, 0); assert.equal(pool.stats.dropped, 0);`
    },
    {
      name: 'Rejects a duplicate release of a frame already in the free list',
      code: `const pool = solution(4, 2); const frame = pool.acquire(); assert.equal(pool.release(frame), true); assert.equal(pool.release(frame), false); assert.equal(pool.stats.free, 1);`
    }
  ],
  hints: [
    'Keep a free array and a Set of frames currently in that array so a duplicate release can be rejected without scanning the list every time.',
    'In release, check the length first, then whether the frame is already free, then whether free.length >= maxFree. Increment dropped only on the full case.',
    'In acquire, pop from free and remove that frame from the Set before returning it; allocate only when the pop is empty. Read stats from the live array and counters.'
  ]
};

const quorumThresholdLesson = {
  id: 'quorum_threshold',
  kind: 'free',
  chapterId: null,
  title: 'Quorum threshold: majority and fault tolerance',
  description: 'A group only decides when enough members agree. Implement quorum(n) as floor(n/2)+1, count yes votes with tally(), and let canDecide() require a quorum. Also report how many crash faults the group can absorb and the stricter Byzantine bound where 3f+1 > n. Chapter 2 reuses this threshold arithmetic for leader election.',
  difficulty: 'intermediate',
  tags: ['javascript', 'consensus', 'quorum', 'distributed-systems', 'chapter-2'],
  objectives: [
    'Compute the majority quorum as floor(n/2)+1 for any positive n.',
    'Count only yes votes and decide only when the tally reaches the quorum.',
    'Compute the crash-fault tolerance floor((n-1)/2) and show quorum plus tolerance never exceeds n.',
    'Compute the Byzantine bound floor((n-1)/3), where 3f+1 > n, and distinguish it from crash faults.'
  ],
  referenceLanguage: 'javascript',
  referenceCode: `function solution(n) {
  const quorum = () => Math.floor(n / 2) + 1;
  const maxFaulty = () => Math.floor((n - 1) / 2);
  const maxByzantineFault = () => Math.floor((n - 1) / 3);
  const tally = (votes) => (Array.isArray(votes) ? votes.filter((vote) => vote === 'yes').length : 0);
  const canDecide = (votes) => tally(votes) >= quorum();

  return { quorum, maxFaulty, maxByzantineFault, tally, canDecide };
}`,
  practiceLanguage: 'javascript',
  practiceStarter: `function solution(n) {
  const quorum = () => 0;
  const maxFaulty = () => 0;
  const maxByzantineFault = () => 0;
  const tally = () => 0;
  const canDecide = () => false;

  return { quorum, maxFaulty, maxByzantineFault, tally, canDecide };
}`,
  tests: [
    {
      name: 'Uses floor(n/2)+1 for every group size',
      code: `const group = solution(1); assert.equal(group.quorum(), 1); const even = solution(4); assert.equal(even.quorum(), 3); const odd = solution(5); assert.equal(odd.quorum(), 3); const larger = solution(6); assert.equal(larger.quorum(), 4);`
    },
    {
      name: 'Counts only yes votes and requires the quorum',
      code: `const group = solution(4); assert.equal(group.tally(['yes', 'yes', 'no', 'yes']), 3); assert.equal(group.tally(['no', 'no', 'no']), 0); assert.equal(group.tally(null), 0); assert.equal(group.canDecide(['yes', 'yes', 'no', 'no']), false); assert.equal(group.canDecide(['yes', 'yes', 'yes', 'no']), true);`
    },
    {
      name: 'Tolerates crash faults while the quorum is still reachable',
      code: `const group = solution(5); assert.equal(group.maxFaulty(), 2); assert.equal(group.quorum() + group.maxFaulty(), 5); assert.equal(group.canDecide(['yes', 'yes', 'yes', 'no', 'no']), true); const even = solution(4); assert.equal(even.maxFaulty(), 1); assert.equal(even.quorum() + even.maxFaulty(), 4);`
    },
    {
      name: 'Uses the stricter Byzantine bound of 3f+1',
      code: `const group = solution(4); assert.equal(group.maxByzantineFault(), 1); const larger = solution(7); assert.equal(larger.maxByzantineFault(), 2); assert.equal(3 * larger.maxByzantineFault() + 1, 7); assert.equal(3 * (larger.maxByzantineFault() + 1) > 7, true);`
    },
    {
      name: 'Keeps the majority threshold strict at even sizes',
      code: `const group = solution(4); assert.equal(group.tally(['yes', 'yes', 'no', 'no']), 2); assert.equal(group.canDecide(['yes', 'yes', 'no', 'no']), false); assert.equal(group.canDecide(['yes', 'yes', 'yes', 'no']), true); const three = solution(3); assert.equal(three.quorum(), 2); assert.equal(three.canDecide(['yes', 'no', 'no']), false);`
    }
  ],
  hints: [
    'Start with Math.floor(n / 2) + 1 for quorum. Count the yes entries and compare that total with the threshold before returning true.',
    'For crash faults, floor((n - 1) / 2) is the largest f with 2f + 1 <= n. For Byzantine faults the stronger condition is 3f + 1 > n, so use floor((n - 1) / 3).',
    'Keep the functions closed over n. tally should return 0 for a non-array, and canDecide should read the current quorum instead of a stored number.'
  ]
};

const descriptorRingLesson = {
  id: 'descriptor_ring_wrap',
  kind: 'free',
  chapterId: null,
  title: 'Descriptor ring: wrap the tail without copying',
  description: 'A descriptor ring passes fixed-size records between a producer and a consumer without copying the payload. Submit a descriptor into a slot, complete it when the producer has filled it, and read it only in order. Indices wrap with modulo; a full ring rejects new descriptors, and a pending head blocks reads until it is complete.',
  difficulty: 'intermediate',
  tags: ['javascript', 'ring-buffer', 'descriptors', 'zero-copy', 'systems'],
  objectives: [
    'Submit descriptors into slots and return the slot index, or -1 when the ring is full.',
    'Track each slot as free, pending, or ready, and reject completes on slots that are not pending.',
    'Read completed descriptors in submission order, returning null when the head is still pending.',
    'Wrap head and tail with modulo and keep size, pending, and ready counts accurate.'
  ],
  referenceLanguage: 'javascript',
  referenceCode: `function solution(capacity) {
  const slots = new Array(capacity).fill(null);
  const state = new Uint8Array(capacity);
  let head = 0;
  let tail = 0;
  let pending = 0;
  let completed = 0;

  function submit(descriptor) {
    if (pending + completed === capacity) return -1;
    const slot = tail;
    slots[slot] = descriptor;
    state[slot] = 1;
    tail = (tail + 1) % capacity;
    pending += 1;
    return slot;
  }

  function complete(slot) {
    if (!Number.isInteger(slot) || slot < 0 || slot >= capacity || state[slot] !== 1) return false;
    state[slot] = 2;
    pending -= 1;
    completed += 1;
    return true;
  }

  function read() {
    if (completed === 0 || state[head] !== 2) return null;
    const descriptor = slots[head];
    slots[head] = null;
    state[head] = 0;
    completed -= 1;
    head = (head + 1) % capacity;
    return descriptor;
  }

  return {
    submit,
    complete,
    read,
    get size() { return pending + completed; },
    get pendingCount() { return pending; },
    get readyCount() { return completed; }
  };
}`,
  practiceLanguage: 'javascript',
  practiceStarter: `function solution(capacity) {
  const slots = new Array(capacity).fill(null);

  return {
    submit(descriptor) {
      // TODO: return the slot index when a descriptor can be stored, or -1 when the ring is full.
      return -1;
    },
    complete(slot) {
      // TODO: mark a submitted descriptor as ready for reading.
      return false;
    },
    read() {
      // TODO: return the next completed descriptor, or null when none is ready.
      return null;
    },
    get size() {
      return 0;
    }
  };
}`,
  tests: [
    {
      name: 'Submits into sequential slots and refuses to overflow',
      code: `const ring = solution(2); assert.equal(ring.submit('a'), 0); assert.equal(ring.submit('b'), 1); assert.equal(ring.submit('c'), -1); assert.equal(ring.size, 2); assert.equal(ring.pendingCount, 2);`
    },
    {
      name: 'Completes and reads descriptors in submission order',
      code: `const ring = solution(3); ring.submit('a'); ring.submit('b'); ring.submit('c'); assert.equal(ring.complete(0), true); assert.equal(ring.complete(1), true); assert.equal(ring.complete(2), true); assert.equal(ring.read(), 'a'); assert.equal(ring.read(), 'b'); assert.equal(ring.read(), 'c'); assert.equal(ring.read(), null);`
    },
    {
      name: 'Wraps the tail after the ring drains',
      code: `const ring = solution(2); assert.equal(ring.submit('a'), 0); assert.equal(ring.submit('b'), 1); ring.complete(0); ring.complete(1); assert.equal(ring.read(), 'a'); assert.equal(ring.read(), 'b'); assert.equal(ring.submit('c'), 0); assert.equal(ring.submit('d'), 1); ring.complete(0); ring.complete(1); assert.equal(ring.read(), 'c'); assert.equal(ring.read(), 'd');`
    },
    {
      name: 'Rejects completing a slot that is not pending',
      code: `const ring = solution(2); ring.submit('a'); assert.equal(ring.complete(5), false); assert.equal(ring.complete(0), true); assert.equal(ring.complete(0), false); assert.equal(ring.readyCount, 1); assert.equal(ring.pendingCount, 0);`
    },
    {
      name: 'Blocks reads until the head descriptor is complete',
      code: `const ring = solution(2); ring.submit('a'); ring.submit('b'); ring.complete(1); assert.equal(ring.readyCount, 1); assert.equal(ring.read(), null); ring.complete(0); assert.equal(ring.read(), 'a'); assert.equal(ring.read(), 'b');`
    }
  ],
  hints: [
    'Keep a slot array plus a state byte per slot (0 free, 1 pending, 2 ready), and advance tail with (tail + 1) % capacity when you submit.',
    'Only the head may be read. If the head is pending, return null instead of scanning past it; that preserves order and applies backpressure.',
    'Complete changes a pending slot to ready and decrements pending. Read frees the head slot, decrements ready, and advances head. The full check is pending + ready === capacity.'
  ]
};

const FREE_LESSONS = [ringBufferLesson, framePoolBoundsLesson, quorumThresholdLesson, descriptorRingLesson, blankLab];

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

  // Chapter-linked exercises live in one catalog. Only register lessons for
  // chapters that exist in the active graph, so the opt-out six-chapter
  // baseline does not advertise lessons for chapters it does not contain.
  const chapterIds = new Set(
    Object.values(getAllNarrativeChapters()).map((chapter) => chapter.id)
  );
  for (const lesson of Object.values(chapterLessons)) {
    if (!chapterIds.has(lesson.chapterId)) continue;
    const normalized = normalizeLesson(lesson);
    if (!seen.has(normalized.id)) {
      lessons.push(normalized);
      seen.add(normalized.id);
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