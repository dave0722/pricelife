"""assets/wordmark.png: the neon PRICELIFE wordmark (same look as src/ui/neon/kit.tsx Wordmark) on transparency, 1600 px wide.
Outline is drawn as a separate layer BEHIND the gradient fill, so overlapping glyph contours never show as stray lines."""
from PIL import Image, ImageDraw, ImageFont, ImageFilter, ImageChops
import os
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
f = ImageFont.truetype(os.path.join(ROOT, 'assets', 'fonts', 'Montserrat-BlackItalic.ttf'), 260)
W, H = 1700, 480; txt = 'PRICELIFE'; xy = (W // 2, 340)
def layer(fill, stroke=0):
    l = Image.new('RGBA', (W, H), (0, 0, 0, 0)); ImageDraw.Draw(l).text(xy, txt, font=f, fill=fill, anchor='ms', stroke_width=stroke, stroke_fill=fill); return l
out = Image.new('RGBA', (W, H), (0, 0, 0, 0))
glow = layer((255, 59, 200, 255), 14).filter(ImageFilter.GaussianBlur(26)); out.alpha_composite(glow)
out.alpha_composite(layer((58, 20, 112, 255), 7))  # outline behind
mask = layer((255, 255, 255, 255)).getchannel('A'); grad = Image.new('RGBA', (W, H)); d = ImageDraw.Draw(grad)
bb = mask.getbbox()
for y in range(H):
    k = min(1, max(0, (y - bb[1]) / (bb[3] - bb[1])))
    c = [(255, 255, 255), (228, 215, 255), (127, 243, 255)]; a, b, t = (c[0], c[1], k / .48) if k < .48 else (c[1], c[2], (k - .48) / .52)
    d.line([(0, y), (W, y)], fill=tuple(int(a[i] + (b[i] - a[i]) * t) for i in range(3)) + (255,))
grad.putalpha(mask); out.alpha_composite(grad)
# crown over "CE"
cr = ImageDraw.Draw(out); cx, cy, s = int(W * 0.565), 62, 62
pts = [(cx - s, cy + 40), (cx - s * .7, cy - 20), (cx - s * .3, cy + 15), (cx, cy - 35), (cx + s * .3, cy + 15), (cx + s * .7, cy - 20), (cx + s, cy + 40)]
cr.polygon(pts, fill=(255, 200, 61, 255)); cr.rectangle((cx - s, cy + 40, cx + s, cy + 56), fill=(255, 160, 40, 255))
out = out.crop(out.getbbox()); out.save(os.path.join(ROOT, 'assets', 'wordmark.png')); print(out.size)
