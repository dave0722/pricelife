// QA: low-altitude flight stills on a local E2E+PREVIEW build (?ride=, no save, no outbound requests, SW blocked).
// env BASE, OUT, RIDES (heli,jet,rocket), CLIMB (frames of full climb for the climb shot), FRAMES (coin-phase frames to shoot)
import { chromium } from 'playwright';
import fs from 'node:fs';
const BASE = process.env.BASE; const OUT = process.env.OUT; fs.mkdirSync(OUT, { recursive: true });
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
for (const ride of (process.env.RIDES || 'heli,jet,rocket').split(',')) {
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: +(process.env.DPR || 1.5), serviceWorkers: 'block' });
  await ctx.route('**/*', (r) => (/^http:\/\/127\.0\.0\.1/.test(r.request().url()) ? r.continue() : r.abort()));
  // SEED: a fixed coin layout (QA only: Math.random replaced by a seeded generator in this page)
  if (process.env.SEED) await ctx.addInitScript((seed) => { let a = seed >>> 0; Math.random = () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }, +process.env.SEED);
  await ctx.addInitScript((tier) => { globalThis.__roadQA = true; if (tier) globalThis.__roadTier = tier; }, process.env.TIER || '');
  const p = await ctx.newPage(); p.on('pageerror', (e) => console.log('PAGEERR', e.message));
  await p.goto(`${BASE}/?ride=${ride}${process.env.TIER ? `&roadtier=${process.env.TIER}` : ''}`, { waitUntil: 'domcontentloaded' });
  await p.waitForFunction(() => window.__roadStats && window.__roadStats().frames > 3 && window.__roadDebug?.scene?.(), null, { timeout: 180000 });
  const play = await p.$('[data-testid="road-play"]'); if (play) { await play.click(); await p.waitForSelector('[data-testid="road-submit"]', { timeout: 120000 }).catch(() => console.log('no submit')); }
  await p.evaluate(() => { const c = document.querySelector('canvas'); document.querySelectorAll('body *').forEach((el) => { if (!el.contains(c)) el.style.visibility = 'hidden'; }); });
  await p.waitForTimeout(800);
  const SP = +(process.env.SPEED || 84), AP = SP * 1.2;
  await p.evaluate((sp) => { const s = window.__roadDebug.scene(); s.setView('chase'); s.setSpeed(sp); }, SP);
  await p.waitForFunction(() => window.__roadDebug.scene().agl?.() != null, null, { timeout: 120000 }).catch(() => console.log('no low flight yet'));
  await p.evaluate(([sp, ap]) => { globalThis.__roadHold = true; globalThis.__roadSteps = 0; globalThis.__roadStepDt = 1 / 30; const s = window.__roadDebug.scene(); s.setView('chase'); s.setSpeed(sp); s.setRush?.(1.2); s.startCoinPhase({ spacing: ap * 0.375, value: 1, speedMps: ap }); }, [SP, AP]);
  const step = async (n) => { for (let i = 0; i < n; i++) { await p.evaluate((sp) => { const s = window.__roadDebug.scene(); s.setView('chase'); s.setSpeed(sp); globalThis.__roadSteps = 1; }, SP); await p.waitForFunction(() => globalThis.__roadSteps === 0, null, { timeout: 60000 }); } };
  let at = 0;
  for (const f of (process.env.FRAMES || '24').split(',').map(Number)) {
    await step(f - at); at = f;
    const info = await p.evaluate(() => { const s = window.__roadDebug.scene(); const cp = s.coinPhase(); return { agl: s.agl?.(), stats: s.stats().alt, coins: cp?.coins, got: cp?.collected }; });
    console.log(ride, f, JSON.stringify(info));
    await p.screenshot({ path: `${OUT}/${ride}-default-${f}.png`, timeout: 240000 });
    if (process.env.SIDE) { await p.evaluate((c) => { globalThis.__roadCam = c.split(',').map(Number); }, process.env.SIDE); await step(1);
      await p.screenshot({ path: `${OUT}/${ride}-side-${f}.png`, timeout: 240000 }); await p.evaluate(() => { delete globalThis.__roadCam; }); }
  }
  if (+(process.env.CLIMB || 0) > 0) {
    await p.evaluate(() => window.__roadDebug.scene().setClimb(1));
    await step(+process.env.CLIMB);
    const info = await p.evaluate(() => window.__roadDebug.scene().agl?.());
    console.log(ride, 'climb', info);
    await p.screenshot({ path: `${OUT}/${ride}-climb.png`, timeout: 240000 });
  }
  await ctx.close();
}
await b.close();
