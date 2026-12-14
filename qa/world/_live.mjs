// long-lived QA browser: loads the world once, then runs /tmp/live/cmd-N.mjs files (default export async (p, h) => result)
import { chromium } from 'playwright'; import fs from 'fs';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)); const URL0 = process.env.URL0 || 'http://127.0.0.1:8198/'; const D = '/tmp/live/'; fs.mkdirSync(D, { recursive: true });
const L = (...a) => console.log(new Date().toTimeString().slice(0, 8), ...a);
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, serviceWorkers: 'block' });
const p = await ctx.newPage(); p.on('pageerror', (e) => L('PAGEERR', e.message)); p.on('console', (m) => { if (m.type() === 'error') L('CONSOLE', m.text().slice(0, 200)); });
await p.goto(URL0); await p.waitForFunction(() => typeof window.__goQA === 'function', null, { timeout: 120000 }); await sleep(1000);
await p.evaluate((nw) => { localStorage.setItem('pricelife.world.v1', JSON.stringify({ unlocked: [], previewUnlocked: ['suburban', 'downtown', 'hills', 'airport'] })); window.__worldNetWorth = nw; window.__goQA('world'); }, +(process.env.NW || 20e9));
await p.waitForFunction(() => window.__worldScene && window.__worldLoaded, null, { timeout: 900000 }); await sleep(2000);
await p.evaluate(() => { window.__worldScene.setQuality('high'); window.__worldScene.setTimeOfDay('day'); }); L('READY');
const h = { sleep, L };
for (;;) { const fsn = fs.readdirSync(D).filter((f) => /^cmd-.*\.mjs$/.test(f)).sort();
  for (const f of fsn) { const path = D + f; const done = path.replace('.mjs', '.done'); const run = D + 'run-' + f; fs.renameSync(path, run); L('RUN', f);
    try { const m = await import(run + '?' + Date.now()); const r = await m.default(p, h); fs.writeFileSync(done, JSON.stringify(r ?? null)); L('OK', f, JSON.stringify(r ?? null).slice(0, 300)); } catch (e) { fs.writeFileSync(done, 'ERR ' + e.message); L('ERR', f, e.message.slice(0, 300)); } }
  if (fs.existsSync(D + 'quit')) break; await sleep(500); }
await b.close();
