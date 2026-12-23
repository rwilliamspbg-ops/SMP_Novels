# The Brass Protocol — unified novel prototype

`/novel/` is one app for prologue + chapters 1–5: one content adapter, one renderer, one art pipeline, one save model. It is not the separate `/walkthrough/` reader plus `/visual-novel/` pilot; those remain legacy/reference surfaces during transition.

## Run

```bash
npm run serve:novel           # http://127.0.0.1:4175/novel/
```

The dev server serves `frontend/novel` at `/novel/`, real unified content from `/content/unified/`, and the procedural art from `/novel/assets/`. If `content/unified/manifest.json` is absent/invalid, the app deterministically falls back to the VN pilot adapter.

## Verify

```bash
npm run test:novel:all        # content + assets + unit + Playwright E2E
npm run test:novel:content    # content/unified build + 325-check validator
npm run test:novel:assets     # regenerate 31 assets + 710-check validator
node --test frontend/test/novel.test.mjs
node frontend/test/novel-e2e.cjs
```

The E2E uses a real static server, real content/assets, fresh browser contexts, and disposable storage. It covers prologue/ch1–5, FramePool, G-2029-047, endings 4/5, journal/codex/map, save/export/import/delete, audio off/on, keyboard, 1440×900, 360×640, reduced motion, forced VN fallback, portrait/text visibility, axe 0, console errors, and perf budgets.

## Structure

- `index.html`, `styles/novel.css` — one shell, cinematic scene stage, integrated portrait, text panel, HUD, dialogs.
- `src/novel/main.js`, `renderer.js`, `ui.js` — views, scene director, panels, choices, terminal.
- `src/novel/content-adapter.js` — prefers `content/unified`, falls back to the VN pilot.
- `src/novel/state.js`, `save-sync`/local storage, `settings.js`, `audio.js`, `a11y.js`, `art.js`, `terminal.js`.
- `assets/` — 31 runtime assets (13 backgrounds, 16 portraits, 2 fallbacks), manifest/SHA-256, contact sheet, README. The 13 backgrounds include F6–F12 for `/walkthrough/`; the `/novel/` playable prototype remains ch1–5.
- `tools/serve.cjs` — static dev server and `/api/novel/health`.
- `content/unified/` — schema, prologue/ch1–5 playable content, canon map, validator, canonical manuscript entries.
- `scripts/novel-assets/` — deterministic generator and validator.
- `docs/art/unified-style.md` — style/integration contract; `docs/unified-novel-plan.md` — phase roadmap.

## Known limits

- Prototype scope: prologue + ch1–5; chapters 6–38 and endings 14/20 are full-only canon markers.
- Playable ch1–5 uses the VN pilot's 14 scenes normalized to third person; the manuscript prologue/ch1–5 prose is carried as canonical hashed entries. Full 40/20 text integration is Phase 2.
- Local-first saves; no backend `/api/novel` persistence/migrations in this prototype. Export/import covers moving a JSON run.
- Audio is a working off-by-default toggle/pad, not a composed score.
- The art is procedural flat vector/Canvas, not commissioned painting; F1–F12
  backgrounds are generated, while the style bible defines the remaining full
  40/20 art/audio pass.
- Docker is stopped/pruned; the checked-in local `.env` Postgres password mismatch is pre-existing; verification uses peer auth/test DB. No credentials are printed/committed.

## Full direction

The 40-entry manuscript is canonical; the 20-chapter graph's 34 choices/4 endings are integrated as the choice/endings layer. Phase 2 adds chapters 6–38, endings 14/20, 12 families, full portraits/expressions, backend persistence, audio, and the full art/audio pass. See `docs/unified-novel-plan.md`.