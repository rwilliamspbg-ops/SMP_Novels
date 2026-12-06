# Cognoscent Echo

Interactive narrative prototype: you are a protocol engineer, legal arbiter, and quantum analyst inside the Aegis Core. The current build is a working core loop — register, read a chapter, choose an action, persist progress, continue — and it serves the full manuscript PDF.

**Status:** prototype/demo, not a production SaaS. The GitHub Pages site is the demo, including the WASM/zero-copy/Rowhammer demo work; the shipped prototype path below is the API/PDF/frontend baseline; Phase 1 sandbox execution is browser-only JavaScript in a Web Worker (no Go/WASM/server-side execution), and AI assist is optional, read-only tutoring. There is no Monaco editor or React build. The live interactive graph is 6 chapters by default; chapters 7-8 are opt-in behind `EXPANSIONS_ENABLED=1` (8 chapters, 13 choices). The manuscript is a separate 40-entry PDF extraction (prologue, 1-38, epilogue).

## What works (verified)

- Fastify 5 API + PostgreSQL 15; one image serves the API, the static frontend, and the PDF.
- Session-cookie auth: scrypt password hashes, opaque 32-byte tokens, SHA-256 token hashes, httpOnly/SameSite=Strict/Secure-in-production cookies, 7-day expiry, logout revocation, and a timing-safe unknown-user login path.
- 6-chapter narrative graph (`backend/src/narrativeData.js`): 1 → 2/3, 2 → 4/5, 3 → 2/6, 6 → 2; terminals 4 and 5. Chapters 7-8 are composed onto a validated clone of this graph when `EXPANSIONS_ENABLED=1` (8 chapters, 13 choices, longest path `1 > 3 > 7 > 6 > 8 > 2 > 4`); the baseline object is never mutated.
- Manuscript reader: `GET /api/manuscript` returns a manifest (ids, titles, pages, normalized word counts, sha256 hashes, source hash) without bodies; `GET /api/manuscript/:id` returns one normalized body. The 40 entries are hard-wrap-normalized, soft-hyphen-reviewed, and hash-verified on load.
- Choice → state transition in a transaction: JSONB decisions, event log, optional governance vote; progress survives a full server restart.
- Governance beat on chapter 2: the choice records a per-user vote for `G-2029-047` and advances the story. The tally endpoint reports per-option counts. It is not a global consensus engine and does not determine an ending.
- Static frontend (vanilla JS, no build) and `THE_COGNOSCENT_ECHO.pdf` served by the API.
- Sandbox (Phase 1): chapter 1 is a live FramePool lesson (Go reference, JavaScript practice editor, Run/Reset/Check, and Elias explain/hint/review/fix) and a top-level Sandbox tab with a lesson catalog and blank lab. Code runs in a Web Worker with a 2.5s hard timeout; the backend never executes user code. AI assist is optional, authenticated, and rate-limited.
- `npm test`: 30 tests (5 core-loop integration, 6 content/expansion/schema, 6 manuscript normalization/manifest, 5 narrative-loader/feature-flag, 8 sandbox catalog/assist/rate-limit).
- Playwright E2E: register → chapter 1 → 2 (vote panel) → 4 (terminal) → reload still shows chapter 4 → 40-chapter manuscript picker → manifest/body hash checks → train/generate/restart → PDF and anonymous admin checks. A separate Playwright job runs the same flow against an app started with `EXPANSIONS_ENABLED=1` and covers 1 → 3 → 7 → 8 → 5 and 1 → 3 → 6 → 8; loading/retry/error states and mobile/accessibility checks are covered by `npm run test:e2e:ux`.
- Standalone SMIP demo console (`frontend/smip-demo`): start/skip/replay, captions, speech synthesis, scene transitions, and a mobile layout; linked from the reader UI.
- `npm run test:smip-demo` checks the SMIP console polish at 360x640/667x375: secondary-text contrast/min size, 44px targets, keyboard focus, reduced motion, and asset failure/retry.

## Quick start (Docker, recommended)

```bash
cp .env.example .env
# edit .env: set DB_PASSWORD to a generated value (openssl rand -hex 24)
docker compose up --build
# open http://localhost:3001
```

The app creates its schema on first boot. `docker compose down` keeps the database; `docker compose down -v` deletes it.

## Quick start (local)

Prerequisites: Node 20+, PostgreSQL 15 (running locally or reachable), and `openssl` for generating a password.

```bash
cp .env.example backend/.env
# edit backend/.env: DB_HOST, DB_PORT, DB_NAME, DB_USER, DB_PASSWORD
cd backend
npm ci
npm start          # http://localhost:3001
```

The app reads `backend/.env` via dotenv. The Compose service name (`postgres`) and port 5432 apply inside the container; for local dev use your Postgres host/port.

For tests, create a separate database and point `backend/.env.test` at it:

```bash
createdb interactive_novel_test
cp .env.example backend/.env.test
# set DB_NAME=interactive_novel_test and your host/port
npm test           # from backend; 30 tests (22 existing + 8 sandbox)
```

`backend/.env.test` is gitignored. The test truncates the story/progress/governance tables at startup.

### Demo console

`frontend/smip-demo/` is a standalone presentation console. It has start/skip/replay, captions, speech synthesis, scene transitions, and a mobile layout; the reader UI links to it as **Demo console**. Open `frontend/smip-demo/index.html` directly, or serve the `frontend` directory and use the link. It loads Tailwind/Font Awesome/CDN assets, so network access is required.

## Project layout

```
backend/
  src/server_fastify.js   Fastify routes, static/PDF serving, auth hooks
  src/database.js         pool, schema, auth/session, progress/choice logic
  src/narrativeData.js    the 6-chapter baseline graph
  src/narrative-loader.js opt-in chapters 7-8 loader and feature flag
  src/manuscript-normalize.js hard-wrap/soft-hyphen normalizer and manifest builder
  src/manuscript-data.js  manifest/body loader and sha256 verification
  src/manuscript.js       backwards-compatible manuscript facade
  src/training.js         local n-gram training over normalized bodies
  src/audit_narrative.js  graph audit CLI
  src/sandbox/lessons.js   shared lesson catalog (Story + Sandbox + assist)
  src/sandbox/chapter1Lesson.js
  src/sandbox/assist.js    authenticated, rate-limited OpenAI-compatible tutor
  src/content/manuscript.json                    PDF extraction (provenance)
  src/content/manuscript.manifest.json           40-entry manifest and hashes
  src/content/manuscript.dehyphenation-review.json every line-break decision
  src/content/manuscript/bodies/*.json           normalized per-chapter bodies
  src/content/expansions/                        staged chapters 7-8 package
  scripts/build-manuscript.js    regenerate manifest, bodies, and review
  test/core-loop.test.js                integration tests (real Postgres)
  test/expansion-content.test.js        expansion schema/graph/rejection tests
  test/manuscript-normalization.test.js normalizer/manifest/hash tests
  test/narrative-loader.test.js         feature-flag/loader tests
  test/sandbox.test.js                  catalog/assist/rate-limit/blank-lab tests
  test/e2e.cjs                         baseline Playwright UI E2E
  test/e2e-expansions.cjs               expansion-flag Playwright UI E2E
  scripts/run-e2e.sh                    isolated local E2E harness (own Postgres + app port)
frontend/
  index.html              game shell
  src/app.js              client flow (register/login, chapter, choices, metrics)
  src/sandbox-runner.js   Web Worker execution client
  src/sandbox-worker.js   isolated JavaScript execution worker
  src/sandbox-console.js  lesson console (Run/Reset/Check/AI)
  src/sandbox-view.js     Sandbox catalog and protocol-lab workspace
  src/style.css           UI styles
  smip-demo/              standalone presentation console (start/skip/replay, captions, speech)
THE_COGNOSCENT_ECHO.pdf   separate manuscript (served at /novel.pdf)
docker-compose.yml        Postgres + API
```

The narrative is code, not a DB table. There is no `chapters` table in the runtime schema.

## Not implemented

- Server-side execution, Go WASM, or a remote runner: Phase 1 runs JavaScript in a browser Web Worker only. Chapter 1 has a Go reference and a JavaScript practice analogue.
- Monaco editor: Phase 1 uses a lightweight textarea editor; Monaco is a Phase 2 item.
- Server-side sandbox progress/scoring: check results are stored locally in the demo; Phase 2 will persist them per user and feed the metrics HUD.
- Remote multi-user code execution: not implemented; untrusted code must never go to a general-purpose server.
- React/Vite build: the frontend is plain JS served statically.
- Global governance consensus/epilogues: the vote is per-user and the graph has two terminal chapters.
- Admin authoring UI: `/admin/chapters` is a read-only admin endpoint; there is no editor.

## Sandbox (Phase 1)

Chapter 1 is a live lesson, not a display-only snippet: the interactive zone shows the canonical Go reference, a JavaScript practice editor, Run/Reset/Check, an output console, and Elias explain/hint/review/fix assist. The top-level Sandbox tab adds the lesson catalog, a blank lab, and the same console. Execution is client-side only: a dedicated Web Worker blocks DOM/network/storage/parent access and is terminated after a 2.5s hard timeout. `POST /api/sandbox/assist` is authenticated and rate-limited; it never executes code. AI is optional — with `SANDBOX_AI_BASE_URL`/`SANDBOX_AI_API_KEY` unset the UI still runs and checks, and shows a clear "not configured" state.

- [Architecture, security model, API reference, manual test checklist, and Phase 2 backlog](docs/sandbox-phase1.md)
- Shared catalog: `GET /api/sandbox/lessons`; assist: `POST /api/sandbox/assist` (see `.env.example` for the OpenAI-compatible vars).
- AI config (optional): local → `backend/.env`; Docker Compose → project-root `.env` (Compose reads it and passes the vars to the backend). See [where the variables come from](docs/sandbox-phase1.md#where-the-variables-come-from).
- Verify with a real session: `node scripts/smoke-sandbox-ai.js` with `SMOKE_TEST_SESSION_COOKIE` or `SMOKE_TEST_USERNAME`/`SMOKE_TEST_PASSWORD` set. It exits `2` and sends no request when no session is available.
- Automated coverage: `backend/test/sandbox.test.js` (catalog, validation, unknown lesson, unconfigured AI, upstream failure, per-user rate limit, blank-lab empty reference).

## Tests and verification

```bash
cd backend && npm test          # 30 tests (22 existing + 8 sandbox)
cd .. && npm run test:e2e       # baseline app on :3001 + Playwright Chromium
EXPANSIONS_ENABLED=1 BASE_URL=http://127.0.0.1:3101 npm run test:e2e:expansions
```

`npm run content:manuscript` regenerates the manifest, bodies, and dehyphenation review from `src/content/manuscript.json`; `npm run content:manuscript:check` fails if the committed generated files are stale. The test suite runs the check, so a stale manifest cannot merge.

The E2E script is `test/e2e.cjs`; the expansion E2E is `test/e2e-expansions.cjs` and expects an app started with `EXPANSIONS_ENABLED=1` (the CI workflow starts that second instance on port 3101). The loading/retry/mobile/accessibility checks are in `test/e2e-ux.cjs` (`npm run test:e2e:ux`). Set `BASE_URL` if the app is elsewhere. Install the browser once with `npx playwright install chromium`.

The manuscript API is split: `/api/manuscript` is metadata only (40 entries, normalized word counts, per-entry and source sha256), and `/api/manuscript/:id` returns one body. The loader verifies every body hash against the manifest, so a truncated or edited body fails at request/load time instead of serving stale prose. Chapters 7-8 are off by default; start with `EXPANSIONS_ENABLED=1 npm start` to compose and serve the validated 8-chapter, 13-choice graph.

For an isolated local run with its own PostgreSQL container and app port (same steps as the CI e2e job):

```bash
bash scripts/run-e2e.sh
```

The harness runs the backend tests and the E2E, then leaves reports under `test-results/`. On failure it writes `e2e-failure.json`, a screenshot, and a Playwright trace. GitHub Actions runs the same flow in the `e2e` job against a service Postgres container.

## Security note

This repository was public and previously tracked environment files with a long history. The current change removes the live `.env*` files from the index and adds placeholders, but **history still contains the old values**. Rotate them before considering the exposure closed; see `SECURITY.md`. The new app uses opaque sessions, not JWTs, and has no hardcoded fallback secret.

## License

MIT. See `LICENSE`.
