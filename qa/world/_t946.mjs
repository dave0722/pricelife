import { chromium } from 'playwright';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)); const O = '/workspace/world-proof/v4/t946/'; const URL0 = process.env.URL0 ?? 'http://127.0.0.1:8193/';
const L = (...a) => console.log(new Date().toTimeString().slice(0, 8), ...a);
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
async function session(nw, tag) {
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, serviceWorkers: 'block' });
  const p = await ctx.newPage(); p.on('pageerror', (e) => console.log('PAGEERR', e.message));
  await p.goto(URL0); await p.waitForFunction(() => typeof window.__goQA === 'function', null, { timeout: 180000 }); await sleep(1000);
  await p.evaluate((nw) => { window.__worldNetWorth = nw; window.__goQA('world'); }, nw); await p.waitForFunction(() => window.__worldScene && window.__worldLoaded, null, { timeout: 700000 }); await sleep(3000);
  await p.evaluate(() => window.__worldScene.setVehicle('kei-van')); await sleep(3000);
  await p.evaluate(() => window.__worldScene.qaTeleport(-84, -1880, Math.PI / 2)); await sleep(5000);
  const camGate = () => p.evaluate(() => { const s = window.__worldScene; const q = s.pose(); s.freeCam([q.x + 4, q.y + 7, q.z + 16], [-118, q.y + 1.2, -1880]); });
  await camGate(); await sleep(2500); await p.screenshot({ path: `${O}${tag}-1-gate.png`, timeout: 300000 }); L(tag, 'shot gate');
  // drive straight at the barrier at ~36 km/h from 10 m out
  await p.evaluate(() => { const s = window.__worldScene; s.freeCam(null); s.qaTeleport(-106, -1880, Math.PI / 2); s.qaSpeed(10); }); await p.keyboard.down('KeyW'); let minX = 0; for (let i = 0; i < 16; i++) { await sleep(600); const x = (await p.evaluate(() => window.__worldScene.pose())).x; minX = Math.min(minX, x); } await p.keyboard.up('KeyW'); await sleep(500); L(tag, 'furthest west reached x', minX.toFixed(1), '(gate line x=-118)');
  const q = await p.evaluate(() => window.__worldScene.pose()); L(tag, 'after driving west at the gate: x', q.x.toFixed(1), 'z', q.z.toFixed(1), q.x < -120 ? 'INSIDE the airport' : 'held at the gate');
  await camGate(); await sleep(1500); await p.screenshot({ path: `${O}${tag}-2-drive-at-gate.png`, timeout: 300000 }); L(tag, 'shot drive');
  await p.evaluate(() => window.__worldScene.freeCam(null)); await p.getByTestId('world-map').click({ force: true }).catch(() => {}); await sleep(2500); await p.screenshot({ path: `${O}${tag}-3-map.png`, timeout: 300000 }); L(tag, 'shot map');
  await p.mouse.click(355, 38); await sleep(1200);
  return p;
}
if (!process.env.SKIP_LOCKED) await session(19_000_000_000, 'locked');
const p = await session(20_000_000_000, 'open');
// walk up to the parked helicopter and fly it
const parked = await p.evaluate(() => window.__worldScene.qaParked().filter((c) => c.x < -100 && c.z < -1800 && c.z > -2050)); L('parked aircraft', JSON.stringify(parked));
const heli = parked.find((c) => c.model === 'utility-helicopter') ?? parked[0];
if (heli) { await p.evaluate(() => window.__worldScene.setVehicle('walk')); await sleep(2000); await p.evaluate(([x, z]) => window.__worldScene.qaTeleport(x + 3.2, z + 1, 0), [heli.x, heli.z]); await sleep(2500); L('interact target', JSON.stringify(await p.evaluate(() => window.__worldScene.qaState().mode)));
  await p.evaluate(() => window.__worldScene.interact()); await sleep(10000); L('state', JSON.stringify(await p.evaluate(() => { const s = window.__worldScene.qaState(); return { mode: s.mode, veh: s.veh }; })));
  await p.keyboard.down('KeyR'); await sleep(8000); await p.keyboard.down('KeyW'); await sleep(8000); await p.keyboard.up('KeyW'); await p.keyboard.up('KeyR');
  await p.evaluate(() => { const s = window.__worldScene; const q = s.pose(); s.freeCam([q.x + 18, q.y + 6, q.z + 18], [q.x, q.y, q.z]); }); await sleep(1500);
  const q = await p.evaluate(() => window.__worldScene.pose()); L('flying: y', q.y.toFixed(0), 'speed', (q.speed * 3.6).toFixed(0), 'km/h');
  await p.screenshot({ path: `${O}open-4-flying.png`, timeout: 300000 }); L('shot flying'); }
await b.close();
