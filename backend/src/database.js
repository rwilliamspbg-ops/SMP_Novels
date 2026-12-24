const { Pool } = require('pg');
const crypto = require('crypto');
require('dotenv').config();

const { getNarrativeChapter } = require('./narrative-loader');
const { ensureRateLimitTable } = require('./rate-limit-store');

const pool = new Pool({
  host: process.env.DB_HOST || 'localhost',
  port: parseInt(process.env.DB_PORT || '5432', 10),
  database: process.env.DB_NAME || 'interactive_novel',
  user: process.env.DB_USER || 'postgres',
  password: process.env.DB_PASSWORD || 'postgres',
  max: 20,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 5000,
});

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

const getClient = () => pool.connect();

async function withTransaction(fn) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

function mapProgress(row) {
  if (!row) return null;
  const decisions = row.decisions_made && typeof row.decisions_made === 'object'
    ? row.decisions_made
    : (row.decisions_made ? JSON.parse(row.decisions_made) : {});
  const branch = Array.isArray(row.branch_selections)
    ? row.branch_selections
    : (row.branch_selections ? JSON.parse(row.branch_selections) : []);

  return {
    userId: row.user_id,
    currentChapter: row.current_chapter,
    decisionsMade: decisions,
    branchSelections: branch,
    metrics: row.metrics || { throughput: 0, latency: 0, resilience: 0 },
    unlockedNodes: row.unlocked_nodes || ['prologue'],
    version: row.version || 1,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return `scrypt:${salt}:${hash}`;
}

function verifyPassword(password, stored) {
  try {
    const [algo, salt, hash] = String(stored).split(':');
    if (algo !== 'scrypt' || !salt || !hash) return false;
    const derived = crypto.scryptSync(password, salt, 64);
    const expected = Buffer.from(hash, 'hex');
    return derived.length === expected.length && crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

// Used to equalize login timing for unknown usernames.
const DUMMY_HASH = hashPassword('timing-equalizer-not-a-real-password');

async function initializeSchema() {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    await client.query(`
      CREATE TABLE IF NOT EXISTS users (
        id TEXT PRIMARY KEY DEFAULT gen_random_uuid(),
        username TEXT UNIQUE NOT NULL CHECK (username ~ '^[A-Za-z0-9_.-]{3,32}$'),
        password_hash TEXT NOT NULL,
        role TEXT NOT NULL DEFAULT 'reader' CHECK (role IN ('reader', 'admin')),
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);

    await client.query(`
      CREATE TABLE IF NOT EXISTS sessions (
        token_hash TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        expires_at TIMESTAMPTZ NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);
    await client.query('CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id)');

    await client.query(`
      CREATE TABLE IF NOT EXISTS readers_progress (
        id SERIAL PRIMARY KEY,
        user_id TEXT NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
        current_chapter INTEGER NOT NULL DEFAULT 1,
        decisions_made JSONB NOT NULL DEFAULT '{}'::jsonb,
        branch_selections JSONB NOT NULL DEFAULT '[]'::jsonb,
        metrics JSONB NOT NULL DEFAULT '{"throughput": 0, "latency": 0, "resilience": 0}'::jsonb,
        unlocked_nodes TEXT[] NOT NULL DEFAULT ARRAY['prologue']::text[],
        version INTEGER NOT NULL DEFAULT 1,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);

    await client.query(`
      CREATE TABLE IF NOT EXISTS governance_votes (
        id BIGSERIAL PRIMARY KEY,
        proposal_id TEXT NOT NULL,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        option_id INTEGER NOT NULL CHECK (option_id > 0),
        voted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        UNIQUE (proposal_id, user_id)
      )
    `);
    await client.query('CREATE INDEX IF NOT EXISTS idx_votes_proposal ON governance_votes(proposal_id)');

    await client.query(`
      CREATE TABLE IF NOT EXISTS narrative_events (
        id BIGSERIAL PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        event_type TEXT NOT NULL,
        payload JSONB NOT NULL,
        occurred_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);
    await client.query('CREATE INDEX IF NOT EXISTS idx_events_user ON narrative_events(user_id)');
    await client.query('CREATE INDEX IF NOT EXISTS idx_events_type ON narrative_events(event_type)');

    await client.query(`
      CREATE TABLE IF NOT EXISTS vn_runs (
        user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
        current_chapter INTEGER NOT NULL DEFAULT 1,
        current_scene TEXT NOT NULL DEFAULT 'ch-01-open',
        choices JSONB NOT NULL DEFAULT '[]'::jsonb,
        flags JSONB NOT NULL DEFAULT '{}'::jsonb,
        ending INTEGER,
        version INTEGER NOT NULL DEFAULT 1,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);
    await client.query('CREATE INDEX IF NOT EXISTS idx_vn_runs_current_scene ON vn_runs(current_scene)');

    await client.query(`
      CREATE TABLE IF NOT EXISTS novel_runs (
        user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
        run JSONB NOT NULL,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);

    // Guard against silently using the old VARCHAR/TEXT[] progress schema.
    const existing = await client.query(
      "SELECT to_regclass('public.readers_progress') AS table_name"
    );
    if (existing.rows[0].table_name) {
      const cols = await client.query(
        "SELECT column_name FROM information_schema.columns WHERE table_name = 'readers_progress'"
      );
      if (!cols.rows.some((row) => row.column_name === 'version')) {
              throw new Error(
                'Incompatible readers_progress schema detected. Reset the development database ' +
                '(for Docker: docker compose down -v) or run a migration before starting.'
              );
            }
          }

          await ensureRateLimitTable(client);

          await client.query(`
            CREATE TABLE IF NOT EXISTS login_attempts (
              scope TEXT PRIMARY KEY,
              failures INTEGER NOT NULL DEFAULT 0,
              first_failed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
              last_failed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
              locked_until TIMESTAMPTZ
            )
          `);
          await client.query(
            'CREATE INDEX IF NOT EXISTS idx_login_attempts_last_failed ON login_attempts(last_failed_at)'
          );
          await client.query(
            "DELETE FROM login_attempts WHERE last_failed_at < now() - interval '1 day'"
          );

          await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

async function getReaderProgress(userId) {
  if (!userId) throw new HttpError(400, 'userId is required');

  const inserted = await pool.query(
    `INSERT INTO readers_progress (user_id) VALUES ($1)
     ON CONFLICT (user_id) DO NOTHING
     RETURNING *`,
    [userId]
  );
  if (inserted.rows[0]) return mapProgress(inserted.rows[0]);

  const existing = await pool.query('SELECT * FROM readers_progress WHERE user_id = $1', [userId]);
  return mapProgress(existing.rows[0]);
}

async function makeChoice(userId, chapterId, choiceIndex) {
  if (!userId) throw new HttpError(400, 'userId is required');
  if (!Number.isInteger(chapterId) || chapterId < 1) throw new HttpError(400, 'Invalid chapterId');
  if (!Number.isInteger(choiceIndex) || choiceIndex < 0) throw new HttpError(400, 'Invalid choiceIndex');

  const chapter = getNarrativeChapter(chapterId);
  if (!chapter) throw new HttpError(404, 'Chapter not found');
  if (!chapter.choices[choiceIndex]) throw new HttpError(400, 'Invalid choiceIndex');

  return withTransaction(async (client) => {
    await client.query(
      `INSERT INTO readers_progress (user_id) VALUES ($1)
       ON CONFLICT (user_id) DO NOTHING`,
      [userId]
    );

    const current = await client.query(
      'SELECT * FROM readers_progress WHERE user_id = $1 FOR UPDATE',
      [userId]
    );
    const row = current.rows[0];

    if (row.current_chapter !== chapterId) {
      throw new HttpError(
        409,
        `Chapter mismatch: expected chapter ${row.current_chapter}, received ${chapterId}`
      );
    }

    const decisions = row.decisions_made && typeof row.decisions_made === 'object'
      ? { ...row.decisions_made }
      : {};
    decisions[String(chapterId)] = choiceIndex;

    const branchSelections = Array.isArray(row.branch_selections)
      ? [...row.branch_selections]
      : [];
    const nextChapter = chapter.choices[choiceIndex].nextChapter;
    if (nextChapter != null) branchSelections.push(nextChapter);

    const updated = await client.query(
      `UPDATE readers_progress
       SET current_chapter = $1,
           decisions_made = $2::jsonb,
           branch_selections = $3::jsonb,
           version = version + 1,
           updated_at = NOW()
       WHERE user_id = $4
       RETURNING *`,
      [nextChapter, JSON.stringify(decisions), JSON.stringify(branchSelections), userId]
    );

    await client.query(
      `INSERT INTO narrative_events (user_id, event_type, payload)
       VALUES ($1, 'PLAYER_MADE_CHOICE', $2::jsonb)`,
      [
        userId,
        JSON.stringify({
          chapter: chapterId,
          choiceIndex,
          choiceText: chapter.choices[choiceIndex].text,
          nextChapter: nextChapter ?? null
        })
      ]
    );

    const interactive = chapter.interactiveElement;
    if (interactive && interactive.type === 'governance_vote') {
      const optionId = chapter.choices[choiceIndex].optionId || choiceIndex + 1;
      await client.query(
        `INSERT INTO governance_votes (proposal_id, user_id, option_id)
         VALUES ($1, $2, $3)
         ON CONFLICT (proposal_id, user_id)
         DO UPDATE SET option_id = EXCLUDED.option_id, voted_at = NOW()`,
        [interactive.proposalId, userId, optionId]
      );
    }

    return {
      progress: mapProgress(updated.rows[0]),
      nextChapterId: nextChapter,
      chapter: nextChapter != null ? getNarrativeChapter(nextChapter) : null,
      decisionsMade: decisions
    };
  });
}

async function saveMetrics(userId, metrics) {
  if (!userId) throw new HttpError(400, 'userId is required');
  if (!metrics || typeof metrics !== 'object' || Array.isArray(metrics)) {
    throw new HttpError(400, 'Invalid metrics');
  }

  const clean = {};
  for (const [key, value] of Object.entries(metrics)) {
    if (typeof value === 'number' && Number.isFinite(value)) clean[key] = value;
  }
  if (Object.keys(clean).length === 0) throw new HttpError(400, 'Invalid metrics');

  const result = await pool.query(
    `UPDATE readers_progress
     SET metrics = $1::jsonb, updated_at = NOW()
     WHERE user_id = $2
     RETURNING *`,
    [JSON.stringify(clean), userId]
  );
  if (!result.rows[0]) throw new HttpError(404, 'Progress not found');
  return mapProgress(result.rows[0]);
}

async function updateMetricsWithTransaction(userId, metrics) {
  return saveMetrics(userId, metrics);
}

async function getTally(proposalId) {
  if (!proposalId) throw new HttpError(400, 'proposalId is required');
  const result = await pool.query(
    `SELECT option_id, COUNT(*)::int AS count
     FROM governance_votes
     WHERE proposal_id = $1
     GROUP BY option_id
     ORDER BY option_id`,
    [proposalId]
  );
  const options = result.rows.map((row) => ({ optionId: row.option_id, count: row.count }));
  return {
    proposalId,
    options,
    total: options.reduce((sum, option) => sum + option.count, 0)
  };
}

async function recordVote(proposalId, optionId, userId) {
  if (!proposalId) throw new HttpError(400, 'proposalId is required');
  if (!Number.isInteger(optionId) || optionId < 1) throw new HttpError(400, 'Invalid optionId');
  if (!userId) throw new HttpError(400, 'userId is required');

  await withTransaction(async (client) => {
    await client.query(
      `INSERT INTO governance_votes (proposal_id, user_id, option_id)
       VALUES ($1, $2, $3)
       ON CONFLICT (proposal_id, user_id)
       DO UPDATE SET option_id = EXCLUDED.option_id, voted_at = NOW()`,
      [proposalId, userId, optionId]
    );
  });

  return getTally(proposalId);
}

async function recordEvent(userId, eventType, payload) {
  const result = await pool.query(
    `INSERT INTO narrative_events (user_id, event_type, payload)
     VALUES ($1, $2, $3::jsonb)
     RETURNING *`,
    [userId, eventType, JSON.stringify(payload)]
  );
  return result.rows[0];
}

async function getEventHistory(userId, limit = 100) {
  const result = await pool.query(
    `SELECT id, event_type, payload, occurred_at
     FROM narrative_events
     WHERE user_id = $1
     ORDER BY occurred_at DESC
     LIMIT $2`,
    [userId, limit]
  );
  return result.rows;
}

async function createUser({ username, password, role = 'reader' }) {
  if (!username || !/^[A-Za-z0-9_.-]{3,32}$/.test(username)) {
    throw new HttpError(400, 'Username must be 3-32 characters: letters, numbers, . _ -');
  }
  if (!password || password.length < 10 || password.length > 128) {
    throw new HttpError(400, 'Password must be 10-128 characters');
  }
  if (!['reader', 'admin'].includes(role)) throw new HttpError(400, 'Invalid role');

  try {
    const result = await pool.query(
      `INSERT INTO users (username, password_hash, role)
       VALUES ($1, $2, $3)
       RETURNING id, username, role, created_at`,
      [username, hashPassword(password), role]
    );
    return result.rows[0];
  } catch (error) {
    if (error.code === '23505') throw new HttpError(409, 'Username already exists');
    throw error;
  }
}

async function getUserByUsername(username) {
  const result = await pool.query(
    'SELECT id, username, password_hash, role, created_at FROM users WHERE username = $1',
    [username]
  );
  return result.rows[0] || null;
}

async function createSession(userId) {
  const token = crypto.randomBytes(32).toString('base64url');
  const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
  await pool.query(
    'INSERT INTO sessions (token_hash, user_id, expires_at) VALUES ($1, $2, $3)',
    [tokenHash, userId, expiresAt]
  );
  return { token, expiresAt };
}

async function getUserByToken(token) {
  if (!token) return null;
  const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
  const result = await pool.query(
    `SELECT u.id, u.username, u.role, s.expires_at
     FROM sessions s
     JOIN users u ON u.id = s.user_id
     WHERE s.token_hash = $1 AND s.expires_at > NOW()`,
    [tokenHash]
  );
  return result.rows[0] || null;
}

async function deleteSession(token) {
  if (!token) return;
  const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
  await pool.query('DELETE FROM sessions WHERE token_hash = $1', [tokenHash]);
}

async function closePool() {
  await pool.end();
}

module.exports = {
  HttpError,
  pool,
  getClient,
  withTransaction,
  initializeSchema,
  getReaderProgress,
  makeChoice,
  saveMetrics,
  updateMetricsWithTransaction,
  getTally,
  recordVote,
  recordEvent,
  getEventHistory,
  createUser,
  getUserByUsername,
  verifyPassword,
  hashPassword,
    DUMMY_HASH,
    createSession,
  getUserByToken,
  deleteSession,
  closePool
};