import { chromium } from 'playwright';
// stage 5: speed + spacing over game time (fixed clock, natural spawns on, invulnerable, no questions)
const PORT = process.env.PORT || 8178;
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
await ctx.route('**/*', (r) => (/^http:\/\/127\.0\.0\.1/.test(r.request().url()) ? r.continue() : r.abort()));
const p = await ctx.newPage(); const ev = (f, a) => p.evaluate(f, a); const has = async (s) => { try { return !!(await p.$(s)); } catch { return false; } };
await p.goto('http://127.0.0.1:' + PORT + '/play.html?runner=1&roadtier=low', { waitUntil: 'commit', timeout: 120000 });
for (let i = 0; i < 180 && !(await has('[data-testid="rr-runner"]')); i++) await p.waitForTimeout(1000);
await p.waitForTimeout(2000);
await ev(() => { const S = window.__rrRunner(); S.qa.manual(true); S.R.nextQAt = 1e9; S.invuln = 1e9; S.nextRide = 1e12; window.__rows = []; });
const sample = (secs, dt) => ev(([secs, dt]) => { const S = window.__rrRunner(); const seen = new Set(window.__rows.map((r) => r.d)); for (let i = 0; i < Math.round(secs / dt); i++) { S.qa.step(1, dt); S.invuln = 1e9; S.R.nextQAt = 1e9; for (const l of S.items) if (l.alive && l.kind === 'obstacle' && !seen.has(l.d)) { seen.add(l.d); window.__rows.push({ d: l.d, t: S.R.active, v: S.v, ride: S.ride }); } } return { t: +S.R.active.toFixed(1), v: +S.v.toFixed(2), ride: S.ride }; }, [secs, dt]);
const rowsStat = (ride) => ev((ride) => { const r = [...new Map(window.__rows.filter((x) => x.ride === ride).map((x) => [Math.round(x.d), x])).values()].sort((a, b) => a.d - b.d); const g = r.slice(1).map((x, i) => ({ m: x.d - r[i].d, s: (x.d - r[i].d) / x.v, t: x.t })); const q = (a) => a.length ? +(a.reduce((s, x) => s + x, 0) / a.length).toFixed(2) : null; return { rows: r.length, early: { m: q(g.slice(0, 5).map((x) => x.m)), s: q(g.slice(0, 5).map((x) => x.s)) }, late: { m: q(g.slice(-5).map((x) => x.m)), s: q(g.slice(-5).map((x) => x.s)) } }; }, ride);
const out = { foot: [] };
for (let k = 0; k <= 8; k++) out.foot.push(await sample(k ? 45 : 0.1, 0.1));
out.footRows = await rowsStat('walk');
for (const m of ['sports', 'heli']) { await ev((m) => { const S = window.__rrRunner(); S.qa.setRide(m); }, m); await p.waitForTimeout(5000); await ev(() => { const S = window.__rrRunner(); S.rideLeft = 1e9; S.nextRide = 1e12; });
  out[m] = []; for (const s of [0.1, 0.4, 0.5, 1, 2, 30, 30]) out[m].push(await sample(s, 0.1)); out[m + 'Rows'] = await rowsStat(m); }
console.log(JSON.stringify(out));
await b.close();
