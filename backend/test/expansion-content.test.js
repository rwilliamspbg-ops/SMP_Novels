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

function loadValidated() {
  const loaded = loadExpansionPackage(packagePath);
  for (const { chapter } of loaded.chapters) {
    const valid = validateSchema(chapter);
    assert.equal(valid, true, valid ? '' : JSON.stringify(validateSchema.errors));
  }
  return validateExpansionPackage(loaded, { baseline });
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
  assert.equal(loaded.chapters.length, 2);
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

test('proposed graph is complete, acyclic, and preserves the baseline', () => {
  const { metrics, terminals, longestPath, chapters } = loadValidated();

  assert.equal(chapters.length, 2);
  assert.equal(metrics.chapterCount, 8);
  assert.equal(metrics.choiceCount, 13);
  assert.equal(metrics.terminalCount, 2);
  assert.deepEqual(terminals, [4, 5]);
  assert.equal(metrics.longestPathEdges, 6);
  assert.deepEqual(longestPath, [1, 3, 7, 6, 8, 2, 4]);
  assert.equal(metrics.unreachable.length, 0);
  assert.ok(metrics.pathCount > 10, `expected more than ten simple paths, got ${metrics.pathCount}`);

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
    () => validateExpansionPackage(loadExpansionPackage(path.join(dir, 'package.json')), { baseline }),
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
    () => validateExpansionPackage(loadExpansionPackage(path.join(dir, 'package.json')), { baseline }),
    /missing chapter 99/,
    'expected the graph validator to reject a dangling edge'
  );
  fs.rmSync(dir, { recursive: true, force: true });
});