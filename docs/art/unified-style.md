# The Brass Protocol — Unified Art Direction Bible

**Status:** art direction approved; F1–F12 background slice delivered 2026-12-22
**Date:** 2026-12-16 (updated 2026-12-22)
**Owner:** Art workstream (Ryan Williams / Sovereign Mohawk Proto LLC)
**Branch:** `feat/unified-techno-thriller`
**Companion docs:** [`frontend/novel/assets/README.md`](../frontend/novel/assets/README.md) (asset-level usage, manifest, fallbacks, validation output)

---

## 1. Purpose and scope

*The Brass Protocol* is one full, art-directed techno-thriller novel: third-person
manuscript prose, direct player choices, diegetic engineering beats, and immersive
scene art. This bible governs the art deliverable: **prologue + F1–F12 backgrounds**
(13) with five characters and a neutral-witness stand-in. The playable ch1–5
prototype remains the first interactive slice.

F6–F12 backgrounds are delivered; chapters 6–38, endings 14/20, full
portrait/expressions, audio, and backend persistence remain. This document is
written so Phase 2 can extend rather than reboot the style.

**Non-negotiable:** one product, one content model, one renderer, one art pipeline,
one save/progress system, one entry URL. `/walkthrough/` and `/visual-novel/` are
legacy routes/modes during transition, not parallel products.

**In scope for this deliverable**

- `docs/art/unified-style.md` (this file)
- `frontend/novel/assets/**` (canonical prototype asset root, including manifest)
- `scripts/novel-assets/**` (deterministic generator and validator)

**Out of scope / not modified**

- `content/walkthrough/**`, `content/visual-novel/**`, `content/unified/**`
- `frontend/novel/src/**`, `frontend/novel/styles/**`, `frontend/index.html`,
  root `package.json`
- Existing VN assets under `frontend/visual-novel/assets/**` (read-only style seed)
- No commits, pushes, branch switches, or destructive commands.

---

## 2. Source of truth and reuse policy

| Source | Role |
|---|---|
| 40-entry manuscript (prologue, ch1–38, epilogue; 19,674 words) | canonical prose |
| 20-chapter graph (34 choices, endings 4/5/14/20) | choice/endings structure |
| VN pilot ch1–5 (14 scenes, 27 choices, endings 4/5) | visual/interactive prototype |
| 22 VN assets | style seed only; not edited |
| This bible + `frontend/novel/assets/**` | unified art contract and Phase 1 assets |

The VN pilot's second-person lines are normalized to third person in the unified
prototype; the content integrator records exceptions. Art must not encode
perspective or pronoun choices.

**Reuse, do not copy-edit.** The VN assets establish palette, motif language, line
weight, and silhouette logic. New unified assets are generated from
`scripts/novel-assets/generate.mjs` using the same seven-color palette. The VN
assets remain available as a legacy fallback through the app adapter, but they are
not the canonical prototype art.

---

## 3. Visual principles

1. **Painterly vector, not clip art.** Flat shapes, layered shading via opacity and
   gradients, brass/copper edge light, and a dark oil base. No photorealism, no 3D,
   no per-line illustration.
2. **Cinematic composition.** One clear focal mass per scene, a readable silhouette,
   and a darker bottom third for text. Backgrounds are 16:9 full-bleed; portraits
   are 4:5 busts with transparent backgrounds.
3. **Text remains primary.** Scenes change by beat/paragraph, not every word. No
   critical text sits over a busy area; the art includes a bottom scrim.
4. **Limited motion.** 2–3 moving layers at most (parallax, steam/rain, light).
   Static SVG files; motion belongs to the scene director. Respect
   `prefers-reduced-motion`.
5. **Consistent prop language.** Gears, valves, conduits, gauges, and ledger lines
   recur across every scene. New props must reuse at least one established motif.
6. **One narrative accent per scene.** Cyan for interactive/data affordances; the
   scene accent (cyan, violet, amber, red) supports the beat without competing with
   UI.
7. **Deterministic and dependency-free.** No network, no raster, no scripts, no
   runtime fonts, no external references. Same inputs produce same bytes.

---

## 4. Palette

Canonical seven colors only. Shading is opacity/gradient, never new hex values.

| Token | Hex | Use |
|---|---|---|
| brass | `#C9A227` | structure, rings, rails, trim, keys, emblems |
| copper | `#B87333` | pipes, blades, warm shadow, harness straps |
| amber | `#F0B36A` | heat, cores, skin/light tone, warnings accent |
| oil-slick | `#0B0E10` | base darkness, cores, coat/background oil |
| cyan | `#63E0D0` | holograms, data, system accents, primary glow |
| warning-red | `#FF6B57` | alerts, needles, beacons, scars |
| quantum-violet | `#A78BFA` | quantum/machinery accents, Echo data, glitch |

**Usage discipline**

- Brass/copper dominate structure; amber/cyan carry light and information; oil is
  the ground; red is rare and meaningful; violet is quantum/glitch.
- Do not use red for decorative borders or cyan for everything. One narrative
  accent per scene, plus cyan for interactive affordances.
- Opacity is a shading tool, not a palette expansion. Gradients must use the same
  seven hexes with opacity stops.

### 4.1 F5 "green" decision

F5 is named the **green engine room** because the diegetic core is a green-energy
reaction mass. The plan's palette contains no green, and the VN pilot's
`green-engine-room.svg` also contains no green hex. F5 therefore renders the core
in amber/cyan (phosphor/cyan-amber equivalent) while keeping the brass/copper
turbine language.

This is a deliberate palette-consistency decision, not an oversight. If the full
build requires literal green, that is a **palette amendment** (candidate
`#4FA96F`) approved in the plan, applied once and added to `manifest.json` and this
bible — not a per-asset exception.

### 4.2 Legacy VN deviations (reference only)

Two VN files use non-palette shade hexes: `visual-novel/portraits/thorne-coat.svg`
and `neutral-witness.svg` (`#E8DCC8`, `#141A1D`, `#17131F`, `#07080B`, `#14111C`,
`#07090A`). The VN README's seven-color claim is therefore not strictly true for
those two files. The unified set is strictly seven-color. These files are not
modified.

Three VN portrait pairs are byte-identical duplicates (`elias`/`elias-focused`,
`priya`/`priya-holo`, `marcus`/`marcus-helm`). The unified set has distinct
expression art for each state.

### 4.3 F6–F12 scene-name substitutes

F6 "gold", F8 "triage/green", and F10 "ledger/blue" are rendered with the
existing seven-color palette: brass/amber for gold, amber/cyan for triage, and
violet/cyan for the ledger graph. No literal green or blue hex was added. If the
full build requires literal hue, that is a single palette amendment applied to
the manifest and this bible, not a per-asset exception.

---

## 5. Motifs and asset language

Motifs: gears, pressure valves, copper conduits, steam, telescopes, telegraph
pulses, holographic grids, data streams, ledger lines, wax seals, brass keys,
mirrored glass, rain, heat shimmer.

- **Backgrounds:** architecture + machinery + one focal core/ritual object + floor
  plane + atmospheric layers. Every background has a back/mid/front group and a
  bottom scrim.
- **Portraits:** bust/upper body, transparent, consistent head position (face
  center x=320, head top y≈180, chin y≈470, shoulders to y=800). Expression is
  carried by eyes/brows/mouth and one prop/gesture; silhouettes stay stable.
- **Icons/props:** SVG shapes only; no text in art (text is app-side, so wording
  stays localizable and font-free).
- **No `<text>` in runtime SVG.** No fonts, no external style, no scripts.

---

## 6. Composition, camera, and safe areas

- **Backgrounds:** 1920×1080, viewBox `0 0 1920 1080`, 16:9, full-bleed. Focal
  mass centered around x=960, y=420–620; bottom 320–420 px carries the scrim
  (`#0B0E10` at 0→88% opacity).
- **Portraits:** 640×800, viewBox `0 0 640 800`, 4:5, transparent. Head occupies
  the upper-middle; shoulders reach the bottom edge. Keep the face clear of the
  outer 24 px for safe framing.
- **Parallax layers:** backgrounds expose `data-layer="back|mid|front"`. Optional
  scene-director motion: back 4–8 px, mid 2–4 px, front 0–2 px at 1920×1080;
  scale by viewport and disable entirely under reduced motion.
- **Portrait placement:** bottom-right or bottom-center depending on UI; add a
  subtle scrim/outline when the background is busy. Do not place a portrait over
  the face/focal area of a background without a scrim.
- **Mobile:** use `cover` for backgrounds and `contain` for portraits; keep 360×640
  free of horizontal overflow; text/UI stays above the scrim.

---

## 7. Characters

Five leads plus a neutral witness stand-in. Limited expressions/silhouettes/lighting/
prop changes; do not over-animate faces.

| Character | Role | Silhouette / key props | Expressions |
|---|---|---|---|
| Elias Vance | Lead Architect | Tall, dark coat, brass goggles, gear badge; copper skin, short dark hair | `neutral` (goggles up), `focused` (goggles down), `alert` (brows/eyes/mouth + red collar glow) |
| Priya | Holographic archivist / techno oracle | High bun, high collar, translucent data arcs, floating ledger page; cyan-lit eyes | `neutral`, `holo` (brighter/translucent), `glitch` (offset duplicates, red frame, scan bands) |
| Marcus | Pilot / mechanic | Broad build, cropped hair, cheek scar, stubble, flight jacket, goggles at chest, gear badge | `neutral`, `helm` (goggles up), `grit` (scowl, sweat, scar/stubble emphasis) |
| The Echo | Machine intelligence / witness | Brass ring, faceted core, cyan aperture, violet secondary, shards/tendrils/orbiting gears | `neutral`, `murmur` (ripples/tendrils), `cascade` (spokes/shards/full sweep) |
| Thorne / OmniCorp | Antagonist / representative | Wide-brim hat, long coat, brass-rimmed glasses, gear badge; precise, tall | `neutral`, `coat` (broad long coat, lapels, buttons), `offer` (raised sleeve, cuff, open mechanical hand) |
| Neutral witness | Stand-in / ledger avatar | Dark coat, shadowed face, high collar, clipboard with clip, gear badge | `neutral` |

**Lighting:** key light from the scene accent (cyan/violet/amber), warm rim on
copper/brass edges, oil-colored shadow sides. Faces use amber skin with copper
shadow; no pure white/black outside the palette.

**Expressions:** three per character, each changing at least eyes/brows/mouth or
the character's signature prop/gesture. Do not add new expressions per scene; reuse
the set and let background/lighting carry beats.

---

## 8. Scene families (prototype)

| Key | Family | Accent | Motifs | Ambient | Layers |
|---|---|---|---|---|---|
| `prologue` | prologue cold open | cyan | rain, brass city, conduit bridges, searchlight, giant core | rain-hum | 3 |
| `f1-machine-hall` | F1 | cyan | quantum core, brass ribs, pipes, gauges, oscilloscope traces | steam-hum | 3 |
| `f2-quorum-chamber` | F2 | violet | voting rings, holographic arcs, brass windows, dais, red beacon | hum-rumble | 3 |
| `f3-null-sink-relay` | F3 | violet | null-sink ring, relay units, packet streams, conduits, warning stripes | relay-hum | 3 |
| `f4-glass-office` | F4 | amber | glass windows, monitor hierarchy, red alert panel, desk, reflective floor | office-hum | 3 |
| `f5-green-engine-room` | F5 | amber | turbine, twelve blades, green-energy core, heat shimmer, grated floor | engine-roar | 3 |
| `f6-quorum-rings` | F6 | amber | ballot rings, quorum arcs, tally bars, ledger columns, gold light | quorum-hum | 3 |
| `f7-mirror-shards` | F7 | cyan | mirrors, byte-grid, reflections, fractured shards, data halo | mirror-hum | 3 |
| `f8-triage-grid` | F8 | amber | triage-grid, firewall, scan, relay units, hazard floor | triage-hum | 3 |
| `f9-audit-stack` | F9 | amber | audit-stack, seals, certification pages, trail, desk | audit-hum | 3 |
| `f10-ledger-graph` | F10 | violet | ledger, hash-chain, node-graph, constellation, core | ledger-hum | 3 |
| `f11-quantum-fringe` | F11 | violet | fringes, bit-grid, interference, orbiting shards, quantum core | quantum-hum | 3 |
| `f12-court-sunrise` | F12 | amber | columns, wood, harbor, sunrise, dock | court-hum | 3 |

Each background: oil base → atmospheric glow → back architecture → mid focal core/
machinery → floor/foreground → bottom scrim → grain/scan. The twelve F backgrounds
map to manuscript chapters 2–38; `prologue` is the added atmospheric cold open.

**Delivered slice:** F6–F12 use the same contract (1920×1080, three layers, one
accent, bottom scrim), with motifs from the plan's family list.

---

## 9. Asset specification and manifest

### 9.1 Formats and sizes

| Type | Dimensions | Aspect | Transparency | Format |
|---|---|---|---|---|
| background / fallback background | 1920×1080 | 16:9 | opaque | SVG |
| portrait / fallback portrait | 640×800 | 4:5 | transparent | SVG |

Runtime assets are static SVG. No raster, no WebP/PNG in the runtime set. A
contact-sheet SVG is a review artifact (not runtime).

### 9.2 Manifest

`frontend/novel/assets/manifest.json` — `schemaVersion 2.0.0`, `mode: "novel"`,
seven-color `palette`, `families`, `characters`, and `assets`.

Each entry:

```json
{
  "key": "f1-machine-hall",
  "type": "background",
  "file": "backgrounds/f1-machine-hall.svg",
  "alt": "...",
  "motif": "...",
  "dimensions": { "width": 1920, "height": 1080 },
  "viewBox": "0 0 1920 1080",
  "aspectRatio": "16:9",
  "format": "image/svg+xml",
  "bytes": 32026,
  "sha256": "full 64-hex digest",
  "palette": ["#C9A227", "..."],
  "transparent": false,
  "reducedMotionSafe": true,
  "animatedLayers": 3,
  "sceneFamily": "F1",
  "ambient": "steam-hum",
  "accent": "#63E0D0"
}
```

Portraits add `character`, `characterName`, `expression`; fallbacks use `type:
"fallback"`. `manifest.review.contactSheet` records the contact-sheet size/SHA-256.

**Hash rule:** `bytes` and `sha256` are computed over exact UTF-8 file bytes.
Regenerate, never hand-patch hashes after an edit. The validator fails on any
mismatch.

### 9.3 Naming and keys

- Background keys: `prologue`, `f1-machine-hall`, … `f12-court-sunrise`.
- Portrait keys: `<character-id>-<expression>` (for example `elias-focused`,
  `thorne-offer`); witness is `witness-neutral`.
- Fallbacks: `generic-background`, `generic-portrait`.
- Files mirror keys under `backgrounds/`, `portraits/`, `fallbacks/`.

---

## 10. Fallbacks

- Missing background → `generic-background` (deterministic gear/data ring, 1920×1080).
- Missing portrait → `generic-portrait` (gear/coat silhouette, 640×800).
- Malformed/failed asset → same fallbacks; log once, continue.
- Fallbacks are deterministic and palette-only; they must not look like finished
  scenes in normal play, but must keep composition legible.
- Integration point: app art resolver reads the manifest, falls back per key, and
  maps legacy VN paths to unified keys (documented in the assets README). The app
  child owns the resolver; this bible defines the contract.

---

## 11. Motion and accessibility

- **Motion:** 2–3 layers max; parallax/steam/rain/light only. No animation inside
  SVG files. No decorative motion behind critical text. No flashing above 3 Hz.
- **Reduced motion:** `prefers-reduced-motion: reduce` disables parallax, steam,
  rain, and flicker; static composition remains readable. Assets are marked
  `reducedMotionSafe: true`.
- **Accessibility:** every SVG has `role="img"`, unique `<title>`/`<desc>`, and
  `aria-labelledby` pointing to both; manifest `alt` mirrors the description.
  Portraits are transparent; app must supply a scrim/outline for contrast. Keyboard
  focus, 44 px targets, screen-reader text, and contrast are app-child concerns;
  art must not encode meaning by color alone (red/blue states need labels/icons).
- **Audio:** optional, default off, clear mute; no autoplay.

---

## 12. Performance budgets

| Metric | Budget |
|---|---|
| Total runtime payload (31 assets) | ≤ 450 KiB (actual 403.8 KiB) |
| Largest background | ≤ 60 KiB (actual 47.5 KiB) |
| Largest portrait | ≤ 12 KiB (actual 8.6 KiB) |
| External runtime requests | 0 |
| Runtime raster images | 0 |
| Inline scripts | 0 |
| Filters per background | soft blur ≤ 22 px + one grain turbulence |
| Simultaneous animated layers | ≤ 3 |
| Mobile 360×640 | no horizontal overflow; lazy-load offscreen scenes |

SVG is vector and scales; use `cover`/`contain`, not precomputed raster variants.
Cap blur/filter cost on low-end devices; prefer static frames when motion is off.

---

## 13. Validation and acceptance

### 13.1 Automated

```bash
node scripts/novel-assets/generate.mjs
python3 scripts/novel-assets/validate.py
```

Last run:

```
The Brass Protocol — unified art validation
  runtime assets: 31 (13 backgrounds, 16 portraits, 2 fallbacks)
  review artifacts: contactSheet
  checks run: 710
  RESULT: PASS — 0 errors, 0 warnings
```

Validator coverage: manifest JSON/shape/palette; per-asset bytes + SHA-256; XML
well-formedness; root/svg dimensions/viewBox; `role="img"`; `aria-labelledby`
targets; non-empty title/desc; no external hrefs/network URLs; no runtime
`<image>`/`<script>`/`<foreignObject>`; seven-color-only; portrait transparency /
background full-bleed; coverage (13/16/2); family/character metadata; contact-sheet
hash; no orphan files.

### 13.2 Visual review evidence

Rendered in headless Chromium (Playwright) and reviewed:

- `contact-sheet.svg` at 1920×2550: thirteen distinct backgrounds, balanced 8+8 portrait
  grid, fallbacks under a header, all seven palette swatches labeled, no clipping
  or overlapping labels.
- 16-tile portrait close-up (300×375 per tile): Elias/Priya/Marcus/Echo/Thorne/
  witness coherent; three initial defects found and fixed:
  1. `thorne-coat` was indistinguishable from neutral → rebuilt with a broad long
     coat, lapels, collar, center seam, and two brass buttons.
  2. `thorne-offer` arm was a floating stick → rebuilt with a bent sleeve, brass
     cuff, amber palm, and five copper fingers; it is deliberately a stylized
     mechanical hand (OmniCorp precision read), not a naturalistic hand.
  3. `witness-neutral` had a fragmented neck/floating ledger → rebuilt with a
     connected head/neck/torso, collar, and a clipped clipboard on the chest.
- Re-render after fixes; validator still PASS (710 checks).

**Verified slice:** the walkthrough E2E now loads every entry's mapped background
and asserts the image is complete with a non-zero natural size; 15/15 checks pass.
Axe, real-device performance, and audio remain unverified.

**Not verified by the art child:** app/content integration, E2E playability, axe
WCAG, real-device performance, and audio. Those belong to the app/content children
and parent integration.

---

## 14. Integration contract

- Content art should use manifest **keys**, not file paths, where possible:
  `art: { background: "f1-machine-hall", portrait: "elias-focused", mood: "amber-cyan", ambient: "steam-hum" }`.
- App resolves keys through `frontend/novel/assets/manifest.json`; missing/broken
  assets use `generic-background` / `generic-portrait`.
- Legacy VN mapping (adapter, not direct canonical use):

  | VN | Unified |
  |---|---|
  | `ch-01-machine-hall` | `f1-machine-hall` |
  | `ch-02-quorum-chamber` | `f2-quorum-chamber` |
  | `ch-03-null-sink-relay` | `f3-null-sink-relay` |
  | `ch-04-glass-office` | `f4-glass-office` |
  | `ch-05-green-engine-room` | `f5-green-engine-room` |
  | `elias-neutral` / `elias-focused` | same keys |
  | `priya-holo` | `priya-holo` (or `priya-neutral`) |
  | `marcus-helm` | `marcus-helm` (or `marcus-neutral`) |
  | `echo-murmur` | `echo-murmur` (or `echo-neutral`) |
  | `thorne-coat` | `thorne-coat` (or `thorne-neutral`) |
  | `neutral-witness` | `witness-neutral` |
  | prologue | `prologue` |

- The app/content children own `frontend/novel/src/**` and `content/unified/**`.
  This document and the assets README are the contract; no renderer duplication.

---

## 15. Ownership, change control, non-goals

- Art child owns: `docs/art/unified-style.md`, `frontend/novel/assets/**`,
  `scripts/novel-assets/**`.
- Do not modify content, app source, root config, `frontend/index.html`, or VN
  assets. No commits/pushes/branch switches/destructive commands. No `.env`/secrets.
- No Docker. Read-only git as needed.
- Phase 1 acceptance: valid SVG/PNG, manifest matches, no external refs, scene/
  character coverage, reduced-motion/perf notes, visual contact sheet, deterministic
  fallbacks.
- Slice acceptance: prologue + F1–F12 backgrounds (13), 16 portraits, 2 fallbacks,
  31 runtime assets, 710 validator checks, and walkthrough background-load E2E.
- Remaining: audio, optional key art (rights review), backend persistence
  integration, full 40/20 playable integration.

---

## 16. Open questions / risks

- **F5/F8/F10 scene-name hues:** literal green/blue requires a palette amendment
  (candidate `#4FA96F` for green); current choices preserve the seven-color
  discipline with amber/cyan/violet substitutes.
- **Art consistency:** procedural vector can look geometric; mitigated by the
  style bible, layered shading, and human review. Optional key art later.
- **Performance:** rich backgrounds vs low-end mobile; mitigated by budgets, lazy
  loading, filter caps, reduced motion. Real-device numbers not yet measured.
- **Integration:** walkthrough background loading is proven by E2E for all 40
  entries; full app/content integration, axe WCAG, real-device performance, and
  audio remain unverified. Deterministic fallbacks prevent a blocked player.
- **Content mapping:** the walkthrough consumes all 13 art keys; the 20-chapter
  playable graph, endings 14/20, and backend persistence still need the app/content
  child's integration.