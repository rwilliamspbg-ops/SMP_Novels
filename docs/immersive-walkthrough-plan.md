# Cognoscent Echo — Immersive Walkthrough & Code Studio

**Status:** draft for review  
**Date:** 2026-12-15  
**Scope:** frontend experience, content pipeline, coding editor, verification

**Status (2026-12-15):** The full 40-entry reading shell is built and validated, with 37 authored lesson/guides for chapters 2–38 wired to their beats; chapter 1 remains the proposed pilot fixture, and prologue/chapter 1/epilogue guides remain placeholders. A fresh axe/overflow/focus/perf review is clean (7/7 states, 0 axe violations) with a desktop CLS 0.19162 residual; see `docs/walkthrough-review.md`. The six-chapter / 4–6-beat pilot target below is historical; the expansion pass is complete. See `docs/walkthrough-pilot-report.md` and `docs/walkthrough-runbook.md`.

---

## 1. What the repo actually contains

This plan starts from the code, not the README summary. The most important finding is that the repo contains **two different stories**:

| Artifact | Size / shape | Perspective | Role today |
|---|---|---:|---|
| Interactive graph (`backend/src/narrativeData.js` + `content/expansions/`) | 20 chapters, 34 choices, 4 terminals (4, 5, 14, 20), longest path 15 edges, 233 simple paths; **3,545 words** | second person: “you are a protocol engineer…” | the playable app; 14 coding lessons |
| Complete manuscript (`THE_COGNOSCENT_ECHO.pdf`, `content/manuscript.json`, `src/content/manuscript/bodies/`) | **40 entries**: Prologue + 38 chapters + Epilogue; **19,674 normalized words** (~20.4k source words), 113 pages; ~465 paragraphs, ~1,414 sentences, ~1,356 lines at 90 chars | third person: Elias Vance, OmniCorp, Thorne | a standalone PDF and a hash-verified manuscript API; **not merged into the interactive graph** |

The two share characters, the hum, the Mirror Layer, quorum/ledger imagery, and the same general world. They are not the same text. The interactive chapters 7–20 are 1,064–1,899 characters; chapters 1–6 are only 175–289 characters each, so the playable story opens with six short teasers before the full prose begins.

The manuscript is the complete work. The app currently serves a separate 3.5k-word story in the same world. If “the full story” means the novel, the walkthrough has to be built on the 40-entry manuscript, and the 20-chapter graph should become a clearly labeled simulation layer rather than the definition of the story.

### Current frontend and editor state

- Vanilla JS, no build step; Fastify serves `frontend/` statically. `frontend/index.html` loads `/src/style.css` and `/src/onboarding.css`.
- `style.css` already has a cinematic design system: near-black field, mint system accent (`#63f2c8`), serif prose, mono code/labels, generous spacing, 2,805 lines. The `artifacts/frontend_screenshot.png` is stale (May 20 build; sharp corners, black field, placeholder telemetry). It should not be used as the current visual reference.
- The sandbox editor is a plain `<textarea>` in `frontend/src/sandbox-console.js`: 0.8rem mono, max-height 60vh, line/column meta, copy, Run/Reset/Check, optional AI assist. It has no line numbers, syntax highlighting, bracket support, autocomplete, lint, diagnostics, diff, or undo history beyond the browser’s textarea behavior.
- Execution stays in a Web Worker (`sandbox-worker.js`) with a 2.5s hard timeout; the backend never runs user code. The worker uses `new Function` with a `"use strict";\n` prefix, so runtime error line numbers currently need a one-line offset before they can map to editor lines.
- The Simulation has 14 lessons: chapter 1 plus chapters 7, 8, 9, 11–20. Chapters 2, 3, 4, 5, 6, and 10 have no Simulation coding lesson (2 and 10 are governance beats).
- The walkthrough expansion adds 37 authored lesson/guide envelopes for chapters 2–38; chapter 1 remains the pilot fixture, and prologue/chapter 1/epilogue guides remain placeholders.
- `ROADMAP.md` explicitly lists Monaco, WASM/Go execution, React, a 36/38-chapter interactive graph, and PDF integration as out of scope. This plan deliberately reopens the content/PDF/editor items, but not server-side execution.

### Test/docs baseline

README reports 68 non-integration tests plus 5 core-loop integration tests that need PostgreSQL; `ROADMAP.md` still says 58. That is a documentation drift to clean up, not a reason to change the plan. The content manifest is hash-verified and `content:manuscript:check` fails on stale generated files.

---

## 2. Recommendation: Full Walkthrough + Simulation

Make the **40-entry manuscript the canonical “Walkthrough”** and keep the existing **20-chapter graph as “Simulation”**. Both share the world; both are clearly labeled.

**Why this is the strongest option**

1. It delivers the full story: 19,674 words, all 40 entries, in reading order.
2. It preserves the validated 20-chapter graph, 34 choices, four terminals, governance beats, and the existing 14 lessons.
3. It avoids rewriting 20 chapters into a second-person 40-chapter graph, which would be a large content and test risk.
4. It gives the reader a linear, complete novel experience and a branching “what if” experience without pretending the novel has choices it does not have.
5. It makes the coding practice meaningful: code beats can be tied to actual chapter premises, while the simulation keeps its existing lesson set.

**The alternative** is to rebuild the interactive graph on the full novel in second person. That is a bigger, more destructive project: new prose for 40 chapters, a new graph, new tests, and a loss of the current validated experience. It is worth considering only if the product’s identity is “interactive game” rather than “novel with coding practice.”

**What “line by line” should mean here**

Literally illustrating every wrapped visual line is not the right target: there are ~1,356 such lines, and a unique illustration per line would be expensive and would compete with the prose. The practical interpretation is:

- Every **sentence/reading unit** is anchored to the scene layer with a stable id.
- The scene evolves at **paragraph** boundaries by default and at sentence/line boundaries in “Line mode.”
- The default reading view stays calm: the text is the spectacle; the background, typography, and a persistent “hum” trace respond to what is being read.
- “Line mode” is an optional close-reading view: each sentence is a row with a small motif, a progress mark, and optional marginal notes (term, code beat, question).

This gives line-level responsiveness without turning the reader into a storyboard.

---

## 3. Target experience

### Entry

A first-run choice, with a clear label:

- **Enter the Walkthrough** — all 40 manuscript entries, linear, with scene visuals, guide notes, and optional code beats.
- **Enter the Simulation** — the existing 20-chapter branching graph, with the upgraded editor and “read the full chapter” links where a mapping exists.

The choice is remembered; the user can switch from the map or header.

### Walkthrough chapter view

- Full-bleed scene layer: background, grain, ambient motif, chapter watermark, persistent hum trace.
- Prose in a readable measure (65–75 characters), serif, with chapter opening treatment and marginalia.
- A collapsible guide panel: “This chapter” (1–2 sentences), “Why it matters” (the technical/legal idea), “Terms” (glossary), “Code beat” (if any), and “Previous / Next / Map.”
- A thin reading-progress rail and a 40-chapter timeline/map.
- “Line mode” toggle; click/tap a sentence for a marginal note (definition, prompt, or code-beat link).
- Code beat opens a side panel/drawer without losing the reading position. The reader can keep reading while coding.
- Skip is allowed; code completion is recorded but does not hard-block the story. This protects the novel experience while still rewarding practice.

### Simulation

- Existing choices, governance votes, chapter transitions, and lessons.
- Upgraded editor in every lesson.
- “Read the full chapter” opens the corresponding walkthrough entry when one exists; the simulation’s condensed text is labeled as a simulation abridgement.
- The 20-chapter graph’s first six chapters are short teasers; either expand them to full prose or label them explicitly as simulation abridgements. The plan recommends expanding them where they map to novel chapters, because six 175–289-character openings undercut the immersion.

### End

A closing “Ledger of Gaps” view: story completion, code beats completed, hints/AI usage, a short reflection, and an optional export/summary. No gamified pressure; the point is the walkthrough and the practice.

---

## 4. Visual system: “The Hum”

### Concept

The story’s central image is a low, steady hum — something felt before it is heard. The interface gets one constant element: a thin hum trace (an oscilloscope-like line) running along the reading rail or under the header. It reacts to reading progress, chapter energy, and code execution, but it never competes with the text.

Around that constant, each chapter gets a **scene**: a palette, a motif, an ambient motion, and a typographic treatment. The scene changes by beat, not by random decoration. The visual language is cinematic but restrained: dark, warm, legible, with one narrative accent per chapter and a single system mint for interactive affordances.

### Principles

1. **Text first.** Prose contrast and measure beat decoration. If a visual makes reading harder, it is wrong.
2. **One scene per chapter, evolving by beat.** No per-word animation, no autoplaying video, no parallax that moves the text.
3. **Narrative accent, system consistency.** Mint remains the system color (buttons, focus, code run states). Chapter colors are narrative accents used for atmosphere, large marks, and non-body accents.
4. **Calm motion.** 120–320ms transitions, slow ambient drift, pause when offscreen/hidden, full stop under `prefers-reduced-motion`.
5. **Optional sound.** A very low generative hum/room tone per chapter, default off, user-toggleable, never autoplay-blocking.

### Tokens

Keep the existing semantic tokens and add a scene layer:

- System: `--bg`, `--panel`, `--text`, `--muted`, `--accent` (mint), `--vote`, `--danger`, `--code-bg`.
- Scene: `--scene-bg`, `--scene-ink`, `--scene-accent`, `--scene-secondary`, `--scene-glow`, `--scene-motif`.
- Typography: serif prose, mono code/labels, sans UI.
- Layout: reader measure, rail width, guide width, code-studio width, breakpoints.

### Scene families (proposed 12)

| Family | Palette (bg / ink / accent / secondary) | Motif / ambient |
|---|---|---|
| F1 Hum / Signal | `#0b0906` / `#e8dcc8` / `#f0b36a` / `#6b4a2f` | oscilloscope trace, subsonic waveform, slow drift |
| F2 Contract / Charter | `#0c0b09` / `#d9d0bf` / `#c9a86a` / `#4a4238` | ruled lines, seals, legal columns, paper grain |
| F3 Ember / Insider | `#100a08` / `#f0d9cf` / `#ff6b57` / `#7a2b22` | heat shimmer, split screen, kitchen/table still life |
| F4 Static / Ghost | `#0a0710` / `#ded8ea` / `#b69bff` / `#4a3a6b` | scan lines, duplicate frames, spam flood, static |
| F5 Rain / Logistics | `#070a0c` / `#cfd8dc` / `#9fb3bd` / `#33414a` | rain, maps, routes, infrastructure ticks |
| F6 Quorum / Vote | `#0b0906` / `#e6dcc4` / `#e0b45c` / `#6b5530` | ballot rings, quorum arcs, tallies, gold light |
| F7 Mirror / Memory | `#061012` / `#d8f4ef` / `#63e0d0` / `#2a5a58` | mirrored shards, byte grid, reflections |
| F8 Triage / Security | `#07100a` / `#dce8d8` / `#9ad08a` / `#3a5a3a` | hospital grids, firewall patterns, audit scan |
| F9 Green / Audit | `#0a0c0a` / `#dce0d8` / `#b8c79a` / `#4a5a4a` | audit trails, certification seals, 847-page stacks |
| F10 Ledger / Consensus | `#070a14` / `#dce3ff` / `#7c9cff` / `#2b3a6b` | ledgers, hash chains, clouds, node graphs |
| F11 Quantum / Frontier | `#0b0710` / `#e2d9ff` / `#a78bfa` / `#4a3a7a` | interference fringes, bit grids, derivatives |
| F12 Court / Aftermath | `#0d0b08` / `#e8dfcc` / `#c8b08a` / `#5a4a38` | wood paneling, columns, stage, harbor sunrise |

These are starting palettes, not final art. Each must pass contrast checks: body ink ≥ 4.5:1 against scene bg; large text/UI accents ≥ 3:1; never use the narrative accent for body copy if it fails.

### Scene engine and cues

Store scenes and cues as data, not CSS per chapter.

```json
{
  "id": "ch-01-the-hum",
  "chapterId": 1,
  "scene": "F1",
  "cues": [
    { "at": "paragraph", "motif": "oscilloscope", "note": "The hum is steady, not loud." },
    { "at": "paragraph", "motif": "waveform-drift", "note": "The signal continues through the building." }
  ],
  "codeBeat": "lesson-signal-baseline",
  "guide": {
    "summary": "Elias feels a low vibration before he can name it.",
    "why": "A signal needs a baseline before you can call it noise or an attack.",
    "terms": ["baseline", "frequency", "noise floor"]
  }
}
```

Cue resolution:

- **Default (Spread):** cues at paragraph boundaries. The scene crossfades over 1.2–1.8s; the text layout does not move.
- **Line mode:** cues can attach to sentence ids; the background uses the current sentence’s cue, and a small motif sits in the margin.
- **Keyword/energy cues:** optional rule-based cues (e.g., “leak,” “quorum,” “mirror,” “court”) can shift the motif without replacing the authored cues. Human review is required; do not let the rules invent story meaning.
- **Transitions:** crossfade/color shift, no layout jump. The prose layer is separate from the scene layer so the browser can animate background/motif without reparsing text.
- **Reduced motion:** static scene per paragraph, no ambient drift, no parallax; all transitions instant or 1ms.
- **Performance:** canvas only when visible, `requestAnimationFrame` capped at 30–60fps depending on device, pause on `visibilitychange`, no canvas behind the selection overlay, prefer CSS/SVG for simple motifs.

### Typography

- Bundle and subset two open-license webfonts: a serif for prose (e.g., Source Serif 4) and a mono for code/labels (e.g., IBM Plex Mono). Use the system sans for UI chrome. Vendored assets avoid CDN/offline failures and CSP issues.
- Prose: `font-size: clamp(1.05rem, 0.6vw + 0.95rem, 1.2rem)`, line-height 1.65–1.75, measure 65–75 characters, paragraph spacing ~0.9em, `text-wrap: pretty` where supported.
- Chapter openings: drop cap or large initial only where it does not hurt accessibility; otherwise a large chapter number/epithet in the margin.
- Code: mono, 0.8–0.9rem, line-height 1.6, tab-size 2, soft wrap toggle.
- Respect user text-size preferences and browser zoom; do not fix heights that clip prose.

### Layout

- Desktop: left chapter rail (240px) + center reader (max 720px) + right guide (320px, collapsible). Code Studio is a right-side overlay or bottom sheet, depending on lesson length.
- Tablet: rail becomes a drawer; guide becomes a bottom sheet; reader max-width increases.
- Mobile: single column; chapter map in a bottom sheet; guide as a slide-up sheet; code Studio full-screen with a sticky run/check bar; prose remains readable at 360px.
- The scene layer sits behind the text; selection, links, and code never sit under it.

### Motion, sound, and performance

- Durations: hover/focus 120ms; panel/transition 240ms; scene crossfade 1.2–1.8s; code run feedback 200ms.
- Ambient canvas: slow drift, low contrast, no fast movement; pause when the tab is hidden or the reader is offscreen.
- Audio: optional generative hum (low sine + filtered noise), per-chapter variation, default off, explicit toggle, persisted. No autoplay with sound. Keep volume low; provide a mute control near the reader.
- Budgets: initial JS (excluding the lazy-loaded editor) target < 250KB gzipped; editor bundle lazy-loaded on first code beat, target < 300KB gzipped; fonts preloaded and `font-display: swap`; LCP < 2.5s on a mid-tier mobile, INP < 200ms, CLS < 0.1; no layout shift from scene layers.
- Test on a small screen and a low-end device; the repo’s host has a weak integrated GPU, so canvas-heavy scenes must be CPU/fallback friendly.

### Accessibility

- WCAG AA contrast for text and controls; focus visible; no color-only meaning.
- Semantic structure: `article` for prose, headings for chapter/title, labels for all controls; canvas/SVG motifs are decorative (`aria-hidden`) and the prose remains the content.
- Screen-reader reading view is always available; line mode is a visual/close-reading toggle with a semantic list, not the only way to read.
- Code editor must have a plain-text fallback for screen readers/keyboard if the editor component’s accessibility is incomplete; test with NVDA/VoiceOver.
- Reduced motion, no autoplay audio, keyboard access to map/guide/code studio, and 44px+ touch targets.

### Per-chapter visual and code-beat map (proposed)

The code-beat column is a proposal for content review, not a promise. “—” means a read-only chapter or a light reflection beat. Chapter 11 is “Bogotá Burnout” in the PDF; the manifest currently spells it “Bogot Burnout” — normalize the accent in the content pass.

| # | Title (words) | Scene / motif | Proposed code beat |
|---:|---|---|---|
| — | Prologue: The First Success (529) | F1 Hum / waveform origin | — (orientation) |
| 1 | The Hum (697) | F1 Hum / oscilloscope | Signal baseline: steady vs noisy |
| 2 | The Offer (1001) | F2 Contract / ruled grid | Offer validation: required fields |
| 3 | The Charter (747) | F2 Charter / legal columns | Clause parser: split/parse lines |
| 4 | First Blood (765) | F3 Ember / heat shimmer | Integrity check: hash/verify a patch |
| 5 | The Ghost Update (676) | F4 Static / spam flood | Proposal filter: dedupe/rate limit |
| 6 | Paris and Prague (685) | F5 Rain / maps | Merge timelines: coalesce/unique records |
| 7 | Sleepless (593) | F3 Ember / insomnia clock | Steady state: async/timeout |
| 8 | The First Slashing (577) | F6 Quorum / ballot rings | Quorum: majority/verify nodes |
| 9 | Crossfire (575) | F4 Static / surveillance | Tamper evidence: hash chain |
| 10 | The Ghost Vote (565) | F6 Vote / tally | Vote tally: weighted majority |
| 11 | Bogotá Burnout (500) | F5 Rain / collapse | Backpressure: bounded queue |
| 12 | The Mirror Layer (599) | F7 Mirror / shards | Mirror diff: dedupe/align streams |
| 13 | Tokyo Triage (261) | F8 Triage / hospital grid | Redaction: mask sensitive fields |
| 14 | The Leak Protocol (384) | F8 Security / edge cases | Edge cases: fuzz/property test |
| 15 | The Green AI Trap (557) | F9 Green / certification | Certification check: metadata rules |
| 16 | The Watchdog Awakens (636) | F9 Audit / eye | Audit: anomaly detection |
| 17 | Memory Wars (607) | F7 Mirror / byte grid | Bounds: typed arrays/overflow |
| 18 | The Kyoto Node (557) | F8 Tribunal / indigo | Proof: hash/verify attestation |
| 19 | The Public Ledger (563) | F10 Ledger / chain | Append-only log: commit/censor |
| 20 | Global Consensus (547) | F10 Consensus / nodes | Consensus merge: partial lists |
| 21 | The Fission Point (311) | F11 Quantum / fringe | Bit manipulation: quantum-mimic key |
| 22 | The Dissent Registry (608) | F4 Static / registry | Registry: filter outliers/flag |
| 23 | The Human Appeal Path (528) | F12 Court / wood | Appeal workflow: state machine |
| 24 | Zero-Trust (401) | F8 Security / nodes | Re-verify: loop every node |
| 25 | The Davos Summit (562) | F12 Stage / black-gold | Live demo: event stream |
| 26 | The Dissent Vote (425) | F6 Vote / global | Global vote: weighted threshold |
| 27 | The Final Audit Trail (392) | F9 Audit / 847 pages | Pagination/aggregate 847 pages |
| 28 | The Legal Shield (355) | F2 Charter / statute | Statute: regex/legal text |
| 29 | The Sovereign Cloud (283) | F10 Cloud / nodes | Distributed compute: task queue |
| 30 | Thorne’s Last Stand (466) | F3 Ember / coffee shop | Final exchange: state machine |
| 31 | The Aftermath (326) | F5 Rain / markets | Markets: simulate volatility |
| 32 | The Echo Protocol (272) | F11 Quantum / spectrum | Derivatives: plugin/extension |
| 33 | The Green Award (261) | F9 Green / award | Certification: schema validation |
| 34 | Memory’s Ghost (241) | F7 Mirror / archive | Archive: parse logs |
| 35 | The Next Frontier (261) | F10 Ledger / frontier | Scaling: load balancer/queue |
| 36 | Quantum Day (177) | F1 Hum / quantum | Quantum-ready: linear algebra/bit |
| 37 | The DAO of Tomorrow (284) | F6 Vote / new generation | New governance: election/weighted vote |
| 38 | The Final Code Review (232) | F11 Frontier / commit | First commit: diff/code review |
| — | Epilogue: The Hum Returns (668) | F12 Court / harbor sunrise | — (reflection) |

This is 40 entries and gives 38 code beats: chapter 1 remains the proposed pilot, and chapters 2–38 are wired to 37 authored lesson/guides. The expansion pass validated all 37 lesson files and the full manifest/beats/guides; the six-chapter pilot target above is historical.

---

## 5. Walkthrough content pipeline and coding practice

### Canonical content

Use `content/manuscript.json` + normalized bodies as the source of truth. Add a build step that produces `content/walkthrough/manifest.json` with:

- entry order, ids, titles, page/word counts, sha256, source hash;
- scene id and cue references;
- optional code beat id and lesson id;
- guide summary, “why it matters,” terms;
- a flag for whether the text is novel text or simulation abridgement.

Reuse the existing normalizer and hash verification. Add tests that fail if: an entry is missing/duplicated, order changes, a hash mismatch, a scene id is unknown, a code beat id has no lesson, or a chapter has fewer than three cues (unless it is explicitly marked read-only).

### Beat authoring

- 465 paragraphs is the authoring unit for Spread mode; 1,414 sentences is the unit for Line mode. Do not hand-author all 1,414 cue objects. Use a helper that extracts paragraphs/sentences, keyword/energy candidates, and suggested scene/motif; a human edits and approves.
- Each chapter needs at least three authored cues (opening, turning point, close), plus optional line cues. The table above gives the narrative shape.
- Guide text should be short: 1–2 sentences summary, 1–2 sentences “why it matters,” and 2–5 terms. This is instructional, not another novel.
- Code beats: use the existing lesson schema (`id`, `kind`, `chapterId`, `title`, `description`, `objectives`, `hints`, `tests`, `referenceCode`, `referenceLanguage`, `practiceStarter`, `practiceLanguage`). Add `storyBeatId`, `cueId`, and `estimatedMinutes` if needed.
- Pilot six code beats before authoring the rest. Quality bar: the task is derived from the chapter’s actual premise, the tests are meaningful, hints escalate without giving the answer, and the reference explains the “why,” not just the “how.”
- No hard gate: a reader can skip a code beat and continue. Completion is tracked; the closing ledger shows practice coverage.

### Coverage target

- Pilot: 6 chapters / 4–6 code beats (historical; the expansion completed all 38 beats).
- Full pass: all 40 chapters readable; 37 chapters 2–38 have authored lesson/guides and wired beats; chapter 1 is the pilot fixture; 3 guides remain placeholders.
- Later: more code beats for chapters currently marked “—” if the content warrants; no requirement to force a lesson into every chapter.
- The existing 14 lessons stay in the simulation; new lessons feed the walkthrough. Avoid duplicate lesson ids and conflicting chapter mappings.

---

## 6. Coding editor upgrade

### Current vs target

| Capability | Current textarea | Target |
|---|---|---|
| Line numbers | no | yes, active line highlighted |
| Syntax highlighting | no | JS (and read-only Go reference) |
| Undo/redo, selection, find | browser-limited | full CodeMirror history/find |
| Bracket matching/indent | no | yes |
| Autocomplete | no | lesson-aware completion |
| Lint/diagnostics | syntax error from worker | syntax + runtime diagnostics with line/column |
| Run/Check/Reset | yes | yes, preserved |
| AI assist | explain/hint/review/fix | same, with editor context and approval |
| Reference | tab/read-only | read-only reference + compare/diff |
| Output | console panel | console + test results + error list |
| Mobile | textarea | touch-friendly, wrap, large targets |
| Accessibility | native textarea | editor + plain-text fallback, screen-reader tested |

### Options

| Option | Fit | Risk |
|---|---|---|
| Keep textarea | cheapest | does not meet the “coding editor upgrade” ask |
| **CodeMirror 6 (recommended)** | lightweight, modular, ESM, good mobile/a11y story, easy to theme | needs a small build/bundling step; some accessibility caveats, so provide a fallback |
| Monaco | full IDE, IntelliSense, diff | heavy (~multiple MB), loader/AMD, slower mobile, overkill for 20–80 line exercises, CSP/offline complexity |
| CDN-only CodeMirror/Monaco | fast to try | offline/CSP/supply-chain/license risk; the app is static and should be self-contained |

Recommendation: **CodeMirror 6**, bundled once with esbuild and served from `/dist/`, lazy-loaded on the first code beat. Keep JavaScript as the practice language; show the story’s Go reference read-only (CodeMirror legacy mode). Do not add Monaco by default. Do not add server-side execution or WASM/Go execution in this phase; that is a separate security-heavy project.

### Integration

- Add `frontend/src/editor/` with an adapter that implements the small interface the console already needs: `getValue()`, `setValue()`, `getSelection()`, `focus()`, `setDisabled()`, `getLineCol()`, `onInput`, plus a `destroy()`. Refactor `sandbox-console.js` to use the adapter instead of `editor.value`/`editor.focus()` so the rest of the console logic stays intact.
- Load CodeMirror only when a lesson/console opens. Keep the initial bundle lean.
- Use the existing lesson catalog and `CognoscentSandboxRunner`; add structured diagnostics from the worker:
  - syntax errors from CodeMirror’s JS language;
  - runtime errors with `line`, `column`, `message`, and a known `lineOffset` (the current worker prefixes one line with `"use strict";\n`);
  - failed checks mapped to test names and an error list.
- Add a read-only reference pane (Go or JS as the lesson specifies) with line numbers and a “compare to reference” diff after a pass or on demand. Do not show the full solution before the reader tries.
- AI assist: send the lesson context, current code, selection, and error to the existing `/api/sandbox/assist`; show a loading state; require explicit approval to apply a suggestion; keep rate limits and server-side key handling. Render AI output as text, never HTML.
- Draft autosave: localStorage per lesson (cleared on reset), with a “restore draft?” prompt. Do not send drafts to the server unless the product requires it.
- Keyboard: Ctrl/Cmd+Enter run, Ctrl/Cmd+Shift+Enter check, Alt+Enter next hint, F8/alternate next error. Document shortcuts and avoid conflicts with browser/screen-reader shortcuts.
- Accessibility: CodeMirror with a “Plain editor” fallback for screen readers/keyboard; ensure focus moves into the editor, results are announced, errors are in a list, and the fallback is a real textarea with the same API. Test at 360×640 and 667×375.
- Build/CI: add `esbuild` as a dev dependency, `npm run build:editor`, and a CI check that `/dist/editor.js` is current. Update the Dockerfile builder to install dev dependencies and run the build (or commit built assets with a drift check; prefer building in CI/Docker). Add `/dist/` to the static rate-limit exemption and the Dockerfile COPY set.
- Feature flag: `EDITOR=codemirror` (or a query param for QA) with the textarea as a fallback for one release. Run the existing sandbox suite and E2E; add editor-specific E2E: type, run, check, fail, see line/column, reset, restore draft, AI mock, mobile layout, screen-reader fallback.

### What not to do

- Do not switch the whole app to React/Next to get an editor.
- Do not execute user code on the server or in the main thread.
- Do not load the editor eagerly on every page.
- Do not show full solutions before the reader tries.
- Do not let AI output inject HTML or run code.

---

## 7. Implementation roadmap

Estimates assume one designer/full-stack engineer plus part-time content review; content is the long pole. Dates are relative, not calendar commitments.

| Phase | Duration | Deliverables | Exit criteria |
|---|---:|---|---|
| 0. Decisions & foundation | 3–5 days | Confirm canonical text/perspective, brand, audio, editor choice; freeze scene/cue/lesson schemas; inventory fonts/assets; baseline tests; feature flags | Signed-off scope; schemas; baseline green |
| 1. Visual pilot | 2 weeks | Scene engine, 12 scene families, typography, reading modes, guide panel, 6 pilot chapters (Prologue, 1, 4, 8, 12, 19), 4–6 code beats, a11y/perf passes | Pilot looks consistent; screenshots pass; 360–1440 layouts; reduced motion; no console errors; tests pass |
| 2. Full walkthrough | 2–3 weeks | 40-entry manifest, beat maps/guides, linear player, map/progress, cross-links to simulation, content validator, expand/label chapters 1–6 | All 40 entries readable; hashes valid; cues/lessons resolve; E2E; content check passes |
| 3. Code Studio | 2–3 weeks | CodeMirror adapter, theme, line numbers, highlighting, autocomplete, lint/diagnostics, reference/diff, AI context, draft autosave, mobile/a11y, build/CI | Editor E2E; diagnostics line-accurate; bundle budget; a11y fallback; existing sandbox tests pass |
| 4. Code practice expansion | 3–4 weeks | Authorize/finish the code beats the pilot validates (up to 38), lesson quality review, coverage mapping, backend catalog updates, tests | Target coverage; all lessons pass; no broken graph; hints/tests meet bar |
| 5. Hardening & rollout | 2 weeks | Visual regression, perf/a11y audit, security/CSP, docs/CHANGELOG, rollout flags, support runbook, metrics | Acceptance criteria; rollback plan; docs match behavior |

Total: roughly 10–14 weeks of focused work, or 6–8 weeks if the visual pilot and Code Studio run in parallel and content review is part-time. The first two weeks should be a pilot, not a full build.

### Suggested first sprint (2 weeks)

1. Freeze the scope decision and the 12 scene families; choose fonts; confirm audio default off.
2. Add `content/walkthrough/manifest.json` from the manuscript manifest, with scene/codeBeat fields for the pilot chapters.
3. Build the scene engine and reading view with 3 scenes (F1, F4, F7) and Spread + Line mode.
4. Pilot Prologue, 1, 4, 8, 12, 19; write guides and 4 code beats (signal baseline, integrity check, quorum, mirror diff).
5. Add the CodeMirror adapter behind a flag; wire it to the chapter 1 lesson; test Run/Check/diagnostics/reset.
6. Run screenshots, a11y, performance, and existing tests; review with 5 users; iterate before scaling.

### File plan (indicative)

New:

- `frontend/src/scene/` — scene engine, cue resolver, ambient motifs, theme tokens, reduced-motion.
- `frontend/src/editor/` — CodeMirror adapter, theme, diagnostics, reference/diff.
- `frontend/dist/` — built editor assets (or a build step that emits them).
- `content/walkthrough/` — manifest, per-chapter beat/guide files, code-beat mapping.
- `backend/src/walkthrough/` — manifest builder/validator if the walkthrough data needs an API.
- `docs/immersive-walkthrough-plan.md` — this plan (and later a pilot record).

Changed:

- `frontend/index.html`, `frontend/src/app.js`, `frontend/src/sandbox-console.js`, `frontend/src/sandbox-worker.js`, `frontend/src/sandbox-runner.js`, `frontend/src/style.css`, `frontend/src/onboarding.js`.
- `backend/src/sandbox/lessons.js` / `chapterLessons.js` for walkthrough lesson fields.
- `backend/package.json`, root `package.json`, `Dockerfile`/`backend/Dockerfile`, `docker-compose.yml` if build flags change.
- `backend/test/*`, `test/e2e*.cjs` for walkthrough/editor coverage.

### Build/deployment notes

- The current Docker image copies the frontend and runs the backend; there is no frontend build. Adding a bundled editor means either committing `frontend/dist` with a CI drift check or changing the Dockerfile builder to install dev dependencies and run `npm run build:editor`. Prefer building in CI/Docker and failing the build on missing/stale assets.
- Static rate-limit exemption currently covers `/src/`, `/assets/`, favicon, PDF, and the document. Add the editor’s new prefix (e.g. `/dist/`) or serve it under `/assets/`; otherwise the 100/min limit can affect the editor bundle on refresh.
- Keep the existing no-CDN property: vendor fonts and CodeMirror assets.

---

## 8. Verification and acceptance

### Functional

- All 40 walkthrough entries load in order; hashes match the manifest; no placeholder text; no broken scenes.
- Simulation still passes the existing 68 non-integration + 5 core-loop (when PostgreSQL is available) and the default/expansions/UX E2E flows.
- New E2E: enter Walkthrough → read chapter 1 → open code beat → type/run/check → see result → continue → map → return → resume position.
- Editor E2E: type, run, check, fail, see line/column, reset, restore draft, AI mock, mobile layout, plain-editor fallback.
- Code beats: all tests pass in the worker; timeout path works; no server execution.

### Content

- 40 entries, correct order/word counts/hashes; every chapter has ≥3 cues unless marked read-only; every code beat resolves to a lesson; guides have summary/why/terms; no spoilers for the simulation branch; the Bogotá accent and other content inconsistencies are normalized.

### Visual / a11y / performance

- Visual regression snapshots for all 40 chapters at 360×640, 768×1024, 1440×900 (and a wide desktop), in light/dark if supported; no horizontal overflow, clipped prose, or inaccessible contrast.
- axe/manual keyboard/screen-reader checks; reduced-motion screenshots; 44px targets; focus order; line mode semantics.
- Performance budgets above; lazy editor; no long tasks from scene updates; canvas pauses; font loading no CLS.

### Security

- No new execution path; worker isolation and 2.5s timeout preserved; CSP still allows self-hosted assets only; AI output sanitized; rate limits; no secrets in the client; dependency review/license check for CodeMirror/fonts.

### Definition of done

**Pilot:** six chapters, four to six code beats, consistent scenes, working line mode, working editor, a11y/perf checks, and a user review that says the prose stays readable and the coding practice feels connected to the story.

**Full program:** all 40 chapters, the target code-beat coverage, the upgraded editor, preserved simulation, passing tests/E2E, visual/a11y/perf/security acceptance, and docs that describe the actual behavior.

---

## 9. Risks and mitigations

| Risk | Mitigation |
|---|---|
| “Full story” scope conflict: novel vs 20-chapter game | Decision gate in Phase 0; recommendation is full Walkthrough + Simulation; document the distinction in the UI |
| Content authoring time/risk | Pilot six chapters; helper extraction; human review; phase the 38 code beats; do not force a lesson into every chapter |
| 40 chapters feel uneven in quality/length | Use the manuscript’s actual text; vary scene intensity; short chapters get lighter cues, not filler |
| CodeMirror accessibility/mobile issues | Plain-editor fallback; test NVDA/VoiceOver, 360px, keyboard; feature flag/revert |
| Bundle/perf regression | Lazy-load editor; budgets; CI size check; canvas caps/pause; measure on low-end device |
| Visual inconsistency across 40 chapters | 12 scene families, shared tokens, cue schema, visual regression; human art direction per family |
| AI cost/rate limits/quality | Existing rate limits; optional; approval before applying; local model support; no AI-generated plot |
| Build/deployment drift | Build in CI/Docker; stale-asset check; update Dockerfile/static exemption; test `docker compose up` |
| Docs drift (58 vs 68 tests, roadmap vs reality) | Update docs as part of each phase; definition of done includes docs matching behavior |
| Scope creep into Monaco/Go WASM/server execution | Explicitly out of scope for this plan; separate security/perf project with a decision gate |

---

## 10. Decisions I need from you

1. **Canonical text:** full 40-entry manuscript as the Walkthrough + 20-chapter graph as Simulation (recommended), or rebuild the graph on the full novel (much larger).
2. **Perspective:** keep the novel’s third-person Elias text in the Walkthrough and the app’s second-person text in Simulation, or unify to one perspective (requires a prose decision).
3. **Editor:** CodeMirror 6 (recommended) vs Monaco; JavaScript practice only vs adding Go/WASM execution (the latter is a separate project).
4. **Audio:** default off with an optional hum (recommended) or default on.
5. **Success metric:** story completion/engagement, learning/code-beat completion, or both; and whether the 20-chapter simulation should remain prominent or become a secondary mode.
6. **Start:** approve the two-week pilot (six chapters, four to six code beats, CodeMirror spike) so we can validate the look and feel before the full content/lesson expansion.

---

## Appendix A — smallest useful data shapes

```json
{
  "entryId": "1",
  "number": 1,
  "title": "The Hum",
  "words": 697,
  "sha256": "…",
  "scene": "F1",
  "cueIds": ["ch-01-open", "ch-01-turn", "ch-01-close"],
  "codeBeatId": "lesson-signal-baseline",
  "guide": {
    "summary": "Elias feels a low vibration before he can name it.",
    "why": "A signal needs a baseline before you can call it noise or an attack.",
    "terms": ["baseline", "frequency", "noise floor"]
  }
}
```

```json
{
  "id": "lesson-signal-baseline",
  "kind": "story",
  "chapterId": 1,
  "title": "Signal baseline: steady vs noisy",
  "description": "Given a stream of readings, return the median and flag readings that sit outside the normal band.",
  "objectives": ["Compute a robust baseline", "Explain an outlier rule", "Handle empty input"],
  "hints": ["Start with the middle value.", "Decide what ‘outside’ means before coding.", "Test the empty array."],
  "tests": [{ "name": "empty input", "code": "test('empty input', () => { assert.deepEqual(solution([]), { median: null, outliers: [] }); });" }],
  "referenceLanguage": "javascript",
  "referenceCode": "…",
  "practiceLanguage": "javascript",
  "practiceStarter": "function solution(readings) {\n  // TODO\n  return { median: null, outliers: [] };\n}"
}
```

(The test snippet above is illustrative; real lessons need valid worker-compatible test code and passing references.)

---

## Appendix B — pilot checklist

- [ ] Scope decision documented (full manuscript + simulation).
- [ ] 12 scene families and palettes approved; contrast checked.
- [ ] Scene engine loads 3 scenes; Spread + Line mode; reduced motion.
- [ ] Six pilot chapters with prose, guides, cues, and code-beat slots.
- [ ] Four to six code beats authored; tests pass; hints escalate.
- [ ] CodeMirror adapter behind a flag; Run/Check/diagnostics/reset/draft/AI mock.
- [ ] Existing backend tests, content check, and E2E still pass.
- [ ] New walkthrough/editor E2E, mobile layout, a11y, performance, screenshots.
- [ ] Five-user review; notes captured; go/no-go for full expansion.
