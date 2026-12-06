'use strict';

/**
 * Manuscript normalization and manifest construction.
 *
 * The committed `content/manuscript.json` is a PDF extraction. Its prose is
 * hard-wrapped at the PDF column width and contains 118 line-break candidates
 * (108 soft-hyphen breaks: 101 joins and 7 allowlisted compounds kept; plus
 * 10 em-dash line breaks). The reader must not render that extraction verbatim.
 *
 * Normalization is deliberately explicit:
 *   - hard wraps inside a prose paragraph are joined with a single space;
 *   - a small allowlist of real compounds keeps its hyphen (half-sleep,
 *     quantum-resistant, meta-layer, enterprise-grade, memory-hard,
 *     court-room, strong-arming);
 *   - every other hyphen break is a line-break artifact and is joined;
 *   - `--` at a line break is an em dash and is kept as an em dash;
 *   - short block paragraphs (terminal output, an address, a shell snippet)
 *     are preserved as separate lines/paragraphs instead of being run together.
 *
 * The build script publishes a complete review list of every candidate, so no
 * dehyphenation is silent. `content:manuscript:check` regenerates the manifest,
 * bodies, and review file and fails if any committed file differs.
 */

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const NORMALIZATION_VERSION = '2.0.0';
const SCHEMA_VERSION = '2.0.0';

// Compounds that are intentionally hyphenated in the prose. Anything not in
// this set with a line break after the hyphen is treated as a PDF line-break
// artifact. The list is auditable and small on purpose.
const KEEP_COMPOUNDS = new Set([
  'half-sleep',
  'quantum-resistant',
  'meta-layer',
  'enterprise-grade',
  'memory-hard',
  'court-room',
  'strong-arming'
]);

function sha256(value) {
  return crypto.createHash('sha256').update(value).digest('hex');
}

function countWords(text) {
  return String(text).split(/\s+/).filter(Boolean).length;
}

function lastToken(line) {
  const match = String(line).match(/\S*$/);
  return match ? match[0] : '';
}

function firstToken(line) {
  const match = String(line).match(/^\s*(\S+)/);
  return match ? match[1] : '';
}

function looksLikeBlock(lines) {
  if (lines.length < 3) return false;
  const trimmed = lines.map((line) => line.trim());
  const average = trimmed.reduce((sum, line) => sum + line.length, 0) / trimmed.length;
  const shortRatio = trimmed.filter((line) => line.length < 50).length / trimmed.length;
  // Terminal output, an address block, and a shell snippet are short lines.
  // Prose hard wraps average wider than this threshold, so the false-positive
  // risk is deliberately conservative.
  return average < 36 && shortRatio >= 0.75;
}

/**
 * Join soft-hyphen and em-dash line breaks across the whole text.
 * Returns the dehyphenated text plus a complete review of every candidate.
 */
function dehyphenateText(raw) {
  const lines = String(raw).split('\n');
  const review = [];
  let softHyphenBreaks = 0;
  let softHyphensJoined = 0;
  let softHyphensKept = 0;
  let emDashLineBreaks = 0;

  for (let index = 0; index < lines.length; index++) {
    const line = lines[index];
    let nextIndex = index + 1;
    // A PDF extraction can split a word across a paragraph break
    // ("writ-\n\nten"). Look past blank lines so the join still happens.
    while (nextIndex < lines.length && lines[nextIndex].trim() === '') nextIndex++;
    if (nextIndex >= lines.length) continue;
    const next = lines[nextIndex];
    const removed = nextIndex - index;

    if (line.endsWith('--')) {
      emDashLineBreaks += 1;
      const left = lastToken(line).replace(/--$/, '');
      const right = firstToken(next);
      review.push({
        line: index + 1,
        left,
        right,
        action: 'em-dash',
        token: `${left}--${right}`,
        reason: 'em-dash'
      });
      lines[index] = line + next;
      lines.splice(index + 1, removed);
      index -= 1;
      continue;
    }

    if (!line.endsWith('-')) continue;

    const left = lastToken(line).replace(/-+$/, '');
    const right = firstToken(next);
    if (!left || !right) continue;

    const hyphenated = `${left}-${right}`;
    const keep = KEEP_COMPOUNDS.has(hyphenated.toLowerCase());
    softHyphenBreaks += 1;
    if (keep) softHyphensKept += 1;
    else softHyphensJoined += 1;

    review.push({
      line: index + 1,
      left,
      right,
      action: keep ? 'keep' : 'join',
      token: keep ? hyphenated : left + right,
      reason: keep ? 'allowlisted-compound' : 'line-break-artifact'
    });

    lines[index] = keep ? line + next : line.slice(0, -1) + next;
    lines.splice(index + 1, removed);
    index -= 1;
  }

  return {
    text: lines.join('\n'),
    review,
    counts: {
      softHyphenBreaks,
      softHyphensJoined,
      softHyphensKept,
      emDashLineBreaks
    }
  };
}

/**
 * Normalize one chapter's extracted prose.
 *
 * @param {string} raw extracted text from manuscript.json
 * @returns {{text: string, review: object}} normalized prose and its review/stats
 */
function normalizeManuscriptText(raw) {
  const source = String(raw).replace(/\r\n?/g, '\n');
  const dehyphenated = dehyphenateText(source);
  const paragraphs = dehyphenated.text.split(/\n{2,}/);
  const output = [];
  let hardWrapsJoined = 0;
  let blockParagraphs = 0;
  let blockLines = 0;

  for (const paragraph of paragraphs) {
    if (paragraph.trim() === '') continue;
    const lines = paragraph.split('\n').map((line) => line.trim()).filter(Boolean);
    if (lines.length === 0) continue;

    if (looksLikeBlock(lines)) {
      blockParagraphs += 1;
      blockLines += lines.length;
      // Preserve intentional short lines as their own paragraphs.
      output.push(...lines);
      continue;
    }

    if (lines.length > 1) hardWrapsJoined += lines.length - 1;
    output.push(lines.join(' '));
  }

  const text = output.join('\n\n');
  return {
    text,
    review: {
      ...dehyphenated.counts,
      breaks: dehyphenated.review,
      hardWrapsJoined,
      blockParagraphs,
      blockLines,
      paragraphsBefore: paragraphs.length,
      paragraphsAfter: output.length
    }
  };
}

function bodyFilename(id) {
  if (id === 'prologue' || id === 'epilogue') return `${id}.json`;
  const numeric = Number(id);
  if (!Number.isInteger(numeric) || numeric < 1) {
    throw new Error(`Invalid manuscript chapter id: ${id}`);
  }
  return `${String(numeric).padStart(2, '0')}.json`;
}

function sum(values) {
  return values.reduce((total, value) => total + value, 0);
}

/**
 * Build the manifest and in-memory bodies from the extracted manuscript object.
 *
 * @param {object} manuscript parsed content/manuscript.json
 * @param {{sourcePath?: string, root?: string}} options
 * @returns {{manifest: object, bodies: Map<string, object>, review: object}}
 */
function buildManuscriptPackage(manuscript, options = {}) {
  const sourcePath = options.sourcePath
    ? path.resolve(options.sourcePath)
    : path.join(__dirname, 'content', 'manuscript.json');
  const root = options.root ? path.resolve(options.root) : path.dirname(sourcePath);
  const sourceRaw = fs.readFileSync(sourcePath);
  const parsed = JSON.parse(sourceRaw);
  const sourceLabel = path.relative(root, sourcePath).split(path.sep).join('/');

  const bodies = new Map();
  const chapters = [];
  const reviewBreaks = [];
  let hardWrapsJoined = 0;
  let blockParagraphs = 0;
  let blockLines = 0;
  let softHyphenBreaks = 0;
  let softHyphensJoined = 0;
  let softHyphensKept = 0;
  let emDashLineBreaks = 0;

  for (const entry of parsed.chapters) {
    const normalized = normalizeManuscriptText(entry.text);
    const filename = bodyFilename(entry.id);
    const digest = sha256(normalized.text);
    bodies.set(filename, {
      id: entry.id,
      sha256: digest,
      text: normalized.text
    });

    hardWrapsJoined += normalized.review.hardWrapsJoined;
    blockParagraphs += normalized.review.blockParagraphs;
    blockLines += normalized.review.blockLines;
    softHyphenBreaks += normalized.review.softHyphenBreaks;
    softHyphensJoined += normalized.review.softHyphensJoined;
    softHyphensKept += normalized.review.softHyphensKept;
    emDashLineBreaks += normalized.review.emDashLineBreaks;

    for (const break_ of normalized.review.breaks) {
      reviewBreaks.push({ id: entry.id, ...break_ });
    }

    const words = countWords(normalized.text);
    const sourceWords = countWords(entry.text);
    chapters.push({
      id: entry.id,
      number: entry.number,
      title: entry.title,
      page: entry.page,
      sourceWords,
      declaredWords: entry.words,
      words,
      wordDelta: words - entry.words,
      sourceWordDelta: sourceWords - entry.words,
      sha256: digest,
      body: `bodies/${filename}`,
      softHyphenBreaks: normalized.review.softHyphenBreaks,
      softHyphensJoined: normalized.review.softHyphensJoined,
      softHyphensKept: normalized.review.softHyphensKept,
      emDashLineBreaks: normalized.review.emDashLineBreaks,
      blockParagraphs: normalized.review.blockParagraphs
    });
  }

  const manifest = {
    schemaVersion: SCHEMA_VERSION,
    normalizationVersion: NORMALIZATION_VERSION,
    entryCount: chapters.length,
    chapterCount: chapters.length,
    wordCount: sum(chapters.map((chapter) => chapter.words)),
    declaredWordCount: sum(chapters.map((chapter) => chapter.declaredWords)),
    sourceWordCount: sum(chapters.map((chapter) => chapter.sourceWords)),
    source: {
      file: sourceLabel,
      sha256: sha256(sourceRaw),
      bytes: sourceRaw.length
    },
    normalization: {
      hardWrapsJoined,
      blockParagraphs,
      blockLines,
      softHyphenBreaks,
      softHyphensJoined,
      softHyphensKept,
      emDashLineBreaks,
      keepCompounds: [...KEEP_COMPOUNDS].sort(),
      policy: 'Join hard wraps; join non-allowlisted hyphen breaks; keep allowlisted compounds and em dashes; preserve short block paragraphs.'
    },
    chapters
  };

  const review = {
    schemaVersion: SCHEMA_VERSION,
    normalizationVersion: NORMALIZATION_VERSION,
    source: sourceLabel,
    entries: parsed.chapters.length,
    softHyphenBreaks,
    softHyphensJoined,
    softHyphensKept,
    emDashLineBreaks,
    keepCompounds: [...KEEP_COMPOUNDS].sort(),
    note: 'Every hyphen/line-break candidate is listed. Actions are join, keep (allowlisted compound), or em-dash. Regenerate with npm run content:manuscript.',
    breaks: reviewBreaks
  };

  return { manifest, bodies, review };
}

module.exports = {
  NORMALIZATION_VERSION,
  SCHEMA_VERSION,
  KEEP_COMPOUNDS,
  bodyFilename,
  buildManuscriptPackage,
  countWords,
  dehyphenateText,
  looksLikeBlock,
  normalizeManuscriptText,
  sha256
};