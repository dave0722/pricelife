// Top-down PNG of the generated world straight from the geo modules (QA, no browser). bun qa/world-rebuild/mapPng.ts out.png [m/px]
import { PNG } from 'pngjs'; import fs from 'fs';
import { WORLD_EXTENT, natY, districtOf, WATER_Y, BORDERS, AREAS } from '../../src/world/geo/region';
const out = process.argv[2] ?? '/tmp/geo.png'; const mpp = Number(process.argv[3] ?? 4);
const G: any = await import('../../src/world/geo/world').catch(() => import('../../src/world/geo/roads')).catch((e) => { console.error(e); return null; });
const W = Math.ceil((WORLD_EXTENT.maxX - WORLD_EXTENT.minX) / mpp), H = Math.ceil((WORLD_EXTENT.maxZ - WORLD_EXTENT.minZ) / mpp);
const png = new PNG({ width: W, height: H }); const col: Record<string, number[]> = { starter: [91, 192, 235], suburban: [76, 208, 125], downtown: [34, 230, 255], hills: [255, 159, 28], island: [255, 210, 63], elite: [255, 63, 208] };
const ty = (x: number, z: number) => (G?.terrainY ? G.terrainY(x, z) : natY(x, z));
const ys = new Float32Array(W * H); for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) ys[j * W + i] = ty(WORLD_EXTENT.minX + (i + 0.5) * mpp, WORLD_EXTENT.minZ + (j + 0.5) * mpp);
const set = (i: number, j: number, c: number[], a = 1) => { if (i < 0 || j < 0 || i >= W || j >= H) return; const k = (j * W + i) * 4; for (let q = 0; q < 3; q++) png.data[k + q] = png.data[k + q] * (1 - a) + c[q] * a; png.data[k + 3] = 255; };
for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { const y = ys[j * W + i]; const x = WORLD_EXTENT.minX + (i + 0.5) * mpp, z = WORLD_EXTENT.minZ + (j + 0.5) * mpp; let c: number[];
  if (y < WATER_Y - 0.35) { const k = Math.min(1, (WATER_Y - y) / 20); c = [40 - 20 * k, 100 - 40 * k, 150 - 40 * k]; }
  else { const yl = ys[j * W + Math.max(0, i - 1)], yu = ys[Math.max(0, j - 1) * W + i]; const sh = Math.max(-0.5, Math.min(0.5, ((y - yl) + (y - yu)) / mpp * -1.5)); const k = Math.min(1, y / 120);
    c = [70 + 60 * k + 60 * sh, 90 + 40 * k + 60 * sh, 60 + 30 * k + 60 * sh]; if (y < 1.8) c = [190, 175, 130]; const d = col[districtOf(x, z)]; c = c.map((v, q) => v * 0.8 + d[q] * 0.2); }
  set(i, j, c); }
const T = (x: number, z: number) => [Math.round((x - WORLD_EXTENT.minX) / mpp), Math.round((z - WORLD_EXTENT.minZ) / mpp)];
const line = (pts: { x: number; z: number }[], c: number[], w = 1, a = 1) => { for (let k = 1; k < pts.length; k++) { const [x0, y0] = T(pts[k - 1].x, pts[k - 1].z), [x1, y1] = T(pts[k].x, pts[k].z); const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1);
  for (let s = 0; s <= n; s++) { const x = Math.round(x0 + (x1 - x0) * s / n), y = Math.round(y0 + (y1 - y0) * s / n); for (let dx = -w + 1; dx < w; dx++) for (let dy = -w + 1; dy < w; dy++) set(x + dx, y + dy, c, a); } } };
for (const a of AREAS) line([...a.poly, a.poly[0]], a.kind === 'park' || a.kind === 'golf' || a.kind === 'forest' ? [60, 160, 70] : [200, 200, 200], 1, 0.7);
if (G?.ROADS) for (const r of G.ROADS) line(r.pts, r.bridge ? [240, 240, 240] : r.kind === 'highway' ? [240, 170, 60] : r.kind === 'avenue' ? [235, 235, 235] : [200, 200, 205], r.kind === 'highway' ? 2 : 1);
for (const b of Object.values(BORDERS)) line(b.pts, [255, 60, 90], 1, 0.8);
if (G?.LOTS) for (const l of G.LOTS) { const [x, y] = T(l.house.x, l.house.z); set(x, y, [30, 30, 30]); set(x + 1, y, [30, 30, 30]); }
fs.writeFileSync(out, PNG.sync.write(png)); console.log('wrote', out, W, H);
