#!/usr/bin/env python3
"""Downtown gfx upgrade (rr-gfx): download CC0 tevy.dev models into public/road/gfx/, verify the published sha256 and
the CC0-1.0 license from https://tevy.dev/models.json, keep <slug>.meta.json next to each file. Re-runnable."""
import hashlib, json, os, sys, urllib.request
OUT = os.path.join(os.path.dirname(__file__), '..', 'public', 'road', 'gfx')
WANT = {
  # buildings (varied silhouettes, no recoloured clones)
  'office-tower': 2, 'skyscraper-kit': 2, 'korean-apartment-tower': 2, 'pencil-building': 2, 'mixed-tenant-block': 2,
  'corner-shop-block': 2, 'parking-garage': 2, 'glass-tower-lobby-floor': 1, 'glass-tower-office-floor': 1, 'glass-tower-crown': 1,
  'storefront-module': 1, 'neon-alley-bar-front-tin': 1, 'roof-water-tower': 2, 'rooftop-sign-frame': 2, 'billboard-tower': 2,
  # street
  'city-street-lamp': 1, 'traffic-signal-mast': 2, 'park-bench': 2, 'concrete-planter': 2, 'potted-houseplant': 2,
  'plane-tree': 2, 'fire-hydrant': 2, 'city-sidewalk-guard-fence-12-m': 1, 'vertical-sign-tower-led': 1, 'vertical-sign-tower-tall': 1,
  'holo-blade-sign': 1, 'black-steel-street-bollard': 1, 'concrete-overpass': 1, 'newsstand-kiosk': 2,
  # traffic
  'suv': 2, 'city-taxi': 2, 'police-car': 2, 'delivery-van': 2, 'city-bus': 2,
  # obstacles
  'road-barrier': 1, 'traffic-cone': 1, 'concrete-block-barricade': 1, 'blue-wooden-sawhorse-barrier': 1, 'traffic-barrel': 2,
  'excavator': 2, 'road-roller': 2, 'steam-pipe-run': 2, 'fallen-log': 1, 'scaffolding-ground-bay': 1, 'quad-rotor-recon-drone': 2,
  'tower-crane': 2, 'power-pylon': 2, 'temporary-mesh-fence-panel': 1,
}
UA = {'User-Agent': 'Mozilla/5.0 PriceLife asset fetch'}
def get(url): return urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=120).read()
cat = {m['slug']: m for m in json.loads(get('https://tevy.dev/models.json'))['models']}
os.makedirs(OUT, exist_ok=True)
for slug, lod in WANT.items():
  m = cat[slug]
  if m.get('license') != 'CC0-1.0': sys.exit(f'{slug}: license {m.get("license")}')
  f = next(x for x in m['files'] if x['lod'] == lod)
  dst = os.path.join(OUT, f'{slug}.glb')
  if not (os.path.exists(dst) and hashlib.sha256(open(dst, 'rb').read()).hexdigest() == f['sha256']):
    b = get('https://tevy.dev' + f['path'])
    if hashlib.sha256(b).hexdigest() != f['sha256']: sys.exit(f'{slug}: sha256 mismatch')
    open(dst, 'wb').write(b)
  meta = {k: m[k] for k in ('slug', 'name', 'category', 'license', 'version', 'dimensions') if k in m}
  meta.update(source=f'https://tevy.dev/models/{slug}', file=f['path'], lod=lod, sha256=f['sha256'], triangles=f.get('triangles'), bytes=f.get('bytes'))
  json.dump(meta, open(os.path.join(OUT, f'{slug}.meta.json'), 'w'), indent=1)
  print('ok', slug, lod, f.get('triangles'), (f.get('bytes') or 0) // 1024, 'KB')
