# Demo scope and cut-line

This is the honest boundary for the demo sprint. Everything below is either in the shipped experience or explicitly deferred, so the demo does not over-claim WASM, BFT, AI rewriting, or server-side execution.

## In the demo

- **Story:** 20 chapters, 34 choices, four terminal endings (4, 5, 14, 20), composed from the 6-chapter baseline and the validated chapters 7-20 expansion package. `EXPANSIONS_ENABLED=0` serves the 6-chapter/7-choice baseline.
- **Interaction:** register/login, chapter choices, per-user governance votes (`G-2029-047` and `G-2029-051`), progress persistence across restarts, chapter map, metrics, and a manuscript reader with a hash-verified 40-entry manifest.
- **Sandbox:** chapter 1 FramePool lesson plus chapter-linked lessons at 7, 9, and 11-15 (null-sink triage, frozen quorum, evidence ledger, pattern check, frame sequence, quorum reconciliation, ring drain) and a five-lesson free catalog (bounded frame pools, quorum threshold, descriptor rings, ring buffer, blank lab). JavaScript runs in a Web Worker with a hard timeout; the server never executes user code. AI assist is optional, authenticated, and rate-limited.
- **Delivery:** one Docker image (Fastify + static frontend + PDF) and Postgres; one-command `docker compose up --build`; healthcheck; demo seed script; README/ARCHITECTURE/ROADMAP/DEMO docs aligned to the shipped graph.
- **Verification:** 58 non-integration backend tests across 7 suites pass, plus default and long-path Playwright E2E, UX/loading/mobile/accessibility E2E, secret scanning, and the manuscript determinism check. The 5 core-loop integration tests need a reachable PostgreSQL; the local credentials in `.env` are rejected here, so they were not run. The Docker image/compose build was **not** executed in this environment (no Docker daemon); the verification above is the Node + PostgreSQL-free path, and the container path should be treated as unverified until a build is run.

## Deliberately deferred (post-demo backlog)

- **Server-side or Go/WASM code execution.** The sandbox is browser-only JavaScript in a Web Worker. Chapter 7's Go snippet is a display reference alongside its JavaScript triage lesson. A real executor needs a separate service/container, no network, CPU/memory/time limits, no secrets, authentication, and an audit log.
- **Real BFT consensus.** The governance vote is a per-user narrative device and a diagnostic tally. There is no quorum, expiry, weight, observer decision, or consensus outcome, and the tally does not choose an ending.
- **Generative AI story rewriting.** AI is optional, read-only tutoring for sandbox lessons; it never writes chapters or changes the graph.
- **Remote/multiplayer or shared live stories.** Progress and votes are per user; there is no real-time collaboration.
- **Monaco editor, admin authoring UI, or a content CMS.** The editor is a textarea; `/admin/chapters` is read-only.
- **Server-side sandbox scoring as the source of truth.** Sandbox progress is stored per browser (localStorage) and best-effort syncs to `PUT /api/progress/sandbox` when that endpoint is available; a lab without checks is local-only. A future version can make the server authoritative.
- **Production SaaS guarantees:** billing, multi-tenancy, compliance, SLAs, email verification/password reset/MFA, and a CSRF token (the current model relies on SameSite=Strict, JSON content types, and the CORS allowlist).

## Explicitly not claimed

- No Go/WASM execution, no remote code runner, no real consensus engine, no generative narrative model.
- No claim that the interactive graph and the PDF are the same work; the PDF is a separate 40-entry manuscript.
- No claim that the demo is horizontally scalable or production-hardened; rate limiting is per-process unless the shared store is configured, and deployment remains single-replica.

## Change control for the demo

If a change adds a capability, update `README.md`, `ARCHITECTURE.md`, this file, and the relevant test in the same change. If it adds a dependency or a new runtime service, update the Compose/Docker path and the launch instructions before calling the demo ready.