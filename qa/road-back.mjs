// Back paths in Price Ride (David, Nov 26 12:45 AM): browser back from Games returns to the Price Ride menu (RESUME), never a
// live question; back in a run / garage / popover steps to the menu; back on the menu goes Home. Non-127.0.0.1 requests aborted.
import { chromium } from 'playwright';
const BASE = process.env.BASE || 'http://127.0.0.1:8097';
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const save = { version: 2, createdAt: Date.now() - 86400000 * 3, profile: { characterId: 'char1', nickname: 'David', onboarded: true }, fortune: 2500000, highestTierSeen: 9, rideFloor: 0, rideRev: 3, tierRev: 2,
  settings: { sound: false, haptics: false, reducedMotion: true, quality: 'low', theme: 'neon', pushPrompted: true }, road: { cash: 0, garage: {}, runs: 1, bestKm: 0, rarity: {} } };
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
await ctx.route('**/*', (r) => (/^http:\/\/127\.0\.0\.1/.test(r.request().url()) ? r.continue() : r.abort()));
await ctx.addInitScript((js) => { if (!sessionStorage.getItem('seeded')) { localStorage.clear(); localStorage.setItem('pricelife.save.v1', js); sessionStorage.setItem('seeded', '1'); } }, JSON.stringify(save));
const p = await ctx.newPage(); p.on('pageerror', (e) => console.log('PAGEERR', e.message));
let bad = 0; const vis = (id) => p.locator(`[data-testid="${id}"]`).first().isVisible().catch(() => false);
const expect = async (tag, id, no) => { await sleep(1500); const ok = await vis(id); const leak = no ? await vis(no) : false; console.log(tag, ok && !leak ? 'OK' : 'FAIL', id, no ? `${no}=${leak}` : ''); if (!ok || leak) bad++; };
await p.goto(BASE + '/'); await p.waitForSelector('[data-testid="btn-play"]', { timeout: 60000 }); await sleep(400); await p.click('[data-testid="btn-play"]');
await p.waitForSelector('[data-testid="map-footer"]', { timeout: 60000 }); await sleep(600);
await p.click('[data-testid="btn-road"]'); await p.waitForSelector('[data-testid="road-play"]', { timeout: 120000 }); await sleep(800);
await p.click('[data-testid="road-play"]'); await p.waitForSelector('[data-testid="road-timer"]', { timeout: 30000 }); console.log('in question');
await p.goBack(); await expect('back in a run ->', 'road-play', 'road-timer');
await p.click('[data-testid="road-btn-games"]'); await expect('games ->', 'screen-minigames');
await p.goBack(); await expect('back from Games ->', 'road-play', 'road-timer');
await p.click('[data-testid="road-btn-garage"]'); await sleep(1200); await p.goBack(); await expect('back from Garage ->', 'road-play');
await p.click('[data-testid="road-goal-btn"]'); await sleep(1000); await p.goBack(); await expect('back from the popover ->', 'road-play');
await p.goBack(); await expect('back from the menu ->', 'map-footer');
await p.click('[data-testid="btn-road"]'); await expect('Home tile with a saved run ->', 'road-play', 'road-timer');
const t = await p.locator('[data-testid="road-play"]').first().innerText(); console.log('menu button:', t.trim()); if (!/RESUME/.test(t)) bad++;
await p.click('[data-testid="road-play"]'); await expect('RESUME ->', 'road-timer');
console.log('BACK ISSUES', bad); await b.close();
