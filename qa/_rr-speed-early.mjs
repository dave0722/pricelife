import { chromium } from 'playwright';
// stage 5 check: car / heli row spacing in a FRESH run (ride taken in the first seconds), fixed clock, no questions, invulnerable
const PORT = process.env.PORT || 8178; const M = process.env.M || 'sports';
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
await ctx.route('**/*', (r) => (/^http:\/\/127\.0\.0\.1/.test(r.request().url()) ? r.continue() : r.abort()));
const p = await ctx.newPage(); const ev = (f, a) => p.evaluate(f, a); const has = async (s) => { try { return !!(await p.$(s)); } catch { return false; } };
await p.goto('http://127.0.0.1:' + PORT + '/play.html?runner=1&roadtier=low', { waitUntil: 'commit', timeout: 120000 });
for (let i = 0; i < 180 && !(await has('[data-testid="rr-runner"]')); i++) await p.waitForTimeout(1000);
await p.waitForTimeout(2000);
await ev((m) => { const S = window.__rrRunner(); S.qa.manual(true); S.R.nextQAt = 1e9; S.invuln = 1e9; S.nextRide = 1e12; window.__rows = []; S.qa.setRide(m); }, M); await p.waitForTimeout(5000);
await ev(() => { const S = window.__rrRunner(); S.rideLeft = 1e9; });
const out = [];
for (let k = 0; k < 8; k++) out.push(await ev(() => { const S = window.__rrRunner(); const seen = new Set(window.__rows.map((r) => r.d)); for (let i = 0; i < 150; i++) { S.qa.step(1, 0.1); S.invuln = 1e9; S.R.nextQAt = 1e9; for (const l of S.items) if (l.alive && l.kind === 'obstacle' && !seen.has(l.d)) { seen.add(l.d); window.__rows.push({ d: l.d, t: S.R.active, v: S.v }); } } return { t: +S.R.active.toFixed(1), v: +S.v.toFixed(2) }; }));
const rows = await ev(() => { const r = [...new Map(window.__rows.map((x) => [Math.round(x.d), x])).values()].sort((a, b) => a.d - b.d); return r.slice(1).map((x, i) => ({ t: +x.t.toFixed(0), m: +(x.d - r[i].d).toFixed(1), s: +((x.d - r[i].d) / x.v).toFixed(2) })); });
const avg = (a) => +(a.reduce((s, x) => s + x, 0) / Math.max(1, a.length)).toFixed(2);
console.log(JSON.stringify({ mode: M, speeds: out, rows: rows.length, first5: { m: avg(rows.slice(0, 5).map((x) => x.m)), s: avg(rows.slice(0, 5).map((x) => x.s)) }, last5: { m: avg(rows.slice(-5).map((x) => x.m)), s: avg(rows.slice(-5).map((x) => x.s)) } }));
await b.close();
