import { chromium } from 'playwright';
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-precise-memory-info', '--js-flags=--expose-gc'] });
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
await ctx.route('**/*', (r) => (/^http:\/\/127\.0\.0\.1/.test(r.request().url()) ? r.continue() : r.abort()));
const p = await ctx.newPage(); const ev = (f, a) => p.evaluate(f, a); const has = async (s) => { try { return !!(await p.$(s)); } catch { return false; } };
await p.goto('http://127.0.0.1:8178/play.html?runner=1&roadtier=low&perf=1', { waitUntil: 'commit', timeout: 120000 });
for (let i = 0; i < 180 && !(await has('[data-testid="rr-runner"]')); i++) await p.waitForTimeout(1000);
await p.waitForTimeout(8000);
await ev(() => { window.__seen = new Map(); window.__orph = []; });
const snap = async (label) => { await p.waitForTimeout(1200); const s = await ev(() => { window.gc(); window.gc(); const i = window.__roadPerf.renderer.info; const sc = window.__roadPerf.scene;
  const live = new Map(); sc.traverse((o) => { if (o.geometry) live.set(o.geometry.uuid, o.name || o.type); if (o.skeleton?.boneTexture) live.set('bone:' + o.skeleton.boneTexture.uuid, 'boneTex'); });
  for (const [u, n] of live) if (!window.__seen.has(u)) window.__seen.set(u, n);
  const gone = {}; for (const [u, n] of window.__seen) if (!live.has(u)) { const k = n.startsWith('merged:') ? n : n; gone[k] = (gone[k] || 0) + 1; }
  return { geo: i.memory.geometries, tex: i.memory.textures, liveGeo: live.size, goneCount: Object.values(gone).reduce((a, v) => a + v, 0), gone }; }); s.label = label; s.rel = await ev(() => window.__rel ?? 0); console.log(JSON.stringify(s)); };
await snap('start');
for (let k = 0; k < 14; k++) { const r = ['sports', 'walk', 'heli', 'walk'][k % 4]; await ev((r) => { const S = window.__rrRunner(); S.qa.setRide(r); S.rideLeft = 1e9; S.invuln = 1e9; }, r); await p.waitForTimeout(5000); await snap('switch ' + (k + 1) + ' ' + r); }
await b.close();
