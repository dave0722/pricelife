import { chromium } from 'playwright'; import fs from 'fs'; import { execFileSync } from 'child_process';
// gameplay recording (real time, 390x844): an autopilot dodges on the full-width road at 5x speed (time-based look-ahead),
// rides car then heli, and answers RR's real price question on the keypad. Output: video/rr-runner-gameplay.mp4
const PORT = process.env.PORT || 8178; const DIR = '/workspace/rr-runner/video/'; fs.mkdirSync(DIR + 'raw/', { recursive: true });
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block', recordVideo: { dir: DIR + 'raw/', size: { width: 390, height: 844 } } });
await ctx.route('**/*', (r) => (/^http:\/\/127\.0\.0\.1/.test(r.request().url()) ? r.continue() : r.abort()));
const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(String(e).slice(0, 200)));
const ev = (f, a) => p.evaluate(f, a); const has = async (s) => { try { return !!(await p.$(s)); } catch { return false; } };
const t0 = Date.now(); const log = [];
await p.goto('http://127.0.0.1:' + PORT + '/play.html?runner=1&roadtier=low', { waitUntil: 'commit', timeout: 120000 });
for (let i = 0; i < 180 && !(await has('[data-testid="rr-runner"]')); i++) await p.waitForTimeout(1000);
await p.waitForTimeout(3000); const tStart = (Date.now() - t0) / 1000;
await ev(() => { const S = window.__rrRunner(); S.R.nextQAt = 1e9;
  window.__auto = setInterval(() => { const S = window.__rrRunner(); if (!S || S.R.state !== 'run') return; if (S.R.lives < 2) S.R.lives = 3;
    const air = S.ride === 'heli'; const H = S.qa.lanes().half; const v = Math.max(1, S.v); const look = v * 0.9;
    const near = S.items.filter((l) => l.alive && l.kind === 'obstacle' && l.d - S.D > 0 && l.d - S.D < look).sort((a, c) => a.d - c.d);
    for (const L of near) { const gap = L.d - S.D;
      if (air) { if (L.lane === S.lane && L.band === S.band) { S.input[S.band < 1 ? 'jump' : 'slide'](); } continue; }
      if (L.ob === 'jump' && L.lane === S.lane && gap < v * 0.3) { S.input.jump(); break; } if (L.ob === 'slide' && L.lane === S.lane && gap < v * 0.3) { S.input.slide(); break; }
      if ((L.ob === 'block' || L.ob === 'car') && L.lane === S.lane) { const lanes = []; for (let l = -H; l <= H; l++) lanes.push(l);
        const free = lanes.filter((l) => !near.some((o) => o.lane === l && Math.abs(o.d - L.d) < v * 0.4)); const t = free.sort((a, c) => Math.abs(a - S.lane) - Math.abs(c - S.lane))[0];
        if (t != null && t !== S.lane) S.input.laneTo(t > S.lane ? 1 : -1); break; } } }, 60); });
const mark = (m) => log.push([+((Date.now() - t0) / 1000 - tStart).toFixed(1), m]);
mark('run on foot'); await p.waitForTimeout(10000);
await ev(() => { const S = window.__rrRunner(); S.qaSpawn('ride', { ahead: S.v * 1.2, lane: S.lane, ride: 'sports' }); }); mark('car pickup'); await p.waitForTimeout(12000);
await ev(() => { const S = window.__rrRunner(); S.R.qOut = true; S.qaSpawn('qmark', { ahead: S.v * 1.5, lane: S.lane, band: 0 }); });
for (let i = 0; i < 80 && !(await has('[data-testid="road-submit"]')); i++) await p.waitForTimeout(150);
mark('question open'); await p.waitForTimeout(2000);
const price = await ev(() => Math.max(1, Math.round(window.__rrRunner().qa.qItem()?.price ?? 1)));
for (const ch of String(price)) { await p.click('[data-testid="road-key-' + ch + '"]').catch(() => {}); await p.waitForTimeout(250); }
await p.click('[data-testid="road-submit"]').catch(() => {}); mark('answered ' + price); await p.waitForTimeout(4500);
await ev(() => { const S = window.__rrRunner(); S.qaSpawn('ride', { ahead: S.v * 1.2, lane: S.lane, ride: 'heli' }); }); mark('heli pickup'); await p.waitForTimeout(14000);
await ev(() => { const S = window.__rrRunner(); S.rideLeft = 0.5; }); mark('back on foot'); await p.waitForTimeout(8000);
const tEnd = (Date.now() - t0) / 1000;
const v = p.video(); await ctx.close(); const raw = await v.path(); await b.close();
const mp4 = DIR + 'rr-runner-gameplay.mp4';
execFileSync('/usr/bin/ffmpeg', ['-y', '-loglevel', 'error', '-ss', String(Math.max(0, tStart - 0.5)), '-i', raw, '-t', String(tEnd - tStart + 0.5), '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '23', '-movflags', '+faststart', mp4]);
console.log(JSON.stringify({ raw, mp4, tStart, tEnd, log, errs: errs.slice(0, 5) }));
