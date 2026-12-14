// World rebuild proof: node qa/world-rebuild/shots.mjs <port> <outdir> <phone|ipad|desktop> <quality>
// Offline (every non-local request aborted: never touches live Supabase). SwiftShader software GL: fps are a CPU-render floor, not device numbers.
import { chromium } from 'playwright';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const [port, out, kind = 'desktop', quality = 'medium'] = process.argv.slice(2);
const VP = { phone: { width: 390, height: 844, m: true }, ipad: { width: 820, height: 1180, m: true }, desktop: { width: 1280, height: 800, m: false } }[kind];
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const ctx = await b.newContext({ viewport: { width: VP.width, height: VP.height }, deviceScaleFactor: 1, serviceWorkers: 'block', isMobile: VP.m, hasTouch: VP.m });
await ctx.route('**/*', (r) => (/^http:\/\/(127\.0\.0\.1|localhost)/.test(r.request().url()) ? r.continue() : r.abort()));
await ctx.addInitScript(([q]) => { window.__worldQA = true; window.__worldNetWorth = 2e12; localStorage.setItem('pricelife.world.v1', JSON.stringify({ unlocked: [], quality: q, previewUnlocked: ['suburban', 'downtown', 'hills', 'island', 'elite', 'airport'] })); }, [quality]);
const p = await ctx.newPage(); const errs = [];
p.on('pageerror', (e) => errs.push('pageerror: ' + e.message)); p.on('console', (m) => { if (m.type() === 'error') errs.push('console: ' + m.text().slice(0, 240)); });
await p.goto(`http://127.0.0.1:${port}/?unlockAll=1`, { waitUntil: 'domcontentloaded' });
await p.waitForFunction(() => typeof window.__openWorld === 'function', null, { timeout: 120000 }); await sleep(1000);
const t0 = Date.now(); await p.evaluate(() => window.__openWorld());
await p.waitForFunction(() => window.__worldLoaded === true, null, { timeout: 400000 }); const loadS = (Date.now() - t0) / 1000; await sleep(3000);
const fstat = async () => p.evaluate(() => { const s = window.__worldStats?.(); return s ? { fps: +s.fps.toFixed(2), p95: Math.round(s.p95), calls: s.calls, tris: s.tris } : null; });
const shot = async (n) => { console.log('pre-shot', n, JSON.stringify(await fstat())); const f = `${out}/${kind}-${n}.png`; await p.screenshot({ path: f, timeout: 180000 }); console.log('shot', f); };
await shot('1-spawn');
const drive = await p.evaluate(async () => { const s = window.__worldScene; s.input.throttle = 1; await new Promise((r) => setTimeout(r, 5000)); s.input.throttle = 0; return s.stats(); });
await shot('2-driving');
const cam = async (n, pos, look) => { await p.evaluate(([a, l]) => window.__worldScene.freeCam(a, l), [pos, look]); await sleep(kind === 'desktop' ? 6000 : 4000); await shot(n); };
if (kind !== 'phone') await cam('3-crown-bridge', [-640, 70, -1000], [-760, 10, -1250]);
if (kind === 'desktop') { await cam('4-downtown', [80, 160, 40], [-40, 0, -260]); await cam('5-hills', [-760, 190, -150], [-1060, 60, -480]); await cam('6-airport', [60, 130, -450], [-260, 0, -760]); await cam('7-suburban', [700, 140, 1000], [500, 0, 700]); }
await p.evaluate(() => window.__worldScene.freeCam(null)); await sleep(1500);
await p.evaluate(() => document.querySelector('[data-testid="world-map"]')?.click()); await sleep(1500); await shot('8-map');
await p.evaluate(() => document.querySelector('[data-testid="world-map"]')?.click()); await sleep(500);
const idle = await p.evaluate(async () => { await new Promise((r) => setTimeout(r, 4000)); return window.__worldStats(); });
const places = await p.evaluate(() => window.__worldPlaces?.().slice(0, 25));
const mem = await p.evaluate(() => performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1048576) : null);
console.log(JSON.stringify({ kind, quality, viewport: VP, worldLoadS: loadS, drive: { fps: drive.fps, p95: drive.p95, calls: drive.calls, tris: drive.tris, terrain: drive.terrain }, idle: { build: idle.build, fps: idle.fps, p95: idle.p95, calls: idle.calls, tris: idle.tris, loadMs: idle.loadMs, firstFrameMs: idle.firstFrameMs, playableMs: idle.playableMs, terrain: idle.terrain }, heapMB: mem, build: idle.build, places, errors: errs.slice(0, 15) }, null, 1));
await b.close();
