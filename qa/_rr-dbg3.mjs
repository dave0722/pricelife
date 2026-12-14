import { chromium } from 'playwright';
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
await ctx.route('**/*', (r) => (/^http:\/\/127\.0\.0\.1/.test(r.request().url()) ? r.continue() : r.abort()));
const p = await ctx.newPage(); const ev = (f, a) => p.evaluate(f, a); const has = async (s) => { try { return !!(await p.$(s)); } catch { return false; } };
await p.goto('http://127.0.0.1:8178/play.html?runner=1&roadtier=low', { waitUntil: 'commit', timeout: 120000 });
for (let i = 0; i < 180 && !(await has('[data-testid="rr-runner"]')); i++) await p.waitForTimeout(1000);
await p.waitForTimeout(6000);
await ev(() => { const S = window.__rrRunner(); S.nextOb = S.nextCoin = S.nextPow = S.nextRide = 1e12; S.R.nextQAt = 1e9; S.items.forEach((l) => { if (l.alive) { l.alive = false; l.obj.parent?.remove(l.obj); } }); S.lane = 1; });
await p.waitForTimeout(2500); console.log('lane1', JSON.stringify(await ev(() => { const S = window.__rrRunner(); return { lane: S.lane, x: S.x }; }))); await p.screenshot({ path: '/tmp/lane1.png' });
await ev(() => { const S = window.__rrRunner(); S.lane = 0; S.invuln = 0; S.hitLog = []; S.qaSpawn('obstacle', { ob: 'block', ahead: 22, lane: S.lane }); });
for (let k = 0; k < 12; k++) { await p.waitForTimeout(700); console.log(k, JSON.stringify(await ev(() => { const S = window.__rrRunner(); return { lane: S.lane, x: +S.x.toFixed(2), inv: S.invuln, st: S.R.state, hits: S.R.hits, lives: S.R.lives, paused: S.paused, items: S.items.filter((l) => l.kind === 'obstacle').map((l) => [l.lane, +(l.d - S.D).toFixed(1), l.alive, +l.pop.toFixed(2)]) }; }))); }
await p.screenshot({ path: '/tmp/hitdbg.png' }); await b.close();