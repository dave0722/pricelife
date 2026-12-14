// QA: a coin-pickup sequence on a local E2E+PREVIEW build (?ride=, no save, no outbound requests, SW blocked), post pinned by FX
import { chromium } from 'playwright';
import fs from 'node:fs';
const BASE = process.env.BASE; const OUT = process.env.OUT; const TAG = process.env.TAG || ''; fs.mkdirSync(OUT, { recursive: true });
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: +(process.env.DPR || 1.5), serviceWorkers: 'block' });
await ctx.route('**/*', (r) => (/^http:\/\/127\.0\.0\.1/.test(r.request().url()) ? r.continue() : r.abort()));
if (process.env.FX) await ctx.addInitScript((fx) => { globalThis.__roadFx = fx; }, process.env.FX);
const p = await ctx.newPage(); p.on('pageerror', (e) => console.log('PAGEERR', e.message));
await p.goto(`${BASE}/?ride=${process.env.RIDE || 'sports'}`, { waitUntil: 'domcontentloaded' });
await p.waitForFunction(() => window.__roadStats && window.__roadStats().frames > 3 && window.__roadDebug?.scene?.(), null, { timeout: 180000 });
const play = await p.$('[data-testid="road-play"]'); if (play) { await play.click(); await p.waitForSelector('[data-testid="road-submit"]', { timeout: 120000 }).catch(() => console.log('no submit')); }
await p.evaluate(() => { const c = document.querySelector('canvas'); document.querySelectorAll('body *').forEach((el) => { if (!el.contains(c)) el.style.visibility = 'hidden'; }); });
await p.waitForTimeout(1000);
const SP = +(process.env.SPEED || 49.6);
await p.evaluate((sp) => { globalThis.__roadHold = true; globalThis.__roadSteps = 0; globalThis.__roadStepDt = 1 / 30; const s = window.__roadDebug.scene(); s.setView('chase'); s.setSpeed(sp); s.startCoinPhase({ spacing: 21.3, value: 1, speedMps: sp }); }, SP);
const step = async (n) => { for (let i = 0; i < n; i++) { await p.evaluate((sp) => { const s = window.__roadDebug.scene(); s.setView('chase'); s.setSpeed(sp); globalThis.__roadSteps = 1; }, SP); await p.waitForFunction(() => globalThis.__roadSteps === 0, null, { timeout: 60000 }); } };
await p.evaluate((sp) => { const s = window.__roadDebug.scene(); s.setView('chase'); s.setSpeed(sp); }, SP);
for (const f of (process.env.FRAMES || '30,36,42').split(',').map(Number)) {
  const done = await p.evaluate(() => 0); await step(f - (globalThis.__last || 0)); globalThis.__last = f;
  const cp = await p.evaluate(() => window.__roadDebug.scene().coinPhase());
  console.log(f, JSON.stringify(cp).slice(0, 160));
  await p.screenshot({ path: `${OUT}/${TAG}coin-${f}.png`, timeout: 240000 });
}
await b.close();
