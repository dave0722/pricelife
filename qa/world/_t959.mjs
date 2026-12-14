import { chromium } from 'playwright';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)); const O = process.env.O || '/workspace/world-proof/v4/t959/'; const URL0 = process.env.URL0 || 'http://127.0.0.1:8198/';
const L = (...a) => console.log(new Date().toTimeString().slice(0, 8), ...a);
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, serviceWorkers: 'block' });
const p = await ctx.newPage(); p.on('pageerror', (e) => console.log('PAGEERR', e.message));
await p.goto(URL0); await p.waitForFunction(() => typeof window.__goQA === 'function', null, { timeout: 120000 }); await sleep(1000);
await p.evaluate(() => { localStorage.setItem('pricelife.world.v1', JSON.stringify({ unlocked: [], previewUnlocked: ['suburban', 'downtown', 'hills', 'airport'] })); window.__worldNetWorth = 20e9; window.__goQA('world'); });
await p.waitForFunction(() => window.__worldScene && window.__worldLoaded, null, { timeout: 700000 }); await sleep(2000);
await p.evaluate(() => { window.__worldScene.setQuality('high'); window.__worldScene.setTimeOfDay('day'); });
const shot = async (n) => { await p.screenshot({ path: `${O}${n}.png`, timeout: 300000 }); L('shot', n); };
const only = (process.env.ONLY || 'map,3d,match').split(',');
const openMap = async () => { await p.evaluate(() => window.__worldScene.freeCam(null)); await p.getByTestId('world-map').click({ force: true }); await p.waitForFunction(() => !!window.__worldMapView, null, { timeout: 120000 }); await sleep(4000); };
const view = async (cx, cz, s) => { await p.evaluate(([cx, cz, s]) => Object.assign(window.__worldMapView, { cx, cz, s }), [cx, cz, s]); await sleep(2500); };
const tapWorld = async (x, z) => { const v = await p.evaluate(() => ({ ...window.__worldMapView })); await p.mouse.click(v.W / 2 + (x - v.cx) * v.s, v.H / 2 + (z - v.cz) * v.s); await sleep(2500); };
if (only.includes('map')) {
  await p.evaluate(() => window.__worldScene.qaTeleport(-60, -212, Math.PI / 2)); await sleep(1500);
  await openMap();
  for (const [n, cx, cz, s] of [['map-1-full-world', 0, -910, 0.315], ['map-2-mainland-irregular-coast', 0, -560, 0.56], ['map-3-downtown-freeway-industrial', 150, -700, 1.05], ['map-4-suburbs-river-culdesacs-park', -40, -330, 1.15],
    ['map-5-luxury-hills-tunnel-airport', 20, -1060, 0.9], ['map-6-billionaire-island-in-water', 0, -1580, 0.62], ['map-7-bridge-and-strait', 0, -1340, 1.25], ['map-8-airport-runway-taxiways-terminal-hangars', 160, -1066, 1.7]]) { await view(cx, cz, s); await shot(n); }
  await view(-100, -330, 1.0); await tapWorld(-176, -400); await shot('map-9-waypoint-willow-close-culdesac');
  await view(-40, -900, 0.36); await tapWorld(-250, -1560); await shot('map-10-route-follows-roads-over-bridge');
  await view(0, -1450, 0.62); const hit = await p.evaluate(() => { const v = window.__worldMapView; return { v: { ...v } }; });
  await tapWorld(-60, -1540); await shot('map-11-district-card-island-locked');
  await p.getByTestId('world-map-filter-dealers').click({ force: true }); await p.getByTestId('world-map-filter-hunts').click({ force: true }); await p.getByTestId('world-map-filter-player').click({ force: true }); await view(0, -600, 0.45); await shot('map-12-filters-dealers-hunts-player-off');
  await p.getByTestId('world-map-filter-dealers').click({ force: true }); await p.getByTestId('world-map-filter-hunts').click({ force: true }); await p.getByTestId('world-map-filter-player').click({ force: true }); await view(0, -600, 0.3); await shot('map-13-clusters-zoomed-out');
  await p.getByTestId('world-map-close').click({ force: true }); await sleep(1500);
  await p.evaluate(() => window.__worldScene.freeCam(null)); await sleep(3000); await shot('map-14-hud-minimap-route');
}
if (only.includes('3d')) {
  for (const [pos, look, n] of [[[-60, 40, -220], [-120, 0, -310], '3d-1-river-bridge-maple-ave'], [[-150, 70, -330], [-180, 0, -400], '3d-2-culdesac-willow-close'], [[330, 80, -600], [300, 5, -720], '3d-3-harbor-industrial'],
    [[-560, 90, -500], [-360, 0, -700], '3d-4-west-coast-bays'], [[-420, 140, -1200], [0, 20, -1360], '3d-5-main-bridge-strait'],
    [[262, 50, -1040], [226, 41, -1062], 'airport-3d-1-security-gate'], [[118, 70, -900], [120, 40, -1080], 'airport-3d-2-runway'], [[230, 60, -1000], [160, 40, -1080], 'airport-3d-3-parked-aircraft-apron']]) {
    await p.evaluate(([a, c]) => window.__worldScene.freeCam(a, c), [pos, look]); await sleep(7000); await shot(n); }
  await p.evaluate(() => window.__worldScene.freeCam(null));
}
if (only.includes('match')) {
  await p.evaluate(() => { window.__worldScene.qaTeleport(120, -640, Math.PI / 4); }); await sleep(6000); await shot('match-a-3d');
  await openMap(); await view(120, -640, 1.6); await shot('match-b-map'); await p.getByTestId('world-map-close').click({ force: true });
}
await b.close(); L('done');
