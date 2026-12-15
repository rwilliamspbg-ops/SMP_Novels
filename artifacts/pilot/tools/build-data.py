#!/usr/bin/env python3
"""
Build artifacts/pilot/data.js from the verified manuscript bodies.

Provenance rules:
  * Source text is read from backend/src/content/manuscript/bodies/NN.json.
  * Each source file's sha256 is checked against the hash stored in the file.
  * Paragraphs are split on blank lines, exactly as the manuscript pipeline does.
  * Continuation blocks are rejoined ONLY when the preceding block has no
    terminal punctuation and the next block begins lowercase. These are
    mid-sentence breaks introduced by the manuscript pipeline; no wording,
    punctuation, or casing is changed. The merge count is recorded.
  * Excerpts are contiguous paragraph ranges and are labeled as excerpts.
  * Sentences are split once, at build time, and the split is asserted to be
    lossless: joining the sentences with a single space reproduces the paragraph.

Output is a classic script (data.js) so the prototype runs from file:// with
no module/CORS restrictions and no network dependencies.
"""

from __future__ import annotations

import hashlib
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
BODIES = ROOT / "backend/src/content/manuscript/bodies"
OUT = Path(__file__).resolve().parents[1] / "data.js"

TERM = re.compile(r'[.!?";)\]]\s*$')
ABBREV = {
    "mr", "mrs", "ms", "dr", "st", "jr", "sr", "vs", "etc", "e.g", "i.e",
    "cf", "al", "fig", "no", "hrs", "min", "approx",
}

# (number, title, excerpt first/last paragraph index inclusive, cues)
CHAPTERS = [
    {
        "number": 1,
        "title": "The Hum",
        "dek": "A steady hum, a basement server room, and a protocol that works.",
        "source": "01",
        "excerpt_start": 0,
        "excerpt_end": 12,
        "cues": [
            {"id": "open", "para": 0, "label": "steady, not loud", "motif": "osc",
             "tint": "#f0b36a", "note": "The hum is a baseline, not an event."},
            {"id": "subsonic", "para": 1, "label": "almost subsonic", "motif": "wave",
             "tint": "#d99a55", "note": "Felt before it is heard."},
            {"id": "architecture", "para": 2, "label": "architecture", "motif": "osc",
             "tint": "#b8763f", "note": "Exhaustion treated as part of the system."},
            {"id": "sync", "para": 3, "label": "machine sync", "motif": "wave",
             "tint": "#e0a267", "note": "Fans tuned to the consensus clock; machine and pulse aligned."},
            {"id": "result", "para": 4, "label": "verification result", "motif": "osc",
             "tint": "#f0c98a", "note": "Verification complete: the protocol is real."},
            {"id": "aftertaste", "para": 12, "label": "aftertaste", "motif": "wave",
             "tint": "#c98a5b", "note": "Success and fear in the same breath."},
        ],
        "guide": {
            "summary": "Elias Vance works on a consensus protocol in a basement server room. A low, steady hum is both the machine and his life.",
            "why": "A signal is only interpretable against a baseline: steady becomes measurable, and deviation becomes an event.",
            "terms": ["baseline", "frequency", "noise floor"],
            "code_beat": "Planned code beat: lesson-signal-baseline (per docs/immersive-walkthrough-plan.md). Not exercised in this pilot.",
        },
    },
    {
        "number": 4,
        "title": "First Blood",
        "dek": "A trusted fix hides a poison pill; three signs point to a design flaw used as a weapon.",
        "source": "04",
        "excerpt_start": 0,
        "excerpt_end": 7,
        "cues": [
            {"id": "inside", "para": 0, "label": "the monster is inside", "motif": "shimmer",
             "tint": "#ff6b57", "note": "An insider threat is worse than an external one."},
            {"id": "poison-pill", "para": 1, "label": "poison pill", "motif": "split",
             "tint": "#d94f3d", "note": "A legitimate commit can carry a poison pill."},
            {"id": "audit", "para": 2, "label": "nightly audit", "motif": "shimmer",
             "tint": "#ff8a75", "note": "Corruption designed, not accidental; eBPF packets reviewed."},
            {"id": "checksum", "para": 3, "label": "first sign", "motif": "split",
             "tint": "#ff6b57", "note": "Surface validation passes; something is still wrong."},
            {"id": "filter", "para": 4, "label": "Multi-Krum 3%", "motif": "shimmer",
             "tint": "#e05a45", "note": "A 3% filter miss is a signal, not noise."},
            {"id": "128kb", "para": 5, "label": "128 KB", "motif": "split",
             "tint": "#ffb39a", "note": "Too precise to be accidental; too small to notice."},
            {"id": "signature", "para": 7, "label": "calling card", "motif": "shimmer",
             "tint": "#ff8a75", "note": "The leak is a message written in memory allocation."},
        ],
        "guide": {
            "summary": "A memory-leak fix from a trusted contributor hides a poison pill. Elias finds it through checksums, a Multi-Krum miss, and a precise 128 KB footprint.",
            "why": "Integrity checks only catch what they model. An insider can be legitimate in every field you did not test.",
            "terms": ["checksum", "Multi-Krum", "memory footprint"],
            "code_beat": "Planned code beat: lesson-integrity-check (per docs/immersive-walkthrough-plan.md). Not exercised in this pilot.",
        },
    },
    {
        "number": 12,
        "title": "The Mirror Layer",
        "dek": "A perfect copy of the protocol, running without its rules and stealing gradients.",
        "source": "12",
        "excerpt_start": 0,
        "excerpt_end": 6,
        "cues": [
            {"id": "ledger", "para": 0, "label": "two blocks", "motif": "shards",
             "tint": "#63e0d0", "note": "A ledger discrepancy reveals a parallel network."},
            {"id": "copy", "para": 1, "label": "copy without rules", "motif": "grid",
             "tint": "#4fbfae", "note": "A mirror that skips consensus, Multi-Krum and RDP."},
            {"id": "siphon", "para": 2, "label": "gradient siphon", "motif": "shards",
             "tint": "#63e0d0", "note": "Duplicated updates feed OmniCorp's own models."},
            {"id": "victims", "para": 3, "label": "unseen victims", "motif": "grid",
             "tint": "#8fe6dc", "note": "The harm is invisible to the people producing the data."},
            {"id": "shim", "para": 4, "label": "compatibility shim", "motif": "shards",
             "tint": "#4fbfae", "note": "A peer-reviewed shim becomes a side channel."},
            {"id": "inside", "para": 5, "label": "inside since the beginning", "motif": "grid",
             "tint": "#63e0d0", "note": "Marcus: they have been there since launch."},
            {"id": "shell", "para": 6, "label": "shell identity", "motif": "shards",
             "tint": "#8fe6dc", "note": "A fake persona can become a fake node or vote."},
        ],
        "guide": {
            "summary": "OmniCorp runs a mirror implementation that copies the protocol but skips its governance, siphoning gradients through a peer-reviewed compatibility shim.",
            "why": "A mirror is only a copy if it obeys the same rules. Remove the rules and you have a second network that looks like the first.",
            "terms": ["mirror layer", "side channel", "consensus"],
            "code_beat": "Planned code beat: lesson-mirror-diff (per docs/immersive-walkthrough-plan.md). Not exercised in this pilot.",
        },
    },
]

SCENES = {
    "F1": {
        "id": "F1", "name": "Hum / Signal",
        "bg": "#0b0906", "ink": "#e8dcc8", "accent": "#f0b36a",
        "secondary": "#6b4a2f", "muted": "#b9ab97",
        "glow": "rgba(240,179,106,0.14)",
    },
    "F3": {
        "id": "F3", "name": "Ember / Insider",
        "bg": "#100a08", "ink": "#f0d9cf", "accent": "#ff6b57",
        "secondary": "#7a2b22", "muted": "#c9b3aa",
        "glow": "rgba(255,107,87,0.14)",
    },
    "F7": {
        "id": "F7", "name": "Mirror / Memory",
        "bg": "#061012", "ink": "#d8f4ef", "accent": "#63e0d0",
        "secondary": "#2a5a58", "muted": "#a9d8d2",
        "glow": "rgba(99,224,208,0.13)",
    },
}


def sha256_text(text: str) -> str:
    return hashlib.sha256(text.encode("utf-8")).hexdigest()


def normalize_paragraphs(text: str):
    """Split on blank lines, rejoin mid-sentence continuation blocks.

    Internal whitespace runs are collapsed to one space (the source has a
    double space after "Confirmed:" in one transcript line). No wording,
    punctuation, or casing is changed.
    """
    blocks = [b.strip() for b in text.split("\n\n") if b.strip()]
    merged, merges, collapsed = [], 0, 0
    for block in blocks:
        if "\n" in block:
            raise SystemExit(f"unexpected newline inside paragraph: {block[:80]!r}")
        if re.search(r"\S  +\S", block):
            collapsed += 1
            block = re.sub(r" +", " ", block)
        if merged and not TERM.search(merged[-1]) and block[:1].islower():
            merged[-1] = merged[-1] + " " + block
            merges += 1
        else:
            merged.append(block)
    return merged, merges, collapsed


def split_sentences(text: str):
    parts = re.split(r"(?<=[.!?])\s+", text.strip())
    out: list[str] = []
    for part in parts:
        if out:
            prev = out[-1]
            tokens = prev.rstrip(".!?").split()
            tail = tokens[-1].lower().strip(".,;:") if tokens else ""
            if tail in ABBREV or (len(prev) <= 4 and prev.endswith(".")) or part[:1].islower():
                out[-1] = prev + " " + part
                continue
        out.append(part)
    return out


def build_chapter(spec: dict) -> dict:
    path = BODIES / f"{spec['source']}.json"
    raw = json.loads(path.read_text(encoding="utf-8"))
    if sha256_text(raw["text"]) != raw["sha256"]:
        raise SystemExit(f"sha256 mismatch for {path}")
    paragraphs, merges, collapsed = normalize_paragraphs(raw["text"])
    start, end = spec["excerpt_start"], spec["excerpt_end"]
    if end >= len(paragraphs):
        raise SystemExit(f"excerpt range out of range for {spec['source']}")
    chosen = paragraphs[start:end + 1]
    cues = spec["cues"]
    cue_by_para = {c["para"]: i for i, c in enumerate(cues)}
    out_paras = []
    for idx, text in enumerate(chosen):
        source_idx = start + idx
        sentences = split_sentences(text)
        if " ".join(sentences) != " ".join(text.split()):
            raise SystemExit(f"sentence split is not lossless in {spec['source']} para {source_idx}")
        if source_idx not in cue_by_para:
            # inherit the preceding cue so the transcript/run-in blocks stay attached
            prior = [i for i in sorted(cue_by_para) if i <= source_idx]
            if not prior:
                raise SystemExit(f"no cue at or before para {source_idx}")
            cue_idx = cue_by_para[prior[-1]]
        else:
            cue_idx = cue_by_para[source_idx]
        out_paras.append({"text": text, "cue": cue_idx, "sentences": sentences})
    words = sum(len(p["text"].split()) for p in out_paras)
    return {
        "id": f"ch-{spec['number']:02d}-{spec['title'].lower().replace(' ', '-')}",
        "number": spec["number"],
        "title": spec["title"],
        "scene": spec["scene"] if "scene" in spec else None,
        "source": f"backend/src/content/manuscript/bodies/{spec['source']}.json",
        "sourceSha": raw["sha256"],
        "fullWords": len(raw["text"].split()),
        "sourceParas": len(paragraphs),
        "dek": spec["dek"],
        "excerpt": {
            "startPara": start,
            "endPara": end,
            "paragraphs": out_paras,
            "words": words,
        },
        "cueMerges": merges,
        "whitespaceCollapses": collapsed,
        "cues": cues,
        "guide": spec["guide"],
    }


def main() -> int:
    chapters = []
    for spec in CHAPTERS:
        spec["scene"] = {1: "F1", 4: "F3", 12: "F7"}[spec["number"]]
        ch = build_chapter(spec)
        # every cue must sit inside the excerpt and point at a real paragraph
        for cue in ch["cues"]:
            if not (ch["excerpt"]["startPara"] <= cue["para"] <= ch["excerpt"]["endPara"]):
                raise SystemExit(f"cue {cue['id']} outside excerpt for chapter {ch['number']}")
            if cue["para"] >= len(ch["excerpt"]["paragraphs"]):
                raise SystemExit(f"cue {cue['id']} para out of range")
        if len(ch["cues"]) < 3:
            raise SystemExit(f"chapter {ch['number']} has fewer than three cues")
        chapters.append(ch)

    payload = {
        "artifact": "immersive-reader-pilot",
        "generatedFor": "artifacts/pilot",
        "sourceOfTruth": "backend/src/content/manuscript/bodies/*.json",
        "normalization": "Continuation blocks rejoined when the prior block lacks terminal punctuation and the next block begins lowercase; no wording changes.",
        "scenes": SCENES,
        "chapters": chapters,
    }
    js = "// Generated by tools/build-data.py -- do not edit by hand.\n"
    js += "// Source sha256 values are verified against each manuscript body at build time.\n"
    js += "window.WALKTHROUGH = " + json.dumps(payload, indent=2, ensure_ascii=False) + ";\n"
    OUT.write_text(js, encoding="utf-8")

    for ch in chapters:
        print(
            f"ch{ch['number']:02d} {ch['title']:<18} excerpt {ch['excerpt']['startPara']}-{ch['excerpt']['endPara']}"
            f"  {ch['excerpt']['words']:4} words / {ch['fullWords']:4} total"
            f"  cues={len(ch['cues'])}  merges={ch['cueMerges']}"
        )
    print(f"wrote {OUT.relative_to(ROOT)} ({OUT.stat().st_size} bytes)")
    return 0


if __name__ == "__main__":
    sys.exit(main())