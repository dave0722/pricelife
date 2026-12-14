import { chromium } from 'playwright';
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const ctx = await b.newContext({ viewport: { width: 300, height: 600 }, serviceWorkers: 'block' });
await ctx.route('**/*', (r) => (/^http:\/\/127\.0\.0\.1/.test(r.request().url()) ? r.continue() : r.abort()));
const p = await ctx.newPage();
await p.goto(`http://127.0.0.1:${process.env.PORT||8151}/?ride=${process.env.RIDE||'skate'}&perf=1&roadtier=${process.env.TIER||'low'}`, { waitUntil: 'domcontentloaded' });
await p.waitForSelector('[data-testid="road-submit"]', { timeout: 240000 });
await new Promise((r) => setTimeout(r, 4000));
const res = await p.evaluate(async () => {
  const R = window.__roadPerf.renderer; const orig = R.render.bind(R); const log = [];
  R.render = (sc, cam) => { const c0 = R.info.render.calls, t0 = R.info.render.triangles, s0 = performance.now(); orig(sc, cam); log.push({ scene: sc.type + ':' + (sc.children.length), layers: cam.layers.mask, rt: !!R.getRenderTarget(), calls: R.info.render.calls - c0, tris: R.info.render.triangles - t0, ms: +(performance.now() - s0).toFixed(1), shadow: R.shadowMap.enabled && R.shadowMap.needsUpdate }); };
  await new Promise((r) => setTimeout(r, 2500)); R.render = orig; return log.slice(-8);
});
for (const r of res) console.log(JSON.stringify(r));
await b.close();
