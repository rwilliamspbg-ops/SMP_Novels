#!/usr/bin/env bash
#
# Regenerate the novel explainer: record the real /novel/ app with Playwright,
# add the instrumental soundtrack bed, and encode the README MP4 plus a 30s GIF.
#
# Usage:
#   bash artifacts/demo/render-novel-explainer.sh
#   bash artifacts/demo/render-novel-explainer.sh --out path.mp4 --gif path.gif
#
# Outputs (default):
#   artifacts/demo/novel-explainer.mp4
#   artifacts/demo/novel-explainer.gif
#
# The raw WebM/timeline are written to a temporary directory and removed.

set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$ROOT"

OUT="artifacts/demo/novel-explainer.mp4"
GIF="artifacts/demo/novel-explainer.gif"

while [[ $# -gt 0 ]]; do
  case "$1" in
    --out)
      OUT="$2"
      shift 2
      ;;
    --gif)
      GIF="$2"
      shift 2
      ;;
    *)
      echo "Unknown argument: $1" >&2
      exit 2
      ;;
  esac
done

for tool in node ffmpeg ffprobe; do
  command -v "$tool" >/dev/null || { echo "Missing required tool: $tool" >&2; exit 2; }
done

[[ -f artifacts/demo/audio/demo_soundtrack.wav ]] || {
  echo "Missing audio bed: artifacts/demo/audio/demo_soundtrack.wav" >&2
  exit 2
}

WORK="$(mktemp -d "${TMPDIR:-/tmp}/novel-explainer-render.XXXXXX")"
cleanup() { rm -rf "$WORK"; }
trap cleanup EXIT

echo "[1/3] Recording the novel explainer (this takes about two minutes)..."
export CHROMIUM_EXECUTABLE_PATH="${CHROMIUM_EXECUTABLE_PATH:-/home/ryan/.hermes/tools/chromium-1254/chrome-linux64/chrome}"
node artifacts/demo/render-novel-explainer.cjs \
  --out "$WORK/novel-explainer.webm" \
  --timeline "$WORK/novel-explainer.timeline.json"

DUR="$(ffprobe -v error -show_entries format=duration -of csv=p=0 "$WORK/novel-explainer.webm")"
FADE_OUT="$(awk -v d="$DUR" 'BEGIN { printf "%.3f", (d > 4 ? d - 3 : 0) }')"
BED="$WORK/bed.wav"

echo "[2/3] Building the audio bed and muxing ${OUT}..."
ffmpeg -y -v error \
  -stream_loop -1 -i artifacts/demo/audio/demo_soundtrack.wav \
  -t "$DUR" \
  -af "afade=t=in:st=0:d=2,afade=t=out:st=${FADE_OUT}:d=3,volume=-18dB" \
  -c:a pcm_s16le "$BED"

ffmpeg -y -v error \
  -i "$WORK/novel-explainer.webm" \
  -i "$BED" \
  -map 0:v:0 -map 1:a:0 \
  -c:v libx264 -crf 22 -preset medium -pix_fmt yuv420p \
  -c:a aac -b:a 128k \
  -movflags +faststart \
  "$WORK/novel-explainer.mp4"

echo "[3/3] Encoding the ${GIF} teaser..."
mkdir -p "$(dirname "$OUT")" "$(dirname "$GIF")"
ffmpeg -y -v error \
  -ss 0 -t 30 -i "$WORK/novel-explainer.mp4" \
  -an \
  -vf "scale=640:-2:flags=lanczos,fps=12,split[a][b];[a]palettegen=max_colors=128[p];[b][p]paletteuse=dither=bayer:bayer_scale=3" \
  -loop 0 "$GIF"

mkdir -p "$(dirname "$OUT")" "$(dirname "$GIF")"
mv "$WORK/novel-explainer.mp4" "$OUT"

echo
echo "Novel explainer ready"
ffprobe -v error -show_entries format=duration,size:stream=codec_name,width,height,r_frame_rate \
  -of default=noprint_wrappers=1 "$OUT"
echo "GIF: $GIF"
ffprobe -v error -show_entries format=duration,size -of default=noprint_wrappers=1 "$GIF"