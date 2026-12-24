'use strict';

/**
 * Persisted /novel/ runs.
 *
 * One row per reader in `novel_runs` (a separate table from `vn_runs`, which
 * keeps the visual-novel pilot's columnar shape). The run is the same versioned
 * JSON the client already keeps in localStorage, so the server is a sync target
 * rather than a second save model.
 *
 * Writes are last-write-wins by the run's own `updatedAt`: an older payload
 * cannot clobber a newer server state. The response flags that conflict so the
 * client can reload instead of looping.
 */

const { HttpError, pool } = require('../database');

const MAX_RUN_BYTES = 256 * 1024;

function validateRun(run) {
  if (!run || typeof run !== 'object' || Array.isArray(run)) {
    throw new HttpError(400, 'Run must be an object.');
  }
  if (run.version !== 1) throw new HttpError(400, 'Unsupported run version.');
  if (typeof run.currentEntry !== 'string' || !run.currentEntry) {
    throw new HttpError(400, 'Run.currentEntry is required.');
  }
  if (!Array.isArray(run.path) || run.path.some((entry) => typeof entry !== 'string')) {
    throw new HttpError(400, 'Run.path must be an array of scene ids.');
  }
  if (run.ending != null && typeof run.ending !== 'string') {
    throw new HttpError(400, 'Run.ending must be a string or null.');
  }
  if (typeof run.updatedAt !== 'string' || Number.isNaN(Date.parse(run.updatedAt))) {
    throw new HttpError(400, 'Run.updatedAt must be an ISO timestamp.');
  }
  if (run.novelId != null && typeof run.novelId !== 'string') {
    throw new HttpError(400, 'Run.novelId must be a string when present.');
  }

  const bytes = Buffer.byteLength(JSON.stringify(run), 'utf8');
  if (bytes > MAX_RUN_BYTES) throw new HttpError(413, 'Run is too large.');
  return run;
}

function mapRow(row) {
  return {
    run: row.run,
    updatedAt: new Date(row.updated_at).toISOString()
  };
}

async function getNovelRun(userId) {
  if (!userId) throw new HttpError(400, 'userId is required.');
  const result = await pool.query(
    'SELECT run, updated_at FROM novel_runs WHERE user_id = $1',
    [userId]
  );
  return result.rows[0] ? mapRow(result.rows[0]) : null;
}

async function saveNovelRun(userId, run) {
  if (!userId) throw new HttpError(400, 'userId is required.');
  const normalized = validateRun(run);

  const result = await pool.query(
    `INSERT INTO novel_runs (user_id, run)
     VALUES ($1, $2::jsonb)
     ON CONFLICT (user_id) DO UPDATE
       SET run = EXCLUDED.run, updated_at = NOW()
       WHERE (novel_runs.run->>'updatedAt') IS NULL
          OR (novel_runs.run->>'updatedAt') < EXCLUDED.run->>'updatedAt'
     RETURNING run, updated_at`,
    [userId, JSON.stringify(normalized)]
  );

  if (result.rows[0]) return { ...mapRow(result.rows[0]), conflict: false };

  // The client's payload was older than the stored run. Return the stored one
  // so the client can reconcile instead of overwriting it.
  const current = await getNovelRun(userId);
  return { ...current, conflict: true };
}

async function deleteNovelRun(userId) {
  if (!userId) throw new HttpError(400, 'userId is required.');
  const result = await pool.query('DELETE FROM novel_runs WHERE user_id = $1', [userId]);
  return { deleted: result.rowCount > 0 };
}

module.exports = { deleteNovelRun, getNovelRun, saveNovelRun };