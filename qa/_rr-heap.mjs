import { chromium } from 'playwright';
const SECS = Number(process.env.SECS || 240);
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-precise-memory-info', '--js-flags=--expose-gc'] });
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
await ctx.route('**/*', (r) => (/^http:\/\/127\.0\.0\.1/.test(r.request().url()) ? r.continue() : r.abort()));
const p = await ctx.newPage(); const ev = (f, a) => p.evaluate(f, a); const has = async (s) => { try { return !!(await p.$(s)); } catch { return false; } };
const errs = []; p.on('pageerror', (e) => errs.push(String(e).slice(0, 160)));
await p.goto('http://127.0.0.1:8178/play.html?runner=1&roadtier=low&perf=1', { waitUntil: 'commit', timeout: 120000 });
for (let i = 0; i < 180 && !(await has('[data-testid="rr-runner"]')); i++) await p.waitForTimeout(1000);
await p.waitForTimeout(8000);
console.log('gc available', await ev(() => typeof window.gc), 'perf', await ev(() => !!window.__roadPerf));
await ev(() => { const S = window.__rrRunner(); S.qa.manual(true); S.invuln = 1e9; S.R.lives = 99; });
const sample = async (label) => {
  await ev(() => { window.__rrRunner().qa.manual(false); }); await p.waitForTimeout(1500);
  await ev(() => { window.__rrRunner().qa.manual(true); });
  const s = await ev(() => { window.gc(); window.gc(); const S = window.__rrRunner(); const i = window.__roadPerf.renderer.info; return { heap: +(performance.memory.usedJSHeapSize / 1048576).toFixed(2), geo: i.memory.geometries, tex: i.memory.textures, prog: i.programs?.length ?? 0, state: S.R.state, ride: S.ride, answered: S.R.answered, items: S.items.length, live: S.items.filter((l) => l.alive).length, pooled: Object.values(S.pool).reduce((a, v) => a + v.length, 0), nodes: (() => { let n = 0; window.__roadPerf.scene.traverse(() => n++); return n; })() }; });
  s.label = label; console.log(JSON.stringify(s)); return s;
};
const rows = [await sample('t=0')];
let t = 0, qi = 0, rides = 0, nextRide = 25, rideSeq = ['sports', 'walk', 'heli', 'walk']; const STEP = 15;
while (t < SECS) {
  let left = STEP;
  while (left > 0) {
    const chunk = Math.min(left, 1.0);
    await ev((c) => { const S = window.__rrRunner(); for (let i = 0; i < Math.round(c / (1 / 30)); i++) { if (S.R.state === 'question') break; const Q = S.items.find((l) => l.alive && l.kind === 'qmark'); if (Q) S.lane = Q.lane; else if (S.ride !== 'walk' || Math.random() < 0.02) {} S.qa.step(1, 1 / 30); } }, chunk);
    left -= chunk;
    if (await has('[data-testid="rr-run-question"]')) { await p.click('[data-testid="rr-run-opt-' + (qi++ % 4) + '"]').catch(() => {}); await p.waitForTimeout(2200); await ev(() => { const S = window.__rrRunner(); for (let i = 0; i < 30; i++) S.qa.step(1, 1 / 30); }); }
    const st = await ev(() => window.__rrRunner().R.state); if (st === 'done' || st === 'over') { left = 0; }
  }
  t += STEP;
  if (t >= nextRide) { const r = rideSeq[rides++ % rideSeq.length]; await ev((r) => window.__rrRunner().qa.setRide(r), r); await p.waitForTimeout(2500); await ev(() => { const S = window.__rrRunner(); S.invuln = 1e9; S.rideLeft = S.ride === 'walk' ? 0 : 1e9; for (let i = 0; i < 30; i++) S.qa.step(1, 1 / 30); }); nextRide += 25; }
  rows.push(await sample('t=' + t));
  const st = await ev(() => window.__rrRunner().R.state); if (st === 'done' || st === 'over') { console.log('round ended', st); break; }
}
console.log('rides', rides, 'answers', qi, 'errors', JSON.stringify(errs.slice(0, 3)));
await b.close();
