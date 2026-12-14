import { chromium } from 'playwright';
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
await ctx.route('**/*', (r) => (/^http:\/\/127\.0\.0\.1/.test(r.request().url()) ? r.continue() : r.abort()));
const p = await ctx.newPage(); const ev = (f, a) => p.evaluate(f, a); const has = async (s) => { try { return !!(await p.$(s)); } catch { return false; } };
p.on('console', (m) => { if (m.type() === 'error') console.log('console', m.text().slice(0, 200)); });
await p.goto('http://127.0.0.1:8178/play.html?runner=1&roadtier=low', { waitUntil: 'commit', timeout: 120000 });
for (let i = 0; i < 180 && !(await has('[data-testid="rr-runner"]')); i++) await p.waitForTimeout(1000);
for (let k = 0; k < 8; k++) { await p.waitForTimeout(2000); console.log(k, JSON.stringify(await ev(() => { const S = window.__rrRunner(); return { D: +(S.D - S.D0).toFixed(1), lane: S.lane, x: +S.x.toFixed(2), ride: S.ride, stats: window.__roadStats?.() }; }))); if (k === 3) await p.screenshot({ path: '/tmp/dbg-early.png' }); }
await p.screenshot({ path: '/tmp/dbg-late.png' }); await b.close();