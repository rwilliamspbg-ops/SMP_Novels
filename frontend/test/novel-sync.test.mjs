import test from 'node:test';
import assert from 'node:assert/strict';

import {
  fetchServerRun,
  pushServerRun,
  resolveRun,
  RUN_ENDPOINT
} from '../novel/src/novel/sync.js';

function jsonResponse(status, payload) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => payload
  };
}

function mockFetch(handler) {
  return async (url, options = {}) => {
    assert.equal(url, RUN_ENDPOINT);
    return handler(options);
  };
}

const run = (updatedAt, currentEntry = 'prologue') => ({
  version: 1,
  novelId: 'the-brass-protocol',
  updatedAt,
  currentEntry,
  path: [currentEntry],
  flags: {},
  votes: {},
  codeBeats: {},
  ending: null,
  log: []
});

test('resolveRun picks the newer side and handles missing state', () => {
  const local = run('2026-12-24T10:00:00.000Z');
  const server = run('2026-12-24T09:00:00.000Z');

  assert.equal(resolveRun({ localRun: local, localSavedAt: '2026-12-24T10:00:00.000Z', serverRun: server, serverUpdatedAt: '2026-12-24T09:00:00.000Z' }).action, 'local-newer');
  assert.equal(resolveRun({ localRun: local, localSavedAt: '2026-12-24T09:00:00.000Z', serverRun: server, serverUpdatedAt: '2026-12-24T10:00:00.000Z' }).action, 'server-newer');
  assert.equal(resolveRun({ localRun: local, localSavedAt: '2026-12-24T10:00:00.000Z', serverRun: server, serverUpdatedAt: '2026-12-24T10:00:00.000Z' }).action, 'in-sync');
  assert.equal(resolveRun({ localRun: null, localSavedAt: null, serverRun: server, serverUpdatedAt: '2026-12-24T10:00:00.000Z' }).action, 'server-only');
  assert.equal(resolveRun({ localRun: local, localSavedAt: '2026-12-24T10:00:00.000Z', serverRun: null, serverUpdatedAt: null }).action, 'local-only');
  assert.equal(resolveRun({ localRun: null, localSavedAt: null, serverRun: null, serverUpdatedAt: null }).action, 'empty');
});

test('fetchServerRun surfaces signed-out and HTTP failures', async () => {
  const signedOut = await fetchServerRun(mockFetch(() => jsonResponse(401, {})));
  assert.equal(signedOut.signedOut, true);

  await assert.rejects(
    () => fetchServerRun(mockFetch(() => jsonResponse(503, {}))),
    /failed: 503/
  );
});

test('pushServerRun sends the run and returns server metadata', async () => {
  const body = JSON.stringify({ run: run('2026-12-24T10:00:00.000Z') });
  let captured;
  const fetchImpl = mockFetch((options) => {
    captured = options;
    return jsonResponse(200, { run: run('2026-12-24T10:00:00.000Z'), updatedAt: '2026-12-24T10:00:01.000Z', conflict: false });
  });

  const result = await pushServerRun(run('2026-12-24T10:00:00.000Z'), fetchImpl);
  assert.equal(captured.method, 'PUT');
  assert.equal(captured.credentials, 'same-origin');
  assert.equal(JSON.parse(captured.body).run.currentEntry, 'prologue');
  assert.equal(result.updatedAt, '2026-12-24T10:00:01.000Z');
  assert.equal(result.conflict, false);
});

test('pushServerRun reports conflicts and signed-out state', async () => {
  const conflict = await pushServerRun(run('2026-12-24T10:00:00.000Z'), mockFetch(() => jsonResponse(200, {
    run: run('2026-12-24T11:00:00.000Z'),
    updatedAt: '2026-12-24T11:00:00.000Z',
    conflict: true
  })));
  assert.equal(conflict.conflict, true);

  const signedOut = await pushServerRun(run('2026-12-24T10:00:00.000Z'), mockFetch(() => jsonResponse(401, {})));
  assert.equal(signedOut.signedOut, true);
});