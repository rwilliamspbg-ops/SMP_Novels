# Architecture

Last updated: 2026-12-05

## Overview

Cognoscent Echo is a single-service interactive narrative application. One Fastify process serves the REST API, the static frontend, and the manuscript PDF. PostgreSQL stores users, sessions, progress, votes, and an event log. There is no separate frontend server, Redis, or message queue in the runtime path.

```
Browser (vanilla JS)
   |  HTTP/JSON + httpOnly session cookie
   v
Fastify 5 (:3001)
   |-- @fastify/static -> frontend/index.html, /src/*
   |-- /novel.pdf     -> THE_COGNOSCENT_ECHO.pdf
   |-- /auth/*        -> users + sessions
   |-- /progress      -> readers_progress
   |-- /choice        -> readers_progress + narrative_events (+ governance_votes when applicable)
   |-- /governance/*  -> governance_votes
   `-- /admin/chapters -> narrativeData.js (admin only)
         |
         v
     PostgreSQL 15
```

## Components

| Component | Responsibility |
|---|---|
| Fastify entry (`backend/src/server_fastify.js`) | Registers plugins, auth hook, routes, static/PDF serving, error handler. |
| Database layer (`backend/src/database.js`) | One `pg` Pool, schema creation, password/session helpers, progress and choice transactions, governance tally/vote queries. |
| Narrative data (`backend/src/narrativeData.js`) + expansion package (`backend/src/content/expansions/`) | The 6-chapter baseline composed with chapters 7-20 by `narrative-loader.js`: 20 chapters/34 choices by default; `EXPANSIONS_ENABLED=0` serves the untouched 6-chapter baseline. Source of truth; no `chapters` table. |
| Static frontend (`frontend/`) | `index.html`, `src/app.js`, `src/style.css`. No build step; served by `@fastify/static`. |
| PDF (`THE_COGNOSCENT_ECHO.pdf`) | Separate 38-chapter manuscript; streamed at `/novel.pdf`. Not generated from the code graph. |
| Docker image (`backend/Dockerfile`) | Builds from the repo root, installs production backend dependencies, copies the frontend and PDF, runs as the non-root `node` user. |
| Compose (`docker-compose.yml`) | Postgres 15 + the API. One volume for Postgres; no Redis, Prometheus, Grafana, or separate frontend. |

## Request and session flow

1. `POST /auth/register` or `/auth/login` validates credentials. Passwords are hashed with Node's `crypto.scrypt` (`scrypt:salt:hex`), and login compares with a timing-safe equal check. Unknown usernames still run a dummy scrypt verification to reduce timing signals.
2. A session token is 32 random bytes (base64url). Only its SHA-256 hash is stored in `sessions`; the raw token is sent once in an httpOnly cookie (`ce_session`). The cookie is `SameSite=Strict`, `Secure` when `NODE_ENV=production`, and expires after 7 days.
3. An `onRequest` hook reads the cookie, hashes it, and loads the user/session from the database. Missing/expired sessions leave `request.user` unset.
4. Protected routes use `requireUser` (401 without a session). `/admin/chapters` adds `requireAdmin` (403 for a non-admin). `/progress`, `/choice`, `/metrics`, `/governance/*`, and `/auth/me` all derive the user from the verified session, never from a client-supplied `userId`.
5. `POST /choice` loads the chapter, validates the chapter ID and choice index, runs a transaction that updates `readers_progress` (current chapter, JSONB decisions, version, metrics timestamp), inserts a `narrative_events` row, and, when the chapter has a governance proposal, upserts the user's vote. The response includes the next chapter object and the updated progress.
6. `POST /auth/logout` deletes the session row and clears the cookie. Sessions are not JWTs; revocation is immediate because the row is gone.

## Data model

| Table | Key columns | Notes |
|---|---|---|
| `users` | `id` (UUID text), `username` (unique, 3-32), `password_hash`, `role` (`reader`/`admin`), `created_at` | Passwords are scrypt hashes. |
| `sessions` | `token_hash` (PK), `user_id` (FK cascade), `expires_at`, `created_at` | Only the SHA-256 hash of the cookie token is stored. |
| `readers_progress` | `id`, `user_id` (unique FK cascade), `current_chapter`, `decisions_made` (JSONB), `branch_selections` (JSONB), `metrics` (JSONB), `unlocked_nodes` (text[]), `version`, timestamps | One row per reader; `decisions_made` maps chapter ID to choice index. |
| `governance_votes` | `id`, `proposal_id`, `user_id` (FK cascade), `option_id` (>0), `voted_at`, `UNIQUE (proposal_id, user_id)` | One vote per user per proposal; a standalone `/governance/vote` can change the option, but the story choice is one-shot after the reader advances. |
| `narrative_events` | `id`, `user_id` (FK cascade), `event_type`, `payload` (JSONB), `occurred_at` | Append-only event log for chapter choices; standalone votes are not mirrored here. |

There is deliberately no `chapters` table: chapter text and choices live in `narrativeData.js`, which is versioned with the code. The old `init-db.sql` and the duplicate `chapters` schema were removed to prevent drift.

## Narrative graph

The executable graph is the 6-chapter baseline composed with the validated expansion package (chapters 7-20). The default graph has 20 chapters, 34 choices, four terminals (4, 5, 14, and 20), and a longest path of 15 edges (16 chapters). `EXPANSIONS_ENABLED=0` serves the untouched 6-chapter baseline: 7 choices, terminals 4 and 5, longest path 4 edges.

```text
1 -> 2 -> 4 (end)          1 -> 3 -> 2
2 -> 5 (end)               3 -> 6 -> 2
3 -> 7 -> 8 -> 5 (end)     6 -> 8 -> 2/5/9
7 -> 6 or 8                8 -> 9 -> 10/11/12
9 -> 10/11/12              10 -> 11/12
11 -> 12 -> 13 -> 14/15 (ends)
```

- Chapter 1: live `code_snippet` lesson (`chapter1_framepool`) with a Go reference, JavaScript practice editor, Run/Reset/Check, and optional Elias assist.
- Chapter 2: `governance_vote` for `G-2029-047`; option 1 records option 1 and goes to 4; option 2 records option 2 and goes to 5.
- Chapters 3-6: no interactive element; chapter 3's third choice and chapter 6's second choice insert the paths to 7 and 8.
- Chapter 7: Go seal reference plus the `chapter7_null_triage` JavaScript lesson; choices go to 8 or 6.
- Chapter 8: choices to 2, 5, or 9.
- Chapter 9: `chapter9_frozen_quorum` JavaScript lesson; choices to 10, 11, or 12.
- Chapter 10: `governance_vote` for `G-2029-051`; option 1 goes to 11, option 2 to 12.
- Chapter 11: `chapter11_evidence_ledger` JavaScript lesson; three choices, all to 12.
- Chapter 12: `chapter12_pattern_check` JavaScript lesson; one choice to 13.
- Chapter 13: `chapter13_frame_sequence` JavaScript lesson; choices to 14 or 15.
- Chapter 14: `chapter14_quorum_reconciliation` JavaScript lesson; terminal.
- Chapter 15: `chapter15_ring_drain` JavaScript lesson; terminal.

The full chapter text and the PDF relationship are in `NARRATIVE.md`. The votes are per-user records and narrative branch points; they are not a global consensus mechanism and do not choose an ending.

## Static files and PDF

- `@fastify/static` serves `frontend/` with `index.html` as the directory index. `frontend/src/app.js` and `style.css` are static assets.
- `/novel.pdf` checks that the root PDF exists and streams it as `application/pdf` with `Content-Disposition: inline`. The PDF is a separate artifact; no route parses its text or connects it to the 15-chapter interactive graph.
- The GitHub Pages site is the static demo (the root `index.html` demo); it is not production. The app/API is served by the API, not by a static host.

## Security controls in the current build

- **Sessions:** opaque 32-byte tokens, SHA-256 hashes at rest, 7-day expiry, httpOnly, SameSite=Strict, Secure in production, logout deletion.
- **Passwords:** scrypt with a per-password salt, timing-safe comparison, dummy hash for unknown users.
- **Authorization:** `/admin/chapters` requires a session and the `admin` role; all user data routes derive the user from the session. The test asserts anonymous admin is 401 and a normal user is 403.
- **Transport/config:** Helmet headers, CORS allowlist from `CORS_ORIGINS` (no origin reflection), 10 KB body limit, `TRUST_PROXY` opt-in behind a reverse proxy.
- **Rate limits:** global 100 requests/minute, with stricter 5/minute limits on `/auth/register` and `/auth/login`.
- **SQL:** parameterized queries throughout; no string-concatenated SQL in the runtime path.
- **Errors:** 4xx messages are client-safe; 5xx return a generic message, with details logged server-side and only in non-production.
- **No JWT:** the new auth path uses opaque sessions. The old JWT fallback and dead auth modules were removed.

Known limits: there is no CSRF token (reliance on SameSite=Strict, JSON content types, and the CORS allowlist), no email verification/password reset/MFA, no login lockout beyond the per-route limiter, and no audit of admin reads. See `SECURITY.md` for the full threat note and incident response.

## Deployment topology

Production is one Docker image plus a PostgreSQL volume, behind a TLS-terminating reverse proxy:

```
Internet --HTTPS--> Reverse proxy (Caddy/Nginx)
                        |
                        +--> Fastify container :3001 (static + API + PDF)
                                        |
                                        `-- PostgreSQL :5432 (named volume)
```

The container healthcheck calls `/health`, which checks the database. The app creates the schema on boot; there is no separate migration job. `TRUST_PROXY=true` should be set behind the proxy so `req.ip`/rate limiting see the real client address. The cookie is `Secure` in production, so HTTPS is required.

## Design decisions

- **One service, one origin:** serving the static client from the API avoids CORS and cookie-site complexity and removes the old separate frontend container.
- **Opaque sessions instead of JWTs:** immediate revocation and no shared signing secret; the token is high-entropy and stored only hashed.
- **Schema in code:** `initializeSchema()` is idempotent and is the single schema definition. The old `init-db.sql` had incompatible constraints (notably the governance unique key) and was removed.
- **No Redis:** votes are per-user rows and tallies are SQL aggregates. A separate store was not justified for this workload.
- **Narrative in code:** the graph is small, versioned, and easy to audit; a DB table would add a second source of truth without a content-management requirement yet.
- **Sandbox execution boundary:** chapter 1's Go reference is paired with a browser Web Worker JavaScript lesson; chapter 7's Go snippet is display-only. No user code runs outside the browser worker, and no server-side execution is claimed. A real executor would require a separate boundary, resource limits, and a threat model; see `docs/wave2-sandbox-architecture.md`.

## Directory tree (current)

```
backend/
  Dockerfile
  package.json / package-lock.json
  src/database.js
  src/narrativeData.js
  src/narrative-loader.js
  src/content/expansions/        chapters 7-20 + composition manifest
  src/demoSeed.js
  src/server_fastify.js
  src/audit_narrative.js
  test/core-loop.test.js
  test/content-contract.test.js
  test/demo-seed.test.js
  test/error-handling.test.js
  BACKUP_AND_RESTORE.md
frontend/
  index.html
  src/app.js
  src/style.css
  src/onboarding.js
  src/sandbox-polish.css
THE_COGNOSCENT_ECHO.pdf
docker-compose.yml
.env.example
README.md
ARCHITECTURE.md
DEMO.md
DEMO_SCOPE.md
```

## Known limitations

- Single-instance deployment: rate limiting is per-process, and the app does not include a shared limiter store. Multiple replicas would need one.
- No WASM/Go execution, AI generation, Monaco editor, or admin authoring UI.
- The PDF is a static manuscript, not an interactive graph.
- The vote endpoint and the narrative choice both write the per-user vote row, but only the narrative choice advances the story; the story does not read the tally to change an ending.
- The old repository history still contains tracked environment files; the working tree and index no longer do. Rotation and, if required, history rewriting are documented in `SECURITY.md`.
