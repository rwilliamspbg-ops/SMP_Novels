# The Brass Protocol — Unified Novel Plan

**Status:** approved direction; Phase 1 ch1–5 prototype integrated, F6–F12
background slice delivered, full 40/20 play integration pending
**Date:** 2026-12-16
**Branch:** `feat/unified-techno-thriller`
**Authoritative working plan:** `/home/ryan/.hermes/plans/2026-12-16_unified-techno-thriller.md`

## Product

One full, visual, art-directed techno-thriller novel — not a reader plus a separate visual novel. The 40-entry manuscript is the canonical text; the 20-chapter graph supplies the 34 choices and four endings; the five-chapter VN pilot is the visual/interactive prototype. One content model, one renderer, one art pipeline, one save/progress system, one primary URL (`/novel/`). `/walkthrough/` and `/visual-novel/` become legacy routes/modes during transition.

## Recorded decisions

1. **One system.** No separate read/play products; reading and decisions are beats in one continuous flow.
2. **Canonical text:** 40-entry manuscript (19,674 words; prologue, chapters 1–38, epilogue).
3. **Interactive layer:** integrate the 20-chapter graph's 34 choices and terminals/endings (4, 5, 14, 20); the graph is not a separate game.
4. **Prototype:** prologue + chapters 1–5, 14 VN scenes, 27 prototype choices, endings 4/5, FramePool, G-2029-047, journal/codex/map, save/load, a11y/perf.
5. **Perspective:** third-person manuscript prose is canonical; choices are direct player actions; VN second-person lines are normalized in the unified prototype.
6. **Art:** procedural vector/Canvas first, consistent and dependency-free; reuse/refine the existing VN art as the style seed; expand to scene/family backgrounds, portraits/expressions, and props; optional key art later.
7. **Code beats:** diegetic in-world engineering/terminal set pieces; browser-only; no separate tutorial mode.
8. **Audio:** optional ambient/score, default off, with mute and accessibility budgets.

## Prototype scope and acceptance

- Prologue + ch1–5, 14 VN scenes, 27 choices, endings 4/5; FramePool and G-2029-047; journal/codex/map; save/load/export; audio off; reduced motion; keyboard; mobile 360×640; no console errors; axe 0 WCAG A/AA; real content/asset requests; E2E wired into the suite.
- Content validator PASS; canon map/hashes/no orphan choices/scenes; art manifest/hashes; app E2E/axe/perf/mobile; regression suites.
- Full build later: all 40 entries, chapters 6–38, graph terminals 14/20, 12 families, full art/audio/backend, playtest, hardening.

## Parallel workstreams (Phase 1)

- **Art:** `docs/art/unified-style.md`, `frontend/novel/assets/**`, `scripts/novel-assets/**`; style bible, prologue/F1–F12 backgrounds, 5 character/expression sets, manifest/hashes, contact sheet.
- **Content:** `content/unified/**`; schema, prologue/ch1–5 mapping, canon map, validator, hashes/targets/art keys, choices/endings/code beats/votes.
- **App:** `frontend/novel/**` except assets, plus `frontend/test/novel*.{mjs,cjs}`; one shell/renderer, content adapter, immersive scenes/transitions, journal/codex/map, terminal, save/load, a11y/perf, real E2E.
- **Parent:** integration, branch/commit/PR, final QA, backend/progress design, playtest coordination. Children do not commit/push or edit outside ownership.

## Phase 1 delivery

- Content: `content/unified/` — schema, 15 playable entries (prologue + 14 VN scenes), 28 choices, endings 4/5, canonical 40-entry/20-chapter/4-ending canon map, 325-check validator. PASS.
- Art: `frontend/novel/assets/` — 31 runtime assets (13 backgrounds, 16 portraits, 2 fallbacks), manifest/SHA-256, contact sheet, style bible; 710-check validator. PASS.
- App: `frontend/novel/` — one shell/renderer/content adapter, full-bleed scenes, integrated portraits, cinematic text panel, HUD, journal/codex/map, terminal, save/export/import, audio off, a11y/perf. 12/12 unit; E2E PASS at 1440×900/360×640, axe 0, real assets/perf, forced VN fallback, portrait/text visibility regression assertions.
- Integration: landing CTA `/novel/`; root scripts `test:novel*`, `serve:novel`; README/CHANGELOG updated. Shared suites: frontend 43/43, walkthrough 14/14, backend 87/87 with peer-auth/test DB.
- Known limits: playable `/novel/` scope is ch1–5; F1–F12 art exists and `/walkthrough/`
  uses all 13 backgrounds. Playable VN text is normalized third person with
  manuscript prologue/ch1–5 as canonical hashed entries; full 40/20 play,
  backend persistence, composed audio, and the final art/audio pass remain open;
  local-first saves; Docker/env caveats unchanged.

## Next

1. Commit reviewable units and open the unified prototype PR; record any review fixes.
2. Review the ch1–5 prototype with 5 users; decide whether playable ch1–5 should switch from VN scene text to manuscript chapter prose.
3. Authorize Phase 2 full 40/20 content/art/backend expansion; keep the prototype shippable.