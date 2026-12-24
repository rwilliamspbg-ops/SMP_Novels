'use strict';

/**
 * /api/novel/run integration tests.
 *
 * Uses app.inject (no network listener) against a dedicated PostgreSQL database
 * (default: interactive_novel_test). The novel_runs table is created by
 * initializeSchema; the user is removed afterwards.
 *
 * Run with, for example:
 *   DB_HOST=/var/run/postgresql DB_USER=ryan DB_NAME=interactive_novel_test \
 *     LOG_LEVEL=error node --test test/novel-runs.test.js
 */

process.env.DB_NAME = process.env.NOVEL_TEST_DB_NAME || process.env.DB_NAME || 'interactive_novel_test';
process.env.DB_HOST = process.env.DB_HOST || '127.0.0.1';
process.env.DB_USER = process.env.DB_USER || 'postgres';
process.env.DB_PASSWORD = process.env.DB_PASSWORD || 'postgres';

const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');

const { createApp } = require('../src/server_fastify');
const { initializeSchema, createUser, createSession, closePool, pool } = require('../src/database');

const SESSION_COOKIE = 'ce_session';

let app;
let user;
let session;
let cookie;

before(async () => {
  app = createApp({});
  await app.ready();
  await initializeSchema();

  user = await createUser({
    username: `novel_${process.pid}_${Date.now()}`.slice(0, 32),
    password: 'password123',
    role: 'reader'
  });
  session = await createSession(user.id);
  cookie = `${SESSION_COOKIE}=${session.token}`;
});

after(async () => {
  if (app) await app.close();
  if (user) await pool.query('DELETE FROM users WHERE id = $1', [user.id]).catch(() => {});
  await closePool().catch(() => {});
});

function run(updatedAt, currentEntry = 'prologue') {
  return {
    version: 1,
    novelId: 'the-brass-protocol',
    startedAt: updatedAt,
    updatedAt,
    currentEntry,
    path: [currentEntry],
    flags: {},
    votes: {},
    codeBeats: {},
    ending: null,
    log: []
  };
}

test('novel run API: auth, put/get, stale conflict, validation, delete', async () => {
  for (const request of [
    { method: 'GET', url: '/api/novel/run' },
    { method: 'PUT', url: '/api/novel/run', payload: { run: run('2026-12-24T00:00:00.000Z') } },
    { method: 'DELETE', url: '/api/novel/run' }
  ]) {
    const response = await app.inject(request);
    assert.equal(response.statusCode, 401, `${request.method} ${request.url} should require auth`);
    assert.equal(response.json().code, 'AUTHENTICATION_REQUIRED');
  }

  const empty = await app.inject({ method: 'GET', url: '/api/novel/run', headers: { cookie } });
  assert.equal(empty.statusCode, 200);
  assert.equal(empty.json().run, null);

  const timestamp = '2026-12-24T10:00:00.000Z';
  const put = await app.inject({
    method: 'PUT',
    url: '/api/novel/run',
    headers: { cookie },
    payload: { run: run(timestamp) }
  });
  assert.equal(put.statusCode, 200);
  assert.equal(put.json().conflict, false);
  assert.equal(put.json().run.currentEntry, 'prologue');
  assert.equal(Boolean(put.json().updatedAt), true);

  const got = await app.inject({ method: 'GET', url: '/api/novel/run', headers: { cookie } });
  assert.equal(got.statusCode, 200);
  assert.equal(got.json().run.updatedAt, timestamp);

  const stale = await app.inject({
    method: 'PUT',
    url: '/api/novel/run',
    headers: { cookie },
    payload: { run: run('2026-12-23T10:00:00.000Z') }
  });
  assert.equal(stale.statusCode, 200);
  assert.equal(stale.json().conflict, true);
  const after = await app.inject({ method: 'GET', url: '/api/novel/run', headers: { cookie } });
  assert.equal(after.json().run.updatedAt, timestamp);

  const invalid = await app.inject({
    method: 'PUT',
    url: '/api/novel/run',
    headers: { cookie },
    payload: { run: { ...run(timestamp), version: 2 } }
  });
  assert.equal(invalid.statusCode, 400);

  const missing = await app.inject({
    method: 'PUT',
    url: '/api/novel/run',
    headers: { cookie },
    payload: {}
  });
  assert.equal(missing.statusCode, 400);

  const deleted = await app.inject({ method: 'DELETE', url: '/api/novel/run', headers: { cookie } });
  assert.equal(deleted.statusCode, 200);
  assert.equal(deleted.json().deleted, true);

  const cleared = await app.inject({ method: 'GET', url: '/api/novel/run', headers: { cookie } });
  assert.equal(cleared.json().run, null);
});