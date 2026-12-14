// Cold load of a Road challenge link on a phone profile: 390x844, CPU 4x slower, "slow 4G" (150 ms RTT, 1.6 Mbps down,
// 750 kbps up), empty cache. Times from navigation: Title shown, challenge intro shown (after Play), first question card,
// first drawn 3D frame. Only the target origin is reached (backend calls aborted). RUNS=n, URL=challenge link.
import { chromium } from 'playwright';
const URL_ = process.env.URL; const RUNS = Number(process.env.RUNS || 2); const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const origin = new URL(URL_).origin;
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const save = JSON.stringify({ version: 2, createdAt: Date.now() - 86400000 * 3, profile: { characterId: 'char1', nickname: 'Friend', onboarded: true }, fortune: 1500, highestTierSeen: 1, rideFloor: 0, rideRev: 3, tierRev: 2,
  settings: { sound: false, haptics: false, reducedMotion: false, quality: 'auto', theme: 'neon', pushPrompted: true }, road: { cash: 0, garage: {}, runs: 1, bestKm: 0, rarity: {}, ride: 'walk', lastRide: 'walk', maxRide: 'walk' } });
const out = [];
for (let i = 0; i < RUNS; i++) {
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, userAgent: 'Mozilla/5.0 (Linux; Android 13; Pixel 6) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Mobile Safari/537.36' });
  await ctx.route('**/*', (r) => (r.request().url().startsWith(origin) ? r.continue() : r.abort()));
  await ctx.addInitScript((js) => { if (!sessionStorage.getItem('seeded')) { localStorage.clear(); localStorage.setItem('pricelife.save.v1', js); sessionStorage.setItem('seeded', '1'); } }, save);
  const p = await ctx.newPage(); const cdp = await ctx.newCDPSession(p);
  await cdp.send('Network.enable'); await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });
  await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 150, downloadThroughput: 1.6e6 / 8, uploadThroughput: 750e3 / 8 });
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  const t0 = Date.now(); const T = () => ((Date.now() - t0) / 1000).toFixed(1);
  await p.goto(URL_ + (URL_.includes('?') ? '&' : '?') + 'x=' + Math.random().toString(36).slice(2), { waitUntil: 'commit' });
  await p.waitForSelector('[data-testid="btn-play"]', { timeout: 240000 }); const title = T();
  await p.click('[data-testid="btn-play"]'); const tap1 = Date.now();
  await p.waitForSelector('[data-testid="btn-accept-challenge"]', { timeout: 120000 }); const intro = T(); const introAfterTap = ((Date.now() - tap1) / 1000).toFixed(1);
  await sleep(Number(process.env.READ_MS || 4000)); // a person reads the intro
  const tapPerf = await p.evaluate(() => performance.now());
  await p.click('[data-testid="btn-accept-challenge"]'); const tap = Date.now();
  await p.waitForSelector('[data-testid="road-submit"]', { timeout: 300000 }); const q = ((Date.now() - tap) / 1000).toFixed(1);
  const okFrame = await p.waitForFunction(() => { const c = document.querySelector('canvas'); return !!(window.__roadStats ? window.__roadStats().frames > 2 : c && c.width > 0); }, null, { timeout: 300000 }).then(() => true, () => false);
  const frame = ((Date.now() - tap) / 1000).toFixed(1);
  // drivable = the 3D chunk, light map, ride model and backdrop are all in (resource timing; negative = done before the tap)
  const assets = await p.waitForFunction((tp) => {
    const es = performance.getEntriesByType('resource'); const need = [/\/road\/env-night-city\.hdr/, /\/road\/models\//, /\/road\/plates(-hd)?\//];
    if (!need.every((re) => es.some((e) => re.test(e.name) && e.responseEnd > 0))) return null;
    const end = Math.max(...es.filter((e) => /\/road\/|three|scene/.test(e.name)).map((e) => e.responseEnd)); return ((end - tp) / 1000).toFixed(1);
  }, tapPerf, { timeout: 300000, polling: 250 }).then((h) => h.jsonValue(), () => 'n/a');
  const settled = ((Date.now() - tap) / 1000).toFixed(1);
  const r = { title, intro, introAfterTap, questionAfterBeatIt: q, frameAfterBeatIt: okFrame ? frame : 'n/a', roadAssetsDoneAfterBeatIt: assets, observedAt: settled }; out.push(r); console.log(JSON.stringify(r));
  await ctx.close();
}
await b.close();
