import os, math
import numpy as np
from PIL import Image

OUT = "/workspace/pricelife-upgrade-repo/public/textures/pbr"
os.makedirs(OUT, exist_ok=True)
N = 512
rng = np.random.default_rng(2026)

def tile_noise(size, scale, seed_offset=0):
    r = np.random.default_rng(2026 + seed_offset)
    grid = r.random((scale, scale), dtype=np.float32)
    # Bilinear periodic upsample
    xs = np.linspace(0, scale, size, endpoint=False)
    ys = np.linspace(0, scale, size, endpoint=False)
    x0 = np.floor(xs).astype(int) % scale
    x1 = (x0 + 1) % scale
    y0 = np.floor(ys).astype(int) % scale
    y1 = (y0 + 1) % scale
    fx = (xs - np.floor(xs))[None, :]
    fy = (ys - np.floor(ys))[:, None]
    c00 = grid[y0[:, None], x0[None, :]]
    c10 = grid[y0[:, None], x1[None, :]]
    c01 = grid[y1[:, None], x0[None, :]]
    c11 = grid[y1[:, None], x1[None, :]]
    return (c00*(1-fx)*(1-fy) + c10*fx*(1-fy) + c01*(1-fx)*fy + c11*fx*fy)

def height_to_normal(h, strength=2.2):
    dx = (np.roll(h, -1, axis=1) - np.roll(h, 1, axis=1)) * strength
    dy = (np.roll(h, -1, axis=0) - np.roll(h, 1, axis=0)) * strength
    nx, ny, nz = -dx, -dy, np.ones_like(h)
    inv = 1.0 / np.sqrt(nx*nx + ny*ny + nz*nz)
    rgb = np.stack([(nx*inv*0.5+0.5), (ny*inv*0.5+0.5), (nz*inv*0.5+0.5)], axis=-1)
    return Image.fromarray(np.clip(rgb*255, 0, 255).astype(np.uint8), 'RGB')

# 1. Realistic Dark Asphalt (aggregate grain + subtle tire wear + patched tar seams, zero silver washout)
n_coarse = tile_noise(N, 8, 1)
n_mid = tile_noise(N, 32, 2)
n_fine = tile_noise(N, 128, 3)
n_micro = rng.random((N, N), dtype=np.float32)
h_asp = 0.25*n_coarse + 0.30*n_mid + 0.25*n_fine + 0.20*n_micro

# Subtle longitudinal tire wear bands (darkened, slightly smoother)
x_norm = np.linspace(0, 1, N, endpoint=False)[None, :]
wear = (np.exp(-((x_norm - 0.28)/0.09)**2) + np.exp(-((x_norm - 0.72)/0.09)**2))
# Subtle patched seam line
seam = np.exp(-((np.abs(n_coarse - 0.52) / 0.015)**2)) * 0.45

base = 34.0 + h_asp * 24.0 - wear * 7.5 - seam * 12.0
asp_rgb = np.stack([base * 0.98, base * 1.00, base * 1.05], axis=-1)
Image.fromarray(np.clip(asp_rgb, 14, 78).astype(np.uint8), 'RGB').save(f"{OUT}/asphalt_albedo.png", optimize=True)

rough = np.clip(0.84 - wear * 0.14 - seam * 0.18 + (n_fine - 0.5) * 0.14, 0.42, 0.96)
Image.fromarray((rough * 255).astype(np.uint8), 'L').save(f"{OUT}/asphalt_roughness.png", optimize=True)
height_to_normal(h_asp - seam*0.25, strength=2.6).save(f"{OUT}/asphalt_normal.png", optimize=True)

# 2. Crisp Concrete Sidewalk Slabs with Expansion Joints
n_sw = 0.35*tile_noise(N, 12, 10) + 0.35*tile_noise(N, 48, 11) + 0.30*rng.random((N, N), dtype=np.float32)
joint = np.zeros((N, N), dtype=np.float32)
for step in range(0, N, 128):
    joint[step:step+3, :] = 1.0
    joint[:, step:step+3] = 1.0
sw_base = 148.0 + (n_sw - 0.5) * 26.0 - joint * 46.0
sw_rgb = np.stack([sw_base * 1.01, sw_base * 1.00, sw_base * 0.97], axis=-1)
Image.fromarray(np.clip(sw_rgb, 60, 195).astype(np.uint8), 'RGB').save(f"{OUT}/sidewalk_albedo.png", optimize=True)
height_to_normal(n_sw * 0.5 - joint * 0.85, strength=2.4).save(f"{OUT}/sidewalk_normal.png", optimize=True)

# 3. Architectural Building Facade (recessed windows, mullions, concrete lintels)
fac = np.full((N, N, 3), [132, 136, 144], dtype=np.float32)
fh = np.full((N, N), 0.75, dtype=np.float32)
n_f = tile_noise(N, 32, 20)
fac += (n_f[:, :, None] - 0.5) * 16.0
# 4x4 grid of architectural windows
cell = N // 4
for r in range(4):
    for c in range(4):
        y0, y1 = r*cell + 18, (r+1)*cell - 18
        x0, x1 = c*cell + 20, (c+1)*cell - 20
        # Lintel & sill
        fac[y0-8:y0, x0-4:x1+4] = [165, 168, 174]
        fac[y1:y1+6, x0-4:x1+4] = [110, 114, 120]
        fh[y0-8:y0, x0-4:x1+4] = 0.95
        # Recessed tinted glass
        fac[y0:y1, x0:x1] = [28, 42, 58]
        fh[y0:y1, x0:x1] = 0.15
        # Mullion cross
        xm = (x0 + x1) // 2
        ym = (y0 + y1) // 2
        fac[y0:y1, xm-2:xm+2] = [66, 72, 80]
        fac[ym-2:ym+2, x0:x1] = [66, 72, 80]
        fh[y0:y1, xm-2:xm+2] = 0.55
        fh[ym-2:ym+2, x0:x1] = 0.55

Image.fromarray(np.clip(fac, 16, 220).astype(np.uint8), 'RGB').save(f"{OUT}/facade_albedo.png", optimize=True)
height_to_normal(fh, strength=3.0).save(f"{OUT}/facade_normal.png", optimize=True)
print("PBR_TEXTURES_DONE")
