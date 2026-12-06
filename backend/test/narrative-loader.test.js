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

test('the default graph stays at the six-chapter baseline', (t) => {
  const previous = process.env.EXPANSIONS_ENABLED;
  t.after(() => {
    if (previous === undefined) delete process.env.EXPANSIONS_ENABLED;
    else process.env.EXPANSIONS_ENABLED = previous;
    resetNarrativeGraphCache();
  });

  process.env.EXPANSIONS_ENABLED = '0';
  resetNarrativeGraphCache();
  const result = loadNarrativeGraph();

  assert.equal(result.source, 'baseline');
  assert.equal(result.enabled, false);
  assert.equal(Object.keys(result.graph).length, 6);
  assert.equal(result.metrics.chapterCount, 6);
  assert.equal(result.metrics.choiceCount, 7);
  assert.equal(result.graph[3].choices.length, 2);
  assert.equal(result.graph[6].choices.length, 1);
  assert.equal(getNarrativeChapter(7), null);
});

test('the expansion flag composes chapters 7-8 additively without mutating the baseline', (t) => {
  const previous = process.env.EXPANSIONS_ENABLED;
  t.after(() => {
    if (previous === undefined) delete process.env.EXPANSIONS_ENABLED;
    else process.env.EXPANSIONS_ENABLED = previous;
    resetNarrativeGraphCache();
  });

  process.env.EXPANSIONS_ENABLED = '1';
  resetNarrativeGraphCache();
  const expanded = loadNarrativeGraph();

  assert.equal(expanded.source, 'expanded');
  assert.equal(expanded.enabled, true);
  assert.equal(Object.keys(expanded.graph).length, 8);
  assert.equal(expanded.metrics.chapterCount, 8);
  assert.equal(expanded.metrics.choiceCount, 13);
  assert.deepEqual(expanded.metrics.terminals, [4, 5]);
  assert.deepEqual(expanded.metrics.longestPath, [1, 3, 7, 6, 8, 2, 4]);

  assert.equal(expanded.graph[3].choices.length, 3);
  assert.equal(expanded.graph[3].choices[2].text, 'Trace the leak to the null-sink');
  assert.equal(expanded.graph[3].choices[2].nextChapter, 7);
  assert.equal(expanded.graph[6].choices.length, 2);
  assert.equal(expanded.graph[6].choices[1].text, 'Ask Elias about the Mirror Layer');
  assert.equal(expanded.graph[6].choices[1].nextChapter, 8);

  assert.equal(getNarrativeChapter(7).title, 'The Null-Sink');
  assert.equal(getNarrativeChapter(8).title, 'The Mirror Layer');
  assert.equal(getNarrativeChapter(99), null);
  assert.equal(getAllNarrativeChapters()[7].id, 7);

  // The live baseline object must not gain choices or chapters.
  assert.equal(baseline[3].choices.length, 2);
  assert.equal(baseline[6].choices.length, 1);
  assert.equal(baseline[7], undefined);
  assert.equal(baseline[8], undefined);
});

test('the narrative manifest reports the active source and graph size', (t) => {
  const previous = process.env.EXPANSIONS_ENABLED;
  t.after(() => {
    if (previous === undefined) delete process.env.EXPANSIONS_ENABLED;
    else process.env.EXPANSIONS_ENABLED = previous;
    resetNarrativeGraphCache();
  });

  process.env.EXPANSIONS_ENABLED = '0';
  resetNarrativeGraphCache();
  assert.deepEqual(getNarrativeManifest(), {
    source: 'baseline',
    enabled: false,
    chapterCount: 6,
    choiceCount: 7,
    baselineChapterCount: 6,
    expansion: null
  });

  process.env.EXPANSIONS_ENABLED = '1';
  resetNarrativeGraphCache();
  const manifest = getNarrativeManifest();
  assert.equal(manifest.source, 'expanded');
  assert.equal(manifest.enabled, true);
  assert.equal(manifest.chapterCount, 8);
  assert.equal(manifest.choiceCount, 13);
  assert.equal(manifest.baselineChapterCount, 6);
  assert.deepEqual(manifest.expansion.chapters, [7, 8]);
  assert.equal(manifest.expansion.addedChoices, 6);
  assert.deepEqual(manifest.expansion.terminals, [4, 5]);
});

test('expansionsEnabled accepts only explicit truthy values', () => {
  assert.equal(expansionsEnabled({ EXPANSIONS_ENABLED: '1' }), true);
  assert.equal(expansionsEnabled({ EXPANSIONS_ENABLED: 'true' }), true);
  assert.equal(expansionsEnabled({ EXPANSIONS_ENABLED: 'YES' }), true);
  assert.equal(expansionsEnabled({ EXPANSIONS_ENABLED: 'on' }), true);
  assert.equal(expansionsEnabled({ EXPANSIONS_ENABLED: '0' }), false);
  assert.equal(expansionsEnabled({ EXPANSIONS_ENABLED: 'false' }), false);
  assert.equal(expansionsEnabled({}), false);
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