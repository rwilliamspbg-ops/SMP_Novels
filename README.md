# Cognoscent Echo

Interactive narrative prototype: you are a protocol engineer, legal arbiter, and quantum analyst inside the Aegis Core. The current build includes a unified `/novel/` app for the full 40-chapter manuscript plus the 20-chapter Simulation, with one content/renderer/art pipeline; the 40-entry manuscript remains canonical prose and the 20-chapter graph supplies the choice/endings layer.

**Status:** prototype/demo, not a production SaaS. Phase 1 sandbox execution is browser-only JavaScript in a Web Worker (no Go/WASM/server-side execution), and AI assist is optional, read-only tutoring. There is no Monaco editor or React build. The unified `/novel/` prototype is one app with one renderer and one art pipeline; `/walkthrough/` is the full 40-entry backgrounded read, and `/visual-novel/` is legacy/reference during transition. The live interactive graph is 20 chapters and 34 choices by default, with four terminal endings (4, 5, 14, and 20); the original 6-chapter, 7-choice baseline remains available behind `EXPANSIONS_ENABLED=0`. The 40-entry manuscript is canonical prose (prologue, 1–38, epilogue); the PDF remains an export.

### Novel explainer

<p align="center">
  <a href="artifacts/demo/novel-explainer.mp4">
    <img src="artifacts/demo/novel-explainer.gif" alt="Novel explainer (animated GIF excerpt): title and read mode, the FramePool terminal, the five-way bridge, the ch6–38 novel path, a Simulation ending, and the chapter map." width="640">
  </a>
</p>

The GIF loops inline; click it (or use the link below) for the full 113s MP4. Direct download: [novel-explainer.mp4](artifacts/demo/novel-explainer.mp4).

The explainer walks through the real `/novel/` app: the title and help, Read mode across all 40 chapters, Play from the prologue through the FramePool terminal and the five-way bridge, the ch6–38/epilogue manuscript path, the Simulation ch7–20 with the G-2029-051 vote and endings 14/20, and the 58-row chapter map. It is a 113s Playwright recording with on-screen captions and an instrumental bed; the GIF is a 30s excerpt.

## What works (verified)

- Fastify 5 API + PostgreSQL 15; one image serves the API, the static frontend, and the PDF.
- Session-cookie auth: scrypt password hashes, opaque 32-byte tokens, SHA-256 token hashes, httpOnly/SameSite=Strict/Secure-in-production cookies, 7-day expiry, logout revocation, and a timing-safe unknown-user login path.
- 20-chapter narrative graph: the 6-chapter baseline in `backend/src/narrativeData.js` composed with the validated expansion package (chapters 7-20) in `backend/src/content/expansions/`. Edges include `1 → 2/3`, `2 → 4/5`, `3 → 2/6/7`, `6 → 2/8`, `7 → 8/6`, `8 → 2/5/9`, `9 → 10/11/12`, `10 → 11/12`, `11 → 12`, `12 → 13`, `13 → 14/15`, `15 → 16`, `16 → 17/18`, `17 → 18/19`, `18 → 19/20`, and `19 → 20`; terminals are 4, 5, 14, and 20, with 34 choices and a longest path of 16 chapters. `EXPANSIONS_ENABLED=0` serves the untouched 6-chapter, 7-choice baseline; the baseline object is never mutated.
- Manuscript reader: `GET /api/manuscript` returns a manifest (ids, titles, pages, normalized word counts, sha256 hashes, source hash) without bodies; `GET /api/manuscript/:id` returns one normalized body. The 40 entries are hard-wrap-normalized, soft-hyphen-reviewed, and hash-verified on load.
- Choice → state transition in a transaction: JSONB decisions, event log, optional governance vote; progress survives a full server restart.
- Governance beat on chapter 2: the choice records a per-user vote for `G-2029-047` and advances the story. The tally endpoint reports per-option counts. It is not a global consensus engine and does not determine an ending.
- Static frontend (vanilla JS, no build) and `THE_COGNOSCENT_ECHO.pdf` served by the API.
- Unified `/novel/` full scope: one app/renderer/content adapter with the full 40-chapter novel path (ch6–38/epilogue) plus Simulation ch7–20, 89 choices, endings 4/5/14/20, FramePool, G-2029-047/051 votes, journal/codex/map, save/export/import, audio off by default, and a 31-asset procedural art set (13 backgrounds, 16 portraits, 2 fallbacks). It runs from real content/assets on a static server; `npm run test:novel:all` passes the 346-check content validator, 710-check asset validator, 24 unit tests (novel, read, sync), and both the prototype and full 40/20 Playwright E2Es (including portrait/text visibility, 1440×900, 360×640, reduced motion, keyboard, and axe 0). The backend-backed sync E2E (`npm run test:novel:sync:e2e`, needs the test database) covers server-only adopt, local push, and server load.
- Sandbox (Phase 1): chapter 1 is a live FramePool lesson (Go reference, JavaScript practice editor, Run/Reset/Check, and Elias explain/hint/review/fix), and chapters 7-9 and 11-20 carry chapter-linked JavaScript lessons (null-sink triage, frozen loops and quorums, evidence ledgers, pattern checks, frame sequences, quorum reconciliation, ring drains, correction windows, voter registration, backpressure, hash chains, gap audits). The top-level Sandbox tab also has four free practice labs and a blank lab. Code runs in a Web Worker with a 2.5s hard timeout; the backend never executes user code. AI assist is optional, authenticated, and rate-limited.
- `npm test`: 82 non-integration tests pass across the unit suites. `npm test` also runs 5 core-loop integration tests (87 total) when `backend/.env.test` points at a reachable PostgreSQL; `npm run test:db:setup` creates/validates that file.
- Playwright E2E against the default 20-chapter app: register → 1 → 2 (vote panel) → 4 (terminal) → reload still shows chapter 4 → 40-chapter manuscript picker → manifest/body hash checks → train/generate/restart → PDF and anonymous admin checks. A second journey covers the long path `1 → 3 → 7 → 8 → 9 → 10 → 11 → 12 → 13 → 14` (new ending) and the `6 → 8` Mirror Layer insertion, plus the `13 → 15` ending. Loading/retry/error states and mobile/accessibility checks are covered by `npm run test:e2e:ux`.
- Standalone SMIP demo console (`frontend/smip-demo`): start/skip/replay, captions, speech synthesis, scene transitions, and a mobile layout; linked from the reader UI.
- `npm run test:smip-demo` checks the SMIP console polish at 360x640/667x375: secondary-text contrast/min size, 44px targets, keyboard focus, reduced motion, and asset failure/retry.

## Quick start (Docker, recommended)

```bash
cp .env.example .env
# edit .env: set DB_PASSWORD to a generated value (openssl rand -hex 24)
docker compose up --build
# open http://localhost:3001
```

The app creates its schema on first boot. `docker compose down` keeps the database; `docker compose down -v` deletes it. The default image serves the 20-chapter story; set `EXPANSIONS_ENABLED=0` in `.env` to run the 6-chapter baseline instead.

### Demo mode

For a presenter-ready account against a throwaway database:

```bash
DEMO_MODE=1 DEMO_PASSWORD="$(openssl rand -hex 18)" npm run seed:demo
```

The script creates or updates reader `demo`, is idempotent, and prints the password (or generates one when `DEMO_MODE=1` and no password is supplied). It refuses to run in production unless `ALLOW_DEMO_SEED=true` is set explicitly. See [DEMO.md](DEMO.md) for the 3-minute presenter script and [DEMO_SCOPE.md](DEMO_SCOPE.md) for what is deliberately not in the demo.

## Quick start (local)

Prerequisites: Node 20+ (CI and current dev images use 22), PostgreSQL 15 (running locally or reachable), and `openssl` for generating a password.

```bash
cp .env.example backend/.env
# edit backend/.env: DB_HOST, DB_PORT, DB_NAME, DB_USER, DB_PASSWORD
cd backend
npm ci
npm start          # http://localhost:3001
```

The app reads `backend/.env` via dotenv. The Compose service name (`postgres`) and port 5432 apply inside the container; for local dev use your Postgres host/port.

For tests, use the bootstrap; it writes the gitignored `backend/.env.test` and verifies the connection:

```bash
cd backend
npm run test:db:setup        # local defaults: /var/run/postgresql, current user, interactive_novel_test, peer auth
npm run test:integration     # 5 core-loop tests
npm test                     # full 87 when .env.test is present
```

Override with `TEST_DB_HOST/PORT/NAME/USER/PASSWORD` (or `PGHOST`/`PGPORT`/`PGUSER`/`PGPASSWORD`); use `--force` to rewrite `.env.test` and `--check` to validate it. CI supplies `DB_*` service credentials and does not need this script.

Manual fallback:

```bash
createdb interactive_novel_test
cp .env.example backend/.env.test
# set DB_NAME=interactive_novel_test and your host/port
```

`backend/.env.test` is gitignored. The test truncates the story/progress/governance tables at startup.

### Demo console

`frontend/smip-demo/` is a standalone presentation console. It has start/skip/replay, captions, speech synthesis, scene transitions, and a mobile layout; the reader UI links to it as **Demo console**. Open `frontend/smip-demo/index.html` directly, or serve the `frontend` directory and use the link. It loads Tailwind/Font Awesome/CDN assets, so network access is required.

## Full walkthrough

The walkthrough remains the linear reference reader for the canonical **40-entry manuscript** — Prologue, chapters 1–38, Epilogue — **19,674 words** with 118 cues, 12 scene families (F1–F12), reading progress, line mode, and a CodeMirror code studio. The interactive **20-chapter Simulation** (3,545 words, 34 choices, four terminals: 4, 5, 14, 20) is the choice/endings layer; `/novel/` integrates it rather than running as a separate product. The standalone `/visual-novel/` is the visual/interactive prototype and legacy seed.


| | Full walkthrough | Simulation |
|---|---|---|
| Content | 40 entries, 19,674 words, third person | 20 chapters, 3,545 words, second person |
| Shape | linear reading order | branching choices (34) |
| Code practice | 38 beats: 1 proposed chapter 1 pilot + 37 wired lessons 2–38 | 14 live lessons |

Run and verify it:

```bash
npm run serve:walkthrough   # http://127.0.0.1:4174/walkthrough/
npm run test:walkthrough    # Playwright E2E on :4175 (14/14)
node content/walkthrough/validate-lesson.js   # 37/37 lesson files
node content/walkthrough/wire-lessons.cjs     # idempotent 37-lesson wiring
node content/walkthrough/validate.js          # full manifest/beats/guides PASS
npm run review:walkthrough                    # 7 states, 0 axe; CLS residual
docker compose up -d --build                  # smoke on :3001 (left running)
npm run test:frontend       # 11 scene-engine/store unit tests
```

Chapter 1 is the proposed pilot fixture (its starter passes 3/3); chapters 2–38 each have an authored lesson/guide and a wired beat. The 37 lesson envelopes include 5 objectives, 4–5 hints, 5–6 executable tests, a reference/starter, five terms, and a guide; chapter 2 opens with “The Offer” and passes `Passed 5/5` with the reference loaded. Prologue, chapter 1, and epilogue guides remain placeholders pending editorial review. The walkthrough includes the full 40-entry rail and chapters 1–3, including the authored guides, references, and `Passed 5/5` checks for chapters 2–3.

Status and gates: [expansion report](docs/walkthrough-pilot-report.md) · [plan](docs/immersive-walkthrough-plan.md) · [runbook](docs/walkthrough-runbook.md) · [fresh review](docs/walkthrough-review.md). The expansion is complete: 37/37 lesson files, 37 wired beats, backend/E2E 14/14, Docker smoke PASS, and 7/7 review states with 0 axe violations. Remaining: three placeholder guides (prologue/chapter 1/epilogue), desktop CLS 0.19162, full host backend suite/`test:e2e*` not rerun, and human visual/screen-reader sign-off.

## Unified novel

`/novel/` is one app, not a reader plus a visual novel: one content adapter, one renderer, one art pipeline, one save model. It ships the full 40-chapter novel path (ch6–38/epilogue) plus Simulation ch7–20, 89 choices, endings 4/5/14/20, the FramePool terminal, G-2029-047/051 votes, journal/codex/chapter map, save/export/import, audio off by default, and a 31-asset procedural art set (13 backgrounds, 16 portraits, 2 fallbacks). The content system carries all 40 manuscript entries and the 20-chapter/34-choice/4-ending canon map; the app prefers `manifest.full.json` (63 entries, 54 chapters, 89 choices, endings 4/5/14/20) and falls back to the 15-entry ch1–5 prototype slice.

The title screen also opens **Read mode**, which renders the full 40-chapter manuscript (19,818 words) in the same shell: chapter rail/select, per-chapter progress, previous/next, and a progress bar. Read progress is local, and resuming returns you to the last chapter you opened. Play saves are local-first; when a session exists they also sync to `/api/novel/run` (last-write-wins by `run.updatedAt`; the server wins when it is newer, a newer local save wins and is pushed).

Consolidation status: `/walkthrough/` and `/visual-novel/` still serve normally. Set `LEGACY_REDIRECTS=1` to 301 them to `/novel/?mode=read` and `/novel/?mode=visual` (Phase 0, opt-in). `node scripts/canon-audit.cjs` checks the manuscript ↔ unified scene ↔ narrative map and body hashes.

**Explainer demo:** [Novel explainer (MP4, ~24 MiB, 1:53)](artifacts/demo/novel-explainer.mp4) — a 113s Playwright recording of the real `/novel/` app with on-screen captions and an instrumental bed, plus a 30s GIF (`artifacts/demo/novel-explainer.gif`). It covers Read mode (40 chapters), Play ch1–5 and the bridge, the ch6–38/epilogue path, the Simulation ch7–20 with endings 14/20, and the chapter map. This replaces the earlier 31s promo as the README demo; the older promo and ~90s cut remain in `artifacts/demo/` for reference.

Run and verify:

```bash
npm run serve:novel            # http://127.0.0.1:4175/novel/
bash artifacts/demo/render-novel-explainer.sh   # regenerate the novel explainer MP4/GIF (tracked artifacts)
bash artifacts/demo/render-demo.sh   # regenerate the ~90s longer cut (tracked artifact)
npm run build:novel:manuscript # regenerate frontend/novel/content/manuscript.json from the canonical manuscript
npm run test:novel:all         # content/assets/unit + prototype and full 40/20 Playwright E2Es (play and read modes)
npm run test:novel:read:e2e    # read mode only: 40 chapters, nav, progress, resume, mobile, axe
npm run test:novel:sync:e2e    # backend + Postgres sync E2E (server push/load, needs test DB)
node content/unified/validate.cjs   # 346 checks (or npm run test:novel:content)
python3 scripts/novel-assets/validate.py  # 710 checks (or npm run test:novel:assets)
```

The prototype is local-first: saves and read progress live in the browser with export/import. When a session exists, play saves also sync to `/api/novel/run` (a `novel_runs` Postgres row, last-write-wins by `run.updatedAt`); the server wins when it is newer, and a newer local save wins and is pushed. Read progress remains local. Play is the full 40/20 path: the prologue + ch1–5 prototype scenes (plus ch6–38/epilogue manuscript entries) normalized to third person, with the manuscript prologue/ch1–5 prose carried as canonical entries with hashes. Known limits: Play is full 40/20 (ch6–38/epilogue plus Simulation ch7–20 and endings 4/5/14/20); the remaining work is the 12-family art/audio upgrade and the legacy redirect cutover. The app's built-in audio stays off by default (the separate demo films have original instrumental beds). Docker is stopped/pruned; the checked-in local `.env` Postgres password mismatch is pre-existing and integration uses peer auth/test DB. See [the unified plan](docs/unified-novel-plan.md) and [the art bible](docs/art/unified-style.md).

## Project layout

```
backend/
  src/server_fastify.js   Fastify routes, static/PDF serving, auth hooks
  src/database.js         pool, schema, auth/session, progress/choice logic
  src/narrativeData.js    the 6-chapter baseline graph
  src/narrative-loader.js composes the 7-20 expansion package (default) or the baseline (opt-out)
  src/demoSeed.js         demo password guard and idempotent demo reader seed
  src/content/expansions/ chapters 7-20 and the composition manifest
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
  src/content/expansions/                        staged chapters 7-20 package
  scripts/build-manuscript.js    regenerate manifest, bodies, and review
  test/core-loop.test.js                integration tests (real Postgres)
  test/expansion-content.test.js        expansion schema/graph/rejection tests
  test/manuscript-normalization.test.js normalizer/manifest/hash tests
  test/narrative-loader.test.js         feature-flag/loader tests
  test/sandbox.test.js                  catalog/assist/rate-limit/blank-lab tests
  test/e2e.cjs                         default 20-chapter UI E2E
  test/e2e-expansions.cjs              long-path story E2E (1 → 15 and 6 → 8)
  test/content-contract.test.js        graph shape/additivity/default-flag tests
  test/demo-seed.test.js               demo password/guard/seed tests
  test/error-handling.test.js          consistent error contract
  scripts/run-e2e.sh                    isolated local E2E harness (own Postgres + app port)
scripts/seed-demo.js                  idempotent demo reader seed
frontend/src/onboarding.js            first-run tour and onboarding UI
frontend/src/sandbox-polish.css       sandbox editor/console responsive styles
frontend/
  index.html              game shell
  src/app.js              client flow (register/login, chapter, choices, metrics)
  src/sandbox-runner.js   Web Worker execution client
  src/sandbox-worker.js   isolated JavaScript execution worker
  src/sandbox-console.js  lesson console (Run/Reset/Check/AI)
  src/sandbox-view.js     Sandbox catalog and protocol-lab workspace
  src/style.css           UI styles
  novel/                  unified /novel/ prototype: one shell/renderer/content adapter, assets, dev server
  visual-novel/           legacy VN pilot app (visual seed)
  walkthrough/            full 40-entry backgrounded linear reader
  smip-demo/              standalone presentation console (start/skip/replay, captions, speech)
content/
  unified/                canonical 40-entry/20-chapter canon map, prologue/ch1–5 seed plus ch6–38/epilogue playable content, schema/validator
  visual-novel/           legacy VN pilot content
  walkthrough/            40-entry manuscript content/validator
scripts/
  novel-assets/           deterministic unified art generator + 710-check validator
docs/
  art/                    unified steampunk-techno style bible and integration contract
  unified-novel-plan.md   approved one-novel plan and phase roadmap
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
- Global governance consensus/epilogues: the vote is per-user and the graph has four terminal chapters.
- Admin authoring UI: `/admin/chapters` is a read-only admin endpoint; there is no editor.
- Full 40/20 play integration is implemented: Read and Play both cover all 40 chapters, the full manifest adds Simulation ch7–20 and endings 14/20, and the bridge hands off to prototype endings 4/5. Full 12-family art and composed audio remain; backend persistence is implemented (`/api/novel/run` + `novel_runs`, with a stale-write guard and sync E2E).
- Backend migration for pre-existing `/novel/` rows: none exist (the app was local-first); `vn_runs` keeps the pilot's columnar schema. The new `novel_runs` table is created by `initializeSchema` and is the only novel persistence path.

## Sandbox (Phase 1)

Chapter 1 is a live lesson, not a display-only snippet: the interactive zone shows the canonical Go reference, a JavaScript practice editor, Run/Reset/Check, an output console, and Elias explain/hint/review/fix assist. The top-level Sandbox tab lists all 19 lessons: 14 chapter-linked story lessons (chapters 1, 7-9, and 11-20) and five free lessons (bounded frame pools, quorum thresholds, descriptor rings, the ring buffer, and a blank lab), each with reference code, a practice starter, assertions, and progressive hints, plus the same console. Every chapter with a `code_snippet` element mounts its lesson; the Go reference (for example `chapter7_null_sink`) is display-only beside the JavaScript practice. Execution is client-side only: a dedicated Web Worker blocks DOM/network/storage/parent access and is terminated after a 2.5s hard timeout. `POST /api/sandbox/assist` is authenticated and rate-limited; it never executes code. AI is optional — with `SANDBOX_AI_BASE_URL`/`SANDBOX_AI_API_KEY` unset the UI still runs and checks, and shows a clear "not configured" state.

- [Architecture, security model, API reference, manual test checklist, and Phase 2 backlog](docs/sandbox-phase1.md)
- Shared catalog: `GET /api/sandbox/lessons`; assist: `POST /api/sandbox/assist` (see `.env.example` for the OpenAI-compatible vars).
- Automated coverage: `backend/test/sandbox.test.js` (catalog, validation, unknown lesson, unconfigured AI, upstream failure, per-user rate limit, blank-lab empty reference, per-mode token budgets, hint reference gating, concurrency guard, client abort).
- Running a local model (no API key, no per-token cost) and the measured benchmarks: [docs/LOCAL_AI.md](docs/LOCAL_AI.md).

## Tests and verification

```bash
cd backend && npm run test:db:setup && npm test   # 82 non-integration + 5 core-loop (87 total)
cd .. && npm run test:e2e       # baseline app on :3001 + Playwright Chromium
BASE_URL=http://127.0.0.1:3101 npm run test:e2e:expansions
```

The default graph is the 20-chapter story. `EXPANSIONS_ENABLED=0` starts the 6-chapter baseline if you need to compare it; the default E2E and the story E2E both exercise the expanded graph.

Unified novel verification: `npm run test:novel:all` runs the content validator (346 checks), the asset validator (710 checks), 24 novel unit tests (novel/read/sync), and the Playwright E2Es (prototype ch1–5 plus full 40/20: 63 entries/54 chapters, novel ch06–38/epilogue, simulation endings 14/20, bridge endings 4/5, axe 0, no console errors). `npm run test:novel:full:e2e` runs the full-scope E2E alone. `npm run test:novel:sync:e2e` adds the backend-backed sync E2E (server-only adopt, local push, server load) and `backend/test/novel-runs.test.js` covers the `/api/novel/run` CRUD/auth/stale-conflict/validation surface; both pass with the peer-auth/test DB (`DB_HOST=/var/run/postgresql DB_USER=ryan DB_NAME=interactive_novel_test LOG_LEVEL=error`). The shared frontend suite is 43/43, the walkthrough suite 15/15, and backend 87/87.

`npm run content:manuscript` regenerates the manifest, bodies, and dehyphenation review from `src/content/manuscript.json`; `npm run content:manuscript:check` fails if the committed generated files are stale. The test suite runs the check, so a stale manifest cannot merge.

The E2E script is `test/e2e.cjs`; the expansion E2E is `test/e2e-expansions.cjs` and expects an app started with `EXPANSIONS_ENABLED=1` (the CI workflow starts that second instance on port 3101). The loading/retry/mobile/accessibility checks are in `test/e2e-ux.cjs` (`npm run test:e2e:ux`). Set `BASE_URL` if the app is elsewhere. Install the browser once with `npx playwright install chromium`.

The manuscript API is split: `/api/manuscript` is metadata only (40 entries, normalized word counts, per-entry and source sha256), and `/api/manuscript/:id` returns one body. The loader verifies every body hash against the manifest, so a truncated or edited body fails at request/load time instead of serving stale prose. The expansion package is on by default; `EXPANSIONS_ENABLED=0` serves the untouched 6-chapter baseline.

For an isolated local run with its own PostgreSQL container and app port (same steps as the CI e2e job):

```bash
bash scripts/run-e2e.sh
```

The harness runs the backend tests and the E2E, then leaves reports under `test-results/`. On failure it writes `e2e-failure.json`, a screenshot, and a Playwright trace. GitHub Actions runs the same flow in the `e2e` job against a service Postgres container.

## Security note

This repository was public and previously tracked environment files with a long history. The current change removes the live `.env*` files from the index and adds placeholders, but **history still contains the old values**. Rotate them before considering the exposure closed; see `SECURITY.md`. The new app uses opaque sessions, not JWTs, and has no hardcoded fallback secret.

## License

MIT. See `LICENSE`.
