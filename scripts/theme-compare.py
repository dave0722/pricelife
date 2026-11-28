#!/usr/bin/env python3
"""Combine title/round/result shots per theme into screenshots/themes/compare-<id>.png (+ all-themes.png)."""
import os
from PIL import Image, ImageDraw, ImageFont
D = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'screenshots', 'themes')
NAMES = {'black': 'Black (default)', 'original': 'Original', 'midnight': 'Midnight', 'sunset': 'Sunset', 'mint': 'Mint Clean', 'mono': 'Mono Gold'}
FONT = os.path.join(os.path.dirname(D), '..', 'assets', 'fonts', 'Inter-Bold.ttf')
rows = []
for tid, name in NAMES.items():
    ims = [Image.open(f'{D}/{tid}-{n}.png').convert('RGB') for n in ('1-title', '2-round', '3-result')]
    w, h = ims[0].size; pad = 24; head = 90
    out = Image.new('RGB', (w * 3 + pad * 4, h + head + pad), ims[1].getpixel((5, h - 5)))
    out = Image.new('RGB', out.size, (24, 24, 28))
    d = ImageDraw.Draw(out); f = ImageFont.truetype(FONT, 44); f2 = ImageFont.truetype(FONT, 26)
    d.text((pad, 22), f'{name}', fill=(255, 255, 255), font=f)
    for i, (im, lab) in enumerate(zip(ims, ('Title', 'Round (10 s timer)', 'Result'))):
        x = pad + i * (w + pad); out.paste(im, (x, head)); d.text((x + w - d.textlength(lab, font=f2), 34), lab, fill=(170, 170, 180), font=f2)
    out.save(f'{D}/compare-{tid}.png'); rows.append(out)
W = rows[0].width; s = 0.5
allimg = Image.new('RGB', (int(W * s), int(sum(r.height for r in rows) * s)), (24, 24, 28)); y = 0
for r in rows: rr = r.resize((int(r.width * s), int(r.height * s))); allimg.paste(rr, (0, y)); y += rr.height
allimg.save(f'{D}/all-themes.png'); print('ok', len(rows))
