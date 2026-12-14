// per ride: meshes before / after the static merge and draw calls of the ride layer (main + shadow) on High
import { chromium } from 'playwright';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const RIDES = (process.env.RIDES || 'limo,sports,suv,muscle,egt,gwagon,bike,sportbike,skate,jet,propplane,fighter,heli').split(',');
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const ctx = await b.newContext({ viewport: { width: 300, height: 600 }, serviceWorkers: 'block' });
await ctx.route('**/*', (r) => (/^http:\/\/(127\.0\.0\.1|localhost)/.test(r.request().url()) ? r.continue() : r.abort()));
const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => { if (/merge|rig|warn/i.test(m.text())) errs.push(m.text().slice(0, 160)); });
await p.goto(`http://127.0.0.1:${process.env.PORT}/?ride=suv&perf=1&roadtier=high`, { waitUntil: 'domcontentloaded' });
await p.waitForSelector('[data-testid="road-submit"]', { timeout: 240000 });
await p.waitForFunction(() => window.__roadPerf && window.__roadDebug?.scene?.(), null, { timeout: 60000 });
for (const r of RIDES) {
  const o = await p.evaluate(async (r) => { const s = window.__roadDebug.scene(); await s.setVehicle(r, {}); await new Promise((z) => setTimeout(z, 600));
    const R = window.__roadPerf.renderer; const m = window.__roadPerf.model(); return { ride: r, merge: s.mergeStats?.() ?? null, meshes: m.meshes, materials: m.materials, tris: m.tris, casters: m.casters }; }, r);
  console.log(JSON.stringify(o));
}
console.log('errors', JSON.stringify(errs.slice(0, 8)));
await b.close();
