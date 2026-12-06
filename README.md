# Cognoscent Echo

Interactive narrative prototype: you are a protocol engineer, legal arbiter, and quantum analyst inside the Aegis Core. The current build is a working core loop — register, read a chapter, choose an action, persist progress, continue — and it serves the full manuscript PDF.

**Status:** prototype/demo, not a production SaaS. The GitHub Pages site is the demo, including the WASM/zero-copy/Rowhammer demo work; the shipped prototype path below is the API/PDF/frontend baseline and still has no WASM/Go execution, AI generation, React, or Monaco editor. The interactive graph has 6 chapters; the PDF is a separate 38-chapter manuscript.

## What works (verified)

- Fastify 5 API + PostgreSQL 15; one image serves the API, the static frontend, and the PDF.
- Session-cookie auth: scrypt password hashes, opaque 32-byte tokens, SHA-256 token hashes, httpOnly/SameSite=Strict/Secure-in-production cookies, 7-day expiry, logout revocation, and a timing-safe unknown-user login path.
- 6-chapter narrative graph (`backend/src/narrativeData.js`): 1 → 2/3, 2 → 4/5, 3 → 2/6, 6 → 2; terminals 4 and 5.
- Choice → state transition in a transaction: JSONB decisions, event log, optional governance vote; progress survives a full server restart.
- Governance beat on chapter 2: the choice records a per-user vote for `G-2029-047` and advances the story. The tally endpoint reports per-option counts. It is not a global consensus engine and does not determine an ending.
- Static frontend (vanilla JS, no build) and `THE_COGNOSCENT_ECHO.pdf` served by the API.
- `npm test`: 11 backend tests (5 core-loop + 6 content/expansion: restart persistence, user isolation, admin authorization, input validation, manuscript/training/restart, and expansion validation/narrative schema).
- Playwright E2E: register → chapter 1 → 2 (vote panel) → 4 (terminal) → reload still shows chapter 4 → 40-chapter manuscript picker → train/generate/restart → PDF and anonymous admin checks; loading/retry/error states and mobile/accessibility checks are covered by `npm run test:e2e:ux`.
- Standalone SMIP demo console (`frontend/smip-demo`): start/skip/replay, captions, speech synthesis, scene transitions, and a mobile layout; linked from the reader UI.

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
npm test           # from backend; 11 tests
```

`backend/.env.test` is gitignored. The test truncates the story/progress/governance tables at startup.

### Demo console

`frontend/smip-demo/` is a standalone presentation console. It has start/skip/replay, captions, speech synthesis, scene transitions, and a mobile layout; the reader UI links to it as **Demo console**. Open `frontend/smip-demo/index.html` directly, or serve the `frontend` directory and use the link. It loads Tailwind/Font Awesome/CDN assets, so network access is required.

## Project layout

```
backend/
  src/server_fastify.js   Fastify routes, static/PDF serving, auth hooks
  src/database.js         pool, schema, auth/session, progress/choice logic
  src/narrativeData.js    the 6-chapter graph (source of truth)
  src/audit_narrative.js  graph audit CLI
  test/core-loop.test.js  integration tests (real Postgres)
  test/expansion-content.test.js  content/expansion tests (real Postgres)
  test/e2e.cjs            Playwright UI E2E
  scripts/run-e2e.sh      isolated local E2E harness (own Postgres + app port)
frontend/
  index.html              game shell
  src/app.js              client flow (register/login, chapter, choices, metrics)
  src/style.css           UI styles
  smip-demo/              standalone presentation console (start/skip/replay, captions, speech)
THE_COGNOSCENT_ECHO.pdf   separate manuscript (served at /novel.pdf)
docker-compose.yml        Postgres + API
```

The narrative is code, not a DB table. There is no `chapters` table in the runtime schema.

## Not implemented

- WASM/Go execution or a code playground: chapter 1 shows a Go snippet and a copy button; it does not compile or run it.
- AI generation/memory: removed from the runtime path; there is no `/ai-response` route.
- Monaco editor: snippets are rendered as text.
- React/Vite build: the frontend is plain JS served statically.
- Global governance consensus/epilogues: the vote is per-user and the graph has two terminal chapters.
- Admin authoring UI: `/admin/chapters` is a read-only admin endpoint; there is no editor.

## Tests and verification

```bash
cd backend && npm test          # 11 integration tests against PostgreSQL
cd .. && npm run test:e2e       # needs the app running on :3001 and Playwright Chromium
```

The E2E script is `test/e2e.cjs`; the loading/retry/mobile/accessibility checks are in `test/e2e-ux.cjs` (`npm run test:e2e:ux`). Set `BASE_URL` if the app is elsewhere. Install the browser once with `npx playwright install chromium`.

For an isolated local run with its own PostgreSQL container and app port (same steps as the CI e2e job):

```bash
bash scripts/run-e2e.sh
```

The harness runs the backend tests and the E2E, then leaves reports under `test-results/`. On failure it writes `e2e-failure.json`, a screenshot, and a Playwright trace. GitHub Actions runs the same flow in the `e2e` job against a service Postgres container.

## Security note

This repository was public and previously tracked environment files with a long history. The current change removes the live `.env*` files from the index and adds placeholders, but **history still contains the old values**. Rotate them before considering the exposure closed; see `SECURITY.md`. The new app uses opaque sessions, not JWTs, and has no hardcoded fallback secret.

## License

MIT. See `LICENSE`.
