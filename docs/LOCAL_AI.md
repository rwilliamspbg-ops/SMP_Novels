# Local (self-contained) AI assist

The sandbox assistant (`backend/src/sandbox/assist.js`) talks to any
**OpenAI-compatible** `/v1/chat/completions` endpoint. Nothing about it is
OpenAI-specific: point `SANDBOX_AI_BASE_URL` at a local runtime and the project
becomes self-contained, with no API key, no per-token cost, and no code leaving
the machine.

## Why the project can do this with config only

- `assist.js` builds one text prompt (system voice + lesson reference + user
  code + mode instruction) and reads `choices[0].message.content`. No tools, no
  function calling, no streaming, no vision, no JSON mode. Small local models
  handle that contract fine.
- The backend never executes user code (that is the browser Web Worker), so the
  model only ever reasons over text.
- The API key is optional as of this change: the `Authorization` header is only
  sent when `SANDBOX_AI_API_KEY` is non-empty, and `AI_NOT_CONFIGURED` now means
  "no base URL".

## Output budgets, hint gating, and concurrency

Each mode has its own output budget, because "one line of help" and "rewrite
the function" should not cost the same number of decoded tokens:

| Mode | Default `max_tokens` | Rough decode time at 3B / ~7.7 tok/s |
|---|---|---|
| `hint` | 220 | ~30 s |
| `explain` | 350 | ~45 s |
| `review` | 600 | ~80 s |
| `fix` | 700 | ~90 s |
| _(unknown mode)_ | 1400 | — |

`SANDBOX_AI_MAX_TOKENS`, when set, is a **global override** that wins over every
mode (kept for back-compat with hosted deployments that set one number). Leave
it unset to get the table above; the host used for the measurements below should
leave it unset too, since `hint` no longer needs 700 tokens. The effective
budget is logged with every call (`maxTokens` on the `sandbox assist` line), so
latency changes are observable per mode.

`mode: hint` does **not** receive the lesson reference implementation. The
reference is the answer, and a 1.5B model leaked it verbatim during measurement.
The prompt carries `Reference code: withheld in hint mode.` instead, and the
mode instruction tells the model to hint from the objective and the user's code.
`explain`, `review` and `fix` still get the reference.

One more knob matters on a CPU box:

```dotenv
SANDBOX_AI_MAX_CONCURRENCY=1
```

The default is 2. A local runtime serves one generation at a time, so a CPU
deployment should set **1**: extra clicks then fail fast with `503 AI_BUSY` and
a `Retry-After` header instead of stacking into a queue where everything looks
hung and every reply takes twice as long. The counter is per backend process and
is released in a `finally`, so a request either finishes or aborts.

A browser that closes the tab now aborts the upstream generation immediately
(the route aborts its `AbortController` when the response socket closes before
the reply was flushed), so an abandoned question no longer burns CPU up to
`SANDBOX_AI_TIMEOUT_MS`. That surfaces as `499 AI_ABORTED`, not a 502.

## Measured on this machine

Host: Intel N97 (4 cores / 4 threads, no HT), single 16 GB DDR4 DIMM
(single-channel, ~10 GB/s), Alder Lake-N UHD graphics, `ollama` 0.40.21 running
CPU-only (`llama.cpp`, Q4_K_M, `num_thread=4`, `num_ctx=4096`).

Prompt shape = the real `assist()` prompt for the ring-buffer lesson
(634 prompt tokens, mode `fix`), unless noted.

| Model | Prefill | Decode | Real `assist()` latency | Verdict |
|---|---|---|---|---|
| `qwen2.5-coder:1.5b` | ~49 tok/s | ~15 tok/s | 30–39 s | Fast, but **fails the contract** |
| `qwen2.5-coder:3b` | ~22 tok/s | ~7.7 tok/s | 32–36 s | **Correct answers — recommended** |
| `qwen2.5-coder:7b` | ~9.5 tok/s | ~3.7 tok/s | **127 s** (measured, 201-token reply) | Too slow for an interactive loop |

Larger prompts cost real time: a 2 050-token prompt is ~108 s of prefill on the
3B, because prefill runs at ~19–22 tok/s. That is why the caps in `assist.js`
(`MAX_REFERENCE_CODE` 6 000 chars, `MAX_USER_CODE` 8 000 chars) matter — the
catalog's largest reference is 1 065 chars and its largest starter is 738, so
the normal lesson path stays near 600–900 prompt tokens.

### Quality evidence (not vibes)

`mode: fix` on `chapter1_framepool` (Go reference, JavaScript practice entry
point `function solution(frameSize)`), broken pool handed in:

- **3B** returned a correct `function solution(frameSize)` with a free-list
  pop and a `buffer.length === frameSize` guard — passes all three lesson tests.
- **1.5B** returned a `class FramePool` with a `Map`, closed over an undefined
  `frameSize` inside `acquire()`, and invented a "sync.Pool → Map, zero-copy"
  explanation. It would fail the lesson's `assert` checks — exactly the failure
  a tutoring agent must not produce.

Mode discipline also differs: on `mode: hint` the 3B gave two hints and no
solution; the 1.5B wrote out the complete implementation, violating the mode
instruction (and graded itself "here are the two hints" around it).

So the smallest model that is actually useful here is the 3B. Below that you
trade correctness for latency you do not want anyway, since both land in the
same 30–40 s band.

### Verified with the project's own tests, not just eyeballing

Both checks call the real `assist()` with no API key and run the model's fenced
JavaScript through the lesson's own `tests` array:

| Case | Result |
|---|---|
| `ring_buffer`, `mode: fix`, max_tokens 700 | 37.8 s — **3/3 lesson tests PASS** |
| `chapter1_framepool` (Go reference → JS), `mode: fix` | 19.7 s warm — **3/3 lesson tests PASS** |
| `chapter1_framepool`, `mode: hint` | 36 s — 2 hints, no solution leaked (mode contract held) |
| `ring_buffer`, `mode: review`, max_tokens 400 | truncated mid-code-block; review mode is verbose and self-contradictory at 3B |

Takeaway: `hint` and `fix` are the modes the 3B handles well. `review` produces
long, meandering prose (and "this is correct, however the reference is also
correct" style filler) — if review quality matters, that is the one mode worth
routing to a hosted model, or worth a tighter mode instruction.

## Setup A — Ollama on the host (verified path on this box)

```bash
ollama pull qwen2.5-coder:3b      # 1.9 GB
# keep the model resident so each assist call skips the ~2-3 s load
OLLAMA_KEEP_ALIVE=30m ollama serve
```

`backend/.env` (or the project-root `.env` for Compose):

```dotenv
SANDBOX_AI_BASE_URL=http://127.0.0.1:11434/v1
SANDBOX_AI_API_KEY=
SANDBOX_AI_MODEL=qwen2.5-coder:3b
SANDBOX_AI_TIMEOUT_MS=180000
SANDBOX_AI_MAX_CONCURRENCY=1        # one CPU generation at a time
# SANDBOX_AI_MAX_TOKENS=700         # optional global override; unset = per-mode budgets
```

The 20 s default timeout is a hosted-model assumption; 3B replies take 30–40 s
and a 2k-token prompt can take ~2 min. Leave `SANDBOX_AI_MAX_TOKENS` unset so
each mode uses its own budget (the `fix` worst case is then 700 tokens ≈ 90 s
without truncating normal answers, which run 140–270 tokens). Setting it is a
global override — useful only if you want one number for every mode.

**Both timeouts must be raised.** The browser aborts `POST /api/sandbox/assist`
on its own clock (`frontend/src/app.js`, `askSandboxAssist`) and shows
"Request timed out after N seconds" while the backend is still generating. That
client value must exceed `SANDBOX_AI_TIMEOUT_MS`, otherwise no server-side
setting can rescue a local reply. It is 180 s in this build.

## Setup B — Ollama in Compose (fully self-contained)

```bash
cp .env.example .env   # set DB_PASSWORD
# .env: SANDBOX_AI_BASE_URL=http://ollama:11434/v1, SANDBOX_AI_MODEL=qwen2.5-coder:3b,
#       SANDBOX_AI_TIMEOUT_MS=180000, SANDBOX_AI_MAX_CONCURRENCY=1, key empty
#       (leave SANDBOX_AI_MAX_TOKENS unset to keep the per-mode budgets)
docker compose --profile local-ai up -d --build
docker compose exec ollama ollama pull qwen2.5-coder:3b
```

The `ollama` service is behind the `local-ai` profile so the default
`docker compose up` is unchanged. Models persist in the `ollama_models` volume.

If you would rather keep Ollama on the host and only containerise the app, the
backend has `extra_hosts: host.docker.internal:host-gateway`, so
`SANDBOX_AI_BASE_URL=http://host.docker.internal:11434/v1` works from Compose.

## What does not work on this hardware

- **The iGPU.** Single-channel DDR4 gives the UHD graphics the same ~10 GB/s
  the CPU sees, and measured 3B throughput is lower on GPU than on CPU (5.3 vs
  9.2 tok/s in this project's earlier benchmark). Leave Ollama CPU-only.
- **Anything ≥ 7B** for interactive use. `qwen2.5-coder:7b` measured 3.7 tok/s
  decode / 9.5 tok/s prefill here: a 201-token reply took **127 s** end to end,
  so a real `fix` answer runs 3–5 minutes.
- **Quantising further** (Q3/Q2) costs more accuracy than the ~15 % speed gain
  is worth for code.

## Operational notes

- The frontend shows "Elias is reviewing…" with no progress indicator and no
  client-side timeout, so a long local call looks like a hang for ~35 s. If that
  becomes a UX problem, the fix belongs in `sandbox-console.js` (spinner copy
  like "local model, may take ~40 s"), not in the model settings.
- `SANDBOX_AI_RATE_LIMIT_MAX` (default 12/min/user) is generous for a CPU-bound
  model; 3 keeps a queue from forming, because Ollama serialises on 4 cores and
  a second concurrent assist call roughly doubles both latencies. The
  per-process concurrency guard (`SANDBOX_AI_MAX_CONCURRENCY`, default 8, use 1
  locally) is the front line: it rejects extra clicks with `503 AI_BUSY` and
  `Retry-After: 1` in milliseconds instead of queueing them. A request that
  aborts because the tab closed releases its slot and stops decoding; it is
  logged at `info` as `sandbox assist aborted by client` with code `AI_ABORTED`.
- Once the stack is running, the repo's own end-to-end check works against the
  local model — raise its timeout, since its default is 45 s:
  `node scripts/smoke-sandbox-ai.js --username <u> --password <p> --timeout 180000`
