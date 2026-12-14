import { chromium } from 'playwright';
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
await ctx.route('**/*', (r) => (/^http:\/\/127\.0\.0\.1/.test(r.request().url()) ? r.continue() : r.abort()));
const p = await ctx.newPage(); p.on('pageerror', (e) => console.log('ERR', String(e).slice(0, 300)));
await p.goto('http://127.0.0.1:8178/play.html?runner=1&roadtier=low', { waitUntil: 'commit', timeout: 120000 });
for (let i = 0; i < 90; i++) { try { if (await p.$('[data-testid="rr-runner"]')) break; } catch {} await p.waitForTimeout(1000); }
for (let k = 0; k < 4; k++) { await p.waitForTimeout(1500); console.log(JSON.stringify(await p.evaluate(() => { const S = window.__rrRunner?.(); const sc = window.__roadDebug?.scene?.(); return { has: !!S, D: S && S.D, D0: S && S.D0, st: S && S.R.state, act: S && S.R.active, frames: S && S.frames.length, lastdt: S && S.frames[S.frames.length-1], sf: sc?.speedFactor?.(), stats: window.__roadStats?.() }; }))); }
await b.close();