#!/usr/bin/env bash
set -euo pipefail
cd /home/ryan/SMP_Novels
AUD=artifacts/demo/audio
OUT=$AUD/demo-bed.wav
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

seg 1 $AUD/prologue.wav 0 21.240 0.600 0.250 0
seg 2 $AUD/chapter1.wav 0 20.550 0.250 0.250 4
seg 3 $AUD/chapter1.wav 20.550 30.280 0.250 0.250 1
seg 4 $AUD/labs.wav 0 20.800 0.250 0.250 0
seg 5 $AUD/labs.wav 11.640 30.000 0.250 0.600 0

{
  for f in "$TMP"/{1,2,3,4,5}.wav; do printf "file '%s'\n" "$f"; done
} > "$TMP/list.txt"

ffmpeg -y -hide_banner -loglevel error -f concat -safe 0 -i "$TMP/list.txt" -c copy "$TMP/raw.wav"
MAX=$(ffmpeg -hide_banner -i "$TMP/raw.wav" -af volumedetect -f null - 2>&1 \
  | sed -n 's/.*max_volume: \(.*\) dB/\1/p' | tail -1)
GAIN=$(awk -v m="$MAX" 'BEGIN { printf "%.2f", -1.5 - m }')
ffmpeg -y -hide_banner -loglevel error -i "$TMP/raw.wav" -c:a pcm_s16le "$OUT"

echo "max_source=${MAX} dB gain=${GAIN} dB"