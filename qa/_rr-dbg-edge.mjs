import { chromium } from 'playwright';
const K = +(process.env.K || 5); // runner SPEED_K: spawn distances and press gaps scale with speed (constant reaction time)
// deterministic runner tests: the road runs on a fixed-step clock (S.qa.manual + S.qa.step), never on real-time key timing
const DIR = '/workspace/rr-runner/shots/polish/'; const PORT = process.env.PORT || 8178;
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-precise-memory-info'] });
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
await ctx.route('**/*', (r) => (/^http:\/\/127\.0\.0\.1/.test(r.request().url()) ? r.continue() : r.abort()));
await ctx.addInitScript((k) => { window.__runLog = []; window.K = k; }, K);
const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(String(e).slice(0, 200))); const ev = (f, a) => p.evaluate(f, a);
const has = async (s) => { try { return !!(await p.$(s)); } catch { return false; } };
const shot = (n) => p.screenshot({ path: DIR + 'after-' + n + '.png' });
await p.goto('http://127.0.0.1:' + PORT + '/play.html?runner=1&roadtier=low', { waitUntil: 'commit', timeout: 120000 });
for (let i = 0; i < 180 && !(await has('[data-testid="rr-runner"]')); i++) await p.waitForTimeout(1000);
await p.waitForTimeout(2000);
await ev(() => { const S = window.__rrRunner(); S.qa.manual(true); S.nextOb = S.nextCoin = S.nextPow = S.nextRide = 1e12; S.R.nextQAt = 1e9; S.items.forEach((l) => { if (l.alive) { l.alive = false; l.obj.parent?.remove(l.obj); } }); S.invuln = 0; });
// run the fixed clock until cond (page-side), max seconds
const run = (secs, dt) => ev(([secs, dt]) => { const S = window.__rrRunner(); const n = Math.round(secs / dt); for (let i = 0; i < n; i++) S.qa.step(1, dt); return { D: S.D - S.D0, hits: S.R.hits, y: S.y, lives: S.R.lives }; }, [secs, dt]);
const until = (gap, dt, kinds = ['obstacle', 'qmark', 'ride']) => ev(([gap, dt, kinds]) => { const S = window.__rrRunner(); for (let i = 0; i < 2000; i++) { const L = S.items.find((l) => l.alive && kinds.includes(l.kind)); if (!L || L.d - S.D <= gap) return L ? +(L.d - S.D).toFixed(2) : null; S.qa.step(1, dt); } return 'timeout'; }, [gap, dt, kinds]);
const reset = () => ev(() => { const S = window.__rrRunner(); S.R.nextQAt = 1e9; S.items.forEach((l) => { if (l.alive && l.kind === 'qmark') { l.alive = false; l.obj.parent?.remove(l.obj); } }); S.R.lives = 3; S.R.state = 'run'; S.invuln = 0; S.lane = 0; S.R.powers = {}; S.items.forEach((l) => { if (l.alive && l.kind === 'obstacle') { l.alive = false; l.obj.parent?.remove(l.obj); } }); });
const out = { cases: [] };
const tcase = async (name, dt, spawn, action, gap, expectHit, startLane = 0) => {
  await reset(); await ev((l) => { const S = window.__rrRunner(); S.lane = l; S.x = l * S.qa.lanes().w; }, startLane); await run(0.6, dt); const h0 = (await run(0, dt)).hits;
  await ev((sp) => { const S = window.__rrRunner(); S.qaSpawn(sp.kind, sp); }, spawn);
  const g = await until(gap * K, dt, ['obstacle']); if (action) await ev((a) => { const S = window.__rrRunner(); if (a === 'right') S.input.laneTo(1); else if (a === 'left') S.input.laneTo(-1); else S.input[a](); }, action);
  const vAt = await ev(() => +window.__rrRunner().v.toFixed(2)); const f0 = await ev(() => window.__rrRunner().frames.length); const r = await run(2.0, dt); const hit = r.hits > h0; const stall = g === 'timeout' ? { f0, f1: await ev(() => window.__rrRunner().frames.length), D: await ev(() => +(window.__rrRunner().D - window.__rrRunner().D0).toFixed(1)), runLog: await ev(() => (window.__runLog ?? []).slice(-6)), runId: await ev(() => window.__rrRunner().runId) } : null; if (stall) console.error('STALL', name, JSON.stringify(stall)); out.cases.push({ name, dt: +dt.toFixed(3), pressedAtGap: g, v: vAt, hit, pass: hit === expectHit && g !== 'timeout' }); console.error('case', name, dt.toFixed(3), hit === expectHit && g !== 'timeout' ? 'PASS' : 'FAIL', g, 'v', vAt, hit !== expectHit ? JSON.stringify(await ev(() => { const S = window.__rrRunner(); return { st: S.R.state, paused: S.paused, pend: !!S.pending, q: S.R.qOut, lives: S.R.lives, hitLog: (S.hitLog ?? []).slice(-2), x: S.x, lane: S.lane, obs: S.items.filter((l) => l.alive && l.kind === 'obstacle').map((l) => [l.ob, l.lane, +(l.d - S.D).toFixed(1)]) }; })) : '');
};
await ev(() => { const S = window.__rrRunner(); S.nextOb = S.nextCoin = S.nextPow = S.nextRide = 1e12; });
for (let rep = 0; rep < 3; rep++) for (const dt of [1 / 30, 1 / 10]) for (const L of [-3, 3, 0, -2]) {
  await tcase('ctl ' + L, dt, { kind: 'obstacle', ob: 'block', ahead: K * 20, lane: L }, null, 3.0, true, L);
  const c = out.cases[out.cases.length - 1]; const info = await ev(() => { const S = window.__rrRunner(); return { x: S.x, lane: S.lane, hl: S.R.hitLog?.slice(-1) }; });
  console.error(rep, dt.toFixed(2), L, c.pass ?? c.ok ?? JSON.stringify(c).slice(0, 160), JSON.stringify(info).slice(0, 200)); }
await b.close();
