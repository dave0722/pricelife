// rr-gfx: asphalt/exposure/lighting hot-swap experiment (FORCE Downtown, 412x915). VARS = comma list of names
import { chromium } from 'playwright';
const PORT = process.env.PORT || 8179; const DIR = process.env.DIR || '/workspace/rr-runner/shots/gfx5/';
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const ctx = await b.newContext({ viewport: { width: 412, height: 915 }, serviceWorkers: 'block' });
await ctx.route('**/*', (r) => (/^http:\/\/127\.0\.0\.1/.test(r.request().url()) ? r.continue() : r.abort()));
await ctx.addInitScript(() => { window.__dtForce = true; });
const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(String(e).slice(0, 200)));
await p.goto('http://127.0.0.1:' + PORT + '/play.html?runner=1&roadtier=medium', { waitUntil: 'commit', timeout: 120000 });
await p.waitForFunction(() => window.__rrFirstTick != null, null, { timeout: 300000 });
await p.evaluate(() => { const S = window.__rrRunner(); S.invuln = 1e9; S.nextOb = S.nextCoin = S.nextPow = S.nextRide = 1e12; S.R.nextQAt = 1e9; });
for (let i = 0; i < 120; i++) { if (await p.evaluate(() => window.__downtown?.isReady?.())) break; await p.waitForTimeout(1000); }
await p.waitForTimeout(12000);
await p.evaluate(() => window.__rrRunner().qa.manual(true));
const V = JSON.parse(process.env.VARS || '{"base":{}}');
for (const [name, o] of Object.entries(V)) {
  const info = await p.evaluate((o) => { const d = window.__roadDbg(); const s = d.scene, R = d.renderer; window.__orig ??= { expo: R.toneMappingExposure, rim: d.runRim.intensity, fill: d.runFill.intensity, envI: s.environmentIntensity, fog: s.fog?.color.getHex() };
    const og = window.__orig; R.toneMappingExposure = og.expo * (o.expo ?? 1); d.runRim.intensity = og.rim * (o.rim ?? 1); d.runFill.intensity = og.fill * (o.fill ?? 1); s.environmentIntensity = o.env ?? og.envI;
    let road = null; s.traverse((n) => { if (n.isInstancedMesh && n.material?.name === 'dtRoad' && !road) road = n; });
    if (road) { window.__roadOrig ??= { c: road.material.color.getHex(), e: road.material.envMapIntensity, r: road.material.roughness }; road.material.color.setHex(o.color ?? window.__roadOrig.c); road.material.envMapIntensity = o.menv ?? window.__roadOrig.e; road.material.roughness = o.rough ?? window.__roadOrig.r; }
    return { expo: R.toneMappingExposure, rim: d.runRim.intensity, fill: d.runFill.intensity, env: s.environmentIntensity, hemi: s.children.filter((c) => c.isHemisphereLight).map((c) => c.intensity), road: !!road }; }, o);
  await p.evaluate(() => window.__rrRunner().qa.step(2, 1 / 60)); await p.waitForTimeout(500);
  await p.screenshot({ path: DIR + 'asph-' + name + '.png', timeout: 120000 }); console.log(name, JSON.stringify(info));
}
console.log(errs); await b.close();
