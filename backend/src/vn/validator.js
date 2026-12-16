'use strict';

/**
 * Structural validation for loaded visual novel content.
 *
 * Content scenes expose both the authored shape (choices/vote/ending) and
 * runtime-normalized copies (resolvedChoices/endingInfo/voteInfo). This
 * validator checks the normalized copies when present and falls back to the
 * authored values for simple scenes. Two passes: register every scene (so
 * forward choice targets resolve), then validate choice edges/votes and the
 * pilot contract. Unreachable scenes and loops are warnings.
 */

function endingFromRaw(scene) {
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

function choicesOf(scene) {
  if (!scene) return [];
  if (Array.isArray(scene.resolvedChoices)) return scene.resolvedChoices;
  return Array.isArray(scene.choices) ? scene.choices : [];
}

function voteOf(scene) {
  return scene.voteInfo || scene.vote || null;
}

function knownCodeBeats() {
  try {
    const { buildLessonCatalog } = require('../sandbox/lessons');
    return new Set(buildLessonCatalog().map((lesson) => lesson.id));
  } catch {
    return null;
  }
}

function validateVnContent(content, options = {}) {
  const errors = [];
  const warnings = [];
  const scenes = Array.isArray(content?.scenes) ? content.scenes : [];
  const scenesById = new Map();
  const knownBeats = options.knownCodeBeats || knownCodeBeats();

  const fail = (message) => errors.push(message);
  const warn = (message) => warnings.push(message);

  if (!content || typeof content !== 'object') {
    return { valid: false, errors: ['Content must be an object'], warnings };
  }
  if (!content.manifest || typeof content.manifest !== 'object') {
    fail('Manifest is missing');
  }
  if (typeof content.manifest?.title !== 'string' || !content.manifest.title.trim()) {
    fail('Manifest title is required');
  }
  if (typeof content.startScene !== 'string' || !content.startScene) {
    fail('Start scene is required');
  }

  // Pass 1: register scenes and check their basic shape.
  for (const scene of scenes) {
    if (!scene || typeof scene !== 'object') {
      fail('Every scene must be an object');
      continue;
    }
    if (typeof scene.id !== 'string' || !scene.id) {
      fail('A scene is missing a string id');
      continue;
    }
    if (scenesById.has(scene.id)) fail(`Duplicate scene id: ${scene.id}`);
    scenesById.set(scene.id, scene);

    if (!Number.isInteger(scene.chapter) || scene.chapter < 1) {
      fail(`Scene ${scene.id}: chapter must be a positive integer`);
    }
    if (typeof scene.text !== 'string' || !scene.text.trim()) {
      fail(`Scene ${scene.id}: text is required`);
    }

    const choices = choicesOf(scene);
    if (!Array.isArray(scene.resolvedChoices) && !Array.isArray(scene.choices)) {
      fail(`Scene ${scene.id}: choices must be an array`);
      continue;
    }
    if (choices.length === 0 && !endingFromRaw(scene)) {
      fail(`Scene ${scene.id} has no choices and is not an ending`);
    }
    if (choices.length > 8) {
      warn(`Scene ${scene.id} has ${choices.length} choices (prefer 2-4)`);
    }

    const vote = voteOf(scene);
    if (vote) {
      if (typeof vote.proposalId !== 'string' || !vote.proposalId) {
        fail(`Scene ${scene.id}: vote.proposalId is required`);
      }
      if (!Array.isArray(vote.options) || vote.options.length === 0) {
        fail(`Scene ${scene.id}: vote.options must be a non-empty array`);
      } else {
        const optionIds = vote.options.map((option) => option?.id);
        if (optionIds.some((id) => !Number.isInteger(id) || id < 1)) {
          fail(`Scene ${scene.id}: vote option ids must be positive integers`);
        }
        if (new Set(optionIds).size !== optionIds.length) {
          fail(`Scene ${scene.id}: duplicate vote option ids`);
        }
        if (vote.proposalId === 'G-2029-047' && optionIds.join(',') !== '1,2') {
          fail(`Scene ${scene.id}: G-2029-047 must expose options 1 and 2`);
        }
      }
      const voted = choices.some(
        (choice) => choice && choice.voteOption !== null && choice.voteOption !== undefined
      );
      if (!voted) warn(`Scene ${scene.id}: vote ${vote.proposalId} has no voting choices`);
    }

    if (scene.codeBeat && knownBeats && !knownBeats.has(scene.codeBeat)) {
      warn(`Scene ${scene.id}: unknown code beat ${scene.codeBeat}`);
    }
  }

  // Pass 2: choice ids/text/edges and vote options (scenesById is complete).
  for (const scene of scenes) {
    if (!scene || typeof scene !== 'object') continue;
    const choices = choicesOf(scene);
    if (!Array.isArray(choices)) continue;

    const vote = voteOf(scene);
    const choiceIds = new Set();
    for (const choice of choices) {
      if (!choice || typeof choice !== 'object') {
        fail(`Scene ${scene.id}: every choice must be an object`);
        continue;
      }
      if (typeof choice.id !== 'string' || !choice.id) {
        fail(`Scene ${scene.id}: a choice is missing an id`);
        continue;
      }
      if (choiceIds.has(choice.id)) fail(`Scene ${scene.id}: duplicate choice id ${choice.id}`);
      choiceIds.add(choice.id);

      if (typeof choice.text !== 'string' || !choice.text.trim()) {
        fail(`Scene ${scene.id} choice ${choice.id}: text is required`);
      }

      if (choice.ending) {
        // Terminal choice; no next resolution required.
      } else if (choice.link && !choice.next) {
        // Client-side link (e.g. "open Simulation"); not a scene transition.
      } else if (!choice.next) {
        fail(`Scene ${scene.id} choice ${choice.id}: next scene is required (or mark the choice ending)`);
      } else if (!scenesById.has(choice.next)) {
        fail(`Scene ${scene.id} choice ${choice.id}: missing target scene ${choice.next}`);
      }

      if (choice.voteOption !== null && choice.voteOption !== undefined) {
        if (!Number.isInteger(choice.voteOption) || choice.voteOption < 1) {
          fail(`Scene ${scene.id} choice ${choice.id}: voteOption must be a positive integer`);
        }
        if (!vote) {
          fail(`Scene ${scene.id} choice ${choice.id}: voteOption requires a scene vote`);
        } else if (!vote.options.some((option) => option.id === choice.voteOption)) {
          fail(
            `Scene ${scene.id} choice ${choice.id}: voteOption ${choice.voteOption} is not one of ` +
            vote.options.map((option) => option.id).join(', ')
          );
        }
      }
    }
  }

  if (content.startScene && !scenesById.has(content.startScene)) {
    fail(`Start scene does not exist: ${content.startScene}`);
  }

  // Pilot contract: chapter 1 carries the FramePool lesson; chapter 2 carries
  // the G-2029-047 quorum vote with options 1/2.
  if (!scenes.some((scene) => scene.chapter === 1 && scene.codeBeat === 'chapter1_framepool')) {
    fail('Chapter 1 must include a scene with codeBeat chapter1_framepool');
  }

  const hasChapter2Vote = scenes.some((scene) => {
    if (scene.chapter !== 2) return false;
    const vote = voteOf(scene);
    return Boolean(
      vote?.proposalId === 'G-2029-047'
        && vote.options.some((option) => option.id === 1)
        && vote.options.some((option) => option.id === 2)
    );
  });
  if (!hasChapter2Vote) {
    fail('Chapter 2 must include a G-2029-047 vote with options 1 and 2');
  }

  // Referential integrity of declared chapter lists.
  for (const chapter of content.chapters || []) {
    for (const sceneId of chapter.scenes || []) {
      if (!scenesById.has(sceneId)) {
        fail(`Chapter ${chapter.number}: references missing scene ${sceneId}`);
      }
    }
    if (chapter.startScene && !scenesById.has(chapter.startScene)) {
      fail(`Chapter ${chapter.number}: start scene ${chapter.startScene} does not exist`);
    }
  }

  // Reachability from the start scene (warning only: extras may be future scenes).
  const reachable = new Set();
  const queue = [content.startScene].filter((id) => scenesById.has(id));
  while (queue.length > 0) {
    const id = queue.shift();
    if (reachable.has(id)) continue;
    reachable.add(id);
    const scene = scenesById.get(id);
    for (const choice of choicesOf(scene) || []) {
      if (choice.next && scenesById.has(choice.next) && !reachable.has(choice.next)) {
        queue.push(choice.next);
      }
    }
  }
  for (const scene of scenes) {
    if (!reachable.has(scene.id)) {
      warn(`Scene ${scene.id} is not reachable from ${content.startScene}`);
    }
  }

  // Cycles (warning: a loop is not a crash, but it can soft-lock a run).
  const color = new Map();
  const visit = (id, path) => {
    const state = color.get(id) || 0;
    if (state === 1) {
      warn(`Choice loop detected involving ${path.concat(id).join(' -> ')}`);
      return;
    }
    if (state === 2) return;
    color.set(id, 1);
    const scene = scenesById.get(id);
    if (!scene) {
      color.set(id, 2);
      return;
    }
    for (const choice of choicesOf(scene) || []) {
      if (choice.next) visit(choice.next, path.concat(id));
    }
    color.set(id, 2);
  };
  for (const scene of scenes) visit(scene.id, []);

  return { valid: errors.length === 0, errors, warnings };
}

module.exports = { validateVnContent };