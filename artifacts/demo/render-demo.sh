#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."

# Use an installed headless shell when Playwright's default revision is absent.
if [[ -z "${CHROMIUM_EXECUTABLE_PATH:-}" ]]; then
  for candidate in "$HOME"/.cache/ms-playwright/chromium_headless_shell-*/chrome-headless-shell-linux64/chrome-headless-shell; do
    if [[ -x "$candidate" ]]; then
      export CHROMIUM_EXECUTABLE_PATH="$candidate"
      break
    fi
  done
fi

node artifacts/demo/demo-film.cjs --strict-ui --start-servers
bash artifacts/demo/build-audio-bed.sh
ffmpeg -y -hide_banner -loglevel error \
  -i artifacts/demo/demo-film.webm \
  -i artifacts/demo/audio/demo-bed.wav \
  -map 0:v:0 -map 1:a:0 \
  -c:v libx264 -crf 18 -preset medium \
  -c:a aac -b:a 192k -movflags +faststart \
  artifacts/demo/demo-novel-audio.mp4

echo "wrote artifacts/demo/demo-novel-audio.mp4"