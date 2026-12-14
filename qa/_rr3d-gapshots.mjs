// Gap shots: what the screen shows between the tap and the ride appearing (old-phone profile). Based on load-compare.
// Cold-load comparison (prod vs preview) on two phone profiles. Returning player (seeded save), empty cache, SW blocked.
// old: 4x CPU + Slow 4G (150 ms RTT, 1.6 Mbps down / 750 kbps up), 4 cores / 3 GB reported.
// new: no CPU throttle, fast 4G (40 ms RTT, 20 Mbps / 5 Mbps), 8 cores / 8 GB reported.
// Times from navigation: first contentful paint, Title (Play button) shown, Title interactive (Play shown + 1 s with no
// long task). Then Play -> Home, tap Road to Riches: first 3D frame, ready (road assets in + 1.5 s without a long task:
// shaders warmed, ride + world placed), the longest main-thread task after the tap, bytes by phase, JS heap after GC.
// Only the target origin is reached (backend calls aborted: nothing is written anywhere).
import { chromium } from 'playwright';
const URLS = (process.env.URLS || 'https://pricelife-preview.pricelife.workers.dev').split(','); const OUT = process.env.OUT || '/tmp/gap';
const PROFILES = (process.env.PROFILES || 'old').split(','); const RUNS = Number(process.env.RUNS || 1);
const PROF = { old: { cpu: 4, lat: 150, down: 1.6e6, up: 750e3, cores: 4, mem: 3 }, new: { cpu: 1, lat: 40, down: 20e6, up: 5e6, cores: 8, mem: 8 } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const save = JSON.stringify({ version: 2, createdAt: Date.now() - 86400000 * 3, profile: { characterId: 'char1', nickname: 'Friend', onboarded: true }, fortune: 3e6, highestTierSeen: 3, rideFloor: 0, rideRev: 3, tierRev: 2,
  settings: { sound: false, haptics: false, reducedMotion: false, quality: 'auto', theme: 'neon', pushPrompted: true }, road: { cash: 0, garage: {}, runs: 3, bestKm: 0, rarity: {}, ride: 'suv', lastRide: 'suv', maxRide: 'suv' } });
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-precise-memory-info'] });
for (const prof of PROFILES) for (const url of URLS) for (let run = 0; run < RUNS; run++) {
  const P = PROF[prof]; const origin = new URL(url).origin;
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: prof === 'old' ? 2 : 3, isMobile: true, hasTouch: true, serviceWorkers: 'block', userAgent: 'Mozilla/5.0 (Linux; Android 13; Pixel 6) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Mobile Safari/537.36' });
  await ctx.route('**/*', (r) => (r.request().url().startsWith(origin) ? r.continue() : r.abort()));
  await ctx.addInitScript(([js, cores, mem]) => {
    if (!sessionStorage.getItem('seeded')) { localStorage.clear(); localStorage.setItem('pricelife.save.v1', js); sessionStorage.setItem('seeded', '1'); }
    Object.defineProperty(Navigator.prototype, 'hardwareConcurrency', { get: () => cores }); Object.defineProperty(Navigator.prototype, 'deviceMemory', { get: () => mem });
    window.__lt = []; try { new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__lt.push([e.startTime, e.duration]); }).observe({ type: 'longtask', buffered: true }); } catch {}
  }, [save, P.cores, P.mem]);
  const p = await ctx.newPage(); const cdp = await ctx.newCDPSession(p); const errs = []; p.on('pageerror', (e) => errs.push(e.message.slice(0, 120)));
  await cdp.send('Network.enable'); await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });
  await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: P.lat, downloadThroughput: P.down / 8, uploadThroughput: P.up / 8 });
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: P.cpu });
  let phase = 'title'; const bytes = { title: { js: 0, other: 0 }, home: { js: 0, other: 0 }, road: { js: 0, other: 0 } }; const types = new Map();
  cdp.on('Network.responseReceived', (e) => types.set(e.requestId, e.type));
  cdp.on('Network.loadingFinished', (e) => { const k = types.get(e.requestId) === 'Script' ? 'js' : 'other'; bytes[phase][k] += e.encodedDataLength; });
  const heap = async () => { await cdp.send('HeapProfiler.enable'); await cdp.send('HeapProfiler.collectGarbage'); const h = await cdp.send('Runtime.getHeapUsage'); return +(h.usedSize / 1048576).toFixed(1); };
  const quiet = async (from, ms, timeout = 180000) => {
    const t0 = Date.now(); while (Date.now() - t0 < timeout) { const r = await p.evaluate(([f, m]) => { const now = performance.now(); const last = Math.max(f, ...window.__lt.filter((x) => x[0] + x[1] > f).map((x) => x[0] + x[1])); return now - last >= m ? last : null; }, [from, ms]); if (r != null) return r; await sleep(250); } return null; };
  await p.goto(url + '/?x=' + Math.random().toString(36).slice(2), { waitUntil: 'commit' });
  await p.waitForSelector('[data-testid="btn-play"]', { state: 'visible', timeout: 300000 });
  const titleShown = await p.evaluate(() => performance.now());
  const fcp = await p.evaluate(() => performance.getEntriesByName('first-contentful-paint')[0]?.startTime ?? null);
  const titleTTI = await quiet(titleShown, 1000);
  await sleep(500); phase = 'home';
  await p.click('[data-testid="btn-play"]'); await p.waitForSelector('[data-testid="btn-road"]', { state: 'visible', timeout: 120000 });
  await quiet(0, 1500); const heapHome = await heap();
  phase = 'road'; if (process.env.PROFILE) { await cdp.send('Profiler.enable'); await cdp.send('Profiler.setSamplingInterval', { interval: 500 }); await cdp.send('Profiler.start'); }
  const tap = await p.evaluate(() => performance.now()); await p.click('[data-testid="btn-road"]');
  for (let i = 0; i < 20; i++) {
    await sleep(2000); const t = ((await p.evaluate(() => performance.now())) - tap) / 1000; const ready = await p.evaluate(() => performance.getEntriesByName('road:ready').length > 0);
    await p.screenshot({ path: `${OUT}/${prof}-${String(Math.round(t)).padStart(2, '0')}s${ready ? '-ready' : ''}.png` }); console.log(prof, t.toFixed(1), ready);
    if (ready) break;
  }
  await ctx.close();
}
await b.close();
