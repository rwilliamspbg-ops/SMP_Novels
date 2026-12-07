'use strict';

/**
 * Non-Database tests for the JSON error contract.
 *
 * These exercise routes that reject before touching Postgres (auth guards,
 * validation, unknown chapters/routes) and assert the consistent
 * { error, code, requestId } shape, the x-request-id header, and the absence
 * of stack traces.
 */

const test = require('node:test');
const assert = require('node:assert/strict');

const { createApp } = require('../src/server_fastify');

async function withApp(run) {
  const app = createApp();
  await app.listen({ port: 0, host: '127.0.0.1' });
  try {
    await run(app, `http://127.0.0.1:${app.server.address().port}`);
  } finally {
    await app.close();
  }
}

async function request(base, pathname, options = {}) {
  const response = await fetch(`${base}${pathname}`, {
    ...options,
    headers: { 'content-type': 'application/json', ...(options.headers || {}) }
  });
  const body = await response.json().catch(() => ({}));
  return { response, body };
}

function assertErrorContract({ response, body }, status, code) {
  assert.equal(response.status, status, `expected ${status}, got ${response.status}`);
  assert.match(response.headers.get('content-type') || '', /application\/json/);
  assert.equal(typeof body.error, 'string');
  assert.equal(body.code, code);
  assert.equal(typeof body.requestId, 'string');
  assert.ok(body.requestId.length > 0);
  assert.equal(response.headers.get('x-request-id'), body.requestId);
  const raw = JSON.stringify(body);
  assert.ok(!/\n\s+at /.test(raw), 'error responses must not contain stack frames');
  assert.ok(!raw.includes('node_modules'), 'error responses must not contain internal paths');
}

test('anonymous requests get a 401 with a stable error code and request id', async () => {
  await withApp(async (app, base) => {
    const { response, body } = await request(base, '/auth/me');
    assertErrorContract({ response, body }, 401, 'AUTHENTICATION_REQUIRED');
  });
});

test('login validation returns 400 VALIDATION_ERROR', async () => {
  await withApp(async (app, base) => {
    const { response, body } = await request(base, '/auth/login', { method: 'POST', body: '{}' });
    assertErrorContract({ response, body }, 400, 'VALIDATION_ERROR');
  });
});

test('chapter id validation returns 400 and unknown chapters return 404', async () => {
  await withApp(async (app, base) => {
    const invalid = await request(base, '/chapter/0');
    assertErrorContract({ response: invalid.response, body: invalid.body }, 400, 'VALIDATION_ERROR');

    const missing = await request(base, '/chapter/999999');
    assertErrorContract({ response: missing.response, body: missing.body }, 404, 'NOT_FOUND');
  });
});

test('manuscript and unknown routes use the same error contract', async () => {
  await withApp(async (app, base) => {
    const manuscript = await request(base, '/api/manuscript/999999');
    assertErrorContract({ response: manuscript.response, body: manuscript.body }, 404, 'NOT_FOUND');

    const route = await request(base, '/definitely-not-a-route');
    assertErrorContract({ response: route.response, body: route.body }, 404, 'NOT_FOUND');
  });
});

test('choice requires a session before it validates the body', async () => {
  await withApp(async (app, base) => {
    const { response, body } = await request(base, '/choice', {
      method: 'POST',
      body: JSON.stringify({ chapterId: 1, choiceIndex: 0 })
    });
    assertErrorContract({ response, body }, 401, 'AUTHENTICATION_REQUIRED');
  });
});

test('success responses do not include error fields', async () => {
  await withApp(async (app, base) => {
    const response = await fetch(`${base}/chapter/1`);
    assert.equal(response.status, 200);
    const body = await response.json();
    assert.equal(body.id, 1);
    assert.equal(body.error, undefined);
    assert.equal(body.code, undefined);
  });
});