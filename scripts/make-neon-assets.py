"""Neon art pipeline: painted sources (assets-src/mockup/generated) -> Real-ESRGAN x4plus upscales (assets-src/mockup/upscaled,
made with realesrgan-ncnn-vulkan) -> exact-size WebP q90 for the app (assets/neon). Sizes are >= 3x the CSS size they are
shown at, so nothing is ever upscaled by the browser. Black-background art is cut out with a glow-preserving key
(un-premultiply against black) so halos stay soft and edges stay sharp.
Run: python3 scripts/make-neon-assets.py"""
from PIL import Image, ImageFilter
import numpy as np, os, sys
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, 'assets-src', 'mockup', 'generated'); UP = os.path.join(ROOT, 'assets-src', 'mockup', 'upscaled'); OUT = os.path.join(ROOT, 'assets', 'neon')
os.makedirs(OUT, exist_ok=True)

def load(name):
    """Best available source: ESRGAN 4x upscale if present, else the original."""
    for p in (os.path.join(UP, name + '-4x.webp'), os.path.join(UP, name + '-4x.png')):
        if os.path.exists(p): return Image.open(p).convert('RGB'), 4
    return Image.open(os.path.join(SRC, name + '.jpg')).convert('RGB'), 1

def fit(im, w=None, h=None):
    if w and not h: h = round(im.height * w / im.width)
    if h and not w: w = round(im.width * h / im.height)
    out = im.resize((w, h), Image.LANCZOS, reducing_gap=3.0)
    if (w / im.width) > 1.0:  # only if we had to enlarge (no ESRGAN source): light unsharp mask
        out = out.filter(ImageFilter.UnsharpMask(radius=1.2, percent=60, threshold=2))
    return out

def save(im, name, q=90):
    p = os.path.join(OUT, name + '.webp'); im.save(p, 'WEBP', quality=q, method=6); print(name, im.size, os.path.getsize(p) // 1024, 'KB')

def cutout(rgb, lo=10, hi=34):
    """Glow-preserving key against a black background: alpha from brightness for dim pixels that are connected to the
    border (background + halos), opaque elsewhere; colour un-premultiplied so additive glows look right."""
    a = np.asarray(rgb).astype(np.float32)
    mx = a.max(axis=2)
    bg = mx < hi
    # flood fill from the border through dim pixels (iterative dilation within the dim mask)
    seed = np.zeros_like(bg); seed[0, :] = bg[0, :]; seed[-1, :] = bg[-1, :]; seed[:, 0] = bg[:, 0]; seed[:, -1] = bg[:, -1]
    reach = seed.copy()
    for _ in range(4000):
        n = reach.copy()
        n[1:, :] |= reach[:-1, :]; n[:-1, :] |= reach[1:, :]; n[:, 1:] |= reach[:, :-1]; n[:, :-1] |= reach[:, 1:]
        n &= bg
        if (n == reach).all(): break
        reach = n
    alpha = np.ones_like(mx)
    soft = np.clip((mx - lo) / (hi - lo), 0, 1)
    alpha[reach] = soft[reach]
    # glow halos outside the object: keep them as luminous semi-transparent pixels
    halo = reach & (mx >= lo)
    alpha[halo] = np.clip(mx[halo] / hi, 0, 1)
    out = np.zeros(a.shape[:2] + (4,), np.float32)
    un = a / np.maximum(alpha[..., None], 1e-3)
    out[..., :3] = np.where(reach[..., None], np.clip(un, 0, 255), a)
    out[..., 3] = alpha * 255
    im = Image.fromarray(out.astype(np.uint8), 'RGBA')
    return im

def largest_object(im, thr=200):
    """Keep the biggest opaque blob (plus its halo): grid cells can catch a sliver of the neighbouring sprite."""
    A = np.asarray(im.getchannel('A'))
    small = A[::2, ::2] > thr
    h, w = small.shape; lab = np.zeros((h, w), np.int32); best = (0, 0); cur = 0
    for y in range(h):
        for x in range(w):
            if small[y, x] and not lab[y, x]:
                cur += 1; st = [(y, x)]; lab[y, x] = cur; n = 0
                while st:
                    cy, cx = st.pop(); n += 1
                    for ny, nx in ((cy + 1, cx), (cy - 1, cx), (cy, cx + 1), (cy, cx - 1)):
                        if 0 <= ny < h and 0 <= nx < w and small[ny, nx] and not lab[ny, nx]: lab[ny, nx] = cur; st.append((ny, nx))
                if n > best[0]: best = (n, cur)
    keep = (lab == best[1]).astype(np.uint8) * 255
    km = Image.fromarray(keep).resize((im.width, im.height), Image.NEAREST).filter(ImageFilter.MaxFilter(31)).filter(ImageFilter.GaussianBlur(6))
    out = im.copy(); a2 = np.minimum(np.asarray(im.getchannel('A')).astype(np.float32), np.asarray(km).astype(np.float32))
    out.putalpha(Image.fromarray(a2.astype(np.uint8))); return out

def objects(im, n, thr=250):
    """Bounding boxes of the n biggest opaque blobs, in reading order (rows of the 3x2 sheet, then left to right)."""
    A = np.asarray(im.getchannel('A'))[::4, ::4] > thr
    h, w = A.shape; lab = np.zeros((h, w), np.int32); blobs = []; cur = 0
    for y in range(h):
        for x in range(w):
            if A[y, x] and not lab[y, x]:
                cur += 1; st = [(y, x)]; lab[y, x] = cur; pts = []
                while st:
                    cy, cx = st.pop(); pts.append((cy, cx))
                    for ny in (cy - 1, cy, cy + 1):
                        for nx in (cx - 1, cx, cx + 1):
                            if 0 <= ny < h and 0 <= nx < w and A[ny, nx] and not lab[ny, nx]: lab[ny, nx] = cur; st.append((ny, nx))
                ys = [p[0] for p in pts]; xs = [p[1] for p in pts]
                blobs.append((len(pts), min(xs) * 4, min(ys) * 4, max(xs) * 4 + 4, max(ys) * 4 + 4))
    blobs = sorted(blobs, reverse=True)[:n]
    rowsplit = im.height / 2
    blobs.sort(key=lambda b: (0 if (b[2] + b[4]) / 2 < rowsplit else 1, b[1]))
    pad = 10
    return [(max(0, b[1] - pad), max(0, b[2] - pad), min(im.width, b[3] + pad), min(im.height, b[4] + pad)) for b in blobs]

def trim(im, pad=6):
    bb = im.getchannel('A').point(lambda v: 255 if v > 8 else 0).getbbox()
    if not bb: return im
    l, t, r, b = bb; return im.crop((max(0, l - pad), max(0, t - pad), min(im.width, r + pad), min(im.height, b + pad)))

# The 10 travel modes: crop boxes on the two 1280x720 transport sheets (vehicle only, pedestal + number left behind).
TRANSPORT = {
    'walk': ('transport-1-5', (30, 150, 250, 495)), 'skate': ('transport-1-5', (262, 160, 480, 505)), 'bike': ('transport-1-5', (475, 165, 750, 505)),
    'moped': ('transport-1-5', (740, 275, 965, 510)), 'car': ('transport-1-5', (935, 300, 1280, 505)),
    'sports': ('transport-6-10', (10, 355, 275, 495)), 'limo': ('transport-6-10', (255, 360, 540, 500)), 'heli': ('transport-6-10', (480, 290, 855, 485)),
    'jet': ('transport-6-10', (780, 345, 1095, 485)), 'rocket': ('transport-6-10', (1090, 165, 1260, 500)),
}
TALL = ('walk', 'skate', 'bike', 'moped', 'rocket')

def transports():
    """Busy sheet backgrounds (skyline, grid, pedestals) -> an IS-Net salient-object mask (rembg) computed on the original crop,
    Lanczos-scaled onto the Real-ESRGAN 4x crop (assets-src/mockup/upscaled/transport/<mode>-4x.png) for clean, sharp edges."""
    from rembg import remove, new_session
    sess = new_session('isnet-general-use')
    tdir = os.path.join(UP, 'transport')
    for mode, (sheet, box) in TRANSPORT.items():
        crop = Image.open(os.path.join(SRC, sheet + '.jpg')).convert('RGB').crop(box)
        mask = remove(crop, session=sess, only_mask=True)
        hi_p = os.path.join(tdir, mode + '-4x.webp')
        hi = Image.open(hi_p).convert('RGB') if os.path.exists(hi_p) else crop
        m = mask.resize(hi.size, Image.LANCZOS)
        m = Image.fromarray(np.where(np.asarray(m) < 10, 0, np.asarray(m)).astype(np.uint8))
        im = hi.copy(); im.putalpha(m)
        im = trim(im, pad=4)
        save(fit(im, h=330) if mode in TALL else fit(im, w=480), 'mode-' + mode, 90)

def main():
    m, k = load('map-bg'); save(fit(m, w=1440), 'map-bg', 88)             # full-bleed home scene (412 css * 3 = 1236)
    f, k = load('footer-skyline'); H = f.height
    strip = f.crop((0, int(H * 0.30), f.width, H)); save(fit(strip, w=1440), 'footer', 88)
    c, k = load('chest'); ch = trim(cutout(c)); save(fit(ch, w=720), 'chest', 90)   # shown ~230 css
    transports()
    chars()

def avatars():
    """(Superseded by chars(); kept for reference.)"""
    """Outfits v2 (David, Nov 20): ripped white tee / collared shirt / suit / king. avatars-v2.jpg is 1024x576 with 4 portrait
    panels; crop each panel 3 px inside its rounded corners. Opaque portraits (shown in rounded frames), so no cutout."""
    a, k = load('avatars-v2'); s = a.width / 1024
    cols = [(18, 254), (269, 505), (520, 755), (770, 1005)]
    for i, (x0, x1) in enumerate(cols):
        p = a.crop((int(x0 * s), int(116 * s), int(x1 * s), int(450 * s)))
        save(fit(p, w=420), f'avatar-{i + 1}', 90)


def neon_mask():
    """Alpha mask of the painted neon road edges (map-neon.webp): drives the travelling light pulses so they follow the painted road exactly."""
    from PIL import ImageFilter
    from scipy import ndimage
    src = Image.open(os.path.join(UP, 'map-bg-4x.webp')) if os.path.exists(os.path.join(UP, 'map-bg-4x.webp')) else Image.open(os.path.join(SRC, 'map-bg.jpg'))
    im = src.convert('RGB').resize((1440, 2560), Image.LANCZOS)
    a = np.asarray(im).astype(np.float32) / 255
    mx = a.max(2); mn = a.min(2); sat = (mx - mn) / (mx + 1e-6)
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    neon = (((b > 0.6) & (g > 0.45) & (r < 0.6)) | ((r > 0.6) & (b > 0.55) & (g < 0.55))) & (sat > 0.35) & (mx > 0.62)
    neon[:840] = False  # city lights above the road
    lab, n = ndimage.label(ndimage.binary_dilation(neon, iterations=2))
    sizes = ndimage.sum(np.ones_like(lab), lab, range(1, n + 1))
    keep = np.isin(lab, [i + 1 for i, s in enumerate(sizes) if s > 4000]) & neon
    alpha = keep * np.clip((mx - 0.55) / 0.45, 0, 1)
    A = Image.fromarray((alpha * 255).astype(np.uint8)).filter(ImageFilter.MaxFilter(3)).filter(ImageFilter.GaussianBlur(1.5))
    out = Image.new('RGBA', im.size, (255, 255, 255, 0)); out.putalpha(A)
    out.save(os.path.join(OUT, 'map-neon.webp'), quality=80)
    print('map-neon', out.size)


def panel_bounds(a):
    """Detect the 4 portrait panels on a character sheet: x/y extents where the panel differs from the near-black page
    (median of the top 20 rows) across >= 95% of the panel width/height. Sheets differ slightly (char5 sits taller)."""
    A = np.asarray(a).astype(int); bg = np.median(A[:20].reshape(-1, 3), 0); d = np.abs(A - bg).sum(2) > 8
    col = d[A.shape[0] // 2 - 60: A.shape[0] // 2 + 60].mean(0) > 0.95
    xs = [x for x in range(1, len(col)) if col[x] != col[x - 1]]
    pan = [(xs[i], xs[i + 1]) for i in range(0, len(xs) - 1, 2) if xs[i + 1] - xs[i] > 150][:4]
    out = []
    for x0, x1 in pan:
        ys = np.where(d[:, x0 + 8: x1 - 8].mean(1) > 0.95)[0]; out.append((x0, x1, int(ys.min()), int(ys.max())))
    return out

def chars():
    """Characters (David, Nov 20): 5 sheets, 4 panels each (tee / collared / suit / king|queen). Each panel is cropped
    3 px inside its detected bounds, top-anchored at the same 297:419 aspect for every character, placed into a strip
    (assets-src/mockup/chars/<id>.png), the strip is upscaled 4x with Real-ESRGAN (realesr-animevideov3-x4: the x4plus
    model needs ~20 min per strip on this GPU-less box) to <id>-4x.png, then each panel is resized to 420x594 WebP."""
    SHEETS = [('avatars-v3-blonde', 'char1'), ('avatars-char2-redhair', 'char2'), ('avatars-char3-fade', 'char3'), ('avatars-char4-bob', 'char4'), ('avatars-char5-afro', 'char5')]
    CD = os.path.join(ROOT, 'assets-src', 'mockup', 'chars'); os.makedirs(CD, exist_ok=True); OD = os.path.join(OUT, 'chars'); os.makedirs(OD, exist_ok=True)
    for sheet, cid in SHEETS:
        a = Image.open(os.path.join(SRC, sheet + '.jpg')).convert('RGB')
        bounds = panel_bounds(a); assert len(bounds) == 4, (sheet, bounds)
        pw = min(x1 - x0 for x0, x1, _, _ in bounds) - 6; ph = round(pw * 419 / 297)
        ps = [a.crop((x0 + 3, y0 + 3, x0 + 3 + pw, min(y1 - 2, y0 + 3 + ph))) for x0, x1, y0, y1 in bounds]
        ps = [p if p.height == ph else p.resize((pw, ph)) for p in ps]
        strip_p = os.path.join(CD, cid + '.png')
        strip = Image.new('RGB', (pw * 4 + 30, ph)); x = 0
        for p in ps: strip.paste(p, (x, 0)); x += pw + 10
        old = Image.open(strip_p).convert('RGB') if os.path.exists(strip_p) else None
        if old is None or old.size != strip.size or np.abs(np.asarray(old).astype(int) - np.asarray(strip).astype(int)).max() > 0:
            strip.save(strip_p); up_stale = True
        up = os.path.join(CD, cid + '-4x.png')
        k = 4 if os.path.exists(up) and Image.open(up).size == (strip.width * 4, strip.height * 4) else 1
        src = Image.open(up).convert('RGB') if k == 4 else strip
        x = 0
        for i in range(4):
            panel = src.crop((x * k, 0, (x + pw) * k, ph * k)); x += pw + 10
            out = panel.resize((420, 594), Image.LANCZOS, reducing_gap=3.0)
            if k == 1: out = out.filter(ImageFilter.UnsharpMask(radius=1.2, percent=60, threshold=2))
            out.save(os.path.join(OD, f'{cid}-{i + 1}.webp'), 'WEBP', quality=90, method=6)
        print(cid, bounds, (pw, ph), 'ESRGAN 4x' if k == 4 else 'lanczos (no 4x yet)')

if __name__ == '__main__' and 'chars' in sys.argv: chars(); sys.exit(0)
if __name__ == '__main__' and 'avatars' in sys.argv: avatars(); sys.exit(0)
if __name__ == '__main__':
    if 'neon' in sys.argv: neon_mask()
    elif 'transport' in sys.argv: transports()
    else: main(); neon_mask()
