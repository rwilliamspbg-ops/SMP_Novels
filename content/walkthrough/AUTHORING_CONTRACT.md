# Walkthrough lesson/guide authoring contract

This batch authors **37 walkthrough lessons and guides for chapters 2-38**, one per
numbered code beat. Chapter 1 is the existing pilot fixture and is not part of this
batch. The 40-entry manuscript is canonical; the 20-chapter interactive graph is a
separate Simulation and must not be edited.

## Source facts

- Beat metadata: `content/walkthrough/code-beats.json` (one beat per chapter 1-38,
  in order). The beat `title` is the lesson title; `chapterId`, `chapterNumber`, and
  `scene` are authoritative.
- Chapter metadata: `content/walkthrough/manifest.json` (entry id, number, title,
  scene, `codeBeatId`, and the placeholder `guide`).
- Story text: `backend/src/content/manuscript/bodies/NN.json` (`{id, sha256, text}`).
  Read the prose for context, but do not invent events that are not in the text.
  Short chapters (13, 14, 34-38) still need a real guide; 2-3 sentences are enough
  when the prose is short.

## Output

One JSON file per chapter under `content/walkthrough/lessons/`:

```
ch-02.json ... ch-38.json
```

Use zero-padded two-digit filenames. Each file contains exactly this shape:

```json
{
  "chapter": {
    "id": "2",
    "number": 2,
    "title": "The Offer",
    "scene": "F2",
    "codeBeatId": "cb-02-offer-validation-required-fields"
  },
  "lesson": {
    "id": "walkthrough-chapter-02-offer-validation",
    "kind": "story",
    "chapterId": 2,
    "title": "Offer validation: required fields",
    "description": "...",
    "difficulty": "foundation",
    "tags": ["javascript", "validation", "offers", "chapter-2"],
    "objectives": ["...", "..."],
    "referenceLanguage": "javascript",
    "referenceCode": "function solution(...) { ... }",
    "practiceLanguage": "javascript",
    "practiceStarter": "function solution(...) { ... // TODO: ... }",
    "tests": [
      { "name": "...", "code": "const result = solution(...); assert.equal(...);" }
    ],
    "hints": ["...", "..."]
  },
  "guide": {
    "summary": "...",
    "why": "...",
    "terms": ["...", "..."]
  }
}
```

Rules:

- `chapter.id` is the manifest id string (`"2"`), not zero-padded. `number` is the
  integer. `title` and `scene` must equal the manifest entry. `codeBeatId` must equal
  the manifest entry's `codeBeatId`.
- `lesson.id` must start with `walkthrough-chapter-NN-` where `NN` is the zero-padded
  chapter number. Use a short lowercase kebab-case suffix.
- `lesson.title` must exactly equal the code beat's `title`.
- `lesson.chapterId` must equal the integer chapter number. `kind` must be `"story"`.
- `practiceLanguage` and `referenceLanguage` must be `"javascript"`.
- `objectives`: 3-6 strings. `hints`: 3-5 strings. `tests`: 3-6 objects with non-empty
  `name` and `code`. `terms`: 3-5 non-empty strings.
- `difficulty`: one of `foundation`, `intermediate`, `advanced`.
- `tags` must include `javascript` and `chapter-NN`; add 1-4 useful domain tags.
- The reference code must define a callable `solution` and pass every test. The starter
  must also define `solution`, must contain at least one `// TODO:` comment, and must
  not be byte-identical to the reference. The starter may fail the tests; that is the
  point of the exercise.
- Lesson code must be pure, deterministic JavaScript: no `require`, `process`,
  `fetch`, `document`, `window`, `XMLHttpRequest`, `localStorage`, or `sessionStorage`.
  No network, filesystem, DOM, or external dependencies. Tests run in a sandboxed
  worker with a global `assert` (Node strict assert) and call `solution`.
- Cover the core behavior, at least one empty/edge input, and at least one rejection or
  boundary where the domain has one. Test names should describe the behavior, not the
  implementation.
- No secrets, tokens, API keys, connection strings, or personal data. No placeholders
  such as `pending`, `placeholder`, `TBD`, or `lorem` in the guide or reference.

## Guide

`guide.summary` and `guide.why` must each be 20-160 words. Tie them to the chapter's
story, the offer/contract/domain in the beat, and why the lesson matters to Elias and
the protocol. `terms` should be 3-5 short terms a reader would meet in the chapter or
the lesson. Do not use the guide as a second lesson; explain the concept and the story
reason, then let the code exercise carry the practice.

## Validation

From the repository root:

```bash
node content/walkthrough/validate-lesson.js content/walkthrough/lessons/ch-NN.json
```

The validator checks JSON shape, chapter/beat/manifest agreement, id patterns,
counts, forbidden APIs, starter TODO/syntax, reference/test execution in a VM with
`assert`, and guide length/terms. A passing file prints `PASS`; any failure prints the
reason and exits non-zero.

When validating all files (no arguments), it also requires exactly chapters 2-38,
one file each, unique lesson ids, and every chapter's beat present.

## Ownership

Do not modify shared files: `manifest.json`, `code-beats.json`, `validate.js`,
`backend/**`, `frontend/**`, `package.json`, `docs/**`, or another chapter's file.
Own only your assigned `content/walkthrough/lessons/ch-XX.json` files. Do not run
`git` state-changing commands. Report the exact validator command and pass/fail per
file, plus any real blocker.
