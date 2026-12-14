#!/usr/bin/env python3
"""Build 384px WebP icons used by itemsRoadExtra (Microsoft Fluent Emoji 3D, MIT).

Downloads Fluent 3D PNGs (or reads a local fluentui-emoji checkout), resizes them,
and writes two derived produce icons:

  pumpkin.webp     — Jack-o-lantern with the carved face filled, so "Pie Pumpkin (lb)"
                     is an uncarved produce pumpkin, not a Halloween face or a watermelon.
  cantaloupe.webp  — Melon recolored tan so Cantaloupe is not a watermelon slice.

Usage:
  python3 scripts/road-extra-icons.py [--fluent-root /path/to/fluentui-emoji]
"""
import argparse, os, urllib.parse, urllib.request
from PIL import Image, ImageDraw, ImageFilter
import numpy as np

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'assets', 'items-v3')
BASE = 'https://raw.githubusercontent.com/microsoft/fluentui-emoji/main/assets/'

# folder, 3D filename (note: Jack-o-lantern uses hyphens, not underscores)
DIRECT = {
    'melon': ('Melon', 'melon_3d.png'),
    'coconut': ('Coconut', 'coconut_3d.png'),
    'cherries': ('Cherries', 'cherries_3d.png'),
    'eggplant': ('Eggplant', 'eggplant_3d.png'),
    'garlic': ('Garlic', 'garlic_3d.png'),
    'lime': ('Lime', 'lime_3d.png'),
    'meat_on_bone': ('Meat on bone', 'meat_on_bone_3d.png'),
    'cut_of_meat': ('Cut of meat', 'cut_of_meat_3d.png'),
    'peach': ('Peach', 'peach_3d.png'),
}

def to_webp(im, dest):
    im = im.convert('RGBA')
    if im.size != (384, 384):
        im = im.resize((384, 384), Image.LANCZOS)
    os.makedirs(os.path.dirname(dest), exist_ok=True)
    im.save(dest, 'WEBP', quality=88, method=6)

def load_fluent(folder, filename, fluent_root):
    if fluent_root:
        p = os.path.join(fluent_root, 'assets', folder, '3D', filename)
        if os.path.exists(p):
            return Image.open(p).convert('RGBA')
    url = BASE + urllib.parse.quote(folder) + '/3D/' + urllib.parse.quote(filename)
    data = urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': 'pricelife-icons'}), timeout=30).read()
    import io
    return Image.open(io.BytesIO(data)).convert('RGBA')

def rgb_to_hsv_np(rgb):
    r, g, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]
    mx = np.maximum(np.maximum(r, g), b)
    mn = np.minimum(np.minimum(r, g), b)
    df = np.maximum(mx - mn, 1e-6)
    h = np.zeros_like(mx)
    h = np.where(mx == r, (g - b) / df, h)
    h = np.where(mx == g, 2 + (b - r) / df, h)
    h = np.where(mx == b, 4 + (r - g) / df, h)
    h = (h / 6) % 1
    s = np.where(mx == 0, 0, df / np.maximum(mx, 1e-6))
    return h, s, mx

def hsv_to_rgb_np(h, s, v):
    i = np.floor(h * 6).astype(int)
    f = h * 6 - i
    p = v * (1 - s)
    q = v * (1 - f * s)
    t = v * (1 - (1 - f) * s)
    i = i % 6
    r = np.choose(i, [v, q, p, p, t, v])
    g = np.choose(i, [t, v, v, q, p, p])
    b = np.choose(i, [p, p, t, v, v, q])
    return np.stack([r, g, b], -1)

def make_pumpkin(jol: Image.Image) -> Image.Image:
    """Fill the Jack-o-lantern face so the icon is an uncarved pie pumpkin."""
    a = np.asarray(jol).astype(np.float32)
    rgb, al = a[..., :3], a[..., 3]
    h, s, v = rgb_to_hsv_np(rgb / 255)
    visible = al > 20
    purple = (h > 0.69) & (h < 0.89) & (s > 0.2) & visible
    dark = (v < 0.45) & (h > 0.55) & visible
    mask = purple | dark
    mask = (np.asarray(Image.fromarray(mask.astype(np.uint8) * 255).filter(ImageFilter.MaxFilter(7))) > 0) & visible.astype(bool)
    orange = ((h < 0.12) | (h > 0.95)) & visible & (~mask)
    filled = rgb.copy()
    H, W = mask.shape
    for y in range(H):
        xs = np.where(mask[y])[0]
        if len(xs) == 0:
            continue
        src = np.where(orange[y])[0]
        if len(src) == 0:
            continue
        for x in xs:
            left, right = src[src < x], src[src > x]
            if len(left) and len(right):
                l, r = left[-1], right[0]
                t = (x - l) / (r - l)
                filled[y, x] = filled[y, l] * (1 - t) + filled[y, r] * t
            elif len(left):
                filled[y, x] = filled[y, left[-1]]
            else:
                filled[y, x] = filled[y, right[0]]
    acc = np.pad(filled, ((2, 2), (2, 2), (0, 0)), mode='edge')
    sm = np.zeros_like(filled)
    for dy in range(-2, 3):
        for dx in range(-2, 3):
            sm += acc[2 + dy:2 + dy + H, 2 + dx:2 + dx + W]
    sm /= 25
    filled[mask] = sm[mask]
    pump = Image.fromarray(np.dstack([np.clip(filled, 0, 255).astype(np.uint8), al.astype(np.uint8)]))
    # Soften any leftover face ghost
    blur = pump.filter(ImageFilter.GaussianBlur(1.1))
    m = Image.new('L', pump.size, 0)
    ImageDraw.Draw(m).ellipse((80, 108, 176, 190), fill=255)
    m = m.filter(ImageFilter.GaussianBlur(6))
    ma = np.asarray(m).astype(np.float32) / 255.0 * 0.65
    p = np.asarray(pump).astype(np.float32)
    b = np.asarray(blur).astype(np.float32)
    return Image.fromarray(np.clip(p * (1 - ma[..., None]) + b * ma[..., None], 0, 255).astype(np.uint8), 'RGBA')

def make_cantaloupe(melon: Image.Image) -> Image.Image:
    """Recolor the pale-green Fluent melon to a tan cantaloupe; keep the brown stem."""
    ma = np.asarray(melon).astype(np.float32)
    mh, ms, mv = rgb_to_hsv_np(ma[..., :3] / 255)
    mvis = ma[..., 3] > 20
    fruit = mvis & ((mh * 360) > 40) & ((mh * 360) < 160)
    h, s, v = mh.copy(), ms.copy(), mv.copy()
    h[fruit] = 32 / 360
    med_s = np.median(ms[fruit])
    s[fruit] = np.clip(ms[fruit] * (0.55 / max(med_s, 1e-3)), 0, 1)
    v[fruit] = np.clip(mv[fruit] * 0.98, 0, 1)
    out = ma.copy()
    out[..., :3] = np.clip(hsv_to_rgb_np(h, s, v) * 255, 0, 255)
    return Image.fromarray(np.clip(out, 0, 255).astype(np.uint8), 'RGBA')

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--fluent-root', default=os.environ.get('FLUENT_ROOT'))
    args = ap.parse_args()
    for stem, (folder, filename) in DIRECT.items():
        im = load_fluent(folder, filename, args.fluent_root)
        to_webp(im, os.path.join(OUT, stem + '.webp'))
        print('wrote', stem)
    melon = load_fluent('Melon', 'melon_3d.png', args.fluent_root)
    to_webp(make_cantaloupe(melon), os.path.join(OUT, 'cantaloupe.webp'))
    print('wrote cantaloupe')
    jol = load_fluent('Jack-o-lantern', 'jack-o-lantern_3d.png', args.fluent_root)
    to_webp(make_pumpkin(jol), os.path.join(OUT, 'pumpkin.webp'))
    print('wrote pumpkin')

if __name__ == '__main__':
    main()
