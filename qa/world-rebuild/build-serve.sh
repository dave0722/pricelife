#!/bin/bash
# local preview build + static server for QA (offline harness aborts every non-local request). Usage: qa/world-rebuild/build-serve.sh <port>
set -e; cd "$(dirname "$0")/../.."
rm -rf dist-rebuild && EXPO_PUBLIC_PREVIEW=1 npx expo export -p web --output-dir dist-rebuild > /tmp/wr-build.log 2>&1 && node scripts/pwa-postexport.cjs dist-rebuild >> /tmp/wr-build.log 2>&1
nohup node qa/world/_serve.mjs "$PWD/dist-rebuild" "${1:-8231}" > /tmp/wr-serve.log 2>&1 &
echo "server pid $!"
