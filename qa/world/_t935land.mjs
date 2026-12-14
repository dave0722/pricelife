import { chromium } from 'playwright';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)); const O = process.env.O || '/workspace/world-proof/v4/t935/'; const URL0 = process.env.URL0 || 'http://127.0.0.1:8195/';
const L = (...a) => console.log(new Date().toTimeString().slice(0, 8), ...a);
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, serviceWorkers: 'block' });
const p = await ctx.newPage(); p.on('pageerror', (e) => console.log('PAGEERR', e.message));
await p.goto(URL0); await p.waitForFunction(() => typeof window.__goQA === 'function', null, { timeout: 120000 }); await sleep(1000);
await p.evaluate(() => { window.__worldNetWorth = 2e12; window.__goQA('world'); }); await p.waitForFunction(() => window.__worldScene && window.__worldLoaded, null, { timeout: 700000 }); await sleep(2000);
await p.evaluate(() => { window.__worldScene.setQuality('high'); window.__worldScene.setTimeOfDay('day'); });
const V = { A: [[0, 300, 760], [0, 0, -500], 'land-1-mainland-coast-ocean'], D: [[0, 2600, -800], [0, 0, -820], 'land-2-overview-landmass'], F: [[0, 950, -1180], [0, 0, -1600], 'island-1-aerial-island-bridge-strait'],
  B: [[-620, 120, -1180], [0, 14, -1470], 'island-2-bridge-across-channel'], G: [[2.2, 25.5, -1226], [0, 24, -1440], 'island-3-on-the-bridge-deck'], H: [[-300, 70, -1640], [0, 6, -1745], 'island-4-strait-elite-causeway'],
  C: [[-430, 14, -1560], [-340, 2, -1580], 'island-5-west-shore-marina'], I: [[360, 230, -880], [160, 40, -1070], 'airport-0-aerial-hills'] };
for (const k of (process.env.VIEWS || 'A,D,F,B,G,H,C,I').split(',')) { const [pos, look, name] = V[k]; await p.evaluate(([a, c]) => window.__worldScene.freeCam(a, c), [pos, look]); await sleep(6000); await p.screenshot({ path: `${O}${name}.png`, timeout: 300000 }); L('shot', name);
  L('stats', JSON.stringify(await p.evaluate(() => { const s = window.__worldScene.stats(); return { calls: s.calls, tris: s.tris, fps: Math.round(s.fps) }; }))); }
await b.close();
