# Code Studio editor spike — CodeMirror 6

Standalone spike for de-risking the coding-editor upgrade in
`docs/immersive-walkthrough-plan.md` (§6, “Coding editor upgrade”). It is **not**
integrated into `frontend/`, `backend/`, or any app file. This directory is the
only thing this spike touches.

Status: working spike. **27/27** E2E checks, **10/10** mapper unit tests, no page
or console errors. Eager editor bundle: **164,205 B gzip** (JS) + **2,007 B
gzip** (CSS); worker: **2,986 B gzip** on first run.

## Quick start

```bash
cd artifacts/editor-spike
npm install           # private package.json: CodeMirror 6 packages + esbuild
npm run build         # esbuild -> dist/editor.js, dist/editor.css, dist/worker.js, dist/lazy/*
npm run test:mapper   # Node unit tests for the runner line mapping
npm run serve         # http://127.0.0.1:4173
npm run e2e           # Playwright: 27 checks, writes e2e-report.json + screenshots/
```

Playwright is reused from the repo root (`node_modules/playwright` 1.65.2) rather
than duplicated. If browsers are missing:
`npx playwright install chromium`.

The spike has its own `package.json` / `package-lock.json`; it does not modify
the root or backend manifests or lockfiles.

## What this de-risks

- CodeMirror 6 is usable as a lesson editor in this stack: JS mode, line
  numbers, active line, bracket matching, autocomplete, lint, run/check/reset.
- A worker runner can mirror `frontend/src/sandbox-worker.js`: no DOM/network,
  captured console, `assert.deepEqual`, 2.5 s hard timeout by terminating the
  worker, structured results.
- Runtime error line/column can be exact despite the `new Function` wrapper —
  **provided the offset is measured instead of assumed** (see below).
- Check failure reporting (test name, expected, actual), timeout recovery, draft
  restore/reset, and a real textarea fallback all work end to end.
- 360×640 has no horizontal overflow; the editor, controls, and Check work.

## Files

```
artifacts/editor-spike/
  index.html              spike shell: editor, read-only reference, output/console, toolbar
  package.json            private manifest (CM6 packages + esbuild dev dependency)
  package-lock.json       spike lockfile (does not touch the root lockfile)
  src/main.js             CodeMirror setup, UI, draft, fallback, keyboard, diagnostics
  src/worker.js           sandbox worker (modeled on frontend/src/sandbox-worker.js)
  src/runner.js           main-thread 2.5 s timeout, worker terminate/replace, protocol
  src/position-map.js     pure generated-line -> editor-line mapping + offset detection helpers
  src/lesson.js           signal-baseline lesson: starter, reference, 3 tests, hints
  src/style.css           spike visual layout (desktop / tablet / mobile, reduced motion)
  src/lazy.js             dynamic-import entry used only for the lazy size measurement
  test/mapper.test.js     10 unit tests for position mapping
  scripts/build.mjs       esbuild builds + raw/gzip report (dist/bundle-report.json)
  scripts/serve.mjs       dependency-free static server (correct JS/CSS MIME, no cache)
  scripts/e2e.mjs         Playwright E2E (27 checks) + screenshots + e2e-report.json
  dist/                   built assets committed for the spike (editor.js/css, worker.js, lazy/)
  screenshots/            desktop-editor.png, desktop-error.png, mobile-360x640.png
  e2e-report.json         machine-readable E2E results
```

## Lesson

`src/lesson.js` — “Signal baseline: steady vs noisy” (walkthrough chapter 1):

- `solution(readings)` returns `{ median, outliers }`, where outliers are readings
  more than `2 * median` away from the median; empty input returns nulls.
- Starter: a working implementation with the outlier logic removed (so Check
  fails until the reader fixes it).
- Reference: same contract, commented for reading.
- Tests: `empty input`, `odd count`, `outliers flagged`.

The starter is intentionally valid JavaScript (no syntax error) so the first
Check failure is a test assertion, not a parse error.

## Runner and execution model

`src/worker.js` follows `frontend/src/sandbox-worker.js`:

- Same blocked globals: `fetch`, `XMLHttpRequest`, `WebSocket`, `EventSource`,
  `importScripts`, storage, `postMessage`, `close` (plus `navigator.sendBeacon`).
- Captured `console` with the same value formatting/truncation limits.
- Same `assert` surface (`equal`, `notEqual`, `deepEqual`, `ok`, `throws`) and
  `deepEqual` implementation.
- Same `new Function` runner with the same parameter list and
  `"use strict";\n${code}\n;return ...` body.
- Structured result: `{id, ok, mode, timedOut, logs, stdout, stderr,
  testResults[], passed, result, durationMs, lineOffset, linesBeforeUserCode,
  error: {name, message, line, column, inUserCode, reason, source, stack}}`.

`src/runner.js` owns the hard timeout on the main thread: a 2,500 ms timer
terminates the worker (a worker blocked in a loop cannot be interrupted from
inside) and replaces it on the next run. A timeout returns
`timedOut: true` and a structured error with `reason: 'timeout'` and no line.

### The line-offset finding (important)

The plan says runtime line numbers need a one-line offset for the
`"use strict";\n` prefix. With the app’s actual runner construction that is
not correct. `new Function(params..., body)` generates:

```
1: function anonymous(console,setTimeout,...,TextDecoder
2: ) {
3: "use strict";
4: <user line 1>
```

so with the app’s 37 parameters and the strict line, **user line 1 is generated
line 4** (three lines before user code), not line 2. Hardcoding 1 or 2 shifts
every runtime diagnostic by 2–3 lines.

The worker therefore detects the offset at startup:

1. Build a probe function with the same parameter list and a body of
   `"use strict";\nthrow new Error("__offset_probe__");\n`.
2. Read `Function.prototype.toString()` and find the probe line — that is the
   generated line of user line 1.
3. Use it as `lineOffset` in `mapPosition(generatedLine, column, code, offset)`.

Verified in Chromium: a `notDefined` on editor line 4, column 14 reports
`line 4, column 14` (not 5/6). The mapper is pure and unit-tested (10 tests),
including the real construction, parameters/prefix lines, positions after the
trailing `;return ...`, and unmapped stacks.

### Syntax errors are different

Chromium’s `SyntaxError` from `new Function` exposes no `lineNumber`/
`columnNumber`, and the stack position can point past the bad token (observed
`5:5` for an error on line 2 with a one-parameter construction). The spike:

- takes **runtime** positions from the worker stack (exact, offset-adjusted);
- takes **syntax** positions from the editor’s Lezer parse (first error node)
  and labels them `source: 'editor-parser'` in the result/UI.

Verified: `const = 3;` on editor line 2 reports line 2, column 9, with the
parser note. If the app changes the runner construction, the worker re-detects
the offset; if the editor parser changes, the syntax position follows it.

## Features implemented

- CodeMirror 6 JavaScript mode (`@codemirror/lang-javascript`), line numbers,
  active line + active-line gutter, bracket matching, undo/history, select all,
  indent-with-tab.
- Autocomplete via the language source (typing-activated). Note: overriding it
  with only `scopeCompletionSource()` produced no completions in this build;
  the spike uses `javascript()`’s own source.
- Lint via `@codemirror/lint` + `lintGutter`, with diagnostics derived from the
  Lezer tree (no extra lint rules). This build’s lint source receives the
  **EditorView**, not the EditorState — `src/main.js` normalizes both.
- Run / Check / Reset; Ctrl/Cmd+Enter runs, Ctrl/Cmd+Shift+Enter checks.
- Read-only reference pane (second CodeMirror instance, `contenteditable="false"`,
  line numbers, hidden/re-shown from the toolbar).
- Draft autosave to `localStorage` per lesson (500 ms debounce), restore on
  load with a “Draft restored from …” status, Reset clears the draft and
  restores the starter.
- Plain-textarea fallback toggle: real `<textarea>`, same value in both modes,
  executes through the same worker, and edits sync back into CodeMirror.
- Mobile layout: single column, bounded editor height, 44px+ toolbar targets,
  no horizontal overflow at 360px; wrap toggle (on by default under 700px).
- Output: status with severity, error card with line/column and mapping note
  (plus a collapsible stack), test list with PASS/FAIL and expected/actual,
  console stdout/stderr, draft status.
- `aria-live` status/results, labels for the textarea and toolbar, focus moved
  into the editor when toggling modes, `prefers-reduced-motion` CSS.

## E2E (27 checks, all passing)

`npm run e2e` serves the spike, drives real keyboard input into CodeMirror, and
checks:

1. line numbers, active line, read-only reference, QA API mounted;
2. autocomplete lists a scoped variable (`alpha` after typing `al`);
3. bracket matching marks both brackets when the cursor is beside an opening one;
4. syntax lint reports a diagnostic (`const = 3;`);
5. Run executes and captures `console.log` output;
6. Check passes 3/3 with the correct solution;
7. Check fail reports exactly one failing test with `expected:`/`actual:`;
8. runtime error maps to the exact editor line/column and is not off by one;
9. syntax error line comes from the editor parser;
10. an infinite loop is terminated by the 2.5 s hard limit and the UI recovers;
11. draft autosaves and restores after reload;
12. Reset restores the starter and clears the draft;
13. fallback shows a real textarea, hides CodeMirror, executes correctly, and
    syncs back on toggle;
14. mobile 360×640: no horizontal overflow, editor visible, Check passes.

Last run: `27/27 checks passed`, `pageErrors: []`, `consoleErrors: []`
(`e2e-report.json`). Screenshots:

- `screenshots/desktop-editor.png` (1440×900, passing Check state)
- `screenshots/desktop-error.png` (1440×900, runtime error card at 4:14)
- `screenshots/mobile-360x640.png` (360×640, editor open)

Screenshots were captured and verified by DOM geometry and pixel variance; a
visual review was not possible in this environment (vision credits exhausted),
so treat them as captured artifacts for the next reviewer, not a signed-off
visual check.

## Bundle sizes and lazy loading

Measured with esbuild (minified, ESM, target es2022) and zlib gzip level 9.
`dist/bundle-report.json` has the machine-readable version.

| Artifact | Raw bytes | gzip |
|---|---:|---:|
| `dist/editor.js` (eager app bundle) | 488,774 | 164,205 |
| `dist/editor.css` | 6,323 | 2,007 |
| **Eager initial total** | **495,097** | **166,212** |
| `dist/worker.js` (fetched on first Run) | 7,762 | 2,986 |
| Lazy loader `lazy.js` | 147 | 151 |
| Lazy CodeMirror chunk | 488,774 | 164,205 |
| Lazy CSS (per emitted file) | 6,323 | 2,007 |
| **Lazy total as emitted** | **501,567** | **168,370** |

Notes:

- The lazy build’s JS chunk is the same 164,205 B gzip as the eager bundle;
  lazy-loading **delays** the cost to the first code beat but does not reduce
  total bytes. The plan’s budgets (<250 KB gz initial, <300 KB gz editor) are
  met by this spike, but the spike is a single bundle with the worker separate.
- esbuild’s split build emits the CSS twice (`lazy.css` and
  `chunks/main-*.css`, identical). Dedupe at the app level or configure CSS
  output; the JS payload is the number that matters.
- The reference pane is a second CodeMirror instance but shares the same bundle,
  so it adds runtime memory, not bundle bytes.
- For the app: load the editor chunk on first code beat, keep `worker.js` as a
  separate same-origin script (or inline it), and add `/dist/` to the static
  rate-limit exemption and the Docker COPY set. Build in CI/Docker and fail on
  stale `dist/`, per the plan.

## Adapter design for `sandbox-console.js`

The console already owns the workflow (Run/Check/Reset, output, AI assist,
drafts). Keep that logic and swap the input surface behind a small adapter.

Suggested interface (mirrors the plan’s adapter list):

```js
export function createEditorAdapter(host, {lesson, onInput}) {
  const view = mount(host, {lesson}); // spike's mount()
  return {
    getValue: () => view.getValue(),
    setValue: (code) => view.setValue(code),
    getSelection: () => view.state.selection.main,
    focus: () => view.focus(),
    setDisabled: (disabled) => view.setDisabled(disabled),
    getLineCol: (pos = view.state.selection.main.head) => {
      const line = view.state.doc.lineAt(pos);
      return {line: line.number, column: pos - line.from + 1};
    },
    onInput,
    destroy: () => view.destroy()
  };
}
```

Integration notes:

1. Replace `editor.value` / `editor.focus()` usages in `sandbox-console.js` with
   adapter calls; keep Run/Check/Reset, the console panel, AI assist, and the
   draft key. `sandbox-console.js` currently treats the editor as a textarea;
   the adapter should present the same `getValue/setValue/focus` shape.
2. Reuse the worker protocol from `src/runner.js`: `{id, code, mode, tests}` →
   structured result; enforce 2.5 s on the main thread and terminate/replace.
3. Diagnostics: worker runtime errors already carry `line/column/inUserCode`;
   syntax diagnostics come from the editor parser. Merge them into the console
   error list and, in the app, into the lint gutter (the spike uses syntax-only
   gutter lint because this lint build’s `forceLinting` path threw
   `n.field is not a function`; runtime errors are fully surfaced in the card).
4. Reference pane: render `lesson.referenceCode` read-only; add a compare/diff
   after a pass or on demand later. Do not show the full solution before the
   reader tries (the spike shows the reference pane, gated by the toolbar, but
   the app should keep the same “read-only, on demand” rule).
5. Drafts: per-lesson localStorage key, clear on Reset, restore prompt/status;
   do not send drafts to the server unless the product requires it.
6. Feature flag: `EDITOR=codemirror` (or `?editor=codemirror` for QA) with the
   textarea fallback for one release. Run the existing sandbox suite and E2E,
   then editor-specific E2E: type/run/check/fail/line-column/reset/draft/AI
   mock/mobile/fallback (the spike covers all but the AI mock).
7. Build/CI: add `esbuild` as a dev dependency, `build:editor`, a CI drift
   check that `/dist/editor.js` is current, update the Dockerfile builder to
   install dev dependencies and run the build (or commit built assets with the
   drift check), add `/dist/` to the static rate-limit exemption and COPY set.
   Keep the no-CDN property.
8. AI assist: send lesson context, current code, selection, and the structured
   error to `/api/sandbox/assist`; show loading; require explicit approval to
   apply; render text only (never HTML); keep server-side keys/rate limits.
   Not implemented in this spike.
9. Keyboard: document Ctrl/Cmd+Enter, Ctrl/Cmd+Shift+Enter, Alt+Enter hints,
   F8 next error; avoid screen-reader/browser conflicts. The spike implements
   the first two.
10. Tests: existing sandbox suite + new editor E2E; 360×640 and 667×375; NVDA/
    VoiceOver fallback check; axe/contrast pass; reduced motion.

## Accessibility caveats (known)

- CodeMirror is a contenteditable surface, not a native textarea. Screen-reader
  behavior (NVDA/VoiceOver) varies by version/browser; the spike provides a real
  textarea fallback, but **the fallback has not been screened with a screen
  reader in this environment**. Treat the fallback as the SR/keyboard path and
  test it before rollout.
- Results are in an `aria-live="polite"` region; after Run/Check focus stays in
  the editor. There is no focus move to the error card or test list. Consider
  focusing the first error or announcing a concise summary in the app.
- The lint gutter is visual only; syntax diagnostics are also available via the
  error card after Run. The gutter itself is not a screen-reader list.
- The reference pane is read-only (`contenteditable="false"`) but is not given
  an explicit `aria-label`/read-only announcement beyond its heading; label it
  in the app.
- Contrast is not formally audited here (dark near-black/mint theme). Run axe
  and a contrast pass; do not rely on color alone for PASS/FAIL (the test list
  also has text marks).
- Mobile targets are ≥44px in the toolbar; the fallback textarea has
  `wrap="off"`, so long lines scroll horizontally — consider soft wrap in the
  app. The spike’s mobile editor uses CodeMirror wrapping.
- Reduced motion is handled in CSS (no transitions/animation); CodeMirror
  itself has no meaningful motion here. No reduced-motion screenshot was taken.

## What still needs app integration (not done here)

- Replace the textarea in `frontend/src/sandbox-console.js` via the adapter;
  remove `editor.value`/`editor.focus` assumptions and keep the console logic.
- Wire the real lesson catalog (`lesson-signal-baseline` is a spike fixture) and
  the existing `CognoscentSandboxRunner`/lesson schema, including Go reference
  lessons read-only (this spike is JS-only).
- Serve `/dist/` (or `/assets/editor/`) from the app, add it to the static
  rate-limit exemption, and update the Dockerfile COPY/build step. Decide
  commit-vs-CI build and add a drift check.
- Lazy-load on first code beat; keep the initial bundle under the plan budget;
  measure on a mid-tier mobile device (the spike’s sizes are desktop-build
  numbers, not device measurements).
- AI assist integration, reference diff, hints UI, shortcuts cheatsheet, and
  the objectives/hints panel (lesson data exists but the spike does not render
  all of it).
- Automated a11y (axe), manual NVDA/VoiceOver, 667×375 and reduced-motion
  passes, performance budgets (LCP/INP/CLS), and a CI bundle-size gate.
- License/permission audit for CodeMirror/esbuild and any vendored assets; the
  spike adds no server-side execution.

## Environment findings and library quirks (this sandbox)

- `@codemirror/core` returns **404** from the configured registry, while
  `@codemirror/state`, `/view`, `/commands`, `/language`, `/lint`,
  `/autocomplete`, `/lang-javascript`, and `esbuild` install normally. The
  packages here carry the API (`EditorState`, `EditorView`, `Compartment`, etc.)
  and no dependency needs `@codemirror/core`. Pin exact versions in the app and
  verify with a lockfile; if the app’s registry does expose `core`, this spike
  still does not import it.
- This `@codemirror/lint` build invokes the linter source with the **EditorView**,
  not the EditorState. `src/main.js` normalizes (`input?.state ?? input`).
  `forceLinting` is a function taking a view, but calling it in this build throws
  `n.field is not a function`; the spike therefore does not use it and relies on
  syntax lint (automatic on changes) plus the error card for runtime errors.
- `completionStatus(view)` throws in this build; it is not used. Autocomplete
  works with the language source; an `override` containing only
  `scopeCompletionSource()` yielded no completions.
- Playwright browsers were downloaded to `~/.cache/ms-playwright` (~325 MB) to
  run the E2E.
- The root `package.json` shows a modification (`test:frontend`) that is **not**
  from this spike; do not revert it. This spike only writes under
  `artifacts/editor-spike/`.

## Verified vs unverified

Verified by real execution:

- 10/10 mapper unit tests, including the real `new Function` construction and
  the detected offset.
- 27/27 E2E checks with zero page/console errors, including runtime 4:14,
  syntax 2:9, timeout termination + recovery, draft restore, fallback sync, and
  mobile 360×640.
- Bundle sizes above, measured from the actual `dist/` output.
- Screenshot dimensions and non-blank pixel variance; desktop panes share one
  grid row (742px) and the mobile editor is bounded (335px at 640px tall).

Not verified / not done:

- Visual review of the screenshots (vision credits exhausted); geometry and
  pixel checks only.
- Screen-reader testing, axe/contrast audit, 667×375, reduced-motion screenshot.
- Performance measurement (LCP/INP/CLS) on a low-end device; bundle sizes are
  build metrics, not field metrics.
- AI assist, diff/compare, hints UI, app integration, CI/Docker wiring, license
  audit, and any app file changes.

## License

CodeMirror 6 packages and esbuild are MIT (see their `node_modules` licenses).
The spike code is provided for evaluation with the project; it adds no
server-side execution and no network access from the sandbox worker.
