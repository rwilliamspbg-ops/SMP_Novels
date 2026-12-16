# Visual Novel backend

Mounted by `backend/src/server_fastify.js` with the existing Fastify/PostgreSQL
stack. Content is read-only; the backend never executes content or user code.

## Endpoints

| Method | Path | Auth | Purpose |
| --- | --- | --- | --- |
| GET | `/api/visual-novel/content` | no | Read-only manifest + scenes |
| GET | `/api/visual-novel/state` | yes | Current run/scene; creates the run on first read |
| POST | `/api/visual-novel/choice` | yes | Record a choice, advance, upsert a vote, or reach an ending |
| POST | `/api/visual-novel/restart` | yes | Delete the reader's active run |

### POST /api/visual-novel/choice

Body: `{ "sceneId": "ch-01-open", "choiceId": "examine-terminal", "voteOption?: 1|2 }`
(`choiceId` may be a numeric 0-based index as `choiceIndex`/`choice`.)

Response includes `run`, `scene` (the scene to render), `next` (next scene, or
the ending scene when the choice reaches one), `ending`
(`{ id, chapter, title, text }` or null), `vote`
(`{ proposalId, optionId, votedAt, tally }` or null), and `chapter`.

- The requested scene must be the run's current scene; an unknown scene/choice
  is `400`, a stale but valid scene is `409`, and an ended run is `409`.
- When the choice carries a `voteOption` (or the scene vote supplies one), the
  backend upserts `governance_votes` for that reader/proposal. `G-2029-047`
  options are 1/2.
- A choice whose target is an ending sets `run.ending` to the ending chapter,
  `next` to the ending scene, and returns the ending object.
- Choices whose `next` is a client-side link
  (`{ type: "link", href: "/", label: ... }`) are rendered by the frontend and
  return `409` if POSTed (they do not advance the run).

### Content shape

`content/visual-novel/manifest.json` + `scenes/ch-XX.json` (each file may hold
one scene or an array of scenes for a chapter). The manifest lists chapters and
scene IDs; the loader also accepts a `scenes` list of file paths, IDs, or inline
objects and falls back to scanning `scenes/*.json`.

Loaded scenes expose the authored shape (`choices`, `vote`, `ending`) plus
runtime-normalized copies:

- `resolvedChoices` — choices with string/link `next`, parsed `link`,
  `voteOption`, and `ending` normalized to `{ id, chapter, title, text }`.
- `endingInfo` — normalized ending for numeric (`4`/`5`) or boolean endings.
- `voteInfo` — normalized vote options with numeric ids and `voteOption`.

The service uses the normalized copies; the API returns both so clients can use
the authored shape. The validator enforces resolvable edges, vote option
consistency, chapter 1 `codeBeat: "chapter1_framepool"`, and chapter 2
`G-2029-047` options 1/2. Unreachable scenes and loops are warnings.

`vn_runs` has one row per reader (`user_id` primary key), current chapter/scene,
choice/flag JSONB, ending chapter, version, and timestamps. Every mutation runs
in a transaction with `FOR UPDATE` on the run row; votes use an upsert on
`(proposal_id, user_id)`.

## Tests

```sh
cd backend
DB_HOST=/var/run/postgresql DB_USER=ryan DB_NAME=interactive_novel_test \
  node --test test/vn.test.js
```

The test uses `app.inject`, a temporary fixture content tree, a test user/session,
and the dedicated `interactive_novel_test` database. It also validates the real
`content/visual-novel` tree when present and serves `/visual-novel/` from
`frontend/visual-novel` when that shell exists (otherwise a fixture static root
is used for the mount test). Set `VN_TEST_DB_NAME` to target another database.