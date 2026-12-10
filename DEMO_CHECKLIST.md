# Demo Readiness Checklist — Cognoscent Echo v2

**Status:** demo-ready on the default 15-chapter graph. Verified in WSL with Node 24.19.0 and PostgreSQL 18.
**Not verified:** Docker build/`compose up` (no Docker daemon in this environment) and any production deployment. All results below are from the Node + PostgreSQL path.

## Release

- PR #27 merged to `main` as `05a85b7` (2026-12-07).
- Post-merge CI: `CI` run `47889466677` and `Hardening` run `47889466697` — both success.
- `demo/v2-ship` merged and deleted; no open PRs/issues for this sprint.
- Docker runtime: not executed locally (Docker Desktop unavailable); CI docker build passes. Run `docker compose up --build` when Docker is available to close that check.

## Verified matrix

| Check | Command | Result |
| --- | --- | --- |
| Backend unit tests | `npm --prefix backend test` (8 files) | 8/8 exit 0 |
| Story E2E | `node test/e2e.cjs` | E2E OK — 10 steps, 0 page/console errors |
| Expansion E2E | `node test/e2e-expansions.cjs` | E2E story OK — `1 > 3 > 7 > 8 > 9 > 10 > 11 > 12` and `1 > 3 > 6 > 8` |
| UX E2E | `node test/e2e-ux.cjs` | 15/15 checks passed |
| SMIP demo console | `node test/smip-demo-polish.cjs` | `SMIP_DEMO_POLISH_OK` |
| Secret scan | `npm run scan:secrets` / `npm run test:secrets` | clean / 5-5 |
| Demo seed | `DEMO_MODE=1 node scripts/seed-demo.js --env-file <db.env>` | creates `demo` reader, password verifies |
| Opt-out | server with `EXPANSIONS_ENABLED=0` | `source: baseline`, 6 chapters, 7 choices |
| PDF | `GET /novel.pdf` | 200, `application/pdf` (regression fixed) |

## Default graph

20 chapters, 34 choices, terminals **4, 5, 14, 20**, longest path
`1 > 3 > 7 > 6 > 8 > 9 > 10 > 11 > 12 > 13 > 14`. Opt-out baseline is 6 chapters / 7 choices / terminals 4-5.

## 2–3 minute demo run

1. `npm ci` and `npm --prefix backend ci`; copy `.env.example` to `.env` with the DB settings.
2. `npm start` (or `npm --prefix backend start`) and open `http://localhost:3001`.
3. Register, or use the demo seed: `DEMO_MODE=1 npm run seed:demo`, then log in as `demo`.
4. Walk the chapter map; the manuscript and `/novel.pdf` are linked from the view nav.
5. The sandbox has nineteen lessons (fourteen chapter-linked, five free); the blank lab and lesson checks are exercised by the UX E2E.

## Fixes that closed real demo blockers

- `/novel.pdf` handler was declared `async (request)` but used `reply`, throwing a `ReferenceError` on every PDF request. Restored the `reply` parameter.
- `scripts/seed-demo.js` `--env-file <path>` did not consume its value (the loop then treated the path as an unknown argument). The indexed loop now skips the value.
- Content contract test was destructuring a non-existent `proposedGraph` from `buildNarrativeGraph` (returns `graph`); fixed the test to use `graph`.

## Not verified / deferred

- Docker build and `compose up` healthchecks: not run (no Docker daemon). The Dockerfile and compose files are unchanged in structure; the container path is unverified.
- No real BFT consensus, no server-side code execution, no generative AI rewriting. The sandbox runs in an isolated Web Worker with network/parent-posting blocked; the AI assist is optional, rate-limited, and degrades gracefully without a model.
- Production auth hardening (MFA, lockout tuning) not added; scrypt/opaque sessions/rate limits are unchanged.
- Container images are not scanned or pushed; the README launch path is the primary documented path, not a claim of a tested build.

## Scope cuts (see `DEMO_SCOPE.md`)

- Default is the full 15-chapter graph; the 6-chapter baseline remains available via `EXPANSIONS_ENABLED=0`.
- Thirteen sandbox lessons (FramePool, null-sink triage, frozen quorum, evidence ledger, pattern check, frame sequence, quorum reconciliation, ring drain, plus five free labs) rather than a larger curriculum.
- No external analytics; error states are surfaced in the UI and logged with `x-request-id`.