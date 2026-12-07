'use strict';

/**
 * Non-Database contract tests for the narrative manifest and the expansion
 * package. These run without PostgreSQL and assert that the manifest, the live
 * graph, and the staged package describe the same graph.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');

const { chapters: baseline } = require('../src/narrativeData');
const {
  buildNarrativeGraph,
  expansionsEnabled,
  getAllNarrativeChapters,
  getNarrativeManifest,
  resetNarrativeGraphCache
} = require('../src/narrative-loader');
const { loadExpansionPackage } = require('../src/content/validateNarrative');

const PACKAGE_PATH = path.join(__dirname, '..', 'src', 'content', 'expansions', 'package.json');
const BASELINE_CHOICE_COUNT = Object.values(baseline).reduce((total, chapter) => total + chapter.choices.length, 0);

function setExpansion(value) {
  process.env.EXPANSIONS_ENABLED = value;
  resetNarrativeGraphCache();
}

function clearExpansion() {
  delete process.env.EXPANSIONS_ENABLED;
  resetNarrativeGraphCache();
}

function summary(graph) {
  const ids = Object.keys(graph)
    .map(Number)
    .filter(Number.isInteger)
    .sort((a, b) => a - b);
  const choiceCount = ids.reduce((total, id) => total + graph[id].choices.length, 0);
  const terminals = ids.filter((id) => graph[id].choices.length === 0);
  const memo = new Map();

  function longest(id) {
    if (memo.has(id)) return memo.get(id);
    const chapter = graph[id];
    const result = chapter.choices.length === 0
      ? [id]
      : chapter.choices
        .map((choice) => [id, ...longest(choice.nextChapter)])
        .sort((a, b) => b.length - a.length)[0];
    memo.set(id, result);
    return result;
  }

  return { ids, choiceCount, terminals, longestPath: longest(1) };
}

function assertWellFormedGraph(graph) {
  const { ids, choiceCount } = summary(graph);
  assert.equal(ids.length, new Set(ids).size, 'chapter ids must be unique');
  assert.deepEqual(ids, Array.from({ length: ids.length }, (_, index) => index + 1),
    'chapter ids must be contiguous starting at 1');
  assert.equal(choiceCount, Object.values(graph).reduce((total, chapter) => total + chapter.choices.length, 0));

  for (const id of ids) {
    const chapter = graph[id];
    assert.equal(chapter.id, id, `chapter ${id} id field must match its key`);
    if (chapter.number !== undefined) {
      assert.equal(chapter.number, id, `chapter ${id} number field must match its key`);
    }
    assert.ok(chapter.text.length > 0, `chapter ${id} has no text`);
    assert.ok(chapter.choices.length <= 4, `chapter ${id} has more than four choices`);
    const texts = new Set();
    for (const choice of chapter.choices) {
      assert(Number.isInteger(choice.nextChapter) && graph[choice.nextChapter],
        `chapter ${id} points at a missing chapter`);
      assert(!texts.has(choice.text), `chapter ${id} has duplicate choice text`);
      texts.add(choice.text);
    }
  }
}

test('the baseline graph and manifest agree at 6 chapters and 7 choices', (t) => {
  t.after(clearExpansion);
  setExpansion('0');

  const manifest = getNarrativeManifest();
  const graph = getAllNarrativeChapters();
  const { ids, choiceCount, terminals } = summary(graph);

  assert.equal(manifest.source, 'baseline');
  assert.equal(manifest.enabled, false);
  assert.equal(manifest.expansion, null);
  assert.equal(manifest.baselineChapterCount, 6);
  assert.equal(ids.length, 6);
  assert.equal(choiceCount, 7);
  assert.deepEqual(terminals, [4, 5]);
  assert.equal(manifest.chapterCount, ids.length);
  assert.equal(manifest.choiceCount, choiceCount);
  assertWellFormedGraph(graph);
});

test('the expanded manifest matches the live graph and the staged package', (t) => {
  t.after(clearExpansion);
  setExpansion('1');

  const manifest = getNarrativeManifest();
  const graph = getAllNarrativeChapters();
  const { ids, choiceCount, terminals, longestPath } = summary(graph);
  const loaded = loadExpansionPackage(PACKAGE_PATH);
  const packageIds = loaded.chapters.map(({ chapter }) => chapter.id).sort((a, b) => a - b);
  const expectedIds = [...Object.keys(baseline), ...packageIds.map(String)].map(Number).sort((a, b) => a - b);

  assert.equal(manifest.source, 'expanded');
  assert.equal(manifest.enabled, true);
  assert.equal(manifest.chapterCount, ids.length);
  assert.equal(manifest.choiceCount, choiceCount);
  assert.deepEqual(ids, expectedIds);
  assert.deepEqual(manifest.expansion.chapters, packageIds);
  assert.equal(manifest.expansion.addedChoices, choiceCount - BASELINE_CHOICE_COUNT);
  assert.deepEqual(manifest.expansion.terminals, terminals);
  assert.deepEqual(manifest.expansion.longestPath, longestPath);
  assertWellFormedGraph(graph);
  assert.ok(packageIds.length > 0, 'the expansion package should add at least one chapter');
});

test('the expansion is additive and does not mutate the baseline object', (t) => {
  t.after(clearExpansion);
  setExpansion('1');

  const loaded = loadExpansionPackage(PACKAGE_PATH);
  const { graph: proposedGraph } = buildNarrativeGraph({ enabled: true, packagePath: PACKAGE_PATH });
  const insertions = loaded.pkg.insertions || [];

  for (const [key, chapter] of Object.entries(baseline)) {
    const proposed = proposedGraph[key];
    assert(proposed, `baseline chapter ${key} should still exist`);
    assert.equal(proposed.choices.length, chapter.choices.length + insertions.filter((i) => String(i.chapterId) === key).length,
      `baseline chapter ${key} should only gain appended choices`);
    chapter.choices.forEach((choice, index) => {
      assert.deepEqual(proposed.choices[index], choice, `baseline chapter ${key} choice ${index} changed`);
    });
  }

  const before = JSON.stringify(baseline);
  buildNarrativeGraph({ enabled: true, packagePath: PACKAGE_PATH });
  assert.equal(before, JSON.stringify(baseline), 'building the expansion mutated the baseline');
});

test('an opt-out baseline is explicit and terminal-only at 4 and 5', () => {
  assert.equal(expansionsEnabled({ EXPANSIONS_ENABLED: '0' }), false);
  const result = buildNarrativeGraph({ enabled: false });
  assert.equal(result.source, 'baseline');
  assert.equal(result.metrics.chapterCount, 6);
  assert.equal(result.metrics.choiceCount, 7);
  assert.deepEqual(summary(result.graph).terminals, [4, 5]);
  assert.equal(result.graph[6].choices.length, 1);
  assert.equal(result.graph[3].choices.length, 2);
});

test('every manifest terminal is a real zero-choice chapter and nothing else is terminal', (t) => {
  t.after(clearExpansion);
  setExpansion('1');

  const manifest = getNarrativeManifest();
  const graph = getAllNarrativeChapters();
  const computed = summary(graph).terminals;

  assert.deepEqual([...manifest.expansion.terminals].sort((a, b) => a - b), computed);
  for (const id of manifest.expansion.terminals) {
    assert.equal(graph[id].choices.length, 0, `terminal ${id} must have no choices`);
  }
  for (const id of Object.keys(graph)) {
    if (!computed.includes(Number(id))) {
      assert.ok(graph[id].choices.length > 0, `non-terminal ${id} must have at least one choice`);
    }
  }
});