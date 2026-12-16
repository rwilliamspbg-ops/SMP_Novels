'use strict';

/**
 * Visual Novel run service.
 *
 * One active run per reader, persisted in `vn_runs`. Every mutation runs in a
 * transaction with parameterized SQL and locks the run row (`FOR UPDATE`) so
 * concurrent choice submissions cannot overwrite each other. Governance votes
 * for G-2029-047 (and any other proposal carried by content) are upserted per
 * reader; the vote remains a diagnostic, not a global consensus engine.
 */

const { HttpError, pool, withTransaction } = require('../database');

function endingInfoFor(scene) {
  if (!scene) return null;
  if (scene.endingInfo) return scene.endingInfo;
  const raw = scene.ending;
  if (raw === true || raw === 'true') {
    return {
      id: `${scene.id}-ending`,
      chapter: scene.chapter,
      title: scene.title || 'Ending',
      text: scene.text || ''
    };
  }
  if (Number.isInteger(raw) && raw > 0) {
    return {
      id: `${scene.id}-ending`,
      chapter: raw,
      title: scene.title || 'Ending',
      text: scene.text || ''
    };
  }
  if (raw && typeof raw === 'object') return raw;
  return null;
}

function mapRun(row) {
  if (!row) return null;
  return {
    id: row.user_id,
    runId: row.user_id,
    userId: row.user_id,
    currentChapter: row.current_chapter,
    currentScene: row.current_scene,
    choices: Array.isArray(row.choices) ? row.choices : [],
    flags: row.flags && typeof row.flags === 'object' ? row.flags : {},
    ending: row.ending,
    version: row.version,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}

async function getVnRun(userId) {
  if (!userId) throw new HttpError(400, 'userId is required');
  const result = await pool.query('SELECT * FROM vn_runs WHERE user_id = $1', [userId]);
  return mapRun(result.rows[0]) || null;
}

function startVnRun(userId, content) {
  if (!userId) return Promise.reject(new HttpError(400, 'userId is required'));
  const startScene = content?.startScene || 'ch-01-open';
  const startSceneRow = content?.scenes?.find((scene) => scene.id === startScene);
  const startChapter = startSceneRow?.chapter || 1;

  return withTransaction(async (client) => {
    const inserted = await client.query(
      `INSERT INTO vn_runs
         (user_id, current_chapter, current_scene, choices, flags, ending, version)
       VALUES ($1, $2, $3, '[]'::jsonb, '{}'::jsonb, NULL, 1)
       ON CONFLICT (user_id) DO NOTHING
       RETURNING *`,
      [userId, startChapter, startScene]
    );

    if (inserted.rows[0]) return { created: true, run: mapRun(inserted.rows[0]) };

    const existing = await client.query('SELECT * FROM vn_runs WHERE user_id = $1', [userId]);
    return { created: false, run: mapRun(existing.rows[0]) };
  });
}

function mergeFlags(existing, added) {
  const merged = existing && typeof existing === 'object' ? { ...existing } : {};
  for (const flag of added) {
    if (typeof flag === 'string') merged[flag] = true;
    else if (flag && typeof flag === 'object') {
      const key = flag.id ?? flag.key ?? flag.flag;
      if (key) merged[String(key)] = flag.value ?? true;
    }
  }
  return merged;
}

function resolveChoice(scene, reference) {
  if (reference === undefined || reference === null) return null;

  const choices = scene.resolvedChoices || scene.choices;
  const asString = String(reference);
  const byId = choices.find((choice) => choice.id === asString);
  if (byId) return byId;

  if (Number.isInteger(reference) && reference >= 0 && reference < choices.length) {
    return choices[reference];
  }
  if (/^\d+$/.test(asString)) {
    const index = Number(asString);
    if (index >= 0 && index < choices.length) return choices[index];
  }
  return null;
}

/**
 * Record a choice for the reader's active run.
 *
 * Expected input: { sceneId, choiceId (or 0-based choiceIndex), voteOption? }.
 * The content graph is authoritative: the requested scene must be the run's
 * current scene, the choice must exist, and vote options must belong to the
 * scene's vote.
 */
function recordVnChoice(userId, input, content) {
  if (!userId) return Promise.reject(new HttpError(400, 'userId is required'));
  if (!content || !Array.isArray(content.scenes)) {
    return Promise.reject(new HttpError(503, 'Visual novel content is not available'));
  }

  const sceneId = input?.sceneId ?? input?.scene;
  if (typeof sceneId !== 'string' || !sceneId) {
    return Promise.reject(new HttpError(400, 'sceneId is required'));
  }
  const choiceReference = input?.choiceId ?? input?.choice ?? input?.choiceIndex;
  if (choiceReference === undefined || choiceReference === null) {
    return Promise.reject(new HttpError(400, 'choiceId is required'));
  }

  return withTransaction(async (client) => {
    const current = await client.query(
      'SELECT * FROM vn_runs WHERE user_id = $1 FOR UPDATE',
      [userId]
    );
    const runRow = current.rows[0];

    if (!runRow) throw new HttpError(409, 'No active visual novel run; start a run first');
    if (runRow.ending !== null) throw new HttpError(409, 'Run already ended; restart to play again');

    const scene = content.scenes.find((candidate) => candidate.id === sceneId);
    if (!scene) throw new HttpError(400, `Unknown scene: ${sceneId}`);
    if (scene.id !== runRow.current_scene) {
      throw new HttpError(
        409,
        `Scene mismatch: expected ${runRow.current_scene}, received ${scene.id}`
      );
    }

    const choice = resolveChoice(scene, choiceReference);
    if (!choice) throw new HttpError(400, `Unknown choice for scene ${scene.id}: ${String(choiceReference)}`);
    if (choice.link && !choice.next && !choice.ending) {
      throw new HttpError(409, 'This choice is a client-side link and does not advance the run');
    }

    const choices = Array.isArray(runRow.choices) ? [...runRow.choices] : [];
    const flags = mergeFlags(
      runRow.flags && typeof runRow.flags === 'object' ? runRow.flags : {},
      choice.flags
    );
    choices.push({
      sceneId: scene.id,
      choiceId: choice.id,
      choiceIndex: choice.index,
      voteOption: choice.voteOption,
      at: new Date().toISOString()
    });

    let displayScene = scene;
    let activeScene = scene;
    let next = null;
    let ending = null;
    let endingChapter = null;

    if (choice.ending) {
      ending = choice.ending;
      endingChapter = ending.chapter || scene.chapter;
      displayScene = { ...scene, ending };
    } else if (choice.next) {
      const target = content.scenes.find((candidate) => candidate.id === choice.next);
      if (!target) throw new HttpError(500, `Content error: target scene ${choice.next} does not exist`);
      const targetEnding = endingInfoFor(target);
      if (targetEnding) {
        ending = targetEnding;
        endingChapter = targetEnding.chapter || target.chapter;
        activeScene = target;
        displayScene = target;
        next = target;
      } else {
        next = target;
        activeScene = target;
        displayScene = target;
      }
    }

    let vote = null;
    const voteOption = choice.voteOption !== null
      ? choice.voteOption
      : (input.voteOption !== undefined && input.voteOption !== null ? Number(input.voteOption) : null);

    if (voteOption !== null) {
      if (!Number.isInteger(voteOption) || voteOption < 1) {
        throw new HttpError(400, 'voteOption must be a positive integer');
      }
      const proposalId = choice.proposalId || scene.voteInfo?.proposalId || scene.vote?.proposalId || 'G-2029-047';
      const options = (scene.voteInfo || scene.vote)?.options || [];
      if (options.length > 0 && !options.some((option) => option.id === voteOption)) {
        throw new HttpError(400, `Invalid vote option ${voteOption} for ${proposalId}`);
      }

      const voteRow = await client.query(
        `INSERT INTO governance_votes (proposal_id, user_id, option_id)
         VALUES ($1, $2, $3)
         ON CONFLICT (proposal_id, user_id)
         DO UPDATE SET option_id = EXCLUDED.option_id, voted_at = NOW()
         RETURNING option_id, voted_at`,
        [proposalId, userId, voteOption]
      );

      const tally = await client.query(
        `SELECT option_id, COUNT(*)::int AS count
         FROM governance_votes
         WHERE proposal_id = $1
         GROUP BY option_id
         ORDER BY option_id`,
        [proposalId]
      );

      vote = {
        proposalId,
        optionId: voteRow.rows[0].option_id,
        votedAt: voteRow.rows[0].voted_at,
        tally: tally.rows.map((row) => ({ optionId: row.option_id, count: row.count }))
      };
    }

    const updated = await client.query(
      `UPDATE vn_runs
       SET current_chapter = $2,
           current_scene = $3,
           choices = $4::jsonb,
           flags = $5::jsonb,
           ending = $6,
           version = version + 1,
           updated_at = NOW()
       WHERE user_id = $1
       RETURNING *`,
      [
        userId,
        activeScene.chapter,
        activeScene.id,
        JSON.stringify(choices),
        JSON.stringify(flags),
        endingChapter
      ]
    );

    return {
      run: mapRun(updated.rows[0]),
      scene: displayScene,
      next,
      ending,
      vote
    };
  });
}

function restartVnRun(userId) {
  if (!userId) return Promise.reject(new HttpError(400, 'userId is required'));
  return withTransaction(async (client) => {
    const deleted = await client.query('DELETE FROM vn_runs WHERE user_id = $1', [userId]);
    return { deleted: deleted.rowCount > 0, run: null };
  });
}

/** Current run plus the scene/ending the client should render, creating a run on first read. */
async function getVnState(userId, content) {
  let run = await getVnRun(userId);
  let started = false;
  if (!run) {
    const startedRun = await startVnRun(userId, content);
    run = startedRun.run;
    started = startedRun.created;
  }

  const scene = content.scenes.find((candidate) => candidate.id === run.currentScene) || null;
  const endingScene = run.ending !== null && run.ending !== undefined
    ? content.scenes.find((candidate) => candidate.chapter === run.ending && endingInfoFor(candidate)) || null
    : null;
  const ending = endingScene ? endingInfoFor(endingScene) : null;

  return { run, scene, ending, started };
}

module.exports = {
  getVnRun,
  startVnRun,
  recordVnChoice,
  restartVnRun,
  getVnState,
  mapRun
};