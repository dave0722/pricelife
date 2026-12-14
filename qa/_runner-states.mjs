import { chromium } from 'playwright';
// t1076u runner e2e against the local static build + mock backend (qa/serve.mjs answers /supabase.co/* with null; every other host is aborted)
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const ctx = await b.newContext({ viewport: { width: 390, height: 780 }, serviceWorkers: 'block' });
await ctx.route('**/*', (r) => (/^http:\/\/127\.0\.0\.1/.test(r.request().url()) ? r.continue() : r.abort()));
const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(String(e).slice(0, 200)));
const safe$ = async (s) => { try { return await p.$(s); } catch { return null; } };
const shot = (n) => p.screenshot({ path: '/workspace/rr-runner/shots/' + n + '.png' });
const ev = (f, a) => p.evaluate(f, a);
const R = () => ev(() => { const S = window.__runner().S; if (!S) return null; const r = S.R; return { s: Math.round(S.s), lives: r.lives, hits: r.hits, coins: r.coinValue, powers: Object.keys(r.powers), state: r.state, answered: r.answered, active: Math.round(r.active), d: S.lastD, dbg: S.dbg }; });
const waitActive = async (sec) => { const a0 = (await R()).active; for (let i = 0; i < 400; i++) { await p.waitForTimeout(500); const r = await R(); if (!r || r.active - a0 >= sec || r.state === 'over') return; } };
const out = {};
await p.goto('http://127.0.0.1:' + (process.env.PORT || 8177) + '/play.html?runner=1', { waitUntil: 'commit', timeout: 120000 });
for (let i = 0; i < 90 && !(await safe$('[data-testid="runner"]')); i++) await p.waitForTimeout(2000);
out.started = !!(await safe$('[data-testid="runner"]'));
await waitActive(2);
// --- jump: max height over the next 1.2 s of game time
const y0 = (await ev(() => window.__worldScene.pose().y)); await p.keyboard.press('Space'); let ymax = y0; for (let i = 0; i < 14; i++) { await p.waitForTimeout(150); ymax = Math.max(ymax, await ev(() => window.__worldScene.pose().y)); }
out.jumpRise = +(ymax - y0).toFixed(2);
// --- slide pose
await p.keyboard.press('KeyS'); await p.waitForTimeout(200); await shot('slide');
// --- power-ups: each one placed 14 m ahead in my lane, then checked
out.powers = {};
for (const pw of ['magnet', 'mult', 'speed', 'shield', 'second']) { const lane = await ev(() => window.__runner().S.lane); await ev(([pw, lane]) => window.__runner().S.qaSpawn('power', { power: pw, ahead: 14, lane }), [pw, lane]); await waitActive(2.2); out.powers[pw] = (await R()).powers.includes(pw); }
await shot('powerups');
// --- obstacles: shield absorbs the first, Second Chance saves the fatal one, then lives run out -> Game Over
const hitOnce = async () => { const lane = await ev(() => window.__runner().S.lane); await ev((lane) => window.__runner().S.qaSpawn('obstacle', { ob: 'lane', ahead: 14, lane }), lane); await waitActive(2.2); return R(); };
const seq = []; for (let i = 0; i < 5; i++) { const r = await hitOnce(); seq.push([r.lives, r.hits, r.powers.join('+'), r.state]); if (i === 1) await shot('life-lost'); if (r.state === 'over') break; }
out.hitSeq = seq;
for (let i = 0; i < 20 && !(await safe$('[data-testid="runner-results"]')); i++) await p.waitForTimeout(500);
out.results = !!(await safe$('[data-testid="runner-results"]')); out.resultsText = out.results ? (await p.innerText('[data-testid="runner-results"]')).replace(/\n+/g, ' | ').slice(0, 600) : null;
await shot('results-gameover');
out.dbg = await ev(() => window.__runner().S?.dbg ?? null).catch(() => null);
// retry button: a fresh round (no duplicate booking: new run id)
if (out.results) { const id0 = await ev(() => window.__runner().S?.runId ?? null).catch(() => null); await p.click('[data-testid="runner-retry"]'); await p.waitForTimeout(3000); const s = await ev(() => { const S = window.__runner().S; return S ? { id: S.runId, lives: S.R.lives, answered: S.R.answered } : null; }); out.retry = { ...s, newId: !!s && s.id !== id0 }; }
out.errors = errs.slice(0, 5);
console.log(JSON.stringify(out, null, 0));
await b.close();