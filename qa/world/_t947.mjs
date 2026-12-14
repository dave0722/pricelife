import { chromium } from 'playwright';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)); const O = '/workspace/world-proof/v4/t947/'; const URL0 = process.env.URL0 ?? 'http://127.0.0.1:8193/';
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, serviceWorkers: 'block' });
const p = await ctx.newPage(); p.on('pageerror', (e) => console.log('PAGEERR', e.message)); p.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') console.log('CONSOLE', m.text().slice(0, 200)); });
const L = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);
async function boot() { await p.waitForFunction(() => typeof window.__goQA === 'function', null, { timeout: 180000 }); await sleep(1000);
  await p.evaluate(() => window.__goQA('world')); await p.waitForFunction(() => window.__worldScene && window.__worldLoaded, null, { timeout: 700000 }); await sleep(2000); }
await p.goto(URL0); await boot();
await p.evaluate(() => { localStorage.removeItem('pricelife.world.damage.v2'); }); await p.evaluate(() => window.__worldScene.setVehicle('kei-van')); await sleep(4000);
await p.evaluate(() => window.__worldScene.qaTeleport(-238.6, 40, 0)); await sleep(1500);
// cam(r, up, f): camera at car + right*r + up + fwd*f, looking at the car body
const cam = (r, up, f) => p.evaluate(([r, up, f]) => { const s = window.__worldScene; const q = s.pose(); const h = q.heading; const fx = -Math.sin(h), fz = -Math.cos(h), rx = Math.cos(h), rz = -Math.sin(h); s.freeCam([q.x + rx * r + fx * f, q.y + up, q.z + rz * r + fz * f], [q.x, q.y + 0.9, q.z]); }, [r, up, f]);
const shot = async (n) => { await sleep(500); await p.screenshot({ path: `${O}${n}.png`, timeout: 300000 }); L('shot', n); };
const imp = async (name, r, f, v) => { const o = await p.evaluate(([r, f, v]) => JSON.parse(JSON.stringify(window.__worldScene.qaImpact(r, f, v))), [r, f, v]); L('IMPACT', name, JSON.stringify({ sev: o?.sev, last: o?.last, cond: o?.cond, vis: o?.vis, eff: o?.eff })); return o; };
await cam(2.6, 1.5, 5.2); await shot('00-before-front34');
await cam(-2.6, 1.6, -5.4); await shot('01-before-rear34');
await imp('minor front 5 m/s', 0, 1, 5); await imp('tiny bump 3 m/s', 0, 1, 3);
await imp('heavy front 16 m/s', 0.05, 1, 16); await cam(2.6, 1.5, 5.2); await shot('02-heavy-front');
await imp('heavy rear 16 m/s', -0.1, -1, 16); await cam(-2.6, 1.6, -5.4); await shot('03-heavy-rear');
await imp('moderate right side 11 m/s', 1, 0.1, 11); await imp('heavy right side 15 m/s', 1, -0.05, 15); await cam(5.5, 1.4, 0.3); await shot('04-right-side');
await imp('heavy FL corner 16 m/s', -0.8, 0.8, 16); await cam(-3.4, 1.2, 3.6); await shot('05-FL-corner-wheel');
await imp('severe RR corner 22 m/s', 0.8, -0.8, 22); await cam(3.4, 1.2, -3.8); await shot('06-RR-corner-flat');
for (let i = 0; i < 4; i++) await imp('severe front #' + (i + 1), 0.1 * i - 0.15, 1, 21);
await sleep(2500); await cam(3, 2, 6.5); await shot('07-multi-front-wrecked-smoke');
const before = await p.evaluate(() => JSON.parse(JSON.stringify(window.__worldScene.qaDamage()))); L('STATE', JSON.stringify({ key: before.key, cond: before.state.condition, hits: before.state.hits.length, eff: before.eff, vis: before.vis }));
// exit + re-enter
L('exit', await p.evaluate(() => window.__worldScene.exitVehicle())); await sleep(6000); L('state', JSON.stringify(await p.evaluate(() => window.__worldScene.qaState()))); await p.evaluate(() => window.__worldScene.interact()); await sleep(9000);
const re = await p.evaluate(() => { const s = window.__worldScene; return { st: s.qaState(), d: JSON.parse(JSON.stringify(s.qaDamage())) }; }); L('RE-ENTER', re.st.mode, 'hits', re.d.state.hits.length, 'cond', re.d.state.condition);
// camera mode change
await p.evaluate(() => { window.__worldScene.freeCam(null); }); await p.keyboard.press('KeyC'); await sleep(800); await p.keyboard.press('KeyC'); await sleep(800); await p.keyboard.press('KeyC'); await sleep(800);
// reload
await p.reload({ waitUntil: 'commit' }); await boot(); await p.evaluate(() => window.__worldScene.setVehicle('kei-van')); await sleep(4000); await p.evaluate(() => window.__worldScene.qaTeleport(-238.6, 40, 0)); await sleep(1500);
const rl = await p.evaluate(() => JSON.parse(JSON.stringify(window.__worldScene.qaDamage()))); L('RELOAD', 'hits', rl.state.hits.length, 'cond', rl.state.condition, 'dead', rl.eff.dead, 'vis', JSON.stringify(rl.vis));
await cam(2.6, 1.5, 5.2); await shot('08-after-reload-front34');
// tow to the garage + repair UI
await p.evaluate(() => { window.__worldScene.freeCam(null); window.__worldScene.tow(); }); await sleep(2500); await p.evaluate(() => window.__worldScene.interact()); await sleep(3000); await shot('09-garage-repair-ui');
const btn = p.getByTestId('world-repair'); L('repair btn', await btn.count()); if (await btn.count()) { await btn.click({ force: true }).catch((e) => L('click err', e.message)); await sleep(2000); }
let rep = await p.evaluate(() => JSON.parse(JSON.stringify(window.__worldScene.qaDamage()))); if (rep.state.condition < 100) { L('UI repair not applied (cash?) -> api repair'); await p.evaluate(() => window.__worldScene.repair()); await sleep(1000); rep = await p.evaluate(() => JSON.parse(JSON.stringify(window.__worldScene.qaDamage()))); }
L('REPAIRED', 'cond', rep.state.condition, 'hits', rep.state.hits.length, 'dead', rep.eff.dead);
await p.evaluate(() => { const c = document.querySelector('[data-testid="world-garage-sheet"]'); }); await p.keyboard.press('Escape').catch(() => {});
await cam(2.6, 1.5, 5.2); await shot('10-after-repair-front34');
await b.close();
