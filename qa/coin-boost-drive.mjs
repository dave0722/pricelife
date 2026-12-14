// Boost-coin drive QA at 412x915 on a preview+e2e build (127.0.0.1 only; Supabase calls are aborted). FORCE=1 -> ?boostcoin=1.
// Shots: boost-coin.png (coin ahead), 2x-time.png (after pickup), coin-spread.png (normal drive, coins zig-zag). Logs the drive length + coins.
import { chromium } from 'playwright';
import fs from 'node:fs';
const BASE = process.env.BASE || 'http://127.0.0.1:8143';
const OUT = process.env.OUT || '/workspace/coin-boost-shots';
const RIDE = process.env.RIDE || 'suv';
const FORCE = process.env.FORCE === '1';
fs.mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const click = (p, sel) => p.click(sel, { force: true, timeout: 15000 });
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const ctx = await b.newContext({ viewport: { width: 412, height: 915 }, deviceScaleFactor: 2, serviceWorkers: 'block' });
await ctx.route('**/*', (r) => (/^http:\/\/127\.0\.0\.1/.test(r.request().url()) ? r.continue() : r.abort()));
const p = await ctx.newPage(); p.on('pageerror', (e) => console.log('PAGEERR', e.message));
const NORENDER = process.env.NORENDER === '1'; // headless SwiftShader runs ~1 fps, so the drive's wall-clock failsafe ends it early: NORENDER=1 skips the GPU draw (game logic only)
await p.goto(`${BASE}/?ride=${RIDE}${FORCE ? '&boostcoin=1' : ''}${NORENDER ? '&perf=1' : ''}`, { waitUntil: 'domcontentloaded' });
await p.waitForSelector('[data-testid="road-submit"]', { timeout: 180000 });
if (NORENDER) await p.waitForFunction(() => window.__roadPerf?.renderer, null, { timeout: 120000 }).then(() => p.evaluate(() => { window.__roadPerf.renderer.render = function () {}; }));
const hint = (await p.locator('[data-testid="road-hint"]').innerText().catch(() => '')) || '';
const nums = [...hint.matchAll(/\$?([\d,]+)/g)].map((m) => Number(m[1].replace(/,/g, ''))).filter((n) => n > 0);
const exact = await p.evaluate(() => window.__roadDebug?.price ?? null); // E2E: answer near the real price so the coin drive always runs
const guess = exact ? Math.round(exact) : nums.length >= 2 ? Math.round((nums[0] + nums[1]) / 2) : (nums[0] || 100);
for (const ch of String(Math.max(1, guess))) await click(p, `[data-testid="road-key-${ch}"]`);
await click(p, '[data-testid="road-submit"]');
await p.waitForSelector('[data-testid="road-drive"]', { timeout: 180000 }); await click(p, '[data-testid="road-drive"]');
await p.waitForSelector('[data-testid="road-drive-timer"]', { timeout: 120000 });
const t0 = Date.now(); let shotBoost = false, shot2x = false, shotSpread = false, last = null, taken = 0;
while (Date.now() - t0 < 420000) {
  const st = await p.evaluate(() => { const d = window.__roadDebug; const c = d?.coins?.(); return c ? { ...c } : null; });
  if (!st || !st.active) { if (last) break; await sleep(100); continue; }
  last = st;
  const ahead = (st.coins || []).filter((c) => c[0] > 1).sort((a, c) => a[0] - c[0]);
  const bc = ahead.find((c) => c[3]); const tgt = bc && bc[0] < 140 ? bc : ahead[0];
  if (tgt) await p.evaluate((x) => window.__roadDebug.steer(Math.max(-1, Math.min(1, x / 3.2))), tgt[1]);
  if (tgt && tgt[2] != null && st.rideY != null) await p.evaluate((dy) => window.__roadDebug.scene().setClimb(Math.max(-1, Math.min(1, dy / 5))), tgt[2] - st.rideY);
  if (!FORCE && !shotSpread && st.t > Number(process.env.SHOT_T || 3200)) { shotSpread = true; await p.screenshot({ path: `${OUT}/coin-spread-${RIDE}.png`, timeout: 240000 }); console.log('spread shot', JSON.stringify(st.coins)); }
  if (FORCE && bc && bc[0] < 24 && !shotBoost) { shotBoost = true; await p.evaluate(() => window.__roadDebug.scene().setCoinPaused(true)); await sleep(300); await p.screenshot({ path: `${OUT}/boost-coin-${RIDE}.png`, timeout: 240000 }); console.log('boost shot', JSON.stringify(bc), 't', st.t); await p.evaluate(() => window.__roadDebug.scene().setCoinPaused(false)); }
  if (FORCE && st.boosted && !taken) taken = st.t;
  if (FORCE && st.boosted && !shot2x && st.t > taken + 900) { shot2x = true; await p.screenshot({ path: `${OUT}/2x-time-${RIDE}.png`, timeout: 240000 }); console.log('2x shot t', st.t, 'phaseMs', st.phaseMs); }
  await sleep(60);
}
console.log('last', JSON.stringify({ t: last?.t, phaseMs: last?.phaseMs, collected: last?.collected, cash: last?.cash, boosted: last?.boosted, hasBoost: last?.hasBoost, takenAt: taken }));
// the next question must follow the longer drive
await p.waitForSelector('[data-testid="road-submit"]', { timeout: 60000 }).then(() => console.log('next question reached, after', Date.now() - t0, 'ms')).catch(() => console.log('NO next question'));
await b.close();
