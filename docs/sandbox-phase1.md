# Sandbox — Phase 1 (browser-only JavaScript lab)

**Status:** shipped in the current demo. **Scope:** Chapter 1 FramePool story lesson plus the top-level Sandbox tab. This document is the implementation companion to the README.

> **Relationship to the Wave 2 decision record:** Phase 1 is intentionally browser-only JavaScript in a Web Worker. It does not execute Go, does not compile the Go reference, and never executes code on the server. `docs/wave2-sandbox-architecture.md` remains the historical decision record for why a general remote/WASM sandbox was not built; this document describes the shipped Phase 1 design, security model, tests, and Phase 2 backlog.

---

## 1. What shipped

- **Story lesson:** chapter 1's `code_snippet` interactive element becomes a lesson console with the canonical Go reference, a JavaScript practice editor, Run/Reset/Check, an output/diagnostics console, and Elias assist (Explain / Hint / Review / Fix). The lesson starts on the Reference tab in Story and on the Practice tab in the Sandbox.
- **Sandbox tab:** a new primary nav item (`Story | Manuscript | Training | Sandbox`) with a lesson catalog, a blank lab, the same console, and per-lesson check status. The catalog is the same backend module the assist endpoint validates against.
- **Execution:** a dedicated Web Worker runs JavaScript only. The main thread owns a 2500 ms hard timeout and terminates the worker. The worker has no DOM, parent, network, or storage access; `fetch`, XHR, WebSocket, EventSource, `importScripts`, `localStorage`, `sessionStorage`, `indexedDB`, `caches`, `postMessage`, `close`, and `navigator.sendBeacon` are blocked/overridden.
- **AI:** `POST /api/sandbox/assist` is session-authenticated and rate-limited. It reads code text, builds a scoped Elias/Aegis Core prompt, calls an OpenAI-compatible chat-completions endpoint, and returns text. It never executes code. It returns a structured `503 AI_NOT_CONFIGURED` when the env is absent.
- **Catalog:** `GET /api/sandbox/lessons` returns the shared catalog. Phase 1 seeds `chapter1_framepool` (story, Go reference, JavaScript practice, 3 checks), `ring_buffer` (free, 3 checks), and `blank_lab` (free, no reference, no checks).
- **Persistence:** per-browser localStorage metadata for the last selected lesson and the last check result per lesson. It does not block story progression and is not server-side in Phase 1.
- **Tests:** `backend/test/sandbox.test.js` adds 8 tests (catalog, validation, unknown lesson, unconfigured AI, upstream request/prompt, per-user rate limit, blank-lab empty reference, upstream failure). The full backend suite is 30 tests.

---

## 2. Architecture

```text
Browser
  app.js
    ├── renderChapter() ──► CognoscentSandboxConsole (chapter 1 lesson)
    └── view-sandbox  ────► CognoscentSandboxView ──► CognoscentSandboxConsole
                                      │
                                      ├── CognoscentSandboxRunner ──► sandbox-worker.js (Web Worker)
                                      │                              • run: compile + execute, capture console
                                      │                              • check: compile once, run test harness
                                      │
                                      └── POST /api/sandbox/assist
                                                 │
                                                 Fastify (session auth, body limit)
                                                   │
                                                   backend/src/sandbox/assist.js
                                                     • validate lesson/mode/sizes
                                                     • build scoped Elias prompt
                                                     • call OpenAI-compatible /chat/completions
                                                   │
                                                     upstream model

  GET /api/sandbox/lessons ──► backend/src/sandbox/lessons.js
                                • chapter1Lesson (story)
                                • narrative interactive lesson projections
                                • free labs (ring_buffer, blank_lab)
```

### File map

| Path | Responsibility |
|---|---|
| `backend/src/sandbox/lessons.js` | Shared catalog normalization and assembly; `buildLessonCatalog`, `getLessonById`, `normalizeLesson` |
| `backend/src/sandbox/chapter1Lesson.js` | Canonical FramePool lesson: Go reference, JavaScript starter, three checks, hints |
| `backend/src/sandbox/assist.js` | Assist validation, prompt construction, OpenAI-compatible call, per-user rate limit, metadata logging |
| `backend/src/narrativeData.js` | Chapter 1 interactive element with `id`, `lessonId`, and the embedded lesson |
| `backend/src/server_fastify.js` | `GET /api/sandbox/lessons`, authenticated `POST /api/sandbox/assist`, 32 KB body limit, error handler that surfaces actionable 502/503/504 |
| `frontend/src/sandbox-worker.js` | Isolated worker: console capture, blocked globals, formatting, test harness |
| `frontend/src/sandbox-runner.js` | Creates/terminates a worker per run, enforces the client-side hard timeout |
| `frontend/src/sandbox-console.js` | Lesson UI: tabs, editor, Run/Reset/Check/Ask AI, output, AI panel, suggested-code extraction |
| `frontend/src/sandbox-view.js` | Sandbox catalog/workspace, lesson selection, local progress rendering |
| `frontend/src/app.js` | View wiring, lesson lookup, AI call, local progress persistence, fallback for unavailable catalog |
| `frontend/index.html` | Four-item nav, Sandbox panel, deferred scripts |
| `frontend/src/style.css` | Lab console, catalog, responsive/mobile stacking, reduced-motion support |
| `backend/test/sandbox.test.js` | Catalog/assist/rate-limit/blank-lab unit tests |

### Data flow

1. The app loads the catalog once (on first Sandbox view or during boot to render the Story lesson). `loadSandboxLessons` caches the result and restores the selected lesson from `localStorage`.
2. `renderChapter` finds the story lesson by `interactive.id` / `interactive.lessonId`, falling back to the lesson embedded in the narrative element if the catalog is unavailable. The console is appended below the prose; choices remain below it and remain fully functional.
3. Run posts `{code, tests: [], mode: 'run', timeoutMs: 2500}` to the runner. The runner creates a fresh worker, posts the job, resolves on the worker result, and terminates the worker either way.
4. Check posts `{code, tests, mode: 'check'}`. The worker compiles the user code once, extracts `solution`, and runs each test in a `new Function('solution', 'assert', ...)` scope. The console prints per-check PASS/FAIL and the aggregate status; on success it records the local progress entry and calls the app's check handler.
5. AI posts the lesson context and the current editor text to `/api/sandbox/assist`. The backend resolves the lesson, builds a prompt with the objective, reference code, user code, and mode instructions, and returns model text. For `fix`, the console extracts a single fenced JavaScript block and offers **Use suggested code**; clicking it inserts text into the editor. It does not execute the suggestion.
6. Check results update `localStorage` and the catalog's ✓ / ◐ states. Story progression is never blocked by a lesson result.

---

## 3. Lesson model

```ts
type Lesson = {
  id: string;
  kind: 'story' | 'free';
  chapterId: number | null;
  title: string;
  description: string;
  difficulty: string;
  tags: string[];
  objectives: string[];
  referenceLanguage: string;
  referenceCode: string;
  practiceLanguage: string;
  practiceStarter: string;
  tests: Array<{ name: string; code: string }>;
  hints: string[];
};
```

Normalization caps: 12 objectives, 8 hints, 24 tests; assist input caps are 1,200 chars for an objective, 6,000 for reference code, 8,000 for user code, 40 for the language label, and a 32 KB assist body limit.

The catalog is assembled from:

1. `chapter1Lesson` (the story lesson, also embedded in the chapter 1 narrative element).
2. Every narrative chapter with a `code_snippet` interactive element that has a `lesson` object (projected with `chapterId` and `kind: 'story'`).
3. `FREE_LESSONS` (`ring_buffer`, `blank_lab`).

The frontend keeps no second lesson catalog; it consumes the API. If the catalog is unavailable, the Story lesson falls back to the narrative element's embedded lesson, and a display-only panel is used only if the console client itself is unavailable. The Sandbox tab shows a retryable error in that case.

---

## 4. Execution engine

### Worker contract

`CognoscentSandboxRunner.run({ code, tests, mode, timeoutMs })` creates a new worker from `/src/sandbox-worker.js`, posts `{id: 1, code, tests, mode, timeoutMs}`, resolves on the first message, and terminates the worker. A 2500 ms timer resolves a `timedOut: true` result and terminates the worker. A worker load/runtime error rejects with a readable error.

The worker:

- Captures `console.log/info/warn/error/debug/trace` into a bounded list (200 entries, 2,000 characters each).
- Formats strings, numbers, booleans, null/undefined, bigints, symbols, errors, functions, arrays, plain objects, and typed arrays for the console.
- Blocks/overrides `fetch`, `XMLHttpRequest`, `WebSocket`, `EventSource`, `importScripts`, `indexedDB`, `caches`, `localStorage`, `sessionStorage`, `postMessage`, `close`, and `navigator.sendBeacon`. A dedicated worker has no `window`/`document`/`parent`.
- Compiles the code with `new Function` inside the worker, returning `solution` when it is a function. This is the execution boundary; the backend never uses this path.
- In `check` mode, runs each test with `solution` and a small `assert` (`equal`, `notEqual`, `deepEqual`, `ok`, `throws`), returning per-test names, pass/fail, and messages.
- Posts `{ok, mode, timedOut, logs, stdout, stderr, testResults, passed, result, error, durationMs}` back through a captured `postMessage` reference (the worker blocks the global after setup, but the runner's result post is captured before the override).

### Hard timeout and runaway code

The main thread is the watchdog. A `while (true) {}` in the blank lab produces:

```text
run · 11:06:21 PM

error: Execution timed out after 2500 ms.
```

with status **Action needs attention**, and the page remains responsive because the worker is terminated. The console does not block the UI.

### Limitations and residual risk

- A browser Worker is isolation and resource control, not a formal security boundary. It is appropriate for a demo and for untrusted code from the same origin, but it is not a substitute for a hardened multi-tenant runner. The same origin can still run other scripts; a strict CSP/COOP/COEP policy would strengthen the boundary.
- Memory exhaustion and some engine-level crashes are not perfectly contained by a 2.5 s wall-clock timeout. The worker is terminated on timeout, but a very large allocation could still stress the tab.
- `SharedArrayBuffer` is not passed as a function parameter (it can be unavailable without cross-origin isolation); the worker uses the standard globals that are present. `WebAssembly` is available and can allocate memory; no syscalls or I/O are available.
- The practice editor is a `<textarea>` with Tab-to-indent and a line/column meter. There is no syntax highlighting, code folding, or multi-file support in Phase 1.
- The output console is text; object formatting is bounded and may summarize large values. The AI response is rendered as text, never as HTML.
- Check results are per-browser metadata, not a scored server-side record. There is no attempt to detect cheating; the lesson checks are lightweight assertions.

---

## 5. AI assist

### Endpoint

`POST /api/sandbox/assist` (requires the session cookie; `preHandler: requireUser`; 32 KB body limit).

```json
{
  "lessonId": "chapter1_framepool",
  "mode": "fix",
  "referenceCode": "type FramePool struct { ... }",
  "userCode": "function solution(frameSize) { ... }",
  "language": "javascript",
  "chapterId": 1,
  "objective": "Return a frame of the requested size from acquire()."
}
```

`lessonId` and `chapterId` may be null; when `lessonId` is supplied, the backend uses the catalog lesson's reference, language, objectives, and chapter rather than trusting the client's duplicates. If no lesson is supplied, `referenceCode` is required.

Validation and caps:

- `mode` is one of `explain`, `hint`, `review`, `fix`.
- `userCode` is required and capped at 8,000 characters.
- `referenceCode` is capped at 6,000; `objective` at 1,200; `language` label at 40; `lessonId` at 200.
- `chapterId` must be a positive integer or null.
- Unknown `lessonId` returns 400 `UNKNOWN_LESSON` before upstream is called.
- A lesson with an empty reference (the blank lab) is allowed; the prompt includes an empty reference block rather than failing.

Environment:

```bash
SANDBOX_AI_BASE_URL=https://api.example.com/v1
SANDBOX_AI_API_KEY=***
SANDBOX_AI_MODEL=gpt-4o-mini
SANDBOX_AI_TIMEOUT_MS=20000
SANDBOX_AI_RATE_LIMIT_MAX=12
```

#### Where the variables come from

The backend reads these from its own process environment. `SANDBOX_AI_RATE_LIMIT_MAX` is optional.

| Variable | Default | Purpose |
|---|---|---|
| `SANDBOX_AI_BASE_URL` | none (required) | OpenAI-compatible base URL; `/chat/completions` is appended if missing |
| `SANDBOX_AI_API_KEY` | none (required) | Bearer token. Server-side only; never expose it to the browser. |
| `SANDBOX_AI_MODEL` | `gpt-4o-mini` | Model id sent to the upstream |
| `SANDBOX_AI_TIMEOUT_MS` | `20000` | Per-request upstream timeout |
| `SANDBOX_AI_RATE_LIMIT_MAX` | `12` | Per-user requests per 60 s |

- **Local development:** run from `backend/` and set them in `backend/.env` (dotenv). Shell exports win over the file. Leave both AI vars empty to disable assist.
- **Docker Compose:** the container does not read `backend/.env`. Compose reads the project-root `.env` for interpolation and passes the keys to the `backend` service (`docker-compose.yml` supplies empty defaults, so the stack still starts with AI disabled). Put the values in the root `.env` (gitignored) or export them before `docker compose up`, then restart the backend.
- `.env.example` ships with empty AI values and is the template for both setups.

The endpoint appends `/chat/completions` if the base URL does not already end with it. It sends a system prompt in Elias Vance's voice plus the scoped user message. The system prompt explicitly says the assistant never executes code and must not claim to have run it. The mode instructions constrain `hint` (at most two short hints, no full solution), `fix` (one complete JavaScript fenced block plus a short note), and the other modes.

Rate limiting is per authenticated user (in-memory Map, 12 requests / 60 s by default). The route sets `Retry-After` on 429. This is per process; multi-replica deployments need a shared store. The separate Fastify global rate limiter is configured by `RATE_LIMIT_MAX` / `RATE_LIMIT_TIME_WINDOW` and `RATE_LIMIT_STORE`.

Response:

```json
{"ok": true, "mode": "fix", "content": "...", "model": "gpt-4o-mini"}
```

Errors surfaced to the UI:

| Status | Code | Meaning |
|---|---|---|
| 400 | `INVALID_MODE`, `MISSING_USER_CODE`, `UNKNOWN_LESSON`, `MISSING_REFERENCE_CODE` | Request validation |
| 401 | — | Unauthenticated |
| 429 | `RATE_LIMITED` | Per-user AI quota; `Retry-After` |
| 502 | `AI_UPSTREAM_ERROR`, `AI_TIMEOUT`, `AI_EMPTY_RESPONSE` | Upstream failure/timeout/empty |
| 503 | `AI_NOT_CONFIGURED` | Env missing; Run/Check still work |

The server error handler preserves 502/503/504 messages and codes so the console can show the actionable text; internal 500s remain opaque. Logs contain request id, user id, mode, lesson id, chapter id, byte sizes, duration, and model — not the full prompt or user code.

### Graceful degradation

With no `SANDBOX_AI_BASE_URL`/`SANDBOX_AI_API_KEY`, the route returns `503 AI_NOT_CONFIGURED` without calling upstream. The console shows a clear explanation and keeps Run/Check enabled. This was verified in the browser and by the unit test.

With a configured upstream, the browser test used a local OpenAI-compatible mock; `fix` returned a fenced implementation, **Use suggested code** inserted it, and `Check` passed 3/3. The mock is not part of the repo; it was a test double on `127.0.0.1:3200`.

---

## 6. UI/IA and accessibility

- Navigation: `Story | Manuscript | Training | Sandbox` (indices 01–04). The Sandbox nav is hidden with the app chrome until authenticated, matching the existing views.
- Story lesson: title, diegetic description, difficulty/language/chapter chips, objectives, toolbar (`Run`, `Reset`, `Check`, `Ask AI`), Reference/Practice tabs, output/diagnostics, and the Elias panel. Story starts on Reference; Sandbox starts on Practice. Choices remain below the console and are not disabled by lesson work.
- Sandbox: sticky sidebar catalog grouped into Story lessons and Free practice, with ✓/◐/empty status; current-lesson chip; console; footer note. Switching lessons reuses the same console/runner and does not leave the tab.
- Editor: textarea with spellcheck/autocorrect off, `wrap="off"` internal scrolling, Tab inserts two spaces, line/column meter, Copy code. The reference pane has a language badge and Copy reference.
- AI: Explain/Hint/Review/Fix pills, live response region, Copy response, and Use suggested code for Fix. The response region is `aria-live="polite"`; the toolbar status and output state are live.
- Accessibility: keyboard-operable tabs (arrow keys/Home/End), focus-visible outlines, ARIA labels/roles, status live regions, a focusable output pre, reduced-motion support, and mobile stacking. The editor is a native textarea rather than a custom code widget, which keeps screen-reader and keyboard behavior predictable.
- Responsive: at 900 px the sidebar stacks and the catalog becomes two columns; at 640 px the catalog is one column, the lesson toolbar is a two-column grid with full-width touch targets, the header stacks, and the output/AI regions size down. Code panes scroll internally; the page does not gain horizontal overflow.

---

## 7. Persistence

```text
localStorage['cognoscent.sandbox.progress.v1'] = {
  "chapter1_framepool": {"passed": true, "at": "2026-12-06T..."},
  "ring_buffer": {"passed": true, "at": "2026-12-06T..."}
}
localStorage['cognoscent.sandbox.lesson.v1'] = "blank_lab"
```

- Every check updates the map (passed or attempted). The catalog shows ✓ for passed and ◐ for attempted.
- The selected lesson is restored on the next Sandbox visit.
- Story progress is untouched; a lesson result never blocks a choice or advances the graph.
- This is per browser, not per server account, and is lost with site data. Phase 2 will store it per user (and ideally server-side) and can feed achievements/metrics.

---

## 8. API reference

### `GET /api/sandbox/lessons`

Public, read-only. Returns:

```json
{"lessons": [ ...Lesson... ], "count": 3}
```

### `POST /api/sandbox/assist`

Auth required. Request fields and caps as in section 5. Response `200`:

```json
{"ok": true, "mode": "fix", "content": "...", "model": "gpt-4o-mini"}
```

Error statuses/codes as in section 5. The route is rate-limited per user and the body is capped at 32 KB. The catalog endpoint is public because it exposes no secrets; the lesson content is already part of the narrative/frontend experience.

---

## 9. Tests and manual verification

### Automated

`backend/test/sandbox.test.js` (8 tests):

- catalog contains the story lesson, the ring buffer, and the blank lab; IDs are unique; the story lesson is Go reference/JavaScript practice with ≥3 checks; unknown IDs return null.
- assist rejects missing `userCode` and invalid modes with 400 codes.
- an unknown lesson returns 400 `UNKNOWN_LESSON` without calling upstream.
- unconfigured AI returns 503 `AI_NOT_CONFIGURED`.
- a configured call hits `/chat/completions` with the Bearer token, model, lesson title, and mode.
- the per-user limit allows 2 and returns 429 `RATE_LIMITED` on the third.
- the blank lab with an empty reference is accepted.
- an upstream 500 is wrapped as 502 `AI_UPSTREAM_ERROR`.

Full backend suite: **30 pass / 0 fail** (`npm test`), including the 22 pre-existing tests.

### Manual browser checklist (performed)

1. Sign in; chapter 1 renders the lesson console, starting on Reference, with the Go reference and the JavaScript starter.
2. Practice → Run the starter: output shows the run and `solution function: defined`, no worker error.
3. Check the starter: 1/3 checks pass; the reuse and no-double-handout checks fail with messages.
4. Replace with a correct free-list implementation: Check → 3/3; the story status records the check and says progression is unaffected.
5. Ask Elias Explain with no AI env: the console shows the not-configured message; Run/Check still work.
6. Open Sandbox: three catalog items, Story/Free groups, FramePool selected; checkmarks persist after reload.
7. Select Ring buffer: console starts on Practice; implement the ring; Check → 3/3; catalog updates.
8. Open Blank lab: Run the starter → `Hello, Aegis Core`; run `while (true) {}` → hard timeout after 2500 ms, page remains responsive; run a blocked `fetch` and check `typeof localStorage === 'undefined'` → blocked/undefined and logged.
9. With the mock upstream configured: select FramePool → Fix → response with a fenced implementation → Use suggested code → Check → 3/3.
10. Story: choose an action on chapter 1 → chapter 2 prose and choices render; the lesson console is replaced by the chapter 2 interactive element (governance vote), as designed.
11. Manuscript picker/body and Training status still load; Restart returns to chapter 1 and the lesson console returns.
12. Mobile/narrow viewport: the nav, catalog, toolbar, and editor stack without page-level horizontal overflow (checked at the browser's narrow layout; CSS media queries 900/640 px).

The 503 unconfigured path and the 429 rate-limit path were also verified directly against the API (401 unauthenticated; 400 unknown lesson; 503 unconfigured; 200 with the mock; 429 after the per-user limit).

### Real-config smoke test (optional, needs credentials)

`scripts/smoke-sandbox-ai.js` sends one authenticated `explain` request to the local or deployed backend and prints the model and response. It exercises the backend's `SANDBOX_AI_*` configuration, so a pass proves the base URL, key, model and timeout are wired in the process that handled the request. It does not read or print the AI API key and does not create or modify lesson data.

Prerequisites: the backend is running and you have an account plus either a session cookie or username/password. For Docker, run the script on the host against the published port (default `http://127.0.0.1:3001`).

```bash
# Option A: reuse a browser session (DevTools -> Application -> Cookies -> ce_session)
SMOKE_TEST_SESSION_COOKIE='***' node scripts/smoke-sandbox-ai.js

# Option B: log in with credentials from the environment (not the command line)
SMOKE_TEST_USERNAME='...' SMOKE_TEST_PASSWORD='...' node scripts/smoke-sandbox-ai.js

# Options: --url, --lesson, --mode, --user-code, --timeout, --json
```

Success output:

```text
Sandbox AI smoke test: PASS
  backend:  http://127.0.0.1:3001
  lesson:   chapter1_framepool
  mode:     explain
  model:    gpt-4o-mini
  duration: 812 ms

Assistant response:
...
```

Exit codes: `0` pass; `1` backend rejection, unusable response, or client-side timeout; `2` missing/invalid local configuration (no request is sent); `3` network error. With neither a cookie nor credentials the script exits `2` without sending anything. A backend without AI config exits `1` with `503 AI_NOT_CONFIGURED` and guidance to set the vars in the root `.env` (Compose) or `backend/.env` (local) and restart. The client-side default timeout is 45s; if you raise `SANDBOX_AI_TIMEOUT_MS` above that, pass `--timeout` with a larger value.

This change was verified against a local OpenAI-compatible mock and a real backend/session, not a real model: the real model call is blocked on the user's API credentials. Run the script once credentials are available to perform that check.

---

## 10. Phase 2 backlog

- Real execution targets: Go/WASM or a hardened remote runner with per-job isolation, no network, CPU/memory limits, and audit. Keep the browser worker for instant feedback; do not present it as a hostile-code boundary.
- Monaco/editor integration with syntax highlighting, multi-file lessons, and a proper accessibility model.
- Server-side progress per user, last successful check, achievements, and optional metrics feedback into TP/LAT/RES. Keep story progression non-blocking unless the design explicitly says otherwise.
- Distributed AI rate limiting, request/response telemetry, prompt-injection hardening, and a stricter CSP/COOP/COEP policy (`worker-src 'self'`, `connect-src 'self'`).
- Richer checks: hidden tests, property-based checks, timeouts per check, and structured diagnostics.
- Shareable challenge links, multi-file assets, and a lesson authoring pipeline with validation.

---

## 11. Operational notes

- AI configuration is optional. The app works fully without it; the console shows a clear not-configured state.
- The AI key is server-side only. Never expose it in the frontend or commit it; `.env.example` ships with an empty key.
- The catalog endpoint is public and read-only; the assist endpoint requires a session and is rate-limited.
- The worker and runner are same-origin static assets. If the app is served from a subpath, update the runner's `WORKER_URL` (`/src/sandbox-worker.js`) to match the deployment base path.
- The test suite uses a mock fetch and does not require a model or network. The browser checklist used a local mock upstream on `127.0.0.1:3200`; it is not part of the app.
- The verification run used a local test database and a temporary test user/session; remove them if the database is shared, and stop the test backend/mock processes when done.