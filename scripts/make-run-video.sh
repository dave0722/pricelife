#!/usr/bin/env bash
# Records a full daily run with Playwright and converts it to screenshots/run.mp4 (H.264, 30 fps, phone size).
set -euo pipefail
cd "$(dirname "$0")/.."
VIDEO=1 npx playwright test run-video --project=phone-390 --workers=1 --reporter=line
ffmpeg -y -loglevel error -i qa/results/run.webm -vf "fps=30,scale=390:844:flags=lanczos,format=yuv420p" -c:v libx264 -preset slow -crf 20 -movflags +faststart screenshots/run.mp4
ls -l screenshots/run.mp4
