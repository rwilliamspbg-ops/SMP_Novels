'use strict';

/**
 * Visual Novel HTTP API (Fastify plugin).
 *
 * Public read endpoint plus authenticated run endpoints:
 *   GET  /api/visual-novel/content   manifest + scenes (read-only)
 *   GET  /api/visual-novel/state     current run, creating one on first read
 *   POST /api/visual-novel/choice    record a choice and advance/run to an ending
 *   POST /api/visual-novel/restart   delete the reader's active run
 *
 * Choice body: { sceneId, choiceId | choiceIndex, voteOption? }
 * `voteOption` is optional when the content choice already carries one; it is
 * accepted for clients that resolve the vote control separately.
 */

const { HttpError } = require('../database');
const { getVnState, recordVnChoice, restartVnRun } = require('./service');

function unauthorized() {
  return async (request) => {
    if (!request.user) throw new HttpError(401, 'Authentication required');
  };
}

function serializeContent(content) {
  return {
    manifest: content.manifest,
    scenes: content.scenes,
    scenesById: content.scenes.reduce((index, scene) => {
      index[scene.id] = scene;
      return index;
    }, {}),
    chapters: content.chapters,
    startScene: content.startScene,
    version: content.manifest.version || content.manifest.schemaVersion || '1.0.0',
    warnings: content.validation?.warnings || []
  };
}

module.exports = async function vnRoutes(app, options = {}) {
  const content = options.content || null;
  const requireUser = options.requireUser || unauthorized();

  app.get('/api/visual-novel/content', async () => {
    if (!content) {
      throw new HttpError(503, 'Visual novel content is not available');
    }
    return serializeContent(content);
  });

  app.get('/api/visual-novel/state', { preHandler: requireUser }, async (request) => {
    if (!content) throw new HttpError(503, 'Visual novel content is not available');

    const { run, scene, ending, started } = await getVnState(request.user.id, content);
    return {
      run,
      scene,
      currentScene: run.currentScene,
      chapter: run.currentChapter,
      choices: scene ? scene.choices : [],
      options: scene ? scene.choices : [],
      ending,
      next: null,
      started
    };
  });

  app.post('/api/visual-novel/choice', { preHandler: requireUser }, async (request) => {
    if (!content) throw new HttpError(503, 'Visual novel content is not available');

    const result = await recordVnChoice(request.user.id, request.body || {}, content);
    return {
      success: true,
      run: result.run,
      scene: result.scene,
      next: result.next,
      ending: result.ending,
      vote: result.vote,
      chapter: result.run.currentChapter
    };
  });

  app.post('/api/visual-novel/restart', { preHandler: requireUser }, async (request) => {
    const result = await restartVnRun(request.user.id);
    return {
      success: true,
      run: null,
      deleted: result.deleted
    };
  });
};

module.exports.unauthorized = unauthorized;