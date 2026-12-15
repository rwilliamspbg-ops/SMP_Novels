# The Hum — immersive reader pilot

**Status:** design spike / visual prototype. Standalone static artifact.
**Not integrated** into the Fastify app, the manuscript API, or the coding editor.
**Scope:** three chapters that exercise three scene families — ch.1 *The Hum* (F1),
ch.4 *First Blood* (F3), ch.12 *The Mirror Layer* (F7) — using real excerpts from
`backend/src/content/manuscript/bodies/`.

---

## Run it

No build, no install, no network, no CDN.

- Open `artifacts/pilot/index.html` directly in a browser (`file://` verified), or
- Serve the folder: `cd artifacts/pilot && python3 -m http.server 8000`
  → <http://localhost:8000/>

Deep links: `index.html?ch=1`, `?ch=4`, `?ch=12`.

Controls: chapter buttons (top bar / rail), **Line mode** (sentence rows), **Guide**
(desktop column / mobile sheet), cue-map buttons (jump to a cue), Previous/Next.
The persistent hum trace sits in the signal strip under the header.

---

## Files

| Path | What it is |
|---|---|
| `index.html` | Semantic shell: scene layer, header, signal strip, reader, guide, skip link, live region |
| `styles.css` | Design tokens, scene/motif styling, responsive layout, reduced-motion rules |
| `app.js` | Rendering, cue/scene resolution, progress, line mode, guide sheet, keyboard/ARIA behavior |
| `data.js` | **Generated** excerpt/cue/guide data from the manuscript bodies (do not hand-edit) |
| `tools/build-data.py` | Rebuilds `data.js` from the verified bodies; asserts sha256, lossless sentence splits, excerpt ranges |
| `tools/verify.cjs` | Playwright checks + screenshot capture; writes `verification.json` / `verification-report.txt` |
| `screenshots/` | 1440×900 and 360×640 for each chapter, plus line-mode and mobile-guide shots |
| `verification.json`, `verification-report.txt` | Machine/human-readable results of the last run |

---

## Content provenance (real excerpts, not invented text)

All prose in `data.js` comes from the three manuscript bodies. `tools/build-data.py`:

1. Reads `01.json`, `04.json`, `12.json` and verifies each file's stored `sha256`
   against the text (all three match).
2. Splits paragraphs on blank lines, as the manuscript pipeline does.
3. Rejoins a small number of continuation blocks where the pipeline broke a
   sentence across blocks (`cueMerges`: 2 / 1 / 4 for ch.1 / ch.4 / ch.12). No
   wording, punctuation, or casing is changed.
4. Collapses internal whitespace runs once (`whitespaceCollapses`: 1 / 0 / 0) —
   the source has a double space after `Confirmed:` in one transcript line.
5. Selects contiguous paragraph ranges and splits each paragraph into sentences,
   asserting that joining the sentences reproduces the paragraph exactly.

| Ch. | Source | Excerpt paras | Excerpt words | Full words | Cues |
|---|---|---:|---:|---:|---:|
| 1 The Hum | `bodies/01.json` | 1–13 of 31 | 372 | 697 | 6 |
| 4 First Blood | `bodies/04.json` | 1–8 of 12 | 434 | 765 | 7 |
| 12 The Mirror Layer | `bodies/12.json` | 1–7 of 11 | 408 | 599 | 7 |

The guide text ("This chapter", "Why it matters", terms, source notes) is
prototype-authored editorial copy, not manuscript prose. Code-beat entries are
placeholders: the plan proposes `lesson-signal-baseline`,
`lesson-integrity-check`, and `lesson-mirror-diff`, but no editor or lesson is
exercised in this artifact.

Rebuild data:

```bash
python3 artifacts/pilot/tools/build-data.py
```

---

## What is proven

`node artifacts/pilot/tools/verify.cjs` starts a throwaway static server, drives
headless Chromium (Playwright), and reports **326/326 checks passed** (last run,
2026-12-15). It writes `verification.json` (every check) and
`verification-report.txt` (PASS/FAIL list).

Verified:

- **Prose integrity:** source sha256 matches; excerpt is a contiguous verbatim
  slice under the documented merge rule; excerpt is short (< 75% of the chapter);
  sentence splits are lossless; rendered DOM prose exactly equals `data.js`;
  line mode joins to the same text with no sentence lost or duplicated.
- **No runtime network dependencies:** in HTTP mode only `127.0.0.1` requests are
  made; in `file://` mode no `http(s)` requests occur. No CDN/fonts/scripts.
- **Layout:** no horizontal overflow at 360×640, 768×1024, 1440×900; desktop
  keeps rail/reader/guide columns separate; below 1081px the rail becomes the
  chapter row and the guide becomes a closed sheet (opens on demand, stays in
  viewport, closes with Escape and returns focus).
- **Reading behavior:** progress 0→100 and `aria-valuenow` agree; scrolling
  produces paragraph-level cue changes (3+ distinct cues per chapter) and ends on
  the final cue; the active motif matches the active cue; cue-map jumps move
  focus and mark exactly one paragraph/row.
- **Line mode:** toggled with Enter, one row per sentence, cue-start tags,
  single active row, toggles back to prose, all targets ≥44px.
- **Accessibility basics:** skip link focuses the reader; all buttons have names;
  no duplicate IDs; `h1` + `lang="en"`; prose serif / labels mono; reduced-motion
  emulation gives instant transitions, auto scroll, and a stable (non-drifting)
  hum trace.
- **Screenshots:** 10 PNGs at the required sizes plus supplementary views; all
  dimensioned and pixel-checked (non-blank, multi-color).

### Screenshots

| File | View |
|---|---|
| `screenshots/ch01-1440x900.png`, `ch01-360x640.png` | Ch.1 prose, desktop/mobile |
| `screenshots/ch04-1440x900.png`, `ch04-360x640.png` | Ch.4 prose |
| `screenshots/ch12-1440x900.png`, `ch12-360x640.png` | Ch.12 prose |
| `screenshots/ch0X-line-1440x900.png` | Line mode (sentence rows), desktop |
| `screenshots/ch01-guide-360x640.png` | Mobile guide sheet open |

### Verification limits (read before treating this as acceptance)

- Chromium via Playwright only. No Firefox/WebKit matrix, no manual screen-reader
  (NVDA/VoiceOver) pass, no axe/automated a11y-scan tool.
- Screenshots were captured and pixel/dimension checked, but not visually reviewed
  by a human or vision model in this run; evidence is DOM geometry plus computed
  styles. There is no image-diff baseline.
- No performance measurement (LCP/INP/CLS/JS bundle), no low-end device, no
  canvas/paint profiling.
- No CSP/security review, no cross-browser CSS mask fallback test.

---

## Design spike vs. final engine

This artifact deliberately favors a zero-dependency, inspectable spike. It is not
the plan's final engine.

| Area | This spike | Planned final engine |
|---|---|---|
| Typography | System serif/sans/mono stacks | Vendored/subset Source Serif 4 + IBM Plex Mono, `font-display: swap` |
| Scene engine | CSS variables + 6 SVG motif groups, 1.4s cue crossfade, static watermark | Canvas/SVG ambient engine, 12 families, per-beat motion budgets, pause on hidden/offscreen |
| Cues | Authored paragraph cues, inherited by sentences; sentence rows inherit the paragraph cue | Same cue schema plus optional keyword/energy cues with human review |
| Audio | Absent | Optional generative hum, default off, persisted mute |
| Code practice | Text-only "planned code beat" notes | CodeMirror 6 editor, Run/Check/diagnostics, reference/diff, lesson-linked beats |
| Scope | 3 chapters, excerpts only, 1 reading position | 40-entry walkthrough, map, resume, code-beat coverage, simulation cross-links |
| Progress | Excerpt scroll progress (prototype-only) | Chapter/progress persistence and resume; excerpt progress is not chapter completion |
| Data | Generated `data.js` next to the HTML | Hash-verified manifest/API, schema validation, scene/cue/lesson resolution |
| Accessibility | Semantic DOM, keyboard, reduced motion, 44px targets (Chromium) | Full audit, screen-reader testing, editor plain-text fallback, cross-browser |
| Perf | Not measured | Bundle/LCP/INP/CLS budgets, lazy editor, 30–60fps cap, visibility pause |

---

## Integration notes (if this is promoted — not done here)

1. **Serve it properly.** The prototype works from `file://` because it uses
   classic scripts and no modules. In the app, serve `artifacts/pilot` (or a
   `walkthrough/pilot` route) over HTTP; do not rely on `file://` in production.
2. **Move data to a manifest.** Generate a walkthrough manifest from
   `content/manuscript.json` + `bodies/*.json` with entry order, word counts,
   sha256, scene id, cue ids, guide fields, and optional code-beat ids. Keep
   `build-data.py`'s assertions as a content-validator test. Fetch it at runtime
   (or bundle it) and keep hashes verifiable.
3. **Put the engine in the app.** Per `docs/immersive-walkthrough-plan.md`, the
   scene engine belongs in `frontend/src/scene/`, with tokens in `style.css`, and
   the prose layer kept separate from the scene layer so backgrounds can
   crossfade without reparsing text.
4. **Wire beats to lessons.** Replace the placeholder code-beat notes with real
   lesson ids from the existing sandbox catalog; do not hard-block reading.
5. **Keep the excerpt label.** If only excerpts ship, keep "excerpt N of M /
   words of total" visible; do not present an excerpt as a complete chapter.
6. **No network/CDN.** Any webfonts or editor assets must be vendored and served
   locally; keep CSP restricted to self-hosted origins.
7. **Accessibility and motion.** Carry over the reduced-motion behavior, keyboard
   focus return, 44px targets, and the prose-first rule; add the editor's
   plain-text fallback and screen-reader test before shipping line mode as
   more than a supplementary view.

---

## Re-run verification

```bash
node artifacts/pilot/tools/verify.cjs
```

Requirements: Node 22, Playwright with Chromium installed (the repo already has
`playwright` and the browser in `~/.cache/ms-playwright`). The script starts its
own HTTP server on an ephemeral localhost port, so it does not depend on a
running app. Exit code 0 means no failures; the JSON report lists every check.