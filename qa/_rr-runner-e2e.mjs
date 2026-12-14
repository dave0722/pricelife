import { chromium } from 'playwright';
const PORT = process.env.PORT || 8178; const DIR = '/workspace/rr-runner/shots/polish/'; const TAG = process.env.TAG || 'after';
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-precise-memory-info'] });
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, serviceWorkers: 'block', hasTouch: false });
await ctx.route('**/*', (r) => (/^http:\/\/127\.0\.0\.1/.test(r.request().url()) ? r.continue() : r.abort()));
const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(String(e).slice(0, 200)));
const safe$ = async (s) => { try { return await p.$(s); } catch { return null; } };
const shot = (n) => p.screenshot({ path: DIR + TAG + '-' + n + '.png' });
const ev = (f, a) => p.evaluate(f, a);
const S = () => ev(() => { const S = window.__rrRunner?.(); if (!S) return null; const r = S.R; return { D: +(S.D - S.D0).toFixed(2), lane: S.lane, x: +S.x.toFixed(3), y: +S.y.toFixed(3), v: +S.v.toFixed(2), lives: r.lives, hits: r.hits, coins: r.coinValue, powers: Object.keys(r.powers), state: r.state, answered: r.answered, active: +r.active.toFixed(2), zone: S.zone, items: S.items.filter((l) => l.alive).length, slide: S.slideT }; });
const waitFor = async (sel, ms = 20000) => { for (let t = 0; t < ms; t += 250) { if (await safe$(sel)) return true; await p.waitForTimeout(250); } return false; };
const out = {};
const wg = async (ms) => { const a0 = await ev(() => window.__rrRunner()?.R.active ?? 0); const t0 = Date.now(); while (Date.now() - t0 < 120000) { await p.waitForTimeout(150); const r = await ev(() => { const S = window.__rrRunner(); return S ? { a: S.R.active, st: S.R.state } : null; }); if (!r || r.st !== 'run' || r.a - a0 >= ms / 1000) return; } };
await p.goto('http://127.0.0.1:' + PORT + '/play.html?runner=1&roadtier=low', { waitUntil: 'commit', timeout: 120000 });
out.started = await waitFor('[data-testid="rr-runner"]', 180000);
await p.waitForTimeout(4000); await ev(() => { const S = window.__rrRunner(); S.invuln = 1e9; S.nextOb = 1e12; }); // scripted obstacles only
out.heap0 = await ev(() => performance.memory?.usedJSHeapSize ?? null);
await shot('runner');
// lanes + jump + slide
await p.keyboard.press('KeyA'); await wg(700); out.laneLeft = (await S()).x;
await p.keyboard.press('KeyD'); await p.keyboard.press('KeyD'); await wg(700); out.laneRight = (await S()).x;
await p.keyboard.press('KeyA'); await wg(500);
await p.keyboard.press('Space'); let ym = 0; for (let i = 0; i < 10; i++) { await wg(60); ym = Math.max(ym, (await S()).y); if (i === 2) await shot('jump'); } out.jumpPeak = ym;
await wg(800); await p.keyboard.press('KeyS'); await wg(150); out.slide = (await S()).slide > 0; await shot('slide');
// question mark: placed 30 m ahead in my lane; shot while it approaches; pickup -> panel; exact resume
await ev(() => { const S = window.__rrRunner(); S.qaSpawn('qmark', { ahead: 26, lane: S.lane }); S.R.qOut = true; });
await wg(900); await shot('qmark');
out.qOpen = await waitFor('[data-testid="rr-run-question"]', 60000); console.error('qOpen', out.qOpen);
const before = await S(); await p.waitForTimeout(1500); const during = await S(); out.frozenWhileOpen = before.D === during.D && before.x === during.x;
await shot('question');
await p.click('[data-testid="rr-run-opt-0"]'); await p.waitForTimeout(300); await shot('answer');
for (let i = 0; i < 20 && (await safe$('[data-testid="rr-run-question"]')); i++) await p.waitForTimeout(250);
const after = await S(); out.resume = { before, after, sameLane: before.lane === after.lane, sameX: Math.abs(before.x - after.x) < 0.01, dDelta: +(after.D - before.D).toFixed(2), v: after.v };
await wg(1500); out.movingAgain = (await S()).D > after.D;
// coins + power-ups
const c0 = (await S()).coins; await ev(() => { const S = window.__rrRunner(); for (let i = 0; i < 5; i++) S.qaSpawn('coin', { ahead: 12 + i * 2.6, lane: S.lane }); }); await wg(3500); out.coinsGot = (await S()).coins - c0;
out.powers = {}; for (const pw of ['magnet', 'mult', 'speed', 'shield', 'second']) { await ev((pw) => { const S = window.__rrRunner(); S.qaSpawn('power', { ahead: 12, lane: S.lane, power: pw }); }, pw); await wg(2600); out.powers[pw] = (await S()).powers.includes(pw); }
await shot('powerups');
// obstacles: real hits (invulnerability off): shield absorbs, then lives
await ev(() => { window.__rrRunner().invuln = 0; });
const hits = []; for (let i = 0; i < 2; i++) { await ev(() => { const S = window.__rrRunner(); S.qaSpawn('obstacle', { ahead: 14, lane: S.lane, ob: 'block' }); }); await wg(3200); const s = await S(); hits.push([s.lives, s.hits, s.powers.join('+')]); if (i === 1) await shot('hit'); }
out.hits = hits;
// jump over a barrier + slide under a bar = no hit
await ev(() => { window.__rrRunner().invuln = 0; }); const h0 = (await S()).hits;
await ev(() => { const S = window.__rrRunner(); S.qaSpawn('obstacle', { ahead: 16, lane: S.lane, ob: 'jump' }); });
for (let i = 0; i < 60; i++) { const g = await ev(() => { const S = window.__rrRunner(); const L = S.items.find((l) => l.alive && l.ob === 'jump'); return L ? L.d - S.D : -99; }); if (g < 4.2) { await p.keyboard.press('Space'); break; } await wg(30); }
await wg(1500); out.jumpedOver = (await S()).hits === h0;
await ev(() => { const S = window.__rrRunner(); S.qaSpawn('obstacle', { ahead: 16, lane: S.lane, ob: 'slide' }); });
for (let i = 0; i < 60; i++) { const g = await ev(() => { const S = window.__rrRunner(); const L = S.items.find((l) => l.alive && l.ob === 'slide'); return L ? L.d - S.D : -99; }); if (g < 4.5) { await p.keyboard.press('KeyS'); break; } await wg(30); }
await wg(1500); out.slidUnder = (await S()).hits === h0;
// one screenshot per RR district (zone): shift the run distance by one zone
await ev(() => { window.__rrRunner().invuln = 1e9; });
out.zones = []; for (let z = 1; z < 10; z++) { await ev(() => { { const S = window.__rrRunner(); S.R.active = z * 120 + 5; } /* t1098u */ }); await wg(1200); await p.waitForTimeout(2500); const s = await S(); out.zones.push(s.zone); await shot('zone-' + String(z).padStart(2, '0')); }
// complete all 10 questions -> results
for (let k = 0; k < 12; k++) { const s = await S(); console.error('q', k, JSON.stringify(s)); if (!s || s.answered >= 10) break; await ev(() => { const S = window.__rrRunner(); S.qaSpawn('qmark', { ahead: 14, lane: S.lane }); S.R.qOut = true; });
  if (!(await waitFor('[data-testid="rr-run-question"]', 60000))) { out.qFail = k; break; } await p.click('[data-testid="rr-run-opt-1"]'); for (let i = 0; i < 20 && (await safe$('[data-testid="rr-run-question"]')); i++) await p.waitForTimeout(250); }
out.answered = (await S())?.answered;
out.results = await waitFor('[data-testid="rr-run-results"]', 150000); if (out.results) { out.resultsText = (await p.innerText('[data-testid="rr-run-results"]')).replace(/\n+/g, ' | ').slice(0, 500); await shot('results'); }
const fr = await ev(() => { const S = window.__rrRunner(); return S ? S.frames : []; }); const avg = fr.reduce((a, b) => a + b, 0) / Math.max(1, fr.length); out.fps = +(1 / avg).toFixed(1);
out.heap1 = await ev(() => performance.memory?.usedJSHeapSize ?? null); out.stats = await ev(() => window.__roadStats?.() ?? null);
out.errors = errs.slice(0, 5);
console.log(JSON.stringify(out));
await b.close();
