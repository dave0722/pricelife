import { chromium } from 'playwright';
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--js-flags=--expose-gc'] });
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
await ctx.route('**/*', (r) => (/^http:\/\/127\.0\.0\.1/.test(r.request().url()) ? r.continue() : r.abort()));
const p = await ctx.newPage(); const ev = (f, a) => p.evaluate(f, a); const has = async (s) => { try { return !!(await p.$(s)); } catch { return false; } };
await p.goto('http://127.0.0.1:8178/play.html?runner=1&roadtier=low&perf=1', { waitUntil: 'commit', timeout: 120000 });
for (let i = 0; i < 180 && !(await has('[data-testid="rr-runner"]')); i++) await p.waitForTimeout(1000);
await p.waitForTimeout(8000);
const ids = () => ev(() => { const m = {}; window.__roadPerf.scene.traverse((o) => { if (o.geometry) m[o.geometry.uuid] = (o.name || o.type) + '/' + o.geometry.type; }); return m; });
for (const r of ['heli', 'walk', 'heli', 'walk']) { await ev((r) => { const S = window.__rrRunner(); S.qa.setRide(r); S.rideLeft = 1e9; }, r); await p.waitForTimeout(5000);
  const m = await ids(); const c = {}; for (const v of Object.values(m)) c[v] = (c[v] || 0) + 1; console.log(r, JSON.stringify(c)); }
await b.close();
