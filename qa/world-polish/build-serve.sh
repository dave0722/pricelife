#!/bin/bash
# world-polish local preview build + static server (offline QA). Usage: qa/world-polish/build-serve.sh <port>
set -e; cd "$(dirname "$0")/../.."
rm -rf dist-polish && EXPO_PUBLIC_PREVIEW=1 npx expo export -p web --output-dir dist-polish > /tmp/wp-build.log 2>&1 && node scripts/pwa-postexport.cjs dist-polish >> /tmp/wp-build.log 2>&1
[ -f /tmp/wp-serve.pid ] && kill "$(cat /tmp/wp-serve.pid)" 2>/dev/null || true
nohup node qa/world/_serve.mjs "$PWD/dist-polish" "${1:-8252}" > /tmp/wp-serve.log 2>&1 &
echo $! > /tmp/wp-serve.pid; echo "server pid $!"
