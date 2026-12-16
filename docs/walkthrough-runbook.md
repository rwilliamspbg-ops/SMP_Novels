# Walkthrough Runbook

Reference for the `/walkthrough/` vertical slice on branch `feat/walkthrough-pilot` (commit `a454e3b`). Covers local dev, tests, deployment, and the gates still blocking production. No secrets: never copy `.env` values into logs, tickets, or this file.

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
- `GET /api/walkthrough/beats` — the 38 proposed beats
- `GET /api/walkthrough/:id` — one entry plus its body; re-verifies `sha256` and returns 404 for unknown ids

It binds `127.0.0.1` only (not reachable from other containers or hosts) and needs no database or `.env`. This is a dev/test helper; production uses Fastify (§4). Override the port with `PORT` if 4174 is taken.

### README demo

`npm run demo:walkthrough` starts an isolated dev server on `:4176`, captures a timed Playwright sequence (prose, scroll, line mode, CodeMirror Run/Check, close, completion), and writes `docs/walkthrough-chapter-1-demo.gif` (1100×688, ~6.3s, ~1.2MB). It requires ffmpeg and Playwright; the dev server is stopped automatically.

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
| `node content/walkthrough/validate.js` | Manifest/beats vs backend manifest and bodies: order, ids, 40/40 words/pages/hashes, F1–F12 scenes, 118 unique in-range cues, 38 beats, 40 placeholder guides | **PASS** — 40 entries, 19,674 words, 118 cues, 38 code beats (exit 0) |
| `npm run test:frontend` | `node --test frontend/test/*.test.mjs` — scene units, cue resolution, hum path, scene fallback, store persistence/reset, progress | **11 pass / 0 fail** (~254 ms, exit 0) |
| `npm run test:walkthrough` | Playwright E2E on its own server at :4175 — chapter 1 full text, 40-entry rail, metadata/cue/progress, line mode, navigation, CodeMirror run + check 3/3, completion, a11y names/targets/heading, prologue/epilogue, full 40-entry rail traversal, mobile overflow and mobile line mode | **13/13** (exit 0) |
| `cd backend && node --test test/walkthrough-data.test.js` | Loader contract: 40 entries, 19,674 words, order, hashes, chapter 1 pin, null ids, cache reset, nested body paths and escape rejection | **9/9** (exit 0) |
| `npm test` | Backend suite: 77 non-integration (including the 9 new loader tests) + 5 core-loop (PostgreSQL) | CI `test` check passed; local full suite not run here (no `.env.test`/Postgres service) |

Notes:

- `npm run test:walkthrough` hardcodes port **4175** in `verify.cjs` and writes `frontend/walkthrough/screenshots/*.png`, which are tracked — expect modified screenshots in `git status` after a run.
- Stop anything on 4174/4175 first (`lsof -i :4175`); the E2E fails loudly if the port is taken.
- Not run: `npm test` (backend), `npm run test:e2e*`, and a Docker build — see §5.

## 4. Deployment

Production is the Fastify app (`backend/src/server_fastify.js`), not the dev server.

Routes:

- `GET /api/walkthrough` — manifest via `getWalkthroughManifest()`
- `GET /api/walkthrough/:id` — one entry via `getWalkthroughEntry()`; unknown id → 404 `Chapter not found`
- `GET /api/walkthrough/beats` — proposed beats via `getWalkthroughBeats()`

Data: `backend/src/walkthrough-data.js` loads `content/walkthrough/manifest.json` and `code-beats.json`, resolves bodies under `backend/src/content/manuscript/`, keeps nested `bodies/**` paths intact, rejects paths that escape the bodies tree, and hashes every body against the manifest before returning it.

Static serving: Fastify's `@fastify/static` root is `frontend/`; `/walkthrough/...` is matched by the `STATIC_ASSET` regex and is exempt from the default rate limit (GET only). Loopback (`127.0.0.1`, `::1`) is also exempt. The `/api/walkthrough*` JSON is **not** exempt and counts against `RATE_LIMIT_MAX` (default 100/min per client, window default 1m).

Docker (`backend/Dockerfile`, build context repo root per `docker-compose.yml`): the builder copies `backend`, `frontend`, **`content/walkthrough`**, and the PDF; the production stage serves the API and static frontend. The CI `docker` check builds the image successfully (`docker build -f backend/Dockerfile -t cognoscent-echo:ci .`); a full `docker compose` run with PostgreSQL was not performed locally.

Deploy checklist:

1. Keep `content/walkthrough/manifest.json` and `code-beats.json` in the image (small, and hash-checked at request time).
2. Run `node content/walkthrough/validate.js` in CI/build so order or hash breaks fail the build instead of shipping.
3. Smoke the three routes against a reachable database after deploy: `/api/walkthrough`, `/api/walkthrough/1`, `/api/walkthrough/beats`.
4. If content is replaced, confirm body hashes still match; the loader refuses mismatched bodies rather than serving stale prose.
5. Pass DB and optional AI settings at runtime via environment; do not bake `.env` or secrets into the image.

## 5. Known gates / not verified

1. **Only chapter 1 has a wired lesson.** `content/walkthrough/code-beats.json` lists 38 proposed beats (one per numbered chapter) with `lessonId: null` and `backendLessonDependency: false`; `lesson-signal-baseline` is the only live lesson (starter passes 3/3). The other 37 need references, checks, hints, and backend wiring.
2. **Guides are placeholders.** All 40 entries carry `summary`/`why`/`terms` fields; the page shows "Guide pending content review" instead of invented commentary. Editorial review is still required.
3. **Live Fastify API not exercised.** Starting the backend with the local `backend/.env` fails with `password authentication failed for user "postgres"` because the running PostgreSQL expects a different credential. The loader and dev server were used instead. With a working database, smoke the three routes and re-run the E2E against the real app.
4. **Visual review blocked.** Vision analysis returned HTTP 402 (credits exhausted), so the page was verified by DOM/geometry/E2E and prior pilot evidence, not a fresh screenshot pass. Screenshots: `frontend/walkthrough/screenshots/`.
5. **Docker image build passes in CI; full compose/Postgres run not performed.** The CI `docker` check builds the image with the content COPY, but a full `docker compose` stack run was not done locally.
6. **No axe/screen-reader audit.** E2E covers keyboard-accessible names, focus, and overflow at 360/1440, not full WCAG contrast/ARIA validation.
7. **Simulation unchanged.** The 20-chapter graph remains the interactive app and does not link into the walkthrough yet.

## 6. Troubleshooting

| Symptom | Cause / fix |
|---|---|
| E2E "did not start" on :4175 | Port in use, or Playwright/Chromium missing (`npx playwright install chromium`) |
| E2E editor-run timeout | Transient; rerun once; confirm `frontend/walkthrough/dist/editor.js` exists and is current |
| `/walkthrough/` 404 | Wrong cwd/server root, or `frontend/walkthrough/index.html` missing |
| Validator hash failures | Content edited without regenerating/re-verifying; compare against the backend manifest |
| Blank page or console errors | Stale or missing `frontend/walkthrough/dist/` assets; restore/rebuild them |
| Port 4174 busy | Start with `PORT=4176 npm run serve:walkthrough` (the dev server honours `PORT`; the E2E port is fixed at 4175) |