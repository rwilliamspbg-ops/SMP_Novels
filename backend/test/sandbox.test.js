'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const { buildLessonCatalog, getLessonById } = require('../src/sandbox/lessons');
const { assist, resetRateLimits } = require('../src/sandbox/assist');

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