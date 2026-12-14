// Regression check: console errors + walk idle shot + a full run with question cards. RIDE=walk|suv|heli. Needs dist-e2e on :8143 (127.0.0.1 only).
import { chromium } from 'playwright';
import fs from 'node:fs';
const BASE = process.env.BASE || 'http://127.0.0.1:8143'; const OUT = process.env.OUT || '/workspace/coin-boost-shots/regress'; fs.mkdirSync(OUT, { recursive: true });
const RIDE = process.env.RIDE || 'walk'; const QN = Number(process.env.QN || 3);
const F = { walk: 1500, suv: 40000000, heli: 20000000000 };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const save = { version: 2, createdAt: Date.now() - 86400000 * 3, profile: { characterId: 'char1', nickname: 'QA', onboarded: true }, fortune: F[RIDE], highestTierSeen: 9, rideFloor: 0, rideRev: 3, tierRev: 2,
  settings: { sound: false, haptics: false, reducedMotion: false, quality: 'auto', theme: 'neon', pushPrompted: true }, road: { cash: 0, garage: {}, runs: 1, bestKm: 0, rarity: {}, ride: RIDE, lastRide: RIDE, maxRide: RIDE } };
const ctx = await b.newContext({ viewport: { width: 412, height: 915 }, deviceScaleFactor: Number(process.env.DSF || 2), serviceWorkers: 'block' });
await ctx.route('**/*', (r) => (/^http:\/\/127\.0\.0\.1/.test(r.request().url()) ? r.continue() : r.abort()));
await ctx.addInitScript((js) => { if (!sessionStorage.getItem('seeded')) { localStorage.clear(); localStorage.setItem('pricelife.save.v1', js); sessionStorage.setItem('seeded', '1'); } }, JSON.stringify(save));
const p = await ctx.newPage(); const errs = [];
p.on('pageerror', (e) => { errs.push('PAGEERR ' + e.message); console.log('PAGEERR', e.message.slice(0, 300)); });
p.on('console', (m) => { if (['error', 'warning'].includes(m.type()) && !/Supabase|net::ERR|Failed to load resource|toNonIndexed/.test(m.text())) { console.log('CONSOLE', m.type(), m.text().slice(0, 300)); } });
await p.goto(`${BASE}/${process.env.QS || ''}`); await p.waitForSelector('[data-testid="btn-play"]', { timeout: 120000 }); await sleep(500); await p.click('[data-testid="btn-play"]');
await p.waitForSelector('[data-testid="map-footer"]', { timeout: 60000 }); await sleep(800);
await p.click('[data-testid="btn-road"]'); await p.waitForFunction(() => window.__roadStats && window.__roadStats().frames > 5, null, { timeout: 120000 }); await sleep(2500);
await p.screenshot({ path: `${OUT}/${RIDE}-idle.png`, timeout: 240000 });
const T0 = Date.now(); await p.click('[data-testid="road-play"]');
for (let q = 1; q <= QN; q++) {
  await p.waitForSelector('[data-testid="road-submit"]', { timeout: 240000 }); await sleep(800);
  if (q === 2 || QN === 1) await p.screenshot({ path: `${OUT}/${RIDE}-question-${q}.png`, timeout: 240000 });
  const hint = (await p.locator('[data-testid="road-hint"]').innerText().catch(() => '')) || '';
  const nums = [...hint.matchAll(/\$?([\d,]+)/g)].map((m) => Number(m[1].replace(/,/g, ''))).filter((n) => n > 0);
  const guess = nums.length >= 2 ? Math.round((nums[0] + nums[1]) / 2) : (nums[0] || 100);
  const st = await p.evaluate(() => window.__roadStats?.()); console.log(RIDE, 'Q', q, 'card visible at', Math.round((Date.now() - T0) / 1000), 's, fps', st?.fps, 'frameMs', st?.frameMs, 'hint', JSON.stringify(hint.slice(0, 40)));
  for (const ch of String(Math.max(1, guess))) await p.click(`[data-testid="road-key-${ch}"]`, { force: true });
  await p.click('[data-testid="road-submit"]', { force: true });
  await p.waitForSelector('[data-testid="road-drive"]', { timeout: 120000 }).then(() => p.click('[data-testid="road-drive"]', { force: true })).catch(() => console.log('no drive button (wrong answer?)'));
  await p.waitForSelector('[data-testid="road-drive-timer"]', { timeout: 30000 }).catch(() => {});
  const t0 = Date.now(); let k = 0, seenActive = false;
  while (Date.now() - t0 < 420000) {
    const c = await p.evaluate(() => { const d = window.__roadDebug; const c = d?.coins?.(); return { ph: d?.phase, a: !!c?.active, t: Math.round(c?.t ?? 0), n: c?.collected, fps: window.__roadStats?.().fps }; });
    if (c.a) seenActive = true; if (k++ % 20 === 0) console.log('  drive', Math.round((Date.now() - t0) / 1000), 's', JSON.stringify(c));
    if (seenActive && !c.a) break; if (c.ph === 'question' || c.ph === 'summary') break; await sleep(500);
  }
  console.log('  drive over after', Math.round((Date.now() - t0) / 1000), 's (wall)');
  await sleep(1500);
}
console.log('errors', errs.length);
await b.close();
