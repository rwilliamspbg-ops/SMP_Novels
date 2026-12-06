# Roadmap

Last updated: 2026-12-06

## Current state (verified)

- Working core loop: register/sign in, read a chapter, choose, persist progress, continue, and survive a server restart.
- Fastify 5 + PostgreSQL 15; opaque session cookies; scrypt passwords; admin role check; parameterized SQL.
- 6-chapter interactive graph by default with a governance beat on chapter 2; the PDF is a separate 40-entry manuscript. Chapters 7-8 are composed onto a validated clone when `EXPANSIONS_ENABLED=1` (8 chapters, 13 choices); the baseline is not mutated.
- One Docker image serves the API, static frontend, and PDF; one Compose file runs Postgres + the app.
- 30 backend tests (5 core-loop + 6 content/expansion + 6 manuscript normalization/manifest + 5 narrative-loader + 8 sandbox catalog/assist/rate-limit/blank-lab) and two Playwright E2E flows (baseline 1 → 2 → 4 → reload → manuscript → train/generate/restart; expansion 1 → 3 → 7 → 8 → 5 and 1 → 3 → 6 → 8), both running in CI against an isolated Postgres service.
- The manuscript reader serves a hash-verified manifest plus per-chapter normalized bodies; hard wraps are joined, soft-hyphen breaks are reviewed in a published list, and `content:manuscript:check` fails if the generated files are stale.
- Documentation consolidated to eight root files; the old duplicate summary/deployment/Copilot docs are archived.
- Shared Postgres-backed rate limiting with an explicit single-process memory fallback, account/IP login lockout with redacted alerting, and a verified backup/restore CI job.
- Standalone SMIP demo console (`frontend/smip-demo`) with start/skip/replay, captions, speech synthesis, scene transitions, and a mobile layout; linked from the reader UI.
- Phase 1 browser sandbox (shipped): a chapter 1 FramePool lesson (Go reference, JavaScript practice, Run/Reset/Check) and a top-level Sandbox tab with a lesson catalog and blank lab. Execution is client-side Web Worker JavaScript with a 2.5s hard timeout; the backend never executes user code. `POST /api/sandbox/assist` is session-authenticated, rate-limited, and optional, so Run/Check work with AI unconfigured.

## Next, in priority order

1. **Real code sandbox (if the code playground is a product requirement).** Move execution out of the browser to a separate service/container with no network, memory/CPU/time limits, no secrets, authenticated requests, and an audit log. Keep the current display-only snippet until then; do not run user code in the web origin.
2. **Editor or writes for the validated content path.** The reader/loader path is in place (manifest + per-chapter bodies, schema/semantic validation, opt-in expansion flag). The next step is an admin UI or write API with an audit trail; keep `/admin/chapters` read-only until then.
3. **AI memory/assistant, if wanted.** Persistent, scoped, opt-in memory with a real model boundary, cost controls, and a clear separation from the deterministic narrative graph. The current build has no runtime AI route.
4. **Governance depth — decided.** Chapter 2 is a narrative device, not a product mechanic: the reader's choice is the story state, and the vote row is a per-user mirror. See `docs/governance-decision.md`. The demo keeps the tally as a diagnostic count; there is no quorum, expiry, weight, observer decision, or consensus outcome. Revisit only for a real group decision with external consequences, a defined electorate, a lifecycle, and an owner.
5. **Hardening.** MFA/password reset if accounts are real, CSRF token if the cookie model changes, dependency review, and a fresh-clone secret scan in CI.
6. **PDF integration, if wanted.** Choose whether the PDF is the source of truth or a companion. If it becomes the source, build an extraction/validation pipeline and a migration plan; do not assume the PDF and the six chapters will stay aligned.

## Not claimed / out of scope for this version

- A 36/38-chapter interactive graph. The default code has 6 chapters; the opt-in expansion adds chapters 7-8. The PDF/manuscript has 40 entries (prologue, 1-38, epilogue) and is not merged into the interactive graph.
- Global governance consensus, epilogue selection, or a real-time DAO.
- WASM/Go execution, AI-generated content, Monaco-based editing, or React.
- Production SaaS guarantees: billing, multi-tenancy, compliance, or SLAs.
- Multi-replica deployment without a shared session/limiter design: the shared Postgres limiter is implemented; session and deployment validation remains single-replica.

## Definition of done for the next major release

- A repeatable `docker compose up` demo that a newcomer can complete without reading this document.
- The core-loop, content/manifest, narrative-loader, and both E2E flows run in CI; `npm run content:manuscript:check` fails on stale generated manuscript files, and `scripts/run-e2e.sh` provides the same isolated local flow.
- Any new feature has a test that would fail if the feature were removed, and the documentation describes the actual behavior rather than the intended one.
- No tracked secrets, no known high/critical production audit findings, and no "90% complete" claims without a reproducible demo.
