#!/usr/bin/env python3
"""Slice generated 3D icon sheets (solid magenta background) into transparent 384px WebP item art.
Usage: python3 scripts/slice-item-sheets.py <sheet_dir> <map.json> <out_dir>
map.json: {"g00.jpg": {"grid": 3, "cells": {"0": "slug", ...}}, ...}"""
import json, os, sys
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
sheet_dir, map_path, out_dir = sys.argv[1:4]
os.makedirs(out_dir, exist_ok=True)
W = np.array([1.0, 1.6, 1.4])  # weight G/B so reds/pinks stay distinct from the magenta key

def key(cell):
    a = np.asarray(cell.convert('RGB')).astype(np.float32)
    h, w, _ = a.shape
    border = np.concatenate([a[:4].reshape(-1, 3), a[-4:].reshape(-1, 3), a[:, :4].reshape(-1, 3), a[:, -4:].reshape(-1, 3)])
    bg = np.median(border, axis=0)
    d = np.sqrt((((a - bg) * W) ** 2).sum(-1))
    near = d < 70
    m = Image.fromarray((near * 255).astype(np.uint8)).copy()
    for x, y in [(0, 0), (w - 1, 0), (0, h - 1), (w - 1, h - 1), (w // 2, 0), (w // 2, h - 1), (0, h // 2), (w - 1, h // 2)]:
        if m.getpixel((x, y)) == 255: ImageDraw.floodfill(m, (x, y), 128)
    flood = np.asarray(m) == 128
    flood = flood | (d < 45)  # enclosed key-colour holes (handles, rings, nets)
    band = np.asarray(Image.fromarray((flood * 255).astype(np.uint8)).filter(ImageFilter.MaxFilter(5))) > 0
    alpha = np.ones((h, w), np.float32)
    ramp = np.clip((d - 30) / (130 - 30), 0, 1)
    alpha[band] = ramp[band]
    alpha[flood & (d < 30)] = 0
    # despill: remove the key colour mixed into semi-transparent edge pixels
    am = np.clip(alpha, 0.05, 1)[..., None]
    rgb = np.where((alpha < 1)[..., None], np.clip((a - (1 - am) * bg) / am, 0, 255), a)
    out = np.dstack([rgb, alpha * 255]).astype(np.uint8)
    return Image.fromarray(out, 'RGBA')

M = json.load(open(map_path))
n = 0
for sheet, spec in M.items():
    im = Image.open(os.path.join(sheet_dir, sheet)).convert('RGB')
    g = spec['grid']; cw, ch = im.width / g, im.height / g
    for idx, slug in spec['cells'].items():
        i = int(idx); r, c = divmod(i, g)
        cell = im.crop((round(c * cw), round(r * ch), round((c + 1) * cw), round((r + 1) * ch)))
        rgba = key(cell)
        al = np.asarray(rgba)[..., 3]
        ys, xs = np.where(al > 24)
        x0, x1, y0, y1 = xs.min(), xs.max() + 1, ys.min(), ys.max() + 1
        obj = rgba.crop((x0, y0, x1, y1))
        s = int(max(obj.width, obj.height) * 1.06)
        canvas = Image.new('RGBA', (s, s), (0, 0, 0, 0))
        canvas.paste(obj, ((s - obj.width) // 2, (s - obj.height) // 2))
        canvas.resize((384, 384), Image.LANCZOS).save(os.path.join(out_dir, slug + '.webp'), 'WEBP', quality=88, method=4)
        n += 1
print(n, 'images')
