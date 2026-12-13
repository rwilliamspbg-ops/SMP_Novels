'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const { buildLessonCatalog, getLessonById } = require('../src/sandbox/lessons');
const {
  DEFAULT_MAX_TOKENS,
  MODE_TOKEN_BUDGETS,
  assist,
  buildAssistPrompt,
  resetConcurrency,
  resetRateLimits,
  resolveTokenBudget
} = require('../src/sandbox/assist');

function mockRequest(userId) {
  return {
    id: 'sandbox-test-request',
    user: { id: userId },
    log: {
      info() {},
      error() {}
    }
  };
}

function chatCompletion(content) {
  return async () => ({
    ok: true,
    status: 200,
    json: async () => ({ choices: [{ message: { content } }] }),
    text: async () => ''
  });
}

/**
 * Minimal assert/shim and runner that mirror the browser worker so lessons can
 * be sanity-checked in Node without a browser. The shim intentionally keeps
 * the worker's Object.is equality and structural equality semantics.
 */
function createAssertShim() {
  const format = (value) => {
    if (typeof value === 'string') return value;
    if (value === undefined) return 'undefined';
    if (value === null) return 'null';
    if (typeof value === 'number' || typeof value === 'boolean') return String(value);
    if (typeof value === 'bigint') return `${value}n`;
    if (typeof value === 'symbol') return value.toString();
    if (typeof value === 'function') return `[Function ${value.name || 'anonymous'}]`;
    if (value instanceof Error) return `${value.name}: ${value.message}`;
    if (Array.isArray(value)) return `[${value.slice(0, 20).map(format).join(', ')}]`;
    if (typeof value === 'object') {
      const keys = Object.keys(value).slice(0, 20);
      return `{${keys.map((key) => `${key}: ${format(value[key])}`).join(', ')}}`;
    }
    return String(value);
  };

  const deepEqual = (left, right, seen = new WeakMap()) => {
    if (Object.is(left, right)) return true;
    if (typeof left !== typeof right) return false;
    if (left === null || right === null || typeof left !== 'object') return false;
    const prior = seen.get(left);
    if (prior) return prior === right;
    const leftKeys = Object.keys(left);
    const rightKeys = Object.keys(right);
    if (leftKeys.length !== rightKeys.length) return false;
    seen.set(left, right);
    return leftKeys.every((key) => deepEqual(left[key], right[key], seen));
  };

  const assertion = (operator, actual, expected, message) => {
    const error = new Error(message || `Expected ${format(actual)} to equal ${format(expected)}`);
    error.operator = operator;
    error.actual = actual;
    error.expected = expected;
    error.isAssertion = true;
    throw error;
  };

  return {
    equal(actual, expected, message) {
      if (!Object.is(actual, expected)) assertion('equal', actual, expected, message);
    },
    notEqual(actual, expected, message) {
      if (Object.is(actual, expected)) assertion('notEqual', actual, expected, message);
    },
    deepEqual(actual, expected, message) {
      if (!deepEqual(actual, expected)) assertion('deepEqual', actual, expected, message);
    },
    ok(value, message) {
      if (!value) assertion('ok', value, true, message);
    },
    throws(fn, message) {
      let threw = false;
      try {
        fn();
      } catch {
        threw = true;
      }
      if (!threw) assertion('throws', undefined, 'to throw', message);
    }
  };
}

function loadSolution(code) {
  const factory = new Function(`${code}\n;return (typeof solution === 'function') ? solution : null;`);
  return factory();
}

function runLessonTests(solution, tests) {
  const assert = createAssertShim();
  return tests.map((test) => {
    try {
      if (typeof solution !== 'function') {
        throw new Error('No solution function found. Define solution(...).');
      }
      const run = new Function('solution', 'assert', `"use strict";\n${test.code}`);
      run(solution, assert);
      return { name: test.name, passed: true };
    } catch (error) {
      return { name: test.name, passed: false, error: error?.message || String(error) };
    }
  });
}

const AI_ENV = {
  SANDBOX_AI_BASE_URL: 'http://127.0.0.1:3200/v1',
  SANDBOX_AI_API_KEY: 'test-key',
  SANDBOX_AI_MODEL: 'mock-model'
};

test('catalog includes the story lesson and the free practice labs', () => {
  const lessons = buildLessonCatalog();
  const ids = lessons.map((lesson) => lesson.id);

  assert.ok(ids.includes('chapter1_framepool'));
  assert.ok(ids.includes('ring_buffer'));
  assert.ok(ids.includes('blank_lab'));
  assert.equal(new Set(ids).size, ids.length);

  const story = getLessonById('chapter1_framepool');
  assert.equal(story.kind, 'story');
  assert.equal(story.chapterId, 1);
  assert.equal(story.referenceLanguage, 'go');
  assert.equal(story.practiceLanguage, 'javascript');
  assert.ok(story.tests.length >= 3);

  assert.equal(getLessonById('missing'), null);
});

test('assist requires userCode and a valid mode', async () => {
  await assert.rejects(
    assist({
      request: mockRequest('validation-user'),
      body: { lessonId: 'chapter1_framepool', mode: 'hint', language: 'javascript' },
      env: AI_ENV,
      fetchImpl: chatCompletion('unused')
    }),
    (error) => error.status === 400 && error.code === 'MISSING_USER_CODE'
  );

  await assert.rejects(
    assist({
      request: mockRequest('validation-user-2'),
      body: { lessonId: 'chapter1_framepool', mode: 'sing', userCode: '1', language: 'javascript' },
      env: AI_ENV,
      fetchImpl: chatCompletion('unused')
    }),
    (error) => error.status === 400 && error.code === 'INVALID_MODE'
  );
});

test('assist rejects an unknown lesson before calling upstream', async () => {
  let called = false;
  await assert.rejects(
    assist({
      request: mockRequest('unknown-lesson-user'),
      body: { lessonId: 'missing', mode: 'hint', userCode: '1', language: 'javascript' },
      env: AI_ENV,
      fetchImpl: async () => {
        called = true;
        throw new Error('upstream should not be called');
      }
    }),
    (error) => error.status === 400 && error.code === 'UNKNOWN_LESSON'
  );
  assert.equal(called, false);
});

test('assist returns a structured 503 when AI is not configured', async () => {
  await assert.rejects(
    assist({
      request: mockRequest('unconfigured-user'),
      body: { lessonId: 'chapter1_framepool', mode: 'hint', userCode: '1', language: 'javascript' },
      env: {}
    }),
    (error) => error.status === 503 && error.code === 'AI_NOT_CONFIGURED'
  );
});

test('assist calls the OpenAI-compatible endpoint with the lesson context', async () => {
  const calls = [];
  const fetchImpl = async (url, options) => {
    calls.push({ url, options });
    return {
      ok: true,
      status: 200,
      json: async () => ({ choices: [{ message: { content: 'Use a free list.' } }] }),
      text: async () => ''
    };
  };

  const result = await assist({
    request: mockRequest('configured-user'),
    body: {
      lessonId: 'chapter1_framepool',
      mode: 'hint',
      userCode: 'function solution() {}',
      language: 'javascript',
      chapterId: 1
    },
    env: AI_ENV,
    fetchImpl
  });

  assert.equal(result.ok, true);
  assert.equal(result.content, 'Use a free list.');
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, 'http://127.0.0.1:3200/v1/chat/completions');
  assert.equal(calls[0].options.headers.Authorization, 'Bearer test-key');

  const payload = JSON.parse(calls[0].options.body);
  assert.equal(payload.model, 'mock-model');
  assert.match(payload.messages[1].content, /Lesson: FramePool/);
  assert.match(payload.messages[1].content, /Mode: hint\./);
});

test('assist supports a keyless local runtime and honours the output budget', async () => {
  const calls = [];
  const fetchImpl = async (url, options) => {
    calls.push({ url, options });
    return {
      ok: true,
      status: 200,
      json: async () => ({ choices: [{ message: { content: 'Local reply.' } }] }),
      text: async () => ''
    };
  };

  const result = await assist({
    request: mockRequest('local-runtime-user'),
    body: { lessonId: 'ring_buffer', mode: 'review', userCode: '1', language: 'javascript' },
    env: {
      SANDBOX_AI_BASE_URL: 'http://127.0.0.1:11434/v1',
      SANDBOX_AI_MODEL: 'qwen2.5-coder:3b',
      SANDBOX_AI_MAX_TOKENS: '700'
    },
    fetchImpl
  });

  assert.equal(result.content, 'Local reply.');
  assert.equal(calls.length, 1);
  assert.equal(calls[0].options.headers.Authorization, undefined);
  assert.equal(JSON.parse(calls[0].options.body).max_tokens, 700);
});

test('assist enforces the per-user rate limit', async () => {
  resetRateLimits();

  const base = {
    request: mockRequest('rate-limited-user'),
    body: { lessonId: 'ring_buffer', mode: 'explain', userCode: '1', language: 'javascript' },
    env: { ...AI_ENV, SANDBOX_AI_RATE_LIMIT_MAX: '2' },
    fetchImpl: chatCompletion('ok')
  };

  await assist({ ...base, now: 1000 });
  await assist({ ...base, now: 2000 });
  await assert.rejects(
    assist({ ...base, now: 3000 }),
    (error) => error.status === 429 && error.code === 'RATE_LIMITED'
  );

  resetRateLimits();
});

test('assist accepts the blank lab with an empty reference', async () => {
  const result = await assist({
    request: mockRequest('blank-lab-user'),
    body: { lessonId: 'blank_lab', mode: 'review', userCode: 'console.log(1)', language: 'javascript' },
    env: AI_ENV,
    fetchImpl: chatCompletion('Looks good.')
  });

  assert.equal(result.ok, true);
  assert.equal(result.content, 'Looks good.');
});

test('assist wraps upstream failures as 502', async () => {
  await assert.rejects(
    assist({
      request: mockRequest('upstream-failure-user'),
      body: { lessonId: 'blank_lab', mode: 'review', userCode: '1', language: 'javascript' },
      env: AI_ENV,
      fetchImpl: async () => ({ ok: false, status: 500, text: async () => 'upstream boom' })
    }),
    (error) => error.status === 502 && error.code === 'AI_UPSTREAM_ERROR'
  );
});

test('per-mode output budgets apply by default', async () => {
  resetConcurrency();
  resetRateLimits();

  const sent = [];
  const logged = [];
  const fetchImpl = async (url, options) => {
    sent.push(JSON.parse(options.body).max_tokens);
    return {
      ok: true,
      status: 200,
      json: async () => ({ choices: [{ message: { content: 'ok' } }] }),
      text: async () => ''
    };
  };

  for (const [index, mode] of ['hint', 'explain', 'review', 'fix'].entries()) {
    const request = mockRequest(`budget-user-${index}`);
    request.log.info = (fields) => logged.push(fields);

    const result = await assist({
      request,
      body: { lessonId: 'ring_buffer', mode, userCode: '1', language: 'javascript' },
      env: AI_ENV,
      fetchImpl
    });

    assert.equal(result.maxTokens, MODE_TOKEN_BUDGETS[mode], `${mode} should use its own budget`);
    assert.equal(logged.at(-1).maxTokens, MODE_TOKEN_BUDGETS[mode], `${mode} budget should be logged`);
  }

  assert.deepEqual(sent, [220, 350, 600, 700]);
  assert.deepEqual({ ...MODE_TOKEN_BUDGETS }, { hint: 220, explain: 350, review: 600, fix: 700 });
  // Unknown mode falls back to the global default rather than undefined.
  assert.equal(resolveTokenBudget('nope', {}), DEFAULT_MAX_TOKENS);
});

test('SANDBOX_AI_MAX_TOKENS still overrides the per-mode budget', async () => {
  resetConcurrency();
  resetRateLimits();

  const sent = [];
  const fetchImpl = async (url, options) => {
    sent.push(JSON.parse(options.body).max_tokens);
    return {
      ok: true,
      status: 200,
      json: async () => ({ choices: [{ message: { content: 'ok' } }] }),
      text: async () => ''
    };
  };

  const result = await assist({
    request: mockRequest('budget-override-user'),
    body: { lessonId: 'ring_buffer', mode: 'hint', userCode: '1', language: 'javascript' },
    env: { ...AI_ENV, SANDBOX_AI_MAX_TOKENS: '900' },
    fetchImpl
  });

  assert.equal(result.maxTokens, 900);
  assert.deepEqual(sent, [900]);
  assert.equal(resolveTokenBudget('fix', { SANDBOX_AI_MAX_TOKENS: '900' }), 900);
  assert.equal(resolveTokenBudget('hint', {}), 220);
});

test('hint mode withholds the reference implementation, other modes keep it', () => {
  const lesson = getLessonById('ring_buffer');
  assert.ok(lesson.referenceCode.length > 0);

  const base = {
    lesson,
    referenceCode: lesson.referenceCode,
    userCode: 'function solution() {}',
    objective: lesson.objectives.join(' ')
  };

  const hintPrompt = buildAssistPrompt({ ...base, mode: 'hint' });
  assert.ok(!hintPrompt.includes('<reference_code>'), 'hint prompt must not open a reference block');
  assert.ok(!hintPrompt.includes('</reference_code>'), 'hint prompt must not close a reference block');
  assert.ok(!hintPrompt.includes(lesson.referenceCode), 'hint prompt must not carry the reference body');
  assert.match(hintPrompt, /Reference code: withheld in hint mode\./);
  assert.match(hintPrompt, /intentionally withheld/i);

  for (const mode of ['explain', 'review', 'fix']) {
    const prompt = buildAssistPrompt({ ...base, mode });
    assert.match(prompt, /<reference_code>/, `${mode} still needs the reference`);
    assert.ok(prompt.includes(lesson.referenceCode), `${mode} should include the reference body`);
    assert.ok(!prompt.includes('withheld in hint mode'), `${mode} must not claim the reference is withheld`);
  }
});

test('hint mode works for a lesson with no reference and never leaks it upstream', async () => {
  resetConcurrency();
  resetRateLimits();

  const prompts = [];
  const fetchImpl = async (url, options) => {
    prompts.push(JSON.parse(options.body).messages[1].content);
    return {
      ok: true,
      status: 200,
      json: async () => ({ choices: [{ message: { content: 'Start with the bounds check.' } }] }),
      text: async () => ''
    };
  };

  const blank = await assist({
    request: mockRequest('hint-blank-user'),
    body: { lessonId: 'blank_lab', mode: 'hint', userCode: 'console.log(1)', language: 'javascript' },
    env: AI_ENV,
    fetchImpl
  });
  assert.equal(blank.ok, true);
  assert.match(prompts[0], /Reference code: withheld in hint mode\./);

  const story = await assist({
    request: mockRequest('hint-story-user'),
    body: { lessonId: 'chapter1_framepool', mode: 'hint', userCode: 'function solution() {}', language: 'javascript' },
    env: AI_ENV,
    fetchImpl
  });
  assert.equal(story.ok, true);
  const storyLesson = getLessonById('chapter1_framepool');
  assert.ok(!prompts[1].includes(storyLesson.referenceCode), 'story reference must not reach a hint call');
  assert.match(prompts[1], /Reference code: withheld in hint mode\./);
});

test('the concurrency guard returns AI_BUSY past the limit and recovers afterwards', async () => {
  resetConcurrency();
  resetRateLimits();

  const resolvers = [];
  const fetchImpl = () => new Promise((resolve) => {
    resolvers.push(() => resolve({
      ok: true,
      status: 200,
      json: async () => ({ choices: [{ message: { content: 'reply' } }] }),
      text: async () => ''
    }));
  });

  const call = (userId) => assist({
    request: mockRequest(userId),
    body: { lessonId: 'ring_buffer', mode: 'hint', userCode: '1', language: 'javascript' },
    env: { ...AI_ENV, SANDBOX_AI_MAX_CONCURRENCY: '2' },
    fetchImpl
  });

  const first = call('busy-user-1');
  const second = call('busy-user-2');
  assert.equal(resolvers.length, 2, 'both allowed calls should be in flight');

  await assert.rejects(
    call('busy-user-3'),
    (error) => error.status === 503
      && error.code === 'AI_BUSY'
      && error.retryAfter === 1
  );

  resolvers[0]();
  resolvers[1]();
  const finished = await Promise.all([first, second]);
  assert.deepEqual(finished.map((result) => result.ok), [true, true]);

  const recovered = call('busy-user-4');
  assert.equal(resolvers.length, 3, 'the slot should be free again after completion');
  resolvers[2]();
  assert.equal((await recovered).content, 'reply');
});

test('the concurrency guard honours SANDBOX_AI_MAX_CONCURRENCY=1', async () => {
  resetConcurrency();
  resetRateLimits();

  const resolvers = [];
  const fetchImpl = () => new Promise((resolve) => {
    resolvers.push(() => resolve({
      ok: true,
      status: 200,
      json: async () => ({ choices: [{ message: { content: 'serial reply' } }] }),
      text: async () => ''
    }));
  });

  const call = (userId) => assist({
    request: mockRequest(userId),
    body: { lessonId: 'ring_buffer', mode: 'hint', userCode: '1', language: 'javascript' },
    env: { ...AI_ENV, SANDBOX_AI_MAX_CONCURRENCY: '1' },
    fetchImpl
  });

  const first = call('serial-user-1');
  await assert.rejects(
    call('serial-user-2'),
    (error) => error.status === 503 && error.code === 'AI_BUSY'
  );

  resolvers[0]();
  await first;
});

test('a client abort becomes AI_ABORTED, not a 502, and is logged as a warning', async () => {
  resetConcurrency();
  resetRateLimits();

  const warnings = [];
  const errors = [];
  const request = mockRequest('abort-error-user');
  request.log.warn = (fields, message) => warnings.push({ fields, message });
  request.log.error = (fields, message) => errors.push({ fields, message });

  const abortCause = new Error('This operation was aborted');
  abortCause.name = 'AbortError';

  await assert.rejects(
    assist({
      request,
      body: { lessonId: 'ring_buffer', mode: 'review', userCode: '1', language: 'javascript' },
      env: AI_ENV,
      fetchImpl: async () => { throw abortCause; }
    }),
    (error) => error.status === 499 && error.code === 'AI_ABORTED' && !error.retryAfter
  );

  assert.equal(errors.length, 0, 'an abort must not be logged as an error');
  assert.equal(warnings.length, 1);
  assert.equal(warnings[0].message, 'sandbox assist aborted by client');
  assert.equal(warnings[0].fields.code, 'AI_ABORTED');
});

test('the caller signal aborts the upstream fetch and surfaces AI_ABORTED', async () => {
  resetConcurrency();
  resetRateLimits();

  const controller = new AbortController();
  let upstreamSignal = null;

  const fetchImpl = (url, options) => {
    upstreamSignal = options.signal;
    return new Promise((resolve, reject) => {
      options.signal.addEventListener('abort', () => {
        reject(new DOMException('The operation was aborted.', 'AbortError'));
      }, { once: true });
    });
  };

  const pending = assist({
    request: mockRequest('caller-abort-user'),
    body: { lessonId: 'ring_buffer', mode: 'fix', userCode: '1', language: 'javascript' },
    env: AI_ENV,
    fetchImpl,
    signal: controller.signal
  });

  assert.ok(upstreamSignal, 'the fetch should receive a signal');
  controller.abort();

  await assert.rejects(
    pending,
    (error) => error.status === 499 && error.code === 'AI_ABORTED'
  );
  assert.equal(upstreamSignal.aborted, true);

  // A completed request is not charged against the concurrency counter.
  resetConcurrency();
  const next = await assist({
    request: mockRequest('caller-abort-user-2'),
    body: { lessonId: 'ring_buffer', mode: 'hint', userCode: '1', language: 'javascript' },
    env: AI_ENV,
    fetchImpl: chatCompletion('fine')
  });
  assert.equal(next.ok, true);
});

test('the disconnect guard aborts a cut-short response but never a completed one', () => {
  const { EventEmitter } = require('node:events');
  const { watchClientDisconnect } = require('../src/server_fastify');

  const build = () => {
    const rawRequest = Object.assign(new EventEmitter(), {
      // Node 22 marks a fully-read request body as destroyed, so this must not
      // be read as a disconnect on its own.
      aborted: false,
      destroyed: true
    });
    const rawResponse = Object.assign(new EventEmitter(), {
      writableEnded: false,
      finished: false,
      destroyed: false
    });
    return { request: { raw: rawRequest, id: 'disconnect-test', log: {} }, reply: { raw: rawResponse } };
  };

  // Normal completion: the response is flushed, then the socket closes.
  const normal = build();
  const normalController = new AbortController();
  const detachNormal = watchClientDisconnect(normal.request, normal.reply, normalController);
  normal.reply.raw.writableEnded = true;
  normal.reply.raw.finished = true;
  normal.reply.raw.destroyed = true;
  normal.reply.raw.emit('close');
  detachNormal();
  assert.equal(normalController.signal.aborted, false, 'a completed request must not be aborted');

  // Client disconnect: close fires before the response was flushed.
  const cut = build();
  const cutController = new AbortController();
  const detachCut = watchClientDisconnect(cut.request, cut.reply, cutController);
  cut.reply.raw.destroyed = true;
  cut.reply.raw.emit('close');
  detachCut();
  assert.equal(cutController.signal.aborted, true, 'a closed tab must abort the generation');

  // Detaching removes the listener, so a close after the route settled does
  // nothing even on a destroyed socket.
  const late = build();
  const lateController = new AbortController();
  watchClientDisconnect(late.request, late.reply, lateController)();
  late.reply.raw.destroyed = true;
  late.reply.raw.emit('close');
  assert.equal(lateController.signal.aborted, false);
});

test('catalog has 12-16 lessons with unique ids and the required labs', () => {
  const lessons = buildLessonCatalog();
  const ids = lessons.map((lesson) => lesson.id);

  assert.equal(lessons.length, 19, `expected 19 lessons, got ${lessons.length}`);
  assert.equal(new Set(ids).size, ids.length, 'lesson ids must be unique');
  assert.equal(lessons.filter((lesson) => lesson.kind === 'story').length, 14);

  for (const required of [
    'chapter1_framepool',
    'chapter7_null_triage',
    'chapter9_frozen_quorum',
    'chapter11_evidence_ledger',
    'chapter12_pattern_check',
    'chapter13_frame_sequence',
    'chapter14_quorum_reconciliation',
    'chapter15_ring_drain',
    'ring_buffer',
    'blank_lab',
    'frame_pool_bounds',
    'quorum_threshold',
    'descriptor_ring_wrap'
  ]) {
    assert.ok(ids.includes(required), `catalog should include ${required}`);
  }

  assert.equal(getLessonById('missing'), null);
});

test('every lesson meets the normalized lesson contract', () => {
  const lessons = buildLessonCatalog();

  for (const lesson of lessons) {
    assert.equal(typeof lesson.id, 'string');
    assert.ok(lesson.id.length > 0);
    assert.ok(lesson.kind === 'story' || lesson.kind === 'free');
    assert.ok(typeof lesson.title === 'string' && lesson.title.length > 0);
    assert.ok(typeof lesson.description === 'string' && lesson.description.length > 0);
    assert.ok(
      ['foundation', 'foundational', 'intermediate', 'advanced', 'free'].includes(lesson.difficulty),
      `${lesson.id} has an unexpected difficulty`
    );
    assert.ok(Array.isArray(lesson.tags) && lesson.tags.length > 0);
    assert.ok(
      Array.isArray(lesson.objectives) &&
        lesson.objectives.length > 0 &&
        lesson.objectives.length <= 12,
      `${lesson.id} should have 1-12 objectives`
    );
    assert.equal(typeof lesson.referenceLanguage, 'string');
    assert.equal(typeof lesson.referenceCode, 'string');
    assert.equal(lesson.practiceLanguage, 'javascript');
    assert.equal(typeof lesson.practiceStarter, 'string');
    assert.ok(Array.isArray(lesson.tests));
    assert.ok(lesson.tests.length <= 24);

    for (const test of lesson.tests) {
      assert.equal(typeof test.name, 'string');
      assert.ok(test.name.length > 0);
      assert.equal(typeof test.code, 'string');
      assert.ok(test.code.length > 0);
    }

    assert.ok(Array.isArray(lesson.hints));
    assert.ok(lesson.hints.length <= 8);

    if (lesson.tests.length === 0) {
      assert.equal(lesson.id, 'blank_lab', 'only the blank lab should have no checks');
      assert.equal(lesson.hints.length, 0);
    } else {
      assert.ok(
        lesson.hints.length >= 2 && lesson.hints.length <= 4,
        `${lesson.id} should expose 2-4 progressive hints`
      );
    }
  }
});

test('the three new system lessons have the requested shape and progressive hints', () => {
  const ids = ['frame_pool_bounds', 'quorum_threshold', 'descriptor_ring_wrap'];

  for (const id of ids) {
    const lesson = getLessonById(id);
    assert.ok(lesson, `${id} should be in the catalog`);
    assert.equal(lesson.kind, 'free');
    assert.equal(lesson.chapterId, null);
    assert.equal(lesson.practiceLanguage, 'javascript');
    assert.ok(lesson.objectives.length >= 3 && lesson.objectives.length <= 12);
    assert.ok(lesson.tests.length >= 3 && lesson.tests.length <= 6);
    assert.ok(lesson.hints.length >= 2 && lesson.hints.length <= 4);
    assert.ok(lesson.referenceCode.length > 0);
    assert.ok(lesson.practiceStarter.length > 0);

    // Hint 1 is a nudge, not the implementation.
    assert.ok(lesson.hints[0].length < 320, `${id} hint 1 should be a short nudge`);
    assert.ok(!lesson.hints[0].includes('function solution'), `${id} hint 1 should not contain a full function`);
    assert.notEqual(lesson.hints[0], lesson.referenceCode);
  }
});

test('every JavaScript reference implementation passes its checks in Node', () => {
  const referenceLessons = buildLessonCatalog().filter(
    (lesson) => lesson.referenceLanguage === 'javascript' && lesson.tests.length > 0
  );

  assert.ok(referenceLessons.length >= 4);
  for (const lesson of referenceLessons) {
    const solution = loadSolution(lesson.referenceCode);
    assert.equal(typeof solution, 'function', `${lesson.id} reference must define solution()`);

    const results = runLessonTests(solution, lesson.tests);
    const failed = results.filter((result) => !result.passed);
    assert.deepEqual(
      failed,
      [],
      `${lesson.id} reference failed: ${failed.map((result) => result.error).join('; ')}`
    );
  }
});

test('new lesson starters are runnable scaffolds that still leave work to do', () => {
  for (const id of ['frame_pool_bounds', 'quorum_threshold', 'descriptor_ring_wrap']) {
    const lesson = getLessonById(id);
    const solution = loadSolution(lesson.practiceStarter);
    assert.equal(typeof solution, 'function', `${id} starter must define solution()`);

    const results = runLessonTests(solution, lesson.tests);
    assert.equal(results.length, lesson.tests.length);
    assert.ok(
      results.some((result) => !result.passed),
      `${id} starter should not pass every check; it is a scaffold, not the answer`
    );
  }
});

test('every chapter-linked code snippet resolves to a story lesson in that chapter', () => {
  const { getAllNarrativeChapters } = require('../src/narrative-loader');

  for (const chapter of Object.values(getAllNarrativeChapters())) {
    const interactive = chapter.interactiveElement;
    if (!interactive || interactive.type !== 'code_snippet' || !interactive.lessonId) continue;

    const lesson = getLessonById(interactive.lessonId);
    assert.ok(lesson, `chapter ${chapter.id} points at missing lesson ${interactive.lessonId}`);
    assert.equal(lesson.kind, 'story');
    assert.equal(lesson.chapterId, chapter.id);
  }
});

test('every JavaScript story lesson passes its checks and its starter leaves work', () => {
  const storyLessons = buildLessonCatalog().filter(
    (lesson) => lesson.kind === 'story' && lesson.referenceLanguage === 'javascript' && lesson.tests.length > 0
  );

  assert.equal(storyLessons.length, 13);
  for (const lesson of storyLessons) {
    const reference = loadSolution(lesson.referenceCode);
    const referenceResults = runLessonTests(reference, lesson.tests);
    assert.deepEqual(
      referenceResults.filter((result) => !result.passed),
      [],
      `${lesson.id} reference failed`
    );

    const starter = loadSolution(lesson.practiceStarter);
    const starterResults = runLessonTests(starter, lesson.tests);
    assert.ok(
      starterResults.some((result) => !result.passed),
      `${lesson.id} starter should not pass every check; it is a scaffold, not the answer`
    );
  }
});

test('the Node lesson harness catches assertion failures with a useful message', () => {
  const solution = loadSolution('function solution(n) { return n; }');
  const results = runLessonTests(solution, [
    { name: 'equal', code: 'assert.equal(8, 16);' },
    { name: 'passes', code: 'assert.equal(2, 2);' }
  ]);

  assert.equal(results[0].passed, false);
  assert.equal(results[0].error, 'Expected 8 to equal 16');
  assert.equal(results[1].passed, true);
});

test('chapter1 and the blank lab keep their existing contracts', () => {
  const chapter1 = getLessonById('chapter1_framepool');
  assert.equal(chapter1.kind, 'story');
  assert.equal(chapter1.chapterId, 1);
  assert.equal(chapter1.referenceLanguage, 'go');
  assert.equal(chapter1.practiceLanguage, 'javascript');
  assert.equal(chapter1.tests.length, 3);
  assert.ok(chapter1.hints.length >= 2);

  const blank = getLessonById('blank_lab');
  assert.equal(blank.kind, 'free');
  assert.equal(blank.chapterId, null);
  assert.equal(blank.tests.length, 0);
  assert.equal(blank.hints.length, 0);
  assert.ok(blank.practiceStarter.includes("console.log('Hello, Aegis Core')"));
});