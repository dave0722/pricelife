import { chromium } from 'playwright';
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
const p = await ctx.newPage(); const logs = []; p.on('console', (m) => { if (/obstacle|warn|error/i.test(m.text())) logs.push(m.text().slice(0, 300)); }); p.on('pageerror', (e) => logs.push('PE ' + String(e).slice(0, 300)));
await p.goto('http://127.0.0.1:8179/play.html?runner=1&roadtier=medium', { waitUntil: 'commit', timeout: 120000 });
for (let i = 0; i < 120 && !(await p.$('[data-testid="rr-runner"]')); i++) await p.waitForTimeout(1000);
for (let i = 0; i < 40; i++) { const s = await p.evaluate(() => ({ has: !!window.__obModels, r: window.__obModels?.ready?.(), e: window.__obModels?.error?.() })); console.log(i, JSON.stringify(s)); if (s.r || s.e) break; await p.waitForTimeout(1500); }
console.log(logs.join('\n')); await b.close();
