// Power L0 vs max, same ride (David, Nov 25 10:23 PM): still + short clip of each while driving.
// Run: npm run build:e2e, serve dist-e2e on :8097, then node qa/power-shots.mjs. Every non-127.0.0.1 request is aborted, service workers blocked.
import { chromium } from 'playwright';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
const OUT = process.env.OUT || '/workspace/rr-work/app11';
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const JOBS = (process.env.J || 'bike:900000,heli:30000000000').split(',').map((x) => x.split(':'));
for (const [ride, f] of JOBS) for (const L of [0, 5]) {
  const save = { version: 2, createdAt: Date.now() - 86400000 * 3, profile: { characterId: 'char1', nickname: 'David', onboarded: true }, fortune: Number(f), highestTierSeen: 9, rideFloor: 0, rideRev: 3, tierRev: 2,
    settings: { sound: false, haptics: false, reducedMotion: false, quality: 'auto', theme: 'neon', pushPrompted: true }, road: { cash: 0, garage: { [ride]: { engine: L } }, runs: 1, bestKm: 0, rarity: {}, ride, lastRide: ride, maxRide: ride } };
  const vdir = `/tmp/vid-${ride}-${L}`; fs.rmSync(vdir, { recursive: true, force: true });
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, serviceWorkers: 'block', });
  await ctx.route('**/*', (r) => (/^http:\/\/127\.0\.0\.1/.test(r.request().url()) ? r.continue() : r.abort()));
  await ctx.addInitScript((js) => { if (!sessionStorage.getItem('seeded')) { localStorage.clear(); localStorage.setItem('pricelife.save.v1', js); sessionStorage.setItem('seeded', '1'); } }, JSON.stringify(save));
  const p = await ctx.newPage(); p.on('pageerror', (e) => console.log('PAGEERR', e.message));
  await p.goto('http://127.0.0.1:8097/'); await p.waitForSelector('[data-testid="btn-play"]', { timeout: 60000 }); await sleep(400); await p.click('[data-testid="btn-play"]');
  await p.waitForSelector('[data-testid="map-footer"]', { timeout: 60000 }); await sleep(800);
  await p.click('[data-testid="btn-road"]'); await p.waitForFunction(() => window.__roadStats && window.__roadStats().frames > 5, null, { timeout: 120000 }); await sleep(1200);
  const t0 = Date.now(); await p.click('[data-testid="road-play"]'); await sleep(2600);
  await p.screenshot({ path: `${OUT}/${ride}-power-L${L}.png`, timeout: 240000 });
  // a fixed-step clip (software GL renders ~2 fps, so real-time video would be meaningless): N frames at 1/15 s each
  await p.evaluate(() => { globalThis.__roadHold = true; globalThis.__roadSteps = 0; globalThis.__roadStepDt = 1 / 15; });
  const N = Number(process.env.N || 36); fs.rmSync(vdir, { recursive: true, force: true }); fs.mkdirSync(vdir, { recursive: true });
  for (let i = 0; i < N; i++) {
    await p.evaluate(() => { globalThis.__roadSteps = 1; }); await p.waitForFunction(() => globalThis.__roadSteps === 0, null, { timeout: 30000 });
    await p.screenshot({ path: `${vdir}/f${String(i).padStart(3, '0')}.png`, timeout: 120000 });
  }
  console.log(ride, 'L' + L, 'frames', N);
  await ctx.close();
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', '15', '-i', `${vdir}/f%03d.png`, '-vf', 'scale=390:-2', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', `${OUT}/${ride}-power-L${L}.mp4`]);
}
await b.close();
