import { chromium } from 'playwright';
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
await ctx.route('**/*', (r) => (/^http:\/\/127\.0\.0\.1/.test(r.request().url()) ? r.continue() : r.abort()));
const p = await ctx.newPage(); const ev = (f, a) => p.evaluate(f, a); const has = async (s) => { try { return !!(await p.$(s)); } catch { return false; } };
await p.goto('http://127.0.0.1:8178/play.html?runner=1&roadtier=low', { waitUntil: 'commit', timeout: 120000 });
for (let i = 0; i < 180 && !(await has('[data-testid="rr-runner"]')); i++) await p.waitForTimeout(1000);
await p.waitForTimeout(9000);
await ev(() => { const S = window.__rrRunner(); S.nextOb = S.nextCoin = S.nextPow = S.nextRide = 1e12; S.R.nextQAt = 1e9; S.items.forEach((l) => { if (l.alive) { l.alive = false; l.obj.parent?.remove(l.obj); } }); S.invuln = 0; S.hitLog = []; S.qaSpawn('obstacle', { ob: 'block', ahead: 22, lane: 0 }); });
for (let i = 0; i < 900; i++) { if (await ev(() => (window.__rrRunner().hitLog ?? []).length > 0)) break; await p.waitForTimeout(20); }
for (let k = 0; k < 4; k++) { await p.waitForTimeout(100); console.log(JSON.stringify(await ev(() => { const n = document.querySelector('[data-testid="rr-run-notice"]'); if (!n) return null; const r = n.getBoundingClientRect(); const cs = getComputedStyle(n); return { t: n.textContent, r: [r.x, r.y, r.width, r.height].map(Math.round), color: cs.color, op: cs.opacity, vis: cs.visibility, flash: window.__rrRunner().flash }; }))); await p.screenshot({ path: '/tmp/hit-' + k + '.png' }); }
await b.close();