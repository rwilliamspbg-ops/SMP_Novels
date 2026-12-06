#!/usr/bin/env node
'use strict';

/**
 * Regenerate the manuscript manifest, per-chapter bodies, and the
 * dehyphenation review list from the committed PDF extraction.
 *
 *   node scripts/build-manuscript.js          # write files
 *   node scripts/build-manuscript.js --check   # verify committed files are current
 */

const fs = require('node:fs');
const path = require('node:path');

const { buildManuscriptPackage } = require('../src/manuscript-normalize');

const root = path.join(__dirname, '..');
const sourcePath = path.join(root, 'src', 'content', 'manuscript.json');
const manifestPath = path.join(root, 'src', 'content', 'manuscript.manifest.json');
const reviewPath = path.join(root, 'src', 'content', 'manuscript.dehyphenation-review.json');
const bodiesDir = path.join(root, 'src', 'content', 'manuscript', 'bodies');
const check = process.argv.includes('--check');

function serialize(value) {
  return `${JSON.stringify(value, null, 2)}\n`;
}

function compareFile(label, generated, absolutePath) {
  const generatedText = typeof generated === 'string' ? generated : serialize(generated);
  let existing = null;
  try {
    existing = fs.readFileSync(absolutePath, 'utf8');
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
  if (existing !== generatedText) {
    return { label, absolutePath, exists: existing !== null };
  }
  return null;
}

function main() {
  const manuscript = JSON.parse(fs.readFileSync(sourcePath, 'utf8'));
  const { manifest, bodies, review } = buildManuscriptPackage(manuscript, {
    sourcePath,
    root: path.join(root, 'src')
  });

  const files = new Map();
  files.set(manifestPath, serialize(manifest));
  files.set(reviewPath, serialize(review));
  for (const [filename, body] of bodies) {
    files.set(path.join(bodiesDir, filename), serialize(body));
  }

  if (check) {
    const differences = [];
    for (const [absolutePath, contents] of files) {
      const difference = compareFile(path.relative(root, absolutePath), contents, absolutePath);
      if (difference) differences.push(difference);
    }
    if (differences.length > 0) {
      console.error('Manuscript build is out of date. Run `npm run content:manuscript`:');
      for (const difference of differences) {
        console.error(`  ${difference.exists ? 'changed' : 'missing'}: ${difference.label}`);
      }
      process.exit(1);
    }
    console.log(
      `OK: manifest is current (${manifest.entryCount} entries, ${manifest.wordCount} normalized words, ` +
      `${review.breaks.length} line-break candidates).`
    );
    return;
  }

  fs.mkdirSync(bodiesDir, { recursive: true });
  for (const [absolutePath, contents] of files) {
    fs.mkdirSync(path.dirname(absolutePath), { recursive: true });
    fs.writeFileSync(absolutePath, contents);
  }

  console.log(
    `Wrote ${manifest.entryCount} bodies, manifest, and review list. ` +
    `${manifest.wordCount} normalized words; ` +
    `${review.softHyphensJoined} soft hyphens joined, ${review.softHyphensKept} allowlisted compounds kept, ` +
    `${review.emDashLineBreaks} em-dash line breaks preserved.`
  );
}

main();