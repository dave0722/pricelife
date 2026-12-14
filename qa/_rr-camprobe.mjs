import { chromium } from 'playwright';
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
if (process.env.FORCE) await ctx.addInitScript(() => { window.__dtForce = true; });
if (process.env.CAM) await ctx.addInitScript((c) => { window.__runCam = c; }, JSON.parse(process.env.CAM));
const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(String(e).slice(0, 300)));
await p.goto('http://127.0.0.1:' + (process.env.PORT || 8179) + '/play.html?runner=1&roadtier=medium', { waitUntil: 'commit', timeout: 120000 });
for (let i = 0; i < 200 && !(await p.$('[data-testid="rr-runner"]')); i++) await p.waitForTimeout(1000);
await p.evaluate(() => { const S = window.__rrRunner(); S.invuln = 1e9; S.nextOb = S.nextCoin = S.nextPow = S.nextRide = 1e12; S.R.nextQAt = 1e9; });
await p.waitForTimeout(8000);
if (process.env.SNAP) { await p.evaluate(() => { window.__rrRunner().qa.manual(true); window.__roadDbg().snapCam(); window.__rrRunner().qa.step(2, 1/60); }); }
const st = await p.evaluate(() => { const S = window.__rrRunner(); let pr = null; try { pr = S.qa.probe(); } catch (e) { pr = String(e); } const d1 = window.__rrRunner().D; return { rc: window.__runCam, v: S.v, Dabs: S.D, D0: S.D0, frozen: S.paused, qP: S.qPaused, pend: !!S.pending, g: S.g?.run ? 'run' : String(S.g?.run), ride: S.ride, x: S.x, lane: S.lane, D: S.D - S.D0, runCam: window.__runCam ?? null, probe: pr }; });
console.log(JSON.stringify(st).slice(0, 1500), errs);
await p.screenshot({ path: '/workspace/rr-runner/shots/gfx3/probe-' + (process.env.FORCE ? 'dt' : 'plain') + '-' + (process.env.PORT || 8179) + '.png' });
await b.close();
