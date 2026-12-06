const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const path = require('node:path');
const net = require('node:net');
const dotenv = require('dotenv');

dotenv.config({ path: path.join(__dirname, '..', '.env.test') });

const backendRoot = path.join(__dirname, '..');
const serverScript = path.join(backendRoot, 'src', 'server_fastify.js');

async function freePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
  });
}

async function waitForServer(baseUrl, timeoutMs = 15000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`${baseUrl}/health`);
      if (res.ok) return;
    } catch {
      // Not ready yet.
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error(`Server did not become ready at ${baseUrl}`);
}

async function call(baseUrl, pathname, { method = 'GET', body, cookie } = {}) {
  const headers = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (cookie) headers.Cookie = cookie;
  const res = await fetch(`${baseUrl}${pathname}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  const text = await res.text();
  return {
    status: res.status,
    body: text ? JSON.parse(text) : null,
    setCookie: res.headers.getSetCookie?.() || []
  };
}

function cookieOf(result) {
  return result.setCookie.find((c) => c.startsWith('ce_session='))?.split(';')[0];
}

async function startServer(port) {
  const child = spawn(process.execPath, [serverScript], {
    cwd: backendRoot,
    env: {
      ...process.env,
      PORT: String(port),
      HOST: '127.0.0.1',
      NODE_ENV: 'test',
      LOG_LEVEL: 'error'
    },
    stdio: ['ignore', 'pipe', 'pipe']
  });

  let output = '';
  child.stdout.on('data', (chunk) => { output += chunk; });
  child.stderr.on('data', (chunk) => { output += chunk; });

  const baseUrl = `http://127.0.0.1:${port}`;
  try {
    await waitForServer(baseUrl);
  } catch (error) {
    throw new Error(`${error.message}\nSERVER OUTPUT:\n${output}`);
  }

  return {
    baseUrl,
    async stop() {
      if (child.exitCode !== null || child.signalCode !== null) return;
      child.kill('SIGTERM');
      await new Promise((resolve) => {
        child.once('exit', resolve);
        setTimeout(resolve, 3000);
      });
    },
    output() {
      return output;
    }
  };
}

let server;
let port;
let suffix;

before(async () => {
  if (!process.env.DB_HOST && !process.env.DATABASE_URL) {
    throw new Error('Set DB_HOST/DB_PORT/DB_NAME/DB_USER/DB_PASSWORD (or DATABASE_URL) before running tests');
  }
  const { initializeSchema, pool } = require('../src/database');
  await initializeSchema();
  await pool.query(
    'TRUNCATE narrative_events, governance_votes, readers_progress, sessions, users RESTART IDENTITY CASCADE'
  );
  port = await freePort();
  suffix = Date.now().toString(36);
  server = await startServer(port);
});

after(async () => {
  if (server) await server.stop();
});

test('core loop persists across a full server restart', async () => {
  const username = `u${suffix}`;
  const password = 'password123';

  const registered = await call(server.baseUrl, '/auth/register', {
    method: 'POST',
    body: { username, password }
  });
  assert.equal(registered.status, 201, 'registration should succeed');
  const cookie = cookieOf(registered);
  assert.ok(cookie, 'registration should set a session cookie');

  const initial = await call(server.baseUrl, '/progress', { cookie });
  assert.equal(initial.status, 200);
  assert.equal(initial.body.progress.currentChapter, 1);

  const first = await call(server.baseUrl, '/choice', {
    method: 'POST',
    cookie,
    body: { chapterId: 1, choiceIndex: 0 }
  });
  assert.equal(first.status, 200);
  assert.equal(first.body.nextChapterId, 2);
  assert.equal(first.body.progress.currentChapter, 2);

  const second = await call(server.baseUrl, '/choice', {
    method: 'POST',
    cookie,
    body: { chapterId: 2, choiceIndex: 0 }
  });
  assert.equal(second.status, 200);
  assert.equal(second.body.nextChapterId, 4);
  assert.equal(second.body.progress.currentChapter, 4);
  assert.deepEqual(second.body.progress.decisionsMade, { 1: 0, 2: 0 });

  const tally = await call(server.baseUrl, '/governance/tally/G-2029-047', { cookie });
  assert.equal(tally.status, 200);
  assert.equal(tally.body.total, 1);
  assert.equal(tally.body.options[0].optionId, 1);
  assert.equal(tally.body.options[0].count, 1);

  await server.stop();
  server = await startServer(port);

  const afterRestart = await call(server.baseUrl, '/progress', { cookie });
  assert.equal(afterRestart.status, 200);
  assert.equal(afterRestart.body.progress.currentChapter, 4);
  assert.deepEqual(afterRestart.body.progress.decisionsMade, { 1: 0, 2: 0 });
  assert.ok(afterRestart.body.progress.version >= 2);

  const chapter4 = await call(server.baseUrl, '/chapter/4');
  assert.equal(chapter4.status, 200);
  assert.equal(chapter4.body.choices.length, 0);
});

test('authorization and isolation', async () => {
  const userA = await call(server.baseUrl, '/auth/register', {
    method: 'POST',
    body: { username: `a${suffix}`, password: 'password123' }
  });
  const userB = await call(server.baseUrl, '/auth/register', {
    method: 'POST',
    body: { username: `b${suffix}`, password: 'password123' }
  });
  assert.equal(userA.status, 201);
  assert.equal(userB.status, 201);
  const cookieA = cookieOf(userA);
  const cookieB = cookieOf(userB);

  const anonProgress = await call(server.baseUrl, '/progress');
  assert.equal(anonProgress.status, 401);

  const anonChoice = await call(server.baseUrl, '/choice', {
    method: 'POST',
    body: { chapterId: 1, choiceIndex: 0 }
  });
  assert.equal(anonChoice.status, 401);

  const progressA = await call(server.baseUrl, '/progress', { cookie: cookieA });
  const progressB = await call(server.baseUrl, '/progress', { cookie: cookieB });
  assert.equal(progressA.body.progress.currentChapter, 1);
  assert.equal(progressB.body.progress.currentChapter, 1);

  const advanceA = await call(server.baseUrl, '/choice', {
    method: 'POST',
    cookie: cookieA,
    body: { chapterId: 1, choiceIndex: 1 }
  });
  assert.equal(advanceA.status, 200);
  assert.equal(advanceA.body.nextChapterId, 3);

  const stillB = await call(server.baseUrl, '/progress', { cookie: cookieB });
  assert.equal(stillB.body.progress.currentChapter, 1);
  assert.deepEqual(stillB.body.progress.decisionsMade, {});
});

test('admin routes require an admin role', async () => {
  const { createUser } = require('../src/database');
  await createUser({ username: `adm${suffix}`, password: 'password123', role: 'admin' });

  const duplicate = await call(server.baseUrl, '/auth/register', {
    method: 'POST',
    body: { username: `adm${suffix}`, password: 'password123' }
  });
  assert.equal(duplicate.status, 409, 'duplicate username should be rejected');

  const login = await call(server.baseUrl, '/auth/login', {
    method: 'POST',
    body: { username: `adm${suffix}`, password: 'password123' }
  });
  assert.equal(login.status, 200);
  const adminCookie = cookieOf(login);
  const adminChapters = await call(server.baseUrl, '/admin/chapters', { cookie: adminCookie });
  assert.equal(adminChapters.status, 200);
  assert.ok(adminChapters.body.chapters[1]);

  const anonAdmin = await call(server.baseUrl, '/admin/chapters');
  assert.equal(anonAdmin.status, 401);

  const normal = await call(server.baseUrl, '/auth/register', {
    method: 'POST',
    body: { username: `norm${suffix}`, password: 'password123' }
  });
  assert.equal(normal.status, 201);
  const normalCookie = cookieOf(normal);
  const normalAdmin = await call(server.baseUrl, '/admin/chapters', { cookie: normalCookie });
  assert.equal(normalAdmin.status, 403);

  const anonAdminPost = await call(server.baseUrl, '/admin/chapters', {
    method: 'POST',
    body: { chapterId: 99, text: 'x', choices: [] }
  });
  // The admin surface is read-only today; any write attempt must not succeed.
  assert.ok(anonAdminPost.status >= 400, 'anonymous write must be rejected');
});

test('input validation', async () => {
  const username = `v${suffix}`;
  const registered = await call(server.baseUrl, '/auth/register', {
    method: 'POST',
    body: { username, password: 'password123' }
  });
  assert.equal(registered.status, 201);
  const cookie = cookieOf(registered);

  const badChapter = await call(server.baseUrl, '/chapter/abc');
  assert.equal(badChapter.status, 400);

  const missingChoice = await call(server.baseUrl, '/choice', {
    method: 'POST',
    cookie,
    body: { chapterId: 1 }
  });
  assert.equal(missingChoice.status, 400);

  const unknownChapter = await call(server.baseUrl, '/choice', {
    method: 'POST',
    cookie,
    body: { chapterId: 999, choiceIndex: 0 }
  });
  assert.equal(unknownChapter.status, 404);

  const invalidChoice = await call(server.baseUrl, '/choice', {
    method: 'POST',
    cookie,
    body: { chapterId: 1, choiceIndex: 99 }
  });
  assert.equal(invalidChoice.status, 400);

  const staleChoice = await call(server.baseUrl, '/choice', {
    method: 'POST',
    cookie,
    body: { chapterId: 2, choiceIndex: 0 }
  });
  assert.equal(staleChoice.status, 409);
});


test('manuscript, training, and restart', async () => {
  const manuscript = await call(server.baseUrl, '/api/manuscript');
    assert.equal(manuscript.status, 200);
    assert.equal(manuscript.body.entryCount, 40);
    assert.equal(manuscript.body.chapterCount, 40);
    assert.ok(manuscript.body.wordCount > 19000);
    assert.equal(manuscript.body.chapters[0].id, 'prologue');
    const entryOne = manuscript.body.chapters.find((chapter) => chapter.id === 1);
    assert.equal(entryOne.title, 'The Hum');
    assert.ok(!Object.prototype.hasOwnProperty.call(entryOne, 'text'), 'manifest must not embed chapter bodies');
    assert.ok(entryOne.words > 600);
    assert.match(entryOne.sha256, /^[0-9a-f]{64}$/);

    const oneChapter = await call(server.baseUrl, '/api/manuscript/1');
    assert.equal(oneChapter.status, 200);
    assert.equal(oneChapter.body.id, 1);
    assert.equal(oneChapter.body.title, 'The Hum');
    assert.ok(oneChapter.body.text.length > 1000);
    assert.equal(oneChapter.body.sha256, entryOne.sha256);

  const trained = await call(server.baseUrl, '/api/training/train', {
    method: 'POST',
    body: { order: 3 }
  });
  assert.equal(trained.status, 200);
  assert.equal(trained.body.trained, true);
  assert.ok(trained.body.tokens > 19000);
  assert.ok(trained.body.vocabulary > 1000);
  assert.ok(trained.body.contexts > 10000);
  assert.equal(trained.body.chapters, 40);

  const generated = await call(server.baseUrl, '/api/training/generate', {
    method: 'POST',
    body: { seed: 'The hum', words: 80 }
  });
  assert.equal(generated.status, 200);
  assert.ok(generated.body.words >= 80);
  assert.ok(generated.body.text.length > 100);
  assert.equal(generated.body.order, 3);

  const username = `r${suffix}`;
  const registered = await call(server.baseUrl, '/auth/register', {
    method: 'POST',
    body: { username, password: 'password123' }
  });
  assert.equal(registered.status, 201);
  const cookie = cookieOf(registered);

  const first = await call(server.baseUrl, '/choice', {
    method: 'POST',
    cookie,
    body: { chapterId: 1, choiceIndex: 0 }
  });
  assert.equal(first.status, 200);
  assert.equal(first.body.nextChapterId, 2);

  const vote = await call(server.baseUrl, '/choice', {
    method: 'POST',
    cookie,
    body: { chapterId: 2, choiceIndex: 0 }
  });
  assert.equal(vote.status, 200);
  assert.equal(vote.body.nextChapterId, 4);
  assert.equal(vote.body.progress.currentChapter, 4);

  const { pool } = require('../src/database');
  const user = await pool.query('SELECT id FROM users WHERE username = $1', [username]);
  const votesBefore = await pool.query(
    'SELECT COUNT(*)::int AS count FROM governance_votes WHERE user_id = $1',
    [user.rows[0].id]
  );
  assert.equal(votesBefore.rows[0].count, 1);

  const restarted = await call(server.baseUrl, '/api/restart', { method: 'POST', cookie });
  assert.equal(restarted.status, 200);
  assert.equal(restarted.body.success, true);
  assert.equal(restarted.body.training.trained, false);

  const progress = await call(server.baseUrl, '/progress', { cookie });
  assert.equal(progress.body.progress.currentChapter, 1);
  assert.deepEqual(progress.body.progress.decisionsMade, {});

  const votesAfter = await pool.query(
    'SELECT COUNT(*)::int AS count FROM governance_votes WHERE user_id = $1',
    [user.rows[0].id]
  );
  assert.equal(votesAfter.rows[0].count, 0);

  const status = await call(server.baseUrl, '/api/training/status');
  assert.equal(status.body.trained, false);
  const generateAfterReset = await call(server.baseUrl, '/api/training/generate', {
    method: 'POST',
    body: { seed: 'The hum', words: 10 }
  });
  assert.equal(generateAfterReset.status, 409);

  const chapterOneAgain = await call(server.baseUrl, '/chapter/1');
  assert.equal(chapterOneAgain.status, 200);
});
