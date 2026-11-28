"""PriceLife brand assets in crisp pixel art: app/PWA icons, Android adaptive layers, favicon,
splash (coin + pixel 'PriceLife' wordmark) and a standalone wordmark. Default theme is Black.
Source: assets-src/brand/icon-hd.png (original coin art). Run: python3 scripts/make-brand.py"""
from PIL import Image, ImageDraw, ImageFont
import os
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
A = lambda *p: os.path.join(ROOT, 'assets', *p)
BG, GOLD, INK, CREAM = (11, 11, 15), (226, 190, 104), (5, 5, 6), (245, 243, 238)
FONT = A('fonts', 'PressStart2P-Regular.ttf')

def coin(grid=40):
    """Hand-drawn pixel coin (gold disc, rim, bevel, bold 'P' and a 3-point crown) on a grid x grid canvas."""
    G1, G2, G3, G4, HI, DK = (255, 214, 102), (232, 182, 64), (196, 140, 40), (140, 92, 24), (255, 244, 196), (92, 58, 14)
    im = Image.new('RGBA', (grid, grid), (0, 0, 0, 0)); o = im.load()
    cx, cy, R = grid / 2 - 0.5, grid / 2 + 3.5, grid * 0.40
    for y in range(grid):
        for x in range(grid):
            d = ((x - cx) ** 2 + (y - cy) ** 2) ** 0.5
            if d <= R:
                if d > R - 1.2: col = DK
                elif d > R - 3.2: col = G3 if (x - cx) + (y - cy) > 0 else G1
                elif d > R - 4.4: col = G4 if (x - cx) + (y - cy) < 0 else HI
                else: col = G2 if (x - cx) * 0.6 + (y - cy) > 2 else G1
                o[x, y] = col + (255,)
    # bold P (7 wide x 11 tall) with drop shadow
    P = ["111110", "1111111", "11000111", "11000011", "11000111", "1111111", "111110", "11", "11", "11", "11"]
    px0, py0 = int(cx) - 3, int(cy) - 5
    for dy, row in enumerate(P):
        for dx, ch in enumerate(row):
            if ch == '1':
                o[px0 + dx + 1, py0 + dy + 1] = HI + (255,)
    for dy, row in enumerate(P):
        for dx, ch in enumerate(row):
            if ch == '1': o[px0 + dx, py0 + dy] = (120, 74, 16, 255)
    # crown on top of the coin
    top = int(cy - R) + 3; cxi = int(cx)
    crown = ["1....1....1", "11..111..11", "111.111.111", "11111111111", "11111111111", "22222222222"]
    for dy, row in enumerate(crown):
        for dx, ch in enumerate(row):
            if ch != '.':
                o[cxi - 5 + dx, top - 5 + dy] = (DK if ch == '2' else (G1 if dy < 3 else G2)) + (255,)
    for gx in (cxi - 3, cxi, cxi + 3): o[gx, top - 1] = (229, 115, 122, 255)  # ruby studs
    return im

def up(img, size):  # integer nearest upscale, centred
    k = size // img.width; big = img.resize((img.width * k, img.height * k), Image.NEAREST)
    can = Image.new('RGBA', (size, size), (0, 0, 0, 0)); can.alpha_composite(big, ((size - big.width) // 2, (size - big.height) // 2)); return can

def wordmark(px=8, color=GOLD, shadow=INK):
    """'PriceLife' in Press Start 2P drawn at 8 px/pixel-unit then upscaled (crisp)."""
    f = ImageFont.truetype(FONT, 8); text = 'PriceLife'
    w = int(f.getlength(text)) + 2; im = Image.new('RGBA', (w, 10), (0, 0, 0, 0)); d = ImageDraw.Draw(im)
    d.text((1, 1), text, font=f, fill=shadow); d.text((0, 0), text, font=f, fill=color)
    return im.resize((im.width * px, im.height * px), Image.NEAREST)

def main():
    c = coin(40)
    def icon(size, pad_frac=0.12, bg=BG):
        can = Image.new('RGBA', (size, size), bg + (255,)); inner = int(size * (1 - 2 * pad_frac))
        k = max(1, inner // c.width); big = c.resize((c.width * k, c.height * k), Image.NEAREST)
        can.alpha_composite(big, ((size - big.width) // 2, (size - big.height) // 2)); return can
    icon(1024, 0.06).convert('RGB').save(A('icon.png'))
    icon(512, 0.14).convert('RGB').save(A('icon-512.png'))      # also maskable: safe zone respected
    icon(192, 0.14).convert('RGB').save(A('icon-192.png'))
    icon(48, 0.0).convert('RGB').save(A('favicon.png'))
    Image.new('RGB', (1024, 1024), BG).save(A('android-icon-background.png'))
    fg = Image.new('RGBA', (1024, 1024), (0, 0, 0, 0)); fg.alpha_composite(up(c, 576), (224, 224)); fg.save(A('android-icon-foreground.png'))
    mono = fg.copy(); a = mono.getchannel('A'); mono = Image.new('RGBA', mono.size, (255, 255, 255, 0)); mono.putalpha(a); mono.save(A('android-icon-monochrome.png'))
    # splash: coin + wordmark, transparent (splash background colour comes from app.json)
    sp = Image.new('RGBA', (1024, 1024), (0, 0, 0, 0)); sp.alpha_composite(up(c, 576), (224, 120))
    wm = wordmark(10); sp.alpha_composite(wm, ((1024 - wm.width) // 2, 760)); sp.save(A('splash-icon.png'))
    wordmark(8).save(A('wordmark.png'))
    # Play Store feature graphic 1024x500: coin left, wordmark + tagline right
    fgx = Image.new('RGBA', (1024, 500), BG + (255,)); fgx.alpha_composite(up(c, 360), (60, 60))
    wm = wordmark(7); fgx.alpha_composite(wm, (450, 180))
    f = ImageFont.truetype(FONT, 8); tag = Image.new('RGBA', (int(f.getlength('Guess the price.')) + 1, 9), (0, 0, 0, 0))
    ImageDraw.Draw(tag).text((0, 0), 'Guess the price.', font=f, fill=CREAM); tag = tag.resize((tag.width * 3, tag.height * 3), Image.NEAREST)
    fgx.alpha_composite(tag, (454, 280)); fgx.convert('RGB').save(A('feature-graphic.png'))
    print('brand assets written')
main()
