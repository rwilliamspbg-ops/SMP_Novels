# One Surface: Consolidation + Graphics Upgrade Plan

**Status:** Phase 0 redirects, Phase 1 read mode, Phase 2 `/api/novel/run` + client sync, and the Play expansion (full 40/20 manifest + full E2E) are implemented; remaining: full canon map/import wiring, legacy redirect cutover, and the art upgrade.
**Date:** 2026-12-24
**Repo:** `SMP_Novels` (`main` @ `2ca2f62`)
**Supersedes:** the "Phase 2/3" next-steps in `docs/unified-novel-plan.md` and
`/home/ryan/.hermes/plans/2026-12-16_unified-techno-thriller.md` for the
consolidation and art work. Those remain the record of the ch1–5 prototype.

---

## 1. What the three surfaces are today

| Surface | URL | What it is | Content | Assets | Backend |
|---|---|---|---|---|---|
| Unified novel | `/novel/` | Prototype shell: one renderer, scene/portrait stage, journal/codex/map, terminal, save/export | `content/unified` 15 entries (prologue + ch1–5, 14 VN scenes, 28 choices, endings 4/5) | 31 procedural SVG (13 bg, 16 portraits, 2 fallbacks) | Local-first; `/api/novel/run` sync when signed in (last-write-wins by `run.updatedAt`; server wins when newer) |
| Walkthrough reader | `/walkthrough/` | 40-entry linear reader: chapter rail, line mode, progress, cues, CodeMirror studio, 37 wired lessons | `content/walkthrough` 40 entries, 19,674 words, 118 cues, F1–F12 | Reuses 13 `/novel/` backgrounds | `/api/walkthrough/*` (manifest, beats, lessons, entry) |
| Visual novel pilot | `/visual-novel/` | ch1–5 VN engine: scene director, choices, FramePool, vote, journal, save/sync | `content/visual-novel` 5 chapters / 14 scenes / 27 choices / endings 4–5 | 12 files (5 bg, 7 portraits) + flat fallback copies | Claims `/api/visual-novel/*`; those routes do **not** exist in `server_fastify.js` |

Also present: the root app `/` (story graph, Manuscript view, Training, Sandbox) and the PDF. The root is a hub, not one of the three novel surfaces, but it must be re-pointed so users do not bounce between products.

The overlap is the problem: `/novel/` and `/visual-novel/` both play ch1–5 with near-duplicate content and assets; `/walkthrough/` owns the canonical 40-entry prose but is a separate reader with its own editor and lesson catalog. Three renderers, three content paths, three save models, three asset sets, three sets of tests.

---

## 2. Target

**One interactive novel at `/novel/`.** One app shell, one content model, one renderer, one art pipeline, one save model, one API namespace.

- **Read** — the full 40-entry manuscript (prologue, ch1–38, epilogue), with the walkthrough's reading UX (chapter rail, line mode, progress, cues) and the manuscript's canonical prose.
- **Play** — the graph-driven experience (20 chapters, 34 choices, terminals/endings 4, 5, 14, 20) with the VN pilot's scene/portrait/choice/ending presentation, expanded from ch1–5 to all chapters.
- **Code beats** — FramePool and future engineering challenges render as in-world panels inside the flow. The 37-lesson catalog becomes an in-world "Engineering" reference, not a separate app. (Decision needed: keep exercises as playable beats, read-only reference, or both — see §9.)
- **One nav:** Read / Play / Journal / Map / Code / Settings. No "reader" vs "visual novel" tabs.
- **Legacy URLs** `/walkthrough/` and `/visual-novel/` return 301 to `/novel/?mode=read` and `/novel/?mode=visual` during transition, then are removed after a soak period.
- **Root `/`:** hub only. "Enter the Novel" → `/novel/`; manuscript PDF and sandbox/training remain. Remove direct links to the legacy apps.

Persistence: versioned saves (local first, server when signed in), one schema, migrations from any existing `vn_runs`/walkthrough progress tables, rollback tested.

---

## 3. Canonical sources (do not create a fourth)

| Artifact | Canonical source | Rule |
|---|---|---|
| Prose | `content/walkthrough/manifest.json` (40 entries) | Read mode is generated from this; no hand-copied prose |
| Play/scenes | `content/unified/manifest.json` (15 prototype entries) + expansion | Single scene/entry schema; prototype scenes are the seed for ch1–5 play |
| Structure/choices/endings | `backend/src/narrativeData.js` (20 chapters, 34 choices, 4 terminals) | Single graph; the 20-chapter simulation is not a separate game |
| Canon mapping | `content/unified/manifest.json` → `canonMap` | Every manuscript entry ↔ unified scene ↔ narrative chapter; validator enforces no orphans and hash matches |
| Art | `frontend/novel/assets/**` + `scripts/novel-assets/**` | One root, one manifest, one generator; other surfaces consume it or are deleted |
| Saves | one versioned schema | localStorage fallback; server sync behind auth |

Voice: third-person manuscript prose is canonical. VN second-person lines are normalized at import; exceptions are recorded per entry, not as a second mode.

---

## 4. Workstreams

**A. Content canon (long pole)**
- Build the import/mapping pipeline: manuscript entry → unified scene → narrative chapter, with IDs, hashes, prototype markers, and explicit exceptions.
- Expand `content/unified` from 15 entries to all 40/20: ch6–38, endings 14/20, 12 families, remaining code beats/votes.
- Extend validators: content, canon map, hashes, no orphan choices/scenes, art keys resolve, endings reachable/unique.
- Keep `content/walkthrough` and `content/visual-novel` as inputs until cutover; do not edit them ad hoc.

**B. App consolidation**
- Adapt `/novel/` shell to host Read and Play views; reuse the walkthrough reader's reading UX and the VN engine's scene/portrait/choice/ending presentation rather than forking them.
- One content adapter with a mode switch; one renderer; one art loader; one save module.
- Migrate saves with a versioned schema and a one-time import from old local saves/backend rows.
- Root: update CTAs and remove legacy links; add a one-line "what happened to the old apps" note during transition.

**C. Backend/API**
- Implemented: a single `/api/novel/run` (GET/PUT/DELETE) with a `novel_runs` table and `initializeSchema` migration; no per-endpoint surface needed.
- Keep `/api/manuscript` read-only for the PDF/export path; deprecate `/api/walkthrough/*` and any `/api/visual-novel/*` (currently undocumented/absent) after clients move.
- Preserve auth, rate limits, CSRF/session behavior; add integration tests for migration and rollback.

**D. Art/graphics upgrade**
- One asset root and manifest; retire duplicate copies (the VN flat fallback copies and the walkthrough's 13-background usage should consume the canonical set).
- Generator upgrade: 12 families (F1–F12), 5 characters × 3–4 expressions, lighting/gradient/grain/vignette, parallax/ambient layers, responsive sizes, deterministic seeds, fallbacks.
- Performance/a11y budgets and a contact sheet; visual review pass.

**E. Cleanup/docs**
- Remove duplicate dev servers/scripts/tests only after cutover; keep legacy suites green during transition.
- Update README/CHANGELOG/ARCHITECTURE/Makefile/CI; archive obsolete comparison docs; fix stale counts as content grows.

---

## 5. Phases and exit criteria

| Phase | Scope | Effort (one engineer + part-time art/writer) | Exit criteria |
|---|---|---|---|
| 0 — Freeze & redirect | Tag `pre-one-surface`; inventory (done); add 301 redirects; feature-flag the new shell | 2–3 days | Redirects work; current suites green; rollback = revert flag |
| 1 — Read mode in `/novel/` | 40 entries, chapter rail, line mode, progress, cues; in-world code panels; legacy reader still live | 1–2 weeks | All 40 entries readable/progress-saving; mobile 360×640; axe 0; E2E; `/walkthrough/` regression green |
| 2 — Play consolidation | VN engine as Play view; unified content ch1–5 parity; one save model; `/api/novel` + migrations | 2–3 weeks | ch1–5 parity with old VN/novel (FramePool, vote, endings 4/5, journal/map); backend E2E/sync E2E pass; no console errors; axe 0. Play expansion to ch6–38/endings 14–20 is implemented in the full manifest/full E2E; art remains. |
| 3 — Full 40/20 + art | ch6–38, endings 14/20, 12 families, full portraits/expressions; generator + art upgrade | 4–6 weeks (content/art long pole) | Content/art validators pass; canon complete; visual contact sheet reviewed; perf budgets met |
| 4 — Cutover & cleanup | Flip default; remove legacy apps/routes/scripts/assets after soak; docs; CI | 1 week + 1–2 week soak | No legacy links; old URLs 301 then 410/removed; single serve/test path; green suites |
| 5 — Hardening/launch | Perf/a11y/offline/analytics; migration/rollback; launch review | 2 weeks | Launch checklist; monitoring; rollback plan |

Total rough: **8–12 weeks** to a single full surface with upgraded art, assuming content/art review cycles overlap. The prototype stays shippable throughout; no big-bang rewrite.

---

## 6. Graphics upgrade spec

**Current:** 31 `/novel/` assets (13 backgrounds, 16 portraits, 2 fallbacks), flat procedural SVG; VN pilot 12 files with flat copies; walkthrough consumes the 13 backgrounds. Style is functional, not yet the style bible.

**Target:** one canonical set, roughly 60–80 files:

- 12 family backgrounds (F1–F12) at 1920×1080 and 1280×720, plus prologue; each with a dedicated palette/motif/ambient (steam, rain, hologram, ledger, glass, etc.).
- 5 characters × 3–4 expressions/silhouettes at 640×800 transparent PNG/SVG, with consistent lighting/props.
- Props/set pieces (terminal, FramePool, quorum chamber, ledger) as reusable layers.
- 2 deterministic fallbacks (generic background/portrait) and a manifest with byte sizes/SHA-256.
- Optional: key art/spot illustrations later, with rights review.

**Style:** painterly vector/Canvas — layered gradients, brass/copper/amber + cyan + violet palette, grain/noise, vignette, light rays, limited parallax/steam/rain (2–3 moving layers), no photoreal 3D, no per-line illustration. Text remains primary; scenes change by beat/paragraph. Reduced-motion renders the static composite.

**Generator:** extend `scripts/novel-assets/generate.mjs` with family palettes, portrait expressions/lighting, grain/overlay passes, responsive sizes, and deterministic seeds; `validate.py` checks dimensions, hashes, no external refs, manifest coverage, and budgets; regenerate a contact sheet.

**Budgets:** initial page < 1.2 MB transferred; LCP < 2.5 s on mid-tier mobile; background decode < 150 ms; no layout shift; lazy-load per scene; long cache headers. Add these to the E2E/perf suite.

**QA:** contact-sheet review at 1440×900 and 360×640, forced fallback, reduced motion, axe 0, visual diff against current frames, and a legibility check for text over art.

---

## 7. Cutover, redirects, rollback

1. Ship the new shell behind a flag; default still the current `/novel/` prototype.
2. Add redirects at the edge/backend: `/walkthrough/` → `/novel/?mode=read`, `/visual-novel/` → `/novel/?mode=visual` (301; keep query/hash handling).
3. Soak 1–2 weeks with telemetry (legacy hits, mode usage, errors) and a feedback path.
4. Cut default to `/novel/`; update root CTAs/docs; remove legacy app routes after the soak; then delete the app directories and their tests/scripts, or keep them as archived reference outside the runtime.
5. Rollback: flag flip to the previous build; redirects remain; data migration is additive and reversible (export first).

---

## 8. Repo cleanup checklist

**Safe now (no user work lost):**
- Working tree is already clean; nothing to commit/stash.
- Regenerate/ignore build output (`test-results/`, `dist/`) if present; do not delete user artifacts.
- Fix stale doc language ("legacy/reference" for `/novel/`, duplicated asset/test counts) as each phase lands.

**Needs your explicit go-ahead (destructive/shared):**
- `stash@{0}` "novel one-demo work" — stale Dec 16 doc/script refresh; the script is already in main and the README numbers are older than current. Recommend dropping after confirming you don't want the prose.
- `stash@{1}` (Dec 6) — `.env` + `backend/package-lock.json` WIP; `.env` is gitignored. Recommend dropping.
- Remote branch `origin/feat/unified-techno-thriller` — 8 commits, content-identical to `f981197` already on main. Delete only after confirming no open PR/use.
- `artifacts/editor-spike` — CodeMirror 6 spike (27/27 E2E, 10/10 unit), not integrated. Decide: delete, archive outside the repo, or integrate as the code-beat editor (the unified app currently uses a terminal, not an editor).
- Duplicate launchers/tests: `serve:walkthrough` (4174) vs `serve:novel` (4175), `demo:walkthrough*`, `test:visual-novel:*`, and the backend's special-case static mount for `/visual-novel/`. Remove after cutover; keep during transition.

---

## 9. Risks / open questions

- **Content mapping:** 40 manuscript entries vs 20 graph chapters vs 14 VN scenes; ch6–38 are the bulk. Mitigation: generated canon map, validators, incremental chapters, writer/art review per batch.
- **Voice:** third-person canonical vs second-person VN; normalize at import, record exceptions, no second mode.
- **Lesson catalog:** 37 lessons with executable exercises. Decide playable in-world beats vs reference vs both; removing them silently is the biggest user-visible risk.
- **Backend schema:** existing `vn_runs`/walkthrough tables; migration/rollback must be tested before cutover.
- **Art:** procedural art may still read flat; budget human review and optional commissioned key art; do not let art block the functional cutover.
- **Perf/a11y:** rich art vs low-end/mobile; budgets, lazy loading, reduced motion, axe/playtest.
- **Analytics/telemetry:** needed to prove legacy traffic moves before deletion.

---

## 10. Definition of done

- One app at `/novel/`; Read covers 40 entries; Play covers 20 chapters/34 choices/4 endings (initially ch1–5, then full).
- One content model, one renderer, one art root/manifest, one save schema, one API namespace.
- Content/art validators PASS; canon map complete; hashes match; no orphans.
- E2E: ch1–5 parity, full 40/20 flow (novel ch06–38/epilogue, simulation endings 14/20, bridge endings 4/5), FramePool, vote, journal/map/settings, save/export/import, mobile 360×640, keyboard, reduced motion, axe 0, no console errors, perf budgets.
- Legacy URLs redirect; root hub re-pointed; docs/CI single path; legacy apps removed after soak.
- Rollback tested; no data loss (export/migration verified).

## 11. First actions (next ~10 days)

1. Tag `pre-one-surface` and add the two legacy redirects behind a flag (1 day).
2. Build the Read view in `/novel/` from `content/walkthrough` (40 entries) with the walkthrough's reading UX; keep `/walkthrough/` live (1–2 weeks).
3. Add the canon-map/import pipeline and validators before writing ch6–38 (parallel with content).
4. Done: `/api/novel/run` + `novel_runs` migration and client sync (server push/load, stale guard, static-offline gate).
5. Start the art generator upgrade in parallel; deliver the first 12-family + 5-character contact sheet for review (2–3 weeks).
6. Decision gate: lesson catalog fate (playable beats vs reference) and ch1–5 text source (manuscript vs normalized VN scenes).

---

## 12. Implementation log — 2026-12-24

Phase 1 (read mode) is committed. Phase 2 (backend/sync) is implemented:

- `frontend/novel/content/manuscript.json` — generated 40-chapter / 19,818-word bundle from `backend/src/content/manuscript.json` via `scripts/novel-content/build-manuscript.mjs` (`npm run build:novel:manuscript`).
- `frontend/novel/src/novel/read-model.js` — bundle validation, read ledger (localStorage), progress, chapter adjacency.
- `frontend/novel/src/novel/read-view.js` — chapter rail/select, prose as text nodes (no innerHTML), previous/next, progress bar, mobile select.
- `renderer.js` / `main.js` — Read view inside the one shell, title-screen CTA, resume at the last chapter, read-back to Play/title.
- `frontend/test/novel-read.test.mjs` (6 tests) and `frontend/test/novel-read-e2e.cjs` (40 chapters, nav, reload resume, 360×640 overflow, axe 0).
- `package.json`: `build:novel:manuscript`, `test:novel:read:e2e`, `test:novel:full:e2e`; `test:novel:all` runs all three Playwright suites (prototype, full 40/20, read).
- README updated (read mode, build/test commands, known limits).

Verified: `node --test frontend/test/novel-read.test.mjs` 6/6; `node --test frontend/test/novel.test.mjs` 14/14 (including the full-manifest normalization/preference tests); `novel-e2e.cjs` full pass; `novel-full-e2e.cjs` full pass; `novel-read-e2e.cjs` pass. The read E2E needs `CHROMIUM_EXECUTABLE_PATH` pointing at an installed Chromium in this environment (Playwright's default build path was missing).

Phase 0 and the content audit are committed too:

- `backend/src/legacy-redirects.js` + opt-in `onRequest` hook in `server_fastify.js` + `backend/test/legacy-redirects.test.js` (15/15). Default off; with `LEGACY_REDIRECTS=1`, `/walkthrough[/...]` 301s to `/novel/?mode=read` and `/visual-novel[/...]` to `/novel/?mode=visual`; `/api/walkthrough` is untouched. Fastify 5 uses `reply.redirect(url, statusCode)`.
- `scripts/canon-audit.cjs` (`npm run canon:audit`): 40 manuscript chapters, 6 with unified scenes (Prologue + ch1–5), 34 without (ch6–38 + epilogue), 15/14 unified entries (13 mapped, 1 intentional prototype-only orphan `ch-03-bridge` — a link into the Simulation at ch6/ch8), 0 duplicate ids, 0 hash mismatches (walkthrough 40/40, unified 15/15), narrative baseline 6/7/2 vs composed 20/34/4, exit 0.
- Note: `backend/src/narrativeData.js` exports only the 6-chapter baseline; the 20/34/4 graph is composed by `narrative-loader.js` with expansions. The audit reports both rather than guessing.

Phase 2 (backend/sync slice) is implemented and uncommitted:

- `backend/src/novel/service.js` / `routes.js` + the `novel_runs` table in `database.js`: authenticated GET/PUT/DELETE, run validation (version, currentEntry, path, ending, updatedAt, 256 KiB), last-write-wins by `run.updatedAt` with a stale-write conflict flag.
- `frontend/novel/src/novel/sync.js` + `main.js`: local-first save, server-newer load, local-newer push, 401/offline handling, pagehide/visibility flush, read-mode exclusion, and a static-offline gate (`meta[name="novel-api"]`, injected only by the backend) so static preview servers never emit failed `/api` requests.
- `backend/src/server_fastify.js`: `/api/novel/run` registration, `/content/` static mount for the content adapter, and the `/novel/` HTML marker; `backend/test/novel-runs.test.js` covers auth, empty, put/get, stale conflict, invalid version/body, and delete.
- `frontend/novel/src/novel/sync.js` unit tests (4) and `frontend/test/novel-sync-e2e.cjs` (server-only adopt, local push, server load; isolated contexts, no console errors, no failed requests); `package.json` scripts.

Verified: 24 unit tests pass; novel-runs/legacy/vn backend tests 20/20; sync E2E PASS; play/full/read E2Es pass. The sync E2E needs the Postgres test DB and a Chromium binary (`CHROMIUM_EXECUTABLE_PATH` in this environment).

Play expansion (ch6–38 and endings 14/20) is implemented and uncommitted:

- `content/unified/manifest.full.json` — 63 entries, 54 chapters, 89 choices, endings 4/5/14/20, 2 votes, 14 code beats, 0 full-only markers: 34 manuscript entries (ch6–38/epilogue), 14 graph entries (ch7–20), and 15 prototype entries. The bridge carries five handoffs: continue novel at ch6, enter simulation at ch7, see ending 4, see ending 5, return to quorum.
- `content/unified/tools/build.mjs` — merges the 14 expansion chapters into the 20-chapter graph, constructs the full manifest/canon map, and records the full manifest sha256/digest; `content/unified/validate.cjs` now runs 346 checks, including full-manifest schema, chain/ending/vote/code-beat/body/audio/art/canon invariants, and the `fullScope` digest.
- `frontend/novel/src/novel/content-adapter.js` — prefers `manifest.full.json` and falls back to the 15-entry prototype slice; VN fallback art is mapped to the novel asset set (no `visual-novel/assets/...` 404s).
- `frontend/novel/src/novel/renderer.js` / `ui.js` — full-scope copy, 5-handoff bridge, endings 4/5/14/20, and full-manifest loading.
- `frontend/test/novel-full-e2e.cjs` — real static server; full title (63/54/4 endings), novel ch06–38/epilogue → title, simulation endings 14 and 20, bridge endings 4/5, axe 0, no console/page errors or failed content requests.

Verified: content validator 346/0/0; novel/read/sync unit 24/24; prototype E2E pass (including forced VN fallback); full E2E pass (novel path, endings 14/20, bridge 4/5, axe/no errors); backend 87/87 with the test DB. `npm run test:novel:full:e2e` runs the full-scope E2E alone.

Remaining after this slice: full canon map/import wiring, legacy redirect cutover (Phase 0 is opt-in and needs rollout), and the art/graphics upgrade.