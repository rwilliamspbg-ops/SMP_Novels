'use strict';

/**
 * /api/novel/run — authenticated read/write for the unified novel run.
 *
 *   GET  /api/novel/run   current stored run (or { run: null })
 *   PUT  /api/novel/run   { run } — last-write-wins by run.updatedAt
 *   DELETE /api/novel/run clear the stored run (restart / sign-out cleanup)
 *
 * The client keeps localStorage as the offline fallback and calls these when a
 * session exists. All endpoints require a session; there is no anonymous
 * server-side state.
 */

const { HttpError } = require('../database');
const { deleteNovelRun, getNovelRun, saveNovelRun } = require('./service');

function unauthorized() {
  return async (request) => {
    if (!request.user) throw new HttpError(401, 'Authentication required');
  };
}

module.exports = async function novelRoutes(app, options = {}) {
  const requireUser = options.requireUser || unauthorized();

  app.get('/api/novel/run', { preHandler: requireUser }, async (request) => {
    const state = await getNovelRun(request.user.id);
    return state ? { run: state.run, updatedAt: state.updatedAt } : { run: null };
  });

  app.put('/api/novel/run', { preHandler: requireUser }, async (request) => {
    const body = request.body || {};
    if (!body.run || typeof body.run !== 'object') {
      throw new HttpError(400, 'Body.run is required.');
    }
    const result = await saveNovelRun(request.user.id, body.run);
    return {
      run: result.run,
      updatedAt: result.updatedAt,
      conflict: Boolean(result.conflict)
    };
  });

  app.delete('/api/novel/run', { preHandler: requireUser }, async (request) => {
    return deleteNovelRun(request.user.id);
  });
};