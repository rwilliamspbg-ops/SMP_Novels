'use strict';

/**
 * End-to-end sync test for /novel/.
 *
 * Boots the real backend (static novel + /api/novel/run + Postgres) against the
 * dedicated test database, logs in, and verifies:
 *   1. a local save newer than the server is pushed on boot
 *   2. a server save newer than the local save is loaded and not overwritten
 *
 * Each case gets its own browser context so localStorage cannot leak between
 * cases. Requires the same Postgres test database as the backend tests and a
 * Chromium binary (set CHROMIUM_EXECUTABLE_PATH if Playwright's default is missing).
 *
 *   DB_HOST=/var/run/postgresql DB_USER=ryan DB_NAME=interactive_novel_test \
 *     node frontend/test/novel-sync-e2e.cjs
 */

const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const path = require('node:path');
const { chromium } = require(path.join(__dirname, '..', '..', 'node_modules', 'playwright'));

const ROOT = path.resolve(__dirname, '..', '..');
const PORT = Number(process.env.NOVEL_SYNC_E2E_PORT || 3200 + (process.pid % 1000));
const BASE = `http://127.0.0.1:${PORT}`;
const DB_NAME = process.env.NOVEL_TEST_DB_NAME || process.env.DB_NAME || 'interactive_novel_test';
const SAVE_KEY = 'brass-protocol-novel-save-v1';

process.env.DB_NAME = DB_NAME;
process.env.DB_HOST = process.env.DB_HOST || '/var/run/postgresql';
process.env.DB_USER = process.env.DB_USER || 'ryan';
process.env.DB_PASSWORD = process.env.DB_PASSWORD || '';
process.env.LOG_LEVEL = 'error';

const { initializeSchema, createUser, closePool, pool } = require(path.join(ROOT, 'backend/src/database'));

function makeRun(updatedAt, currentEntry = 'prologue') {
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

async function waitForHealth(backend) {
  for (let attempt = 0; attempt < 100; attempt += 1) {
    try {
      const response = await fetch(`${BASE}/health`);
      if (response.ok) return;
    } catch {
      // not up yet
    }
    if (backend.exitCode !== null) throw new Error('backend exited before becoming healthy');
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error('backend did not become healthy');
}

async function main() {
  const backend = spawn(process.execPath, ['src/server_fastify.js'], {
    cwd: path.join(ROOT, 'backend'),
    env: {
      ...process.env,
      PORT: String(PORT),
      HOST: '127.0.0.1',
      DB_NAME,
      DB_HOST: process.env.DB_HOST || '/var/run/postgresql',
      DB_USER: process.env.DB_USER || 'ryan',
      DB_PASSWORD: process.env.DB_PASSWORD || '',
      LOG_LEVEL: 'error'
    },
    stdio: ['ignore', 'pipe', 'pipe']
  });
  let backendStderr = '';
  backend.stderr.on('data', (chunk) => { backendStderr += chunk; });

  let browser;
  let user;
  const contexts = [];
  try {
    await waitForHealth(backend);
    await initializeSchema();

    user = await createUser({
      username: `novel_sync_${process.pid}_${Date.now()}`.slice(0, 32),
      password: 'password123',
      role: 'reader'
    });

    browser = await chromium.launch({
      executablePath: process.env.CHROMIUM_EXECUTABLE_PATH || undefined
    });
    const consoleErrors = [];
    const notFound = [];

    function track(page) {
      page.on('pageerror', (error) => consoleErrors.push(String(error)));
      page.on('console', (message) => {
        if (message.type() === 'error') consoleErrors.push(message.text());
      });
      page.on('response', (response) => {
        if (response.status() >= 400) notFound.push(`${response.status()} ${response.url()}`);
      });
    }

    async function newContext() {
      const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
      contexts.push(context);
      const login = await context.request.post(`${BASE}/auth/login`, {
        data: { username: user.username, password: 'password123' }
      });
      assert.equal(login.status(), 200, 'login failed');
      return context;
    }

    async function putRun(run) {
      const response = await contexts[0].request.put(`${BASE}/api/novel/run`, { data: { run } });
      assert.equal(response.status(), 200, `PUT /api/novel/run failed: ${response.status()}`);
      return (await response.json()).run;
    }

    async function getRun() {
      const response = await contexts[0].request.get(`${BASE}/api/novel/run`);
      assert.equal(response.status(), 200, 'GET /api/novel/run failed');
      return (await response.json()).run;
    }

    async function seedLocal(context, run, savedAt = run.updatedAt) {
      await context.addInitScript(
        ({ key, run, savedAt }) => {
          if (location.protocol !== 'http:') return;
          localStorage.setItem(key, JSON.stringify({ version: 1, savedAt, run }));
          window.__bootLocal = localStorage.getItem(key);
        },
        { key: SAVE_KEY, run, savedAt }
      );
    }

    // 1. Server-only boot: the server row is adopted, not overwritten.
    const ctxA = await newContext();
    const pageA = await ctxA.newPage();
    track(pageA);
    await putRun(makeRun('2026-12-24T09:00:00.000Z'));
    await pageA.goto(`${BASE}/novel/`);
    await pageA.waitForFunction(
      () => window.brassProtocolNovel?.syncStatus === 'loaded-server',
      null,
      { timeout: 15000 }
    );
    assert.equal((await getRun()).updatedAt, '2026-12-24T09:00:00.000Z');

    // 2. Local save newer than the server: pushed on boot.
    const ctxB = await newContext();
    await seedLocal(ctxB, makeRun('2026-12-24T12:00:00.000Z'));
    const pageB = await ctxB.newPage();
    track(pageB);
    await pageB.goto(`${BASE}/novel/`);
    await pageB.waitForFunction(
      () => window.brassProtocolNovel?.syncStatus === 'synced',
      null,
      { timeout: 15000 }
    );
    assert.equal((await getRun()).updatedAt, '2026-12-24T12:00:00.000Z');

    // 3. Server newer than the local save: loaded, local older payload not pushed.
    const ctxC = await newContext();
    await seedLocal(ctxC, makeRun('2026-12-24T11:30:00.000Z'));
    const pageC = await ctxC.newPage();
    track(pageC);
    await putRun(makeRun('2026-12-24T13:00:00.000Z'));
    await pageC.goto(`${BASE}/novel/`);
    await pageC.waitForFunction(
      () => window.brassProtocolNovel?.syncStatus === 'loaded-server',
      null,
      { timeout: 15000 }
    );
    assert.equal((await getRun()).updatedAt, '2026-12-24T13:00:00.000Z');

    assert.deepEqual(consoleErrors, [], `browser console errors: ${consoleErrors.join(' | ')}`);
    assert.deepEqual(notFound, [], `failed requests: ${notFound.join(' | ')}`);
    console.log('PASS: novel sync E2E (server-only adopt, local push, server load)');
  } finally {
    for (const context of contexts) await context.close().catch(() => {});
    if (browser) await browser.close();
    if (user) await pool.query('DELETE FROM users WHERE id = $1', [user.id]).catch(() => {});
    await closePool().catch(() => {});
    backend.kill('SIGTERM');
    if (backendStderr.trim()) process.stderr.write(backendStderr);
  }
}

main().then(() => process.exit(0)).catch((error) => {
  console.error(error);
  process.exit(1);
});