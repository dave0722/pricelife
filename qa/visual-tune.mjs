// QA: one sports page at dpr 1, post pinned on; shoots several bloom / look configs from the same frame (frame-stepped)
import { chromium } from 'playwright';
import fs from 'node:fs';
const BASE = process.env.BASE; const OUT = process.env.OUT; fs.mkdirSync(OUT, { recursive: true });
const CFG = JSON.parse(process.env.CFG);
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, serviceWorkers: 'block' });
await ctx.route('**/*', (r) => (/^http:\/\/127\.0\.0\.1/.test(r.request().url()) ? r.continue() : r.abort()));
await ctx.addInitScript(() => { globalThis.__roadFx = 'high'; });
const p = await ctx.newPage(); p.on('pageerror', (e) => console.log('PAGEERR', e.message));
await p.goto(`${BASE}/?ride=${process.env.RIDE || 'sports'}`, { waitUntil: 'domcontentloaded' });
await p.waitForFunction(() => window.__roadStats && window.__roadStats().frames > 3 && globalThis.__roadPost, null, { timeout: 180000 });
await p.evaluate(() => { const c = document.querySelector('canvas'); document.querySelectorAll('body *').forEach((el) => { if (!el.contains(c)) el.style.visibility = 'hidden'; }); });
await p.waitForTimeout(1500);
await p.evaluate(() => { globalThis.__roadHold = true; globalThis.__roadSteps = 0; globalThis.__roadStepDt = 1 / 60; });
for (const [name, c] of Object.entries(CFG)) {
  await p.evaluate((c) => { const P = globalThis.__roadPost; if (c.fx) globalThis.__roadFx = c.fx; for (const k of ['strength', 'radius', 'threshold']) if (c[k] != null) P.bloom[k] = c[k]; if (c.st) { P.grade.material.uniforms.shadowTint.value.set(...c.st); P.grade.material.uniforms.hiTint.value.set(...c.ht); } for (const k of ['exposure', 'contrast', 'saturation', 'vignette', 'decodeIn']) if (c[k] != null) P.grade.material.uniforms[k].value = c[k]; globalThis.__roadSteps = 1; }, c);
  await p.waitForFunction(() => globalThis.__roadSteps === 0, null, { timeout: 60000 });
  await p.screenshot({ path: `${OUT}/${name}.png`, timeout: 240000 }); console.log('shot', name);
}
await b.close();
