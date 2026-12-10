# Narrative

Last updated: 2026-12-07

There are two separate artifacts, and the app only uses the first one at runtime.

1. **The interactive graph** — `backend/src/narrativeData.js` composed with the expansion package in `backend/src/content/expansions/`. By default this is twenty chapters, thirty-four choices, and four terminal chapters. The six-chapter baseline remains available behind `EXPANSIONS_ENABLED=0`. This is the story the app serves.
2. **The manuscript PDF** — `THE_COGNOSCENT_ECHO.pdf`. A 113-page, ~20,383-word techno-thriller with a prologue, 38 numbered chapters, and an epilogue by Ryan Williams (2026). It is a complete standalone work, served at `/novel.pdf`. It is not generated from, or linked to, the twenty interactive chapters.

There are also three design/outline files in `content/chapters/` (chapter 1 "The Waking", chapter 2 "System Alerts", chapter 3 "Governance Introduction"). They use an apartment premise and are not loaded by the app. Keep them only if you want the design material; they are not runtime content.

## The twenty chapters

| ID | Title | Summary | Choices / next | Interactive element |
|---|---|---|---|---|
| 1 | The FramePool Leak | You awaken in the Aegis Core; Elias says the FramePool is leaking. | Ask Elias about the leak → 2; Examine the terminal yourself → 3 | `code_snippet` (Go reference, `chapter1_framepool`); live lesson with a JavaScript practice editor, Run/Check, and AI assist |
| 2 | The Byzantine Threshold | Byzantine failure in the consensus layer; the BFT threshold is debated. | Suggest lowering the threshold → 4 (option 1); Argue for higher resilience → 5 (option 2) | `governance_vote` for `G-2029-047` |
| 3 | The Descriptor Ring | AF_XDP descriptors are failing; a coordinated attack is targeting the memory fabric. | Alert Elias immediately → 2; Try to patch the leak manually → 6; Trace the leak to the null-sink → 7 (expansion) | none |
| 4 | The Centralization | The protocol stabilizes, but centralization creeps in. | — (terminal) | none |
| 5 | The Resilience | Resilience is preserved, at a performance cost. | — (terminal) | none |
| 6 | The Redirect | Packets are redirected into a null sink, and Elias respects you. | Discuss the implications with Elias → 2; Ask Elias about the Mirror Layer → 8 (expansion) | none |
| 7 | The Null-Sink | A shadow frame pool holds frames from the first run, including your credentials and an unverifiable quorum signature. | Follow the staged frames → 8; Seal the sink and finish the patch → 6 | `code_snippet` (Go seal reference, `chapter7_null_triage` JavaScript practice) |
| 8 | The Mirror Layer | The first run is still running at 44.3% quorum, frozen but awake, and it offers the reader a choice. | Bring the Mirror Layer back to the DAO → 2; Isolate the Mirror Layer and keep the Echo running → 5; Wake the Mirror Layer and ask what it remembers → 9 | `code_snippet` (JavaScript frozen-loop classification, `chapter8_frozen_loop`) |
| 9 | The Quorum That Forgot | The 44.3% loop is a deadlock; the living nodes, the shadow, or a frozen frame can break it. | Convene the living nodes over the frozen quorum → 10; Ask the Mirror Layer what it lost → 11; Read the frozen frame and choose the room → 12 | `code_snippet` (JavaScript frozen quorum, `chapter9_frozen_quorum`) |
| 10 | The Test Vector | The first run's test vector reproduces the leak; a governance vote decides whether the living pool adopts it. | Adopt the test vector as acceptance → 11 (option 1); Reject the test vector and seal the mirror → 12 (option 2) | `governance_vote` for `G-2029-051` |
| 11 | The Reading Room | Two kinds of evidence are laid side by side; the reader chooses how to read the room. | Read the room aloud to the Echo → 12; Seal the reading room and watch the pattern → 12; Open the door and let the shadow vote → 12 | `code_snippet` (JavaScript evidence ledger, `chapter11_evidence_ledger`) |
| 12 | The Third Reading | The pattern is understood, not solved; the Echo listens and the next frame will tell. | Ask the Echo for the next frame → 13 | `code_snippet` (JavaScript pattern check, `chapter12_pattern_check`) |
| 13 | The Next Frame | The Echo emits a correction frame with a sequence number and one missing record; the Mirror Layer says it remembers the gap. | Read the frame against the quorum → 14; Hold the frame and ask the Mirror Layer to confirm → 15 | `code_snippet` (JavaScript frame-sequence check, `chapter13_frame_sequence`) |
| 14 | The Consensus Reborn | The living nodes merge the partial vote lists, drop the duplicate witness, and rebuild the quorum from the nodes that can answer. | — (terminal) | `code_snippet` (JavaScript quorum reconciliation, `chapter14_quorum_reconciliation`) |
| 15 | The Echo's Witness | The reader becomes the witness: the Mirror Layer returns the missing record, and the Echo drains the descriptor ring in order. | Pass the witness record to the next cycle → 16 | `code_snippet` (JavaScript ring drain, `chapter15_ring_drain`) |
| 16 | The Correction Window | The Echo offers one collection cycle to append a correction to the sealed log without rewriting it. | Fold the correction in → 17; Hold it and ask for a re-signature → 18 | `code_snippet` (JavaScript append-only ledger, `chapter16_correction_window`) |
| 17 | The Unregistered Node | A vote arrives from a node that is on no roster. The reader quarantines it or wakes it to prove its place. | Quarantine and continue → 18; Wake it and require proof → 19 | `code_snippet` (JavaScript voter quarantine, `chapter17_unregistered_voters`) |
| 18 | The Backpressure | The descriptor ring fills while the network keeps pushing. The reader chooses between backpressure and a clean restart. | Apply backpressure → 19; Drop the backlog and restart → 20 | `code_snippet` (JavaScript bounded queue, `chapter18_backpressure`) |
| 19 | The Second Witness | The reader signs a hash-chained witness record that includes the system's mistakes. | Sign and close the cycle → 20; Publish it to the living nodes → 20 | `code_snippet` (JavaScript hash-chain verification, `chapter19_hash_chain`) |
| 20 | The Ledger of Gaps | The audit reports the missing sequence and the duplicate that were left in the log. | — (terminal) | `code_snippet` (JavaScript gap audit, `chapter20_gap_audit`) |

## The graph

```text
1  Ask Elias about the leak              -> 2
1  Examine the terminal yourself         -> 3
2  Suggest lowering the threshold        -> 4  (vote option 1)
2  Argue for higher resilience          -> 5  (vote option 2)
3  Alert Elias immediately               -> 2
3  Try to patch the leak manually        -> 6
3  Trace the leak to the null-sink       -> 7  (expansion insertion)
6  Discuss the implications with Elias   -> 2
6  Ask Elias about the Mirror Layer      -> 8  (expansion insertion)
7  Follow the staged frames              -> 8
7  Seal the sink and finish the patch    -> 6
8  Bring the Mirror Layer back to the DAO -> 2
8  Isolate the Mirror Layer and keep the Echo running -> 5
8  Wake the Mirror Layer and ask what it remembers -> 9
9  Convene the living nodes over the frozen quorum -> 10
9  Ask the Mirror Layer what it lost     -> 11
9  Read the frozen frame and choose the room -> 12
10 Adopt the test vector as acceptance   -> 11 (vote option 1; G-2029-051)
10 Reject the test vector and seal the mirror -> 12 (vote option 2; G-2029-051)
11 Read the room aloud to the Echo       -> 12
11 Seal the reading room and watch the pattern -> 12
11 Open the door and let the shadow vote -> 12
12 Ask the Echo for the next frame       -> 13
13 Read the frame against the quorum     -> 14
13 Hold the frame and ask the Mirror Layer to confirm -> 15
15 Pass the witness record to the next cycle -> 16
16 Fold the correction into the sealed ledger -> 17
16 Hold the correction and ask the Echo to re-sign it -> 18
17 Quarantine the unregistered node and continue -> 18
17 Wake the node and make it prove its place -> 19
18 Apply backpressure and keep the ring intact -> 19
18 Drop the backlog and restart the cycle -> 20
19 Sign the witness record and close the cycle -> 20
19 Publish the record to the living nodes -> 20
```

All twenty chapters are reachable from chapter 1; there are no dangling edges, duplicate choice texts within a chapter, or cycles. Chapters 4, 5, 14, and 20 are the only terminals. The longest path is fifteen edges (sixteen chapters):

```text
1 > 3 > 7 > 6 > 8 > 9 > 10 > 11 > 12 > 13 > 15 > 16 > 17 > 18 > 19 > 20
```

The graph has 233 distinct simple paths. The default composed graph is 20 chapters, 34 choices, 4 terminals, and a longest path of 15 edges. The six-chapter baseline is 6 chapters, 7 choices, 2 terminals (4 and 5), and a longest path of 4 edges (`1 > 3 > 6 > 2 > 4`).

## Governance beats

There are two narrative governance votes in the composed graph. Both are ordinary chapter choices that record a per-user vote in the same transaction as the choice; the tally is a diagnostic count, not a product governance mechanic.

### G-2029-047 — chapter 2 (BFT threshold)

Chapter 2 is a narrative choice, not a separate voting UI. The two options carry `optionId` 1 and 2. When the reader chooses, `makeChoice` writes the progress/event rows and upserts a `governance_votes` row for `G-2029-047` and that user. The next chapter is 4 (option 1) or 5 (option 2).

- `GET /governance/tally/G-2029-047` returns the total and per-option counts.
- `POST /governance/vote` can record a standalone vote (auth required) and returns the updated tally.
- The story choice is one-shot: after the reader advances, `/choice` requires them to still be on chapter 2 and returns 409. A reader can change the recorded vote afterward only through `POST /governance/vote`; that endpoint does not change `decisions_made`, `branch_selections`, or the next chapter.
- The vote row is a per-user mirror, not an audit of standalone votes: `narrative_events` records the chapter choice, not a standalone `/governance/vote`.
- The tally does not control the story. The story branch is the choice the reader made. There is no global consensus, quorum, ending selection, or real-time aggregation.

### G-2029-051 — chapter 10 (test vector)

Chapter 10 is the second governance beat. Its two choices carry `optionId` 1 and 2 and match the vote options: adopt the first run's test vector as the FramePool acceptance criterion (next chapter 11), or reject it and seal the Mirror Layer (next chapter 12). Choosing either option upserts a `governance_votes` row for `G-2029-051` and that user in the same transaction that advances the reader. The client and database already support per-user, per-proposal votes, so no new endpoint is required.

The same mechanics apply: the story choice is one-shot, the tally is per user and per proposal, and a standalone `POST /governance/vote` can change the recorded vote without changing `decisions_made`, `branch_selections`, or the next chapter. The tally does not control the story; the branch the reader chose does.

Decision record: both votes are **narrative devices**, not product governance mechanics. See [docs/governance-decision.md](docs/governance-decision.md). The tallies are diagnostic counts; there is no quorum, expiry, weight, observer decision, or consensus outcome.

## Adding a chapter

The composed graph is the baseline plus the expansion package. To add a chapter to the default story:

1. Add a chapter file under `backend/src/content/expansions/` with matching `id` and `number`, normalized prose, 180-350 words, 3-5 paragraphs, and 0-4 choices. Register it in `package.json` under `chapters` with the next unused id. The validator requires expansion ids to be greater than the baseline maximum (currently 6), so the next id is 21.
2. If the new chapter must connect from an expansion chapter, add the choice directly to that chapter's file. For example, a chapter 13 reachable from chapter 11 gets a `nextChapter: 13` choice in `chapter-11-the-reading-room.json`.
3. If the new chapter must connect from a baseline chapter, add an additive insertion instead. The insertion must use `chapterId`, an `atIndex` equal to that baseline chapter's current choice count, and a `choice` with `text` and `nextChapter`. The validator requires every insertion to be at the end of the baseline chapter and preserves the existing prefix. Do not reorder or remove baseline choices. Insertions target baseline chapters only; expansion chapters are fully authored in their own files.
4. Run `cd backend && npm run content:validate` and `npm run audit-narrative`. The audit must report the expected chapter/choice/terminal counts and no unreachable chapters, dangling edges, or cycles. If the terminal set changes, update `expectedTerminals` in `buildNarrativeGraph` (currently `[4, 5, 14, 20]`) and the test expectations; the loader rejects any graph whose terminals differ.
5. Update `backend/test/expansion-content.test.js` and `backend/test/narrative-loader.test.js` for the new counts and metadata, then run:

```bash
node --test test/expansion-content.test.js test/narrative-loader.test.js
```

6. Update NARRATIVE.md and the expansion package README. Do not add a `chapters` table or a second narrative source without also updating the runtime loader and tests. The schema intentionally has no chapters table.

Adding a chapter to the six-chapter baseline itself is a different, larger change: it changes `narrativeData.js`, the opt-out graph, and the baseline counts. Keep additive expansion content separate from baseline edits so the six-chapter story remains stable and the opt-out path keeps its existing prefixes.

## The PDF

The PDF is a fixed asset. `GET /novel.pdf` streams it with `Content-Disposition: inline`. The browser's PDF viewer renders it. There is no live route that extracts chapters from the PDF or feeds it into the graph. The twenty interactive chapters are authored JSON in `backend/src/narrativeData.js` and the expansion package; they are not PDF extractions. If you want the PDF to become the source of truth, that is a content-ingestion project with its own validation and migration plan; it is not a small change.

## Design/outline files

`content/chapters/*.md` are design documents, not data. They contain prose, choice previews, and developer notes. Nothing in `backend/` or `frontend/` reads them. They share characters and themes with the PDF but not the code graph's premise.
