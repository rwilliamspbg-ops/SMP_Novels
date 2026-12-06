# Content audit: six-chapter graph and 40-entry manuscript

Scope: `backend/src/narrativeData.js` (the live six-chapter interactive graph),
`backend/src/content/manuscript.json` (the 40-entry extraction of
`THE_COGNOSCENT_ECHO.pdf`), the routes that serve them, and the frontend
reader. Method: static graph analysis, PDF text extraction with
`pdftotext -layout`, regeneration of the committed JSON with the existing
extraction helper, and the test suite in an isolated worktree.

## 1. Six-chapter graph

| Metric | Result |
|---|---|
| Chapters | 6 |
| Choices | 7 |
| Terminals | 2 (chapters 4 and 5) |
| Distinct simple paths | 6 |
| Reachable from chapter 1 | All 6 |
| Dangling `nextChapter` edges | 0 |
| Duplicate option IDs | 0 |
| Cycles | 0 |
| Longest path | 4 edges / 5 chapters: `1 > 3 > 6 > 2 > 4` |
| Mandatory chapters | 1 and 2 |
| Optional chapters | 3, 4, 5, 6 |
| Interactive elements | Chapter 1 `code_snippet` (`chapter1_framepool`); chapter 2 `governance_vote` (`G-2029-047`) |

The graph is structurally sound: every chapter is reachable, every edge
resolves, and the two terminals are the only dead ends. The existing
`npm run audit-narrative` confirms 6/6 visited and 2 terminals.

### Findings

1. **Chapter 2 governance metadata contradicts its choices (medium).**
   The chapter's choices are "Suggest lowering the threshold" (option 1) and
   "Argue for higher resilience" (option 2). The `governance_vote` element's
   `options` are "Maintain 55.5% Threshold" and "Lower to 40% for speed."
   The option IDs line up numerically, but the semantics do not: the
   "lowering" choice is paired with "maintain," and the "resilience" choice
   with "lower for speed." The frontend renders the choices, not
   `interactiveElement.options`, so the reader is not misled today; the
   metadata is dead and contradictory. Fix: derive vote options from the
   choices, or remove `options` and treat the choices as the single source.
2. **Chapter 1 `validationRules` is dead metadata (low).** The frontend copies
   the code snippet and does not evaluate `validationRules`. It is
   illustrative, not executable. Either wire it into a real sandbox (out of
   scope for this prototype) or remove it from the schema.
3. **The audit CLI is weaker than the docs imply (medium).**
   `audit_narrative.js` reports visited chapters, terminals, and unreachable
   chapters only. It does not detect dangling edges, duplicate option IDs,
   cycles, longest paths, or choice-index stability. A content-loading path
   needs a graph validator with those checks; the new package validator is a
   template.
4. **No startup/content validation (medium).** The graph is a module object.
   A malformed `nextChapter` or duplicate option ID is a runtime 404 or a
   silently wrong vote, not a boot failure. A schema/validator gate at load
   time would fail fast.
5. **Three narrative sources (medium).** The live graph, the 40-entry
   manuscript, and `content/chapters/*.md` (unloaded design notes with an
   apartment/Mirror Layer/DAO premise) share characters and themes but not
   text. NARRATIVE.md is explicit that the design files are not runtime
   content, but the repo still has three sources of truth. Retire or clearly
   label the design files before a content-authoring path is built.
6. **Docs drift (low).** README.md and ROADMAP.md say `npm test` is 4/4; the
   base branch already has 5 core-loop tests, and this change brings it to
   11. The root docs should be updated when the content path lands.

## 2. 40-entry manuscript

The manifest has 40 entries: prologue + 38 numbered chapters + epilogue.
It is a PDF extraction, not an authored content file.

| Metric | Result |
|---|---|
| Entries | 40 (prologue, 1-38, epilogue) |
| Declared / actual words | 19,818 / 19,818 |
| Full PDF word count | 20,383 |
| Words outside chapter entries | 565 (2.8%; front matter, TOC, running heads) |
| Physical / printed pages | 113 / 107 (last content page) |
| Paragraphs | 450 (avg 11.2 per entry) |
| Soft-hyphen line breaks (`-\n`) | 118 across 35 entries |
| Mid-sentence hard line breaks | ~1,615 (heuristic) |
| Empty entries | 0 |
| Duplicate IDs | 0 |
| Page starts | unique, monotonic |
| Word-count mismatches | 15 entries; 5 are >2 words (5: -3, 8: -5, 10: -4, 16: -3, 26: -4); 1 is -2; 9 are off by one |
| Placeholders / control characters | 0 |

The committed JSON regenerates byte-for-byte from the PDF with the existing
extraction helper (verified: same 129,321 bytes, 40 entries, 19,818 words).
That helper is outside the repository and hardcodes page-break fixes
(`T\nThe sound`, `ix months`, `S overlooking`, etc.). Reproducibility is
therefore real but not auditable from the repo.

### Findings

1. **The reader renders PDF hard wraps (high).**
   `.manuscript-text { white-space: pre-wrap; }` and
   `el('manuscript-text').textContent = chapter.text` preserve every extraction
   newline. With ~1,615 mid-sentence hard breaks, the manuscript reads as a
   fixed-width terminal extract, not prose. This is the highest-impact
   content-loading defect.
2. **Soft-hyphen breaks need review, not blind joining (medium).**
   118 `-\n` breaks include both real compounds (e.g. `Omni-Corp`) and
   broken words (e.g. `fail-ures`). A naive global join would corrupt
   compounds. Use a reviewable list or a language-aware dehyphenation pass,
   and keep the raw extraction for provenance.
3. **The manifest is a single 129 KB blob (medium).**
   `/api/manuscript` returns every chapter body; the client loads the full
   book, then fetches one chapter redundantly. There is no content hash,
   normalization version, part/section metadata, or end page. A manifest +
   per-chapter body split would let the reader fetch only what it shows and
   give CI something stable to validate.
4. **The extraction helper is not in the repo (medium).**
   The committed JSON is reproducible only with an external script and a
   working `pdftotext`. If the PDF becomes the source of truth, the helper,
   its page map, and its fixes need to be versioned and hash-pinned.
5. **The "Complete Manuscript" label is slightly broad (low).**
   565 PDF words sit outside the 40 chapter entries. That is acceptable for a
   chapter-level reader, but the manifest should distinguish front matter,
   chapters, and back matter rather than implying every PDF word is a
   chapter.
6. **No link between the graph and the manuscript (informational).**
   NARRATIVE.md is explicit that they are separate. That is the right call
   for now: the texts differ. Link them through shared universe metadata
   (characters, terms, continuity facts), not by merging text.

## 3. Proposed content-loading / schema path

Two collections, not one:

1. **Interactive graph** — branching, source of truth for play.
   Chapter = `{id, number, title, text, choices[], interactiveElement?}`.
   `text` is normalized prose: blank lines between paragraphs, no hard wraps,
   no soft-hyphen breaks. Choices carry `text`, `nextChapter`, and an optional
   `optionId` for governance votes. Additive insertions only in the first
   migration; existing choice indices 0..n-1 stay stable.
2. **Manuscript** — linear, source of truth for the PDF/reader.
   Manifest = metadata, counts, source hash, normalization version, per-entry
   `{id, number, title, pageStart, pageEnd, words, sha256}`. Bodies live
   separately (one file per chapter or a normalized JSON document), fetched
   on demand.

Loader and serving:

- Read the manifest first; validate it; fetch only the requested body.
- `GET /api/manuscript` returns the index (metadata only);
  `GET /api/manuscript/:id` returns the body. Optional `?include=body` for
  the full book. Add ETag/Last-Modified and a content hash.
- Keep `/admin/chapters` read-only until writes have a schema and an audit
  trail. The current admin surface is read-only, which is correct.

Validation and migration:

- JSON Schema for the chapter/package shape, plus a semantic graph validator:
  unique IDs, resolvable targets, reachability, explicit terminals, no cycles
  unless allowed, option ID uniqueness, baseline prefix stability, word counts,
  normalized text. Run it in CI and at boot (warn in production, fail in
  non-production during rollout).
- Keep `narrativeData.js` as v1. Add a loader that can emit a normalized graph
  and compare render-for-render behind a flag. Migrate one chapter at a time.
- For the manuscript, generate normalized per-chapter bodies from the current
  JSON, keep the raw extraction as provenance, and add a lossless check
  (same words, same paragraph count after normalization). Do not silently
  dehyphenate; publish the 118-break review list.
- Add the extraction script to the repo if the PDF is to remain the source of
  truth. Otherwise treat `manuscript.json` as the extraction artifact and the
  PDF as a companion, and say so in the manifest.

## 4. First PR (this change) and wave-2 wiring

First PR: staged, not wired at that time. The live graph was untouched; the
package proved it could be added safely.

- `backend/src/content/narrative.schema.json` — chapter/package schema.
- `backend/src/content/validateNarrative.js` — semantic + graph validator and
  CLI.
- `backend/src/content/expansions/` — chapters 7-8, insertion map, README.
- `backend/test/expansion-content.test.js` — schema, normalization, graph
  proposal, and three rejection cases.
- `backend/package.json` / lockfile — `content:validate`, include the content
  test in `npm test`, Ajv 6.15.0 devDependency.

Verification: `npm run content:validate` reports 8 chapters, 13 choices, 2
terminals, longest path 6 edges (`1 > 3 > 7 > 6 > 8 > 2 > 4`); `npm test`
passes 11/11 (5 integration + 6 content). The live graph still has 6 chapters
and 7 choices; the proposed graph adds chapters 7 and 8 and the new choices
without changing existing indices.

Wave 2 (this branch) wires the package and the manuscript reader:

- `src/narrative-loader.js` reads and validates the package, composes it onto
  a clone of the baseline, and is used by `/chapter/:id`, `/choice`,
  `/admin/chapters`, and `/api/narrative/manifest`. The default remains the
  six-chapter graph; with `EXPANSIONS_ENABLED=1` it serves 8 chapters and 13
  choices, fails fast if the package is invalid, and never mutates the baseline.
- `src/manuscript-normalize.js` and `src/manuscript-data.js` publish 40
  entries and 19,674 normalized words, join 1,576 hard wraps, review all 118
  line-break candidates (108 soft-hyphen: 101 joined + 7 allowlisted compounds
  kept; 10 em-dash), and store per-entry and source sha256 hashes. `/api/manuscript`
  is metadata only; `/api/manuscript/:id` returns a verified body.
- 30 tests: 5 integration + 6 content/schema + 6 manuscript normalization +
  5 narrative-loader + 8 sandbox catalog/assist/rate-limit/blank-lab.
- E2E: the baseline flow now covers the manifest/body split and hashes;
  `test/e2e-expansions.cjs` covers 1 → 3 → 7 → 8 → 5 and 1 → 3 → 6 → 8.
  `.github/workflows/wave2-expansion-e2e.yml` runs the expansion E2E in CI.
- Root README/ROADMAP were updated with these counts and the opt-in flag.

Follow-up PRs, in order:

1. DONE — wired chapters 7-8 behind the loader/feature flag; the baseline E2E
   and the expansion E2E cover the new branch.
2. DONE — normalized the manuscript reader: hard wraps joined, the 118
   hyphen/em-dash candidates reviewed in a committed list, per-chapter bodies
   and manifest hashes added, and `/api/manuscript` split into index + body.
3. Open — add the extraction script and page map to the repo; hash-pin the PDF.
4. Open — fix the chapter 2 option metadata and remove or implement
   `validationRules`.
5. DONE for the expansion and manifest graphs — `content:validate`, the
   normalization/build check, and both E2E flows run in CI; the root counts
   are updated. The live baseline graph still relies on its existing E2E gate.

## 5. Reproduction

```bash
cd backend
npm run content:validate
npm test   # requires PostgreSQL for the integration file
```

The content tests do not need a database. The integration file does.