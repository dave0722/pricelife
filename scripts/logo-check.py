"""Stack the wordmark captures (qa/e2e/logo-check.spec.ts) 2x-zoomed with labels -> screenshots/neon/logo-check.png."""
from PIL import Image, ImageDraw, ImageFont
import os
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); D = os.path.join(ROOT, 'screenshots', 'logo')
f = ImageFont.truetype(os.path.join(ROOT, 'assets', 'fonts', 'Inter-Bold.ttf'), 28)
rows = []
for n, label in [('pixel7-title', 'Pixel 7 web (412x915 @2.625), title'), ('pixel7-topbar', 'Pixel 7 web, top bar'), ('android360-title', 'Android 360x800 @3, title'), ('android360-topbar', 'Android 360x800 @3, top bar')]:
    im = Image.open(os.path.join(D, n + '.png')).convert('RGB'); z = 2 if im.width < 700 else 1
    rows.append((label, im.resize((im.width * z, im.height * z), Image.NEAREST)))
W = max(r[1].width for r in rows) + 40; H = sum(r[1].height + 60 for r in rows) + 20
out = Image.new('RGB', (W, H), (10, 8, 30)); d = ImageDraw.Draw(out); y = 10
for label, im in rows:
    d.text((20, y), label, font=f, fill=(0, 234, 255)); y += 44
    out.paste(im, (20, y)); y += im.height + 16
out.save(os.path.join(ROOT, 'screenshots', 'neon', 'logo-check.png')); print(out.size)
