#!/usr/bin/env bash
set -euo pipefail
ROOT=$(cd "$(dirname "$0")/../.." && pwd)
cd "$ROOT"
AUD=artifacts/demo/audio
OUT=$AUD/demo-bed.wav
VIDEO=artifacts/demo/demo-film.webm
TIMELINE=artifacts/demo/demo-film.timeline.json

[[ -f "$VIDEO" ]] || { echo "missing $VIDEO; run demo-film.cjs first" >&2; exit 1; }
[[ -f "$TIMELINE" ]] || { echo "missing $TIMELINE; run demo-film.cjs first" >&2; exit 1; }

VIDEO_DUR=$(ffprobe -v error -show_entries format=duration -of default=nw=1:nk=1 "$VIDEO")
read -r D1 D2 D3 D4 D5 < <(node -e '
const fs = require("fs");
const [, timeline, video] = process.argv;
const data = JSON.parse(fs.readFileSync(timeline, "utf8"));
const d = data.sections.map((section) => Number(section.duration));
if (d.length !== 5) throw new Error(`expected 5 sections, got ${d.length}`);
const fixed = d.slice(0, 4).reduce((sum, value) => sum + value, 0);
d[4] = Number(video) - fixed;
if (d.some((value) => !Number.isFinite(value) || value <= 0)) {
  throw new Error(`invalid section durations: ${d.join(", ")}`);
}
process.stdout.write(`${d.map((value) => value.toFixed(3)).join(" ")}\n`);
' "$TIMELINE" "$VIDEO_DUR")

awk -v d="$D5" 'BEGIN { exit !(d <= 30) }' || {
  echo "section 5 (${D5}s) is longer than the labs cue; extend or re-record" >&2
  exit 1
}

C3_END=$(awk -v a="$D2" -v b="$D3" 'BEGIN { printf "%.3f", a + b }')
C5_START=$(awk -v d="$D5" 'BEGIN { printf "%.3f", 30 - d }')

TMP=$(mktemp -d)
trap 'rm -rf "$TMP"' EXIT

seg() {
  local name="$1" src="$2" start="$3" end="$4" fin="$5" fout="$6" gain="${7:-0}"
  local dur
  dur=$(awk -v s="$start" -v e="$end" 'BEGIN { printf "%.3f", e - s }')
  ffmpeg -y -hide_banner -loglevel error -i "$src" \
    -af "atrim=start=${start}:end=${end},asetpts=PTS-STARTPTS,afade=t=in:st=0:d=${fin},afade=t=out:st=$(awk -v d="$dur" -v f="$fout" 'BEGIN { printf "%.3f", d - f }'):d=${fout},volume=${gain}dB" \
    -c:a pcm_s16le "$TMP/$name.wav"
}

seg 1 "$AUD/prologue.wav" 0 "$D1" 0.600 0.250 0
seg 2 "$AUD/chapter1.wav" 0 "$D2" 0.250 0.250 4
seg 3 "$AUD/chapter1.wav" "$D2" "$C3_END" 0.250 0.250 1
seg 4 "$AUD/labs.wav" 0 "$D4" 0.250 0.250 0
seg 5 "$AUD/labs.wav" "$C5_START" 30.000 0.250 0.600 0

{
  for f in "$TMP"/{1,2,3,4,5}.wav; do printf "file '%s'\n" "$f"; done
} > "$TMP/list.txt"

ffmpeg -y -hide_banner -loglevel error -f concat -safe 0 -i "$TMP/list.txt" -c copy "$TMP/raw.wav"
ffmpeg -y -hide_banner -loglevel error -i "$TMP/raw.wav" -c:a pcm_s16le "$OUT"

OUT_DUR=$(ffprobe -v error -show_entries format=duration -of default=nw=1:nk=1 "$OUT")
awk -v a="$OUT_DUR" -v b="$VIDEO_DUR" 'BEGIN { d = a - b; if (d < 0) d = -d; exit !(d < 0.05) }' || {
  echo "audio bed (${OUT_DUR}s) does not match video (${VIDEO_DUR}s)" >&2
  exit 1
}

echo "video=${VIDEO_DUR}s bed=${OUT_DUR}s sections=${D1}/${D2}/${D3}/${D4}/${D5}"