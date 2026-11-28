#!/usr/bin/env python3
"""Normalise every catalog-v3 picture (assets/items-v3/*.webp, Fluent + generated) so it sits the same way on the pedestal:
trim transparent padding (alpha > 20), scale the visible object so its longest side is 90% of the 384px canvas,
centre it horizontally (bounding-box centre nudged halfway toward the visual mass, so a side handle such as a
blender's doesn't pull the body off-centre) and stand it on a common baseline 5% above the bottom edge.
Idempotent. Usage: python3 scripts/center-item-art.py"""
import os, glob
import numpy as np
from PIL import Image, ImageFilter
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
S, FILL, BASE = 384, 0.90, 0.05
n = 0
for f in sorted(glob.glob(os.path.join(ROOT, 'assets', 'items-v3', '*.webp'))):
    im = Image.open(f).convert('RGBA')
    al = im.getchannel('A')
    # drop stray specks: anything farther than 25px from the opened (5px) main shape
    core = al.point(lambda v: 255 if v > 20 else 0).filter(ImageFilter.MinFilter(5)).filter(ImageFilter.MaxFilter(5))
    small = core.resize((core.width // 8, core.height // 8), Image.BOX).point(lambda v: 255 if v > 0 else 0)
    near = np.asarray(small.filter(ImageFilter.MaxFilter(7)).resize(core.size, Image.NEAREST)) > 0
    arr = np.asarray(im).copy(); arr[..., 3][~near] = 0; im = Image.fromarray(arr, 'RGBA')
    a = arr[..., 3].astype(np.float32)
    ys, xs = np.where(a > 20)
    obj = im.crop((xs.min(), ys.min(), xs.max() + 1, ys.max() + 1))
    k = FILL * S / max(obj.width, obj.height)
    obj = obj.resize((max(1, round(obj.width * k)), max(1, round(obj.height * k))), Image.LANCZOS)
    oa = np.asarray(obj)[..., 3].astype(np.float32)
    cols = oa.sum(0)
    mass_x = (cols * np.arange(obj.width)).sum() / max(cols.sum(), 1)
    cx = 0.5 * (obj.width / 2) + 0.5 * mass_x  # object-space x that goes to the canvas centre
    x = round(S / 2 - cx); x = min(max(x, 0), S - obj.width)
    y = round(S * (1 - BASE) - obj.height)
    out = Image.new('RGBA', (S, S), (0, 0, 0, 0)); out.paste(obj, (x, y), obj)
    out.save(f, 'WEBP', quality=88, method=4); n += 1
print(n, 'pictures centred')
