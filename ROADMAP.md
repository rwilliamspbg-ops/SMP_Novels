# Roadmap

Last updated: 2026-12-05

## Current state (verified)

- Working core loop: register/sign in, read a chapter, choose, persist progress, continue, and survive a server restart.
- Fastify 5 + PostgreSQL 15; opaque session cookies; scrypt passwords; admin role check; parameterized SQL.
- 6-chapter interactive graph with a governance beat on chapter 2; the PDF is a separate 38-chapter manuscript.
- One Docker image serves the API, static frontend, and PDF; one Compose file runs Postgres + the app.
- 11 backend tests (5 core-loop + 6 content/expansion) and a Playwright E2E flow (register → 1 → 2 → 4 → reload → manuscript → train/generate/restart → PDF/admin checks), with the E2E running in CI against an isolated Postgres service.
- Documentation consolidated to eight root files; the old duplicate summary/deployment/Copilot docs are archived.
- Shared Postgres-backed rate limiting with an explicit single-process memory fallback, account/IP login lockout with redacted alerting, and a verified backup/restore CI job.
- Standalone SMIP demo console (`frontend/smip-demo`) with start/skip/replay, captions, speech synthesis, scene transitions, and a mobile layout; linked from the reader UI.

## Next, in priority order

1. **Real code sandbox (if the code playground is a product requirement).** Move execution out of the browser to a separate service/container with no network, memory/CPU/time limits, no secrets, authenticated requests, and an audit log. Keep the current display-only snippet until then; do not run user code in the web origin.
2. **Editor or a clearer story-content path.** Either add a validated content-loading path (JSON/DB) with an admin UI, or keep the graph in code and say so. Avoid an admin UI that writes without schema validation.
3. **AI memory/assistant, if wanted.** Persistent, scoped, opt-in memory with a real model boundary, cost controls, and a clear separation from the deterministic narrative graph. The current build has no runtime AI route.
4. **Governance depth — decided.** Chapter 2 is a narrative device, not a product mechanic: the reader's choice is the story state, and the vote row is a per-user mirror. See `docs/governance-decision.md`. The demo keeps the tally as a diagnostic count; there is no quorum, expiry, weight, observer decision, or consensus outcome. Revisit only for a real group decision with external consequences, a defined electorate, a lifecycle, and an owner.
5. **Hardening.** MFA/password reset if accounts are real, CSRF token if the cookie model changes, dependency review, and a fresh-clone secret scan in CI.
6. **PDF integration, if wanted.** Choose whether the PDF is the source of truth or a companion. If it becomes the source, build an extraction/validation pipeline and a migration plan; do not assume the PDF and the six chapters will stay aligned.

## Not claimed / out of scope for this version

- A 36/38-chapter interactive graph. The code has 6 chapters; the PDF has 38 numbered chapters plus prologue/epilogue.
- Global governance consensus, epilogue selection, or a real-time DAO.
- WASM/Go execution, AI-generated content, Monaco-based editing, or React.
- Production SaaS guarantees: billing, multi-tenancy, compliance, or SLAs.
- Multi-replica deployment without a shared session/limiter design: the shared Postgres limiter is implemented; session and deployment validation remains single-replica.

## Definition of done for the next major release

- A repeatable `docker compose up` demo that a newcomer can complete without reading this document.
- The core-loop tests and E2E run in CI; `scripts/run-e2e.sh` provides the same isolated local flow.
- Any new feature has a test that would fail if the feature were removed, and the documentation describes the actual behavior rather than the intended one.
- No tracked secrets, no known high/critical production audit findings, and no "90% complete" claims without a reproducible demo.
