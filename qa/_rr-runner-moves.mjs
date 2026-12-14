import { chromium } from 'playwright';
const DIR = '/workspace/rr-runner/shots/polish/';
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-precise-memory-info'] });
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
await ctx.route('**/*', (r) => (/^http:\/\/127\.0\.0\.1/.test(r.request().url()) ? r.continue() : r.abort()));
const p = await ctx.newPage(); const ev = (f, a) => p.evaluate(f, a);
const has = async (s) => { try { return !!(await p.$(s)); } catch { return false; } };
await p.goto('http://127.0.0.1:8178/play.html?runner=1&roadtier=low', { waitUntil: 'commit', timeout: 120000 });
for (let i = 0; i < 180 && !(await has('[data-testid="rr-runner"]')); i++) await p.waitForTimeout(1000);
await p.waitForTimeout(3000); await ev(() => { const S = window.__rrRunner(); S.nextOb = 1e12; S.R.nextQAt = 1e9; S.nextPow = 1e12; });
const wg = async (ms) => { const a0 = await ev(() => window.__rrRunner().R.active); for (let t = 0; t < 3000; t++) { await p.waitForTimeout(100); const a = await ev(() => window.__rrRunner().R.active); if (a - a0 >= ms / 1000) return; } };
const out = { jump: [], slide: [] };
await ev(() => { window.__rrRunner().invuln = 1e9; });
for (const [ob, key, at] of []) {
  const h0 = await ev(() => window.__rrRunner().R.hits); await ev((ob) => { const S = window.__rrRunner(); S.qaSpawn('obstacle', { ahead: 18, lane: S.lane, ob }); }, ob);
  let pressedAt = null; for (let i = 0; i < 400; i++) { const g = await ev(() => { const S = window.__rrRunner(); const L = S.items.find((l) => l.alive && l.kind === 'obstacle'); return L ? L.d - S.D : -99; }); if (g < at && g > -1) { await p.keyboard.press(key); pressedAt = g; break; } if (g === -99) break; await p.waitForTimeout(10); }
  await wg(1500); const h1 = await ev(() => window.__rrRunner().R.hits); out[ob].push({ pressedAt, hit: h1 > h0 });
}
out.hitLog = await ev(() => window.__rrRunner().hitLog ?? []);
await ev(() => { window.__rrRunner().invuln = 1e9; });
out.zones = []; for (let z = 1; z < 10; z++) { await ev(() => { { const S = window.__rrRunner(); S.R.active = z * 120 + 5; } /* t1098u */ }); await wg(1500); await p.waitForTimeout(2500); out.zones.push(await ev(() => window.__rrRunner().zone)); await p.screenshot({ path: DIR + 'after-zone-' + String(z).padStart(2, '0') + '.png' }); }
// long run: natural spawns back on, 90 s of game time, heap + item pool
await ev(() => { const S = window.__rrRunner(); S.nextOb = S.D + 60; S.nextPow = S.D + 100; S.R.nextQAt = 1e9; S.invuln = 1e9; });
out.heapA = await ev(() => performance.memory.usedJSHeapSize); await wg(20000);
out.heapB = await ev(() => performance.memory.usedJSHeapSize); out.long = await ev(() => { const S = window.__rrRunner(); const pool = Object.values(S.pool).reduce((a, v) => a + v.length, 0); const live = S.items.filter((l) => l.alive).length; const fr = S.frames; return { live, pool, items: S.items.length, layer: S.D, fps: +(fr.length / fr.reduce((a, b) => a + b, 0)).toFixed(1), active: S.R.active }; });
out.tri = await ev(() => window.__roadStats?.());
console.log(JSON.stringify(out)); await b.close();