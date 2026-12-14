// t926u/t928u QA: HUD, map, Use pop-up, Price Hunt reveal + collection + duplicate, delivery accept/pickup/deliver, wallet, persistence.
import { chromium } from 'playwright';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const H = '/workspace/world-proof/v3/hud/', E = '/workspace/world-proof/v3/econ/';
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, serviceWorkers: 'block' });
await ctx.route('**/*', (r) => (/^http:\/\/(127\.0\.0\.1|localhost)/.test(r.request().url()) ? r.continue() : r.abort()));
const p = await ctx.newPage(); p.on('pageerror', (e) => console.log('PAGEERR', e.message));
const shot = async (f) => { await p.screenshot({ path: f, timeout: 240000 }); console.log('shot', f); };
const txt = async (id) => p.evaluate((id) => document.querySelector(`[data-testid="${id}"]`)?.innerText?.replace(/\n/g, ' ') ?? null, id);
const tap = async (id) => { await p.evaluate((id) => document.querySelector(`[data-testid="${id}"]`).click(), id); };
const waitId = (id, t = 240000) => p.waitForFunction((id) => !!document.querySelector(`[data-testid="${id}"]`), id, { timeout: t });
async function boot() { await p.goto('http://127.0.0.1:8191/'); await p.waitForFunction(() => typeof window.__goQA === 'function', null, { timeout: 120000 }); await sleep(1200); }
async function openWorld() { await p.evaluate(() => window.__goQA('world')); await p.waitForFunction(() => window.__worldScene && !document.querySelector('[data-testid="world-loading"]'), null, { timeout: 400000 }); await sleep(2500); }
const tp = (x, z, h = 0) => p.evaluate(([x, z, h]) => window.__worldScene.qaTeleport(x, z, h), [x, z, h]);
await boot();
await p.evaluate(() => window.__goQA('map')); await waitId('btn-world', 60000); await sleep(2200); await shot(H + '0-home-world-tile-glow.png');
await openWorld();
await shot(H + '1-hud-on-foot.png');
const D = await p.evaluate(() => ({ hunts: window.__worldData.hunts.filter((h) => h.district === 'starter').map((h) => ({ id: h.id, name: h.name, price: h.price, x: h.spot.x, z: h.spot.z })), board: window.__worldData.board('starter'), c: window.__worldData.contracts.filter((c) => c.district === 'starter').map((c) => ({ id: c.id, type: c.type, minSeconds: c.minSeconds, p: c.pickup, s: c.stops })) }));
console.log(JSON.stringify(D.hunts.map((h) => [h.name, h.price])), JSON.stringify(D.c.map((c) => [c.id, c.type, c.minSeconds])));
// 1) Price Hunt: Use pop-up -> guess -> reveal
const h1 = D.hunts[0]; await tp(h1.x, h1.z + 1.5, 0); await waitId('world-interact'); await sleep(2500);
console.log('use label:', await txt('world-interact')); await shot(H + '2-use-popup-price-hunt.png');
await tap('world-interact'); await waitId('world-hunt-sheet');
const guess = Math.round(h1.price * 1.03 * 100) / 100; await p.fill('[data-testid="world-hunt-input"]', String(guess)); await tap('world-hunt-submit');
await waitId('world-hunt-tier'); await sleep(800);
console.log('reveal:', await txt('world-hunt-reveal')); await shot(E + '1-hunt-complete-accuracy-cash.png');
await tap('world-hunt-done'); await sleep(2500);
console.log('cash after hunt:', await txt('world-cash'), await txt('world-networth-value'));
// 2) the rest of the Starter collection (programmatic guesses, same code path), last one reveals the collection bonus
for (const h of D.hunts.slice(1, -1)) await p.evaluate(([id, g]) => { const a = window.__worldAct.current; a.guess(window.__worldData.hunts.find((x) => x.id === id), g); }, [h.id, h.price * 1.12]), await sleep(300);
const hl = D.hunts[D.hunts.length - 1]; await tp(hl.x, hl.z + 1.5, 0); await waitId('world-interact'); await sleep(1500); await tap('world-interact'); await waitId('world-hunt-sheet');
await p.fill('[data-testid="world-hunt-input"]', String(hl.price)); await tap('world-hunt-submit'); await waitId('world-hunt-tier'); await sleep(800);
console.log('collection reveal:', await txt('world-hunt-reveal')); await shot(E + '2-collection-complete.png'); await tap('world-hunt-done'); await sleep(500);
// 3) duplicate claim blocked
await p.evaluate(([id, g]) => { const a = window.__worldAct.current; a.setHunt(window.__worldData.hunts.find((x) => x.id === id)); }, [h1.id]); await waitId('world-hunt-sheet');
await p.fill('[data-testid="world-hunt-input"]', String(h1.price)); await tap('world-hunt-submit'); await waitId('world-hunt-tier'); await sleep(600);
console.log('duplicate:', await txt('world-hunt-cash')); await shot(E + '3-duplicate-claim-blocked.png'); await tap('world-hunt-done');
// 4) delivery: board -> accept -> pickup -> deliver
await tp(D.board.x, D.board.z + 1.5, 0); await waitId('world-interact'); await sleep(1500); console.log('use label:', await txt('world-interact'));
await tap('world-interact'); await waitId('world-job-board'); await sleep(500); await shot(E + '4-delivery-board.png');
const job = D.c.find((c) => c.type === 'standard'); await tap(`world-job-accept-${job.id}`); await sleep(1500);
console.log('objective:', await txt('world-objective')); await shot(E + '5-delivery-accepted-mission-route.png');
const t0 = Date.now();
await tp(job.p.x, job.p.z + 1, 0); await p.waitForFunction(() => /LOAD/i.test(document.querySelector('[data-testid="world-interact"]')?.innerText ?? ''), null, { timeout: 240000 }); await sleep(1500);
await tap('world-interact'); await sleep(2500); console.log('after pickup:', await txt('world-objective')); await shot(E + '6-cargo-loaded.png');
const wait = job.minSeconds * 1000 - (Date.now() - t0) + 1500; if (wait > 0) await sleep(wait);
await tp(job.s[0].x, job.s[0].z + 1, 0); await p.waitForFunction(() => /DELIVER/i.test(document.querySelector('[data-testid="world-interact"]')?.innerText ?? ''), null, { timeout: 240000 }); await sleep(1500);
await tap('world-interact'); await sleep(400); await shot(E + '7-delivered-cash-reward.png'); console.log('after deliver:', await txt('world-objective'), await txt('world-cash'));
await sleep(2500);
// 5) wallet (balance + net worth + history)
await tap('world-cash-box'); await waitId('world-wallet'); await sleep(600); console.log('wallet:', (await txt('world-wallet')).slice(0, 400)); await shot(E + '8-wallet-balance-networth-history.png'); await tap('world-wallet-close');
// 6) map with a waypoint + menu
await tap('world-map'); await waitId('world-map-canvas'); await sleep(1500); await p.mouse.click(250, 330); await sleep(2500); console.log('route:', await txt('world-map-myroute')); await shot(H + '3-full-map-waypoint.png'); await tap('world-map-close');
await tap('world-menu-btn'); await waitId('world-menu'); await sleep(500); await shot(H + '4-menu.png'); await p.mouse.click(30, 700);
// 7) persistence after reload
const before = await txt('world-cash');
await boot(); await openWorld(); const after = await txt('world-cash'); console.log('persist cash', before, '->', after);
await tap('world-cash-box'); await waitId('world-wallet'); await sleep(500); await shot(E + '9-persisted-after-reload.png');
await b.close();
