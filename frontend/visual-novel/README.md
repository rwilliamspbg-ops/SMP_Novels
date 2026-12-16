# The Brass Protocol — Visual Novel pilot

Standalone, dependency-free visual novel at `/visual-novel/` (static ES modules, Canvas/SVG, optional Web Audio). Chapters 1–5, 14 scenes, 27 choices, endings 4 and 5. The FramePool code challenge and the G-2029-047 quorum vote are playable; journal/codex/chapter map, save/load, export, keyboard, reduced-motion, and mobile layouts are included. Audio is off by default.

The full 20-chapter / 34-choice adaptation is the narrative spine; this pilot is the first five chapters. The 40-entry manuscript remains a separate reference layer, not merged text.

## Run

Serve the repository root (the app expects `/visual-novel/` and the backend at `/api`):

```bash
npm start
# open http://localhost:3001/visual-novel/
```

The app also runs from any static server over `frontend/visual-novel/`. With no backend it uses the built-in fallback content and local saves; with a backend it syncs through `/api/visual-novel/{content,state,choice,restart}`.

Backend integration check (disposable test database, peer auth):

```bash
cd backend
DB_HOST=/var/run/postgresql DB_USER=ryan DB_NAME=interactive_novel_test \
  PORT=3101 LOG_LEVEL=error node src/server_fastify.js
```

Then, from the repository root:

```bash
npm run test:visual-novel:e2e
```

The E2E registers a throwaway reader, drives ch-01 through the FramePool challenge and the G-2029-047 vote to ending 5, then checks export, reload restore, journal/codex/map/settings, 360×640 overflow, reduced motion, keyboard activation, the 401 boundary, content/static asset paths, axe WCAG A/AA, and payload size.

## Content and assets

- Authoring content: `content/visual-novel/manifest.json`, `characters.json`, `scenes/ch-01…ch-05.json`; validator: `node content/visual-novel/validate.cjs`.
- Frontend app: `frontend/visual-novel/index.html`, `styles/vn.css`, `src/vn/*.js`.
- Runtime assets: `frontend/visual-novel/assets/visual-novel/{bg,portraits}/*.svg`; the flat `assets/{backgrounds,portraits}` copies are deterministic fallbacks. `assets/manifest.json` includes all base and content-referenced files with byte sizes and SHA-256 hashes.
- The renderer loads content asset paths first, then deterministic procedural SVG fallbacks; no external runtime assets or network calls.

## Tests

```bash
npm run test:visual-novel            # content validator + 31 frontend unit tests
npm run test:visual-novel:e2e        # real backend/content/static + Playwright, axe, mobile, keyboard
npm run test                         # backend suite (87 tests with the peer-auth/test DB env above)
```

The E2E requires the backend on `BASE` (default `http://127.0.0.1:3101`) and uses `axe-core` (devDependency). It writes no application data beyond a temporary test user.

## Accessibility / performance

- axe-core WCAG 2.0/2.1 A/AA scan: 0 violations on the title, play view with the FramePool challenge, ending ledger, and each Journal/Codex/Chapter map/Settings dialog.
- Keyboard: Enter/ArrowRight advances when a choice is focused; the first choice is operable without a pointer.
- 360×640: no horizontal overflow, primary targets ≥44px; reduced-motion preference is honored; audio default off.
- Measured E2E payload: 26 requests, 300.4 KiB decoded, DOM/load ~105 ms on the local harness (2 MB cap in the test).

## Known limits

- Pilot is chapters 1–5; the remaining 15 chapters are planned work, not shipped in this slice.
- The checked-in local `.env` Postgres password is rejected by the running local Postgres; backend integration tests use the peer-auth/test database above. This is an environment credential mismatch, not a VN code defect, and no credentials were printed or committed.
- Docker is stopped/pruned in this workspace, so Docker-based backend tests were not run.
- The remaining 37 walkthrough code beats are proposed elsewhere; the VN pilot uses chapter 1's FramePool lesson only.
