/**
 * Render transparent Journey-list thumbnails from the real Road to Riches
 * Three.js models (garage paint, riders, Chinook). Run from the repo root:
 *   node qa/journey-thumbs.mjs
 * Writes assets/road/journey/<ride>.webp and prints aspect ratios.
 *
 * Uses a 390x844 viewport so garage camera framing matches the in-game garage.
 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { chromium } from 'playwright';

const ROOT = path.resolve(import.meta.dirname, '..');
const OUT = path.join(ROOT, 'assets/road/journey');
const PORT = Number(process.env.PORT || 0);
const ESBUILD = process.env.ESBUILD || '/workspace/rr-work/node_modules/.bin/esbuild';

// Main ride of each Journey / TRAVEL_MODES level (road.ts levelRide)
const RIDES = ['walk', 'skate', 'bike', 'moped', 'suv', 'egt', 'limo', 'heli', 'fighter', 'spaceplane'];

function buildHarness() {
  const r = spawnSync(ESBUILD, [
    path.join(ROOT, 'prototype/road-harness/harness.ts'),
    '--bundle', '--format=esm',
    `--outfile=${path.join(ROOT, 'prototype/road-harness/bundle.js')}`,
    '--log-level=warning',
    '--banner:js=var process={env:{EXPO_PUBLIC_PREVIEW:"0"}};',
  ], { cwd: ROOT, encoding: 'utf8', env: { ...process.env, NODE_PATH: path.join(ROOT, 'node_modules') } });
  if (r.status !== 0) {
    console.error(r.stdout, r.stderr);
    throw new Error('esbuild failed');
  }
}

function serve() {
  const types = {
    '.html': 'text/html', '.js': 'application/javascript', '.mjs': 'application/javascript',
    '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.hdr': 'application/octet-stream',
    '.glb': 'model/gltf-binary', '.wasm': 'application/wasm', '.ktx2': 'application/octet-stream',
    '.webp': 'image/webp', '.css': 'text/css',
  };
  const server = http.createServer((req, res) => {
    let p = decodeURIComponent((req.url || '/').split('?')[0]);
    let f = path.join(ROOT, p);
    if (!f.startsWith(ROOT)) { res.writeHead(403); return res.end(); }
    if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) {
      const idx = path.join(f, 'index.html');
      f = fs.existsSync(idx) ? idx : f;
    }
    if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end('not found ' + p); }
    res.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream', 'Access-Control-Allow-Origin': '*' });
    fs.createReadStream(f).pipe(res);
  });
  return new Promise((resolve) => server.listen(PORT, '127.0.0.1', () => resolve(server)));
}

buildHarness();
fs.mkdirSync(OUT, { recursive: true });
fs.mkdirSync('/tmp/journey-thumbs', { recursive: true });
const server = await serve();
const port = server.address().port;
console.log('serving on', port);

const b = await chromium.launch({
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
});
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
await ctx.route('**/*', (r) => (/^http:\/\/127\.0\.0\.1/.test(r.request().url()) ? r.continue() : r.abort()));
const page = await ctx.newPage();
page.on('pageerror', (e) => console.log('ERR', e.message));
page.on('console', (m) => { if (m.type() === 'error') console.log('CON', m.text()); });

const url = `http://127.0.0.1:${port}/prototype/road-harness/?still=1&thumb=1&mode=walk&view=garage&speed=0&steps=8&dpr=2`;
await page.goto(url);
try {
  await page.waitForFunction(() => window.__ready || window.__err, null, { timeout: 120000 });
} catch (e) {
  const err = await page.evaluate(() => window.__err || null);
  throw new Error('boot timeout, __err=' + err + ' ready=' + await page.evaluate(() => !!window.__ready));
}
const bootErr = await page.evaluate(() => window.__err || null);
if (bootErr) throw new Error('harness failed: ' + bootErr);

for (const ride of RIDES) {
  await page.evaluate(async (m) => {
    await window.road.setVehicle(m, {});
    window.road.setView('garage');
    window.road.step(8, 1 / 30);
  }, ride);
  const data = await page.evaluate(() => document.querySelector('canvas').toDataURL('image/png'));
  const raw = path.join('/tmp/journey-thumbs', ride + '.png');
  fs.writeFileSync(raw, Buffer.from(data.split(',')[1], 'base64'));
  const info = await page.evaluate(() => {
    const c = document.querySelector('canvas');
    const gl = c.getContext('webgl2') || c.getContext('webgl');
    const w = c.width, h = c.height;
    const pix = new Uint8Array(w * h * 4);
    gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, pix);
    let opaque = 0, zeroA = 0;
    for (let i = 3; i < pix.length; i += 4) { if (pix[i] === 0) zeroA++; else opaque++; }
    return { w, h, opaque, zeroA };
  });
  console.log(ride, info);
}

await b.close();
server.close();

const trimPy = `from pathlib import Path
from PIL import Image
rides = ${JSON.stringify(RIDES)}
src_dir = Path('/tmp/journey-thumbs')
out_dir = Path(${JSON.stringify(OUT)})
out_dir.mkdir(parents=True, exist_ok=True)
H = 180
print('export const JOURNEY_ASPECT: Record<string, number> = {')
for ride in rides:
    im = Image.open(src_dir / f'{ride}.png').convert('RGBA')
    a = im.split()[-1]
    mask = a.point(lambda p: 255 if p > 8 else 0)
    bbox = mask.getbbox()
    if not bbox:
        print('  # EMPTY', ride)
        continue
    pad = 12
    x0,y0,x1,y1 = bbox
    x0=max(0,x0-pad); y0=max(0,y0-pad); x1=min(im.width,x1+pad); y1=min(im.height,y1+pad)
    crop = im.crop((x0,y0,x1,y1))
    w,h = crop.size
    nw = max(1, round(H * w / h))
    crop = crop.resize((nw, H), Image.Resampling.LANCZOS)
    dest = out_dir / f'{ride}.webp'
    crop.save(dest, 'WEBP', quality=90, method=6, lossless=False)
    print(f"  {ride}: {nw} / {H},  # {crop.size}  {dest.stat().st_size}b")
print('};')
`;
fs.writeFileSync('/tmp/journey-thumbs/trim.py', trimPy);
const pr = spawnSync('python3', ['/tmp/journey-thumbs/trim.py'], { encoding: 'utf8' });
process.stdout.write(pr.stdout);
if (pr.status !== 0) {
  console.error(pr.stderr);
  process.exit(pr.status || 1);
}
