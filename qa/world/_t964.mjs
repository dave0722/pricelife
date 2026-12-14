// t964u proof on the LIVE preview worker: ?unlockAll=1 from a fresh browser (no saved progress), then t963 walker + bridge
import { chromium } from 'playwright'; import fs from 'fs';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)); const L = (...a) => console.log(new Date().toTimeString().slice(0, 8), ...a);
const URL0 = process.env.URL0 || 'https://pricelife-preview-2f6f0adbfa.pricelife.workers.dev/?unlockAll=1'; const O = '/workspace/world-proof/v4/t964/';
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, serviceWorkers: 'block' });
const p = await ctx.newPage(); p.on('pageerror', (e) => L('PAGEERR', e.message));
const S = (f, a) => p.evaluate(f, a); const shot = async (n) => { await p.screenshot({ path: `${O}${n}.png`, timeout: 300000 }); L('shot', n); };
await p.goto(URL0); L('loaded page');
await p.waitForFunction(() => window.__worldScene && window.__worldLoaded, null, { timeout: 1200000 }); await sleep(3000); L('WORLD READY (opened by itself)');
await S(() => window.__worldScene.setQuality('high'));
const info = await S(() => ({ badge: !!document.querySelector('[data-testid="world-preview-unlockall"]'), nw: document.querySelector('[data-testid="world-networth-value"]')?.textContent, ls: localStorage.getItem('pricelife.world.v1'), ss: sessionStorage.getItem('pricelife.preview.unlockAll') }));
L('info', JSON.stringify(info)); fs.writeFileSync(O + 'info.json', JSON.stringify(info, null, 1));
await shot('1-world-opened-badge-networth');
const gy = async (x, z) => { await S(([x, z]) => window.__worldScene.qaTeleport(x, z, 0), [x, z]); await sleep(5000); return S(() => window.__worldScene.pose().y); };
let y = await gy(6, -1215); await S(([y]) => window.__worldScene.freeCam([16, y + 7, -1222], [0, y + 2, -1258]), [y]); await sleep(8000); await shot('2-island-gate-open');
y = await gy(250, -1062); await S(() => window.__worldScene.qaTeleport(250, -1062, Math.PI / 2)); await sleep(3000);
await S(([y]) => window.__worldScene.freeCam([248, y + 8, -1046], [222, y + 2, -1062]), [y]); await sleep(8000); await shot('3-airport-gate-open');
await S(() => window.__worldScene.freeCam([260, 70, -1000], [160, 30, -1080])); await sleep(8000); await shot('4-airport-aerial');
await S(() => window.__worldScene.freeCam(null)); await S(() => window.__worldScene.qaTeleport(180, -1070, Math.PI / 2)); await sleep(6000); await shot('5-inside-airport-chase');
// t963 bridge (trees removed)
await S(() => window.__worldScene.qaTeleport(-120, -330, 0)); await sleep(6000);
await S(() => window.__worldScene.freeCam([-60, 45, -250], [-120, 0, -312])); await sleep(8000); await shot('6-maple-bridge-no-trees');
await S(() => window.__worldScene.freeCam(null));
// t963 walker
const near = async () => { const ps = await S(() => window.__worldScene.pose()); return (await S(() => window.__worldScene.qaTraffic())).map((c) => ({ ...c, d: Math.hypot(c.x - ps.x, c.z - ps.z) })).sort((a, b) => a.d - b.d); };
await S(() => window.__worldScene.qaTeleport(60, -694, Math.PI / 2)); await sleep(3000);
if ((await S(() => window.__worldScene.pose().mode)) === 'drive') { await p.keyboard.press('KeyE'); await sleep(3000); }
let res = 'no stopped car'; const t0 = Date.now();
for (let tries = 0; tries < 30 && Date.now() - t0 < 900000; tries++) {
  const c = (await near()).filter((q) => q.model !== 'city-bus' && q.speed < 0.3 && q.d < 400)[0]; if (!c) { await sleep(3000); continue; }
  const lx = -Math.cos(c.heading), lz = Math.sin(c.heading), hx = -Math.sin(c.heading), hz = -Math.cos(c.heading);
  await S(([x, z, hh]) => window.__worldScene.qaTeleport(x, z, hh), [c.x + lx * 2.0 + hx * 0.4, c.z + lz * 2.0 + hz * 0.4, c.heading - Math.PI / 2]); await sleep(800);
  const c3 = (await near()).find((q) => q.i === c.i); if (!c3 || c3.speed > 0.3) continue;
  await S(() => window.__worldScene.interact()); await sleep(300); const e0 = await S(() => window.__worldScene.qaExit()); L('exit', tries, JSON.stringify(e0)); if (!e0) continue;
  for (let i = 0; i < 600; i++) { await sleep(300); if (!(await S(() => window.__worldScene.qaExit()))) break; }
  const ex = (await S(() => window.__worldScene.qaPeds())).filter((q) => q.ex); L('ex', JSON.stringify(ex)); if (!ex.length) { res = 'no ex ped'; break; }
  const yy = await S(() => window.__worldScene.pose().y); const w = ex[ex.length - 1];
  await S(([a, l]) => window.__worldScene.freeCam(a, l), [[w.x + 7, yy + 4, w.z + 7], [w.x, yy + 0.9, w.z]]); await sleep(4000); await shot('7-driver-walking-on-sidewalk');
  await sleep(6000); const w2 = (await S(() => window.__worldScene.qaPeds())).filter((q) => q.ex).pop(); L('w2', JSON.stringify(w2));
  if (w2) { await S(([a, l]) => window.__worldScene.freeCam(a, l), [[w2.x + 8, yy + 5, w2.z + 8], [w2.x, yy + 0.9, w2.z]]); await sleep(4000); await shot('8-driver-still-walking-later'); }
  res = { w, w2 }; break; }
L('walker', JSON.stringify(res));
const ls2 = await S(() => localStorage.getItem('pricelife.world.v1')); L('ls after', ls2); fs.writeFileSync(O + 'result.json', JSON.stringify({ info, walker: res, lsAfter: ls2 }, null, 1));
await b.close(); L('DONE');
