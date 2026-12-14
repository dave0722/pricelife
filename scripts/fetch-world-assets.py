#!/usr/bin/env python3
"""PriceLife World: download the CC0 tevy.dev models the World uses, verify each file's published sha256 and CC0-1.0
license from tevy's own catalog (https://tevy.dev/models.json), and keep its metadata next to it (models/<slug>.meta.json).
Usage: python3 scripts/fetch-world-assets.py  (re-runnable; skips files whose hash already matches)."""
import hashlib, json, os, sys, urllib.request
OUT = os.path.join(os.path.dirname(__file__), '..', 'public', 'world', 'models')
# slug -> LOD (0 = full, 1 = game, 2 = far / tiny props)
WANT = {
  # the 12 World vehicles (2 per district)
  'kei-van': 1, 'hatchback': 1, 'estate-car': 1, 'family-minivan': 2, 'yellow-taxi': 1, 'pickup-truck': 1,
  'classic-coupe': 1, 'rally-car': 1, 'golf-cart': 1, 'dune-buggy': 2, 'hover-car': 1, 'motorhome': 1,
  # Starter Neighborhood buildings
  'red-cottage': 1, 'village-house': 1, 'timber-frame-house': 1, 'adobe-house': 1, 'garage': 1, 'corner-shop-block': 1,
  'roadside-diner': 1, 'tool-shed': 2,
  # street furniture / plants
  'mailbox': 2, 'fire-hydrant': 2, 'park-bench': 2, 'street-lamp': 2, 'stop-sign': 2, 'bus-stop': 2, 'utility-pole': 2,
  'plane-tree': 2, 'olive-tree': 2, 'clipped-hedge-straight': 1, 'level-crossing-gate': 1, 'roundpole-fence': 2, 'traffic-light': 2,
  # Suburban Heights (locked, seen across the gate) + the Downtown skyline on the horizon
  'ski-lodge': 1, 'office-tower': 2, 'apartment-block': 2, 'korean-apartment-tower': 2, 'pencil-building': 2,
  # connected-city pass: harbor / marina / airport / landmarks / transit / people / trees
  'sailing-yacht': 2, 'tugboat': 2, 'car-ferry': 2, 'lighthouse': 2, 'skyscraper-kit': 2, 'control-tower': 2,
  'aircraft-hangar': 2, 'boathouse': 2, 'wooden-jetty': 2, 'container-stack-40-ft-two-high': 2, 'water-tower': 2,
  'city-bus': 2, 'business-jet': 2, 'scots-pine': 2, 'village-church': 2, 'billboard-tower': 2,
  # t913u: 20 added World cars/aircraft, 2 per existing wealth level (the rest are above)
  'delivery-van': 2, 'non-step-city-bus': 2, 'utility-helicopter': 2, 'vintage-prop-fighter': 2, 'delta-fighter': 2, 'scifi-shuttle': 2, 'scifi-dropship': 2,
  # t973u: Starter corner stores / old industrial / street junk + Luxury Hills cars
  'village-shop': 2, 'general-store': 2, 'abandoned-warehouse': 2, 'dumpster': 2, 'wrecked-sedan': 2, 'supercar': 2, 'parking-garage': 2, 'mixed-tenant-block': 2, 'family-sedan': 2,
  'casual-walker': 2, 'hiker': 2, 'dog-walker': 2, 'road-worker': 2, 'cyclist': 2,
}
UA = {'User-Agent': 'Mozilla/5.0 PriceLife asset fetch'}
def get(url):
  return urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=120).read()
cat = {m['slug']: m for m in json.loads(get('https://tevy.dev/models.json'))['models']}
os.makedirs(OUT, exist_ok=True)
for slug, lod in WANT.items():
  m = cat[slug]
  if m.get('license') != 'CC0-1.0': sys.exit(f'{slug}: license {m.get("license")} is not CC0-1.0')
  f = next(x for x in m['files'] if x['lod'] == lod)
  dst = os.path.join(OUT, f'{slug}.glb')
  if os.path.exists(dst) and hashlib.sha256(open(dst, 'rb').read()).hexdigest() == f['sha256']: continue
  b = get('https://tevy.dev' + f['path'])
  if hashlib.sha256(b).hexdigest() != f['sha256']: sys.exit(f'{slug}: sha256 mismatch')
  open(dst, 'wb').write(b)
  meta = {k: m[k] for k in ('slug', 'name', 'category', 'description', 'license', 'version', 'dimensions', 'parts') if k in m}
  meta.update(source=f'https://tevy.dev/models/{slug}', file=f['path'], lod=lod, sha256=f['sha256'], triangles=f.get('triangles'))
  json.dump(meta, open(os.path.join(OUT, f'{slug}.meta.json'), 'w'), indent=1)
  print('ok', slug, lod, len(b) // 1024, 'KB')
