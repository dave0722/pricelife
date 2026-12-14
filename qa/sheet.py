import sys, glob, os
from PIL import Image, ImageDraw
d, ride, out = sys.argv[1], sys.argv[2], sys.argv[3]
zs = 'backroads road-town suburbs coast uptown road-city checkpoint mansion-menu island riches'.split()
fs = [(z, f'{d}/{ride}-{z}.png') for z in zs if os.path.exists(f'{d}/{ride}-{z}.png')]
W, H = 234, 506
sheet = Image.new('RGB', (W * 5, (H + 16) * ((len(fs) + 4) // 5)), (10, 10, 20)); dr = ImageDraw.Draw(sheet)
for i, (z, f) in enumerate(fs):
    x, y = (i % 5) * W, (i // 5) * (H + 16); sheet.paste(Image.open(f).convert('RGB').resize((W, H)), (x, y + 16)); dr.text((x + 4, y + 2), f'{ride} {z}', fill=(255, 255, 255))
sheet.save(out); print(out, len(fs))
