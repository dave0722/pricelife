// Headless capture of the 9 mockup screens. Blocks every Supabase/network call except localhost.
import { chromium } from '/workspace/pricillion-launch/node_modules/playwright/index.mjs';
const out = process.argv[2] || '/workspace/screenshots/road-riches', base = process.argv[3] || 'http://127.0.0.1:8765/prototype/road-riches/';
const only = process.argv[4] ? process.argv[4].split(',').map(Number) : [1,2,3,4,5,6,7,8,9];
const names = { 1: 'menu', 2: 'drive-begins', 3: 'question', 4: 'answer-locked', 5: 'rarity-reveal', 6: 'drive-reward', 7: 'upgrades', 8: 'checkpoint', 9: 'the-riches' };
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, serviceWorkers: 'block' });
await ctx.route('**/*', (r) => { const u = r.request().url(); if (/supabase/i.test(u) || !/^http:\/\/127\.0\.0\.1/.test(u)) return r.abort(); return r.continue(); });
for (const n of only) {
  const p = await ctx.newPage(); p.on('pageerror', (e) => { console.log('ERR', n, e.message); process.exit(1); }); p.on('console', (m) => m.type() === 'error' && console.log('CONSOLE', n, m.text()));
  await p.goto(`${base}?s=${n}&still=1`); await p.waitForFunction(() => window.__ready, null, { timeout: 60000 }); await p.waitForTimeout(400);
  await p.screenshot({ path: `${out}/${String(n).padStart(2, '0')}-${names[n]}-390x844.png` }); console.log('shot', n); await p.close();
}
await b.close();
