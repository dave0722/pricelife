// preview ?ride=<id> links: the ride opens, the save in localStorage is untouched, no write RPCs leave the page
import { chromium } from 'playwright';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const BASE = 'https://pricelife-preview.pricelife.workers.dev';
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
for (const ride of (process.env.RIDES || 'heli,propplane,jet,fighter,rocket,spaceplane').split(',')) {
  const ctx = await b.newContext({ viewport: { width: 412, height: 915 }, serviceWorkers: 'block' });
  const writes = []; ctx.on('request', (r) => { const u = r.url(); if (/supabase/.test(u) && r.method() !== 'GET' && !/lb_board|lb_wealth_board|lb_percentile|lb_check_name|lb_whoami|road_item_rarity|showdown_server_now/.test(u)) writes.push(u.replace(/^https:\/\/[^/]+/, '')); });
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.route(BASE + '/__blank', (r) => r.fulfill({ contentType: 'text/html', body: '<html></html>' }));
  await p.goto(BASE + '/__blank');
  await p.evaluate(() => localStorage.setItem('pricelife.save.v1', '{"sentinel":true}'));
  await p.goto(`${BASE}/?ride=${ride}&perf=1`, { waitUntil: 'domcontentloaded' });
  let hud = null; try { await p.waitForSelector('[data-testid="road-perf-hud"]', { timeout: 120000 }); await sleep(2500); hud = (await p.textContent('[data-testid="road-perf-hud"]')).split('\n')[0]; } catch {}
  await sleep(4000);
  const save = await p.evaluate(() => localStorage.getItem('pricelife.save.v1'));
  console.log(JSON.stringify({ ride, hud, saveUntouched: save === '{"sentinel":true}', writes: writes.slice(0, 3), errs: errs.slice(0, 2) }));
  await ctx.close();
}
await b.close();
