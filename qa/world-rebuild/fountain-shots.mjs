// Meridian Fountain proof: node qa/world-rebuild/fountain-shots.mjs <port> <outdir> <phone|desktop> <quality> [tag]
// Offline (every non-local request aborted). SwiftShader software GL: fps are a CPU-render floor, not device numbers.
import { chromium } from 'playwright';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const [port, out, kind = 'phone', quality = 'medium', tag = ''] = process.argv.slice(2);
const VP = { phone: { width: 390, height: 844, m: true }, desktop: { width: 1100, height: 700, m: false } }[kind];
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const ctx = await b.newContext({ viewport: { width: VP.width, height: VP.height }, deviceScaleFactor: 1, serviceWorkers: 'block', isMobile: VP.m, hasTouch: VP.m });
await ctx.route('**/*', (r) => (/^http:\/\/(127\.0\.0\.1|localhost)/.test(r.request().url()) ? r.continue() : r.abort()));
await ctx.addInitScript(([q]) => { window.__worldQA = true; window.__worldNetWorth = 2e12; localStorage.setItem('pricelife.world.v1', JSON.stringify({ unlocked: [], quality: q, previewUnlocked: ['suburban', 'downtown', 'hills', 'island', 'elite', 'airport'] })); }, [quality]);
const p = await ctx.newPage(); const errs = [];
p.on('pageerror', (e) => errs.push('pageerror: ' + e.message)); p.on('console', (m) => { if (m.type() === 'error' || /shader|GLSL|WebGL/i.test(m.text())) errs.push('console: ' + m.text().slice(0, 600)); });
await p.goto(`http://127.0.0.1:${port}/?unlockAll=1`, { waitUntil: 'domcontentloaded' });
await p.waitForFunction(() => typeof window.__openWorld === 'function', null, { timeout: 120000 }); await sleep(1000);
await p.evaluate(() => window.__openWorld());
await p.waitForFunction(() => window.__worldLoaded === true, null, { timeout: 400000 }); await sleep(2500);
const X = 820, Z = -760;
const st = async () => p.evaluate(() => { const s = window.__worldScene.stats(); return { fps: +s.fps.toFixed(1), calls: s.calls, tris: s.tris }; });
const cam = async (pos, look, hour) => { await p.evaluate(([a, l, h]) => { const s = window.__worldScene; if (h !== undefined) s.setHour(h); s.freeCam(a, l); }, [pos, look, hour]); await sleep(kind === 'phone' ? 3500 : 5000); };
const shot = async (n) => { const f = `${out}/${kind}-${quality}${tag}-${n}.png`; await p.screenshot({ path: f, timeout: 180000 }); console.log('shot', f, JSON.stringify(await st())); };
const shots = process.env.SHOTS ? JSON.parse(process.env.SHOTS) : [
  ['day-hero', [X + 62, 30, Z + 62], [X, 17, Z], 13],
  ['night-hero', [X + 62, 30, Z + 62], [X, 17, Z], 22],
];
for (const [n, pos, look, hour] of shots) { await cam(pos, look, hour); await shot(n); }
if (process.env.COST) { // draw-call / triangle cost: same camera, fountain on vs off
  for (const [label, hour] of [['day', 13], ['night', 22]]) { await cam([X + 40, 18, Z + 40], [X, 14, Z], hour);
    const on = await p.evaluate(() => { const f = window.__worldScene.qaFountain(true); return { stats: f }; }); await sleep(1200); const a = await st();
    await p.evaluate(() => window.__worldScene.qaFountain(false)); await sleep(1200); const c = await st(); await p.evaluate(() => window.__worldScene.qaFountain(true));
    console.log('COST', label, JSON.stringify({ on: a, off: c, fountain: on.stats })); }
}
console.log('errors', JSON.stringify(errs.slice(0, 8)));
await b.close();
