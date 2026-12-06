# Narrative

Last updated: 2026-12-05

There are two separate artifacts, and the app only uses the first one at runtime.

1. **The interactive graph** — `backend/src/narrativeData.js`. Six chapters, seven choices, two terminal chapters. This is the story the app serves.
2. **The manuscript PDF** — `THE_COGNOSCENT_ECHO.pdf`. A 113-page, ~20,383-word techno-thriller with a prologue, 38 numbered chapters, and an epilogue by Ryan Williams (2026). It is a complete standalone work, served at `/novel.pdf`. It is not generated from, or linked to, the six code chapters.

There are also three design/outline files in `content/chapters/` (chapter 1 "The Waking", chapter 2 "System Alerts", chapter 3 "Governance Introduction"). They use an apartment premise and are not loaded by the app. Keep them only if you want the design material; they are not runtime content.

## The six chapters

| ID | Summary | Choices / next | Interactive element |
|---|---|---|---|
| 1 | You awaken in the Aegis Core; Elias says the FramePool is leaking. | Ask Elias → 2; Examine the terminal → 3 | `code_snippet` (Go reference, `chapter1_framepool`); live lesson with a JavaScript practice editor, Run/Check, and AI assist |
| 2 | Byzantine failure in the consensus layer; BFT threshold debate. | Lower threshold → 4 (option 1); Argue resilience → 5 (option 2) | `governance_vote` for `G-2029-047` |
| 3 | AF_XDP descriptors are failing; coordinated attack on the memory fabric. | Alert Elias → 2; Patch manually → 6 | none |
| 4 | The protocol stabilizes; centralization creeps in. | — (terminal) | none |
| 5 | Resilience is preserved; performance cost. | — (terminal) | none |
| 6 | Redirected packets into a null sink; Elias respects you. | Discuss with Elias → 2 | none |

Graph:

```
1 --Ask Elias--> 2 --lower threshold--> 4 (end)
1 --Examine terminal--> 3 --alert Elias--> 2
3 --patch manually--> 6 --discuss--> 2
2 --argue resilience--> 5 (end)
6 --discuss--> 2
```

All six chapters are reachable from 1; the longest path is five chapters (for example 1 → 3 → 6 → 2 → 4). Chapters 4 and 5 are the only terminals.

## Governance beat

Chapter 2 is a narrative choice, not a separate voting UI. The two options carry `optionId` 1 and 2. When the reader chooses, `makeChoice` writes the progress/event rows and upserts a `governance_votes` row for `G-2029-047` and that user. The next chapter is 4 (option 1) or 5 (option 2).

- `GET /governance/tally/G-2029-047` returns the total and per-option counts.
- `POST /governance/vote` can record a standalone vote (auth required) and returns the updated tally.
- The story choice is one-shot: after the reader advances, `/choice` requires them to still be on chapter 2 and returns 409. A reader can change the recorded vote afterward only through `POST /governance/vote`; that endpoint does not change `decisions_made`, `branch_selections`, or the next chapter.
- The vote row is a per-user mirror, not an audit of standalone votes: `narrative_events` records the chapter choice, not a standalone `/governance/vote`.
- The tally does not control the story. The story branch is the choice the reader made. There is no global consensus, quorum, ending selection, or real-time aggregation.

Decision record: this is a **narrative device**, not a product governance mechanic. See [docs/governance-decision.md](docs/governance-decision.md). The tally is a diagnostic count; there is no quorum, expiry, weight, observer decision, or consensus outcome.

## Adding a chapter

1. Add an entry to `backend/src/narrativeData.js` with a numeric `id`, `text`, and `choices`. Each choice needs `text` and `nextChapter`; use `optionId` for a governance option if applicable.
2. Optionally add an `interactiveElement` with `type: 'code_snippet'` (live lesson when `lesson` is present; otherwise a display-only snippet) or `type: 'governance_vote'` (metadata only; the choice itself records the vote). The client renders these two types; other types are not implemented.
3. Ensure every `nextChapter` exists and every chapter is reachable. Run:

```bash
cd backend
npm run audit-narrative
```

The audit reports the chapter count, choice count, terminal count, reachable chapters, and longest path. The current graph is 6 chapters, 7 choices, 2 terminals, all reachable, longest path 5.

4. Run `npm test` and, if the app is running, `npm run test:e2e`.

Do not add a `chapters` table or a second narrative source without also updating the runtime loader and tests. The schema intentionally has no chapters table.

## The PDF

The PDF is a fixed asset. `GET /novel.pdf` streams it with `Content-Disposition: inline`. The browser's PDF viewer renders it. There is no live route that extracts chapters from the PDF or feeds it into the graph. If you want the PDF to become the source of truth, that is a content-ingestion project with its own validation and migration plan; it is not a small change.

## Design/outline files

`content/chapters/*.md` are design documents, not data. They contain prose, choice previews, and developer notes. Nothing in `backend/` or `frontend/` reads them. They share characters and themes with the PDF but not the code graph's premise.
