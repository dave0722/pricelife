// t1041u: land a helicopter on a building roof, EXIT, stand on it, walk off the edge. Offline (non-local requests aborted), phone viewport.
// node qa/world-roofs/land.mjs <port> <outdir> [x z] [night=1]   (default: the hospital roof)
import { chromium } from 'playwright'; import fs from 'fs';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)); const [port, out, X0, Z0, night = '1'] = process.argv.slice(2); fs.mkdirSync(out, { recursive: true });
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, serviceWorkers: 'block', isMobile: true, hasTouch: true });
await ctx.route('**/*', (r) => (/^http:\/\/(127\.0\.0\.1|localhost)/.test(r.request().url()) ? r.continue() : r.abort()));
await ctx.addInitScript(() => { window.__worldQA = true; window.__worldNetWorth = 2e12; localStorage.setItem('pricelife.world.v1', JSON.stringify({ unlocked: [], quality: 'low', previewUnlocked: ['suburban', 'downtown', 'hills', 'island', 'elite', 'airport'] })); });
const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push('pageerror: ' + e.message));
await p.goto(`http://127.0.0.1:${port}/?unlockAll=1`, { waitUntil: 'domcontentloaded' });
await p.waitForFunction(() => typeof window.__openWorld === 'function', null, { timeout: 120000 }); await sleep(800);
await p.evaluate(() => window.__openWorld()); await p.waitForFunction(() => window.__worldLoaded === true, null, { timeout: 600000 }); await sleep(2500);
const S = (f, a) => p.evaluate(f, a); const pose = () => S(() => { const s = window.__worldScene.pose(); return { x: +s.x.toFixed(2), z: +s.z.toFixed(2), y: +s.y.toFixed(2), sp: +s.speed.toFixed(1), mode: s.mode, hud: document.querySelector('[data-testid="world-flight-mode"]')?.textContent ?? null }; });
await S(() => { window.__worldScene.setTimeScale(0); window.__worldScene.setQuality('low'); });
await S((n) => window.__worldScene.setHour(n === '1' ? 22 : 12), night);
// the hospital: the tallest deck within 25 m of (-862, 275) unless x z are given
const T = await S(([x0, z0]) => { const ds = window.__allDecks.filter((d) => Math.hypot((d.minX + d.maxX) / 2 - x0, (d.minZ + d.maxZ) / 2 - z0) < 25); const hi = ds.reduce((a, d) => (!a || d.top > a.top ? d : a), null); return hi && { x: (hi.minX + hi.maxX) / 2, z: (hi.minZ + hi.maxZ) / 2, top: hi.top, n: ds.length, w: hi.maxX - hi.minX, d: hi.maxZ - hi.minZ, h: hi.obb?.h ?? 0 }; }, [X0 ? +X0 : -862, Z0 ? +Z0 : 275]);
console.log('roof deck', JSON.stringify(T)); const res = { deck: T };
await S(() => window.__worldScene.setVehicle('utility-helicopter')); await sleep(5000);
await S(([x, z, y, h]) => window.__worldScene.qaTeleport(x, z, h, y), [T.x, T.z, T.top + 9, T.h]); await sleep(1500); res.hover = await pose(); console.log('hover', JSON.stringify(res.hover));
await p.keyboard.down('KeyF'); let ps; for (let i = 0; i < 80; i++) { await sleep(250); ps = await pose(); if (ps.y <= T.top + 1.0) break; } await sleep(1500); ps = await pose(); await p.keyboard.up('KeyF'); await sleep(1200); res.landed = await pose(); console.log('landed', JSON.stringify(res.landed), 'roof', T.top);
await S(([x, y, z]) => window.__worldScene.freeCam([x + 16, y + 6, z + 18], [x, y + 1, z]), [res.landed.x, res.landed.y, res.landed.z]); await sleep(2500); await p.screenshot({ path: `${out}/1-landed.png` });
await S(() => window.__worldScene.freeCam(null)); await sleep(500);
const eb = await p.$('[data-testid="world-exit"]'); const bb = await eb.boundingBox(); await p.touchscreen.tap(bb.x + bb.width / 2, bb.y + bb.height / 2); const fall = []; for (let i = 0; i < 24; i++) { await sleep(120); fall.push(await pose()); } await sleep(2000); res.afterExit = await pose(); console.log('after exit', JSON.stringify(res.afterExit)); res.fall = fall.map((f) => [f.x, f.z, f.y]);
await S(([x, y, z, hx, hz]) => { const mx = (x + hx) / 2, mz = (z + hz) / 2; window.__worldScene.freeCam([mx - 3, y + 7, mz + 15], [mx, y + 1.4, mz]); }, [res.afterExit.x, res.afterExit.y, res.afterExit.z, res.landed.x, res.landed.z]); await sleep(2500); await p.screenshot({ path: `${out}/2-standing-on-roof.png` }); await S(() => window.__worldScene.freeCam(null));
// walk (forward) until he leaves the roof: y must drop (gravity), never fall through while on it
const ys = []; await p.keyboard.down('KeyW'); for (let i = 0; i < 90; i++) { await sleep(200); const q = await pose(); ys.push(q.y); if (q.y < T.top - 3) break; } await p.keyboard.up('KeyW'); await sleep(800); res.walk = { minY: Math.min(...ys), startY: ys[0], endY: ys[ys.length - 1] }; res.end = await pose(); console.log('walk', JSON.stringify(res.walk), 'end', JSON.stringify(res.end));
res.errors = errs.slice(0, 5); fs.writeFileSync(`${out}/result.json`, JSON.stringify(res, null, 1)); console.log(JSON.stringify({ errors: errs.slice(0, 5) })); await b.close();
