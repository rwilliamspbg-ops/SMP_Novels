# Playthrough transcripts

Two full QA playthroughs of the expanded 20-chapter graph, run against the live app on `http://localhost:3101` with Playwright and the browser sandbox worker's real check results.

| File | Terminal | Chapters | Labs | Checks | Page errors |
|---|---|---:|---:|---:|---:|
| `playthrough-to-20-ledger-of-gaps.json` | 20 — The Ledger of Gaps | 16 | 13/13 passed | 56/56 | 0 |
| `playthrough-to-14-consensus-reborn.json` | 14 — The Consensus Reborn | 10 | 8/8 passed | 31/31 | 0 |

Together the two runs cover all 14 story labs. Chapters 14 and 20 are alternative terminals, so no single linear path can include both; the union of the two runs is the full lab set.

## Paths

- **To 20:** `1 > 3 > 7 > 6 > 8 > 9 > 10 > 11 > 12 > 13 > 15 > 16 > 17 > 18 > 19 > 20`
- **To 14:** `1 > 3 > 7 > 6 > 8 > 9 > 10 > 11 > 12 > 13 > 14`

At chapter 13, the 20 run chooses “Hold the frame and ask the Mirror Layer to confirm”; the 14 run chooses “Read the frame against the quorum.” Both adopt the test vector at chapter 10.

## Method and caveats

- Each run used a fresh account and drove the actual story UI: choices, inline lesson consoles, Run/Check, and terminal transitions.
- Submitted code was each lesson's reference solution, except chapter 1, which used a hand-written JavaScript implementation of the same pool behavior. This is a QA/verification pass, not a first-time human solve.
- Lab results are recorded as reported by the app's check worker (`passed`, `total`, and the status string).
- Transcripts include the final story text excerpt, final status, choices, per-lab results, and any page errors.

## Terminal status fix

`frontend/src/app.js` now keeps the terminal message when a lab is checked on a terminal chapter. The status becomes:

`Run complete. Start a new session to explore again. Lesson checked: <lesson>. Story progression is unaffected.`

A non-terminal lab check still shows only the lab result. The shared `TERMINAL_STATUS` constant is used by both the terminal render path and the lesson-check path.