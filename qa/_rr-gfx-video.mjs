// rr-gfx: real gameplay screencast in Downtown (390x844, SwiftShader headless - not a phone), lane changes + jump + slide
import { chromium } from 'playwright';
const DIR = process.env.DIR || '/workspace/rr-runner/shots/gfx/'; const PORT = process.env.PORT || 8179;
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const ctx = await b.newContext({ viewport: { width: 412, height: 915 }, serviceWorkers: 'block', recordVideo: { dir: DIR + 'vid/', size: { width: 412, height: 915 } } });
await ctx.route('**/*', (r) => (/^http:\/\/127\.0\.0\.1/.test(r.request().url()) ? r.continue() : r.abort()));
await ctx.addInitScript(() => { window.__dtForce = true; });
const p = await ctx.newPage(); const ev = (f, a) => p.evaluate(f, a); const has = async (s) => { try { return !!(await p.$(s)); } catch { return false; } };
await p.goto('http://127.0.0.1:' + PORT + '/play.html?runner=1&roadtier=' + (process.env.TIER || 'low'), { waitUntil: 'commit', timeout: 120000 });
for (let i = 0; i < 180 && !(await has('[data-testid="rr-runner"]')); i++) await p.waitForTimeout(1000);
await ev(() => { const S = window.__rrRunner(); S.invuln = 1e9; S.nextRide = 1e12; S.R.nextQAt = 1e9; });
for (let i = 0; i < 60; i++) { const st = await ev(() => window.__downtown?.stats?.()); if (!st || st.ready) break; await p.waitForTimeout(1000); }
const t0 = Date.now(); const fr = await ev(() => new Promise((res) => { let n = 0; const s = performance.now(); const f = () => { n++; if (performance.now() - s < 5000) requestAnimationFrame(f); else res(n / ((performance.now() - s) / 1000)); }; requestAnimationFrame(f); }));
for (const k of ['a', 'a', 'ArrowUp', 'd', 'd', 'd', 'ArrowDown', 'a', 'ArrowUp']) { await p.keyboard.press(k); await p.waitForTimeout(1600); }
const st = await ev(() => ({ dt: window.__downtown?.stats?.(), heap: performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1e6) : null }));
console.log(JSON.stringify({ fps: +fr.toFixed(1), ...st, secs: (Date.now() - t0) / 1000 }));
await ctx.close(); await b.close();
