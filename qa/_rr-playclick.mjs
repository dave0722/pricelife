import { chromium } from 'playwright';
const DIR = '/workspace/rr-runner/shots/polish/';
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
await ctx.route('**/*', (r) => (/^http:\/\/127\.0\.0\.1/.test(r.request().url()) ? r.continue() : r.abort()));
const p = await ctx.newPage(); const ev = (f, a) => p.evaluate(f, a); const has = async (s) => { try { return !!(await p.$(s)); } catch { return false; } };
await p.goto('http://127.0.0.1:8178/play.html?runner=1&roadtier=low', { waitUntil: 'commit', timeout: 120000 });
for (let i = 0; i < 180 && !(await has('[data-testid="rr-runner"]')); i++) await p.waitForTimeout(1000);
await p.waitForTimeout(4000);
await p.click('[data-testid="rr-run-pause"]'); await p.waitForTimeout(1000); console.log('paused view?', await has('[data-testid="rr-run-paused"]'));
await p.click('[data-testid="rr-run-quit"]'); await p.waitForTimeout(4000);
console.log('menu play visible?', await has('[data-testid="road-play"]')); await p.screenshot({ path: '/tmp/menu.png' });
await p.click('[data-testid="road-play"]', { timeout: 60000 }); for (let i = 0; i < 120 && !(await has('[data-testid="rr-runner"]')); i++) await p.waitForTimeout(500);
await p.waitForTimeout(9000);
for (const lane of [1, -1]) { await ev((lane) => { window.__rrRunner().lane = lane; }, lane); await p.waitForTimeout(3500); const pr = await ev(() => { const S = window.__rrRunner(); return { x: +S.x.toFixed(2), ...S.qa.probe() }; }); console.log('PLAY-click lane', lane, 'view', pr.view, 'ndc', JSON.stringify(pr.ndc)); await p.screenshot({ path: DIR + 'after-lane-playclick-' + (lane < 0 ? 'L' : 'R') + '.png' }); }
await b.close();