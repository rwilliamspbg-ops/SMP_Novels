# Cognoscent Echo — Full-Walkthrough Pilot Report

Date: 2026-12-15
Status: **Pilot complete; expansion complete; review clean with one tracked CLS residual**

## Expansion update — 2026-12-15

The remaining 37 lesson/guides for chapters 2–38 are authored, validated, and wired:

- `node content/walkthrough/validate-lesson.js` — **PASS 37/37**.
- `node content/walkthrough/wire-lessons.cjs` — wired 37; chapter 1 remains the proposed pilot.
- `node content/walkthrough/validate.js` — **PASS**: 40 entries, 19,674 words, 118 cues, 38 code beats, 37 lessons, 37 authored guides + 3 placeholders.
- Backend expansion tests `test/walkthrough-data.test.js` + `test/walkthrough-lessons.test.js` — **14/14**.
- `npm run test:walkthrough` — **14/14** (chapter 2 wired guide/studio/reference/`Passed 5/5`).
- Docker `compose up -d --build` — healthy backend/postgres; `/api/walkthrough` 40/19,674; `/api/walkthrough/lessons` 37 (2–38); `/api/walkthrough/beats` 38 (1 proposed + 37 wired); UI chapter 2 `Passed 5/5`.
- `npm run review:walkthrough` — **7/7 states, 0 axe violations, 0 overflow, 7/7 focus**; desktop CLS 0.19162 residual (mobile 0), LCP 220–256 ms. See `docs/walkthrough-review.md`.

The current operational reference is `docs/walkthrough-runbook.md`; this pilot report's later sections were updated to the post-expansion state.

## 1. What was asked

Make `SMP_Novels` visually immersive, upgrade the coding editor, and make the full story the subject of the experience: visuals matching the story line by line, with the story served as a walkthrough and coding practice.

The repository already has two narrative layers:

- the 20-chapter interactive graph (3,545 words, 34 choices, four terminals), used by the live app; and
- a separate 40-entry manuscript (prologue, 1–38, epilogue; 19,674 words), served by the manuscript API and the PDF.

The pilot treats the **40-entry manuscript as the canonical full story**. The 20-chapter graph stays as the interactive Simulation mode, clearly distinct from the walkthrough.

## 2. Deliverables

| Area | Artifact | Status |
|---|---|---|
| Full-story content | `content/walkthrough/manifest.json` — 40 entries, 118 cues, 19,674 words — plus 37 lesson/guide envelopes in `lessons/` | Validated: 37/37 lesson files; full validator 37 lessons / 37 authored guides + 3 placeholders |
| Coding beats | `content/walkthrough/code-beats.json` — 38 beats: 1 proposed chapter 1 pilot + 37 wired chapters 2–38 | Wired |
| Content validators | `content/walkthrough/validate.js`, `validate-lesson.js`, `wire-lessons.cjs` | Full validator PASS; 37/37 lesson files |
| Scene engine | `frontend/src/scene/text-units.mjs`, `engine.mjs`, `hum.mjs`, `scene.css` | 11 unit tests |
| Walkthrough player | `frontend/walkthrough/` — page, CSS, module, dev server, E2E, screenshots | 14/14 E2E; chapter 2 guide/studio/reference/Passed 5/5 |
| Backend data/API | `backend/src/walkthrough-data.js`, `walkthrough-lessons.js`, `/api/walkthrough/lessons`, Docker content COPY | Docker/Postgres smoke PASS; full host backend suite not rerun |
| Editor upgrade | `artifacts/editor-spike/` (CodeMirror 6) | 27/27 spike E2E; walkthrough E2E 14/14 |
| Visual/a11y/perf review | `docs/walkthrough-review.md`, `artifacts/walkthrough-review/` | 7/7 states, 0 axe violations, 0 overflow, 7/7 focus; desktop CLS 0.19162 residual |
| Docs | `docs/immersive-walkthrough-plan.md`, `docs/walkthrough-pilot-report.md`, `docs/walkthrough-runbook.md`, `CHANGELOG.md` | Updated |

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

The other 37 beats are now wired to authored lesson envelopes in `lessons/`; chapter 1 remains the proposed pilot fixture. The lesson envelopes carry the objectives, hints, tests, reference, and starter; the beat itself carries the wiring metadata.

## 6. Known limits and unverified items

1. **Three guides remain placeholders** (prologue, chapter 1, epilogue); editorial review is still required for those. All 37 chapters 2–38 guides are authored.
2. **The full host backend suite and `test:e2e*` were not rerun in this pass.** Expansion backend tests 14/14, E2E 14/14, review 7/7, and the Docker/Postgres smoke pass; CI `test` covers the full backend and the 5 core-loop tests need PostgreSQL.
3. **Desktop CLS 0.19162 is a tracked residual** (mobile 0); the entry-navigation shift is documented in `docs/walkthrough-review.md`. The automated review is clean (7/7 states, 0 axe, 0 overflow, 7/7 focus); human visual sign-off and manual screen-reader/line-cue engine checks remain.
4. **The 20-chapter Simulation is unchanged** and remains the interactive app; the walkthrough is a separate full-story surface.

## 7. Recommendation

**Expansion complete; remaining production gates:**

- Human visual/screen-reader sign-off and the desktop CLS follow-up (layout-stable entry/guide/code-beat columns).
- Re-run the full host backend `npm test` and `test:e2e*` if desired; the expansion tests 14/14, E2E 14/14, review 7/7, and Docker/Postgres smoke pass.
- Editorial review of the three remaining placeholder guides (prologue, chapter 1, epilogue).
- Decide whether the 20-chapter Simulation should link into the walkthrough as a "Read the interactive scene" mode, or remain separate.

## 8. Run it

```bash
# dev server (static walkthrough + API shape)
npm run serve:walkthrough
# open http://127.0.0.1:4174/walkthrough/

# E2E (starts its own server on 4175, writes screenshots)
npm run test:walkthrough

# content validation: 37 lesson files, then wire, then full manifest/beats/guides
node content/walkthrough/validate-lesson.js
node content/walkthrough/wire-lessons.cjs
node content/walkthrough/validate.js

# expansion backend tests (loader + 37 lessons + wiring + API route)
cd backend && node --test test/walkthrough-data.test.js test/walkthrough-lessons.test.js

# fresh visual/a11y/perf review (7 states, axe/overflow/focus/metrics)
npm run review:walkthrough

# Docker/Postgres smoke (stack left running on :3001)
docker compose up -d --build
curl -fsS http://127.0.0.1:3001/api/walkthrough/lessons | head -c 200

# frontend units
npm run test:frontend
```

For the real app, use the normal Docker/local quick start; the Fastify routes and
loaders are in `backend/src/walkthrough-data.js` and
`backend/src/walkthrough-lessons.js` (`/api/walkthrough/lessons`).
