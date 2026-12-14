import { chromium } from 'playwright';
// car framing at full ride speed: is a block row readable 2.0 / 1.5 / 1.0 s ahead? (412x915)
const DIR = '/workspace/rr-runner/shots/lanes3/';
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const ctx = await b.newContext({ viewport: { width: 412, height: 915 }, hasTouch: true, isMobile: true, serviceWorkers: 'block' });
await ctx.route('**/*', (r) => (/^http:\/\/127\.0\.0\.1/.test(r.request().url()) ? r.continue() : r.abort()));
const CAM = process.env.CAM ? JSON.parse(process.env.CAM) : null; if (CAM) await ctx.addInitScript((c) => { globalThis.__runCam = c; }, CAM); const TAG = process.env.TAG || 'car-row-'; const p = await ctx.newPage(); const ev = (f, a) => p.evaluate(f, a); const has = async (s) => { try { return !!(await p.$(s)); } catch { return false; } };
await p.goto('http://127.0.0.1:8178/play.html?runner=1&roadtier=low', { waitUntil: 'commit', timeout: 120000 });
for (let i = 0; i < 180 && !(await has('[data-testid="rr-runner"]')); i++) await p.waitForTimeout(1000);
await p.waitForTimeout(3000);
await ev(() => { const S = window.__rrRunner(); S.nextOb = S.nextCoin = S.nextPow = S.nextRide = 1e12; S.R.nextQAt = 1e9; S.qa.setRide('sports'); }); await p.waitForTimeout(14000);
const out = {};
for (const s of [1.5, 1.0]) { out[s] = await ev((s) => { const S = window.__rrRunner(); S.qa.manual(true); S.rideLeft = 30; S.items.forEach((l) => { if (l.alive && l.kind === 'obstacle') { l.alive = false; l.obj.parent?.remove(l.obj); } }); S.qaSpawn('obstacle', { ahead: S.v * s, lane: -1, ob: 'car' }); S.qaSpawn('obstacle', { ahead: S.v * s, lane: 0, ob: 'block' }); S.qa.step(1, 1 / 60); return { v: +S.v.toFixed(0), m: +(S.v * s).toFixed(0), fogFar: window.__roadDebug?.fog ?? null }; }, s); await p.waitForTimeout(700); await p.screenshot({ path: DIR + TAG + s.toFixed(1) + 's.png' }); }
console.log(JSON.stringify(out)); await b.close();
