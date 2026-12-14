// PriceLife World QA: screenshots + console errors + rough FPS on a local preview build (offline: every non-local request
// is aborted, so nothing reaches live Supabase). Usage: node qa/world/_world-shot.mjs <port> <outdir> <desktop|mobile> <netWorth> [quality]
import { chromium } from 'playwright';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const [port, out, kind = 'desktop', nwArg = '43210', quality = 'medium'] = process.argv.slice(2);
const vp = kind === 'mobile' ? { width: 390, height: 844 } : { width: 1280, height: 800 };
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const ctx = await b.newContext({ viewport: vp, deviceScaleFactor: 1, serviceWorkers: 'block', isMobile: kind === 'mobile', hasTouch: kind === 'mobile' });
await ctx.route('**/*', (r) => (/^http:\/\/(127\.0\.0\.1|localhost)/.test(r.request().url()) ? r.continue() : r.abort()));
await ctx.addInitScript(([nw, q]) => { window.__worldQA = true; window.__worldNetWorth = Number(nw); localStorage.setItem('pricelife.world.v1', JSON.stringify({ unlocked: [], quality: q })); }, [nwArg, quality]);
const p = await ctx.newPage(); const errs = []; const warns = [];
p.on('pageerror', (e) => errs.push('pageerror: ' + e.message));
p.on('console', (m) => { if (m.type() === 'error') errs.push('console: ' + m.text().slice(0, 200)); if (m.type() === 'warning' && /world/i.test(m.text())) warns.push(m.text().slice(0, 200)); });
await p.goto(`http://127.0.0.1:${port}/`, { waitUntil: 'domcontentloaded' });
await p.waitForFunction(() => typeof window.__openWorld === 'function', null, { timeout: 120000 });
await sleep(1500);
await p.evaluate(() => window.__openWorld());
await p.waitForSelector('[data-testid="world-canvas"]', { timeout: 60000 });
const tLoad0 = Date.now();
await p.waitForFunction(() => window.__worldLoaded === true, null, { timeout: 240000 });
const loadS = (Date.now() - tLoad0) / 1000;
await sleep(2500);
const shot = async (name) => { await p.screenshot({ path: `${out}/${kind}-${name}.png` }); console.log('shot', `${out}/${kind}-${name}.png`); };
await shot('1-spawn');
// drive up Main Street for a few seconds (real input through the scene's input object)
const fpsDrive = await p.evaluate(async () => { const s = window.__worldScene; s.input.throttle = 1; const a = s.pose(); s.advance(4); await new Promise((r) => setTimeout(r, 4000)); s.input.throttle = 0; return { ...s.stats(), from: a, to: s.pose() }; });
await shot('2-driving');
// at the gate: locked panel
await p.evaluate(() => window.__worldScene.teleport(0, -155 + 20, 0)); await sleep(2500);
await shot('3-gate');
const panel = await p.evaluate(() => document.querySelector('[data-testid="world-gate-panel"]')?.innerText ?? null);
let unlocked = null;
if (await p.$('[data-testid="world-unlock"]')) {
  await p.click('[data-testid="world-unlock"]'); await sleep(1400); await shot('4-unlocking');
  await sleep(2500); unlocked = await p.evaluate(() => document.querySelector('[data-testid="world-unlock-banner"]')?.innerText ?? 'banner gone');
  await p.evaluate(async () => { const s = window.__worldScene; s.input.throttle = 1; s.advance(4.5); s.input.throttle = 0; s.advance(1.5); }); await sleep(2500); const inside = await p.evaluate(() => window.__worldScene.pose()); console.log('after unlock drive', JSON.stringify(inside));
  await shot('5-in-heights');
} else {
  // locked: drive into the gate and confirm it holds
  const z = await p.evaluate(async () => { const s = window.__worldScene; s.input.throttle = 1; s.advance(5); s.input.throttle = 0; s.advance(1); return s.pose(); }); await sleep(2500); console.log('locked drive into gate', JSON.stringify(z));
  await shot('4-blocked');
}
await p.evaluate(() => document.querySelector('[data-testid="world-garage"]')?.click()); await sleep(800); await shot('6-garage');
await p.evaluate(() => document.querySelector('[data-testid="world-garage"]')?.click()); await sleep(300);
await p.evaluate(() => document.querySelector('[data-testid="world-map"]')?.click()); await sleep(800); await shot('7-map');
await p.evaluate(() => document.querySelector('[data-testid="world-map"]')?.click()); await sleep(300);
const idle = await p.evaluate(async () => { await new Promise((r) => setTimeout(r, 3000)); return window.__worldStats(); });
console.log(JSON.stringify({ kind, quality, netWorthFixture: Number(nwArg), townLoadS: loadS, fpsDrive, idle, panel, unlocked, errors: errs, worldWarnings: warns }, null, 1));
await b.close();
