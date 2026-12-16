import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  chapterStatuses,
  findLessonById,
  isEndingScene,
  normalizeContent,
  resolveChoice,
  resolveEnding,
  resolveStartScene,
  summarizeRun,
  validateContent
} from '../visual-novel/src/vn/resolve.js';
import { fallbackContent } from '../visual-novel/src/vn/fallback-content.js';
import {
  SAVE_KEY,
  applyChoice,
  backendRunToLocalRun,
  clearStorage,
  createRun,
  currentSceneId,
  loadFromStorage,
  parseSave,
  recordCodeBeat
} from '../visual-novel/src/vn/state.js';
import { loadContentWithFallback, mergeFallback } from '../visual-novel/src/vn/content-loader.js';
import { Settings } from '../visual-novel/src/vn/settings.js';

const fallback = normalizeContent(fallbackContent);
const startId = resolveStartScene(fallback);

const contentDir = fileURLToPath(new URL('../../content/visual-novel/', import.meta.url));
const readJson = (relative) => JSON.parse(readFileSync(resolve(contentDir, relative), 'utf8'));
const realManifest = readJson('manifest.json');
const realScenes = readdirSync(resolve(contentDir, 'scenes'))
  .filter((file) => file.endsWith('.json'))
  .flatMap((file) => readJson(`scenes/${file}`));
const real = normalizeContent({ manifest: realManifest, scenes: realScenes });

function memoryStorage(initial = {}) {
  const store = { ...initial };
  return {
    getItem(key) {
      return Object.prototype.hasOwnProperty.call(store, key) ? store[key] : null;
    },
    setItem(key, value) {
      store[key] = String(value);
    },
    removeItem(key) {
      delete store[key];
    },
    store
  };
}

function runAt(sceneId) {
  return createRun(fallback, sceneId);
}

function backendShapeFor(localRun, content) {
  const choices = localRun.path.slice(1).map((step, index) => {
    const sourceId = localRun.path[index].sceneId;
    return {
      sceneId: sourceId,
      choiceId: step.choiceId,
      voteOption: step.voteOption ?? null,
      at: step.at
    };
  });
  return {
    currentScene: currentSceneId(localRun),
    choices,
    flags: Object.fromEntries(localRun.flags.map((flag) => [flag, true])),
    ending: localRun.ending
  };
}

test('fallback content is valid and starts at chapter 1', () => {
  const validation = validateContent(fallback);
  assert.equal(validation.ok, true, validation.errors.join(' '));
  assert.equal(startId, 'ch-01-open');
  assert.equal(fallback.manifest.startChapter, 1);
  assert.ok(fallback.manifest.chapters.length >= 5);
  assert.equal(fallback.sceneIndex.get('ch-01-open').codeBeat, 'chapter1_framepool');
  assert.equal(fallback.sceneIndex.get('ch-02-quorum').vote.proposalId, 'G-2029-047');
  assert.equal(fallback.sceneIndex.get('ch-04-ledger').ending, 4);
  assert.equal(fallback.sceneIndex.get('ch-05-ledger').ending, 5);
});

test('normalizeContent resolves nested scenes and duplicate ids with warnings', () => {
  const normalized = normalizeContent({
    manifest: {
      version: 'test',
      title: 'Test',
      startChapter: 1,
      startScene: 'a',
      chapters: [
        { number: 1, title: 'One', scenes: [{ id: 'a', chapter: 1, text: 'A', choices: [] }] }
      ],
      characters: [],
      assets: { backgrounds: [], portraits: [] },
      codeBeats: [],
      votes: []
    }
  });
  assert.equal(normalized.scenes.length, 1);
  assert.equal(normalized.manifest.chapters[0].scenes[0], 'a');
  assert.ok(validateContent(normalized).ok);

  const duplicated = normalizeContent({
    manifest: {
      version: 'test',
      title: 'Test',
      startChapter: 1,
      startScene: 'a',
      chapters: [{ number: 1, title: 'One', scenes: ['a'] }],
      characters: [],
      assets: { backgrounds: [], portraits: [] },
      codeBeats: [],
      votes: []
    },
    scenes: [
      { id: 'a', chapter: 1, text: 'first', choices: [] },
      { id: 'a', chapter: 1, text: 'second', choices: [] }
    ]
  });
  assert.equal(duplicated.scenes.length, 1);
  assert.ok(duplicated.warnings.some((warning) => warning.includes('Duplicate scene id')));
});

test('normalizeContent accepts the backend journal object shape', () => {
  const normalized = normalizeContent({
    manifest: {
      version: 'api',
      title: 'API',
      startChapter: 1,
      startScene: 'a',
      chapters: [{ number: 1, title: 'One', scenes: ['a'] }],
      characters: [],
      assets: { backgrounds: [], portraits: [] },
      codeBeats: [],
      votes: []
    },
    scenes: [{
      id: 'a',
      chapter: 1,
      text: 'A',
      choices: [],
      journal: {
        entry: 'A journal entry.',
        clues: ['first clue', 'second clue'],
        terms: ['FramePool'],
        characters: ['Elias Vance']
      }
    }]
  });
  const journal = normalized.sceneIndex.get('a').journal;
  assert.ok(journal.some((entry) => entry.kind === 'note' && entry.text === 'A journal entry.'));
  assert.ok(journal.some((entry) => entry.kind === 'clue' && entry.text === 'first clue'));
  assert.ok(journal.some((entry) => entry.kind === 'term' && entry.title === 'FramePool'));
  assert.ok(journal.some((entry) => entry.kind === 'character' && entry.title === 'Elias Vance'));
});

test('validateContent rejects broken edges, duplicate choices, and links without href', () => {
  const broken = normalizeContent({
    manifest: {
      version: 'test',
      title: 'Test',
      startChapter: 1,
      startScene: 'a',
      chapters: [{ number: 1, title: 'One', scenes: ['a'] }],
      characters: [],
      assets: { backgrounds: [], portraits: [] },
      codeBeats: [],
      votes: []
    },
    scenes: [{
      id: 'a',
      chapter: 1,
      text: 'A',
      choices: [
        { id: 'bad-target', text: 'Bad', next: 'missing' },
        { id: 'bad-link', text: 'Link', next: { type: 'link' } },
        { id: 'bad-duplicate', text: 'Duplicate', next: 'a' },
        { id: 'bad-duplicate', text: 'Duplicate again', next: 'a' }
      ]
    }]
  });
  const validation = validateContent(broken);
  assert.equal(validation.ok, false);
  assert.ok(validation.errors.some((error) => error.includes('missing scene "missing"')));
  assert.ok(validation.errors.some((error) => error.includes('link without href')));
  assert.ok(validation.errors.some((error) => error.includes('duplicate choice id')));
});

test('validateContent accepts link choices with href and scene endings', () => {
  const content = normalizeContent({
    manifest: {
      version: 'test',
      title: 'Test',
      startChapter: 1,
      startScene: 'a',
      chapters: [
        { number: 1, title: 'One', scenes: ['a'] },
        { number: 2, title: 'Two', scenes: ['end'], ending: 2 }
      ],
      characters: [],
      assets: { backgrounds: [], portraits: [] },
      codeBeats: [],
      votes: []
    },
    scenes: [
      { id: 'a', chapter: 1, text: 'A', choices: [
        { id: 'bridge', text: 'Bridge', next: { type: 'link', href: '/', label: 'Simulation' } }
      ] },
      { id: 'end', chapter: 2, text: 'End', choices: [], ending: 2 }
    ]
  });
  const validation = validateContent(content);
  assert.equal(validation.ok, true, validation.errors.join(' '));
  assert.equal(isEndingScene(content.sceneIndex.get('end'), content.manifest.chapters[1]), true);
  assert.equal(resolveEnding(content.sceneIndex.get('end'), content.manifest.chapters[1]), 2);
  assert.equal(isEndingScene(content.sceneIndex.get('a'), content.manifest.chapters[0]), false);
  assert.equal(resolveEnding(content.sceneIndex.get('a'), content.manifest.chapters[0]), null);
});

test('resolveStartScene falls back to the first scene of the start chapter', () => {
  const content = normalizeContent({
    manifest: {
      version: 'test',
      title: 'Test',
      startChapter: 2,
      chapters: [
        { number: 1, title: 'One', scenes: ['old'] },
        { number: 2, title: 'Two', scenes: ['b', 'c'] }
      ],
      characters: [],
      assets: { backgrounds: [], portraits: [] },
      codeBeats: [],
      votes: []
    },
    scenes: [
      { id: 'old', chapter: 1, text: 'old', choices: [] },
      { id: 'b', chapter: 2, text: 'bee', choices: [] },
      { id: 'c', chapter: 2, text: 'see', choices: [] }
    ]
  });
  assert.equal(resolveStartScene(content), 'b');
});

test('resolveChoice handles scenes, links, and vote options', () => {
  const bridge = fallback.sceneIndex.get('ch-03-bridge');
  const linkChoice = bridge.choices.find((choice) => choice.id === 'open-simulation-6');
  const resolvedLink = resolveChoice(linkChoice, fallback.sceneIndex);
  assert.equal(resolvedLink.next.kind, 'link');
  assert.equal(resolvedLink.next.href, '/');
  assert.match(resolvedLink.next.label, /Chapter 6/);

  const voteChoice = fallback.sceneIndex.get('ch-02-quorum').choices.find((choice) => choice.id === 'lower-threshold');
  assert.equal(resolveChoice(voteChoice, fallback.sceneIndex).voteOption, 1);
  assert.equal(resolveChoice(voteChoice, fallback.sceneIndex).isVote, true);

  const normalChoice = fallback.sceneIndex.get('ch-01-open').choices.find((choice) => choice.id === 'ask-elias');
  assert.equal(resolveChoice(normalChoice, fallback.sceneIndex).next.kind, 'scene');
  assert.equal(resolveChoice(normalChoice, fallback.sceneIndex).next.sceneId, 'ch-01-console');
  assert.equal(resolveChoice(normalChoice, fallback.sceneIndex).voteOption, null);
});

test('isEndingScene and resolveEnding treat the ledger scenes as endings', () => {
  const ch4 = fallback.sceneIndex.get('ch-04-ledger');
  const ch5 = fallback.sceneIndex.get('ch-05-ledger');
  const ch3 = fallback.sceneIndex.get('ch-03-bridge');
  const chapter4 = fallback.manifest.chapters.find((candidate) => candidate.number === 4);
  const chapter5 = fallback.manifest.chapters.find((candidate) => candidate.number === 5);
  const chapter3 = fallback.manifest.chapters.find((candidate) => candidate.number === 3);
  assert.equal(isEndingScene(ch4, chapter4), true);
  assert.equal(resolveEnding(ch4, chapter4), 4);
  assert.equal(isEndingScene(ch5, chapter5), true);
  assert.equal(resolveEnding(ch5, chapter5), 5);
  assert.equal(isEndingScene(ch3, chapter3), false);
  assert.equal(resolveEnding(ch3, chapter3), null);
});

test('real backend content validates and exposes the pilot contract', () => {
  const validation = validateContent(real);
  assert.equal(validation.ok, true, validation.errors.join(' '));
  assert.equal(real.manifest.startScene, 'ch-01-open');
  assert.equal(real.manifest.chapters.length, 5);
  assert.equal(real.sceneIndex.get('ch-01-open').codeBeat, 'chapter1_framepool');
  const quorum = real.sceneIndex.get('ch-02-quorum');
  assert.equal(quorum.vote.proposalId, 'G-2029-047');
  assert.equal(quorum.choices.find((choice) => choice.id === 'lower-threshold').voteOption, 1);
  assert.equal(quorum.choices.find((choice) => choice.id === 'maintain-threshold').voteOption, 2);
  const bridge = real.sceneIndex.get('ch-03-bridge');
  assert.equal(bridge.choices.find((choice) => choice.id === 'open-simulation-6').next.type, 'link');
  assert.equal(bridge.choices.find((choice) => choice.id === 'open-simulation-6').next.href, '/');
  assert.equal(real.sceneIndex.get('ch-04-ledger').ending, 4);
  assert.equal(real.sceneIndex.get('ch-05-ledger').ending, 5);
  assert.ok(real.sceneIndex.get('ch-01-open').journal.some((entry) => entry.kind === 'clue'));
});

test('real backend run converts to the local path-based save shape', () => {
  let run = createRun(real, 'ch-01-open');
  run = recordCodeBeat(run, real, 'chapter1_framepool', 'completed');
  const path = [
    ['ch-01-open', 'examine-terminal'],
    ['ch-01-console', 'follow-leak'],
    ['ch-02-warning', 'ask-bft'],
    ['ch-02-quorum', 'maintain-threshold'],
    ['ch-05-engine', 'accept-cost']
  ];
  for (const [sceneId, choiceId] of path) {
    const scene = real.sceneIndex.get(sceneId);
    const choice = scene.choices.find((candidate) => candidate.id === choiceId);
    const result = applyChoice(run, real, choice, sceneId);
    assert.equal(result.advanced, true, `${sceneId}/${choiceId}`);
    run = result.run;
  }
  assert.equal(currentSceneId(run), 'ch-05-ledger');
  assert.equal(run.ending, 5);
  assert.equal(run.vote.proposalId, 'G-2029-047');
  assert.equal(run.vote.option, 2);

  const backendRun = backendShapeFor(run, real);
  const converted = backendRunToLocalRun(backendRun, real);
  assert.ok(converted);
  assert.equal(currentSceneId(converted), 'ch-05-ledger');
  assert.equal(converted.ending, 5);
  assert.deepEqual(converted.path.map((step) => step.sceneId), run.path.map((step) => step.sceneId));
  assert.deepEqual(converted.path.map((step) => step.choiceId), run.path.map((step) => step.choiceId));
  assert.deepEqual(converted.flags.slice().sort(), run.flags.slice().sort());
  assert.equal(converted.vote.proposalId, 'G-2029-047');
  assert.equal(converted.vote.option, 2);
  assert.ok(converted.codeBeats.some((beat) => beat.id === 'chapter1_framepool' && beat.status === 'completed'));

  const reloaded = parseSave(JSON.stringify(backendRun), real);
  assert.ok(reloaded);
  assert.equal(currentSceneId(reloaded), 'ch-05-ledger');
  assert.equal(reloaded.ending, 5);
});

test('createRun, applyChoice, code beats, and save/load round-trip', () => {
  const run = createRun(fallback, 'ch-01-open');
  assert.equal(run.path.length, 1);
  assert.deepEqual(run.flags, []);
  assert.equal(run.ending, null);

  const completed = recordCodeBeat(run, fallback, 'chapter1_framepool', 'completed');
  assert.equal(completed.codeBeats.length, 1);
  assert.equal(completed.codeBeats[0].status, 'completed');

  const chose = applyChoice(completed, fallback, fallback.sceneIndex.get('ch-01-open').choices[0], 'ch-01-open');
  assert.equal(chose.advanced, true);
  assert.equal(chose.run.path.at(-1).sceneId, 'ch-01-console');
  assert.deepEqual(chose.run.flags, ['elias-trust']);
  assert.equal(chose.run.codeBeats.length, 1);

  const json = JSON.stringify(chose.run);
  const loaded = parseSave(json, fallback);
  assert.ok(loaded);
  assert.equal(loaded.currentSceneId, 'ch-01-console');
  assert.deepEqual(loaded.flags, ['elias-trust']);
  assert.equal(loaded.codeBeats[0].status, 'completed');
  assert.equal(loadFromStorage(memoryStorage({ [SAVE_KEY]: json }), fallback).run.currentSceneId, 'ch-01-console');
  assert.equal(parseSave('{not json', fallback), null);
  assert.equal(parseSave('{}', fallback), null);
});

test('applying the chapter 2 vote records the option and leads to the ending', () => {
  const run = createRun(fallback, 'ch-02-quorum');
  const voteChoice = fallback.sceneIndex.get('ch-02-quorum').choices.find((candidate) => candidate.id === 'maintain-threshold');
  const voted = applyChoice(run, fallback, voteChoice, 'ch-02-quorum');
  assert.equal(voted.advanced, true);
  assert.equal(voted.run.ending, null);
  assert.equal(voted.run.vote.proposalId, 'G-2029-047');
  assert.equal(voted.run.vote.option, 2);
  assert.equal(voted.run.vote.choiceId, 'maintain-threshold');
  assert.equal(voted.run.path.at(-1).sceneId, 'ch-05-engine');

  const accepted = applyChoice(voted.run, fallback, fallback.sceneIndex.get('ch-05-engine').choices.find((candidate) => candidate.id === 'accept-cost'), 'ch-05-engine');
  assert.equal(accepted.run.ending, 5);
});

test('link choices do not advance the run and return a navigation target', () => {
  const run = createRun(fallback, 'ch-03-bridge');
  const choice = fallback.sceneIndex.get('ch-03-bridge').choices.find((candidate) => candidate.id === 'open-simulation-6');
  const result = applyChoice(run, fallback, choice, 'ch-03-bridge');
  assert.equal(result.advanced, false);
  assert.equal(result.next.kind, 'link');
  assert.equal(result.next.href, '/');
  assert.equal(result.run.path.length, 1);
});

test('chapter map hides unchosen endings and reflects the current path', () => {
  const start = createRun(fallback, 'ch-01-open');
  const statuses = chapterStatuses(fallback, start);
  const byNumber = Object.fromEntries(statuses.map((chapter) => [chapter.number, chapter]));
  assert.equal(byNumber[1].status, 'current');
  assert.equal(byNumber[2].status, 'available');
  assert.equal(byNumber[3].status, 'available');
  assert.equal(byNumber[4].status, 'locked');
  assert.equal(byNumber[5].status, 'locked');

  const chose = applyChoice(start, fallback, fallback.sceneIndex.get('ch-01-open').choices[0], 'ch-01-open');
  const afterChoice = Object.fromEntries(chapterStatuses(fallback, chose.run).map((chapter) => [chapter.number, chapter]));
  assert.equal(afterChoice[1].status, 'current');
  assert.equal(afterChoice[2].status, 'available');
  assert.equal(afterChoice[4].status, 'locked');

  const voted = applyChoice(chose.run, fallback, fallback.sceneIndex.get('ch-02-quorum').choices.find((candidate) => candidate.id === 'maintain-threshold'), 'ch-02-quorum');
  const afterVote = Object.fromEntries(chapterStatuses(fallback, voted.run).map((chapter) => [chapter.number, chapter]));
  assert.equal(afterVote[4].status, 'locked');
  assert.equal(afterVote[5].status, 'current');
  assert.equal(afterVote[5].isEnding, true);
});

test('summarizeRun counts chapters, choices, and code beats', () => {
  const run = createRun(fallback, 'ch-01-open');
  const withCode = recordCodeBeat(run, fallback, 'chapter1_framepool', 'completed');
  const chose = applyChoice(withCode, fallback, fallback.sceneIndex.get('ch-01-open').choices[1], 'ch-01-open');
  const summary = summarizeRun(fallback, chose.run);
  assert.equal(summary.chaptersVisited, 2);
  assert.equal(summary.choicesMade, 1);
  assert.equal(summary.codeBeatsCompleted, 1);
  assert.equal(summary.codeBeatsSkipped, 0);
  assert.equal(summary.ending, null);
});

test('mergeFallback adds missing pilot chapters but keeps API scenes', () => {
  const apiOnly = normalizeContent({
    manifest: {
      version: 'api',
      title: 'API Pilot',
      startChapter: 1,
      startScene: 'api-open',
      chapters: [{ number: 1, title: 'API One', scenes: ['api-open'] }],
      characters: [],
      assets: { backgrounds: [], portraits: [] },
      codeBeats: [],
      votes: []
    },
    scenes: [{ id: 'api-open', chapter: 1, text: 'API opening', choices: [] }]
  });
  const merged = mergeFallback(apiOnly);
  assert.equal(merged.manifest.chapters.length, 5);
  assert.ok(merged.sceneIndex.has('api-open'));
  assert.ok(merged.sceneIndex.has('ch-01-open'));
  assert.equal(merged.manifest.startScene, 'api-open');
});

test('loadContentWithFallback uses the API when valid and the pilot when not', async () => {
  const failing = await loadContentWithFallback({
    fetchImpl: async () => ({ ok: false, status: 503, statusText: 'Unavailable' })
  });
  assert.equal(failing.source, 'fallback');
  assert.ok(failing.content.manifest.chapters.length >= 5);

  const valid = await loadContentWithFallback({
    fetchImpl: async () => ({
      ok: true,
      status: 200,
      json: async () => ({ manifest: realManifest, scenes: realScenes })
    })
  });
  assert.equal(valid.source, 'api');
  assert.equal(valid.content.manifest.chapters.length, 5);
  assert.ok(valid.content.sceneIndex.has('ch-01-open'));
  assert.equal(validateContent(valid.content).ok, true);
});

test('findLessonById locates the FramePool lesson and returns null otherwise', () => {
  const lessons = [{ id: 'chapter1_framepool' }, { id: 'other' }];
  assert.equal(findLessonById(lessons, 'chapter1_framepool').id, 'chapter1_framepool');
  assert.equal(findLessonById(lessons, 'missing'), null);
});

test('settings default to audio off and system-reduced motion, and persist', () => {
  const storage = memoryStorage();
  const settings = new Settings({ storage });
  assert.equal(settings.values.audioEnabled, false);
  assert.equal(settings.values.reduceMotion, 'auto');
  assert.equal(settings.values.textSpeed, 'instant');
  settings.update({ volume: 0.35, textSpeed: 'slow' });
  const reloaded = new Settings({ storage });
  assert.equal(reloaded.values.volume, 0.35);
  assert.equal(reloaded.values.textSpeed, 'slow');
  assert.equal(reloaded.values.audioEnabled, false);
});

test('clearStorage removes the contract save key', () => {
  const storage = memoryStorage({ [SAVE_KEY]: '{}' });
  assert.equal(clearStorage(storage), true);
  assert.equal(storage.getItem(SAVE_KEY), null);
});