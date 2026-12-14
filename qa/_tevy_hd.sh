#!/bin/bash
cd /workspace/wt-rr-gfx
mkdir -p /workspace/rr-assets/tevy
for n in billboard-tower city-street-lamp concrete-overpass corner-shop-block glass-tower-crown glass-tower-lobby-floor glass-tower-office-floor korean-apartment-tower mixed-tenant-block neon-alley-bar-front-tin office-tower parking-garage pencil-building plane-tree skyscraper-kit storefront-module traffic-signal-mast newsstand-kiosk roof-water-tower; do
  v=$(python3 -c "import json;print(json.load(open('public/road/gfx/$n.meta.json'))['version'])")
  for l in 0 1; do f=/workspace/rr-assets/tevy/$n.lod$l.glb; [ -s $f ] || curl -sfL -o $f https://tevy.dev/models/$n/v$v/lod$l.glb & done
done; wait
python3 qa/_glbstat.py /workspace/rr-assets/tevy
