#!/usr/bin/env python3
"""World polish (Dec 2026): bake the CC0 Poly Haven sources into small tileable 512 px JPGs for public/world/tex/.
Sources (CC0-1.0, https://polyhaven.com/license), 1k JPG from https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/<id>/:
  leafy_grass (diff + nor_gl), clean_asphalt (diff + nor_gl), brushed_concrete_03 (diff + nor_gl).
Usage: python3 scripts/prep-world-tex.py <dir with downloaded *_diff.jpg / *_nor.jpg> <out dir>"""
import sys, numpy as np
from PIL import Image, ImageDraw
src, out = sys.argv[1], sys.argv[2]
S = 512
def load(n): return np.asarray(Image.open(f'{src}/{n}').convert('RGB').resize((S, S), Image.LANCZOS)).astype(np.float32) / 255.0
def lin(c): return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)
def srgb(c): c = np.clip(c, 0, 1); return np.where(c <= 0.0031308, c * 12.92, 1.055 * c ** (1 / 2.4) - 0.055)
def save(a, n, q=86): Image.fromarray((np.clip(a, 0, 1) * 255 + 0.5).astype(np.uint8)).save(f'{out}/{n}', quality=q, optimize=True, progressive=True)
def neutral(a, keep, mean_lin):
    """detail map: mostly luminance (hue comes from the terrain's vertex colour), scaled so its LINEAR mean is mean_lin"""
    L = lin(a); y = (0.2126 * L[..., 0] + 0.7152 * L[..., 1] + 0.0722 * L[..., 2])[..., None]
    m = y * (1 - keep) + L * keep; return srgb(m * (mean_lin / m.mean()))
# lawn detail: neutral-ish, linear mean 0.55, contrast kept (blades + clumps), so groundColor decides green / dry / park
g = load('leafy_grass_diff.jpg'); save(neutral(g, 0.25, 0.55), 'lawn_detail_diff.jpg')
save(load('leafy_grass_nor.jpg'), 'lawn_detail_nor_gl.jpg')
# asphalt: fine-grain, no crack lines; aged neighbourhood street grey (sRGB mean ~104)
a = load('clean_asphalt_diff.jpg'); L = lin(a); L = L * (0.135 / L.mean()); save(srgb(L), 'asphalt_street_diff.jpg')
save(load('clean_asphalt_nor.jpg'), 'asphalt_street_nor_gl.jpg')
# sidewalk: brushed concrete, light grey, 3 m tile (UV u = along the walk) with a tooled transverse joint every 1.5 m
c = load('brushed_concrete_03_diff.jpg'); c = neutral(c, 0.2, 0.36)
im = Image.fromarray((np.clip(c, 0, 1) * 255).astype(np.uint8)); d = ImageDraw.Draw(im, 'RGBA')
for x in (0, S // 2):
    for k, a_ in ((0, 120), (1, 70), (-1, 70), (2, 30), (-2, 30)): d.line([(x + k, 0), (x + k, S)], fill=(40, 38, 35, a_))
save(np.asarray(im).astype(np.float32) / 255.0, 'sidewalk_slab_diff.jpg')
save(load('brushed_concrete_03_nor.jpg'), 'sidewalk_slab_nor_gl.jpg')
print('ok')
