#!/usr/bin/env python3
"""
Validate the The Brass Protocol unified novel art set.

Checks, in order:
  1. manifest.json parses and has the expected schema/palette/shape.
  2. Every manifest asset exists, its byte size and SHA-256 match, and its
     SVG is well-formed with the declared dimensions/viewBox/title/desc.
  3. Runtime SVGs are self-contained: no external href, no <image>, <script>,
     <foreignObject>, no network URLs, and only the seven canonical colors.
  4. Portraits are transparent (no full-canvas background rect); backgrounds
     are full-bleed.
  5. Coverage is complete: prologue + F1-F12, 5 characters x 3 expressions,
     the neutral witness, and 2 fallbacks, with no missing or orphan files.
  6. The contact sheet review artifact exists, parses, and matches its hash.

Usage: python3 scripts/novel-assets/validate.py
Exit code 0 = PASS, 1 = failures.
"""
from __future__ import annotations

import hashlib
import json
import re
import sys
import xml.etree.ElementTree as ET
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
ASSETS = ROOT / "frontend" / "novel" / "assets"
MANIFEST = ASSETS / "manifest.json"

CANON = {
    "brass": "#C9A227",
    "copper": "#B87333",
    "amber": "#F0B36A",
    "oil": "#0B0E10",
    "cyan": "#63E0D0",
    "red": "#FF6B57",
    "violet": "#A78BFA",
}
CANON_UPPER = {v.upper() for v in CANON.values()}

CHARACTERS = {
    "elias": {"neutral", "focused", "alert"},
    "priya": {"neutral", "holo", "glitch"},
    "marcus": {"neutral", "helm", "grit"},
    "echo": {"neutral", "murmur", "cascade"},
    "thorne": {"neutral", "coat", "offer"},
}
SUPPORTING = {"witness": {"neutral"}}
FAMILIES = {
    "prologue": "prologue",
    "f1-machine-hall": "F1",
    "f2-quorum-chamber": "F2",
    "f3-null-sink-relay": "F3",
    "f4-glass-office": "F4",
    "f5-green-engine-room": "F5",
    "f6-quorum-rings": "F6",
    "f7-mirror-shards": "F7",
    "f8-triage-grid": "F8",
    "f9-audit-stack": "F9",
    "f10-ledger-graph": "F10",
    "f11-quantum-fringe": "F11",
    "f12-court-sunrise": "F12",
}
FALLBACKS = {"generic-background", "generic-portrait"}

HEX_RE = re.compile(r"#[0-9A-Fa-f]{6}\b")
EXTERNAL_URL_RE = re.compile(r"url\(\s*[\"']?\s*(?:https?:)?//", re.I)
CLIP_RE = re.compile(r"https?://")


class Report:
    def __init__(self) -> None:
        self.errors: list[str] = []
        self.warnings: list[str] = []
        self.checks = 0

    def check(self, ok: bool, message: str) -> None:
        self.checks += 1
        if not ok:
            self.errors.append(message)

    def error(self, message: str) -> None:
        self.errors.append(message)

    def warn(self, message: str) -> None:
        self.warnings.append(message)

    def info(self, message: str) -> None:
        print(message)


def local_name(tag: str) -> str:
    return tag.rsplit("}", 1)[-1]


def hex_colors(text: str) -> set[str]:
    return {m.group(0).upper() for m in HEX_RE.finditer(text)}


def check_svg_structure(path: Path, entry: dict, rep: Report, runtime: bool) -> ET.Element | None:
    try:
        text = path.read_text(encoding="utf-8")
    except OSError as exc:
        rep.error(f"{entry['key']}: unreadable ({exc})")
        return None

    try:
        root = ET.fromstring(text)
    except ET.ParseError as exc:
        rep.error(f"{entry['key']}: malformed XML ({exc})")
        return None

    rep.check(local_name(root.tag) == "svg", f"{entry['key']}: root is not <svg>")
    rep.check(root.get("role") == "img", f"{entry['key']}: missing role=\"img\"")

    width = root.get("width")
    height = root.get("height")
    rep.check(width == str(entry["dimensions"]["width"]), f"{entry['key']}: width {width!r} != {entry['dimensions']['width']}")
    rep.check(height == str(entry["dimensions"]["height"]), f"{entry['key']}: height {height!r} != {entry['dimensions']['height']}")
    rep.check(root.get("viewBox") == entry["viewBox"], f"{entry['key']}: viewBox mismatch")

    ids = {el.get("id") for el in root.iter() if el.get("id")}
    labelled = root.get("aria-labelledby", "").split()
    rep.check(bool(labelled), f"{entry['key']}: missing aria-labelledby")
    rep.check(all(i in ids for i in labelled), f"{entry['key']}: aria-labelledby references missing ids")

    titles = [el for el in root.iter() if local_name(el.tag) == "title"]
    descs = [el for el in root.iter() if local_name(el.tag) == "desc"]
    rep.check(bool(titles) and bool((titles[0].text or "").strip()), f"{entry['key']}: missing/empty <title>")
    rep.check(bool(descs) and bool((descs[0].text or "").strip()), f"{entry['key']}: missing/empty <desc>")

    # External references and active content.
    for el in root.iter():
        tag = local_name(el.tag)
        if tag in {"script", "foreignObject"}:
            rep.error(f"{entry['key']}: forbidden <{tag}>")
        for attr, value in el.attrib.items():
            if local_name(attr) in {"href", "xlink:href"} and not value.startswith("#"):
                rep.error(f"{entry['key']}: external href in {tag} [{attr}={value!r}]")
        if tag == "image" and runtime:
            rep.error(f"{entry['key']}: runtime <image> raster/reference element")

    if EXTERNAL_URL_RE.search(text) or CLIP_RE.search(text.replace('http://www.w3.org/2000/svg', '')):
        rep.error(f"{entry['key']}: contains an http(s) URL")

    # Palette discipline.
    extra = sorted(hex_colors(text) - CANON_UPPER)
    rep.check(not extra, f"{entry['key']}: non-palette colors {extra}")
    rep.check(bool(hex_colors(text)), f"{entry['key']}: uses no palette color")

    # Transparency / full-bleed rules.
    if entry.get("transparent"):
        full = []
        for el in root.iter():
            if local_name(el.tag) != "rect":
                continue
            if el.get("width") == str(entry["dimensions"]["width"]) and el.get("height") == str(entry["dimensions"]["height"]):
                fill = (el.get("fill") or "").lower()
                if fill not in {"none", "transparent"}:
                    full.append(fill)
        rep.check(not full, f"{entry['key']}: portrait has a full-canvas background rect ({full[:2]})")
    else:
        has_full = any(
            local_name(el.tag) == "rect"
            and el.get("width") == str(entry["dimensions"]["width"])
            and el.get("height") == str(entry["dimensions"]["height"])
            for el in root.iter()
        )
        rep.check(has_full, f"{entry['key']}: background has no full-bleed rect")

    return root


def main() -> int:
    rep = Report()
    if not MANIFEST.is_file():
        print(f"FAIL: manifest not found: {MANIFEST}")
        return 1

    try:
        manifest = json.loads(MANIFEST.read_text(encoding="utf-8"))
    except json.JSONDecodeError as exc:
        print(f"FAIL: manifest is not valid JSON: {exc}")
        return 1

    rep.check(manifest.get("schemaVersion") == "2.0.0", "manifest: unexpected schemaVersion")
    rep.check(manifest.get("mode") == "novel", "manifest: mode should be 'novel'")
    rep.check(manifest.get("palette") == CANON, "manifest: palette does not match the seven canonical colors")
    rep.check(isinstance(manifest.get("assets"), dict) and manifest["assets"], "manifest: assets map missing/empty")
    assets = manifest.get("assets", {})

    # Review artifact.
    review = manifest.get("review", {})
    cs = review.get("contactSheet", {})
    cs_path = ASSETS / cs.get("file", "")
    rep.check(cs_path.is_file(), f"review: missing {cs.get('file')}")
    if cs_path.is_file():
        data = cs_path.read_bytes()
        rep.check(cs.get("bytes") == len(data), f"review: contact-sheet bytes mismatch ({cs.get('bytes')} != {len(data)})")
        rep.check(cs.get("sha256") == hashlib.sha256(data).hexdigest(), "review: contact-sheet SHA-256 mismatch")
        try:
            ET.fromstring(data)
            rep.check(True, "review: contact-sheet.svg is well-formed XML")
        except ET.ParseError as exc:
            rep.error(f"review: contact-sheet.svg malformed ({exc})")

    # Per-asset checks.
    for key, entry in assets.items():
        path = ASSETS / entry.get("file", "")
        rep.check(path.is_file(), f"{key}: missing file {entry.get('file')}")
        if not path.is_file():
            continue
        data = path.read_bytes()
        rep.check(entry.get("bytes") == len(data), f"{key}: bytes mismatch ({entry.get('bytes')} != {len(data)})")
        rep.check(entry.get("sha256") == hashlib.sha256(data).hexdigest(), f"{key}: SHA-256 mismatch")
        rep.check(entry.get("format") == "image/svg+xml", f"{key}: unexpected format")
        rep.check(entry.get("reducedMotionSafe") is True, f"{key}: must be reduced-motion safe")
        if entry.get("type") == "background" or (entry.get("type") == "fallback" and entry.get("key") == "generic-background"):
            rep.check(entry.get("animatedLayers") is not None and entry.get("animatedLayers") >= 0, f"{key}: invalid animatedLayers")
        else:
            rep.check(entry.get("animatedLayers") == 0, f"{key}: runtime non-background assets must be static (animatedLayers 0)")
        check_svg_structure(path, entry, rep, runtime=True)

    # Coverage.
    expected = set(FAMILIES) | {f"{char}-{expr}" for char, exprs in CHARACTERS.items() for expr in exprs}
    expected |= {f"{char}-{expr}" for char, exprs in SUPPORTING.items() for expr in exprs}
    expected |= FALLBACKS
    missing = sorted(expected - set(assets))
    extra = sorted(set(assets) - expected)
    rep.check(not missing, f"coverage: missing assets {missing}")
    rep.check(not extra, f"coverage: unexpected assets {extra}")

    # Family metadata.
    families = manifest.get("families", {})
    rep.check(set(families) == set(FAMILIES), "families: keys do not match prologue + F1-F12")
    for key, family in FAMILIES.items():
        entry = assets.get(key, {})
        rep.check(entry.get("sceneFamily") == family, f"{key}: sceneFamily {entry.get('sceneFamily')!r} != {family!r}")
        rep.check(bool(entry.get("ambient")), f"{key}: missing ambient")
        rep.check(entry.get("accent") in CANON_UPPER, f"{key}: accent not in palette")

    # Character metadata and per-entry identity.
    characters = manifest.get("characters", {})
    for char, expressions in CHARACTERS.items():
        rep.check(char in characters, f"characters: missing {char}")
        if char in characters:
            rep.check(set(characters[char].get("expressions", [])) == expressions, f"characters/{char}: expression list mismatch")
    for char, expressions in SUPPORTING.items():
        rep.check(char in characters, f"characters: supporting {char} missing")
    for key, entry in assets.items():
        if entry.get("type") == "portrait":
            char = entry.get("character")
            expr = entry.get("expression")
            rep.check(char in CHARACTERS or char in SUPPORTING, f"{key}: unknown character {char!r}")
            rep.check(expr in CHARACTERS.get(char, SUPPORTING.get(char, set())), f"{key}: expression {expr!r} not declared for {char}")
            rep.check(entry.get("transparent") is True, f"{key}: portrait must be transparent")
            rep.check(entry.get("dimensions") == {"width": 640, "height": 800}, f"{key}: portrait dimensions must be 640x800")
        elif entry.get("type") == "background":
            rep.check(entry.get("dimensions") == {"width": 1920, "height": 1080}, f"{key}: background dimensions must be 1920x1080")
            rep.check(entry.get("transparent") is False, f"{key}: background must not be transparent")

    # No orphan files in the runtime folders.
    runtime_dirs = [ASSETS / "backgrounds", ASSETS / "portraits", ASSETS / "fallbacks"]
    on_disk = {p.relative_to(ASSETS).as_posix() for d in runtime_dirs for p in d.glob("*.svg")}
    listed = {entry["file"] for entry in assets.values() if entry.get("file", "").endswith(".svg")}
    rep.check(on_disk == listed, f"coverage: files on disk but not listed {sorted(on_disk - listed)}; listed but missing {sorted(listed - on_disk)}")

    # Summary.
    print("The Brass Protocol — unified art validation")
    print(f"  runtime assets: {len(assets)} "
          f"({sum(1 for e in assets.values() if e.get('type') == 'background')} backgrounds, "
          f"{sum(1 for e in assets.values() if e.get('type') == 'portrait')} portraits, "
          f"{sum(1 for e in assets.values() if e.get('type') == 'fallback')} fallbacks)")
    print(f"  review artifacts: {', '.join(sorted(review)) or 'none'}")
    print(f"  checks run: {rep.checks}")
    if rep.warnings:
        print(f"  warnings: {len(rep.warnings)}")
        for warning in rep.warnings:
            print(f"    - {warning}")
    if rep.errors:
        print(f"  RESULT: FAIL — {len(rep.errors)} error(s)")
        for error in rep.errors:
            print(f"    - {error}")
        return 1
    print("  RESULT: PASS — 0 errors, 0 warnings")
    return 0


if __name__ == "__main__":
    sys.exit(main())