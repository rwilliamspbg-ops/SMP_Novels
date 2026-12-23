# The Brass Protocol — unified content

One product, one content model: a third-person techno thriller whose
prologue + chapters 1–5 prototype is playable as a visual novel, with the
40-entry manuscript and 20-chapter graph retained as canonical full scope.

This directory is the content owner's deliverable. `frontend/**` is owned by
the app child and consumes this manifest; `content/walkthrough` and
`content/visual-novel` are read-only canon sources.

Runtime art now includes the full prologue + F1–F12 background set (13
backgrounds, 16 portraits, 2 fallbacks); `/walkthrough/` consumes all 13
backgrounds, while the `/novel/` playable prototype remains ch1–5.

## Files

| Path | Purpose |
| --- | --- |
| `manifest.json` | Playable unified content: `prologue` + 14 VN scenes (15 entries), 6 chapters, 6 canonical manuscript entries, endings 4/5, vote `G-2029-047`, one code beat, 5 characters, art/audio/mood keys, counts, hashes. |
| `canon-map.json` | Full canon map: 40 manuscript entries, 20 graph chapters / 34 choices / 4 endings / 14 code beats, 14 VN scenes / 27 choices, 1 canonical handoff, 62 edges, scope markers, orphan report, hash checks, source pins. |
| `schema/content.schema.json` | JSON Schema draft-07 contract for `manifest.json`. |
| `prototype/prose.json` | Hand-normalized third-person prose for the 14 VN scenes, with `proseSha256` and `sourceTextSha256`. DS-1 records direct speech that retains second-person address. |
| `bodies/*.json` | Canonical manuscript bodies (`prologue`, `ch-01`…`ch-05`) with sha256. |
| `bodies/scenes/*.json` | Normalized prototype scene bodies with sha256 and source-text hash. |
| `tools/build.mjs` | ESM builder. Reads the read-only canon sources and the hand-normalized prose; writes `manifest.json`, `canon-map.json`, and all bodies. Deterministic (2-space, stable key order, trailing newline). |
| `validate.cjs` | Node stdlib validator: schema validation plus 300+ cross-checks against the canon sources, art manifest, hashes, targets, orphans, scope markers, and digest. |
| `package.json` | Local scripts: `npm run build`, `npm run validate`, `npm run check`. |

## Build and validate

```sh
cd content/unified
npm run build      # regenerate manifest.json, canon-map.json, bodies/
npm run validate   # schema + canon cross-checks
npm run check      # build then validate (deterministic rebuild)
```

`validate.cjs` exits 0 with `PASS — N checks, 0 errors, 0 warnings` and 1 on
any failure. It never modifies canon sources or `frontend/**`.

## Manifest contract (app adapter)

- `startEntry: "prologue"`; entries are ordered `prologue`, then the 14 VN scenes.
- Each playable entry has `body: { ref, sha256 }` relative to this directory
  (`bodies/…` or `bodies/scenes/…`), `art: { background, portrait, mood, ambient }`,
  `choices` with `targetKind: "scene" | "link"` and resolved `targetId`, optional
  `vote`, `ending`, `codeBeat`, `journal`, `alt`, and `normalization`.
- Choices with `targetKind: "link"` are client-side exits to the Simulation
  (`href: "/"`) and are marked `prototypeOnly`. They are not unified entries.
- `chapters` is the six-entry chapter map (Prologue + ch1–5); `canonicalEntries`
  is the six canonical manuscript entries (prologue + ch1–5) for full-scope
  integration and is not the playable list.
- `endings` maps `"4"`/`"5"` to terminal ledger entries; `votes` carries
  `G-2029-047`; `codeBeats` carries `chapter1_framepool`.

## Counts

- 15 playable entries (1 prologue + 14 scenes), 14 VN scenes, 6 chapters.
- 28 entry choices: 27 VN prototype choices + 1 canonical prologue handoff.
- 6 canonical manuscript entries; 34 manuscript entries full-only.
- 20 graph chapters, 34 graph choices (9 prototype / 25 full-only), 4 endings
  (2 prototype / 2 full-only), 14 code beats (1 prototype / 13 full-only).
- 2 votes: `G-2029-047` prototype, `G-2029-051` full-only.
- 5 characters (full cast), 13 backgrounds, 12 portraits, 12 moods, 29 audio keys.
- 1 prototype-only scene (`ch-03-bridge`), 2 prototype-only link choices,
  1 prototype-only ending pair (4/5 are prototype; 14/20 full-only).
- 78 prototype-only markers in the canon map; 62 edges; 0 orphans.

## Scope rules

- Prototype scope is prologue + ch1–5 only. Manuscript chapters 6–38/epilogue,
  graph chapters 8–20, endings 14/20, vote `G-2029-051`, and all other code
  beats are `full-only` / `prototypeOnly` markers, never placeholders.
- `ch-03-bridge` is prototype-only (no manuscript entry); its anchors are
  `ch-05`, and its two links are client-side exits to the Simulation.
- The 40-entry manuscript and 20-chapter graph remain canonical for full scope;
  this manifest is the ch1–5 slice with stable ids, hashes, and targets.

## Unverified / handoff

- Real-route E2E (app server, `/content/unified` + `/novel/assets` serving),
  browser console errors, axe/accessibility, and performance budgets are the
  app child's/parent's integration checks; this validator validates the content
  contract and canon, not the running app.
- The art manifest and procedural fallbacks are owned by the art child; the
  validator checks the art manifest files/hashes and prototype art key
  resolution read-only.
- `canon-map.json` source pins are recomputed by the validator; full-scope
  chapters 8–20 are represented by canon entries, not by playable content.