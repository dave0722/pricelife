// Rapid-steer frame-time check (preview+e2e build on :8143, 127.0.0.1 only). THROTTLE=4 applies CDP CPU throttling. RIDE=suv|heli.
// Swipes the steer pad end to end every ~120 ms for SECS seconds during a drive and reports rAF frame-delta stats + the scene's own per-frame work (frameMs).
import { chromium } from 'playwright';
const BASE = process.env.BASE || 'http://127.0.0.1:8143'; const RIDE = process.env.RIDE || 'suv'; const THROTTLE = Number(process.env.THROTTLE || 1); const SECS = Number(process.env.SECS || 8);
const F = { walk: 1500, suv: 40000000, heli: 20000000000 }; const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const save = { version: 2, createdAt: Date.now() - 86400000 * 3, profile: { characterId: 'char1', nickname: 'QA', onboarded: true }, fortune: F[RIDE], highestTierSeen: 9, rideFloor: 0, rideRev: 3, tierRev: 2, settings: { sound: false, haptics: false, reducedMotion: false, quality: 'auto', theme: 'neon', pushPrompted: true }, road: { cash: 0, garage: {}, runs: 1, bestKm: 0, rarity: {}, ride: RIDE, lastRide: RIDE, maxRide: RIDE } };
const ctx = await b.newContext({ viewport: { width: 412, height: 915 }, deviceScaleFactor: 1, serviceWorkers: 'block', hasTouch: false });
await ctx.route('**/*', (r) => (/^http:\/\/127\.0\.0\.1/.test(r.request().url()) ? r.continue() : r.abort()));
await ctx.addInitScript((js) => { if (!sessionStorage.getItem('seeded')) { localStorage.clear(); localStorage.setItem('pricelife.save.v1', js); sessionStorage.setItem('seeded', '1'); } }, JSON.stringify(save));
const p = await ctx.newPage(); p.on('pageerror', (e) => console.log('PAGEERR', e.message.slice(0, 200)));
await p.goto(`${BASE}/`); await p.waitForSelector('[data-testid="btn-play"]', { timeout: 120000 }); await sleep(500); await p.click('[data-testid="btn-play"]');
await p.waitForSelector('[data-testid="map-footer"]', { timeout: 60000 }); await sleep(800);
await p.click('[data-testid="btn-road"]'); await p.waitForFunction(() => window.__roadStats && window.__roadStats().frames > 5, null, { timeout: 120000 }); await sleep(1500);
await p.click('[data-testid="road-play"]'); await p.waitForSelector('[data-testid="road-submit"]', { timeout: 120000 }); await sleep(500);
const hint = (await p.locator('[data-testid="road-hint"]').innerText().catch(() => '')) || ''; const nums = [...hint.matchAll(/\$?([\d,]+)/g)].map((m) => Number(m[1].replace(/,/g, ''))).filter((n) => n > 0);
for (const ch of String(Math.max(1, nums.length >= 2 ? Math.round((nums[0] + nums[1]) / 2) : nums[0] || 10))) await p.click(`[data-testid="road-key-${ch}"]`, { force: true });
await p.click('[data-testid="road-submit"]', { force: true }); await p.waitForSelector('[data-testid="road-drive"]', { timeout: 120000 }); await p.click('[data-testid="road-drive"]', { force: true });
await p.waitForSelector('[data-testid="road-steer"]', { timeout: 60000 });
const client = await ctx.newCDPSession(p); if (THROTTLE > 1) await client.send('Emulation.setCPUThrottlingRate', { rate: THROTTLE });
await p.evaluate(() => { const d = []; let last = performance.now(); const f = (n) => { d.push(n - last); last = n; window.__ft = d; requestAnimationFrame(f); }; requestAnimationFrame(f); });
const box = await p.locator('[data-testid="road-steer"]').boundingBox(); const y = box.y + box.height * 0.5; const t0 = Date.now(); let swipes = 0;
while (Date.now() - t0 < SECS * 1000) {
  const l = swipes % 2 ? box.x + box.width - 4 : box.x + 4, r = swipes % 2 ? box.x + 4 : box.x + box.width - 4;
  await p.mouse.move(l, y); await p.mouse.down(); for (let i = 1; i <= 4; i++) { await p.mouse.move(l + ((r - l) * i) / 4, y - (RIDE === 'heli' ? i * 20 : 0)); await sleep(25); } await p.mouse.up(); swipes++; await sleep(60);
}
const st = await p.evaluate(() => ({ ft: window.__ft.slice(5), s: window.__roadStats?.() })); const a = st.ft.slice().sort((x, y2) => x - y2); const q = (f) => a[Math.min(a.length - 1, Math.floor(a.length * f))];
console.log(JSON.stringify({ ride: RIDE, throttle: THROTTLE, swipes, frames: a.length, p50: +q(0.5).toFixed(1), p95: +q(0.95).toFixed(1), p99: +q(0.99).toFixed(1), max: +a[a.length - 1].toFixed(1), over100ms: a.filter((x) => x > 100).length, over200ms: a.filter((x) => x > 200).length, sceneFps: st.s?.fps, sceneWorkMs: st.s?.frameMs, dpr: st.s?.dpr }));
await b.close();
