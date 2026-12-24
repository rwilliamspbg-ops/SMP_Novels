'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { chapters: baseline } = require('../src/narrativeData');
const {
  buildNarrativeGraph,
  expansionsEnabled,
  getAllNarrativeChapters,
  getNarrativeChapter,
  getNarrativeManifest,
  loadNarrativeGraph,
  resetNarrativeGraphCache
} = require('../src/narrative-loader');

const expansionPackage = path.join(__dirname, '..', 'src', 'content', 'expansions', 'package.json');

const baselineSnapshot = structuredClone(baseline);
const EXPECTED_CHAPTER_IDS = [7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21];
const EXPECTED_TERMINALS = [4, 5, 14, 20, 21];
const EXPECTED_LONGEST_PATH = [1, 3, 7, 6, 8, 9, 10, 11, 12, 13, 15, 16, 17, 18, 19, 20];

function setExpansionEnv(value) {
  if (value === undefined) delete process.env.EXPANSIONS_ENABLED;
  else process.env.EXPANSIONS_ENABLED = value;
  resetNarrativeGraphCache();
}

function restoreExpansionEnv(previous) {
  if (previous === undefined) delete process.env.EXPANSIONS_ENABLED;
  else process.env.EXPANSIONS_ENABLED = previous;
  resetNarrativeGraphCache();
}

function assertGraphIsCoherent(graph) {
  const ids = Object.keys(graph)
    .map(Number)
    .filter(Number.isInteger)
    .sort((a, b) => a - b);

  assert.deepEqual(ids, [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21],
    'expected the composed graph to contain chapters 1-21');

  const reachable = new Set([1]);
  const queue = [1];
  while (queue.length > 0) {
    const id = queue.shift();
    for (const choice of graph[id].choices) {
      assert(graph[choice.nextChapter],
        `chapter ${id} points at missing chapter ${choice.nextChapter}`);
      if (!reachable.has(choice.nextChapter)) {
        reachable.add(choice.nextChapter);
        queue.push(choice.nextChapter);
      }
    }
  }

  assert.equal(reachable.size, ids.length,
    `unreachable chapters: ${ids.filter((id) => !reachable.has(id)).join(', ')}`);

  const terminals = ids.filter((id) => graph[id].choices.length === 0);
  assert.deepEqual(terminals, EXPECTED_TERMINALS);

  for (const id of ids) {
    const texts = graph[id].choices.map((choice) => choice.text);
    assert.equal(new Set(texts).size, texts.length,
      `chapter ${id} has duplicate choice text`);
  }
}

test('the opt-out baseline stays at the six-chapter graph', (t) => {
  const previous = process.env.EXPANSIONS_ENABLED;
  t.after(() => restoreExpansionEnv(previous));

  setExpansionEnv('0');
  const result = loadNarrativeGraph();

  assert.equal(result.source, 'baseline');
  assert.equal(result.enabled, false);
  assert.equal(Object.keys(result.graph).length, 6);
  assert.equal(result.metrics.chapterCount, 6);
  assert.equal(result.metrics.choiceCount, 7);
  assert.equal(result.graph[3].choices.length, 2);
  assert.equal(result.graph[6].choices.length, 1);
  assert.equal(getNarrativeChapter(7), null);
  assert.equal(getNarrativeChapter(12), null);
  assert.deepEqual(getNarrativeManifest(), {
    source: 'baseline',
    enabled: false,
    chapterCount: 6,
    choiceCount: 7,
    baselineChapterCount: 6,
    expansion: null
  });
});

test('the default graph expands to the twenty-one-chapter story', (t) => {
  const previous = process.env.EXPANSIONS_ENABLED;
  t.after(() => restoreExpansionEnv(previous));

  setExpansionEnv(undefined);
  const expanded = loadNarrativeGraph();

  assert.equal(expanded.source, 'expanded');
  assert.equal(expanded.enabled, true);
  assert.equal(Object.keys(expanded.graph).length, 21);
  assert.equal(expanded.metrics.chapterCount, 21);
  assert.equal(expanded.metrics.choiceCount, 35);
  assert.deepEqual(expanded.metrics.terminals, EXPECTED_TERMINALS);
  assert.equal(expanded.metrics.longestPathEdges, 15);
  assert.deepEqual(expanded.metrics.longestPath, EXPECTED_LONGEST_PATH);
  assert.deepEqual(expanded.metrics.unreachable, []);

  assertGraphIsCoherent(expanded.graph);

  assert.equal(expanded.graph[3].choices.length, 3);
  assert.equal(expanded.graph[3].choices[2].text, 'Trace the leak to the null-sink');
  assert.equal(expanded.graph[3].choices[2].nextChapter, 7);
  assert.equal(expanded.graph[6].choices.length, 2);
  assert.equal(expanded.graph[6].choices[1].text, 'Ask Elias about the Mirror Layer');
  assert.equal(expanded.graph[6].choices[1].nextChapter, 8);
  assert.equal(expanded.graph[8].choices.length, 3);
  assert.equal(expanded.graph[8].choices[2].text, 'Wake the Mirror Layer and ask what it remembers');
  assert.equal(expanded.graph[8].choices[2].nextChapter, 9);

  assert.equal(getNarrativeChapter(7).title, 'The Null-Sink');
  assert.equal(getNarrativeChapter(8).title, 'The Mirror Layer');
  assert.equal(getNarrativeChapter(12).title, 'The Third Reading');
  assert.equal(getNarrativeChapter(12).choices.length, 1);
  assert.equal(getNarrativeChapter(12).choices[0].nextChapter, 13);
  assert.equal(getNarrativeChapter(13).title, 'The Next Frame');
  assert.equal(getNarrativeChapter(13).choices.length, 2);
  assert.equal(getNarrativeChapter(14).choices.length, 0);
  assert.equal(getNarrativeChapter(15).choices.length, 1);
  assert.equal(getNarrativeChapter(15).choices[0].nextChapter, 16);
  assert.equal(getAllNarrativeChapters()[7].id, 7);
  assert.equal(getNarrativeChapter(99), null);

  // The live baseline object must not gain choices or chapters.
  assert.deepEqual(baseline, baselineSnapshot);
  assert.equal(baseline[3].choices.length, 2);
  assert.equal(baseline[6].choices.length, 1);
  assert.equal(baseline[7], undefined);
  assert.equal(baseline[12], undefined);
});

test('the expansion flag composes chapters 7-21 additively', (t) => {
  const previous = process.env.EXPANSIONS_ENABLED;
  t.after(() => restoreExpansionEnv(previous));

  setExpansionEnv('1');
  const expanded = loadNarrativeGraph();

  assert.equal(expanded.source, 'expanded');
  assert.equal(expanded.enabled, true);
  assert.equal(expanded.metrics.chapterCount, 21);
  assert.equal(expanded.metrics.choiceCount, 35);
  assert.deepEqual(expanded.metrics.terminals, EXPECTED_TERMINALS);
  assert.deepEqual(expanded.metrics.longestPath, EXPECTED_LONGEST_PATH);
  assertGraphIsCoherent(expanded.graph);

  assert.deepEqual(
    expanded.graph[3].choices.slice(0, 2).map((choice) => choice.text),
    ['Alert Elias immediately', 'Try to patch the leak manually']
  );
  assert.deepEqual(
    expanded.graph[6].choices.slice(0, 1).map((choice) => choice.text),
    ['Discuss the implications with Elias']
  );
  assert.deepEqual(
    expanded.graph[8].choices.slice(0, 2).map((choice) => choice.text),
    [
      'Bring the Mirror Layer back to the DAO',
      'Isolate the Mirror Layer and keep the Echo running'
    ]
  );

  assert.deepEqual(baseline, baselineSnapshot);
});

test('the narrative manifest reports the active source and graph size', (t) => {
  const previous = process.env.EXPANSIONS_ENABLED;
  t.after(() => restoreExpansionEnv(previous));

  setExpansionEnv('0');
  assert.deepEqual(getNarrativeManifest(), {
    source: 'baseline',
    enabled: false,
    chapterCount: 6,
    choiceCount: 7,
    baselineChapterCount: 6,
    expansion: null
  });

  setExpansionEnv(undefined);
  const manifest = getNarrativeManifest();
  assert.equal(manifest.source, 'expanded');
  assert.equal(manifest.enabled, true);
  assert.equal(manifest.chapterCount, 21);
  assert.equal(manifest.choiceCount, 35);
  assert.equal(manifest.baselineChapterCount, 6);
  assert.deepEqual(manifest.expansion.chapters, EXPECTED_CHAPTER_IDS);
  assert.equal(manifest.expansion.addedChoices, 28);
  assert.deepEqual(manifest.expansion.terminals, EXPECTED_TERMINALS);
  assert.deepEqual(manifest.expansion.longestPath, EXPECTED_LONGEST_PATH);
  assert.match(manifest.expansion.package, /package\.json$/);
});

test('expansionsEnabled expands by default and only explicit falsey values disable', () => {
  assert.equal(expansionsEnabled({}), true);
  assert.equal(expansionsEnabled({ EXPANSIONS_ENABLED: undefined }), true);
  assert.equal(expansionsEnabled({ EXPANSIONS_ENABLED: '1' }), true);
  assert.equal(expansionsEnabled({ EXPANSIONS_ENABLED: 'true' }), true);
  assert.equal(expansionsEnabled({ EXPANSIONS_ENABLED: 'TRUE' }), true);
  assert.equal(expansionsEnabled({ EXPANSIONS_ENABLED: 'YES' }), true);
  assert.equal(expansionsEnabled({ EXPANSIONS_ENABLED: 'on' }), true);
  assert.equal(expansionsEnabled({ EXPANSIONS_ENABLED: '0' }), false);
  assert.equal(expansionsEnabled({ EXPANSIONS_ENABLED: 'false' }), false);
  assert.equal(expansionsEnabled({ EXPANSIONS_ENABLED: 'no' }), false);
  assert.equal(expansionsEnabled({ EXPANSIONS_ENABLED: 'off' }), false);
  assert.equal(expansionsEnabled({ EXPANSIONS_ENABLED: '' }), false);
});

test('the loader rejects an invalid expansion package instead of serving it', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ce-narrative-'));
  try {
    const pkg = JSON.parse(fs.readFileSync(expansionPackage, 'utf8'));
    pkg.insertions[0].atIndex = 0;
    fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify(pkg, null, 2));
    for (const entry of pkg.chapters) {
      fs.copyFileSync(
        path.join(path.dirname(expansionPackage), entry.file),
        path.join(dir, entry.file)
      );
    }

    assert.throws(
      () => buildNarrativeGraph({ enabled: true, packagePath: path.join(dir, 'package.json') }),
      /must be additive/,
      'expected the loader to reject a non-additive insertion'
    );
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('the loader rejects an expansion package with a dangling edge', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ce-narrative-'));
  try {
    const pkg = JSON.parse(fs.readFileSync(expansionPackage, 'utf8'));
    fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify(pkg, null, 2));
    for (const entry of pkg.chapters) {
      const chapterPath = path.join(path.dirname(expansionPackage), entry.file);
      const chapter = JSON.parse(fs.readFileSync(chapterPath, 'utf8'));
      if (entry.id === 7) chapter.choices[0].nextChapter = 99;
      fs.writeFileSync(path.join(dir, entry.file), JSON.stringify(chapter, null, 2));
    }

    assert.throws(
      () => buildNarrativeGraph({ enabled: true, packagePath: path.join(dir, 'package.json') }),
      /missing chapter 99/,
      'expected the loader to reject a dangling edge'
    );
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});