"""15 s vertical TikTok promo (1080x1920, 30 fps, H.264 + AAC) from real captured gameplay
(qa/e2e/promo-capture.spec.ts -> marketing/raw/gameplay.webm + marks.json) plus PIL title cards.
Captions stay inside TikTok safe zones: x 60..960 (right 120 px clear), y 150..1570 (top 150 / bottom 350 clear).
Audio is synthesized here (no samples), so it is royalty-free.  Run: python3 scripts/make-tiktok.py"""
import json, os, subprocess, math, wave, struct, random, shutil
import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont, ImageChops

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
M = os.path.join(ROOT, 'marketing'); RAW = os.path.join(M, 'raw'); FR = '/tmp/promo-src'
W, H, FPS, DUR = 1080, 1920, 30, 15.0
N = int(DUR * FPS)
SAFE_L, SAFE_R, SAFE_T, SAFE_B = 60, W - 120, 150, H - 350
FONT = os.path.join(ROOT, 'assets', 'fonts')
def font(name, size): return ImageFont.truetype(os.path.join(FONT, name), size)
BLACKI = 'Montserrat-BlackItalic.ttf'; XBI = 'Montserrat-ExtraBoldItalic.ttf'; XB = 'Montserrat-ExtraBold.ttf'; INTER = 'Inter-Bold.ttf'
CYAN, PINK, GOLD, GREEN, WHITE, LAV = (0, 234, 255), (255, 59, 122), (255, 200, 61), (80, 255, 140), (255, 255, 255), (200, 170, 255)
import bisect
marks = json.load(open(os.path.join(RAW, 'marks.json')))
FRAMES = json.load(open(os.path.join(RAW, 'frames.json')))  # CDP screencast frames: {f, t} (t = seconds on the marks clock)
FT = [f['t'] for f in FRAMES]
_cache = {}
def src(t):
    i = max(0, bisect.bisect_right(FT, t) - 1)
    if i not in _cache:
        if len(_cache) > 40: _cache.clear()
        _cache[i] = Image.open(os.path.join(RAW, 'frames', FRAMES[i]['f'])).convert('RGB')
    return _cache[i]
HOOK = Image.open(os.path.join(RAW, 'hook.png')).convert('RGB')  # crisp DPR 2.625 still of the first round

def ease_out(x): x = max(0., min(1., x)); return 1 - (1 - x) ** 3
def ease_back(x):
    x = max(0., min(1., x)); c = 1.70158; return 1 + (c + 1) * (x - 1) ** 3 + c * (x - 1) ** 2

def phone_frame(img, zoom=1.0):
    """Gameplay fit to height over a blurred, darkened copy of itself."""
    bg = img.resize((W, int(img.height * W / img.width))).crop((0, 0, W, H)) if img.height * W / img.width >= H else img.resize((W, H))
    bg = bg.filter(ImageFilter.GaussianBlur(40)); bg = Image.blend(bg, Image.new('RGB', (W, H), (8, 4, 24)), 0.45)
    fh = int(H * zoom); fw = int(img.width * fh / img.height)
    fg = img.resize((fw, fh), Image.LANCZOS)
    if fw > img.width * 1.2: fg = fg.filter(ImageFilter.UnsharpMask(radius=2, percent=70, threshold=2))  # 412 px capture upscaled ~2.1x
    bg.paste(fg, ((W - fw) // 2, (H - fh) // 2))
    return bg

def blur_bbox(layer, r):
    bb = layer.getchannel('A').getbbox()
    if not bb: return layer
    m = int(r * 3); x0, y0, x1, y1 = max(0, bb[0] - m), max(0, bb[1] - m), min(layer.width, bb[2] + m), min(layer.height, bb[3] + m)
    out = Image.new('RGBA', layer.size, (0, 0, 0, 0)); out.paste(layer.crop((x0, y0, x1, y1)).filter(ImageFilter.GaussianBlur(r)), (x0, y0)); return out

def glow_text(base, xy, text, f, fill, glow, anchor='mm', spread=14, stroke=0, alpha=1.0, gradient=None):
    layer = Image.new('RGBA', base.size, (0, 0, 0, 0)); d = ImageDraw.Draw(layer)
    d.text(xy, text, font=f, fill=glow + (255,), anchor=anchor, stroke_width=stroke + 6, stroke_fill=glow + (255,))
    g = blur_bbox(layer, spread)
    if alpha < 1: g.putalpha(g.getchannel('A').point(lambda a: int(a * alpha)))
    base.alpha_composite(g); base.alpha_composite(g)
    t = Image.new('RGBA', base.size, (0, 0, 0, 0)); d = ImageDraw.Draw(t)
    d.text(xy, text, font=f, fill=fill + (255,), anchor=anchor, stroke_width=stroke, stroke_fill=(30, 10, 60, 255))
    if gradient:
        mask = t.getchannel('A'); bb = mask.getbbox()
        if bb:
            grad = Image.new('RGBA', base.size, (0, 0, 0, 0)); gd = ImageDraw.Draw(grad)
            for y in range(bb[1], bb[3]):
                k = (y - bb[1]) / max(1, bb[3] - bb[1] - 1); c = gradient[0] if k < .5 else gradient[1]; c2 = gradient[1] if k < .5 else gradient[2]; kk = (k * 2) % 1 if k < 1 else 1
                col = tuple(int(c[j] + (c2[j] - c[j]) * kk) for j in range(3))
                gd.line([(bb[0], y), (bb[2], y)], fill=col + (255,))
            grad.putalpha(ImageChops.multiply(mask, grad.getchannel('A')))
            sd = ImageDraw.Draw(t); t2 = Image.new('RGBA', base.size, (0, 0, 0, 0)); ImageDraw.Draw(t2).text(xy, text, font=f, fill=(30, 10, 60, 255), anchor=anchor, stroke_width=stroke + 3, stroke_fill=(40, 12, 80, 255))
            base.alpha_composite(t2); t = grad
    if alpha < 1: t.putalpha(t.getchannel('A').point(lambda a: int(a * alpha)))
    base.alpha_composite(t)

def fit_font(name, text, size, maxw):
    while size > 20:
        f = font(name, size)
        if f.getbbox(text)[2] - f.getbbox(text)[0] <= maxw: return f
        size -= 4
    return font(name, size)

def scaled_text(base, cx, cy, text, name, size, fill, glow, s=1.0, alpha=1.0, gradient=None, maxw=SAFE_R - SAFE_L - 40):
    f = fit_font(name, text, max(20, int(size * s)), maxw * max(1, s))
    glow_text(base, (cx, cy), text, f, fill, glow, alpha=alpha, gradient=gradient)

def pill(base, box, fill, outline, r=40, alpha=230):
    l = Image.new('RGBA', base.size, (0, 0, 0, 0)); d = ImageDraw.Draw(l)
    d.rounded_rectangle(box, r, fill=fill + (alpha,), outline=outline + (255,), width=5)
    g = Image.new('RGBA', base.size, (0, 0, 0, 0)); ImageDraw.Draw(g).rounded_rectangle(box, r, outline=outline + (255,), width=14)
    base.alpha_composite(blur_bbox(g, 16)); base.alpha_composite(l)

def sprite(name, h):
    im = Image.open(os.path.join(ROOT, 'assets', name)).convert('RGBA'); w = int(im.width * h / im.height)
    return im.resize((w, h), Image.LANCZOS)

# ---------- scene assets
MAP = Image.open(os.path.join(ROOT, 'assets', 'neon', 'map-bg.webp')).convert('RGB')
def neon_bg(t, dark=0.35, blur=6):
    global _MAPS
    if '_MAPS' not in globals():
        mw, mh = MAP.width, MAP.height; sc = max(W / mw, H / mh) * 1.08; _MAPS = {}
        big = MAP.resize((int(mw * sc), int(mh * sc)))
        for b in (6, 14): _MAPS[b] = big.filter(ImageFilter.GaussianBlur(b))
    im = _MAPS[blur]
    ox = int((im.width - W) / 2); oy = int((im.height - H) * (0.5 + 0.5 * math.sin(t * 0.4)) )
    im = im.crop((ox, oy, ox + W, oy + H))
    return Image.blend(im, Image.new('RGB', (W, H), (10, 4, 30)), dark).convert('RGBA')

AV = [Image.open(os.path.join(ROOT, 'assets', 'neon', 'chars', f'char1-{i}.webp')).convert('RGB') for i in range(1, 5)]  # default character (char1)
ITEM_T0, ITEM_D, NITEMS = 1.5, 3.5, 2   # 2 items x 3.5 s (David, Nov 20 10:02 AM: fewer, slower guesses)
RIDES = [('walk', 'WALK', 'BROKE', 0, 0), ('car', 'COMPACT CAR', 'RICH', 1_000_000, 1),
         ('limo', 'LIMO', 'ELITE', 100_000_000, 2), ('rocket', 'ROCKET', 'TRILLIONAIRE', 1_000_000_000_000, 3)]
PROG_T0, STEP = ITEM_T0 + NITEMS * ITEM_D, 3.5 / 4
RIDE_IMG = {k: sprite(f'neon/mode-{k}.webp', 250 if k in ('walk', 'skate', 'rocket') else 230) for k, *_ in RIDES}
def money(v):
    if v >= 1e12: return '$%s' % f'{int(v):,}'
    return '$' + f'{int(v):,}'

# ---------- end-card crown = the in-app wordmark crown (src/ui/neon/icons.tsx Crown -> assets-src/brand/crown.svg -> PNG)
CROWN_PNG = os.path.join(RAW, 'crown.png')
if not os.path.exists(CROWN_PNG): subprocess.run(['node', 'scripts/render-crown.mjs'], cwd=ROOT, check=True)
CROWN_SRC = Image.open(CROWN_PNG).convert('RGBA')            # 600 x 372, crisp vector render
CROWN_W = 300
CROWN_GLOW = Image.new('RGBA', (CROWN_W + 160, int(CROWN_W * CROWN_SRC.height / CROWN_SRC.width) + 160), (0, 0, 0, 0))
_g = Image.new('RGBA', CROWN_SRC.resize((CROWN_W, int(CROWN_W * CROWN_SRC.height / CROWN_SRC.width)), Image.LANCZOS).size, (255, 190, 40, 255))
_g.putalpha(CROWN_SRC.resize(_g.size, Image.LANCZOS).getchannel('A'))
CROWN_GLOW.paste(_g, (80, 80), _g); CROWN_GLOW = CROWN_GLOW.filter(ImageFilter.GaussianBlur(24))
# sparkle anchors in crown viewBox units (0..50 x 0..31): the three tip pearls, the jewel, plus two just off the crown
SPARKS = [(2.2, 7.6, 0.00, 30), (25, 2.4, 0.35, 40), (47.8, 7.6, 0.62, 30), (25, 18, 0.18, 22), (-6, 18, 0.80, 20), (56, 22, 0.48, 22)]

def sparkle(base, x, y, size, a):
    if a <= 0.02: return
    L = Image.new('RGBA', base.size, (0, 0, 0, 0)); d = ImageDraw.Draw(L)
    w = size * 0.16
    d.polygon([(x, y - size), (x + w, y), (x, y + size), (x - w, y)], fill=(255, 250, 225, int(255 * a)))
    d.polygon([(x - size, y), (x, y - w), (x + size, y), (x, y + w)], fill=(255, 250, 225, int(255 * a)))
    d.ellipse((x - w * 1.6, y - w * 1.6, x + w * 1.6, y + w * 1.6), fill=(255, 255, 255, int(255 * a)))
    g = blur_bbox(L, 6); base.alpha_composite(g); base.alpha_composite(L)

def draw_crown(base, cx, cy, tt, enter):
    bob = math.sin(2 * math.pi * tt / 1.5)                    # gentle float: ~1.5 s period
    sc = enter * (1 + 0.025 * bob)
    cw = max(2, int(CROWN_W * sc)); chh = max(2, int(cw * CROWN_SRC.height / CROWN_SRC.width))
    x0 = int(cx - cw / 2); y0 = int(cy - 12 * bob - chh / 2)
    # soft gold glow, breathing
    ga = 0.6 + 0.3 * (0.5 + 0.5 * math.sin(2 * math.pi * tt / 1.5 + 1.2))
    gl = CROWN_GLOW.resize((int(CROWN_GLOW.width * sc) or 1, int(CROWN_GLOW.height * sc) or 1), Image.BILINEAR)
    gl.putalpha(gl.getchannel('A').point(lambda v: int(v * ga)))
    gx, gy = int(cx - gl.width / 2), int(y0 + chh / 2 - gl.height / 2)
    base.alpha_composite(gl, (max(0, gx), max(0, gy))); base.alpha_composite(gl, (max(0, gx), max(0, gy)))
    cr = CROWN_SRC.resize((cw, chh), Image.LANCZOS)
    # glint: a bright diagonal band sweeping left -> right across the crown, clipped to its shape
    ph = ((tt - 0.45) % 1.7) / 0.8
    if 0 <= ph <= 1 and enter > 0.6:
        band = Image.new('L', (cw, chh), 0); bd = ImageDraw.Draw(band)
        bx = -0.4 * cw + ph * 1.8 * cw; bw = 0.16 * cw
        bd.polygon([(bx, chh), (bx + bw, chh), (bx + bw + 0.5 * chh, 0), (bx + 0.5 * chh, 0)], fill=235)
        band = band.filter(ImageFilter.GaussianBlur(max(1, cw * 0.025)))
        band = ImageChops.multiply(band, cr.getchannel('A'))
        white = Image.new('RGBA', (cw, chh), (255, 255, 240, 0)); white.putalpha(band)
        cr.alpha_composite(white)
    base.alpha_composite(cr, (x0, y0))
    # sparkles twinkling around the tips
    for (ux, uy, ph0, sz) in SPARKS:
        a = max(0.0, math.sin(2 * math.pi * (tt * 0.9 + ph0))) ** 3 * min(1, enter)
        sparkle(base, x0 + ux / 50 * cw, y0 + uy / 31 * chh, sz * (0.6 + 0.4 * a), a)

# ---------- timeline helpers (source times from marks)
def seg_src(i, tt):
    """tt = seconds into item i: read + type (q -> s, ~real time), then the result reveal in real time."""
    q, s, r = max(marks[f'q{i}'], marks[f'k{i}'] - 0.5), marks[f's{i}'], marks[f'r{i}']  # the hook already showed item 1
    A = 1.8  # read the item + watch the guess typed
    if tt < A: return q + (s + 0.15 - q) * (tt / A)
    return r + 0.05 + (tt - A)

PTS = []  # filled from the capture so captions show the real points
for i in range(NITEMS): PTS.append(marks.get(f'p{i}'))
GRADES = [marks.get(f'g{i}') for i in range(NITEMS)]

events = []  # audio cue times
def frame(n):
    t = n / FPS
    if t < ITEM_T0:   # ---- HOOK over the T. rex round
        u = t / ITEM_T0
        im = phone_frame(HOOK, zoom=1.0 + 0.06 * u).convert('RGBA')
        dim = Image.new('RGBA', (W, H), (8, 2, 26, int(120 * (1 - 0.3 * u)))); im.alpha_composite(dim)
        s1 = ease_back(t / 0.35); s2 = ease_back((t - 0.3) / 0.35)
        pill(im, (SAFE_L + 10, 1090, SAFE_R - 10, 1440), (16, 6, 44), PINK, r=50, alpha=225) if t > 0.05 else None
        scaled_text(im, (SAFE_L + SAFE_R) // 2, 1185, 'HOW MUCH DOES', BLACKI, 82, WHITE, PINK, s=max(.01, s1))
        if t > 0.3:
            wob = 1 + 0.06 * math.sin(t * 14) * (1 - u)
            scaled_text(im, (SAFE_L + SAFE_R) // 2, 1335, 'THIS COST?', BLACKI, 150, GOLD, PINK, s=max(.01, s2) * wob, gradient=[(255, 245, 190), GOLD, (255, 150, 40)])
        if t > 0.8:
            a = ease_out((t - 0.8) / 0.3)
            scaled_text(im, (SAFE_L + SAFE_R) // 2, 1515, 'Type your guess. 20 seconds.', XBI, 54, WHITE, CYAN, alpha=a)
        return im
    if t < ITEM_T0 + NITEMS * ITEM_D:   # ---- 2 typed guesses, near real time
        k = (t - ITEM_T0) / ITEM_D; i = min(NITEMS - 1, int(k)); tt = (k - i) * ITEM_D
        im = phone_frame(src(seg_src(i, tt))).convert('RGBA')
        if tt < 1.8:  # the app's own points slam is the pop on the reveal; no overlay there (it would cover NEXT QUESTION)
            scaled_text(im, (SAFE_L + SAFE_R) // 2, 215, f'ITEM {i + 1} OF {NITEMS}', XB, 46, WHITE, CYAN, alpha=ease_out(tt / 0.15))
        return im
    if t < 12.0:  # ---- progression
        tt = t - PROG_T0; im = neon_bg(t)
        step = min(len(RIDES) - 1, int(tt / STEP)); u = (tt - step * STEP) / STEP
        ride, rlabel, tier, amt, oi = RIDES[step]
        prev = RIDES[step - 1] if step else RIDES[0]
        # headline
        scaled_text(im, W // 2, 230, 'LEVEL UP YOUR LIFE', BLACKI, 76, WHITE, PINK, gradient=[WHITE, LAV, CYAN])
        # avatar card (outfit), pops when it changes
        aw, ah = 420, 590
        changed = step and RIDES[step][4] != prev[4]
        sc = 0.92 + 0.08 * (ease_back(u / 0.4) if changed else 1)
        cw, ch = int(aw * sc), int(ah * sc); cx, cy = W // 2, 670  # whole progression column centred in the 1080 frame (David, Nov 20 10:35 AM)
        box = (cx - cw // 2 - 8, cy - ch // 2 - 8, cx + cw // 2 + 8, cy + ch // 2 + 8)
        pill(im, box, (20, 8, 50), GOLD if oi == 3 else CYAN, r=36, alpha=255)
        av = AV[oi].resize((cw, ch), Image.LANCZOS); m = Image.new('L', (cw, ch), 0); ImageDraw.Draw(m).rounded_rectangle((0, 0, cw, ch), 30, fill=255)
        if changed and u < 0.35:
            old = AV[prev[4]].resize((cw, ch), Image.LANCZOS); av = Image.blend(old, av, ease_out(u / 0.35))
        im.paste(av, (cx - cw // 2, cy - ch // 2), m)
        # no outfit-name label under the character (David, Nov 20 10:01 AM)
        # ride sliding in from the left on a neon road line
        ry = 1290
        ImageDraw.Draw(im).line([(cx - 420, ry + 120), (cx + 420, ry + 120)], fill=CYAN + (255,), width=6)
        # slides in from the left and comes to rest with its visible (non-transparent) centre on x = 540
        spr = RIDE_IMG[ride]; bb = spr.getchannel('A').getbbox() or (0, 0, spr.width, spr.height)
        rest = cx - (bb[0] + bb[2]) // 2; x = int(-spr.width + (rest + spr.width) * ease_out(u / 0.45))
        if ride == 'rocket': yb = ry + 120 - spr.height - int(40 * ease_out((u - 0.4) / 0.3))  # small lift, then holds still
        else: yb = ry + 120 - spr.height
        im.alpha_composite(spr, (x, yb))
        scaled_text(im, cx, ry + 175, rlabel, XB, 40, CYAN, (0, 120, 255))
        # wealth counter (tier climbs)
        a0 = prev[3] if step else 0; v = a0 + (amt - a0) * ease_out(u / 0.6)
        tcol = GOLD if tier == 'TRILLIONAIRE' else WHITE
        scaled_text(im, cx, 1530 - 520, '', XB, 10, WHITE, WHITE) if False else None
        pill(im, (cx - 420, 1430, cx + 420, 1560), (16, 6, 44), GOLD if tier == 'TRILLIONAIRE' else PINK, r=40, alpha=225)
        scaled_text(im, cx, 1470, tier, BLACKI, 54 if tier != 'TRILLIONAIRE' else 62, tcol, PINK, s=(ease_back(u / 0.3) if step else 1) or .01)
        scaled_text(im, cx, 1528, money(v), XB, 38, GOLD, (200, 120, 0))
        return im
    # ---- end card
    tt = t - 12.0; im = neon_bg(t, dark=0.55, blur=14)
    s = ease_back(tt / 0.45)
    cx = (SAFE_L + SAFE_R) // 2
    # crown: the exact in-app wordmark crown (assets-src/brand/crown.svg), floating + shining
    draw_crown(im, cx, 500, tt, max(.01, s))
    scaled_text(im, cx, 700, 'PRICELIFE', BLACKI, 170, WHITE, PINK, s=max(.01, s), gradient=[WHITE, LAV, CYAN])
    a1 = ease_out((tt - 0.35) / 0.3); a2 = ease_out((tt - 0.7) / 0.3); a3 = ease_out((tt - 1.0) / 0.3)
    if a1 > 0: scaled_text(im, cx, 900, 'New random items every day', XBI, 58, WHITE, CYAN, alpha=a1)
    if a2 > 0:
        pulse = 1 + 0.04 * math.sin(tt * 8)
        bw, bh = int(560 * pulse), int(150 * pulse)
        pill(im, (cx - bw // 2, 1080 - bh // 2, cx + bw // 2, 1080 + bh // 2), (60, 10, 70), PINK, r=bh // 2, alpha=int(235 * a2))
        scaled_text(im, cx, 1080, 'PLAY FREE', BLACKI, 84, WHITE, PINK, alpha=a2, s=pulse)
    if a3 > 0: scaled_text(im, cx, 1260, 'pricelife.netlify.app', XB, 56, GOLD, (200, 120, 0), alpha=a3)
    return im

# ---------- audio (synth, royalty-free): 120 bpm kick/hat + bass + dings on point pops + whoosh on ride steps
SR = 44100; ns = int(DUR * SR); a = np.zeros(ns)
def add(sig, t):
    i = int(t * SR); j = min(ns, i + len(sig))
    if i < ns: a[i:j] += sig[: j - i]
tt_ = np.arange(int(0.25 * SR)) / SR
kick = np.sin(2 * np.pi * (50 + 120 * np.exp(-tt_ * 30)) * tt_) * np.exp(-tt_ * 12) * 0.6
rng = np.random.default_rng(3); hat = rng.standard_normal(int(0.05 * SR)) * np.exp(-np.arange(int(0.05 * SR)) / SR * 90) * 0.08
def tone(f, d, v=0.2, dec=6):
    x = np.arange(int(d * SR)) / SR; return (np.sin(2 * np.pi * f * x) + 0.3 * np.sin(4 * np.pi * f * x)) * np.exp(-x * dec) * v
beat = 0.5
for b in range(int(DUR / beat)):
    tb = b * beat
    if tb < 14.5: add(kick, tb); add(hat, tb + beat / 2)
    if tb >= ITEM_T0 and tb < 14.5:
        root = [55, 55, 65.4, 49][(b // 4) % 4]; add(tone(root, 0.45, 0.22, 4), tb)
for i in range(NITEMS):
    tp = ITEM_T0 + i * ITEM_D + 1.85
    for k, f in enumerate([880, 1320, 1760]): add(tone(f, 0.3, 0.12, 10), tp + k * 0.05)
for s in range(len(RIDES)):
    x = np.arange(int(0.35 * SR)) / SR; wsh = rng.standard_normal(len(x)) * np.sin(np.pi * x / 0.35) * 0.06
    add(wsh, PROG_T0 + s * STEP); add(tone(523 * 2 ** (s / 4), 0.3, 0.1, 8), PROG_T0 + s * STEP + 0.25)
for k, f in enumerate([523, 659, 784, 1047]): add(tone(f, 0.8, 0.14, 3), 12.0 + k * 0.12)
fade = np.ones(ns); fade[-int(0.6 * SR):] = np.linspace(1, 0, int(0.6 * SR)); a = a * fade
a = np.tanh(a * 1.2) * 0.85
wav = '/tmp/promo-audio.wav'
with wave.open(wav, 'w') as wf:
    wf.setnchannels(1); wf.setsampwidth(2); wf.setframerate(SR); wf.writeframes((a * 32767).astype('<i2').tobytes())

out = os.path.join(M, 'tiktok-15s.mp4')
p = subprocess.Popen(['ffmpeg', '-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', f'{W}x{H}', '-r', str(FPS), '-i', '-', '-i', wav,
                      '-c:v', 'libx264', '-profile:v', 'high', '-preset', 'slow', '-crf', '18', '-pix_fmt', 'yuv420p', '-r', str(FPS),
                      '-c:a', 'aac', '-b:a', '160k', '-shortest', '-movflags', '+faststart', out], stdin=subprocess.PIPE)
cover_at = int(os.environ.get('PROMO_COVER', '30'))
for n in range(N):
    fr = frame(n).convert('RGB')
    if n == cover_at: fr.save(os.path.join(M, 'tiktok-cover.png'))
    if os.environ.get('PROMO_DUMP') and n % 15 == 0: fr.save(f'/tmp/promo-f{n:03d}.png')
    p.stdin.write(fr.tobytes())
p.stdin.close(); p.wait()
print('wrote', out)
