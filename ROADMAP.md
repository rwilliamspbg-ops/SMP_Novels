# Roadmap

Last updated: 2026-12-05

## Current state (verified)

- Working core loop: register/sign in, read a chapter, choose, persist progress, continue, and survive a server restart.
- Fastify 5 + PostgreSQL 15; opaque session cookies; scrypt passwords; admin role check; parameterized SQL.
- 6-chapter interactive graph by default with a governance beat on chapter 2; the PDF is a separate 40-entry manuscript. Chapters 7-8 are composed onto a validated clone when `EXPANSIONS_ENABLED=1` (8 chapters, 13 choices); the baseline is not mutated.
- One Docker image serves the API, static frontend, and PDF; one Compose file runs Postgres + the app.
- 22 backend tests (5 core-loop + 6 content/expansion + 6 manuscript normalization/manifest + 5 narrative-loader) and two Playwright E2E flows (baseline 1 → 2 → 4 → reload → manuscript → train/generate/restart; expansion 1 → 3 → 7 → 8 → 5 and 1 → 3 → 6 → 8), both running in CI against an isolated Postgres service.
- The manuscript reader serves a hash-verified manifest plus per-chapter normalized bodies; hard wraps are joined, soft-hyphen breaks are reviewed in a published list, and `content:manuscript:check` fails if the generated files are stale.
- Documentation consolidated to eight root files; the old duplicate summary/deployment/Copilot docs are archived.

## Next, in priority order

1. **Real code sandbox (if the code playground is a product requirement).** Move execution out of the browser to a separate service/container with no network, memory/CPU/time limits, no secrets, authenticated requests, and an audit log. Keep the current display-only snippet until then; do not run user code in the web origin.
2. **Editor or writes for the validated content path.** The reader/loader path is in place (manifest + per-chapter bodies, schema/semantic validation, opt-in expansion flag). The next step is an admin UI or write API with an audit trail; keep `/admin/chapters` read-only until then.
3. **AI memory/assistant, if wanted.** Persistent, scoped, opt-in memory with a real model boundary, cost controls, and a clear separation from the deterministic narrative graph. The current build has no runtime AI route.
4. **Governance depth.** Decide whether the vote is a narrative device or a product mechanic. If it is a product mechanic, define aggregation, quorum, tie-breaking, expiry, and how the result affects the story; add an admin/observer view. Do not label a per-user tally "global consensus."
5. **Hardening.** Shared rate limiting for multiple replicas, login lockout/alerting, MFA/password reset if accounts are real, CSRF token if the cookie model changes, dependency review, and a fresh-clone secret scan in CI.
6. **PDF integration, if wanted.** Choose whether the PDF is the source of truth or a companion. If it becomes the source, build an extraction/validation pipeline and a migration plan; do not assume the PDF and the six chapters will stay aligned.

## Not claimed / out of scope for this version

- A 36/38-chapter interactive graph. The default code has 6 chapters; the opt-in expansion adds chapters 7-8. The PDF/manuscript has 40 entries (prologue, 1-38, epilogue) and is not merged into the interactive graph.
- Global governance consensus, epilogue selection, or a real-time DAO.
- WASM/Go execution, AI-generated content, Monaco-based editing, or React.
- Production SaaS guarantees: billing, multi-tenancy, compliance, SLAs, or a shared rate-limit store.
- Multi-replica deployment without a shared limiter/session design (sessions are in Postgres; the limiter is per process).

## Definition of done for the next major release

- A repeatable `docker compose up` demo that a newcomer can complete without reading this document.
- The core-loop, content/manifest, narrative-loader, and both E2E flows run in CI; `npm run content:manuscript:check` fails on stale generated manuscript files, and `scripts/run-e2e.sh` provides the same isolated local flow.
- Any new feature has a test that would fail if the feature were removed, and the documentation describes the actual behavior rather than the intended one.
- No tracked secrets, no known high/critical production audit findings, and no "90% complete" claims without a reproducible demo.
