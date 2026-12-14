import { chromium } from 'playwright';
const DIR = '/workspace/rr-runner/shots/polish/';
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
await ctx.route('**/*', (r) => (/^http:\/\/127\.0\.0\.1/.test(r.request().url()) ? r.continue() : r.abort()));
const p = await ctx.newPage(); const ev = (f, a) => p.evaluate(f, a);
const has = async (s) => { try { return !!(await p.$(s)); } catch { return false; } };
await p.goto('http://127.0.0.1:8178/play.html?runner=1&roadtier=low', { waitUntil: 'commit', timeout: 120000 });
for (let i = 0; i < 180 && !(await has('[data-testid="rr-runner"]')); i++) await p.waitForTimeout(1000);
await p.waitForTimeout(3000);
await ev(() => { const S = window.__rrRunner(); S.invuln = 1e9; S.nextOb = 1e12; S.nextCoin = 1e12; S.nextPow = 1e12; S.R.nextQAt = 1e9; S.items.forEach((l) => { if (l.alive) { l.alive = false; l.obj.visible = false; } }); S.qaSpawn('qmark', { ahead: 22, lane: 0 }); S.R.qOut = true; });
let shot = false; for (let i = 0; i < 300; i++) { const g = await ev(() => { const S = window.__rrRunner(); const L = S.items.find((l) => l.alive && l.kind === 'qmark'); return L ? L.d - S.D : -99; }); if (!shot && g < 12 && g > 3) { await p.screenshot({ path: DIR + 'after-qmark-close.png' }); shot = true; console.log('qmark gap', g.toFixed(1)); break; } await p.waitForTimeout(40); }
for (let i = 0; i < 300 && !(await has('[data-testid="rr-run-question"]')); i++) await p.waitForTimeout(200);
await p.waitForTimeout(1200); await p.screenshot({ path: DIR + 'after-question-v2.png' }); console.log('panel', await has('[data-testid="rr-run-question"]'), await p.innerText('[data-testid="rr-run-question"]').then((t) => t.replace(/\n+/g, ' | ').slice(0, 200)).catch(() => ''));
await b.close();