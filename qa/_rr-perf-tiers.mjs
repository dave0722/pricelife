// per-tier fps / frame time / heap / load in Downtown (headless SwiftShader: NOT a phone)
import { chromium } from 'playwright';
const PORT = process.env.PORT || 8184; const TIERS = (process.env.TIERS || 'low,medium,high').split(',');
const res = {};
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-precise-memory-info'] });
for (const t of TIERS) {
  const ctx = await b.newContext({ viewport: { width: 412, height: 915 }, deviceScaleFactor: 2, serviceWorkers: 'block' });
  await ctx.addInitScript(() => { window.__dtForce = true; window.__roadQA = true; });
  const p = await ctx.newPage(); const errs = []; p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text().slice(0, 160)); }); p.on('requestfailed', (r) => errs.push('FAIL ' + r.url().slice(-80)));
  const t0 = Date.now();
  await p.goto('http://127.0.0.1:' + PORT + '/play.html?runner=1&roadtier=' + t, { waitUntil: 'commit', timeout: 120000 });
  await p.waitForFunction(() => window.__rrFirstTick != null, null, { timeout: 400000, polling: 1000 }).catch(() => {});
  const runOnMs = Date.now() - t0;
  await p.waitForFunction(() => window.__rrDtLoadedAt != null, null, { timeout: 300000, polling: 1000 }).catch(() => {});
  await p.waitForTimeout(15000);
  const s = [];
  for (let i = 0; i < 3; i++) { s.push(await p.evaluate(() => ({ st: window.__roadStats?.(), heap: performance.memory?.usedJSHeapSize, dt: window.__roadDebug?.scene?.()?.downtown?.() ?? null }))); await p.waitForTimeout(4000); }
  const gl = await p.evaluate(() => { const r = window.__roadDbg?.()?.renderer; return r ? { geometries: r.info.memory.geometries, textures: r.info.memory.textures, calls: r.info.render.calls, tris: r.info.render.triangles } : null; });
  res[t] = { runOnMs, fps: s.map((x) => x.st?.fps), frameMs: s.map((x) => x.st?.frameMs), dpr: s[0]?.st?.dpr, heapMB: s.map((x) => Math.round((x.heap || 0) / 1e6)), gl, errs: errs.slice(0, 6) };
  console.log(t, JSON.stringify(res[t]));
  await ctx.close();
}
await b.close();
