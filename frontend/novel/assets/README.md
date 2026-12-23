# Unified novel art assets — The Brass Protocol

Canonical art root for `frontend/novel/` (art workstream ownership). This
directory contains the prologue + F1–F12 backgrounds, five character
portrait/expression sets, one neutral-witness stand-in, and deterministic
fallbacks. All runtime art is self-contained SVG using only the seven-color plan
palette.

**Status:** Phase 1 ch1–5 plus the F6–F12 background slice, generated and
validated 2026-12-22.
**Scope:** prologue + F1–F12 backgrounds (13). Audio, optional key art, and full
40-entry playable integration remain.
**Ownership:** `frontend/novel/assets/**` and `docs/art/unified-style.md` are the
art child's. `frontend/visual-novel/**` (including its 22 assets) is read-only
reference and was not modified.

---

## Contents

| Path | Count | Notes |
|---|---:|---|
| `backgrounds/` | 13 | `prologue` + F1–F12, 1920×1080, 16:9, full-bleed |
| `portraits/` | 16 | 5 characters × 3 expressions + `witness-neutral`, 640×800, 4:5, transparent |
| `fallbacks/` | 2 | deterministic generic background + generic portrait |
| `manifest.json` | — | 31 runtime assets with bytes/SHA-256, palette, families, characters, contact-sheet hash |
| `contact-sheet.svg` | 1 | visual review/contact sheet, not a runtime asset |
| `README.md` | — | this file |

Total runtime payload: **413,505 bytes (403.8 KiB)** across 31 assets.
Largest background: `prologue` at 48,653 B. Largest portrait: `echo-cascade` at
8,760 B.

---

## Quick resolution

1. Load `manifest.json`.
2. Look up the content art key (for example `f1-machine-hall` or `elias-focused`).
3. Use `assets[].file`, resolved relative to `manifest.json`.
4. If the key or file is missing, or the SVG fails to parse/load, use
   `generic-background` or `generic-portrait` respectively. Never fetch from a
   network or an external URL.

There are no runtime `<image>`, `<script>`, `<foreignObject>`, external `href`,
or network references in any runtime asset. All internal gradients/filters use
same-file `url(#id)` references.

---

## Manifest

Top-level fields:

- `schemaVersion` — `2.0.0`
- `project`, `mode` (`novel`), `generatedAt`, `generator`
- `palette` / `canonicalPalette` — the seven canonical hex values
- `families` — prologue + F1–F12 metadata (`sceneFamily`, `motif`, `ambient`, `accent`)
- `characters` — character metadata and expression lists (including `witness`)
- `assets` — 31 runtime entries
- `review.contactSheet` — `contact-sheet.svg` size/SHA-256 (review artifact)

Each runtime entry carries: `key`, `type` (`background` | `portrait` | `fallback`),
`file`, `alt`, `motif`, `dimensions`, `viewBox`, `aspectRatio`, `format`,
`bytes`, `sha256`, `palette`, `transparent`, `reducedMotionSafe`,
`animatedLayers`. Backgrounds add `sceneFamily`, `ambient`, and `accent`;
portraits add `character`, `characterName`, and `expression`.

`bytes` and `sha256` are computed over the exact UTF-8 SVG bytes written to disk.
Regenerate after any edit; never hand-edit an SVG without re-running the
generator and validator.

---

## Asset inventory

Short SHA-256 prefixes are for human review; the manifest has the full 64-character
digests. Full hashes are authoritative.

| Key | File | Type | Dimensions | Bytes | SHA-256 (prefix) |
|---|---|---|---|---:|---|
| `prologue` | `backgrounds/prologue.svg` | background | 1920×1080 | 48,653 | `f77c4611e5ceb7ff` |
| `f1-machine-hall` | `backgrounds/f1-machine-hall.svg` | background | 1920×1080 | 32,026 | `a59ace224dad1dbc` |
| `f2-quorum-chamber` | `backgrounds/f2-quorum-chamber.svg` | background | 1920×1080 | 22,229 | `81c00201c7832e25` |
| `f3-null-sink-relay` | `backgrounds/f3-null-sink-relay.svg` | background | 1920×1080 | 28,851 | `9624f601b1dc4883` |
| `f4-glass-office` | `backgrounds/f4-glass-office.svg` | background | 1920×1080 | 15,007 | `ce8e30f3ad0001e4` |
| `f5-green-engine-room` | `backgrounds/f5-green-engine-room.svg` | background | 1920×1080 | 27,301 | `6ad1f9d7223c2c91` |
| `f6-quorum-rings` | `backgrounds/f6-quorum-rings.svg` | background | 1920×1080 | 21,034 | `429192a0122c` |
| `f7-mirror-shards` | `backgrounds/f7-mirror-shards.svg` | background | 1920×1080 | 19,242 | `9e7d9ccf9f31` |
| `f8-triage-grid` | `backgrounds/f8-triage-grid.svg` | background | 1920×1080 | 36,188 | `fcfb48c77b4c` |
| `f9-audit-stack` | `backgrounds/f9-audit-stack.svg` | background | 1920×1080 | 13,778 | `df73dc2f4356` |
| `f10-ledger-graph` | `backgrounds/f10-ledger-graph.svg` | background | 1920×1080 | 20,597 | `6f7b61459d4b` |
| `f11-quantum-fringe` | `backgrounds/f11-quantum-fringe.svg` | background | 1920×1080 | 15,939 | `b7ba2d2c2696` |
| `f12-court-sunrise` | `backgrounds/f12-court-sunrise.svg` | background | 1920×1080 | 10,552 | `b80cf8b5016d` |
| `elias-neutral` | `portraits/elias-neutral.svg` | portrait | 640×800 | 5,046 | `a3fc5c6cc5350888` |
| `elias-focused` | `portraits/elias-focused.svg` | portrait | 640×800 | 5,047 | `87b5d6a4d3cb7afe` |
| `elias-alert` | `portraits/elias-alert.svg` | portrait | 640×800 | 5,428 | `6818fda3386f138d` |
| `priya-neutral` | `portraits/priya-neutral.svg` | portrait | 640×800 | 5,230 | `3806fb941f5cb8bd` |
| `priya-holo` | `portraits/priya-holo.svg` | portrait | 640×800 | 5,133 | `a4410ef745764875` |
| `priya-glitch` | `portraits/priya-glitch.svg` | portrait | 640×800 | 5,829 | `b9d1ed763b881edd` |
| `marcus-neutral` | `portraits/marcus-neutral.svg` | portrait | 640×800 | 7,967 | `7451f5364bc111fb` |
| `marcus-helm` | `portraits/marcus-helm.svg` | portrait | 640×800 | 7,818 | `4dc69b5992feb360` |
| `marcus-grit` | `portraits/marcus-grit.svg` | portrait | 640×800 | 7,933 | `10aedad9988e24fc` |
| `echo-neutral` | `portraits/echo-neutral.svg` | portrait | 640×800 | 7,349 | `b17f19dd724ab46a` |
| `echo-murmur` | `portraits/echo-murmur.svg` | portrait | 640×800 | 7,581 | `5166bd21f7873b66` |
| `echo-cascade` | `portraits/echo-cascade.svg` | portrait | 640×800 | 8,760 | `ebc9d71eb6c87308` |
| `thorne-neutral` | `portraits/thorne-neutral.svg` | portrait | 640×800 | 3,966 | `9342756bf0175da1` |
| `thorne-coat` | `portraits/thorne-coat.svg` | portrait | 640×800 | 4,688 | `9b68e955c79f9f3e` |
| `thorne-offer` | `portraits/thorne-offer.svg` | portrait | 640×800 | 5,083 | `26c8a4a37119e734` |
| `witness-neutral` | `portraits/witness-neutral.svg` | portrait | 640×800 | 3,551 | `8bbe47bd7878e41a` |
| `generic-background` | `fallbacks/generic-background.svg` | fallback | 1920×1080 | 4,101 | `b6ddea94d6e67ae2` |
| `generic-portrait` | `fallbacks/generic-portrait.svg` | fallback | 640×800 | 1,598 | `1d9e6240bb27ea67` |

Character sets:

- **Elias Vance** — `neutral`, `focused`, `alert`
- **Priya** — `neutral`, `holo`, `glitch`
- **Marcus** — `neutral`, `helm`, `grit`
- **The Echo** — `neutral`, `murmur`, `cascade`
- **Thorne / OmniCorp** — `neutral`, `coat`, `offer`
- **Neutral witness** — `neutral` (stand-in for ledger/witness beats)

---

## Fallback and integration contract

### Runtime fallbacks

- Missing background → `generic-background` (1920×1080 deterministic gear/data ring).
- Missing portrait → `generic-portrait` (640×800 neutral gear/coat silhouette).
- Malformed SVG, failed load, or unsupported format → the same two fallbacks.
- The app should log the fallback once (not per frame) and continue; the fallback
  must not look like a finished scene in normal play, but must keep the scene legible.

### Integration point (app/content children)

The app/content children own `frontend/novel/src/**` and `content/unified/**`; this
directory only supplies the asset contract. The intended resolver:

1. Content supplies art keys, not file paths where possible.
2. The app resolves keys through `manifest.json`.
3. Missing keys use the fallbacks above.
4. Legacy VN paths are mapped by the adapter, not loaded directly as canonical art.

Mapping from the existing VN pilot content to the unified keys:

| VN content key / path | Unified key |
|---|---|
| `ch-01-machine-hall` | `f1-machine-hall` |
| `ch-02-quorum-chamber` | `f2-quorum-chamber` |
| `ch-03-null-sink-relay` | `f3-null-sink-relay` |
| `ch-04-glass-office` | `f4-glass-office` |
| `ch-05-green-engine-room` | `f5-green-engine-room` |
| `elias-neutral` | `elias-neutral` |
| `elias-focused` | `elias-focused` |
| `priya-holo` | `priya-holo` (use `priya-neutral` for a non-holo state) |
| `marcus-helm` | `marcus-helm` (use `marcus-neutral` for a non-helm state) |
| `echo-murmur` | `echo-murmur` (use `echo-neutral` for a calm state) |
| `thorne-coat` | `thorne-coat` (use `thorne-neutral` for a calm state) |
| `neutral-witness` | `witness-neutral` |
| prologue / cold open | `prologue` |

This mapping is a contract, not a claim that the app/content children have wired
it yet. The app/content integration point is the art resolver described above and
the content `art` object (`background`, `portrait`, `mood`, `ambient`).

### Style seed reuse (read-only)

The 22 VN assets under `frontend/visual-novel/assets/` were used as the style seed
(palette, motif language, line weight, silhouette approach). They were **not**
edited. Observations for the parent/content child:

- Three VN portrait pairs are byte-identical duplicates:
  `portraits/elias.svg` == `visual-novel/portraits/elias-focused.svg`,
  `portraits/priya.svg` == `visual-novel/portraits/priya-holo.svg`,
  `portraits/marcus.svg` == `visual-novel/portraits/marcus-helm.svg`.
- `visual-novel/portraits/thorne-coat.svg` and `neutral-witness.svg` contain
  non-palette shade hexes (`#E8DCC8`, `#141A1D`, `#17131F`, `#07080B`,
  `#14111C`, `#07090A`), contrary to the VN README's seven-color claim. The
  unified set is strictly seven-color.
- The pilot's `green-engine-room.svg` also contains no green hex; "green" is
  diegetic scene naming rendered through the amber-cyan energy core (see style
  bible §5.3).

---

## Validation

From the repo root:

```bash
node scripts/novel-assets/generate.mjs
python3 scripts/novel-assets/validate.py
```

Last run (2026-12-22):

```
The Brass Protocol — unified art validation
  runtime assets: 31 (13 backgrounds, 16 portraits, 2 fallbacks)
  review artifacts: contactSheet
  checks run: 710
  RESULT: PASS — 0 errors, 0 warnings
```

The validator checks manifest JSON shape, byte sizes, SHA-256, XML well-formedness,
declared dimensions/viewBox, `role="img"`, `aria-labelledby` target existence,
non-empty `<title>`/`<desc>`, no external hrefs/network URLs, no runtime
`<image>`/`<script>`/`<foreignObject>`, seven-color-only palettes, portrait
transparency (no full-canvas rect), background full-bleed, coverage (13
backgrounds, 16 portraits, 2 fallbacks), family/character metadata, and the
contact-sheet hash.

---

## Regeneration and change control

- Edit `scripts/novel-assets/generate.mjs`, then run the generator. It writes all
  SVGs, `contact-sheet.svg`, and `manifest.json` deterministically (no timestamps
  inside SVG bytes).
- Run `python3 scripts/novel-assets/validate.py` after every regeneration.
- Do not edit SVGs or `manifest.json` by hand. If a hand edit is unavoidable,
  update `bytes` and `sha256` for every affected entry and the contact-sheet
  review hash.
- `contact-sheet.svg` is a review artifact, excluded from runtime `assets`, but
  its hash is recorded in `manifest.review.contactSheet`.
- Do not modify `frontend/visual-novel/**`, `frontend/novel/src/**`,
  `content/unified/**`, root `package.json`, or `frontend/index.html` from the art
  workstream.

---

## Performance and accessibility notes

- Static SVG only; no animation inside files. Backgrounds expose three named
  groups (`data-layer="back|mid|front"`) for optional scene-director parallax.
  Portraits and fallbacks are fully static (`animatedLayers: 0`).
- Reduced motion: the app should disable parallax, steam, rain, and flicker when
  `prefers-reduced-motion: reduce`; the assets themselves are safe either way.
- No decorative motion behind critical text; backgrounds include a bottom scrim
  for dialogue legibility.
- No autoplay audio; audio is optional/default off per the plan.
- Total runtime payload is 403.8 KiB; lazy-load offscreen scenes and cap
  simultaneous blur filters on low-end mobile. See `docs/art/unified-style.md`
  §13 for budgets and §12 for motion/a11y rules.

---

## Known notes and unverified items

- **F5 "green" hue:** the plan's seven-color palette has no green. F5 is rendered
  in amber/cyan as the diegetic green-energy core. Adding a literal green would
  require a palette amendment (candidate `#4FA96F`), not a per-asset exception.
- **F6–F12 scene naming:** the same seven-color rule applies. F6 gold, F8
  triage/green, and F10 ledger/blue are rendered with amber/cyan/violet
  substitutes; no literal green or blue hex was added. This keeps the runtime
  set strictly palette-compliant.
- **`thorne-offer`:** the extended hand is deliberately stylized/mechanical
  (brass cuff, amber palm, copper fingers), consistent with OmniCorp's
  precisionist read; it is not a naturalistic hand.
- **No PNG raster contact sheet is committed.** `contact-sheet.svg` is the
  review artifact; a PNG can be rendered from it with Playwright if the parent
  wants a raster preview.
- **App/content integration is not exercised by this deliverable.** The resolver
  contract and VN-to-unified mapping are documented here; the app child owns
  `frontend/novel/src/**` and the content child owns `content/unified/**`.
  No E2E/axe/perf run was performed by the art child.
- **Visual review evidence:** contact sheet and 16-tile portrait close-up were
  rendered in headless Chromium and reviewed (see `docs/art/unified-style.md`
  §14). Three initial defects (thorne coat, thorne offer arm, witness neck) were
  fixed and re-reviewed; thorne-offer remains a deliberately stylized mechanical
  hand.