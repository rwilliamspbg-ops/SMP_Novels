# Visual Novel pilot — integration and verification

Status: implemented and verified locally; all changes are uncommitted for review. No commit or push has been made.

## Scope

- Standalone `/visual-novel/` app: chapters 1–5, 14 scenes, 27 choices, endings 4 and 5, second person, procedural SVG art, optional Web Audio (off by default).
- Chapter 1 `chapter1_framepool` code challenge runs in a browser Web Worker; the server executes no code.
- Chapter 2 governance vote `G-2029-047` has options 1 (`lower-threshold`) and 2 (`maintain-threshold`); option 2 leads to chapter 5 / ending 5, option 1 to chapter 4 / ending 4. Voting upserts one row per user/proposal.
- Journal/codex/chapter map, save/export/import, settings, keyboard, reduced motion, and responsive layouts are included.
- The 20-chapter / 34-choice narrative remains the full spine; the 40-entry manuscript remains a separate reference layer.

## Architecture

- Frontend: `frontend/visual-novel/` — vanilla ES modules (`main`, `renderer`, `ui`, `resolve`, `state`, `content-loader`, `fallback-content`, `art`, `a11y`, `settings`, `audio`, `save-sync`, `code-challenge`), styles, and assets.
- Backend: `backend/src/vn/{content,validator,routes,service}.js`, `vn_runs` schema in `backend/src/database.js`, routes/static mounting in `backend/src/server_fastify.js`.
- Content: `content/visual-novel/{manifest.json,characters.json,scenes/ch-01…ch-05.json}`, validated by `content/visual-novel/validate.cjs`.
- Assets: `frontend/visual-novel/assets/{backgrounds,portraits}` fallbacks plus the canonical content paths under `assets/visual-novel/{bg,portraits}`; `assets/manifest.json` records sizes/SHA-256 for all referenced files.
- Content API is read-only and server-validated; invalid/missing content returns 503 without taking down existing routes. The app falls back to built-in content and local saves if the backend is unavailable.

## API contract

- `GET /api/visual-novel/content` — 14 scenes, start `ch-01-open`, vote options `[1,2]`, ending map.
- `GET /api/visual-novel/state` — creates/loads the authenticated run; returns `run.currentScene`, `run.ending`, path, flags, code beats, vote.
- `POST /api/visual-novel/choice` — `{sceneId, choiceId, voteOption?}`; applies the choice, records the vote if present, returns the next scene/ending/run/vote.
- `POST /api/visual-novel/restart` — clears the active run while preserving the governance vote row.
- Unauthenticated calls return 401. `/visual-novel/*` static assets and the app shell are public; static/rate-limit exceptions are intentional.

## Verification (2026-12-16)

- Content validator: PASS (5 chapters, 14 scenes, 27 choices, endings 4/5).
- Backend suite: 87/87 with `DB_HOST=/var/run/postgresql DB_USER=ryan DB_NAME=interactive_novel_test`.
- Frontend unit suite: 31/31 (20 VN + 11 existing).
- Real backend/content/static Playwright E2E: PASS — FramePool challenge, G-2029-047 maintain → chapter 5 → ending 5, export, reload restore from the authenticated server run, Journal/Codex/Chapter map/Settings, 360×640 no overflow, reduced motion, keyboard activation, 401 boundary, 14-scene content/static/asset paths, no console/page errors.
- axe-core 4.14.1 WCAG 2.0/2.1 A/AA: 0 violations on title, play with the challenge, ending ledger, after reload, and each of the four dialogs.
- Performance on the local harness: 26 requests, 300.4 KiB decoded, DOM/load ~105 ms; the E2E caps decoded payload at 2 MB.
- Asset manifest: all files exist with matching sizes/SHA-256; well-formed SVG; no external references.
- Default backend `.env` Postgres credential mismatch: the checked-in local password is rejected by the running local Postgres. Integration used peer auth/test DB instead; no credentials were printed or committed. This is pre-existing environment configuration, not a VN defect.

## Remaining work

- Full 20-chapter adaptation (15 more chapters), 5-user playtest, and visual/perf review beyond the automated E2E.
- Docker-based smoke was not run because Docker is stopped/pruned in this workspace.
- The checked-in local `.env` credential mismatch should be resolved by the operator (no credential value is recorded here).
- No commit/push until approved.

## Key files

- `frontend/visual-novel/README.md` — run/tests/limits.
- `test/visual-novel-e2e.cjs` — real backend/content E2E with axe/mobile/keyboard/401/perf assertions.
- `frontend/test/visual-novel.test.mjs` — 31 frontend unit tests.
- `backend/test/vn.test.js` — backend VN route/content/persistence tests.
- `content/visual-novel/` — authored pilot content and validator.
- `frontend/visual-novel/assets/manifest.json` — asset inventory/hashes.
