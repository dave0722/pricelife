// rr-gfx Downtown shots: same run, same moment, gfx=0 (before) vs Downtown on (after). 390x844, SwiftShader (not a phone).
import { chromium } from 'playwright';
const DIR = process.env.DIR || '/workspace/rr-runner/shots/gfx/'; const PORT = process.env.PORT || 8179; const TIER = process.env.TIER || 'medium';
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--js-flags=--expose-gc'] });
const out = {};
for (const [name, q] of [['before', '&gfx=0'], ['after', '&dt=1']]) {
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, serviceWorkers: 'block' });
  await ctx.route('**/*', (r) => (/^http:\/\/127\.0\.0\.1/.test(r.request().url()) ? r.continue() : r.abort()));
  await ctx.addInitScript((q) => { if (q.includes('gfx=0')) window.__gfxOff = true; if (q.includes('dt=1')) window.__dtForce = true; }, q); const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(String(e))); p.on('console', (m) => { if (/downtown/i.test(m.text())) errs.push(m.text()); });
  const ev = (f, a) => p.evaluate(f, a); const has = async (s) => { try { return !!(await p.$(s)); } catch { return false; } };
  await p.goto('http://127.0.0.1:' + PORT + '/play.html?runner=1&roadtier=' + TIER + q, { waitUntil: 'commit', timeout: 120000 });
  for (let i = 0; i < 180 && !(await has('[data-testid="rr-runner"]')); i++) await p.waitForTimeout(1000);
  await p.waitForTimeout(2000); await ev(() => { const S = window.__rrRunner(); S.invuln = 1e9; S.nextRide = 1e12; S.R.nextQAt = 1e9; });
  for (let i = 0; i < 60; i++) { const st = await ev(() => window.__downtown?.stats?.()); if (!st || st.ready || st.loadErr) break; await p.waitForTimeout(1000); }
  await p.waitForTimeout(5000);
  for (let s = 0; s < 3; s++) { await p.screenshot({ path: DIR + name + '-' + s + '.png' }); await p.waitForTimeout(2500); }
  out[name] = await ev(() => ({ dt: window.__downtown?.stats?.() ?? null, heap: performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1e6) : null, zone: window.__rrRunner?.().zone }));
  out[name].errs = errs.slice(0, 5); await ctx.close();
}
console.log(JSON.stringify(out, null, 1)); await b.close();
