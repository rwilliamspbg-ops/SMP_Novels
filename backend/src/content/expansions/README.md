# Staged expansion package

This directory contains two proposed expansion chapters for the six-chapter
Aegis Core graph. They are **staged, not wired into the live runtime**. The
live graph in `backend/src/narrativeData.js` is unchanged by this package.

## What is here

| File | Purpose |
|---|---|
| `narrative.schema.json` | JSON Schema (draft-07) for a chapter: id/number, title, normalized prose, choices, optional interactive element. |
| `validateNarrative.js` | Dependency-free semantic validator: normalized text, additive insertions, graph reachability, cycles, terminals, longest path, baseline prefixes. Also a CLI (`node src/content/validateNarrative.js <package.json>`). |
| `chapter-07-the-null-sink.json` | Chapter 7, "The Null-Sink" (422 words). |
| `chapter-08-the-mirror-layer.json` | Chapter 8, "The Mirror Layer" (409 words). |
| `package.json` | Package metadata and the additive insertion map. |

## Insertion map (proposed)

The package is additive. Every existing chapter keeps its existing choices in
order; the new choices are appended at the end.

| Insert after | Existing choices | New choice | Target |
|---|---|---|---|
| Chapter 3 | 0 alert Elias → 2; 1 patch manually → 6 | "Trace the leak to the null-sink" | 7 |
| Chapter 6 | 0 discuss with Elias → 2 | "Ask Elias about the Mirror Layer" | 8 |

Chapter 7 then offers:

- "Follow the staged frames" → 8
- "Seal the sink and finish the patch" → 6

Chapter 8 then offers:

- "Bring the Mirror Layer back to the DAO" → 2
- "Isolate the Mirror Layer and keep the Echo running" → 5

The proposed graph is 8 chapters, 13 choices, 2 terminals (4 and 5), 6 edges
on the longest path (`1 > 3 > 7 > 6 > 8 > 2 > 4`), and no cycles. Every
existing baseline path remains available. Choice indices 0 and 1 on chapters
3 and 6 are untouched, so the existing integration test's
`chapterId: 3, choiceIndex: 1` and `chapterId: 6, choiceIndex: 0` flows stay
valid.

## Why these chapters

They bridge the six-chapter graph and the 40-entry manuscript without merging
the two text sources. Chapter 7 explains the null-sink that chapter 6 only
names; chapter 8 makes the Mirror Layer (a manuscript concept, and the
manuscript's 44.3% Byzantine consensus figure) a choice rather than a
set-piece. The chapters use the graph's present-tense, second-person voice and
the existing technical vocabulary (FramePool, AF_XDP, BFT threshold,
eBPF, null-sink). Chapter 7 also carries a display-only Go snippet in the same
shape as chapter 1's `code_snippet`.

## Validation

From `backend/`:

```bash
npm run content:validate
# OK: 8 chapters, 13 choices, 2 terminals, longest path 6 edges
# (1 > 3 > 7 > 6 > 8 > 2 > 4)

npm test
# 11 tests: 5 core-loop/integration + 6 content/schema/rejection tests
```

`npm test` runs `test/core-loop.test.js` (against PostgreSQL) and
`test/expansion-content.test.js` (schema, normalized prose, graph proposal,
and three rejection cases). The content tests do not need a database.

## Content-loading/schema path this establishes

The package is the first slice of a two-collection content model:

1. **Interactive graph** — branching, source of truth for play. A chapter has
   an id, a normalized `text` (blank lines between paragraphs, no hard wraps,
   no soft-hyphen breaks), zero or more choices, and an optional display-only
   interactive element. Choices may carry `optionId` for a governance vote.
2. **Manuscript** — linear, source of truth for the PDF/reader. It keeps its
   own 40-entry manifest and per-chapter bodies; it is not merged into the
   interactive graph because the texts differ.

The loader should read a manifest first (metadata, hashes, counts, source
provenance) and fetch only the requested chapter body. Serve
`GET /api/manuscript` as an index, not a 129 KB full-text dump; keep
`GET /api/manuscript/:id` for the body. Add a content hash and normalization
version to the manifest, and run `content:validate` in CI. For the live graph,
keep `narrativeData.js` as v1 until a JSON loader is compared render-for-render
behind a flag; the additive insertion map is the migration path.

## Audit notes this package addresses

- The baseline audit CLI reports reachability and terminals only. It does not
  detect dangling edges, duplicate option ids, cycles, or longest paths. The
  validator here adds those checks and is the template for a graph-level gate.
- Chapter 2's `governance_vote.options` text ("Maintain 55.5% Threshold" /
  "Lower to 40% for speed") does not match the chapter's two choices
  ("Suggest lowering the threshold" / "Argue for higher resilience"). The
  frontend never renders `options`, so the reader is not misled today, but the
  metadata is dead and semantically contradictory. The next schema revision
  should either derive the vote options from the choices or remove the field.
- Chapter 1's `validationRules` is likewise not consumed by the frontend; it
  is illustrative metadata, not an executable check.
- The 40-entry manuscript is a PDF extraction, not an authored content file.
  The committed JSON regenerates byte-for-byte from the PDF with the current
  extraction helper, but that helper is outside the repository and hardcodes
  page-break fixes. The extracted text also contains 118 soft-hyphen line
  breaks and 1,614 mid-sentence hard line breaks; because the reader uses
  `white-space: pre-wrap`, those breaks render as a fixed-width column. The
  first normalization pass should join hard wraps, review the hyphen breaks
  (real compounds vs. broken words), and serve normalized prose. That is a
  follow-up PR; this package intentionally uses clean authored prose so the
  schema can enforce the target format.