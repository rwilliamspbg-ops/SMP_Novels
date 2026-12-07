'use strict';

/**
 * Demo-account seeder for local demos.
 *
 * This script is deliberately separate from the application runtime: it never
 * runs during server boot, and it refuses to run in production unless someone
 * explicitly sets ALLOW_DEMO_SEED=true. The demo account is a normal reader
 * named `demo` with a password supplied by DEMO_PASSWORD. When DEMO_MODE=1 and
 * DEMO_PASSWORD is unset, a random password is generated and printed once so a
 * demo can be run without committing a credential.
 */

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const DEMO_USERNAME = 'demo';
const MIN_PASSWORD_LENGTH = 10;
const MAX_PASSWORD_LENGTH = 128;

const TRUE_VALUES = new Set(['1', 'true', 'yes', 'on']);

function isTruthy(value) {
  return TRUE_VALUES.has(String(value ?? '').toLowerCase());
}

/**
 * Resolve the demo password without touching the database.
 *
 * Returns { password, generated }. Throws when no password is available and
 * demo mode is off, or when the supplied password is outside the application's
 * length bounds.
 */
function resolveDemoPassword({
  demoMode = false,
  demoPassword = '',
  random = crypto.randomBytes
} = {}) {
  const provided = String(demoPassword ?? '').trim();

  if (provided) {
    if (provided.length < MIN_PASSWORD_LENGTH || provided.length > MAX_PASSWORD_LENGTH) {
      throw new Error(
        `DEMO_PASSWORD must be ${MIN_PASSWORD_LENGTH}-${MAX_PASSWORD_LENGTH} characters`
      );
    }
    return { password: provided, generated: false };
  }

  if (!isTruthy(demoMode)) {
    throw new Error(
      'DEMO_PASSWORD is required, or set DEMO_MODE=1 to generate a demo-only password (printed once).'
    );
  }

  // 24 random bytes => 32 base64url characters, comfortably inside the bounds.
  return { password: random(24).toString('base64url'), generated: true };
}

/**
 * Refuse to mutate a production database with a demo account unless the caller
 * has explicitly acknowledged the risk.
 */
function assertDemoSeedAllowed({
  nodeEnv = process.env.NODE_ENV,
  allowDemoSeed = process.env.ALLOW_DEMO_SEED
} = {}) {
  if (String(nodeEnv ?? '').toLowerCase() === 'production' && !isTruthy(allowDemoSeed)) {
    throw new Error(
      'Refusing to seed a demo account in NODE_ENV=production. This script is demo-only; ' +
        'set ALLOW_DEMO_SEED=true only if you explicitly accept the risk.'
    );
  }
}

/** Load KEY=VALUE lines from a file without overriding existing environment variables. */
function loadEnvFile(file) {
  if (!file || !fs.existsSync(file)) return 0;
  let loaded = 0;
  const text = fs.readFileSync(file, 'utf8');
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const match = /^(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/.exec(line);
    if (!match) continue;
    const key = match[1];
    // Count every recognized assignment, including ones already present in the
    // environment; the file must never override an existing value.
    loaded += 1;
    if (process.env[key] !== undefined) continue;
    let value = match[2].trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    process.env[key] = value;
  }
  return loaded;
}

/**
 * Create (or update) the demo reader.
 *
 * @param {object} options
 * @param {string} options.password plaintext password; required by the caller
 * @param {string} [options.username] defaults to `demo`
 * @param {boolean} [options.resetProgress] delete the demo's progress/votes too
 * @param {object} [options.db] injected database layer (tests)
 */
async function seedDemo({
  password,
  username = DEMO_USERNAME,
  resetProgress = false,
  db = require('./database')
} = {}) {
  if (typeof password !== 'string' || password.length < MIN_PASSWORD_LENGTH) {
    throw new Error(`A demo password of at least ${MIN_PASSWORD_LENGTH} characters is required`);
  }

  const {
    initializeSchema,
    getUserByUsername,
    createUser,
    hashPassword,
    pool,
    withTransaction
  } = db;

  await initializeSchema();

  const existing = await getUserByUsername(username);
  const passwordHash = hashPassword(password);
  let created = false;

  if (existing) {
    const updated = await pool.query(
      `UPDATE users SET password_hash = $1 WHERE id = $2 RETURNING id, username, role`,
      [passwordHash, existing.id]
    );
    if (!updated.rows[0]) throw new Error(`Demo account ${username} disappeared during seeding`);
    if (resetProgress) {
      await withTransaction(async (client) => {
        await client.query('DELETE FROM governance_votes WHERE user_id = $1', [existing.id]);
        await client.query('DELETE FROM readers_progress WHERE user_id = $1', [existing.id]);
      });
    }
    return { username: updated.rows[0].username, userId: updated.rows[0].id, created: false, resetProgress };
  }

  const user = await createUser({ username, password, role: 'reader' });
  created = true;
  return { username: user.username, userId: user.id, created, resetProgress: false };
}

module.exports = {
  DEMO_USERNAME,
  MIN_PASSWORD_LENGTH,
  MAX_PASSWORD_LENGTH,
  assertDemoSeedAllowed,
  isTruthy,
  loadEnvFile,
  resolveDemoPassword,
  seedDemo
};