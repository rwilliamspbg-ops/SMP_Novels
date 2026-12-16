# Walkthrough Runbook

Reference for the `/walkthrough/` vertical slice on branch `feat/walkthrough-pilot`. Covers local dev, tests, deployment, and the gates still blocking production. No secrets: never copy `.env` values into logs, tickets, or this file.

Verified 2026-12-15 from `/home/ryan/SMP_Novels`.

## 1. What runs where

| Surface | Path | Data source | Needs DB |
|---|---|---|---|
| Walkthrough (dev) | `npm run serve:walkthrough` → http://127.0.0.1:4174/walkthrough/ | `content/walkthrough/manifest.json` + `code-beats.json`, bodies in `backend/src/content/manuscript/bodies/` | No |
| Walkthrough (prod) | Fastify static `/walkthrough/` | same files via `backend/src/walkthrough-data.js` | Yes |
| Simulation | `/` / `/index.html` | narrative graph + sandbox lessons | Yes |

The walkthrough is the canonical full story: 40 entries (Prologue, chapters 1–38, Epilogue), 19,674 words, 118 cues, 12 scene families (F1–F12). The 20-chapter Simulation (3,545 words, 34 choices, terminals 4/5/14/20) is a separate interactive surface and is not the novel.

## 2. Local development

Prerequisites: Node 20+, and the built editor assets in `frontend/walkthrough/dist/` (`editor.js`, `editor.css`, `worker.js`; all tracked). The page and the E2E need them; they are present on this branch.

```bash
cd /home/ryan/SMP_Novels
npm run serve:walkthrough
# walkthrough dev server: http://127.0.0.1:4174/walkthrough/
```

`frontend/walkthrough/tools/serve.cjs` serves `frontend/` statically, maps `/walkthrough` and `/walkthrough/` to `frontend/walkthrough/index.html`, and exposes the API shape:

- `GET /api/walkthrough` — manifest (40 entries, 19,674 words)
- `GET /api/walkthrough/beats` — 38 beats (1 proposed chapter 1 pilot, 37 wired chapters 2–38)
- `GET /api/walkthrough/lessons` — 37 authored lesson envelopes for chapters 2–38
- `GET /api/walkthrough/:id` — one entry plus its body; re-verifies `sha256` and returns 404 for unknown ids

It binds `127.0.0.1` only (not reachable from other containers or hosts) and needs no database or `.env`. This is a dev/test helper; production uses Fastify (§4). Override the port with `PORT` if 4174 is taken.

### README demos

`npm run demo:walkthrough` starts an isolated dev server on `:4176`, captures a timed Playwright sequence (prose, scroll, line mode, CodeMirror Run/Check, close, completion), and writes `docs/walkthrough-chapter-1-demo.gif` (1100×688, 64 frames, 6.4s, 1,662,067 bytes (~1.59 MB)).

`npm run demo:walkthrough-expanded` starts an isolated server on `:4178`, captures the 40-entry chapter rail plus chapters 1–3, and writes `docs/walkthrough-expanded-demo.gif` (1100×688, 206 frames, 20.6s, ~3.31MB). It shows chapter 1 prose/line mode/CodeMirror Run/Check 3/3/completion, then chapter 2 and chapter 3 authored guides, `Use reference`, CodeMirror Check 5/5, and completion. The script asserts the titles, `Passed 3/3`, `Passed 5/5`, and completion states; it requires ffmpeg and Playwright, and stops the dev server and removes scratch frames automatically.

Both demos verify with `ffprobe` (expected width/height/frame count/duration/size). The expanded GIF was ffprobed at 1100×688, 206 frames, 20.6s, 3,466,080 bytes; the script’s app-state assertions are the content check (vision/OCR credits were unavailable in this run).

Smoke check:

```bash
curl -s -o /dev/null -w '%{http_code}\n' http://127.0.0.1:4174/walkthrough/   # 200
curl -s http://127.0.0.1:4174/api/walkthrough/1 | head -c 200                  # entry 1 JSON
```

If `/walkthrough/` 404s: confirm the server was started from the repo root (it resolves the root from its own path) and that `frontend/walkthrough/index.html` exists.

## 3. Tests and verification

Run from `/home/ryan/SMP_Novels`:

| Command | What it runs | Last result |
|---|---|---|
| `node content/walkthrough/validate.js` | Manifest/beats/lessons/guides vs backend manifest and bodies: order, ids, 40/40 words/pages/hashes, F1–F12 scenes, 118 unique in-range cues, 38 beats (1 proposed + 37 wired), 37 lessons, 37 authored guides + 3 placeholders | **PASS** — 40 entries, 19,674 words, 118 cues, 38 code beats, 37 lessons, 37 authored guides (exit 0) |
| `node content/walkthrough/validate-lesson.js` | All 37 `lessons/ch-XX.json` envelopes: shape/caps, unique ids, executable reference/tests, full 37-file set | **PASS 37/37** (exit 0) |
| `node content/walkthrough/wire-lessons.cjs` | Runs the lesson validator and copies the 37 guides into the manifest, wiring chapters 2–38 beats | **Wired 37**; chapter 1 pilot intact |
| `npm run test:frontend` | `node --test frontend/test/*.test.mjs` — scene units, cue resolution, hum path, scene fallback, store persistence/reset, progress | **11 pass / 0 fail** (~254 ms, exit 0) |
| `npm run test:walkthrough` | Playwright E2E on its own server at :4175 — chapter 1 full text, 40-entry rail, metadata/cue/progress, line mode, navigation, CodeMirror run + check, chapter 2 wired lesson/guide/reference/Passed 5/5, completion, a11y names/targets/heading, prologue/epilogue, full 40-entry rail traversal, mobile overflow and mobile line mode | **14/14** (exit 0) |
| `cd backend && node --test test/walkthrough-data.test.js test/walkthrough-lessons.test.js` | Loader contract plus 37-lesson loading, cache reset, validator, beat wiring, and `/api/walkthrough/lessons` | **14/14** (exit 0) |
| `npm run review:walkthrough` | 7 states (desktop prose/line/editor, mobile prose/guide/line, chapter 38 editor) with axe WCAG 2.0/2.1 A/AA + target-size, overflow, focus, Escape, LCP/CLS/long tasks/transfer; writes `artifacts/walkthrough-review/report.json` + screenshots | **7/7 states, 0 axe violations, 0 overflow, 7/7 focus**; desktop CLS 0.19162 residual (mobile 0) |
| Docker smoke (`docker compose up -d --build`) | Healthy backend/postgres; `/api/walkthrough` 40/19,674; `/api/walkthrough/lessons` 37; `/api/walkthrough/beats` 38 (1 proposed + 37 wired); UI chapter 2 guide/studio/reference/Passed 5/5 | **PASS**; stack left running on `:3001` |
| `npm test` | Full backend suite: 77 non-integration + 5 core-loop (PostgreSQL) | CI `test` check passed; local full suite not rerun in this expansion pass (no `.env.test`/Postgres service on the host); expansion tests 14/14 and Docker/Postgres smoke pass |

Notes:

- `npm run test:walkthrough` hardcodes port **4175** in `verify.cjs` and writes `frontend/walkthrough/screenshots/*.png`, which are tracked — expect modified screenshots in `git status` after a run.
- Stop anything on 4174/4175 first (`lsof -i :4175`); the E2E fails loudly if the port is taken.
- Not run: `npm test` (backend), `npm run test:e2e*`, and a Docker build — see §5.

## 4. Deployment

Production is the Fastify app (`backend/src/server_fastify.js`), not the dev server.

Routes:

- `GET /api/walkthrough` — manifest via `getWalkthroughManifest()`
- `GET /api/walkthrough/lessons` — 37 authored lesson envelopes for chapters 2–38 via `loadWalkthroughLessons()`
- `GET /api/walkthrough/:id` — one entry via `getWalkthroughEntry()`; unknown id → 404 `Chapter not found`
- `GET /api/walkthrough/beats` — 38 beats via `getWalkthroughBeats()` (1 proposed pilot + 37 wired)

Data: `backend/src/walkthrough-data.js` loads `content/walkthrough/manifest.json` and `code-beats.json`, resolves bodies under `backend/src/content/manuscript/`, keeps nested `bodies/**` paths intact, rejects paths that escape the bodies tree, and hashes every body against the manifest before returning it. `backend/src/walkthrough-lessons.js` loads `content/walkthrough/lessons/ch-XX.json`, validates story/JS constraints, and caches the 37 lesson envelopes.

Static serving: Fastify's `@fastify/static` root is `frontend/`; `/walkthrough/...` is matched by the `STATIC_ASSET` regex and is exempt from the default rate limit (GET only). Loopback (`127.0.0.1`, `::1`) is also exempt. The `/api/walkthrough*` JSON is **not** exempt and counts against `RATE_LIMIT_MAX` (default 100/min per client, window default 1m).

Docker (`backend/Dockerfile`, build context repo root per `docker-compose.yml`): the builder copies `backend`, `frontend`, **`content/walkthrough`** (including the 37 lesson files), and the PDF; the production stage serves the API and static frontend. The CI `docker` check builds the image, and a full `docker compose up -d --build` with healthy PostgreSQL was run locally; the stack is left running on `:3001` for the manual walkthrough.

Deploy checklist:

1. Keep `content/walkthrough/manifest.json`, `code-beats.json`, and `lessons/` in the image (small, and hash/validity checked at request time).
2. Run `node content/walkthrough/validate-lesson.js` and `node content/walkthrough/validate.js` in CI/build so order, hash, lesson, or wiring breaks fail the build instead of shipping.
3. Smoke the four routes against a reachable database after deploy: `/api/walkthrough`, `/api/walkthrough/lessons`, `/api/walkthrough/1`, `/api/walkthrough/beats`; also open `/walkthrough/`, chapter 2, and confirm the authored guide, wired lesson, reference, and `Passed 5/5`.
4. If content is replaced, run `wire-lessons.cjs` and confirm body hashes still match; the loaders refuse mismatched bodies rather than serving stale prose.
5. Pass DB and optional AI settings at runtime via environment; do not bake `.env` or secrets into the image.

## 5. Known gates / not verified

1. **Chapter 1 is the proposed pilot; 37 lessons/guides are wired.**
   `content/walkthrough/code-beats.json` has chapter 1 `proposed` with
   `lessonId: null` / `backendLessonDependency: false`, and chapters 2–38
   `wired` to authored lesson envelopes. `lesson-signal-baseline` is the only
   pilot lesson; the other 37 have references, starters, hints, tests, and guides.
2. **Three guides remain placeholders.** Prologue, chapter 1, and epilogue keep
   empty `summary`/`why`/`terms` with `status: "placeholder"`; editorial review
   is still required for those. All 37 chapters 2–38 guides are authored.
3. **Live Fastify API and Docker/Postgres are verified.**
   `docker compose up -d --build` is healthy, `/api/walkthrough` returns 40
   entries/19,674 words, `/api/walkthrough/lessons` returns 37, `/api/walkthrough/beats`
   returns 38 (1 proposed + 37 wired), and the UI passes chapter 2 guide/studio/reference/`Passed 5/5`.
   The earlier host `.env` Postgres credential issue is not a blocker for the
   Docker smoke; the full host backend suite still was not rerun.
4. **Automated visual/a11y/perf review is clean, with a desktop CLS residual and
   a human sign-off still recommended.** 7/7 states, 0 axe violations, 0 overflow,
   7/7 focus; desktop CLS 0.19162 (mobile 0), LCP 212–264 ms, base transfer
   ~409 KB, editor states ~900 KB. See `docs/walkthrough-review.md`.
5. **The full backend suite and `test:e2e*` were not rerun in this pass.**
   Expansion backend tests 14/14, E2E 14/14, review 7/7, and the Docker/Postgres
   smoke pass. CI `test` covers the full backend; the 5 core-loop tests need
   PostgreSQL.
6. **Manual screen-reader/assistive-tech and line-cue engine behavior are not
   done.** Axe covers automated WCAG 2.0/2.1 A/AA plus target-size; manual
   screen-reader passes and the engine's line-mode behavior with paragraph-only
   cues remain.
7. **Simulation unchanged.** The 20-chapter graph remains the interactive app and
   does not link into the walkthrough yet.

## 6. Troubleshooting

| Symptom | Cause / fix |
|---|---|
| E2E "did not start" on :4175 | Port in use, or Playwright/Chromium missing (`npx playwright install chromium`) |
| E2E editor-run timeout | Transient; rerun once; confirm `frontend/walkthrough/dist/editor.js` exists and is current |
| `/walkthrough/` 404 | Wrong cwd/server root, or `frontend/walkthrough/index.html` missing |
| Lessons endpoint empty/stale | Missing a `ch-XX.json`, stale manifest/beats, or an old Docker image: run `node content/walkthrough/validate-lesson.js`, then `node content/walkthrough/wire-lessons.cjs`, then rebuild (`docker compose up -d --build`) |
| Review reports axe/focus/overflow failure | Inspect `artifacts/walkthrough-review/report.json`; rerun `npm run review:walkthrough`; confirm `frontend/walkthrough/dist/editor.js`/CSS are current. Desktop CLS 0.19162 is tracked in `docs/walkthrough-review.md`. |
| Validator hash failures | Content edited without regenerating/re-verifying; compare against the backend manifest |
| Blank page or console errors | Stale or missing `frontend/walkthrough/dist/` assets; restore/rebuild them |
| Port 4174 busy | Start with `PORT=4176 npm run serve:walkthrough` (the dev server honours `PORT`; the E2E port is fixed at 4175) |