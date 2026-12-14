// City proof: node qa/world/_city-shot.mjs <port> <outdir> <desktop|mobile> <netWorth> <unlockAll 0|1> <set: city|map>
import { chromium } from 'playwright';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const [port, out, kind = 'desktop', nwArg = '1e13', all = '1', set = 'city', quality = 'medium'] = process.argv.slice(2);
const vp = kind === 'mobile' ? { width: 390, height: 844 } : { width: 1280, height: 800 };
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const ctx = await b.newContext({ viewport: vp, deviceScaleFactor: 1, serviceWorkers: 'block', isMobile: kind === 'mobile', hasTouch: kind === 'mobile' });
await ctx.route('**/*', (r) => (/^http:\/\/(127\.0\.0\.1|localhost)/.test(r.request().url()) ? r.continue() : r.abort()));
await ctx.addInitScript(([nw, q, all]) => { window.__worldQA = true; window.__worldNetWorth = Number(nw); localStorage.setItem('pricelife.world.v1', JSON.stringify({ unlocked: [], quality: q, previewUnlocked: all === '1' ? ['suburban', 'downtown', 'hills', 'island', 'elite'] : [] })); }, [nwArg, quality, all]);
const p = await ctx.newPage(); const errs = [];
p.on('pageerror', (e) => errs.push('pageerror: ' + e.message));
p.on('console', (m) => { if (m.type() === 'error') errs.push('console: ' + m.text().slice(0, 200)); });
await p.goto(`http://127.0.0.1:${port}/`, { waitUntil: 'domcontentloaded' });
await p.waitForFunction(() => typeof window.__openWorld === 'function', null, { timeout: 120000 });
await sleep(1500); await p.evaluate(() => window.__openWorld());
const shot = async (name) => { await p.screenshot({ path: `${out}/${kind}-${name}.png`, timeout: 150000 }); console.log('shot', name); };
await p.waitForSelector('[data-testid="world-loading"]', { timeout: 60000 }); await sleep(1200); if (set === 'city') await shot('00-loading');
const t0 = Date.now(); await p.waitForFunction(() => window.__worldLoaded === true, null, { timeout: 280000 }); const loadS = (Date.now() - t0) / 1000; await sleep(3000);
const cam = async (name, pos, look) => { await p.evaluate(([a, l]) => window.__worldScene.freeCam(a, l), [pos, look]); await sleep(2200); await shot(name); };
if (set === 'city') {
  await shot('01-spawn');
  await cam('02-residential', [40, 9, -330], [0, 3, -420]);
  await cam('03-downtown', [60, 30, -560], [0, 12, -720]);
  await cam('04-hilly-road', [-150, 70, -905], [-150, 45, -1010]);
  await cam('05-bridge', [70, 45, -1215], [0, 25, -1350]);
  await cam('06-waterfront', [-320, 14, -480], [-350, 2, -640]);
  await cam('07-elevated', [0, 300, -250], [0, 0, -800]);
  await cam('08-marina-island', [-330, 25, -1500], [-392, 3, -1560]);
  await p.evaluate(() => window.__worldScene.freeCam(null));
  await p.evaluate(() => window.__worldScene.teleport(0, -1000, 0)); await sleep(1500);
  await p.evaluate(() => { const s = window.__worldScene; s.input.throttle = 1; s.advance(2.5); s.input.throttle = 0; }); await sleep(2000); await shot('09-tunnel');
  await p.evaluate(() => window.__worldScene.teleport(-30, 128, 0)); await sleep(2500); await shot('10-dealership');
  await p.evaluate(() => window.__worldScene.teleport(0, 100, 0)); await p.click('[data-testid="world-tod"]'); await p.click('[data-testid="world-tod"]'); await sleep(2500); await shot('11-night-traffic');
  await p.click('[data-testid="world-garage"]'); await sleep(600); await shot('12-garage'); await p.click('[data-testid="world-garage"]');
}
if (set === 'extra') {
  await cam('02-residential', [-70, 9, -60], [-10, 3, -120]);
  await cam('06-waterfront', [-300, 16, -590], [-390, 0, -640]);
  await p.evaluate(() => window.__worldScene.freeCam(null));
  await p.evaluate(() => window.__worldScene.teleport(-36.8, 175, Math.PI)); await sleep(800);
  await p.evaluate(() => { const s = window.__worldScene; s.input.throttle = 1; s.advance(1.6); s.input.throttle = 0; }); await sleep(2500); await shot('10-dealership');
  await p.evaluate(() => window.__worldScene.teleport(-200, -640, 0)); await sleep(1200);
  await p.evaluate(() => document.querySelector('[data-testid="world-map"]')?.click()); await sleep(1500); await shot('map-3-all-unlocked');
}
if (set === 'cam') {
  const click = () => p.evaluate(() => document.querySelector('[data-testid="world-cam"]')?.click());
  await p.evaluate(() => window.__worldScene.teleport(0, 60, 0)); await sleep(1500);
  await shot('cam-1-regular'); await click(); await sleep(1800); await shot('cam-2-zoomed-out'); await click(); await sleep(1800); await shot('cam-3-first-person');
  await p.keyboard.press('KeyC'); await sleep(800); console.log('after C key, saved cam:', await p.evaluate(() => JSON.parse(localStorage.getItem('pricelife.world.v1')).cam));
  await click(); await click(); await p.evaluate(() => window.__worldScene.exitVehicle()); await sleep(800); await click(); await click(); await sleep(1500); await shot('cam-4-first-person-on-foot');
}
if (set === 'map') {
  await p.evaluate(() => window.__worldScene.teleport(0, -300, 0.6)); await sleep(1200);
  await p.click('[data-testid="world-map"]'); await sleep(1500); await shot('map-1');
  // drag to pan + wheel zoom
  const box = await (await p.$('[data-testid="world-map-canvas"]')).boundingBox();
  const mx = box.x + box.width / 2, my = box.y + box.height / 2;
  await p.mouse.move(mx, my); await p.mouse.down(); await p.mouse.move(mx, my + 260, { steps: 8 }); await p.mouse.up(); await sleep(300);
  await p.mouse.wheel(0, -500); await sleep(500); await shot('map-2-panned-zoomed');
  await p.click('[data-testid="world-map-close"]'); await sleep(400); console.log('map closed', !(await p.$('[data-testid="world-map-screen"]')));
}
const st = await p.evaluate(() => window.__worldStats?.());
console.log(JSON.stringify({ kind, set, loadS, st, errors: errs }, null, 1));
await b.close();
