import { chromium } from 'playwright';
const DIR = process.env.DIR || '/workspace/rr-runner/shots/polish/';
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
await ctx.route('**/*', (r) => (/^http:\/\/127\.0\.0\.1/.test(r.request().url()) ? r.continue() : r.abort()));
const p = await ctx.newPage(); const ev = (f, a) => p.evaluate(f, a); const has = async (s) => { try { return !!(await p.$(s)); } catch { return false; } };
await p.goto('http://127.0.0.1:8178/play.html?runner=1&roadtier=low', { waitUntil: 'commit', timeout: 120000 });
for (let i = 0; i < 180 && !(await has('[data-testid="rr-runner"]')); i++) await p.waitForTimeout(1000);
await p.waitForTimeout(2500); await ev(() => { const S = window.__rrRunner(); S.invuln = 1e9; S.nextRide = 1e12; S.R.nextQAt = 1e9; });
const zs = []; for (let z = 0; z < 10; z++) { await ev((z) => { const S = window.__rrRunner(); S.R.active = z * 120 + 5; /* t1098u: districts by active play time */ S.invuln = 1e9; }, z); await p.waitForTimeout(6500); zs.push(await ev(() => window.__rrRunner().zone)); await p.screenshot({ path: DIR + 'after-zone-' + String(z).padStart(2, '0') + '.png' }); }
console.log(JSON.stringify(zs)); await b.close();