"""Slice the rear-view road car sheet (assets-src/road-cars/rear-sheet.jpg, green key) into assets/neon/road-*-rear.webp.
Home road ambient traffic (David, Nov 21 2026 8:14 PM). python3 scripts/slice-road-cars.py"""
import numpy as np
from PIL import Image
src = Image.open('assets-src/road-cars/rear-sheet.jpg').convert('RGB')
a = np.asarray(src).astype(np.float32)
r, g, b = a[..., 0], a[..., 1], a[..., 2]
greenness = g - np.maximum(r, b)
alpha = np.clip(1 - (greenness - 25) / 45, 0, 1)  # >70 = background, <25 = car
# despill: pull green down to max(r, b) on the edges
g2 = np.minimum(g, np.maximum(r, b) + 6)
rgba = np.dstack([r, g2, b, alpha * 255]).astype(np.uint8)
H, W = alpha.shape
names = ['car', 'limo', 'sports']
cols = (alpha > 0.5).sum(axis=0) > 3
# split at the two widest empty column gaps
runs = []; x = 0
while x < W:
    if cols[x]:
        s = x
        while x < W and cols[x]: x += 1
        runs.append([s, x])
    x += 1
merged = []
for s, e in runs:
    if merged and s - merged[-1][1] < 4: merged[-1][1] = e
    else: merged.append([s, e])
merged = sorted(sorted(merged, key=lambda m: m[1] - m[0])[-3:])
assert len(merged) == 3, merged
for n, (s, e) in zip(names, merged):
    rows = (alpha[:, s:e] > 0.5).any(axis=1); ys = np.where(rows)[0]
    y0, y1 = ys[0], ys[-1] + 1
    im = Image.fromarray(rgba[max(0, y0 - 4):y1 + 4, max(0, s - 4):e + 4], 'RGBA')
    scale = 360 / im.width
    im = im.resize((360, round(im.height * scale)), Image.LANCZOS)
    im.save(f'assets/neon/road-{n}-rear.webp', 'WEBP', quality=88, method=6)
    print(n, im.size)
