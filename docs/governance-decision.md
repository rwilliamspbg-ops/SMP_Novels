# Chapter 2 Governance Vote — Decision and Spec

**Status:** Decision record for the demo/prototype. Scope: `G-2029-047`, chapter 2. This PR is documentation only; it adds no schema, route, or UI behavior.

**Decision:** The chapter-2 vote is a **narrative device**, not a product governance mechanic. The reader's choice is the story state. The `governance_votes` row is a per-user mirror/audit record. The tally is a diagnostic count, not a result. No quorum, expiry, weight, observer decision, or consensus outcome exists or is claimed.

## 1. Verified behavior

### 1.1 What the code does

| Area | Current implementation | Source |
|---|---|---|
| Vote row | `governance_votes(id, proposal_id, user_id, option_id > 0, voted_at)`, `UNIQUE(proposal_id, user_id)`, index on `proposal_id`. No weight, nonce, `created_at`, status, close time, proposal table, or options table. | `backend/src/database.js:125-135` |
| Story choice | `POST /choice` validates the chapter/choice, updates `readers_progress`, inserts a `PLAYER_MADE_CHOICE` event, and upserts the vote with `optionId = choice.optionId` (1 or 2). It requires `current_chapter === chapterId`, so it returns 409 after the reader advances. | `backend/src/database.js:189-274` |
| Standalone vote | `POST /governance/vote` requires a session but validates only that `proposalId` is non-empty and `optionId` is an integer > 0. It upserts the same `(proposal_id, user_id)` row and returns the tally. It does not check the proposal, the option set, the reader's chapter, or progress. | `backend/src/server_fastify.js:200-207`, `backend/src/database.js:321-337` |
| Tally | `GET /governance/tally/:proposalId` requires a session and returns `{ proposalId, options: [{ optionId, count }], total }`. It groups by `option_id`; there is no metadata, status, percentage, winner, eligibility, or quorum. | `backend/src/database.js:303-319`, `backend/src/server_fastify.js:196-198` |
| Audit | `/choice` inserts `narrative_events` with chapter, choice index, choice text, and next chapter. Standalone `/governance/vote` inserts no event. `voted_at` is overwritten on change, so first-cast time is lost. | `backend/src/database.js:241-253`, `255-265` |
| Reset | `/api/restart` deletes the user's `governance_votes` and `readers_progress`. The user's vote row is gone; the global tally no longer includes that vote (it may still include other users'). | `backend/src/server_fastify.js:239-246` |
| Story | No route or query reads the tally to choose a chapter. `nextChapter` is fixed in `narrativeData.js`. | `backend/src/narrativeData.js:24-39` |

The running `app.js` renders the chapter-2 vote panel as informational and uses the chapter choice buttons as the controls; `interactiveElement.options` is not rendered by that path. The unused `main.js` renderer is not loaded. This spec therefore treats the two chapter choices as the option set.

### 1.2 Observed probe (2026-12-05, test database)

A direct API probe (not a committed test) showed:

- Chapter 2 option 1 → chapter 4; `decisionsMade = {"1":0,"2":0}`; tally option 1 count 1.
- `POST /governance/vote` option 2 → 200; tally becomes option 2 count 1; `decisionsMade` is still `{"1":0,"2":0}` and `currentChapter` is still 4. The recorded vote and the story branch now disagree.
- Option 99 → 200; the same row is replaced, so the tally shows only option 99 count 1 while the story branch is still 4.
- Unknown proposal `G-999-999` → 200 and a tally row; there is no proposal registry.
- Anonymous tally → 401.
- `/api/restart` → 200; the user's vote is removed (in the isolated probe the tally was empty) and progress returns to chapter 1 with `decisionsMade = {}`.

These are the concrete reasons the metadata and semantics below matter. The standalone endpoint is currently a second writer for the vote row, but not for the story.

### 1.3 Claim reconciliation: design docs vs runtime

| Claim in docs/content | Runtime reality | Action |
|---|---|---|
| BFT / Byzantine fault tolerance | No consensus protocol, replicas, or fault tolerance; one Fastify process and one PostgreSQL. In-world prose may use the term; the product must not. | Label as fiction if kept in content; do not expose as a system feature. |
| 67% consensus, 85% supermajority, 24-hour window, 1-hour time-lock | No thresholds, close time, or time-lock code. | Fiction/design only; do not describe as behavior. |
| `backend/src/governanceStore_redis.js`, `frontend/src/governance.js`, `frontend/src/interactiveElements_addon.js` | These files do not exist in the current tree (they appear in archived v3.3 docs and the chapter-3 design file). No Redis in the runtime path. | Remove/rename as current references; do not link to them as implemented. |
| `narrative_events` is an "append-only audit/event log for choices and votes" | It records `/choice` choices, not standalone votes; the vote row is mutable. | Correct the wording if audit is claimed. |
| "A reader can change their choice/vote" | The story choice cannot be replayed after advancing. Only the standalone endpoint can change the recorded vote, and it does not change the branch. | Correct the wording in `NARRATIVE.md`/`ARCHITECTURE.md`. |
| "The vote endpoint and the narrative choice both record votes" | True, and that is the divergence risk. Only the narrative choice advances the story. | Keep, but state the single-story-authority rule. |

## 2. Decision and rationale

**D1 — Narrative device.** The vote is a diegetic prompt and a branch selector. The chapter-2 choice is the story state. The vote row is a per-user mirror and, if needed, audit evidence. The tally is a count for debugging or optional flavor; it is not a decision.

**D2 — Single story authority.** For `G-2029-047`, `/choice` is the story path. The vote row is a projection. If the standalone endpoint is retained, it must not be used to infer or change story state. Recommended follow-up: reject standalone votes for narrative-bound proposals and validate option IDs against the proposal definition. This PR records the invariant; it does not implement the guard.

**D3 — No product-mechanic semantics in wave 2.** No quorum, expiry, weight, observer decision, or result. Do not add BFT, Redis, real-time, or DAO labels to the demo.

Why narrative:
- The branch is already the choice. A tally cannot add a story outcome without a second, unowned decision rule and a mapping from aggregate to chapter.
- There is no defined electorate. Registration is open and identity is unverified; "one account one vote" is not "one person one vote". Any quorum or threshold would be gameable by account creation.
- There is no authority or consequence. Nobody can act on a result, so a "result" would be decorative or arbitrary.
- BFT/quorum imply trust assumptions the app does not have: consensus among replicas, verified identities, fault handling, and a defined protocol. A single row in one PostgreSQL database is not a DAO.
- A per-vote observer view creates privacy and audit burden for a demo with no user need.
- The content design wants the *theme* of governance. A per-user choice delivers that without pretending to be a decentralized system.

Revisit only if there is a named product need for a group decision with external consequences, a defined electorate/eligibility rule, a lifecycle and close process, an owner for the result, a privacy/security review, and tests for quorum/expiry/tie/audit. Then write a separate spec and implement it. In-world flavor can remain.

## 3. Vote metadata: what is kept, what is not, and why

### 3.1 Current record

| Field | Current meaning | Note |
|---|---|---|
| `id` | Surrogate row id | Not exposed as a stable ballot id. |
| `proposal_id` | Proposal string, e.g. `G-2029-047` | Free text; no registry or version. |
| `user_id` | Authenticated reader id | Derived from the session, never the request body. |
| `option_id` | 1-based option selector | Only checked as an integer > 0; not checked against the proposal's options. |
| `voted_at` | Database `NOW()` at the last write | Overwritten on change; first-cast time is not preserved. |

There is no `weight`, `nonce`, `created_at`, `updated_at`, `proposal_version`, or history table.

### 3.2 Minimum fields for a per-user mirror

For the demo, keep the existing row. The minimum contract for a per-user mirror is:

- `proposal_id` — stable and known; version it (`proposal_version` or an options hash) if the option set can change.
- `voter_id` — the session's `users.id`; never a client-supplied id.
- `option_id` — validated against the proposal's option list; stable option ids, not labels.
- `cast_at` and `updated_at` — if first-cast and last-change times both matter. Current `voted_at` can serve as `updated_at`, but it cannot be both.
- `proposal_version` / `options_hash` — recommended so old votes are not reinterpreted after option text or order changes.
- `idempotency_key` — optional; see 3.3.
- `weight` — omit. If a product later needs weight, it must be server-computed from a verified eligibility rule, never client-supplied.
- History — if changes must be auditable, add an append-only history table. The current single row cannot show what changed or when it first happened.

Do not store client timestamps, IP addresses, user agents, raw tokens, free-form text, or a client-supplied weight. None is needed for the demo, and several increase privacy/security burden. If an audit requirement forces IP/UA retention, put it in a separate controlled store with a retention rule, not in the tally path.

What must be kept for the demo: the vote row plus the reader's `decisions_made` and the `PLAYER_MADE_CHOICE` event. The vote row alone cannot reconstruct the branch, and the progress row alone does not record the option label. Keep the option definition/version if labels can change.

Retention: `/api/restart` deletes the user's votes. There is no separate retention policy. If audit is required, define retention, access, and deletion rules before adding the data.

### 3.3 Nonce

A nonce is **not** authentication, anonymity, or tamper-proofing. It only makes a resubmission idempotent and can help distinguish a retry from an intentional change. The current `UNIQUE(proposal_id, user_id)` plus upsert already prevents duplicate rows; repeated requests for the same option are harmless, and conflicting requests are last-write-wins. That is acceptable for a last-write-wins per-user mirror.

If votes become append-only and immutable (one cast, no changes), you need a server-assigned ballot id, server time, an explicit cast/change policy, and a reason to accept a particular trust model. Signatures or commit-reveal are only needed if you require a specific property such as coercion resistance or verifiability; they are a different product, not this demo.

### 3.4 Weight

The current implicit weight is **1 per account**. That is a policy, not a property: open registration means many accounts can represent one person, and there is no identity proofing. Do not display weighted language ("your vote carries…") or use weight in any claim unless eligibility is verified. If weighted voting is ever required, compute weight server-side from a verified eligibility source; a client-supplied weight is a vulnerability. Do not add a weight column just to make the schema look more like a DAO.

### 3.5 What must be kept

Keep enough to answer: who voted, for which proposal version and option, when it was first cast and last changed, and what story branch resulted. Keep the vote row, the progress/decision row, and the choice event. Keep the option definition/version if labels can change. If you need an audit of changes, add a history table rather than trying to reconstruct history from a mutable `voted_at`.

## 4. Aggregation, quorum, expiry, and observer views

### 4.1 Current semantics

- **Aggregation:** `COUNT(*)` per `option_id` and a total. No eligible denominator, no turnout, no percentages, no winner, no status. It includes any stored option/proposal, including the observed option 99 and unknown proposal rows.
- **Quorum:** none. There is no minimum turnout or approval threshold and no eligibility set.
- **Expiry:** none. Votes persist until `/api/restart` or deletion; there is no `closes_at` or open/closed state.
- **Observer:** any logged-in reader can read the tally. There is no observer/admin role, no per-vote list, no audit of changes, and no real-time feed. Only aggregates are exposed; there is no public per-vote endpoint. There is no push path (no Redis/queue); polling or manual refresh is the only option.
- **Story:** the tally is not an input to branching. Changing it cannot change the ending.

### 4.2 If it becomes a product mechanic (proposal, not implemented)

Define a proposal with: stable id and version; question; options with stable ids, labels, and order; an eligibility rule; `opens_at`/`closes_at`; quorum; a decision rule; result visibility; and status.

**Lifecycle:** `draft → open → closed → decided | no-quorum | tied | expired`. Use server time; the close time is immutable after opening. Late votes are rejected (for example 409) and are not counted; idempotent retries must not bypass the close. One current choice per voter per proposal; changes are allowed only while open, and the last valid change before close counts (or use an append-only ballot policy if that is the chosen rule). Define abstention/non-voting and the denominator explicitly.

**Aggregation:** per-option counts, cast votes, eligible voters, turnout, and percentages of cast (label the denominator). Store an immutable result snapshot at close, or explicitly accept last-write-wins only until close. No winner before close/quorum.

**Quorum:** evaluate minimum voters and/or minimum share of eligible at close. Below quorum is `no-quorum`, not automatically `rejected`, unless the policy says so. No result is announced without quorum.

**Tie:** define the rule in advance. For a demo/narrative product, prefer `no-decision` over an arbitrary tie-break. If a tie-break is used, document it and display it.

**Expiry:** enforce `closes_at` server-side; ignore client time. After close, reject mutations and freeze the result. Late voters see the closed result, not a chance to change it.

**Observer:** separate authorization (admin/observer), read-only. Publish aggregates by default; show per-vote detail only to an authorized observer, with audit and a privacy rule. Include proposal metadata, status, turnout, and change history; paginate. There is no push path in this architecture, so use polling/manual refresh; do not promise real-time. Admin actions are audited. If the proposal declares public voting, disclose that votes are visible; otherwise aggregate or pseudonymize.

**Consequences:** if the vote is story-bound, use one deterministic mapping from result to story transition, and do not also apply a per-reader branch for the same beat. If the result is global, define how abstentions, late votes, and never-voted readers are handled, and who is authorized to act on the result.

**Identity:** open registration means account-based voting. Call it "one account one vote", not "one person one vote". Verified identity/eligibility is a separate requirement with its own security review.

**Failure:** if the result cannot be computed, show no result rather than a default winner. Preserve votes and alert. A failed close must not silently become a result.

## 5. Migration and backward compatibility

- Additive changes only for now. No destructive changes, renames, or data reinterpretation. Keep `voted_at`.
- If adding `cast_at`/`updated_at`: add nullable, backfill from `voted_at`, then add `NOT NULL` if desired. If adding `proposal_version`: nullable, backfill `'1'`, then constrain. If adding an idempotency key: nullable plus a unique index on `(proposal_id, voter_id, idempotency_key)` where the key is present. If adding weight: add it only with a documented eligibility rule and a default; do not backfill a fake weight for existing votes.
- If a proposal/options table is introduced, backfill it from `narrativeData.js` (the only current definition), keep `proposal_id` text for existing rows, and do not rewrite old votes unless the option mapping is explicit and tested. If option ids change, run an explicit re-map migration, never a silent reinterpret.
- `initializeSchema()` is idempotent but is not a migration runner. Its only compatibility guard is the `readers_progress.version` check. Add an explicit schema-version/migration table and a tested runner before any ALTER, take a backup, and test against both an empty database and a database containing legacy rows.
- Adding response fields is non-breaking. Restricting or removing `/governance/vote` is a behavior/breaking change; keep a deprecation window or version it. The current UI does not call the standalone endpoint, but `frontend/src/bridge.js` exposes it and external clients may.
- Existing votes remain valid for the current proposal version. If labels change, do not reinterpret old votes; version the proposal. If a result snapshot is added later, backfill it from the votes or mark old proposals as "no result".
- `/api/restart` deletes votes, so backup/restore must include `governance_votes`. Rollback: old code ignores new nullable columns; avoid dropping columns/constraints until a later release, and restore from backup if a migration fails.

## 6. Tests and acceptance criteria

These are the tests the decision needs. Several are currently red by design because the behavior is not implemented or is intentionally out of scope; the probe in 1.2 is evidence for G1, G5, and G6.

| ID | Test | Expected |
|---|---|---|
| G1 | Chapter 2 option 1 → check tally/progress; then standalone vote option 2 → check both | Story branch remains 4; either the vote and branch stay consistent, or the spec explicitly allows divergence and labels the standalone vote non-authoritative. Currently they diverge; the decision is to make `/choice` authoritative and reject standalone votes for this proposal. |
| G2 | Same user votes the same option 3 times; then changes option | One row per user/proposal; total does not double; a change updates the row (and history if added). |
| G3 | Anonymous vote/tally; user A tries to vote as user B | 401 without a session; 401/403 for another user's id; the session user is always used. |
| G4 | Three users split 2/1 | Counts 2/1, total 3; stable option order; no winner/status field unless the product defines one. |
| G5 | Unknown proposal, option 0, option 99, non-integer | Decide and test the contract: 404 for unknown proposal, 422/400 for unknown option, 400 for malformed input. Currently 200 for all of them. |
| G6 | Change the tally after a branch | `nextChapterId` and `decisionsMade` do not change; no code path reads the tally for story control. |
| G7 | Server process restart; `/api/restart` | Process restart preserves the user's vote/progress; `/api/restart` clears both, so that user's vote no longer contributes to the tally (with only that user, the tally is 0). |
| G8 | Migration from the current schema; legacy row | Additive migration preserves the row, backfills new fields, and the unique key still holds. |
| G9 | Concurrent votes for one user and two users | One row per user for simultaneous same-user votes; two users produce two rows; no lost update beyond the documented last-write-wins rule. |
| G10 | Vote history (if added) | Every change is recorded; first-cast and last-change times are both available; no silent overwrite. |
| G11 | Observer view (if added) | Reader 403; admin/observer 200; read-only; no vote mutation; per-vote visibility follows the privacy rule. |
| G12 | Expiry/quorum/tie (product variant only) | Before close: vote counts. After close: 409 and no mutation. Below quorum: no result. Tie: the documented outcome. |
| G13 | Docs/claims check | README/NARRATIVE/ARCHITECTURE/UI say "per-user, not global consensus"; no BFT/quorum/observer/real-time claim unless implemented. |
| G14 | Secret scan | `npm run scan:secrets` and `npm run test:secrets` pass; no secrets in the PR. |

Acceptance for this wave:

- The doc matches the code and tests; no claim exceeds what is implemented.
- The decision is unambiguous: narrative device for the demo, with a clear trigger for revisiting.
- A product-mechanic migration is justified only by a named need, a defined electorate, a lifecycle, an owner, a privacy/security review, and the tests above.
- Every new feature has a test that would fail if the feature were removed (ROADMAP definition of done).
- The demo is not labeled BFT, consensus, quorum, DAO, or real-time unless those behaviors exist. In-world flavor can use the language if it is clearly fiction.

## 7. Scope of this PR and follow-ups

**This PR:** adds `docs/governance-decision.md`; corrects the changeability/audit claims in `NARRATIVE.md` and `ARCHITECTURE.md`; records the decision in `ROADMAP.md`. No code, schema, or UI changes.

**Follow-ups (separate PRs), in order of value:**

1. Single-writer guard: reject `/governance/vote` for narrative-bound proposals, validate proposal/option ids, and add G1/G5 tests.
2. Timestamps/history: add `cast_at`/`updated_at` and, if audit is required, an append-only history table; add G8/G10 tests.
3. Observer view: only if a real product need appears; separate authorization, read-only aggregate/per-vote policy, and G11 tests.
4. Product mechanic: only after the trigger in section 2, with a new spec covering eligibility, lifecycle, quorum, expiry, tie-break, result storage, and consequences.