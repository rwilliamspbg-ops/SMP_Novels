# Visual Novel Assets — Cognoscent Echo: The Brass Protocol

Original, self-contained SVG artwork for the visual-novel pilot. These files are
procedurally generated illustrations using only the plan palette. They contain no
raster images, external references, network requests, scripts, or runtime fonts.

## Contents

| Key | File | Type | Dimensions | viewBox | Use |
|---|---|---|---|---|---|
| `machine-hall` | `backgrounds/machine-hall.svg` | background | 1920×1080 | `0 0 1920 1080` | Ch. 1 Brass Machine Hall |
| `quorum-chamber` | `backgrounds/quorum-chamber.svg` | background | 1920×1080 | `0 0 1920 1080` | Ch. 2 Quorum Chamber |
| `null-sink-relay` | `backgrounds/null-sink-relay.svg` | background | 1920×1080 | `0 0 1920 1080` | Ch. 3 Null-Sink Relay |
| `glass-office` | `backgrounds/glass-office.svg` | background | 1920×1080 | `0 0 1920 1080` | Ch. 4 Glass Office |
| `green-engine-room` | `backgrounds/green-engine-room.svg` | background | 1920×1080 | `0 0 1920 1080` | Ch. 5 Green Engine Room |
| `simulation-bridge` | `backgrounds/simulation-bridge.svg` | background | 1920×1080 | `0 0 1920 1080` | Simulation bridge / later bridge scenes |
| `elias` | `portraits/elias.svg` | portrait | 640×800 | `0 0 640 800` | Elias Vance sprite/portrait |
| `priya` | `portraits/priya.svg` | portrait | 640×800 | `0 0 640 800` | Priya sprite/portrait |
| `marcus` | `portraits/marcus.svg` | portrait | 640×800 | `0 0 640 800` | Marcus sprite/portrait |
| `echo` | `portraits/echo.svg` | portrait | 640×800 | `0 0 640 800` | The Echo machine portrait |

`manifest.json` maps each key to its file, alt text, motif, dimensions, viewBox,
aspect ratio, byte size, SHA-256 hash, and the palette colors used in that file.
Paths in `manifest.json` are relative to the manifest (for example,
`backgrounds/machine-hall.svg`).

## Content mapping

The pilot content references these paths under `visual-novel/`; the manifest includes them alongside the base keys above.

| Content key | File | Used by |
|---|---|---|
| `ch-01-machine-hall` | `visual-novel/bg/ch-01-machine-hall.svg` | Chapter 1 machine hall |
| `ch-02-quorum-chamber` | `visual-novel/bg/ch-02-quorum-chamber.svg` | Chapter 2 quorum chamber |
| `ch-03-null-sink-relay` | `visual-novel/bg/ch-03-null-sink-relay.svg` | Chapter 3 null-sink relay |
| `ch-04-glass-office` | `visual-novel/bg/ch-04-glass-office.svg` | Chapter 4 glass office |
| `ch-05-green-engine-room` | `visual-novel/bg/ch-05-green-engine-room.svg` | Chapter 5 green engine room |
| `elias-neutral` | `visual-novel/portraits/elias-neutral.svg` | Elias neutral portrait |
| `elias-focused` | `visual-novel/portraits/elias-focused.svg` | Elias focused portrait |
| `echo-murmur` | `visual-novel/portraits/echo-murmur.svg` | The Echo portrait |
| `neutral-witness` | `visual-novel/portraits/neutral-witness.svg` | Neutral witness/ledger portrait |
| `priya-holo` | `visual-novel/portraits/priya-holo.svg` | Priya holographic portrait |
| `marcus-helm` | `visual-novel/portraits/marcus-helm.svg` | Marcus portrait |
| `thorne-coat` | `visual-novel/portraits/thorne-coat.svg` | Thorne antagonist portrait |

## Specs

- **Backgrounds:** 1920×1080 (16:9), full-bleed scenes. Use as a cover image or
  CSS background with `background-size: cover`; vector art scales to 2x and
  higher without raster variants.
- **Portraits:** 640×800 (4:5), transparent background, bust/upper-body art with
  no background rectangle. Layer them over a scene or a solid UI color.
- **Accessibility:** every SVG has `role="img"`, `aria-labelledby` pointing to
  unique `<title>` and `<desc>` elements, and descriptive text. The manifest
  `alt` field mirrors the description for content/tooling use.
- **Self-contained:** no `<image>`, no external `href`/`xlink:href`, no CSS
  imports, no scripts. Internal `url(#id)` references are limited to gradients,
  filters, and blur effects defined in the same file.
- **Animation:** the artwork is static. Scene-level motion belongs to the scene
  director; because these assets contain no animation, they are safe with
  `prefers-reduced-motion`. Do not add per-scene flashing above 3 Hz.
- **Palette discipline:** every explicit hex color in every SVG is one of the
  seven plan colors. Opacity and gradients create the shades and glows.

## Palette

| Token | Hex | Use |
|---|---|---|
| brass | `#C9A227` | structural metal, rings, rails, key details |
| copper | `#B87333` | pipes, blades, trim, warm shadow |
| amber | `#F0B36A` | heat, cores, skin/light tone, warnings accent |
| oil-slick | `#0B0E10` | base darkness, cores, coat/background oil |
| cyan | `#63E0D0` | holograms, data, system accents, primary glow |
| warning-red | `#FF6B57` | alerts, needles, beacons, scars |
| violet | `#A78BFA` | quantum/machinery accents, Echo data |

## Usage notes

- Use the manifest key (not the filename alone) as the content/asset identifier.
- Keep alt text stable when regenerating; update `manifest.json` hashes after any
  artwork edit.
- Portraits are transparent, so avoid placing them over a busy background without
  a subtle scrim or outline if legibility suffers.
- Backgrounds are designed for full-bleed use; on narrow screens, prefer
  `cover` scaling and keep text boxes/portraits clear of the busiest center area.

## Licensing

Original artwork created for this project. Copyright (c) 2026 Ryan Williams /
Sovereign Mohawk Proto LLC. Released under the MIT license in the repository
`LICENSE`. No third-party, raster, or external assets are included; no attribution
is required beyond the project license. If you modify an asset, regenerate and
update `manifest.json` (sizes and SHA-256 hashes) so the manifest stays authoritative.

## Validation

Before use, each SVG must be well-formed XML with a single root, a valid
`viewBox`, a non-empty `<title>` and `<desc>`, and no external references. The
manifest must match the files on disk: same path, dimensions, byte size, and
SHA-256. A standard check:

```bash
python3 - <<'PY'
import hashlib, json, pathlib, xml.etree.ElementTree as ET
root = pathlib.Path.cwd()
for candidate in (root, root / "assets", root / "frontend/visual-novel/assets"):
    if (candidate / "manifest.json").is_file():
        root = candidate
        break
else:
    raise SystemExit("manifest.json not found")
m = json.loads((root / "manifest.json").read_text())
for key, a in m["assets"].items():
    p = root / a["file"]
    assert p.is_file(), key
    data = p.read_bytes()
    assert len(data) == a["bytes"], key
    assert hashlib.sha256(data).hexdigest() == a["sha256"], key
    ET.fromstring(data)  # raises on malformed XML
print("ok", len(m["assets"]), "assets")
PY
```

Hashes are computed over the exact UTF-8 SVG bytes committed. Do not edit an SVG
without regenerating or updating its hash.
