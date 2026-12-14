import { chromium } from 'playwright';
const K = +(process.env.K || 5); // runner SPEED_K: spawn distances and press gaps scale with speed (constant reaction time)
// deterministic runner tests: the road runs on a fixed-step clock (S.qa.manual + S.qa.step), never on real-time key timing
const DIR = '/workspace/rr-runner/shots/v4q/'; const PORT = process.env.PORT || 8178;
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-precise-memory-info'] });
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
await ctx.route('**/*', (r) => (/^http:\/\/127\.0\.0\.1/.test(r.request().url()) ? r.continue() : r.abort()));
await ctx.addInitScript((k) => { window.__runLog = []; window.K = k; }, K);
const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(String(e).slice(0, 200))); const ev = (f, a) => p.evaluate(f, a);
const has = async (s) => { try { return !!(await p.$(s)); } catch { return false; } };
const shot = (n) => p.screenshot({ path: DIR + 'after-' + n + '.png' });
await p.goto('http://127.0.0.1:' + PORT + '/play.html?ride=walk&roadtier=low', { waitUntil: 'commit', timeout: 120000 });
for (let i = 0; i < 90 && !(await has('[data-testid="road-submit"]')); i++) {
  await p.waitForTimeout(1500);
  for (const id of ['road-play-classic', 'road-classic', 'road-start', 'road-go', 'road-play']) if (await has('[data-testid="' + id + '"]')) { await p.click('[data-testid="' + id + '"]').catch(() => {}); }
  if (i === 20) console.error('ids', await p.evaluate(() => [...document.querySelectorAll('[data-testid]')].map((e) => e.dataset.testid).filter((t) => /road|play|start/.test(t)).join(',')).catch(() => 'nav'));
}
await p.waitForTimeout(2500);
await p.screenshot({ path: DIR + 'classic-question.png' });
console.log(JSON.stringify({ text: await p.evaluate(() => document.body.innerText.slice(0, 300)), errs })); await b.close();
