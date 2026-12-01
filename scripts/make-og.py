"""Social share image (Open Graph / Twitter large card): assets/og-image.png, 1200x630.
Uses only files already in the repo (neon wordmark, Montserrat OFL fonts). Run: python3 scripts/make-og.py"""
from PIL import Image, ImageDraw, ImageFilter, ImageFont
import os

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
A = lambda *p: os.path.join(ROOT, 'assets', *p)
W, H = 1200, 630
BG = (11, 11, 15)
MAGENTA, CYAN, GOLD, CREAM = (255, 64, 200), (110, 231, 255), (255, 200, 64), (245, 243, 238)


def glow(canvas, center, radius, color, alpha):
    layer = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(layer)
    cx, cy = center
    d.ellipse((cx - radius, cy - radius, cx + radius, cy + radius), fill=color + (alpha,))
    layer = layer.filter(ImageFilter.GaussianBlur(radius * 0.55))
    canvas.alpha_composite(layer)


def centered(draw, text, font, y, fill, shadow=None):
    w = draw.textlength(text, font=font)
    x = (W - w) / 2
    if shadow:
        draw.text((x + 3, y + 3), text, font=font, fill=shadow)
    draw.text((x, y), text, font=font, fill=fill)


def main():
    img = Image.new('RGBA', (W, H), BG + (255,))
    glow(img, (230, 90), 330, MAGENTA, 120)
    glow(img, (990, 560), 360, CYAN, 90)
    glow(img, (600, 330), 260, (120, 60, 255), 60)

    wm = Image.open(A('wordmark.png')).convert('RGBA')
    target_w = 940
    wm = wm.resize((target_w, round(wm.height * target_w / wm.width)), Image.LANCZOS)
    img.alpha_composite(wm, ((W - wm.width) // 2, 62))

    d = ImageDraw.Draw(img)
    tag = ImageFont.truetype(A('fonts', 'Montserrat-ExtraBoldItalic.ttf'), 54)
    sub = ImageFont.truetype(A('fonts', 'Montserrat-Bold.ttf'), 31)
    pill = ImageFont.truetype(A('fonts', 'Montserrat-ExtraBold.ttf'), 28)

    centered(d, 'Guess the price. Build your fortune.', tag, 376, CREAM, shadow=(40, 10, 70))
    centered(d, 'A new daily price-guessing game', sub, 462, (190, 190, 215))

    label = 'PLAY FREE  ·  NO ACCOUNT NEEDED'
    tw = d.textlength(label, font=pill)
    px, py, ph = (W - tw) / 2 - 34, 524, 62
    d.rounded_rectangle((px, py, px + tw + 68, py + ph), radius=ph // 2, fill=GOLD)
    d.text((px + 34, py + 12), label, font=pill, fill=(40, 24, 0))

    out = A('og-image.png')
    img.convert('RGB').save(out, optimize=True)
    print('wrote', out, os.path.getsize(out), 'bytes')


if __name__ == '__main__':
    main()
