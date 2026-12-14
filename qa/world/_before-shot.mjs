// "Before" proof: prod build 4e523b7 served locally (offline). Title + Mini Games (no World entry) on desktop + mobile.
import { chromium } from 'playwright';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const [port, out] = process.argv.slice(2);
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
for (const kind of ['desktop', 'mobile']) {
  const vp = kind === 'mobile' ? { width: 390, height: 844 } : { width: 1280, height: 800 };
  const ctx = await b.newContext({ viewport: vp, serviceWorkers: 'block', isMobile: kind === 'mobile', hasTouch: kind === 'mobile' });
  await ctx.route('**/*', (r) => (/^http:\/\/(127\.0\.0\.1|localhost)/.test(r.request().url()) ? r.continue() : r.abort()));
  const p = await ctx.newPage();
  await p.goto(`http://127.0.0.1:${port}/`, { waitUntil: 'domcontentloaded' }); await sleep(9000);
  await p.screenshot({ path: `${out}/before-${kind}-firstrun.png` });
  const txt = await p.evaluate(() => document.body.innerText.slice(0, 300));
  console.log(kind, 'firstrun text:', JSON.stringify(txt), 'world entry?', /PriceLife World/.test(await p.evaluate(() => document.body.innerText)));
  await ctx.close();
}
await b.close();
