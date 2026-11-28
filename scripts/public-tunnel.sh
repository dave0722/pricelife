#!/usr/bin/env bash
# Free public URL with no account: static server + Cloudflare quick tunnel (https://*.trycloudflare.com).
# The URL lives only while both processes run (dies on box restart / kill). Logs in /tmp/pricelife-*.log.
set -euo pipefail
cd "$(dirname "$0")/.."
BIN="${CLOUDFLARED:-$HOME/bin/cloudflared}"
if [ ! -x "$BIN" ]; then
  mkdir -p "$(dirname "$BIN")"
  curl -fsSL -o "$BIN" https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-linux-amd64
  chmod +x "$BIN"
fi
pgrep -f "qa/serve.mjs dist-web 8090" >/dev/null || nohup node qa/serve.mjs dist-web 8090 > /tmp/pricelife-server.log 2>&1 &
pgrep -f "cloudflared tunnel --url http://localhost:8090" >/dev/null || nohup "$BIN" tunnel --no-autoupdate --url http://localhost:8090 > /tmp/pricelife-tunnel.log 2>&1 &
for i in $(seq 1 60); do
  URL=$(grep -oE 'https://[a-z0-9-]+\.trycloudflare\.com' /tmp/pricelife-tunnel.log | head -1 || true)
  [ -n "$URL" ] && { echo "$URL"; exit 0; }
  sleep 1
done
echo "tunnel did not report a URL; see /tmp/pricelife-tunnel.log" >&2; exit 1
