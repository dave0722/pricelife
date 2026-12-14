import { chromium } from 'playwright';
const DIR = '/workspace/rr-runner/shots/polish/';
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
await ctx.route('**/*', (r) => (/^http:\/\/127\.0\.0\.1/.test(r.request().url()) ? r.continue() : r.abort()));
const p = await ctx.newPage(); const ev = (f, a) => p.evaluate(f, a); const has = async (s) => { try { return !!(await p.$(s)); } catch { return false; } };
const errs = []; p.on('pageerror', (e) => errs.push(String(e).slice(0, 200)));
await p.goto('http://127.0.0.1:8178/play.html?runner=1&roadtier=low', { waitUntil: 'commit', timeout: 120000 });
for (let i = 0; i < 180 && !(await has('[data-testid="rr-runner"]')); i++) await p.waitForTimeout(1000);
await p.waitForTimeout(9000);
const out = {};
const clear = () => ev(() => { const S = window.__rrRunner(); S.nextOb = S.nextCoin = S.nextPow = S.nextRide = 1e12; S.R.nextQAt = 1e9; S.items.forEach((l) => { if (l.alive) { l.alive = false; l.obj.parent?.remove(l.obj); } }); });
await clear();
// 1. coin flight (real time): a coin line in the right lane, collect, burst of frames
await ev(() => { const S = window.__rrRunner(); S.invuln = 1e9; S.lane = 0; for (let i = 0; i < 5; i++) S.qaSpawn('coin', { ahead: 14 + i * 2.4, lane: 0 }); });
for (let i = 0; i < 200; i++) { if (await ev(() => window.__rrRunner().items.some((l) => l.alive && l.pop > 0 && l.kind === 'coin'))) break; await p.waitForTimeout(30); }
for (let k = 0; k < 8; k++) { await p.screenshot({ path: DIR + 'after-coin-flight-' + k + '.png' }); await p.waitForTimeout(70); }
out.fly = await ev(() => window.__rrRunner().items.filter((l) => l.kind === 'coin').map((l) => ({ pop: +l.pop.toFixed(2), fd: l.fd == null ? null : +l.fd.toFixed(2) })));
await p.waitForTimeout(1500); await ev(() => { window.__rrRunner().lane = 0; }); await clear();
// 2. Uptown, invulnerable, a block in the runner's lane: frames as it reaches him
await ev(() => { const S = window.__rrRunner(); S.R.active = 4 * 120 + 5; /* t1098u: districts by active play time */ S.invuln = 1e9; });
for (let i = 0; i < 60 && (await ev(() => window.__rrRunner().zone)) !== 4; i++) await p.waitForTimeout(250);
await p.waitForTimeout(2500); await clear(); await ev(() => { const S = window.__rrRunner(); S.invuln = 1e9; S.qaSpawn('obstacle', { ob: 'block', ahead: 22, lane: 0 }); });
for (let i = 0; i < 300; i++) { const g = await ev(() => { const L = window.__rrRunner().items.find((l) => l.kind === 'obstacle'); return L ? L.d - window.__rrRunner().D : null; }); if (g == null || g < 0.9) break; await p.waitForTimeout(25); }
for (let k = 0; k < 3; k++) { await p.screenshot({ path: DIR + 'after-uptown-block-' + k + '.png' }); out['uptown' + k] = await ev(() => window.__rrRunner().items.filter((l) => l.kind === 'obstacle').map((l) => ({ a: +(l.d - window.__rrRunner().D).toFixed(2), pop: +l.pop.toFixed(2), alive: l.alive }))); await p.waitForTimeout(120); }
// 3. a real hit: visible feedback
await clear(); await ev(() => { const S = window.__rrRunner(); S.invuln = 0; S.R.lives = 3; S.hitLog = []; S.qaSpawn('obstacle', { ob: 'block', ahead: 22, lane: S.lane }); });
for (let i = 0; i < 900; i++) { if (await ev(() => (window.__rrRunner().hitLog ?? []).length > 0)) break; await p.waitForTimeout(20); }
await p.waitForTimeout(150); await p.screenshot({ path: DIR + 'after-hit.png' }); out.noticeShown = await has('[data-testid="rr-run-notice"]'); out.noticeText = await p.textContent('[data-testid="rr-run-notice"]').catch(() => null);
out.hit = await ev(() => { const S = window.__rrRunner(); return { hitLog: S.hitLog, flash: +S.flash.toFixed(2), notice: S.notice?.t ?? null, lives: S.R.lives, obstacleLeft: S.items.filter((l) => l.alive && l.kind === 'obstacle').length }; });
out.zone = await ev(() => window.__rrRunner().zone); out.errs = errs;
console.log(JSON.stringify(out)); await b.close();