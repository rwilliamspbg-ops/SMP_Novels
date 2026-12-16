# Cognoscent Echo — Full-Walkthrough Pilot Report

Date: 2026-12-15
Status: **Pilot complete; GO for expansion with conditions**

## 1. What was asked

Make `SMP_Novels` visually immersive, upgrade the coding editor, and make the full story the subject of the experience: visuals matching the story line by line, with the story served as a walkthrough and coding practice.

The repository already has two narrative layers:

- the 20-chapter interactive graph (3,545 words, 34 choices, four terminals), used by the live app; and
- a separate 40-entry manuscript (prologue, 1–38, epilogue; 19,674 words), served by the manuscript API and the PDF.

The pilot treats the **40-entry manuscript as the canonical full story**. The 20-chapter graph stays as the interactive Simulation mode, clearly distinct from the walkthrough.

## 2. Deliverables

| Area | Artifact | Status |
|---|---|---|
| Full-story content | `content/walkthrough/manifest.json` — 40 entries, 118 cues, 19,674 words | Validated |
| Proposed coding beats | `content/walkthrough/code-beats.json` — 38 beats, one per numbered chapter | Proposed |
| Content validator | `content/walkthrough/validate.js` | PASS |
| Scene engine | `frontend/src/scene/text-units.mjs`, `engine.mjs`, `hum.mjs`, `scene.css` | 11 unit tests |
| Walkthrough player | `frontend/walkthrough/` — page, CSS, module, dev server, E2E, screenshots | 9/9 E2E |
| Backend data/API | `backend/src/walkthrough-data.js`, `/api/walkthrough*`, Docker content COPY | Loader verified; live API blocked by local DB credential |
| Editor upgrade | `artifacts/editor-spike/` (CodeMirror 6) | 27/27 spike E2E |
| Visual pilot | `artifacts/pilot/` (three chapters, F1/F3/F7) | 326/326 checks |
| Docs | `docs/immersive-walkthrough-plan.md`, `docs/walkthrough-pilot-report.md`, `CHANGELOG.md` | Updated |

## 3. Verification evidence

### Content

```
$ node content/walkthrough/validate.js
Result: PASS (40 entries, 19674 words, 118 cues, 38 code beats)
```

Checks include 40/40 backend word/page/body/hash/title match, 40/40 body and source hashes, scene ids F1–F12, 118 unique cue objects with in-range indices, 38/38 proposed beats with no backend lesson dependency, and placeholder guide fields on all 40 entries.

### Frontend units

```
$ npm run test:frontend
# tests 11
# pass 11
# fail 0
```

Covers paragraph/sentence units, spread/line cue resolution, hum path determinism/clamping, scene fallback, store persistence/reset, and progress counting.

### Walkthrough E2E

```
$ npm run test:walkthrough
PASS  chapter 1 loads with the full first chapter
PASS  40-entry rail is rendered
PASS  chapter metadata, scene, cue and progress are visible
PASS  line mode switches prose to sentence rows
PASS  chapter navigation changes scene and text
PASS  code studio mounts the editor and runs/checks the lesson
PASS  scrolling marks the chapter complete
PASS  desktop layout has no horizontal overflow
PASS  mobile 360x640 opens and navigates without overflow

9/9 checks passed
```

The E2E starts an isolated dev server on port 4175, exercises the real page assets, opens the CodeMirror editor, runs the starter, checks it (`Passed 3/3`), closes the sheet, scrolls to completion, and checks 1440×900 and 360×640 overflow. It writes `frontend/walkthrough/screenshots/`.

### Editor spike

The pre-existing CodeMirror 6 spike reports **27/27 checks**: line numbers, autocomplete, lint, Run, Check 3/3, a failing test, a runtime error at exact `4:14`, a syntax error at line 2, 2.5s timeout recovery, draft autosave/restore, Reset, textarea fallback sync, and 360×640 no-overflow.

### Visual pilot

The separate three-chapter pilot (`F1`/`F3`/`F7`, real excerpts) reports **326/326 checks**, including cue changes, paragraph/line rendering, responsive layouts, reduced motion, keyboard access, and asset-failure/retry states.

### Backend loader

```
entries 40, first prologue, last epilogue
ch1 1 697 words 4185 chars F1 cb-01-signal-baseline-steady-vs-noisy cues 3
missing null
```

Every body is checked against the manifest sha256 and `sha256(text)` before it is returned.

## 4. Design system

- **12 scene families** (F1–F12) with distinct amber, rust, violet, teal, sage, blue, and gold palettes; each chapter resolves to one family, with cue-level motif changes.
- **Persistent hum trace**: an SVG path clipped by read progress, with energy driven by chapter length. It is atmospheric, not a progress bar.
- **Line-by-line cues**: paragraph cues drive the active paragraph in prose mode; line cues drive individual sentence rows in line mode. The active unit gets a left rule and a faint wash.
- **Line mode**: sentence rows grouped under paragraph containers, with the same prose and cues; toggled from the top bar and persisted.
- **Typography**: serif prose at ~16–19px with 1.75 line-height; mono labels and metadata; sans UI. Dark cinematic shell with a mint accent tied to the app.
- **Motion**: 180–220ms cue/guide transitions; `prefers-reduced-motion` disables transitions and animations; audio is off by default and not wired into this pilot.
- **Accessibility**: skip link, focus-visible rings, labelled controls, 44px primary targets, keyboard navigation, and no horizontal overflow at 360 or 1440px (E2E).
- **Responsive**: three-column desktop rail/stage/guide; 220px rail plus a slide-out guide at ≤1180px; horizontal chapter rail and bottom sheet at ≤900px; full-width editor sheet on mobile.

## 5. Editor upgrade

CodeMirror 6 was chosen over Monaco: the lessons are short (20–80 lines), CodeMirror is lazy-loadable, and the existing Web Worker sandbox already provides execution, a 2.5s hard timeout, and editor-accurate error mapping via Lezer diagnostics. Monaco would add bundle weight and IntelliSense surface area before the lesson catalog justifies it.

The integrated chapter 1 lesson is the spike's `lesson-signal-baseline`: return the median and flag readings more than 2× the median away. The starter passes 3/3; Run reports `Ran in 0 ms`; Check reports `Passed 3/3`. The editor sheet includes a read-only reference, output/results, a console, draft autosave, Reset, wrap toggle, and a plain-text fallback.

The other 37 proposed beats are content-shaped (integrity check, mirror diff, quorum reconciliation, backpressure, hash-chain verification, gap audit, etc.) but are not wired to backend lessons yet. They are listed in `code-beats.json` for the next authoring pass.

## 6. Known limits and unverified items

1. **Only chapter 1 has a wired code lesson.** The other 37 beats are proposals; their lesson code, references, checks, and hints still need authoring.
2. **Guides are placeholders.** All 40 entries carry `summary`/`why`/`terms` fields, but the editorial text is pending review. The page says "Guide pending content review" rather than inventing commentary.
3. **Live Fastify API not exercised.** Starting the backend with the local `backend/.env` fails with `password authentication failed for user "postgres"` because the running PostgreSQL expects a different credential. The walkthrough loader and a dev server that reads the same files/hashes were used for E2E. The Fastify routes are thin wrappers over the loader; they still need a live smoke test against a working database.
4. **Visual review limited.** Vision analysis returned 402 (usage credits exhausted), so the new page was verified through DOM/geometry/E2E and the prior pilot evidence, not a fresh human/Vision screenshot pass. The three screenshots are in `frontend/walkthrough/screenshots/`.
5. **Docker image build passes in CI.** The Dockerfile copies `content/walkthrough` and the CI `docker` check builds the image; a full `docker compose`/Postgres run was not performed locally.
6. **No automated axe/screen-reader audit** on the new page; the E2E covers keyboard-accessible names and overflow, not full WCAG contrast/ARIA validation.
7. **The 20-chapter Simulation is unchanged** and remains the interactive app; the walkthrough is a separate full-story surface.

## 7. Recommendation

**GO for the pilot expansion**, with these gates before calling it production:

- Author the 37 remaining lessons and their references/checks/hints; wire them to the same worker runner and editor sheet.
- Replace guide placeholders with editorial review; keep the hash/content validator in CI.
- Fix the local Postgres credential, then run a live Fastify smoke test for `/api/walkthrough`, `/api/walkthrough/:id`, and `/api/walkthrough/beats`, plus the existing `npm test`/E2E suites.
- Add a full `docker compose`/Postgres smoke test; the image build already passes in CI.
- Run a fresh visual/accessibility review (Vision or human) at 1440, 768, and 360px; measure LCP/INP for the walkthrough page and the editor bundle.
- Decide whether the 20-chapter Simulation should link into the walkthrough as a "Read the interactive scene" mode, or remain separate.

## 8. Run it

```bash
# dev server (static walkthrough + API shape)
npm run serve:walkthrough
# open http://127.0.0.1:4174/walkthrough/

# E2E (starts its own server on 4175, writes screenshots)
npm run test:walkthrough

# content validation
node content/walkthrough/validate.js

# frontend units
npm run test:frontend
```

For the real app, use the normal Docker/local quick start; the Fastify routes and loader are in `backend/src/walkthrough-data.js`.
