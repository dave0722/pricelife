// Same driving-camera view, several zones: PORT, OUT dir, TAG (old/new). SUV chase cam at drive speed, 9 s in.
import { chromium } from 'playwright';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const [port, out, tag] = process.argv.slice(2); const ZONES = (process.env.ZONES || 'road-city,uptown,suburbs,backroads').split(','); const RIDE = process.env.RIDE || 'suv';
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
for (const zone of ZONES) {
  const ctx = await b.newContext({ viewport: { width: 412, height: 915 }, deviceScaleFactor: 1, serviceWorkers: 'block' });
  await ctx.route('**/*', (r) => (/^http:\/\/(127\.0\.0\.1|localhost)/.test(r.request().url()) ? r.continue() : r.abort()));
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(`http://127.0.0.1:${port}/?ride=${RIDE}&roadtier=${process.env.TIER || 'high'}`, { waitUntil: 'domcontentloaded' });
  await p.waitForSelector('[data-testid="road-submit"]', { timeout: 240000 });
  await p.waitForFunction(() => window.__roadDebug?.scene?.(), null, { timeout: 60000 });
  await p.evaluate(() => window.__roadDebug.setPhase('menu')); await sleep(1500);
  await p.evaluate(async ([r, z]) => { const D = window.__roadDebug, s = D.scene(); await s.setVehicle(r, {}); if (z !== 'default') await s.setZone(z, true); const n = D.rideNums(r);
    s.setView('chase'); s.setPower(0); s.setSpeedNow(n.drive); s.setRush(n.rush); s.startCoinPhase({ spacing: n.spacing, value: 1, speedMps: n.approach, onCollect() {}, onEnd() {} }); }, [RIDE, zone]);
  await sleep(Number(process.env.WAIT || 10000));
  await p.addStyleTag({ content: '[data-testid="road-ui"]{opacity:0 !important}' }).catch(() => {});
  await sleep(300);
  await p.screenshot({ path: `${out}/${zone}-${tag}.png`, timeout: 120000 });
  console.log(zone, 'errors', JSON.stringify(errs.slice(0, 2)));
  await ctx.close();
}
await b.close();
