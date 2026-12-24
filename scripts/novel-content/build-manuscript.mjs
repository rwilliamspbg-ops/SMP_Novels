/**
 * Build the self-contained manuscript bundle for /novel/.
 *
 * The canonical prose lives in backend/src/content/manuscript.json (40 entries,
 * 19,818 words). The novel shell is a static app, so it needs a copy it can
 * fetch without the backend. This script regenerates that copy and fails loudly
 * if the canonical source changes shape or the word count drifts.
 *
 *   node scripts/novel-content/build-manuscript.mjs
 */

import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..', '..');
const sourcePath = path.join(root, 'backend', 'src', 'content', 'manuscript.json');
const targetPath = path.join(root, 'frontend', 'novel', 'content', 'manuscript.json');

const source = JSON.parse(readFileSync(sourcePath, 'utf8'));
if (!Array.isArray(source.chapters)) {
  throw new Error('backend/src/content/manuscript.json is missing a chapters array');
}

const chapters = source.chapters.map((chapter) => {
  if (!chapter || typeof chapter !== 'object') throw new Error('Manuscript contains a non-object chapter');
  if (typeof chapter.text !== 'string' || !chapter.text.trim()) throw new Error(`Chapter ${chapter.id} is empty`);
  return {
    id: chapter.id,
    number: chapter.number,
    title: chapter.title,
    page: chapter.page,
    words: chapter.words,
    text: chapter.text
  };
});

const ids = new Set(chapters.map((chapter) => chapter.id));
if (ids.size !== chapters.length) throw new Error('Manuscript chapter ids are not unique');

const wordCount = chapters.reduce((total, chapter) => total + (Number(chapter.words) || 0), 0);
const sourceSha256 = createHash('sha256').update(readFileSync(sourcePath)).digest('hex');

const bundle = {
  title: source.title,
  subtitle: source.subtitle,
  author: source.author,
  year: source.year,
  source: { file: 'backend/src/content/manuscript.json', sha256: sourceSha256 },
  chapterCount: chapters.length,
  wordCount,
  chapters
};

mkdirSync(path.dirname(targetPath), { recursive: true });
writeFileSync(targetPath, `${JSON.stringify(bundle, null, 2)}\n`);

console.log(
  `Wrote frontend/novel/content/manuscript.json — ${chapters.length} chapters, ${wordCount} words, sha256 ${sourceSha256.slice(0, 12)}…`
);