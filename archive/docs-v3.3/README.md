# Archived docs (v3.3 era) — index

**Everything in this directory is historical.** These files were written against earlier snapshots of the project (v1.0 "production", v2.0, v3.1–v3.3) and against a different stack: several assume a MongoDB service, an Nginx frontend container, a `docker-compose.prod.yml`, or a WASM/Go execution sandbox. None of those exist in the current repository: `docker-compose.yml` runs PostgreSQL + the Fastify backend + an optional Ollama container, and the frontend is static vanilla JS served by Fastify. Nothing here is updated, linked from the app, or tested.

For the live state use, in this order:

- [`/README.md`](../../README.md) — what the app does today, measured test counts, and the "Not implemented" list.
- [`/ARCHITECTURE.md`](../../ARCHITECTURE.md) and [`/NARRATIVE.md`](../../NARRATIVE.md) — runtime architecture and the 20-chapter graph.
- [`/docs/`](../../docs/) — current design docs: `sandbox-phase1.md`, `wave2-sandbox-architecture.md`, `governance-decision.md`, `security-rotation-runbook.md`, `LOCAL_AI.md`.
- [`/SECURITY.md`](../../SECURITY.md) — the current security posture, including which claims were withdrawn.

## Status legend

- **NEVER SHIPPED** — describes components that do not exist in this repository. Do not use as a spec, a TODO, or evidence of a feature.
- **HISTORICAL** — a real past state, superseded; useful only for archaeology and for understanding old commit messages.

## Never-shipped or withdrawn feature claims

These describe a CopilotKit/A2UI agent UI, a `NavigatorPlayer` story engine, and a WASM execution sandbox. Verified against the tree: `frontend/src/` contains `app.js`, `bridge.js`, `main.js`, `onboarding.js`, `sandbox-*.js` and styles — there is no `CopilotAgentController.js`, no `NavigatorPlayer.js`, no CopilotKit dependency, and no WASM/Go execution path anywhere in `backend/src` or `frontend/src`. `main.js` still mentions a `window.navigatorPlayer`, but `index.html` loads `app.js`, not `main.js`, so that reference is dead code. `SECURITY.md` states the WASM/Go execution and AI-generation claims were removed rather than implemented.

| File | What it is |
| --- | --- |
| `AI_UI_GUIDE.md` | **NEVER SHIPPED.** "Advanced AI-Powered UI" guide for A2UI + CopilotKit glassmorphism; none of that UI exists. |
| `COPILOT_NAVIGATOR_INTEGRATION.md` | **NEVER SHIPPED.** Integration guide for `frontend/src/NavigatorPlayer.js` and a Copilot agent controller; neither file exists. |
| `FIX_SUMMARY_COPILOT_NAVIGATOR.md` | **NEVER SHIPPED.** Claims NavigatorPlayer/Copilot wiring was completed and verified; no matching code. |
| `FINAL_SUMMARY.md` | **NEVER SHIPPED.** "Pushed to GitHub, complete" summary of the Copilot/NavigatorPlayer work at commit `c480352`. |
| `PUSH_VERIFICATION_REPORT.md` | **NEVER SHIPPED.** Push-verification report for the same Copilot/NavigatorPlayer branch. |
| `COMPLETION_SUMMARY.md` | **NEVER SHIPPED.** v2.0 "complete" summary whose feature list includes WASM sandboxed execution and AI generation. |

## Readiness scorecards and progress reports (HISTORICAL)

Snapshots of a 60% → 65% → 80% → 90% self-assessment from 2026-05-18. The percentages were never derived from a rubric checked into the repo.

| File | What it is |
| --- | --- |
| `EXECUTIVE_SUMMARY.md` | 65% readiness status update after the first blocker round. |
| `KEY_GAP_FIX_SUMMARY.md` | Gap list moving the score from 60% to 65%. |
| `QUICK_REFERENCE.md` | One-page summary of the same gap fixes and the path to 80%. |
| `EXECUTION_SUMMARY_80_PERCENT.md` | Execution log for the 80% plan. |
| `READYNESS_90_PERCENT_SUMMARY.md` | Summary of the 90% target ("ready for public demo"). |
| `90_PERCENT_ACHIEVEMENT_REPORT.md` | Long-form 90% achievement report. |
| `FINAL_90_PERCENT_COMPLETION.md` | Duplicate 90% final report with a different test-coverage figure. |
| `SHIP_READINESS_SCORECARD.md` | Scorecard table (90%, up from 80%). |
| `PROJECT_SUMMARY.md` | Project status at 65% with a 75–80% demo target. |
| `VERIFICATION_CHECKLIST.md` | Manual checklist for the 65%-era fixes. |

## v3.2 / v3.3 improvement and release notes (HISTORICAL)

Architecture-claim documents from the v3.2/v3.3 line (event sourcing, RAG character memory, transaction guards). The current backend has a PostgreSQL event log and transactional choice handling, but no RAG/vector store: `backend/src` contains no Pinecone, vector-index, or retrieval code.

| File | What it is |
| --- | --- |
| `IMPLEMENTATION_COMPLETE.md` | "All fixes implemented" summary of the PostgreSQL + security upgrade. |
| `IMPROVEMENTS_APPLIED.md` | v3.2 architectural improvements write-up (resilience, traceability). |
| `IMPROVEMENT_SUMMARY.md` | Improvement list including `.dockerignore` files and a MongoDB image pin. |
| `COMPREHENSIVE_TEST_REPORT.md` | 2026-05-18 test report claiming CopilotKit/WASM coverage; no such tests in `test/`. |
| `NEXT_IMPROVEMENTS_REVIEW_v3.3.md` | Pre-v3.3 review asserting event sourcing and RAG-based character memory were already implemented. |
| `NEXT_IMPROVEMENTS_EXECUTIVE_SUMMARY.md` | Executive summary of that v3.3 plan. |
| `V3.3_RELEASE_COMPLETE.md` | v3.3 release narrative ("prototype → production-grade"). |
| `PRODUCTION_READINESS_SUMMARY.md` | v1.0.0-Production summary describing an Nginx + React frontend and a `frontend/Dockerfile`; neither exists. |

## Deployment guides, v3.1–v3.2 (HISTORICAL — do not follow)

Written for Windows paths (`C:\Users\rwill\...`), PowerShell, `docker-compose.prod.yml`, and in several cases a MongoDB service. Use the Docker quick start in [`/README.md`](../../README.md) instead.

| File | What it is |
| --- | --- |
| `QUICK_DEPLOY_V3.1.md` | v3.1 three-command deploy, Windows/PowerShell. |
| `DEPLOYMENT_CHECKLIST_v3.2.md` | v3.2 pre-deploy checklist; runs `backend/scripts/migrate.js`, which does not exist (only `scripts/migrate.js`). |
| `DEPLOYMENT_GUIDE_FINAL.md` | "All build issues resolved" deploy guide, PowerShell paths. |
| `FINAL_DEPLOYMENT_GUIDE_V3.2.md` | v3.2 variant of the same copy-paste deploy. |
| `REDEPLOY_FIX_SCHEMA.md` | Redeploy guide after a schema fix. |
| `STARTUP_GUIDE.md` | Full startup guide with a "Try WASM Sandbox" step and WASM troubleshooting; no WASM path exists. |
| `STARTUP_GUIDE_FIXED.md` | Repaired startup guide from the same build-fix round. |
| `DEPLOYMENT_PRODUCTION.md` | Production manifest: Fastify + PostgreSQL + Nginx frontend, Kubernetes option. |
| `PRODUCTION_DEPLOYMENT_GUIDE.md` | Production guide written at 65% readiness with an 80% target. |
| `README_PRODUCTION.md` | A second README for the "production" stack (Nginx reverse proxy, caching). |

## Docker-era setup and troubleshooting (HISTORICAL)

| File | What it is |
| --- | --- |
| `DOCKER_SETUP_SUMMARY.md` | "Production ready in Docker Desktop" summary; fixes an HTML charset bug and MongoDB settings. |
| `DOCKER_TESTING_GUIDE.md` | Docker Desktop test walkthrough from the same round. |
| `DOCKER_LAUNCH_AND_LOGIN_FIX.md` | Launch/login fix report; rewrites `.env` JWT secrets by hand. |
| `DOCKER_UPGRADE_EVALUATION.md` | Infrastructure evaluation proposing MongoDB 7.0 and Redis; neither is used. |
| `DOCKER_UPGRADE_SUMMARY.md` | Implements that evaluation, including a `docker-compose.prod.yml` that is not in the repo. |

## Build and repository fix summaries (HISTORICAL)

| File | What it is |
| --- | --- |
| `COMPLETE_SUMMARY.md` | "Production deployment complete" summary of the Fastify/PostgreSQL migration and Compose setup. |
| `FIX_SUMMARY.md` | Fix summary for the MongoDB/PostgreSQL mismatch and Compose wiring. |
| `FINAL_FIXES_SUMMARY.md` | `npm ci` / missing `package-lock.json` build fixes from 2026-06-03. |

---

If you are looking for a document that describes today's code, it is not in this directory. Start at [`/README.md`](../../README.md) and [`/docs/`](../../docs/).
