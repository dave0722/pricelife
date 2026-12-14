// Same-camera before/after shots: node qa/world-polish/cams.mjs <port> <outdir> <camsJson> [quality=medium] [hours=11,22] [kind=phone]
// Offline: every non-local request is aborted (never touches live Supabase). SwiftShader software GL: not device fps.
import { chromium } from 'playwright'; import fs from 'fs';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const [port, out, camsFile, quality = 'medium', hoursS = '11,22', kind = 'phone'] = process.argv.slice(2);
const cams = JSON.parse(fs.readFileSync(camsFile, 'utf8')); const hours = hoursS.split(',').map(Number); fs.mkdirSync(out, { recursive: true });
const VP = kind === 'phone' ? { width: 390, height: 844 } : { width: 1280, height: 800 };
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const ctx = await b.newContext({ viewport: VP, deviceScaleFactor: 1, serviceWorkers: 'block', isMobile: kind === 'phone', hasTouch: kind === 'phone' });
await ctx.route('**/*', (r) => (/^http:\/\/(127\.0\.0\.1|localhost)/.test(r.request().url()) ? r.continue() : r.abort()));
await ctx.addInitScript(([q]) => { window.__worldQA = true; window.__worldNetWorth = 2e12; localStorage.setItem('pricelife.world.v1', JSON.stringify({ unlocked: [], quality: q, previewUnlocked: ['suburban', 'downtown', 'hills', 'island', 'elite', 'airport'] })); }, [quality]);
const p = await ctx.newPage(); const errs = [];
p.on('pageerror', (e) => errs.push('pageerror: ' + e.message)); p.on('console', (m) => { if (m.type() === 'error') errs.push('console: ' + m.text().slice(0, 200)); });
await p.goto(`http://127.0.0.1:${port}/?unlockAll=1`, { waitUntil: 'domcontentloaded' });
await p.waitForFunction(() => typeof window.__openWorld === 'function', null, { timeout: 120000 }); await sleep(800);
await p.evaluate(() => window.__openWorld()); await p.waitForFunction(() => window.__worldLoaded === true, null, { timeout: 600000 }); await sleep(3000);
await p.evaluate(() => window.__worldScene.setTimeScale(0));
for (const h of hours) { await p.evaluate((hh) => window.__worldScene.setHour(hh), h);
  for (const c of cams) {
    const r = await p.evaluate(([c]) => { const g = (x, z) => window.__deckAt(x, z); const pos = [c.pos[0], g(c.pos[0], c.pos[2]) + c.pos[1], c.pos[2]]; const look = [c.look[0], g(c.look[0], c.look[2]) + c.look[1], c.look[2]]; window.__worldScene.freeCam(pos, look); return { pos, look }; }, [c]);
    await sleep(c.wait ?? 3500); const st = await p.evaluate(() => { const s = window.__worldStats?.(); return s ? { calls: s.calls, tris: s.tris } : null; });
    const f = `${out}/${c.name}-h${h}.png`; await p.screenshot({ path: f, timeout: 180000 }); console.log('shot', f, JSON.stringify(st));
  } }
console.log(JSON.stringify({ errors: errs.slice(0, 10) }));
await b.close();
