# Expansion package (default)

This directory contains fifteen expansion chapters for the six-chapter Aegis
Core baseline. The package is composed onto a validated clone of the baseline by
default. Only explicit falsey values for `EXPANSIONS_ENABLED` (`0`, `false`,
`no`, `off`, or an empty string) opt back to the six-chapter baseline. The
baseline object is never mutated.

## What is here

| File | Purpose |
|---|---|
| `narrative.schema.json` | JSON Schema (draft-07) for a chapter: id/number, title, normalized prose, choices, optional interactive element. |
| `validateNarrative.js` | Dependency-free semantic validator: normalized text, additive insertions, graph reachability, cycles, terminals, longest path, baseline prefixes. Also a CLI (`node src/content/validateNarrative.js <package.json>`). |
| `chapter-07-the-null-sink.json` | Chapter 7, "The Null-Sink" (318 words). |
| `chapter-08-the-mirror-layer.json` | Chapter 8, "The Mirror Layer" (349 words). |
| `chapter-09-the-quorum-that-forgot.json` | Chapter 9, "The Quorum That Forgot" (260 words). |
| `chapter-10-the-test-vector.json` | Chapter 10, "The Test Vector" (241 words), including the `G-2029-051` governance vote. |
| `chapter-11-the-reading-room.json` | Chapter 11, "The Reading Room" (225 words), with the `chapter11_evidence_ledger` JavaScript lesson. |
| `chapter-12-the-third-reading.json` | Chapter 12, "The Third Reading" (225 words), with the `chapter12_pattern_check` JavaScript lesson and the hand-off choice to chapter 13. |
| `chapter-13-the-next-frame.json` | Chapter 13, "The Next Frame" (234 words), with the `chapter13_frame_sequence` JavaScript lesson and choices to 14 and 15. |
| `chapter-14-the-consensus-reborn.json` | Chapter 14, "The Consensus Reborn" (195 words), terminal, with the `chapter14_quorum_reconciliation` JavaScript lesson. |
| `chapter-15-the-echo-s-witness.json` | Chapter 15, "The Echo's Witness" (192 words), with the `chapter15_ring_drain` JavaScript lesson and a hand-off choice to chapter 16. |
| `chapter-16-the-correction-window.json` | Chapter 16, "The Correction Window" (256 words), with the `chapter16_correction_window` JavaScript lesson. |
| `chapter-17-the-unregistered-node.json` | Chapter 17, "The Unregistered Node" (228 words), with the `chapter17_unregistered_voters` JavaScript lesson. |
| `chapter-18-the-backpressure.json` | Chapter 18, "The Backpressure" (204 words), with the `chapter18_backpressure` JavaScript lesson. |
| `chapter-19-the-second-witness.json` | Chapter 19, "The Second Witness" (220 words), with the `chapter19_hash_chain` JavaScript lesson. |
| `chapter-20-the-ledger-of-gaps.json` | Chapter 20, "The Ledger of Gaps" (203 words), terminal, with the `chapter20_gap_audit` JavaScript lesson. |
| `chapter-21-the-fission-point.json` | Chapter 21, "The Fission Point" (271 words), terminal, with the `chapter21_fission_point` JavaScript lesson. |
| `package.json` | Package metadata and the additive insertion map. |

## Composition and insertion map

The package is additive. Every existing chapter keeps its existing choices in
order; the new choices are appended at the end. The package inserts two choices:

| Insert after | Existing choices | New choice | Target |
|---|---|---|---|
| Chapter 3 | 0 alert Elias → 2; 1 patch manually → 6 | "Trace the leak to the null-sink" | 7 |
| Chapter 6 | 0 discuss with Elias → 2 | "Ask Elias about the Mirror Layer" | 8 |

Chapter 8's third choice ("Wake the Mirror Layer and ask what it remembers") is
authored directly in `chapter-08-the-mirror-layer.json` because insertions
target baseline chapters only.

The composed graph is 21 chapters, 35 choices, and 5 terminals (4, 5, 14,
20, and 21). The longest path is fifteen edges
(`1 > 3 > 7 > 6 > 8 > 9 > 10 > 11 > 12 > 13 > 15 > 16 > 17 > 18 > 19 > 20`),
and there are 305 distinct simple paths. Chapters 9-15 add the quorum deadlock,
the test-vector vote, the reading room, the third reading, the next-frame
continuation, and the ending at 14; chapter 15 now hands the witness record to
chapter 16 instead of ending. Chapters 16-20 add the correction window, the
unregistered node, backpressure, the second witness, and the final audit, with
one new terminal (20). Chapter 19 now offers a third choice to chapter 21, and
chapter 21 is the fifth terminal. Chapter 10 carries the second governance vote,
`G-2029-051`, with two options and choices that advance to chapters 11 and 12.
Chapter 12 now carries the pattern-check lesson and a single choice to chapter
13; chapter 13 branches to 14 and 15. Chapter 8 also carries a JavaScript
lesson (`chapter8_frozen_loop`) beside its three choices, so every expansion
chapter except the vote chapter 10 has an in-story coding exercise.

Every existing baseline path remains available. Choice indices 0 and 1 on
chapters 3 and 6 are untouched, so the existing integration test's
`chapterId: 3, choiceIndex: 1` and `chapterId: 6, choiceIndex: 0` flows stay
valid.

## Why these chapters

They bridge the six-chapter graph and the 40-entry manuscript without merging
the two text sources. Chapter 7 explains the null-sink that chapter 6 only
names; chapter 8 makes the Mirror Layer (a manuscript concept, and the
manuscript's 44.3% Byzantine consensus figure) a choice rather than a
set-piece. Chapters 9-15 turn the quorum deadlock, the first run's test vector,
the reading room, the third reading, the next-frame continuation, and the two
new endings into a short final act, with four distinct endings: chapter 4
(centralization), chapter 5 (resilience), chapter 14 (the consensus reborn),
and chapter 15 (the Echo's witness), and chapter 21 (the Fission Point). The chapters use the graph's present-tense,
second-person voice and
the existing technical vocabulary (FramePool, AF_XDP, BFT threshold, eBPF,
null-sink, mirror layer, observability). Chapter 7 also carries a display-only
Go snippet in the same shape as chapter 1's `code_snippet`, while chapters 7,
9, and 11-15 carry chapter-linked JavaScript lessons in the shared sandbox
catalog.

## Validation

From `backend/`:

```bash
npm run content:validate
# OK: 21 chapters, 35 choices, 5 terminals, longest path 15 edges
# (1 > 3 > 7 > 6 > 8 > 9 > 10 > 11 > 12 > 13 > 15 > 16 > 17 > 18 > 19 > 20)

npm run audit-narrative
# 21 chapters, 35 choices, terminals 4, 5, 14, 20, 21, 21/21 reachable
# Longest path: 15 edges (16 chapters)

EXPANSIONS_ENABLED=0 npm run audit-narrative
# 6 chapters, 7 choices, terminals 4, 5, 6/6 reachable
# Longest path: 4 edges (5 chapters)
```

The content and loader tests do not need a database:

```bash
node --test test/expansion-content.test.js test/narrative-loader.test.js
```

`npm test` also runs `test/core-loop.test.js` against PostgreSQL, so it needs
the database reachable. `test/expansion-content.test.js` covers schema,
normalized prose, word/paragraph ranges, graph completeness, rejection cases,
and the coherent expanded graph. `test/narrative-loader.test.js` covers the
default expansion, explicit opt-out baseline, non-mutation, manifest metadata,
flag parsing, and invalid-package rejection. The content/loader tests do not
need a database; the integration file does.

## Content-loading path (implemented)

The package is the first slice of a two-collection content model:

1. **Interactive graph** — branching, source of truth for play. A chapter has
   an id, a normalized `text` (blank lines between paragraphs, no hard wraps,
   no soft-hyphen breaks), zero or more choices, and an optional display-only
   interactive element. Choices may carry `optionId` for a governance vote.
2. **Manuscript** — linear, source of truth for the PDF/reader. It has its own
   40-entry manifest and per-chapter bodies; it is not merged into the
   interactive graph because the texts differ.

`backend/src/narrative-loader.js` reads the package, runs
`validateExpansionPackage` (schema, additive insertions, reachability, cycles,
terminals, longest path), and composes the result onto a clone of the baseline.
Expansions are enabled by default; set `EXPANSIONS_ENABLED` to an explicit
falsey value (`0`, `false`, `no`, `off`, or an empty string) to serve the
six-chapter baseline. The server uses the loaded graph for `/chapter/:id`,
`/choice`, and `/admin/chapters`; `GET /api/narrative/manifest` reports the
active source and graph counts. The package is validated at load time and fails
fast if it is invalid. `test/narrative-loader.test.js` covers the default
expansion, explicit opt-out baseline, non-mutation, manifest metadata, and
invalid-package paths, and `test/e2e-expansions.cjs` covers the UI flows.

For the manuscript, `GET /api/manuscript` is an index (ids, titles, pages,
normalized word counts, per-entry and source sha256), and
`GET /api/manuscript/:id` returns one normalized body. `src/manuscript-data.js`
verifies every body hash against the manifest, and
`npm run content:manuscript:check` fails if the generated files are stale.

## Audit notes this package addresses

- The baseline audit CLI now walks the composed graph through
  `narrative-loader.js` and reports chapters, choices, terminals,
  reachable/unreachable chapters, dangling edges, cycles, and the longest path.
  It works with expansions on and off. The validator adds reachability,
  duplicate option id, duplicate choice text, dangling edge, cycle,
  terminal-set, longest-path, and additive-prefix checks that the older
  baseline-only audit did not perform.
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
  page-break fixes. The extracted text also contains 118 line-break
  candidates (108 soft-hyphen breaks: 101 joins and 7 allowlisted compounds
  kept; 10 em-dash line breaks); because the reader uses
  `white-space: pre-wrap`, those breaks render as a fixed-width column. The
  first normalization pass should join hard wraps, review the hyphen breaks
  (real compounds vs. broken words), and serve normalized prose. That
  follow-up is implemented in `backend/src/manuscript-normalize.js` with a
  committed review list (`manuscript.dehyphenation-review.json`); the expansion
  package itself still uses clean authored prose so the schema can enforce the
  target format.