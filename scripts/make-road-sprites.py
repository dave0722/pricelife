#!/usr/bin/env python3
"""Draws PriceLife's original pixel-art road sprites (top-down 3/4 view) into one sprite sheet.
Output: assets/pixel/road.png (1x pixels) + src/pixel/sheet.ts (frame rects). All art is original (CC0-style, made here).
Usage: python3 scripts/make-road-sprites.py
"""
import os, json
from PIL import Image, ImageDraw
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
def h(c): c = c.lstrip('#'); return tuple(int(c[i:i+2], 16) for i in (0, 2, 4)) + (255,)
P = {k: h(v) for k, v in dict(
    ink='#22104A', out='#1E0847', white='#FFFFFF', cream='#FFF8E7', skin='#F5B97A', skin2='#D98A52', hair='#5A2E12',
    shirt='#E0479E', pants='#2B2F4A', pack='#8A4B1F', pack2='#B56A00', gold='#FFD23F', gold2='#FFB800', goldd='#B56A00',
    blue='#5BC0EB', blue2='#2F7FB8', glass='#1F3550', glass2='#7FB8E0', orange='#FF7A00', orange2='#C24F00', red='#FF5A5F',
    black='#15151F', black2='#33334A', grey='#9AA4B2', grey2='#5E6675', green='#3DD16B', green2='#16A34A', greend='#0B6B2E',
    leaf='#2FA84F', trunk='#7A4A22', purple='#6A2BD8', purple2='#4A1A9E', violet='#8C4BFF', pink='#FF9EC8', roof='#C0392B',
    roof2='#8E2A20', wall='#F3E3C3', wall2='#D9C29A', sand='#E8C27A', shadow='#00000055', window='#FFE58A', teal='#2EC4B6').items()}
P['shadow'] = (0, 0, 0, 80)

sprites = {}
def new(w, hh): return Image.new('RGBA', (w, hh), (0, 0, 0, 0))
def px(d, pts, c):
    for p in pts: d.point(p, fill=P[c])
def rect(d, x0, y0, x1, y1, c): d.rectangle([x0, y0, x1, y1], fill=P[c])

# ---- walker (front view, walking toward the bottom of the screen), 4 frames 12x18 ----
for f in range(4):
    im = new(12, 18); d = ImageDraw.Draw(im)
    step = [0, 1, 0, -1][f]
    d.ellipse([2, 15, 9, 17], fill=P['shadow'])
    rect(d, 1, 6, 10, 12, 'pack'); rect(d, 2, 7, 9, 11, 'pack2')            # backpack behind
    rect(d, 3, 1, 8, 6, 'skin'); rect(d, 3, 0, 8, 2, 'hair'); rect(d, 2, 1, 2, 4, 'hair'); rect(d, 9, 1, 9, 4, 'hair')
    px(d, [(4, 4), (7, 4)], 'ink')
    rect(d, 3, 7, 8, 11, 'shirt'); rect(d, 2, 7 + max(0, step), 2, 10 + max(0, step), 'skin'); rect(d, 9, 7 + max(0, -step), 9, 10 + max(0, -step), 'skin')
    rect(d, 3, 12, 5, 14 + (1 if step > 0 else 0), 'pants'); rect(d, 6, 12, 8, 14 + (1 if step < 0 else 0), 'pants')
    px(d, [(3, 15 if step > 0 else 14), (4, 15 if step > 0 else 14)], 'black'); px(d, [(7, 15 if step < 0 else 14), (8, 15 if step < 0 else 14)], 'black')
    sprites[f'walk{f}'] = im

# ---- cyclist (top-down, riding toward the bottom), 6-frame pedal cycle 14x22 ----
import math
for f in range(6):
    im = new(14, 22); d = ImageDraw.Draw(im)
    a = f * math.pi / 3                     # crank angle, 60 degrees per frame
    d.ellipse([4, 18, 9, 21], fill=P['shadow'])
    rect(d, 6, 0, 7, 5, 'black'); rect(d, 6, 15, 7, 20, 'black')       # back wheel (top) + front wheel (bottom)
    px(d, [(6, 1 + (f % 4)), (7, 16 + ((f + 2) % 4))], 'grey')          # spoke glint -> wheels visibly spin
    rect(d, 6, 5, 7, 15, 'teal')                                        # frame
    # pedals 180 degrees apart; the foot's vertical position follows the crank, knee pops out on the up-stroke
    ly = 10 + round(math.cos(a) * 3); ry = 10 + round(math.cos(a + math.pi) * 3)
    for (x, kx, y) in [(3, 2, ly), (10, 11, ry)]:
        rect(d, x, 6, x, y, 'pants')
        if y <= 9: px(d, [(kx, 7), (kx, 8)], 'pants')
        rect(d, x - 1 if x < 7 else x, y, x if x < 7 else x + 1, y, 'black')  # shoe on pedal
    rect(d, 4, 4, 9, 9, 'shirt'); rect(d, 5, 4, 8, 7, 'pack2'); rect(d, 5, 4, 8, 4, 'pack')   # back + backpack
    rect(d, 4, 9, 4, 13, 'skin'); rect(d, 9, 9, 9, 13, 'skin')          # arms to the bars
    rect(d, 2, 14, 11, 14, 'grey'); px(d, [(2, 14), (11, 14)], 'black') # handlebars
    rect(d, 5, 9, 8, 12, 'red'); rect(d, 6, 9, 7, 9, 'white')          # helmet (head seen from above)
    sprites[f'bike{f}'] = im

def car(w, hh, body, body2, roofc, glassc, long=False, sport=False):
    im = new(w, hh); d = ImageDraw.Draw(im)
    d.rounded_rectangle([1, 2, w - 2, hh - 1], radius=2, fill=P['shadow'])
    # wheels
    for (x, y) in [(0, 3), (w - 2, 3), (0, hh - 7), (w - 2, hh - 7)]: rect(d, x, y, x + 1, y + 3, 'black')
    if long:
        for (x, y) in [(0, hh // 2 - 2), (w - 2, hh // 2 - 2)]: rect(d, x, y, x + 1, y + 3, 'black')
    d.rounded_rectangle([1, 0, w - 2, hh - 3], radius=2, fill=P[body])
    rect(d, 2, hh - 5, w - 3, hh - 4, body2)                         # rear bumper shade
    # windshield (front faces DOWN the screen) + roof
    rect(d, 2, hh - 9, w - 3, hh - 7, glassc)
    rect(d, 2, 3, w - 3, 4, glassc)
    rect(d, 2, 5, w - 3, hh - 10, roofc)
    if long:  # limo: side windows
        for y in range(6, hh - 11, 3): px(d, [(2, y), (w - 3, y)], 'glass2')
        rect(d, 3, hh // 2, w - 4, hh // 2, 'gold')
    if sport:
        rect(d, w // 2 - 1, 0, w // 2, hh - 4, 'white')                # racing stripe
        rect(d, 1, 0, w - 2, 0, 'black')                                # spoiler at the back (top)
    px(d, [(2, hh - 3), (w - 3, hh - 3)], 'window')                     # headlights
    px(d, [(2, 0), (w - 3, 0)], 'red')                                  # tail lights
    return im
sprites['car'] = car(11, 20, 'blue', 'blue2', 'blue2', 'glass')
sprites['sports'] = car(11, 19, 'orange', 'orange2', 'orange2', 'glass', sport=True)
sprites['limo'] = car(11, 34, 'black', 'black2', 'black2', 'glass', long=True)

# ---- jet (top-down, nose pointing down), 2 frames (engine glow flicker) 27x26, + shadow ----
for f in range(2):
    im = new(27, 26); d = ImageDraw.Draw(im)
    rect(d, 12, 1, 14, 24, 'white'); rect(d, 11, 4, 15, 20, 'white'); px(d, [(13, 25)], 'grey')
    d.polygon([(11, 9), (0, 15), (0, 17), (11, 14)], fill=P['white']); d.polygon([(15, 9), (26, 15), (26, 17), (15, 14)], fill=P['white'])
    rect(d, 0, 15, 2, 16, 'gold'); rect(d, 24, 15, 26, 16, 'gold')
    d.polygon([(12, 2), (7, 4), (7, 5), (12, 4)], fill=P['white']); d.polygon([(14, 2), (19, 4), (19, 5), (14, 4)], fill=P['white'])
    rect(d, 12, 20, 14, 22, 'glass'); rect(d, 13, 6, 13, 18, 'gold')
    rect(d, 12, 0, 14, 0, 'orange' if f else 'gold')
    sprites[f'jet{f}'] = im
sh = new(27, 26); d = ImageDraw.Draw(sh)
for (x0, y0, x1, y1) in [(12, 1, 14, 24), (11, 4, 15, 20)]: d.rectangle([x0, y0, x1, y1], fill=P['shadow'])
d.polygon([(11, 9), (0, 15), (0, 17), (11, 14)], fill=P['shadow']); d.polygon([(15, 9), (26, 15), (26, 17), (15, 14)], fill=P['shadow'])
sprites['jetshadow'] = sh

# ---- scenery ----
def tree(kind):
    im = new(12, 16); d = ImageDraw.Draw(im)
    d.ellipse([2, 12, 10, 15], fill=P['shadow'])
    if kind == 'round':
        rect(d, 5, 9, 6, 13, 'trunk'); d.ellipse([1, 1, 10, 10], fill=P['leaf']); d.ellipse([2, 1, 8, 6], fill=P['green']); px(d, [(4, 3)], 'white')
    elif kind == 'pine':
        rect(d, 5, 11, 6, 13, 'trunk'); d.polygon([(6, 0), (1, 11), (11, 11)], fill=P['greend']); d.polygon([(6, 1), (3, 7), (9, 7)], fill=P['green2'])
    else:  # palm
        d.line([(6, 13), (5, 5)], fill=P['trunk'], width=2)
        for dx, dy in [(-5, 1), (5, 1), (-4, -2), (4, -2), (0, -3)]: d.line([(5, 4), (5 + dx, 4 + dy)], fill=P['green'], width=2)
    return im
for k in ['round', 'pine', 'palm']: sprites['tree_' + k] = tree(k)

def house(w, hh, wallc, wall2, roofc, roof2, floors=1, door=True, wins=2):
    im = new(w, hh); d = ImageDraw.Draw(im)
    d.rectangle([2, hh - 3, w - 1, hh - 1], fill=P['shadow'])
    roof_h = max(4, hh // 3)
    rect(d, 1, roof_h, w - 2, hh - 2, wallc); rect(d, 1, hh - 3, w - 2, hh - 2, wall2)
    d.polygon([(0, roof_h), (w // 2, 0), (w - 1, roof_h)], fill=P[roofc]); rect(d, 0, roof_h, w - 1, roof_h, roof2)
    gap = (w - 2) // (wins + 1)
    for i in range(wins):
        x = 1 + gap * (i + 1) - 1
        for fl in range(floors):
            y = roof_h + 2 + fl * 5
            if y + 2 < hh - 3: rect(d, x, y, x + 1, y + 2, 'window')
    if door: rect(d, w // 2 - 1, hh - 6, w // 2 + 1, hh - 3, 'trunk')
    return im
sprites['trailer'] = None
im = new(22, 12); d = ImageDraw.Draw(im)
d.rectangle([2, 9, 21, 11], fill=P['shadow']); d.rounded_rectangle([0, 1, 19, 9], radius=3, fill=P['cream']); rect(d, 0, 5, 19, 5, 'teal')
rect(d, 3, 3, 5, 4, 'glass2'); rect(d, 13, 3, 15, 4, 'glass2'); rect(d, 9, 4, 10, 8, 'grey2'); rect(d, 3, 9, 5, 10, 'black'); rect(d, 14, 9, 16, 10, 'black')
sprites['trailer'] = im
sprites['tinyhouse'] = house(14, 14, 'wall', 'wall2', 'blue', 'blue2', wins=1)
sprites['house'] = house(18, 18, 'wall', 'wall2', 'roof', 'roof2', wins=2)
sprites['house2'] = house(18, 18, 'cream', 'wall2', 'green2', 'greend', wins=2)
for i, (c1, c2) in enumerate([('violet', 'purple'), ('blue', 'blue2'), ('teal', 'greend'), ('grey', 'grey2')]):
    im = new(14, 40); d = ImageDraw.Draw(im)
    d.rectangle([2, 37, 13, 39], fill=P['shadow']); rect(d, 1, 0, 12, 37, c1); rect(d, 10, 0, 12, 37, c2)
    for y in range(3, 34, 4):
        for x in (3, 6): rect(d, x, y, x + 1, y + 1, 'window' if (x + y + i) % 3 else 'glass')
    rect(d, 5, 34, 7, 37, 'ink'); sprites[f'tower{i}'] = im
im = new(34, 24); d = ImageDraw.Draw(im)   # mansion
d.rectangle([2, 21, 33, 23], fill=P['shadow']); rect(d, 1, 8, 32, 21, 'cream'); rect(d, 1, 19, 32, 21, 'wall2')
d.polygon([(0, 8), (8, 2), (25, 2), (33, 8)], fill=P['purple2']); rect(d, 12, 0, 21, 8, 'cream'); d.polygon([(11, 1), (16, -3), (22, 1)], fill=P['purple'])
for x in range(3, 31, 4): rect(d, x, 11, x + 1, 13, 'window'); rect(d, x, 16, x + 1, 17, 'window')
for x in (12, 15, 18, 21): rect(d, x, 9, x, 21, 'white')
rect(d, 15, 17, 18, 21, 'goldd'); sprites['mansion'] = im
im = new(44, 34); d = ImageDraw.Draw(im)   # golden palace
d.rectangle([2, 31, 43, 33], fill=P['shadow']); rect(d, 2, 14, 41, 31, 'gold'); rect(d, 2, 28, 41, 31, 'gold2')
for x in (2, 36): rect(d, x, 6, x + 5, 31, 'gold2'); d.polygon([(x - 1, 6), (x + 3, 0), (x + 7, 6)], fill=P['purple'])
d.ellipse([15, 3, 28, 16], fill=P['gold']); rect(d, 21, 0, 22, 4, 'goldd')
for x in range(9, 35, 5): rect(d, x, 18, x + 2, 22, 'purple2')
rect(d, 19, 24, 24, 31, 'purple'); px(d, [(21, 9), (22, 8)], 'white'); sprites['palace'] = im
# sign post for distance markers (board drawn bigger at runtime)
im = new(4, 10); d = ImageDraw.Draw(im); rect(d, 1, 0, 2, 9, 'trunk'); sprites['post'] = im
# coin 4 frames 8x8
for f, wdt in enumerate([8, 6, 2, 6]):
    im = new(8, 8); d = ImageDraw.Draw(im); x0 = (8 - wdt) // 2
    d.ellipse([x0, 0, x0 + wdt - 1, 7], fill=P['gold2']); 
    if wdt > 2: d.ellipse([x0 + 1, 1, x0 + wdt - 2, 6], fill=P['gold']); px(d, [(x0 + 1, 2)], 'white')
    sprites[f'coin{f}'] = im
# clouds 2
for i, wdt in enumerate([26, 18]):
    im = new(wdt, 10); d = ImageDraw.Draw(im)
    d.ellipse([0, 3, wdt // 2, 9], fill=P['white']); d.ellipse([wdt // 3, 0, wdt - 1, 9], fill=P['white']); rect(d, 2, 7, wdt - 3, 9, 'white'); rect(d, 3, 9, wdt - 4, 9, 'cream')
    sprites[f'cloud{i}'] = im
# flowers / tufts 5x4
for i, c in enumerate(['pink', 'gold', 'white']):
    im = new(5, 4); d = ImageDraw.Draw(im); px(d, [(1, 2), (3, 1)], 'green2'); px(d, [(1, 1), (3, 0)], c); px(d, [(2, 3)], 'greend'); sprites[f'flower{i}'] = im
# exhaust puff 4x4 and speed line
im = new(4, 4); d = ImageDraw.Draw(im); d.ellipse([0, 0, 3, 3], fill=(255, 255, 255, 170)); sprites['puff'] = im
# sparkle 5x5
im = new(5, 5); d = ImageDraw.Draw(im); px(d, [(2, 0), (2, 1), (0, 2), (1, 2), (2, 2), (3, 2), (4, 2), (2, 3), (2, 4)], 'gold'); px(d, [(2, 2)], 'white'); sprites['sparkle'] = im

# ---- pack into one sheet (simple shelf packing, 1px gutters) ----
items = sorted(((k, v) for k, v in sprites.items() if v is not None), key=lambda kv: -kv[1].height)
W = 160; x = y = 0; row_h = 0; rects = {}
for k, im in items:
    if x + im.width > W: x = 0; y += row_h + 1; row_h = 0
    rects[k] = [x, y, im.width, im.height]; x += im.width + 1; row_h = max(row_h, im.height)
H = y + row_h
sheet = Image.new('RGBA', (W, H), (0, 0, 0, 0))
for k, im in items: sheet.paste(im, tuple(rects[k][:2]))
os.makedirs(os.path.join(ROOT, 'assets', 'pixel'), exist_ok=True)
sheet.save(os.path.join(ROOT, 'assets', 'pixel', 'road.png'))
os.makedirs(os.path.join(ROOT, 'src', 'pixel'), exist_ok=True)
with open(os.path.join(ROOT, 'src', 'pixel', 'sheet.ts'), 'w') as f:
    f.write('// Generated by scripts/make-road-sprites.py: frame rects [x, y, w, h] in assets/pixel/road.png (1 art px = 1 image px).\n')
    f.write('export const SHEET: Record<string, [number, number, number, number]> = ' + json.dumps(rects) + ';\n')
sheet.resize((W * 4, H * 4), Image.NEAREST).save('/tmp/road-sheet-preview.png')
print('sheet', W, H, len(rects))
