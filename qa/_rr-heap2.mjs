import { chromium } from 'playwright';
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-precise-memory-info', '--js-flags=--expose-gc'] });
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
await ctx.route('**/*', (r) => (/^http:\/\/127\.0\.0\.1/.test(r.request().url()) ? r.continue() : r.abort()));
const p = await ctx.newPage(); const ev = (f, a) => p.evaluate(f, a); const has = async (s) => { try { return !!(await p.$(s)); } catch { return false; } };
await p.goto('http://127.0.0.1:8178/play.html?runner=1&roadtier=low&perf=1', { waitUntil: 'commit', timeout: 120000 });
for (let i = 0; i < 180 && !(await has('[data-testid="rr-runner"]')); i++) await p.waitForTimeout(1000);
await p.waitForTimeout(8000);
const snap = async (label) => { await p.waitForTimeout(1200); const s = await ev(() => { window.gc(); window.gc(); const S = window.__rrRunner(); const i = window.__roadPerf.renderer.info; const sc = window.__roadPerf.scene;
  // geometry uuids currently referenced by the scene graph
  const live = new Set(); sc.traverse((o) => { if (o.geometry) live.add(o.geometry.uuid); });
  return { heap: +(performance.memory.usedJSHeapSize / 1048576).toFixed(2), geo: i.memory.geometries, tex: i.memory.textures, ride: S.ride, q: S.R.state, answered: S.R.answered, qOut: S.R.qOut, nextQ: +S.R.nextQAt.toFixed(1), active: +S.R.active.toFixed(1), marks: S.items.filter((l) => l.kind === 'qmark').length }; }); s.label = label; console.log(JSON.stringify(s)); };
await snap('start');
// repeated ride switches only
for (let k = 0; k < 8; k++) { const r = ['sports', 'walk', 'heli', 'walk'][k % 4]; await ev((r) => { const S = window.__rrRunner(); S.qa.setRide(r); S.rideLeft = 1e9; S.invuln = 1e9; }, r); await p.waitForTimeout(5000); await snap('switch ' + (k + 1) + ' ' + r); }
// questions: let them come, steer into the mark
await ev(() => { const S = window.__rrRunner(); S.qa.setRide('walk'); S.invuln = 1e9; }); await p.waitForTimeout(4000);
for (let k = 0; k < 40; k++) { await ev(() => { const S = window.__rrRunner(); const Q = S.items.find((l) => l.alive && l.kind === 'qmark'); if (Q) S.lane = Q.lane; });
  if (await has('[data-testid="rr-run-question"]')) { await p.click('[data-testid="rr-run-opt-0"]').catch(() => {}); await p.waitForTimeout(2500); }
  await p.waitForTimeout(1500); if (k % 5 === 4) await snap('q ' + k); }
await b.close();
