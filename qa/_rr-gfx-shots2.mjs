// rr-gfx round 2 proof shots (390x844, SwiftShader headless - not a phone). Variants:
//  before: gfx off, Downtown Lights zone | after: Downtown on, same zone + moment | z0: Downtown forced in zone 0 (same angle as the stage-3 shot)
//  close-ups (camera override __runCam): character, foot obstacles, car, heli drone; high view of the buildings
import { chromium } from 'playwright';
const DIR = process.env.DIR || '/workspace/rr-runner/shots/gfx2/'; const PORT = process.env.PORT || 8179; const TIER = process.env.TIER || 'medium';
const ONLY = (process.env.ONLY || '').split(',').filter(Boolean);
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const out = {};
async function page(init) {
  const ctx = await b.newContext({ viewport: { width: Number(process.env.W || 390), height: Number(process.env.H || 844) }, deviceScaleFactor: 2, serviceWorkers: 'block' });
  await ctx.route('**/*', (r) => (/^http:\/\/127\.0\.0\.1/.test(r.request().url()) ? r.continue() : r.abort()));
  if (process.env.FORCE) await ctx.addInitScript(() => { window.__dtForce = true; });
  if (process.env.RUNCAM) await ctx.addInitScript((c) => { window.__runCam = JSON.parse(c); }, process.env.RUNCAM);
  await ctx.addInitScript(init.fn, init.arg); const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(String(e).slice(0, 200)));
  const ev = (f, a) => p.evaluate(f, a); const has = async (s) => { try { return !!(await p.$(s)); } catch { return false; } };
  await p.goto('http://127.0.0.1:' + PORT + '/play.html?runner=1&roadtier=' + TIER, { waitUntil: 'commit', timeout: 400000 });
  for (let i = 0; i < 180 && !(await has('[data-testid="rr-runner"]')); i++) await p.waitForTimeout(1000);
  await p.waitForFunction(() => window.__rrFirstTick != null, null, { timeout: 300000 }).catch(() => {}); await p.waitForTimeout(Number(process.env.RUNWAIT || 1500)); await ev(() => window.__roadDbg?.().snapCam?.()); await p.waitForTimeout(Number(process.env.SNAPWAIT || 0)); await ev(() => { const S = window.__rrRunner(); S.invuln = 1e9; S.nextOb = S.nextCoin = S.nextPow = S.nextRide = 1e12; S.R.nextQAt = 1e9; });
  return { ctx, p, ev, errs };
}
const waitDt = async (ev, p) => { for (let i = 0; i < 90; i++) { const st = await ev(() => window.__downtown?.stats?.()); if (!st || !st.active || st.ready || st.loadErr) break; await p.waitForTimeout(1000); } for (let i = 0; i < 60; i++) { if (await ev(() => !window.__obModels || window.__obModels.ready() || !!window.__obModels.error())) break; await p.waitForTimeout(1000); } };
const toZone = (ev, z) => ev((z) => { const S = window.__rrRunner(); S.R.active = z * 120 + 5; /* t1098u: districts by active play time */ }, z);
const run = (want) => !ONLY.length || ONLY.includes(want);
for (const [name, arg, zone] of [['before', { off: 1 }, 5], ['after', {}, 5], ['z0', { force: 1 }, 0]]) {
  if (!run(name)) continue;
  const { ctx, p, ev, errs } = await page({ fn: (a) => { if (a.off) window.__gfxOff = true; if (a.force) window.__dtForce = true; }, arg });
  if (zone && !process.env.FORCE) { await toZone(ev, zone); await p.waitForTimeout(9000); }
  await waitDt(ev, p); await p.waitForTimeout(4000);
  // same moment for before / after: hold the road at a fixed distance into the zone
  await ev(() => { const S = window.__rrRunner(); S.qa.manual(true); });
  await ev(() => window.__roadDbg?.().snapCam?.()); await ev(() => window.__rrRunner().qa.step(2, 1 / 60)); // the camera ease crawls at 0.1 fps in software GL: snap it so the __runCam override shows
  await p.waitForTimeout(2500); await p.screenshot({ path: DIR + name + '.png', timeout: 400000 });
  out[name] = await ev(() => ({ zone: window.__rrRunner().zone, D: Math.round(window.__rrRunner().D - window.__rrRunner().D0), dt: window.__downtown?.stats?.() ?? null }));
  out[name].errs = errs; await ctx.close();
}
const close = async (name, cam, ride, spawns, zone = 5) => {
  if (!run(name)) return;
  const { ctx, p, ev, errs } = await page({ fn: (c) => { window.__runCam = c; }, arg: cam });
  if (!process.env.FORCE) { await toZone(ev, zone); await p.waitForTimeout(9000); } await waitDt(ev, p);
  if (ride) { await ev((r) => window.__rrRunner().qa.setRide(r), ride); await p.waitForTimeout(5000); }
  await ev(() => { const S = window.__rrRunner(); S.qa.manual(true); });
  await ev((sp) => { const S = window.__rrRunner(); for (const s of sp) S.qaSpawn(s.kind, s); S.qa.step(1, 1 / 60); }, spawns);
  await p.waitForTimeout(3500); await p.screenshot({ path: DIR + name + '.png', timeout: 400000 }); out[name] = { errs, obs: await ev(() => window.__rrRunner().items.filter((l) => l.alive && l.kind === 'obstacle').map((l) => [l.ob, +(l.d - window.__rrRunner().D).toFixed(1), l.lane, l.obj.children.length])) }; await ctx.close();
};
await close('close-character', { foot: { dd: 2.4, h: 1.5, pitch: 0.07 } }, null, []);
await close('close-obstacles-foot', { foot: { dd: 3.4, h: 2.0, pitch: 0.12 } }, null, [{ kind: 'obstacle', ob: 'jump', ahead: 16, lane: -1 }, { kind: 'obstacle', ob: 'slide', ahead: 26, lane: 0 }, { kind: 'obstacle', ob: 'block', ahead: 20, lane: 1 }, { kind: 'obstacle', ob: 'jump', ahead: 34, lane: 2 }]);
await close('close-car', { car: { dd: 9, h: 4.5, pitch: 0.2 } }, 'sports', [{ kind: 'obstacle', ob: 'car', ahead: 22, lane: -1 }, { kind: 'obstacle', ob: 'car', ahead: 30, lane: 1 }, { kind: 'obstacle', ob: 'block', ahead: 38, lane: 0 }]);
await close('close-air', {}, 'heli', [{ kind: 'obstacle', ob: 'air', ahead: 45, lane: 0, band: 0 }, { kind: 'obstacle', ob: 'air', ahead: 60, lane: -1, band: 1 }]);
await close('close-buildings', { foot: { dd: 14, h: 7, pitch: 0.06 } }, null, []);
await close('close-bld-a', { foot: { dd: 3, h: 2, pitch: -0.38 } }, null, []);
await close('close-bld-b', { foot: { dd: 24, h: 16, pitch: 0.12 } }, null, []);
await close('cam-car', {}, 'sports', [{ kind: 'obstacle', ob: 'car', ahead: 30, lane: 1 }]);
await close('cam-heli', {}, 'heli', []);
await close('close-road', { foot: { dd: -5, h: 1.7, pitch: 0.5 } }, null, []);
console.log(JSON.stringify(out, null, 1)); await b.close();
