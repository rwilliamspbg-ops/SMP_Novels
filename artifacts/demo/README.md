# Demo film — unified techno-thriller

`demo-film.cjs` records a silent 1440x900 Playwright demo of the Brass Protocol
novel and the Cognoscent Echo root-app Sandbox. It is a reusable,
single-context recorder: one browser context, one page, five sections, Playwright
WebM output with no audio track.

## Novel explainer (current README demo)

`render-novel-explainer.cjs` records the real `/novel/` app in six sections: title/help,
Read mode across all 40 chapters, Play ch1–5 with the FramePool terminal and five-way bridge,
the ch6–38/epilogue manuscript path, Simulation endings 14 and 20, and the 58-row
chapter map/closing. It asserts section state, HUD visibility, no page/console errors,
and the 58-row map. The render shell adds the instrumental bed, muxes H.264/AAC,
and encodes a 30s GIF.

```sh
bash artifacts/demo/render-novel-explainer.sh
```

Outputs: `artifacts/demo/novel-explainer.mp4` (113.280s, 1440x900, H.264/AAC,
~24.4 MiB) and `artifacts/demo/novel-explainer.gif` (30s, 640px, ~8.9 MiB). The raw
WebM/timeline are written to a temporary directory and removed; the MP4/GIF are
committed for GitHub. `ffprobe` verifies both outputs.

## Requirements

- Node 20+ and the repo's Playwright 1.60 (`node_modules/playwright`).
- Chromium. Pass `CHROMIUM_EXECUTABLE_PATH` (the Playwright 1.60 headless-shell
  path used in this workspace), or let Playwright use its default.
- The novel static server and the root backend must be reachable. Defaults:
  `http://127.0.0.1:4175/novel/` and `http://127.0.0.1:3001/`.
- `ffprobe` is optional. When present, the script prints the video's resolution,
  duration, and whether an audio stream exists.

## Run

Final long take (default holds, records):

```sh
node artifacts/demo/demo-film.cjs
```

One-command render (records, rebuilds the audio bed, and muxes the MP4):

```sh
bash artifacts/demo/render-demo.sh
```

The MP4 is committed so the README renders; the silent WebM/WAV sources remain local/ignored.

Smoke, no video:

```sh
node artifacts/demo/demo-film.cjs --smoke --no-video
```

Short video smoke (about 17s in this workspace):

```sh
node artifacts/demo/demo-film.cjs --smoke --out /tmp/demo-smoke.webm
```

## Environment

| Variable | Default | Purpose |
| --- | --- | --- |
| `BASE_NOVEL` | `http://127.0.0.1:4175/novel/` | Novel base URL (the `/novel/` prefix is normalized) |
| `BASE_ROOT` | `http://127.0.0.1:3001/` | Root app URL |
| `CHROMIUM_EXECUTABLE_PATH` | unset | Chromium executable for Playwright 1.60 |
| `DEMO_OUT` | `artifacts/demo/demo-film.webm` | Output `.webm` path |
| `HOLD_SCALE` | `1` | Multiply all pacing holds |
| `START_SERVERS` | unset | `1` spawns missing servers instead of exiting |
| `STRICT_UI` | unset | `1` fails if the Sandbox mislabels a successful run |

Options: `--out <path.webm>`, `--no-video`, `--smoke` (0.12x holds, still
records unless `--no-video`), `--start-servers`, `--keep-servers`,
`--strict-ui`, `--hold-scale <n>`, `--help`.

## Sections (order and intended durations)

| # | Section | What the viewer sees | Target |
| --- | --- | --- | --- |
| 1 | `/novel/` prologue | Title card, `Begin the prototype`, cold-open prose | ~24s |
| 2 | `/novel/` `ch-01-open` · FramePool terminal | Enter the Aegis Core, show the diegetic terminal, fill a safe pool, `Run diagnostic`, show `Challenge complete` | ~26s |
| 3 | Root app · register/login + Sandbox | Unique user registration, authenticated reader, open the Sandbox catalog | ~20s |
| 4 | Root app · Sandbox free lab (FramePool) | Select `chapter1_framepool`, scroll/type the safe solution, `Check`, show `Passed 3/3` and PASS lines | ~28s |
| 5 | Root app · blank lab | Select `blank_lab`, type `console.log('sandbox-ok')`, `Run`, show `Complete` and the output | ~24s |

Actual per-section start/end ISO timestamps and durations are printed live and
in the final timeline. Targets are pacing guidance; the script waits on real UI
state, not fixed sleeps (holds only add breathing room).

## Selectors (reused from the project's E2E suites)

Novel (`frontend/test/novel-e2e.cjs`):

- `#novel-title-view:not([hidden])`, `#novel-play-view:not([hidden])`,
  `window.brassProtocolNovel.run.currentEntry`,
  `getByRole('button', { name: /Begin the prototype|Continue saved run/ })`,
  `.novel-choice`, `.novel-text`, `[data-action="toggle-audio"]`
- FramePool: `.novel-code-editor`, `getByRole('button', { name: 'Run diagnostic' })`,
  `.novel-code-status` with `data-state="complete"`,
  `run.codeBeats.chapter1_framepool.status === 'completed'`

Root app (`test/e2e-ux.cjs` and app markup):

- `#view-sandbox`, `.sandbox-catalog-item[data-lesson-id="chapter1_framepool"]`,
  `#sandbox-panel .lesson-title`, `#sandbox-panel .code-editor`,
  `#sandbox-panel .lesson-check`, `.lesson-status` containing `Passed 3/3`,
  `.lesson-output` matching `/PASS\s+Returns a frame/`
- `.sandbox-catalog-item[data-lesson-id="blank_lab"]`, `.lesson-run`,
  `.lesson-output` containing `sandbox-ok`, `.lesson-status` containing
  `Complete`, `.lesson-check` disabled after the run
- Auth: `#toggle-mode`, `#username`, `#password`, `#auth-submit`,
  `#story-panel`, `#user-label`

## Output

`artifacts/demo/demo-film.webm` by default (override with `--out` or `DEMO_OUT`).
Playwright records VP8/WebM at 1440x900, 25fps, with no audio track. Audio is
muxed in a separate later step; this script does not mux audio and does not
modify app content or asset manifests.

On failure the partial recording is written as `demo-film.failed.webm` so the
failing beat can be inspected.

## Final render

Latest verified render (the recorder writes `demo-film.timeline.json`; the bed
builder resamples the cues to that exact cut, so durations can shift slightly
on re-run):

- `artifacts/demo/demo-film.webm` — silent 1440x900/25fps VP8, **90.280s**.
- `artifacts/demo/audio/demo-bed.wav` — **90.280s**, 48 kHz/16-bit stereo, peak -1.5 dBFS, built from the three cues at the boundaries below.
- `artifacts/demo/demo-novel-audio.mp4` — H.264 1440x900/25fps + AAC 48 kHz stereo, **90.280s**, ~10.66 MB. Full decode, stream durations, per-section `volumedetect`, and head/tail frame checks pass.

| # | Film section | Start | End | Audio source |
| --- | --- | ---: | ---: | --- |
| 1 | `/novel/` prologue | 0.00 | 21.36 | `prologue.wav` 0–21.36 |
| 2 | `/novel/` ch-01-open / FramePool | 21.36 | 41.90 | `chapter1.wav` 0–20.54 (+4 dB) |
| 3 | root app register/login + Sandbox | 41.90 | 51.65 | `chapter1.wav` 20.54–30.29 (+1 dB) |
| 4 | root app Sandbox free lab | 51.65 | 72.25 | `labs.wav` 0–20.60 |
| 5 | root app blank lab | 72.25 | 90.28 | `labs.wav` 11.97–30.00 |

Rebuild the bed from the repo root:

```sh
bash artifacts/demo/build-audio-bed.sh
```

Re-mux the final MP4 (video re-encode to H.264 for compatibility; no `-shortest`):

```sh
ffmpeg -i artifacts/demo/demo-film.webm -i artifacts/demo/audio/demo-bed.wav \
  -map 0:v:0 -map 1:a:0 -c:v libx264 -crf 18 -preset medium \
  -c:a aac -b:a 192k -movflags +faststart artifacts/demo/demo-novel-audio.mp4
```

## Sandbox success label (fixed)

The working tree includes a fix in `sandbox-console.js` (`classifyFailure` returns null for an ok result with no error; `renderExecution` falls back to `ok`) and `sandbox-worker.js` (includes `errorName` on failure). `node test/e2e-ux.cjs` passes **15/15**, and `demo-film.cjs --smoke --strict-ui --no-video` passes. Keep `--strict-ui` as the regression gate; the old mislabel is resolved.

## Known limitation

The root app's best-effort `PUT /api/progress/sandbox` returns 404 because that backend route does not exist yet. Local Sandbox progress remains authoritative and all UX E2E checks pass; implementing the route is a separate backend task and does not affect the film.

## Servers

By default the script expects both servers and exits 2 with the URLs if either
is down. `--start-servers` spawns the missing novel static server
(`frontend/novel/tools/serve.cjs`) and/or the Fastify backend
(`backend/src/server_fastify.js`, cwd `backend` so `backend/.env` is loaded),
waits for health/root, and kills the ones it started unless `--keep-servers`.

## Safety

- No commits, pushes, branch switches, or checkouts.
- No changes to `content/`, asset manifests, or audio.
- Registers a unique `demo_<timestamp>_<random>` user per run on the root app;
  it does not delete users (the app has no delete-user flow used here).
- The novel context is fresh, so the prologue always starts from the title card
  rather than a saved run.

## Smoke results

A short smoke (`--smoke --no-video`) and a short video smoke (`--smoke --out
...`) passed against the running servers: 1440x900 VP8, ~17s, no audio stream.
The final strict smoke (`--smoke --strict-ui --no-video`) and the full ~90s
(latest 90.28s) render also pass with the Sandbox success-label fix;
`node test/e2e-ux.cjs` is 15/15. The final MP4 is verified by full decode,
stream durations, and per-section audio levels.