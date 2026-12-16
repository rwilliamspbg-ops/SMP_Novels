'use strict';

/**
 * Visual Novel API tests.
 *
 * Uses app.inject (no network listener) against a dedicated PostgreSQL database
 * (default: interactive_novel_test). Content is loaded from a temporary fixture
 * so these tests do not depend on authored scene files; a separate test validates
 * the real content/visual-novel tree when it exists.
 *
 * Run with:
 *   DB_HOST=/var/run/postgresql DB_USER=postgres DB_NAME=interactive_novel_test \
 *     node --test test/vn.test.js
 */

const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

// database.js reads connection settings at require time; set them before the
// require so this file can target a dedicated test database.
process.env.DB_NAME = process.env.VN_TEST_DB_NAME || process.env.DB_NAME || 'interactive_novel_test';
process.env.DB_HOST = process.env.DB_HOST || '127.0.0.1';
process.env.DB_USER = process.env.DB_USER || 'postgres';
process.env.DB_PASSWORD = process.env.DB_PASSWORD || 'postgres';

const backendRoot = path.join(__dirname, '..');
const repoRoot = path.join(backendRoot, '..');
const { createApp } = require('../src/server_fastify');
const {
  initializeSchema,
  createUser,
  createSession,
  closePool,
  pool
} = require('../src/database');
const { loadVnContent, VnContentError } = require('../src/vn/content');
const { validateVnContent } = require('../src/vn/validator');

const SESSION_COOKIE = 'ce_session';

function writeJson(file, value) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`);
}

const manifest = {
  schemaVersion: '1.0.0',
  kind: 'visual-novel-manifest',
  title: 'The Brass Protocol — VN Backend Test',
  version: '1.0.0',
  startScene: 'ch-01-open',
  chapters: [
    { id: 'ch-01', number: 1, title: 'The Brass Machine Hall', startScene: 'ch-01-open' },
    { id: 'ch-02', number: 2, title: 'The Quorum Chamber', startScene: 'ch-02-vote' }
  ],
  scenes: [
    'scenes/ch-01-open.json',
    'scenes/ch-02-vote.json',
    'scenes/ch-02-result-1.json',
    'scenes/ch-02-result-2.json'
  ]
};

const openingScene = {
  id: 'ch-01-open',
  chapter: 1,
  title: 'The Brass Machine Hall',
  text: 'The FramePool is leaking. Elias Vance taps the brass console and points at the shimmering leak.',
  codeBeat: 'chapter1_framepool',
  choices: [
    { id: 'ask-elias', text: 'Ask Elias about the leak', next: 'ch-02-vote', flags: ['elias-trust'] },
    { id: 'inspect-leak', text: 'Inspect the leak yourself', next: 'ch-02-vote' }
  ]
};

const voteScene = {
  id: 'ch-02-vote',
  chapter: 2,
  title: 'The Quorum Chamber',
  text: 'The brass voting rings turn. The Echo asks for the quorum decision.',
  vote: {
    proposalId: 'G-2029-047',
    options: [
      { id: 1, text: 'Adopt the quorum' },
      { id: 2, text: 'Reject the quorum' }
    ]
  },
  choices: [
    { id: 'vote-1', text: 'Adopt the quorum', voteOption: 1, next: 'ch-02-result-1' },
    { id: 'vote-2', text: 'Reject the quorum', voteOption: 2, next: 'ch-02-result-2' }
  ]
};

const resultOne = {
  id: 'ch-02-result-1',
  chapter: 2,
  title: 'The Quorum Adopts',
  text: 'The quorum adopts the proposal. The machine hums in agreement.',
  ending: true
};

const resultTwo = {
  id: 'ch-02-result-2',
  chapter: 2,
  title: 'The Quorum Rejects',
  text: 'The quorum rejects the proposal. The brass rings seal.',
  ending: true
};

const brokenManifest = {
  ...manifest,
  scenes: ['scenes/ch-01-open.json']
};

const brokenOpening = {
  ...openingScene,
  choices: [
    { id: 'ask-elias', text: 'Ask Elias about a missing scene', next: 'missing-scene' }
  ]
};

let app;
let content;
let user;
let session;
let cookie;
let fixtureRoot;
let brokenRoot;
let staticRoot;
let realStaticRoot;

before(async () => {
  fixtureRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'vn-content-'));
  brokenRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'vn-content-broken-'));

  writeJson(path.join(fixtureRoot, 'manifest.json'), manifest);
  writeJson(path.join(fixtureRoot, 'scenes/ch-01-open.json'), openingScene);
  writeJson(path.join(fixtureRoot, 'scenes/ch-02-vote.json'), voteScene);
  writeJson(path.join(fixtureRoot, 'scenes/ch-02-result-1.json'), resultOne);
  writeJson(path.join(fixtureRoot, 'scenes/ch-02-result-2.json'), resultTwo);

  writeJson(path.join(brokenRoot, 'manifest.json'), brokenManifest);
  writeJson(path.join(brokenRoot, 'scenes/ch-01-open.json'), brokenOpening);

  content = loadVnContent({ root: fixtureRoot });
  assert.equal(content.validation.valid, true, content.validation.errors.join('; '));

  realStaticRoot = path.join(repoRoot, 'frontend', 'visual-novel');
  if (fs.existsSync(path.join(realStaticRoot, 'index.html'))) {
    staticRoot = realStaticRoot;
  } else {
    staticRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'vn-static-'));
    writeJson(path.join(staticRoot, 'index.html'), '<!doctype html><title>VN test shell</title>');
  }

  app = createApp({ vnContent: content, vnStaticRoot: staticRoot });
  await app.ready();

  await initializeSchema();
  user = await createUser({
    username: `vn_${process.pid}_${Date.now()}`.slice(0, 32),
    password: 'password123',
    role: 'reader'
  });
  session = await createSession(user.id);
  cookie = `${SESSION_COOKIE}=${session.token}`;
});

after(async () => {
  if (app) await app.close();
  if (user) {
    await pool.query('DELETE FROM users WHERE id = $1', [user.id]).catch(() => {});
  }
  await closePool().catch(() => {});
  for (const directory of [fixtureRoot, brokenRoot, staticRoot]) {
    if (directory) fs.rmSync(directory, { recursive: true, force: true });
  }
});

test('VN API: auth, content, start/state, choice, vote upsert, restart, validation', async () => {
  // 401 without a session for every protected endpoint.
  for (const request of [
    { method: 'GET', url: '/api/visual-novel/state' },
    { method: 'POST', url: '/api/visual-novel/choice', payload: { sceneId: 'ch-01-open', choiceId: 'ask-elias' } },
    { method: 'POST', url: '/api/visual-novel/restart' }
  ]) {
    const response = await app.inject(request);
    assert.equal(response.statusCode, 401, `${request.method} ${request.url} should require auth`);
    assert.equal(response.json().code, 'AUTHENTICATION_REQUIRED');
  }

  // Content is public and read-only.
  const contentResponse = await app.inject({ method: 'GET', url: '/api/visual-novel/content' });
  assert.equal(contentResponse.statusCode, 200);
  const contentPayload = contentResponse.json();
  assert.equal(contentPayload.manifest.title, 'The Brass Protocol — VN Backend Test');
  assert.equal(contentPayload.startScene, 'ch-01-open');
  assert.equal(contentPayload.scenes.length, 4);

  const opening = contentPayload.scenes.find((scene) => scene.id === 'ch-01-open');
  assert.equal(opening.codeBeat, 'chapter1_framepool');
  const vote = contentPayload.scenes.find((scene) => scene.id === 'ch-02-vote');
  assert.equal(vote.vote.proposalId, 'G-2029-047');
  assert.deepEqual(vote.vote.options.map((option) => option.id), [1, 2]);

  // First state read creates the run; later reads resume it.
  const stateOne = await app.inject({ method: 'GET', url: '/api/visual-novel/state', headers: { cookie } });
  assert.equal(stateOne.statusCode, 200);
  const firstState = stateOne.json();
  assert.equal(firstState.started, true);
  assert.equal(firstState.run.currentScene, 'ch-01-open');
  assert.equal(firstState.run.currentChapter, 1);
  assert.equal(firstState.run.version, 1);
  assert.equal(firstState.scene.id, 'ch-01-open');
  assert.equal(firstState.choices.length, 2);

  const storedRun = await pool.query(
    'SELECT current_scene, version FROM vn_runs WHERE user_id = $1',
    [user.id]
  );
  assert.equal(storedRun.rowCount, 1);
  assert.equal(storedRun.rows[0].current_scene, 'ch-01-open');
  assert.equal(Number(storedRun.rows[0].version), 1);

  const stateTwo = await app.inject({ method: 'GET', url: '/api/visual-novel/state', headers: { cookie } });
  assert.equal(stateTwo.json().started, false);
  assert.equal(stateTwo.json().run.version, 1);

  // Valid choice advances to chapter 2 and records flags/history.
  const choiceOne = await app.inject({
    method: 'POST',
    url: '/api/visual-novel/choice',
    headers: { cookie },
    payload: { sceneId: 'ch-01-open', choiceId: 'ask-elias' }
  });
  assert.equal(choiceOne.statusCode, 200);
  const choiceOneBody = choiceOne.json();
  assert.equal(choiceOneBody.next.id, 'ch-02-vote');
  assert.equal(choiceOneBody.run.currentScene, 'ch-02-vote');
  assert.equal(choiceOneBody.run.currentChapter, 2);
  assert.equal(choiceOneBody.run.version, 2);
  assert.equal(choiceOneBody.run.choices.length, 1);
  assert.equal(choiceOneBody.run.flags['elias-trust'], true);

  // Chapter 2 vote option 1 writes/upserts G-2029-047 and ends the run.
  const voteOne = await app.inject({
    method: 'POST',
    url: '/api/visual-novel/choice',
    headers: { cookie },
    payload: { sceneId: 'ch-02-vote', choiceId: 'vote-1' }
  });
  assert.equal(voteOne.statusCode, 200);
  const voteOneBody = voteOne.json();
  assert.equal(voteOneBody.vote.proposalId, 'G-2029-047');
  assert.equal(voteOneBody.vote.optionId, 1);
  assert.equal(voteOneBody.next.id, 'ch-02-result-1');
  assert.equal(voteOneBody.ending.chapter, 2);
  assert.equal(voteOneBody.run.ending, 2);
  assert.equal(voteOneBody.run.currentScene, 'ch-02-result-1');

  const voteRowOne = await pool.query(
    'SELECT option_id FROM governance_votes WHERE proposal_id = $1 AND user_id = $2',
    ['G-2029-047', user.id]
  );
  assert.equal(voteRowOne.rowCount, 1);
  assert.equal(voteRowOne.rows[0].option_id, 1);

  // Restart deletes the run; a new read starts a fresh version-1 run.
  const restart = await app.inject({ method: 'POST', url: '/api/visual-novel/restart', headers: { cookie } });
  assert.equal(restart.statusCode, 200);
  assert.equal(restart.json().success, true);
  assert.equal(restart.json().run, null);

  const stateThree = await app.inject({ method: 'GET', url: '/api/visual-novel/state', headers: { cookie } });
  assert.equal(stateThree.json().run.version, 1);
  assert.equal(stateThree.json().run.currentScene, 'ch-01-open');

  // Invalid scene/choice is a 400 on a fresh run.
  const invalidScene = await app.inject({
    method: 'POST',
    url: '/api/visual-novel/choice',
    headers: { cookie },
    payload: { sceneId: 'no-such-scene', choiceId: 'ask-elias' }
  });
  assert.equal(invalidScene.statusCode, 400);
  assert.equal(invalidScene.json().code, 'VALIDATION_ERROR');

  const invalidChoice = await app.inject({
    method: 'POST',
    url: '/api/visual-novel/choice',
    headers: { cookie },
    payload: { sceneId: 'ch-01-open', choiceId: 'no-such-choice' }
  });
  assert.equal(invalidChoice.statusCode, 400);

  // Second run: vote option 2 upserts the same vote row (no duplicate).
  const choiceTwo = await app.inject({
    method: 'POST',
    url: '/api/visual-novel/choice',
    headers: { cookie },
    payload: { sceneId: 'ch-01-open', choiceId: 'inspect-leak' }
  });
  assert.equal(choiceTwo.statusCode, 200);
  assert.equal(choiceTwo.json().next.id, 'ch-02-vote');

  const voteTwo = await app.inject({
    method: 'POST',
    url: '/api/visual-novel/choice',
    headers: { cookie },
    payload: { sceneId: 'ch-02-vote', choiceId: 'vote-2' }
  });
  assert.equal(voteTwo.statusCode, 200);
  assert.equal(voteTwo.json().vote.optionId, 2);
  assert.equal(voteTwo.json().ending.chapter, 2);

  const voteRowTwo = await pool.query(
    `SELECT option_id, COUNT(*)::int AS count
     FROM governance_votes
     WHERE proposal_id = $1 AND user_id = $2
     GROUP BY option_id`,
    ['G-2029-047', user.id]
  );
  assert.equal(voteRowTwo.rowCount, 1);
  assert.equal(voteRowTwo.rows[0].option_id, 2);
  assert.equal(Number(voteRowTwo.rows[0].count), 1);
});

test('content loader rejects broken scene graphs', () => {
  assert.throws(
    () => loadVnContent({ root: brokenRoot }),
    (error) => {
      assert(error instanceof VnContentError);
      assert(
        error.errors.some((message) => message.includes('missing target scene missing-scene')),
        `unexpected errors: ${error.errors.join('; ')}`
      );
      return true;
    }
  );

  const broken = validateVnContent({
    ...content,
    scenes: content.scenes.map((scene) => scene.id === 'ch-01-open'
      ? {
          ...scene,
          choices: scene.choices.map((choice) => choice.id === 'ask-elias'
            ? { ...choice, next: 'missing-scene' }
            : choice),
          resolvedChoices: scene.resolvedChoices.map((choice) => choice.id === 'ask-elias'
            ? { ...choice, next: 'missing-scene' }
            : choice)
        }
      : scene)
  });
  assert.equal(broken.valid, false);
  assert(broken.errors.some((message) => message.includes('missing target scene missing-scene')));
});

test('real visual novel content (when authored) loads and validates', (t) => {
  const realManifest = path.join(repoRoot, 'content/visual-novel/manifest.json');
  if (!fs.existsSync(realManifest)) return t.skip('content/visual-novel/manifest.json not present');

  const realContent = loadVnContent({ root: path.dirname(realManifest) });
  assert.equal(realContent.validation.valid, true, realContent.validation.errors.join('; '));
  assert(
    realContent.scenes.some((scene) => scene.chapter === 1 && scene.codeBeat === 'chapter1_framepool'),
    'real content is missing chapter 1 codeBeat chapter1_framepool'
  );
  assert(
    realContent.scenes.some((scene) => scene.chapter === 2
      && scene.vote?.proposalId === 'G-2029-047'
      && scene.vote.options.some((option) => option.id === 1)
      && scene.vote.options.some((option) => option.id === 2)),
    'real content is missing chapter 2 G-2029-047 options 1/2'
  );
});

test('static /visual-novel/ serves the shell', async (t) => {
  const response = await app.inject({ method: 'GET', url: '/visual-novel/' });
  assert.equal(response.statusCode, 200);
  assert.match(response.headers['content-type'] || '', /text\/html/);
});