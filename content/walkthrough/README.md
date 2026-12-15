# Walkthrough content pipeline (data-only pass)

This directory contains the static content for the 40-entry manuscript walkthrough:
`content/walkthrough/manifest.json`, `content/walkthrough/code-beats.json`, this
README, and `content/walkthrough/validate.js`.

It is a **data-only** pass. It does not author prose, does not write guide copy,
does not create backend lessons, and is not yet served or consumed by the
frontend or backend. The goal is a verifiable index that a later content/frontend
pass can fill in.

## Files

| File | Purpose |
|---|---|
| `manifest.json` | 40 entries in reading order: prologue, chapters 1-38, epilogue. Metadata, hashes, scene, cues, guide placeholders, optional code beat. |
| `code-beats.json` | 38 proposed code beats, one per numbered chapter, using the topics from the plan table. Status `proposed`, no backend lesson dependency. |
| `validate.js` | Node stdlib-only validator for both files against the backend manuscript manifest/source. |
| `README.md` | This schema and verification note. |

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
| `guide` | object | Placeholder guide fields: `summary` (string), `why` (string), `terms` (string[]), `status` (`"placeholder"`). |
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

### Guide placeholders

`summary`, `why`, and `terms` are present but empty (`""`, `""`, `[]`), with
`status: "placeholder"`. They are fields for the later content pass, not prose.
The validator checks that the fields exist and have the right types; it does not
require them to be empty, so filling them later will not fail validation.

## Code-beat schema

`code-beats.json` top level:

```json
{
  "schemaVersion": "1.0.0",
  "kind": "walkthrough-code-beats",
  "status": "proposed",
  "count": 38,
  "lessonDependency": "none",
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
| `status` | Always `"proposed"`. |
| `lessonId` | `null`: no backend lesson exists yet. |
| `backendLessonDependency` | `false`: the beat does not require a backend lesson to be valid data. |
| `notes` | Records that authoring, hints, tests, and reference code are a later phase. |

There are 38 beats, one per numbered chapter, in chapter order. Prologue and
epilogue have no code beat (the plan marks them orientation/reflection). The beats
are proposals only: no objectives, hints, tests, reference code, or practice
starter were authored.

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
8. `code-beats.json` has 38 unique beats, one per numbered chapter in order, all
   `status: "proposed"`, `lessonId: null`, `backendLessonDependency: false`,
   scene-matched to the manifest, with `title === topic`.
9. Guide objects have string `summary`/`why` and a string array `terms`.
10. Metadata (`entryCount`, `wordCount`, beat `count`) is internally consistent
    and the top-level source hash/bytes and normalization version match the
    backend manifest.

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

- `node content/walkthrough/validate.js` — PASS: 40 entries, 19,674 words,
  118 cues, 38 code beats.
- `node backend/scripts/build-manuscript.js --check` —
  `OK: manifest is current (40 entries, 19674 normalized words, 118 line-break candidates).`
- Normalizer mirror comparison: 40/40 entries, 0 text/counter mismatches.
- Negative-test harness: 12/12 corruptions rejected; pristine copy exits 0.

## Not verified / not done

- No guide prose, cue notes, code-beat objectives/hints/tests/reference code, or
  lesson integration. Those are later content phases.
- No frontend/backend wiring, serving, or E2E. This directory is not referenced
  by the app yet.
- No visual, contrast, accessibility, or performance verification; scene palettes
  from the plan are data labels only.
- The engine's exact indexing contract for `index` (0-based paragraph/line source
  index) is an assumption recorded above; confirm it against the scene engine.
- The backend manifest still spells chapter 11 `Bogot Burnout`; this pipeline
  normalizes the accent in its own title without editing backend files.
- Line cues are absent by design in this pass; the engine's line-mode behavior
  with paragraph-only cues is untested.