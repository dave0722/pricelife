"""One contact sheet of the default Black theme: title, round (timer), result, the 6 travel modes, share card."""
from PIL import Image, ImageDraw, ImageFont
import os
S = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'screenshots')
cells = [('Title', '01-title.png'), ('Round · 10 s timer', '05a-round-timer-running.png'), ('Result', '06-result-right.png'),
         ('Walk (Broke)', 'mode-1-walk.png'), ('Bike (Starter)', 'mode-2-bike.png'), ('Car (Comfortable)', 'mode-3-car.png'),
         ('Luxury car (Rich)', 'mode-4-sports.png'), ('Limo (Elite)', 'mode-5-limo.png'), ('Private jet (Billionaire)', 'mode-6-jet.png'),
         ('End of day', '08a-summary-distance.png'), ('Share card', '08b-share-card.png'), ('Leaderboard', '09-leaderboard.png')]
W, H, PAD, HEAD = 300, 650, 16, 34
cols = 6; rows = (len(cells) + cols - 1) // cols
sheet = Image.new('RGB', (cols * (W + PAD) + PAD, rows * (H + HEAD + PAD) + PAD + 50), (11, 11, 15))
d = ImageDraw.Draw(sheet)
try: f = ImageFont.truetype(os.path.join(S, '..', 'assets', 'fonts', 'Inter-Bold.ttf'), 18); big = ImageFont.truetype(os.path.join(S, '..', 'assets', 'fonts', 'PressStart2P-Regular.ttf'), 20)
except Exception: f = big = ImageFont.load_default()
d.text((PAD, 16), 'PriceLife · Black (default theme)', font=big, fill=(226, 190, 104))
for i, (label, fn) in enumerate(cells):
    x = PAD + (i % cols) * (W + PAD); y = 50 + PAD + (i // cols) * (H + HEAD + PAD)
    d.text((x, y), label, font=f, fill=(245, 243, 238))
    im = Image.open(os.path.join(S, fn)).convert('RGB'); im.thumbnail((W, H))
    sheet.paste(im, (x, y + HEAD))
out = os.path.join(S, 'black-theme-combined.png'); sheet.save(out); print(out, sheet.size)
