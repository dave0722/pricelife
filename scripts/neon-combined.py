"""3x2 contact sheet of the 6 NEON-SPEC screens (6-choice build) -> screenshots/neon-combined.png."""
from PIL import Image, ImageDraw, ImageFont
import os
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); S = os.path.join(ROOT, 'screenshots', 'neon')
cells = [('Home · Road to Riches', '1-home.png'), ('Round · pick 1 of 6 prices (20 s)', '2-round-choices.png'), ('Result', '3-result-choices-right.png'),
         ('Journey', '4-journey.png'), ('Challenges', '5-challenges.png'), ('Profile', '6-profile.png')]
W, H, PAD, HEAD = 412, 915, 24, 44
cols, rows = 3, 2
sheet = Image.new('RGB', (cols * (W + PAD) + PAD, rows * (H + HEAD + PAD) + PAD + 60), (8, 10, 30))
d = ImageDraw.Draw(sheet)
fdir = os.path.join(ROOT, 'assets', 'fonts')
def font(names, size):
    for n in names:
        p = os.path.join(fdir, n)
        if os.path.exists(p): return ImageFont.truetype(p, size)
    return ImageFont.load_default()
f = font(['Montserrat-Bold.ttf', 'Inter-Bold.ttf'], 22); big = font(['Montserrat-Black.ttf', 'Montserrat-ExtraBold.ttf', 'Inter-Bold.ttf'], 30)
d.text((PAD, 18), 'PriceLife · Neon (6-choice build)', font=big, fill=(34, 230, 255))
for i, (label, fn) in enumerate(cells):
    x = PAD + (i % cols) * (W + PAD); y = 60 + PAD + (i // cols) * (H + HEAD + PAD)
    d.text((x, y + 6), label, font=f, fill=(240, 240, 255))
    im = Image.open(os.path.join(S, fn)).convert('RGB').resize((W, H), Image.LANCZOS)
    sheet.paste(im, (x, y + HEAD))
out = os.path.join(ROOT, 'screenshots', 'neon-combined.png'); sheet.save(out, optimize=True); print(out, sheet.size)
