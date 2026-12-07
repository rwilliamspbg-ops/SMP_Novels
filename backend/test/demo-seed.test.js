'use strict';

/**
 * Non-Database tests for the demo seeder: credential resolution, the
 * production guard, env loading, and create/update/reset logic with an
 * injected fake database layer.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const {
  DEMO_USERNAME,
  assertDemoSeedAllowed,
  loadEnvFile,
  resolveDemoPassword,
  seedDemo
} = require('../src/demoSeed');

const fixedRandom = (size) => Buffer.alloc(size, 7);

test('resolveDemoPassword requires DEMO_PASSWORD unless demo mode is on', () => {
  assert.throws(
    () => resolveDemoPassword({ demoMode: false }),
    /DEMO_PASSWORD is required/,
    'expected a clear error when no password is supplied'
  );
  assert.throws(
    () => resolveDemoPassword({ demoMode: '0' }),
    /DEMO_PASSWORD is required/
  );
});

test('resolveDemoPassword generates a demo-only password in demo mode', () => {
  const result = resolveDemoPassword({ demoMode: '1', random: fixedRandom });
  assert.equal(result.generated, true);
  assert.equal(result.password.length, 32);
  assert.equal(result.password, Buffer.alloc(24, 7).toString('base64url'));
});

test('resolveDemoPassword prefers an explicit password and enforces length bounds', () => {
  const result = resolveDemoPassword({ demoMode: true, demoPassword: '  correct-horse-battery  ' });
  assert.equal(result.password, 'correct-horse-battery');
  assert.equal(result.generated, false);

  assert.throws(() => resolveDemoPassword({ demoPassword: 'short' }), /10-128/);
  assert.throws(
    () => resolveDemoPassword({ demoPassword: 'x'.repeat(129) }),
    /10-128/
  );
});

test('the production guard requires an explicit opt-in', () => {
  assert.throws(
    () => assertDemoSeedAllowed({ nodeEnv: 'production' }),
    /Refusing to seed a demo account in NODE_ENV=production/
  );
  assert.doesNotThrow(() => assertDemoSeedAllowed({ nodeEnv: 'production', allowDemoSeed: 'true' }));
  assert.doesNotThrow(() => assertDemoSeedAllowed({ nodeEnv: 'development' }));
});

test('loadEnvFile parses values and never overrides existing variables', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ce-seed-env-'));
  const key = 'CE_SEED_TEST_VALUE';
  const previous = process.env[key];
  try {
    fs.writeFileSync(
      path.join(dir, '.env'),
      [
        '# comment',
        'export CE_SEED_TEST_VALUE=from-file',
        'CE_SEED_QUOTED="a b"',
        "CE_SEED_SINGLE='c d'",
        'NOT_A_ASSIGNMENT',
        ''
      ].join('\n')
    );
    process.env[key] = 'existing';
    assert.equal(loadEnvFile(path.join(dir, '.env')), 3);
    assert.equal(process.env[key], 'existing');
    delete process.env[key];
    loadEnvFile(path.join(dir, '.env'));
    assert.equal(process.env[key], 'from-file');
    assert.equal(process.env.CE_SEED_QUOTED, 'a b');
    assert.equal(process.env.CE_SEED_SINGLE, 'c d');
  } finally {
    if (previous === undefined) delete process.env[key];
    else process.env[key] = previous;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

function fakeDatabase(state) {
  const calls = { initialize: 0, create: 0, update: 0, reset: 0 };
  return {
    calls,
    initializeSchema: async () => {
      calls.initialize += 1;
    },
    getUserByUsername: async (username) => state.users.find((user) => user.username === username) || null,
    createUser: async ({ username, password }) => {
      calls.create += 1;
      const user = { id: `user-${state.users.length + 1}`, username, role: 'reader', password_hash: `scrypt$fake:${password}` };
      state.users.push(user);
      return user;
    },
    hashPassword: (password) => `scrypt$fake:${password}`,
    pool: {
      query: async (sql, params) => {
        if (sql.includes('UPDATE users')) {
          calls.update += 1;
          const user = state.users.find((entry) => entry.id === params[1]);
          user.password_hash = params[0];
          return { rows: [{ id: user.id, username: user.username, role: user.role }] };
        }
        throw new Error('unexpected pool.query in fake database');
      }
    },
    withTransaction: async (fn) => {
      calls.reset += 1;
      await fn({ query: async () => ({ rows: [] }) });
    }
  };
}

test('seedDemo creates the demo reader when it does not exist', async () => {
  const state = { users: [] };
  const db = fakeDatabase(state);
  const result = await seedDemo({ password: 'demo-password-123', db });

  assert.equal(result.created, true);
  assert.equal(result.username, DEMO_USERNAME);
  assert.equal(state.users.length, 1);
  assert.equal(state.users[0].password_hash, 'scrypt$fake:demo-password-123');
  assert.equal(db.calls.create, 1);
  assert.equal(db.calls.update, 0);
});

test('seedDemo updates the password and keeps the account idempotent', async () => {
  const state = {
    users: [{ id: 'user-1', username: DEMO_USERNAME, role: 'reader', password_hash: 'old' }]
  };
  const db = fakeDatabase(state);
  const first = await seedDemo({ password: 'demo-password-123', db });
  const second = await seedDemo({ password: 'demo-password-456', db });

  assert.equal(first.created, false);
  assert.equal(second.created, false);
  assert.equal(db.calls.create, 0);
  assert.equal(db.calls.update, 2);
  assert.equal(state.users[0].password_hash, 'scrypt$fake:demo-password-456');
});

test('seedDemo can reset progress and votes when asked', async () => {
  const state = {
    users: [{ id: 'user-1', username: DEMO_USERNAME, role: 'reader', password_hash: 'old' }]
  };
  const db = fakeDatabase(state);
  const result = await seedDemo({ password: 'demo-password-123', resetProgress: true, db });

  assert.equal(result.created, false);
  assert.equal(result.resetProgress, true);
  assert.equal(db.calls.reset, 1);
});

test('seedDemo rejects an invalid password before touching the database', async () => {
  const state = { users: [] };
  const db = fakeDatabase(state);
  await assert.rejects(() => seedDemo({ password: 'short', db }), /at least 10/);
  assert.equal(state.users.length, 0);
  assert.equal(db.calls.initialize, 0);
});