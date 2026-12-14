// Real UI flow frame-time check: question -> answer -> reveal -> DRIVE (10 s coin drive) -> next question, with React,
// the store and timers live. NORENDER=1 turns draw calls into no-ops (CPU / main-thread only at the real frame rate).
import { chromium } from 'playwright';
const BASE = process.env.BASE || 'http://127.0.0.1:8151';
const RIDE = process.env.RIDE || 'skate', TIER = process.env.TIER || 'high';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const click = (p, sel) => p.click(sel, { force: true, timeout: 20000 });
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const ctx = await b.newContext({ viewport: { width: 412, height: 915 }, deviceScaleFactor: 1, serviceWorkers: 'block' });
await ctx.route('**/*', (r) => (/^http:\/\/127\.0\.0\.1/.test(r.request().url()) ? r.continue() : r.abort()));
const p = await ctx.newPage(); p.on('pageerror', (e) => console.log('PAGEERR', e.message));
await p.goto(`${BASE}/?ride=${RIDE}&perf=1&roadtier=${TIER}`, { waitUntil: 'domcontentloaded' });
await p.waitForSelector('[data-testid="road-submit"]', { timeout: 240000 });
await p.waitForFunction(() => window.__roadPerf, null, { timeout: 60000 });
if (process.env.NORENDER === '1') await p.evaluate(() => { const R = window.__roadPerf.renderer; R.render = function () {}; });
await p.evaluate(() => { window.__lt = []; new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__lt.push([Math.round(e.startTime), Math.round(e.duration)]); }).observe({ type: 'longtask' }); });
await sleep(1500);
const price = await p.evaluate(() => window.__roadDebug.price);
await p.evaluate(() => { window.__roadPerf.reset(); window.__lt = []; });
for (const ch of String(Math.max(1, price || 100))) await click(p, `[data-testid="road-key-${ch}"]`);
await click(p, '[data-testid="road-submit"]');
await p.waitForSelector('[data-testid="road-drive"]', { timeout: 60000 });
const reveal = await p.evaluate(() => ({ s: window.__roadPerf.summary(), lt: window.__lt.slice(), longs: window.__roadPerf.longFrames() }));
await p.evaluate(() => { window.__roadPerf.reset(); window.__lt = []; });
const cdp = process.env.PROFILE === '1' ? await ctx.newCDPSession(p) : null;
if (cdp) { await cdp.send('Profiler.enable'); await cdp.send('Profiler.setSamplingInterval', { interval: 200 }); await cdp.send('Profiler.start'); setTimeout(async () => { const { profile } = await cdp.send('Profiler.stop'); const self = new Map(); const byId = new Map(profile.nodes.map((n) => [n.id, n])); const dt = profile.timeDeltas; profile.samples.forEach((id, i) => { const n = byId.get(id); const k = `${n.callFrame.functionName || '(anon)'} ${(n.callFrame.url || '').split('/').pop()}:${n.callFrame.lineNumber}:${n.callFrame.columnNumber}`; self.set(k, (self.get(k) || 0) + (dt[i] || 0) / 1000); }); console.log('PROFILE top self ms (first 3 s of the drive):'); for (const [k, v] of [...self].sort((a, b) => b[1] - a[1]).slice(0, 25)) console.log(v.toFixed(1).padStart(8), k); }, 3000); }
await click(p, '[data-testid="road-drive"]');
await p.waitForSelector('[data-testid="road-drive-timer"]', { timeout: 30000 });
const t0 = Date.now(); let collected = 0;
while (Date.now() - t0 < 40000) {
  const st = await p.evaluate(() => window.__roadDebug?.coins?.());
  if (!st?.active) { if (Date.now() - t0 > 1500) break; } else { collected = st.collected; const ahead = (st.coins || []).filter((c) => c[0] > 1).sort((a, c) => a[0] - c[0])[0]; if (ahead) await p.evaluate((x) => window.__roadDebug.steer(Math.max(-1, Math.min(1, x / 3.2))), ahead[1]); }
  await sleep(80);
}
const drive = await p.evaluate(() => ({ s: window.__roadPerf.summary(), lt: window.__lt.slice(), longs: window.__roadPerf.longFrames() }));
const next = await p.waitForSelector('[data-testid="road-submit"]', { timeout: 30000 }).then(() => true).catch(() => false);
const f = (s) => ({ frames: s.frames, p50: +s.p50.toFixed(1), p95: +s.p95.toFixed(1), p99: +s.p99.toFixed(1), max: +s.max.toFixed(1), long33: s.long33, long50: s.long50, simAvg: +s.simAvg.toFixed(2), renAvg: +s.renAvg.toFixed(2), programsMid: s.programsMidDrive });
console.log(JSON.stringify({ ride: RIDE, tier: TIER, reveal: f(reveal.s), revealLongTasks: reveal.lt, drive: f(drive.s), driveLongTasks: drive.lt, driveLongFrames: drive.longs.slice(0, 8), collected, nextQuestion: next }));
await b.close();
