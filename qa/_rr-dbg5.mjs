import { chromium } from 'playwright';
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
await ctx.route('**/*', (r) => (/^http:\/\/127\.0\.0\.1/.test(r.request().url()) ? r.continue() : r.abort()));
const p = await ctx.newPage(); const ev = (f, a) => p.evaluate(f, a); const has = async (s) => { try { return !!(await p.$(s)); } catch { return false; } };
await p.goto('http://127.0.0.1:8178/play.html?runner=1&roadtier=low', { waitUntil: 'commit', timeout: 120000 });
for (let i = 0; i < 180 && !(await has('[data-testid="rr-runner"]')); i++) await p.waitForTimeout(1000);
await p.waitForTimeout(9000);
const res = await ev(async () => { const S = window.__rrRunner(); S.qa.manual(true); S.nextOb = S.nextCoin = S.nextPow = S.nextRide = 1e12; S.R.nextQAt = 1e9; S.invuln = 1e9; S.items.forEach((l) => { if (l.alive) { l.alive = false; l.obj.parent?.remove(l.obj); } });
  S.qaSpawn('coin', { ahead: 12, lane: 0 }); const L = S.items[S.items.length - 1]; const cam = L.obj.parent.parent; // scene
  const log = []; const V = L.obj.position.clone();
  for (let k = 0; k < 120; k++) { S.qa.step(1, 1 / 60); if (L.pop !== 0 && L.alive) { L.obj.updateWorldMatrix(true, false); L.obj.getWorldPosition(V); const par = L.obj.parent; log.push({ k, pop: +L.pop.toFixed(2), fx: +(L.fx ?? 9).toFixed(2), fy: +(L.fy ?? 9).toFixed(2), fd: +(L.fd ?? 0).toFixed(2), w: V.toArray().map((v) => +v.toFixed(2)), par: par.name, parPos: par.position.toArray().map((v) => +v.toFixed(2)), parQ: par.quaternion.toArray().map((v) => +v.toFixed(2)) }); } if (!L.alive && log.length) break; }
  return log; });
for (const r of res.filter((_, i) => i % 3 === 0)) console.log(JSON.stringify(r)); await b.close();