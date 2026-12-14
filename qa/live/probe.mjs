// Live-site overlay probe (Nov 20 1:29 PM): what covers the bottom of https://pricelife.netlify.app on phones.
import { chromium, webkit, devices } from 'playwright';
const out = '/workspace/pricillion/qa/live';
const URL = process.env.URL || 'https://pricelife.netlify.app/';
const CH = { executablePath: '/opt/google/chrome/chrome' };
const cfgs = [['iphone-14', webkit, devices['iPhone 14'], {}], ['pixel-7', chromium, devices['Pixel 7'], CH], ['360x640', chromium, { viewport: { width: 360, height: 640 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }, CH]];
const tid = (p, id) => p.locator(`[data-testid="${id}"]`).first();
const tap = async (p, id) => { await tid(p, id).waitFor({ state: 'visible', timeout: 20000 }); await p.waitForTimeout(500); await tid(p, id).click({ force: true }); };
const overlay = (p) => p.evaluate(() => { const f = document.getElementById('nl-badge-frame'); if (!f) return null; const r = f.getBoundingClientRect(); return { id: f.id, title: f.title, clip: f.style.clipPath.slice(0, 120), rect: [r.x, r.y, r.width, r.height].map(Math.round), vh: innerHeight, vw: innerWidth }; });
const under = (p, ids) => p.evaluate((ids) => { const f = document.getElementById('nl-badge-frame'); if (!f) return {}; const fr = f.getBoundingClientRect(); const o = {}; for (const id of ids) { const e = document.querySelector(`[data-testid="${id}"]`); if (!e) continue; const r = e.getBoundingClientRect(); const ix = Math.max(0, Math.min(r.right, fr.right) - Math.max(r.left, fr.left)), iy = Math.max(0, Math.min(r.bottom, fr.bottom) - Math.max(r.top, fr.top)); o[id] = { rect: [r.x, r.y, r.width, r.height].map(Math.round), overlapPx: Math.round(ix * iy) }; } return o; }, ids);
for (const [name, bt, dev, lo] of cfgs) {
  const b = await bt.launch(lo); const ctx = await b.newContext(dev); const p = await ctx.newPage();
  await p.goto(URL, { waitUntil: 'networkidle' }); await p.waitForTimeout(2500);
  const badge = await overlay(p);
  await p.screenshot({ path: `${out}/${name}-1-title.png` });
  await tap(p, 'btn-play'); await tap(p, 'char2'); await tid(p, 'input-nickname').fill('Probe'); await tap(p, 'btn-continue');
  await tid(p, 'screen-map').waitFor({ timeout: 20000 }); await p.waitForTimeout(1500);
  await p.screenshot({ path: `${out}/${name}-2-home.png` });
  const home = await under(p, ['btn-daily', 'btn-practice', 'btn-archive', 'nav-settings', 'nav-leaderboard', 'nav-challenges']);
  await tap(p, 'btn-practice'); await tid(p, 'choice-5').waitFor({ timeout: 20000 }); await p.waitForTimeout(1500);
  await p.screenshot({ path: `${out}/${name}-3-round.png` });
  const round = await under(p, ['choice-0', 'choice-1', 'choice-2', 'choice-3', 'choice-4', 'choice-5']);
  await tid(p, 'choice-5').click({ force: true }); await tid(p, 'screen-result').waitFor({ timeout: 20000 }); await p.waitForTimeout(1800);
  await p.screenshot({ path: `${out}/${name}-4-result.png` });
  const result = await under(p, ['btn-next']);
  console.log(JSON.stringify({ name, badge, home, round, result }));
  await b.close();
}
