# Walkthrough content pipeline (expanded: 37 lessons/guides + wiring)

This directory contains the static content for the 40-entry manuscript walkthrough:
`manifest.json`, `code-beats.json`, the 37 per-chapter lesson/guide envelopes in
`lessons/`, `AUTHORING_CONTRACT.md`, `validate-lesson.js`, `wire-lessons.cjs`,
`validate.js`, and this README.

The canonical story is the full 40-entry manuscript. Chapters 2–38 each have an
authored lesson/guide in `lessons/ch-XX.json`; chapter 1 remains the proposed
pilot fixture. The manifest and code beats are wired to those lessons; the
backend/dev server serves `/api/walkthrough/lessons`; the walkthrough UI opens
the lesson in the CodeMirror editor. See `AUTHORING_CONTRACT.md`.

**Status:** 37/37 lesson/guide files pass `validate-lesson.js`; 37/37 chapters
2–38 beats are wired; full `validate.js` PASS (37 lessons, 37 authored guides +
3 placeholders); backend expansion tests 14/14; E2E 14/14; Docker smoke OK; fresh
review 7 states/0 axe violations (desktop CLS 0.19162 is a tracked residual; see
`docs/walkthrough-review.md`).

## Files

| File | Purpose |
|---|---|
| `manifest.json` | 40 entries in reading order: prologue, chapters 1-38, epilogue. Metadata, hashes, scene, cues, guide status (authored for 2-38, placeholder for prologue/1/epilogue), optional code beat. |
| `code-beats.json` | 38 beats, one per numbered chapter: chapter 1 `proposed` pilot, chapters 2-38 `wired` to authored lessons. |
| `lessons/ch-XX.json` | 37 authored lesson/guide envelopes for chapters 2-38, with chapter metadata, lesson objectives/hints/tests/reference/starter, and guide. |
| `AUTHORING_CONTRACT.md` | Contract and exact shape for the 37 lesson/guide files. |
| `validate-lesson.js` | Per-file and full 37-file validator with executable reference/test checks. |
| `wire-lessons.cjs` | Copies the 37 authored guides into the manifest and wires the 37 beats to their lesson ids. |
| `validate.js` | Full content validator for the manifest, beats, lessons, guides, and backend manuscript. |
| `README.md` | This schema, wiring, and verification note. |

## Source of truth and paths

The canonical text and hashes live in the backend:

- `backend/src/content/manuscript.json` — PDF extraction with the raw `text` per entry.
- `backend/src/content/manuscript.manifest.json` — normalized entries: id, number, title, page, words, sha256, body path.
- `backend/src/content/manuscript/bodies/*.json` — normalized text plus its sha256.
- `backend/src/manuscript-normalize.js` — normalization v2.0.0.
- `backend/scripts/build-manuscript.js` — regenerates the backend manifest/bodies (`npm run content:manuscript` / `content:manuscript:check` from `backend/`).

Path note: the plan refers to `content/manuscript.json` and
`scripts/build-manuscript.js` at the repo root. Those paths do not exist; the
actual files are under `backend/src/` and `backend/scripts/`. This pipeline uses
the real paths and does not edit backend files.

## Manifest schema

Top level:

```json
{
  "schemaVersion": "1.0.0",
  "kind": "walkthrough-manifest",
  "entryCount": 40,
  "wordCount": 19674,
  "normalizationVersion": "2.0.0",
  "bodyRoot": "backend/src/content/manuscript",
  "source": {
    "file": "backend/src/content/manuscript.json",
    "sha256": "ed0fbd5c8dde6f0a09c7aa5a47b7bddc7a184909030480f6976c868fa4974098",
    "bytes": 128990
  },
  "entries": []
}
```

`bodyRoot` is the directory that `body` paths are relative to. Entry `body`
values are the backend manifest's values (`bodies/01.json`, `bodies/prologue.json`,
etc.), not repo-root-relative paths.

Entry fields:

| Field | Type | Meaning |
|---|---|---|
| `id` | string | Stable id: `"prologue"`, `"1"`..`"38"`, `"epilogue"`. Strings keep ids uniform and sortable; `number` carries the backend type/value. |
| `kind` | string | `prologue`, `chapter`, or `epilogue`. |
| `number` | string \| number | Backend value: `"Prologue"`, `1`..`38`, `"Epilogue"`. |
| `title` | string | Entry title. See the chapter 11 note below. |
| `words` | number | Normalized word count from the backend manifest. |
| `page` | number | Page number from the backend manifest. |
| `body` | string | Body path relative to `bodyRoot`, matching the backend manifest. |
| `sha256` | string | sha256 of the **normalized** body text; equals the backend manifest and body JSON hash. |
| `sourceSha256` | string | sha256 of the **raw** extracted text for that entry in `backend/src/content/manuscript.json`, before normalization. |
| `scene` | string | One of `F1`..`F12` from the plan's scene families. |
| `cues` | array | Cue objects (shape below). 3 per numbered chapter, 2 for prologue/epilogue. |
| `guide` | object | Authored guide for chapters 2–38 (`status: "authored"`, non-empty summary/why/terms); placeholder for prologue, chapter 1, and epilogue. |
| `codeBeatId` | string \| null | Proposed code beat id for numbered chapters; `null` for prologue/epilogue. |

Chapter 11 additionally carries `sourceTitle: "Bogot Burnout"` because the backend
manifest spells it without the accent while the plan/PDF use `Bogotá Burnout`.
The walkthrough uses the plan's accented title and preserves the backend spelling
in `sourceTitle`. The other 39 titles match the backend manifest exactly (the
backend uses straight apostrophes in `Thorne's Last Stand` and `Memory's Ghost`).

### Cue object

```json
{
  "id": "ch-01-open",
  "at": "paragraph",
  "index": 0,
  "motif": "oscilloscope"
}
```

- `id`: globally unique. Pattern for chapters: `ch-NN-open|turn|close`; front/back
  matter: `prologue-open|close`, `epilogue-open|close`.
- `at`: `"paragraph"` or `"line"`. This pass uses paragraph cues only.
- `index`: **0-based** index into the normalized body's paragraphs for
  `at: "paragraph"` (or lines for `at: "line"`). The validator bounds-checks the
  index against the body text. If the scene engine expects 1-based indices or
  visual wrapped lines instead of source lines, this field needs remapping; that
  is recorded as an assumption, not a verified engine contract.
- `motif`: slug from the plan's scene/motif column (for example `oscilloscope`,
  `ruled-grid`, `ballot-rings`, `harbor-sunrise`).
- `note`: optional; omitted in this pass. No cue notes were authored, to avoid
  inventing content.

Cue placement per chapter: opening at paragraph `0`, turning point at
`floor((paragraphCount - 1) / 2)`, close at the last paragraph. Prologue/epilogue
use opening `0` and close at the last paragraph. All chapters have at least four
paragraphs, so indices are distinct. Cues are paragraph-level for this pass; line
cues can be added later without changing ids, and the validator already accepts
`at: "line"` with an in-range line index.

### Guide status

Chapters 2–38 carry authored guides: non-empty `summary`/`why`, a non-empty
`terms` array, and `status: "authored"`. Prologue, chapter 1, and epilogue keep
the pilot placeholders (`summary: ""`, `why: ""`, `terms: []`, `status:
"placeholder"`). The full validator enforces 37 authored guides and exactly 3
placeholders; `wire-lessons.cjs` copies each authored guide from the per-chapter
file into its manifest entry.

## Code-beat schema

`code-beats.json` top level:

```json
{
  "schemaVersion": "1.0.0",
  "kind": "walkthrough-code-beats",
  "status": "mixed",
  "count": 38,
  "wired": 37,
  "proposed": 1,
  "lessonDependency": "per-beat",
  "beats": []
}
```

Beat fields:

| Field | Meaning |
|---|---|
| `id` | Stable id, prefixed `cb-NN-`, unique per chapter. |
| `chapterId` / `chapterNumber` | Manifest id (`"1"`..`"38"`) and numeric chapter number. |
| `title` / `topic` | The proposed beat topic from the plan's per-chapter table. |
| `scene` | Scene family, matched to the manifest entry. |
| `status` | `"wired"` for chapters 2–38; `"proposed"` for the chapter 1 pilot. |
| `lessonId` | The authored lesson id for wired beats; `null` for the pilot. |
| `backendLessonDependency` | `true` for wired beats; `false` for the pilot. |
| `notes` | Records the wired lesson/guide, or the pilot fixture. |

There are 38 beats, one per numbered chapter, in chapter order. Prologue and
epilogue have no code beat. Thirty-seven beats (chapters 2–38) are wired to
authored lesson envelopes in `lessons/`; chapter 1 remains the proposed pilot
fixture backed by the editor-spike lesson. The lesson envelopes carry the
objectives, hints, tests, reference, and starter; the beat itself carries the
wiring metadata.

## Validator

Run from the repo root:

```bash
node content/walkthrough/validate.js
```

Exit code `0` means pass; `1` means failure (errors are printed with `-` bullets).
It uses Node stdlib only (`node:fs`, `node:path`, `node:crypto`) and no npm
dependencies. It checks:

1. Both walkthrough files and the backend manifest/source are valid JSON.
2. Exactly 40 entries in order: `prologue`, `1`..`38`, `epilogue`; unique entry ids.
3. Per entry: `words`, `page`, `body`, `sha256`, and `number` match
   `backend/src/content/manuscript.manifest.json`; titles match except the
   documented chapter 11 accent normalization.
4. Per entry: the body file exists, its id/sha256 match, `sha256(body.text)` matches,
   the text equals the backend-normalized source, the re-normalized hash matches,
   the word count matches, and `sourceSha256` matches the raw source text.
5. `scene` is one of `F1`..`F12`.
6. `cues` is an array of objects with unique ids, `at` in
   `{"paragraph","line"}`, integer `index >= 0`, non-empty `motif`, and an index
   within the body's paragraph/line range. Counts: >=3 per numbered chapter,
   >=2 for prologue/epilogue.
7. Every numbered chapter has a `codeBeatId` that resolves to a beat; prologue/
   epilogue have `null`.
8. `code-beats.json` has 38 unique beats, one per numbered chapter in order:
   chapter 1 `status: "proposed"`, `lessonId: null`, `backendLessonDependency:
   false`; chapters 2–38 `status: "wired"`, matching lesson ids, and
   `backendLessonDependency: true`; all scene-matched with `title === topic`.
9. Guide objects have string `summary`/`why` and a string array `terms`; the
   manifest has 37 authored expansion guides and exactly 3
   pilot/prologue/epilogue placeholders.
10. All 37 `lessons/ch-XX.json` envelopes (chapters 2–38) pass
    `validate-lesson.js`, have unique ids, chapter metadata matching the manifest,
    runnable reference/starter/tests, and a guide matching the manifest entry.
11. Metadata (`entryCount`, `wordCount`, beat `count`) is internally consistent
    and the top-level source hash/bytes and normalization version match the
    backend manifest.

### Per-lesson validator and wiring

Run from the repo root:

```bash
node content/walkthrough/validate-lesson.js
node content/walkthrough/wire-lessons.cjs
```

`validate-lesson.js` checks each `lessons/ch-XX.json` (chapters 2–38) for the
envelope/lesson/guide shape, caps, unique ids, executable reference/tests (via
`node:vm`), and the full 37-file set. `wire-lessons.cjs` runs that validator and
copies each authored guide into the manifest entry and sets the chapter 2–38 beat
to `wired` with its lesson id; chapter 1 remains proposed/null/false. The wire
step is idempotent and rewrites the two JSON files with stable formatting.

### Normalizer mirror

`validate.js` contains a stdlib mirror of `backend/src/manuscript-normalize.js`
(v2.0.0) to prove that `sha256` is the hash of normalized text, not raw PDF text.
The mirror was compared against the backend implementation for all 40 entries:
identical normalized text and identical shared counters (0 mismatches). The
backend review object carries extra audit fields (`breaks`,
`paragraphsBefore`/`paragraphsAfter`) that the validator does not need. If the
backend normalizer changes, update this mirror and re-run the validator;
`npm run content:manuscript:check` from `backend/` independently guards the
backend manifest/bodies.

Negative testing was run on isolated copies (not the repo): 12 mutations were
rejected with exit 1, including reordered/short entries, changed word count or
body hash, invalid scene, too few cues, out-of-range cue index, duplicate cue id,
unresolved `codeBeatId`, non-proposed beat status, a backend lesson dependency,
and malformed JSON. The pristine copy passes.

## Verification performed

- `node content/walkthrough/validate-lesson.js` — PASS 37/37 (chapters 2–38).
- `node content/walkthrough/wire-lessons.cjs` — wired 37; chapter 1 pilot intact.
- `node content/walkthrough/validate.js` — PASS: 40 entries, 19,674 words,
  118 cues, 38 code beats, 37 lessons, 37 authored guides + 3 placeholders.
- `cd backend && node --test test/walkthrough-data.test.js test/walkthrough-lessons.test.js` — 14/14.
- `npm run test:walkthrough` — 14/14 checks passed.
- Docker smoke (`docker compose up -d --build`, healthy backend/postgres) —
  `/api/walkthrough` 40 entries/19,674 words; `/api/walkthrough/lessons` 37
  (chapters 2–38); `/api/walkthrough/beats` 38 (1 proposed pilot + 37 wired);
  UI chapter 2 guide/studio/reference/`Passed 5/5`.
- `npm run review:walkthrough` — 7 states, 0 axe violations, 0 overflow, 7/7
  focus ok; desktop CLS 0.19162 residual (mobile 0), see
  `docs/walkthrough-review.md`.
- `node backend/scripts/build-manuscript.js --check` —
  `OK: manifest is current (40 entries, 19674 normalized words, 118 line-break candidates).`
- Normalizer mirror comparison: 40/40 entries, 0 text/counter mismatches.
- Negative-test harness: 12/12 corruptions rejected; pristine copy exits 0.

## Not verified / not done

- Cue notes and line cues are not authored; the engine's exact indexing contract
  for `index` (0-based paragraph/line source index) is an assumption recorded
  above; confirm it against the scene engine.
- The backend manifest still spells chapter 11 `Bogot Burnout`; this pipeline
  normalizes the accent in its own title without editing backend files.
- Line cues are absent by design; the engine's line-mode behavior with
  paragraph-only cues is untested.
- `backend/src/walkthrough-data.js` still has a latent `path.basename(entry.body)`
  flattening bug; current flat `bodies/NN.json` paths do not trigger it, but it
  is unpatched.
- Desktop CLS is 0.19162 (mobile 0); the residual entry-navigation shift is
  tracked in `docs/walkthrough-review.md`. The review is automated; human visual
  sign-off is still recommended.
- The full pre-existing backend suite was not rerun in this pass; the expansion
  tests (14/14) and the Docker/Postgres smoke pass. The Docker stack is left
  running on `:3001` for the manual walkthrough.