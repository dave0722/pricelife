// Seated rider posture (David, Nov 26 12:45 AM: "less hunched, looking forward"): side / 3/4 close-ups in the garage, the
// rig's lean and limb errors (hands on the grips, feet on the pedals). Serve an E2E build, then BASE=... node qa/pose-shots.mjs.
// Every non-127.0.0.1 request is aborted; service workers blocked.
import { chromium } from 'playwright';
const OUT = process.env.OUT || '/workspace/rr-work/app12'; const BASE = process.env.BASE || 'http://127.0.0.1:8097';
const TAG = process.env.TAG || ''; const G = JSON.parse(process.env.G || '{}'); const VIEWS = (process.env.VIEWS || 'side,34').split(',');
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const FORT = { bike: 700000, roadbike: 2500000, moped: 6000000, sportbike: 16000000, kick: 9000, skate: 20000, longboard: 60000 };
for (const ride of (process.env.J || 'roadbike').split(',')) {
  const save = { version: 2, createdAt: Date.now() - 86400000 * 3, profile: { characterId: 'char1', nickname: 'David', onboarded: true }, fortune: FORT[ride] ?? 2e9, highestTierSeen: 9, rideFloor: 0, rideRev: 3, tierRev: 2,
    settings: { sound: false, haptics: false, reducedMotion: false, quality: 'auto', theme: 'neon', pushPrompted: true }, road: { cash: 0, garage: {}, runs: 1, bestKm: 0, rarity: {}, ride, lastRide: ride, maxRide: ride } };
  const ctx = await b.newContext({ viewport: { width: 390, height: 600 }, deviceScaleFactor: 1.5, serviceWorkers: 'block' });
  await ctx.route('**/*', (r) => (/^http:\/\/127\.0\.0\.1/.test(r.request().url()) ? r.continue() : r.abort()));
  await ctx.addInitScript(([js, g]) => { Object.assign(globalThis, g); if (!sessionStorage.getItem('seeded')) { localStorage.clear(); localStorage.setItem('pricelife.save.v1', js); sessionStorage.setItem('seeded', '1'); } }, [JSON.stringify(save), G]);
  const p = await ctx.newPage(); p.on('pageerror', (e) => console.log('PAGEERR', e.message));
  await p.goto(BASE + '/'); await p.waitForSelector('[data-testid="btn-play"]', { timeout: 60000 }); await sleep(400); await p.click('[data-testid="btn-play"]');
  await p.waitForSelector('[data-testid="map-footer"]', { timeout: 60000 }); await sleep(800);
  await p.click('[data-testid="btn-road"]'); await p.waitForFunction(() => window.__roadStats && window.__roadStats().frames > 5, null, { timeout: 120000 }); await sleep(800);
  await p.click('[data-testid="road-btn-garage"]'); await sleep(2500);
  console.log(ride, TAG, JSON.stringify(await p.evaluate(() => { const r = window.__roadRig; return r && { mode: r.mode, lean: r.lean, reach: r.reach, z: r.z, limbs: r.limbs, ...(globalThis.__probe ? { probe: r.probe } : {}) }; })));
  const ui = await p.addStyleTag({ content: 'body * { visibility: hidden !important; } canvas { visibility: visible !important; }' });
  const V = { side: [Math.PI / 2 + 0.35, [0, 1.1, 3.6, 0.9]], side2: [-Math.PI / 2 + 0.35, [0, 1.1, 3.6, 0.9]], 34: [0.35 + 0.75, [0.5, 1.5, 3.4, 0.9]] };
  for (const v of VIEWS) { const [yaw, cam] = V[v];
    await p.evaluate(([y, c]) => { globalThis.__roadYaw = y; globalThis.__roadCam = c; }, [yaw, cam]); await sleep(1800);
    await p.screenshot({ path: `${OUT}/${ride}${TAG}-${v}.png`, timeout: 240000 }); }
  await ui.evaluate((n) => n.remove());
  await ctx.close();
}
await b.close();
