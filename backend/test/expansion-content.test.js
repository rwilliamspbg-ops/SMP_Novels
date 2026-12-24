'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const Ajv = require('ajv');

const { chapters: baseline } = require('../src/narrativeData');
const {
  loadExpansionPackage,
  validateExpansionPackage,
  assertNormalizedText
} = require('../src/content/validateNarrative');

const root = path.join(__dirname, '..');
const schemaPath = path.join(root, 'src', 'content', 'narrative.schema.json');
const packagePath = path.join(root, 'src', 'content', 'expansions', 'package.json');
const expansionDir = path.join(root, 'src', 'content', 'expansions');

const schema = JSON.parse(fs.readFileSync(schemaPath, 'utf8'));
const ajv = new Ajv({ allErrors: true, strict: false });
const validateSchema = ajv.compile(schema);

const EXPECTED_CHAPTER_IDS = [7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21];
const EXPECTED_TERMINALS = [4, 5, 14, 20, 21];
const EXPECTED_LONGEST_PATH = [1, 3, 7, 6, 8, 9, 10, 11, 12, 13, 15, 16, 17, 18, 19, 20];

function loadValidated() {
  const loaded = loadExpansionPackage(packagePath);
  for (const { chapter } of loaded.chapters) {
    const valid = validateSchema(chapter);
    assert.equal(valid, true, valid ? '' : JSON.stringify(validateSchema.errors));
  }
  return validateExpansionPackage(loaded, {
    baseline,
    expectedTerminals: EXPECTED_TERMINALS
  });
}

function assertGraphIsCoherent(proposedGraph) {
  const ids = Object.keys(proposedGraph)
    .map(Number)
    .filter(Number.isInteger)
    .sort((a, b) => a - b);

  const reachable = new Set([1]);
  const queue = [1];
  while (queue.length > 0) {
    const id = queue.shift();
    for (const choice of proposedGraph[id].choices) {
      assert(proposedGraph[choice.nextChapter],
        `chapter ${id} points at missing chapter ${choice.nextChapter}`);
      if (!reachable.has(choice.nextChapter)) {
        reachable.add(choice.nextChapter);
        queue.push(choice.nextChapter);
      }
    }
  }

  assert.equal(reachable.size, ids.length,
    `unreachable chapters: ${ids.filter((id) => !reachable.has(id)).join(', ')}`);

  const terminals = ids.filter((id) => proposedGraph[id].choices.length === 0);
  assert.deepEqual(terminals, EXPECTED_TERMINALS);

  for (const id of ids) {
    const texts = proposedGraph[id].choices.map((choice) => choice.text);
    assert.equal(new Set(texts).size, texts.length,
      `chapter ${id} has duplicate choice text`);
  }
}

function stagePackage(mutatePackage, mutateChapter) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ce-expansion-'));
  const pkg = JSON.parse(fs.readFileSync(packagePath, 'utf8'));
  for (const entry of pkg.chapters) {
    const chapter = JSON.parse(fs.readFileSync(path.join(expansionDir, entry.file), 'utf8'));
    if (mutateChapter) mutateChapter(chapter, entry, dir);
    fs.writeFileSync(path.join(dir, entry.file), JSON.stringify(chapter, null, 2));
  }
  if (mutatePackage) mutatePackage(pkg);
  fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify(pkg, null, 2));
  return dir;
}

test('expansion chapters conform to the narrative schema', () => {
  const loaded = loadExpansionPackage(packagePath);
  assert.equal(loaded.chapters.length, 15);
  assert.deepEqual(loaded.chapters.map(({ chapter }) => chapter.id), EXPECTED_CHAPTER_IDS);
  for (const { chapter } of loaded.chapters) {
    const valid = validateSchema(chapter);
    assert.equal(valid, true, valid ? '' : JSON.stringify(validateSchema.errors));
    assert.equal(chapter.id, chapter.number);
    assert.equal(typeof chapter.title, 'string');
    assert.equal(Array.isArray(chapter.choices), true);
  }
});

test('expansion text is normalized prose', () => {
  const loaded = loadExpansionPackage(packagePath);
  for (const { chapter } of loaded.chapters) {
    assertNormalizedText(chapter.text, chapter.title);
    assert(!chapter.text.includes('\n\n\n'));
    for (const paragraph of chapter.text.split('\n\n')) {
      assert(!paragraph.includes('\n'), `${chapter.title} has a hard line break`);
    }
    assert(!chapter.text.includes('-\n'), `${chapter.title} has a soft-hyphen line break`);
  }
});

test('expansion chapters are within the target length and paragraph range', () => {
  const loaded = loadExpansionPackage(packagePath);
  assert.equal(loaded.chapters.length, 15);
  for (const { chapter } of loaded.chapters) {
    const words = chapter.text.split(/\s+/).filter(Boolean).length;
    const paragraphs = chapter.text.split('\n\n').length;
    assert(words >= 180 && words <= 350,
      `${chapter.title} has ${words} words, expected 180-350`);
    assert(paragraphs >= 3 && paragraphs <= 5,
      `${chapter.title} has ${paragraphs} paragraphs, expected 3-5`);
  }
});

test('proposed graph is complete, acyclic, and preserves the baseline', () => {
  const { metrics, terminals, longestPath, chapters, proposedGraph } = loadValidated();

  assert.equal(chapters.length, 15);
  assert.equal(metrics.chapterCount, 21);
  assert.equal(metrics.choiceCount, 35);
  assert.equal(metrics.terminalCount, 5);
  assert.deepEqual(terminals, EXPECTED_TERMINALS);
  assert.equal(metrics.longestPathEdges, 15);
  assert.deepEqual(longestPath, EXPECTED_LONGEST_PATH);
  assert.equal(metrics.unreachable.length, 0);
  assert.ok(metrics.pathCount > 10, `expected more than ten simple paths, got ${metrics.pathCount}`);

  assertGraphIsCoherent(proposedGraph);

  // The live graph must not be mutated by building a proposal.
  assert.equal(Object.keys(baseline).length, 6);
  assert.equal(baseline[3].choices.length, 2);
  assert.equal(baseline[6].choices.length, 1);
});

test('rejects a hard-wrapped expansion paragraph', () => {
  const dir = stagePackage(null, (chapter, entry) => {
    if (entry.id === 7) chapter.text = chapter.text.replace('\n\n', '\n');
  });

  assert.throws(
    () => loadExpansionPackage(path.join(dir, 'package.json')),
    /hard line break/,
    'expected the normalizer test to reject a hard wrap'
  );
  fs.rmSync(dir, { recursive: true, force: true });
});

test('rejects an insertion that is not additive', () => {
  const dir = stagePackage((pkg) => {
    pkg.insertions[0].atIndex = 0;
  });

  assert.throws(
    () => validateExpansionPackage(loadExpansionPackage(path.join(dir, 'package.json')), {
      baseline,
      expectedTerminals: EXPECTED_TERMINALS
    }),
    /must be additive/,
    'expected the insertion guard to reject a non-additive edit'
  );
  fs.rmSync(dir, { recursive: true, force: true });
});

test('rejects an expansion choice that points at a missing chapter', () => {
  const dir = stagePackage(null, (chapter, entry) => {
    if (entry.id === 7) chapter.choices[0].nextChapter = 99;
  });

  assert.throws(
    () => validateExpansionPackage(loadExpansionPackage(path.join(dir, 'package.json')), {
      baseline,
      expectedTerminals: EXPECTED_TERMINALS
    }),
    /missing chapter 99/,
    'expected the graph validator to reject a dangling edge'
  );
  fs.rmSync(dir, { recursive: true, force: true });
});

test('rejects an invalid expansion package rather than serving it', () => {
  const dir = stagePackage((pkg) => {
    pkg.insertions[0].choice.nextChapter = 99;
  });

  assert.throws(
    () => validateExpansionPackage(loadExpansionPackage(path.join(dir, 'package.json')), {
      baseline,
      expectedTerminals: EXPECTED_TERMINALS
    }),
    /unknown chapter 99/,
    'expected the validator to reject an insertion at an unknown chapter'
  );
  fs.rmSync(dir, { recursive: true, force: true });
});