import { chromium } from 'playwright';
const URL = 'https://pricelife-preview.pricelife.workers.dev/';
const b = await chromium.launch({ args: ['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'] });
const ctx = await b.newContext({ viewport: { width: 1280, height: 800 }, serviceWorkers: 'block' });
await ctx.route('**/*', (r) => {
  const u = r.request().url();
  if (/supabase\.co|googleapis\.com|google-analytics|googletagmanager|pagead2|doubleclick|facebook|adsense/i.test(u)) return r.abort();
  return r.continue();
});
const p = await ctx.newPage();
const errs = [];
p.on('pageerror', (e) => errs.push(String(e.message).slice(0, 180)));
const res = await p.goto(URL, { waitUntil: 'domcontentloaded', timeout: 60000 });
const status = res?.status();
await p.waitForFunction(() => typeof window.__openWorld === 'function', null, { timeout: 120000 });
await p.evaluate(() => window.__openWorld());
let worldCanvas = false, loadFlag = null;
try {
  await p.waitForSelector('[data-testid="world-canvas"]', { timeout: 60000 });
  worldCanvas = true;
  await p.waitForFunction(() => window.__worldLoaded === true, null, { timeout: 120000 }).catch(() => {});
  loadFlag = await p.evaluate(() => window.__worldLoaded === true);
  await p.waitForTimeout(1500);
} catch (e) { console.log('world open wait', e.message); }
const info = await p.evaluate(() => ({
  title: document.title,
  openWorld: typeof window.__openWorld,
  hasCanvas: !!document.querySelector('[data-testid="world-canvas"]'),
  bodyHasWorld: /PriceLife World|NET WORTH|Garage/.test(document.body.innerText),
  textStart: document.body.innerText.slice(0, 240),
}));
console.log(JSON.stringify({ http: status, worldCanvas, loadFlag, ...info, pageErrors: errs }, null, 2));
await p.screenshot({ path: '/workspace/world-proof/preview-smoke.png' });
await b.close();
