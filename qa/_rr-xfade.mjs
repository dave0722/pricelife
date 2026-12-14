import { chromium } from 'playwright';
// t1089u: district crossfade across a boundary at foot and car speed (real-time rAF frame trace) + 3 mid-blend 412x915 frames
const PORT = process.env.PORT || 8178; const DIR = '/workspace/rr-runner/shots/xfade/';
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const ctx = await b.newContext({ viewport: { width: 412, height: 915 }, hasTouch: true, isMobile: true, serviceWorkers: 'block' });
await ctx.route('**/*', (r) => (/^http:\/\/127\.0\.0\.1/.test(r.request().url()) ? r.continue() : r.abort()));
const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(String(e).slice(0, 200))); const ev = (f, a) => p.evaluate(f, a); const has = async (s) => { try { return !!(await p.$(s)); } catch { return false; } };
await p.goto('http://127.0.0.1:' + PORT + '/play.html?runner=1&roadtier=low', { waitUntil: 'commit', timeout: 120000 });
for (let i = 0; i < 180 && !(await has('[data-testid="rr-runner"]')); i++) await p.waitForTimeout(1000);
await p.waitForTimeout(3000);
const calm = () => ev(() => { const S = window.__rrRunner(); S.R.nextQAt = 1e9; S.invuln = 1e9; S.R.lives = 3; S.rideLeft = 1e9; S.nextRide = 1e12; });
// jump to LEAD seconds before the next district boundary (minus the 250 m early start)
const toEdge = (lead) => ev((ld) => { const S = window.__rrRunner(); const ZS = S.qa.zoneS; const nb = (Math.floor(S.R.active / ZS) + 1) * ZS; S.R.active = nb - 3 - ld; /* t1098u: districts by active play time */ /* run = D - D0: move the district clock, not the world */ S.items.forEach((l) => { if (l.alive) { l.alive = false; l.obj.parent?.remove(l.obj); } }); S.nextOb = S.nextCoin = S.D + 100; return { zone: S.zone, nb, v: S.v }; }, lead);
const trace = (secs) => ev((secs) => new Promise((res) => { const S = window.__rrRunner(); const f = []; let last = performance.now(); const t0 = last; const z0 = S.zone; let swT = null;
  const tick = () => { const n = performance.now(); f.push({ dt: n - last, zb: S.qa.zb(), t: n - t0 }); if (S.zone !== z0 && swT == null) swT = n - t0; last = n; if (n - t0 < secs * 1000) requestAnimationFrame(tick); else { const d = f.slice(2).map((x) => x.dt).sort((a, b) => a - b); const bl = f.filter((x) => x.zb >= 0).map((x) => x.dt); const pre = f.slice(2).filter((x) => swT == null || x.t < swT - 300).map((x) => x.dt);
    res({ frames: f.length, switchAtMs: swT != null ? Math.round(swT) : null, zone: [z0, S.zone], blendFrames: bl.length, maxMs: +d[d.length - 1].toFixed(1), p50: +d[Math.floor(d.length * 0.5)].toFixed(1), p95: +d[Math.floor(d.length * 0.95)].toFixed(1), preMax: +Math.max(...pre).toFixed(1), blendMax: bl.length ? +Math.max(...bl).toFixed(1) : null, around: f.filter((x) => swT != null && Math.abs(x.t - swT) < 400).map((x) => Math.round(x.dt)), v: +S.v.toFixed(1) }); } };
  requestAnimationFrame(tick); }), secs);
// fixed-step trace: wall ms of each S.qa.step (simulation + scene update + render) across the boundary; the box is shared and
// swiftshader renders on the CPU, so absolute ms are not phone numbers: the check is "no spike at the switch vs. the steady state"
const strace = (secs, dt) => ev(([secs, dt]) => { const S = window.__rrRunner(); S.qa.manual(true); const z0 = S.zone; const f = []; let sw = -1;
  for (let i = 0; i < secs / dt; i++) { const t = performance.now(); S.qa.step(1, dt); f.push({ ms: performance.now() - t, zb: S.qa.zb() }); if (sw < 0 && S.zone !== z0) sw = i; }
  const all = f.map((x) => x.ms).sort((a, b) => a - b); const base = f.filter((x, i) => sw < 0 || i < sw - 3).map((x) => x.ms).sort((a, b) => a - b); const bl = f.filter((x) => x.zb >= 0).map((x) => x.ms);
  const q = (a, k) => +a[Math.min(a.length - 1, Math.floor(a.length * k))].toFixed(1);
  return { steps: f.length, switchStep: sw, zone: [z0, S.zone], baseP50: q(base, 0.5), baseMax: q(base, 0.999), blendSteps: bl.length, blendP50: bl.length ? q(bl.sort((a, b) => a - b), 0.5) : null, blendMax: bl.length ? +Math.max(...bl).toFixed(1) : null, switchStepMs: sw >= 0 ? +f[sw].ms.toFixed(1) : null, around: sw >= 0 ? f.slice(Math.max(0, sw - 3), sw + 4).map((x) => Math.round(x.ms)) : [], v: +S.v.toFixed(1) }; }, [secs, dt]);
const out = {};
await calm(); await toEdge(1.2); out.foot = await strace(4, 1 / 60); out.footSwitchMs = await ev(() => window.__rrZoneMs ?? null);
await ev(() => window.__rrRunner().qa.setRide('sports')); await ev(() => window.__rrRunner().qa.manual(false)); await p.waitForTimeout(5000); await calm();
await toEdge(1.2); out.car = await strace(4, 1 / 60); out.carSwitchMs = await ev(() => window.__rrZoneMs ?? null);
await ev(() => window.__rrRunner().qa.setRide('walk')); await ev(() => window.__rrRunner().qa.manual(false)); await p.waitForTimeout(4000); await calm();
await ev(() => window.__rrRunner().qa.zb(3)); await toEdge(0.5); out.shots = [];
for (const tgt of [0.25, 0.5, 0.75]) { const k = await ev((tgt) => { const S = window.__rrRunner(); S.qa.manual(true); for (let i = 0; i < 2000 && S.qa.zb() < tgt; i++) S.qa.step(1, 1 / 60); return S.qa.zb(); }, tgt); await p.waitForTimeout(400); await p.screenshot({ path: DIR + 'mid-blend-' + Math.round(tgt * 100) + '.png' }); out.shots.push(+k.toFixed(2)); }
await ev(() => window.__rrRunner().qa.zb(1.6));
out.errs = errs; console.log(JSON.stringify(out)); await b.close();
