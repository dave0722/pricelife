import { chromium } from 'playwright';
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
await ctx.route('**/*', (r) => (/^http:\/\/127\.0\.0\.1/.test(r.request().url()) ? r.continue() : r.abort()));
const p = await ctx.newPage(); const ev = (f, a) => p.evaluate(f, a); const has = async (s) => { try { return !!(await p.$(s)); } catch { return false; } };
await p.goto('http://127.0.0.1:8178/play.html?runner=1&roadtier=low', { waitUntil: 'commit', timeout: 120000 });
for (let i = 0; i < 180 && !(await has('[data-testid="rr-runner"]')); i++) await p.waitForTimeout(1000);
await p.waitForTimeout(6000);
await ev(() => { const S = window.__rrRunner(); S.nextOb = S.nextCoin = S.nextPow = S.nextRide = 1e12; S.R.nextQAt = 1e9; S.items.forEach((l) => { if (l.alive) { l.alive = false; l.obj.parent?.remove(l.obj); } }); S.invuln = 1e9; S.lane = 1; });
for (let k = 0; k < 5; k++) { await p.waitForTimeout(1500); await p.screenshot({ path: '/tmp/l1-' + k + '.png' }); console.log(k, JSON.stringify(await ev(() => { const S = window.__rrRunner(); return { D: +(S.D - S.D0).toFixed(1), lane: S.lane, x: +S.x.toFixed(2), ride: S.ride }; }))); }
await ev(() => { window.__rrRunner().lane = -1; }); for (let k = 0; k < 3; k++) { await p.waitForTimeout(1500); await p.screenshot({ path: '/tmp/lm-' + k + '.png' }); }
await b.close();