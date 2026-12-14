import { chromium } from 'playwright';
// t1095u: while a runner question is open, the character and camera must hold exactly still (foot / car / heli)
const ride = process.env.RIDE || 'walk';
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const ctx = await b.newContext({ viewport: { width: 412, height: 915 }, hasTouch: true, isMobile: true, serviceWorkers: 'block' });
await ctx.route('**/*', (r) => (/^http:\/\/127\.0\.0\.1/.test(r.request().url()) ? r.continue() : r.abort()));
const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(String(e).slice(0, 200))); const ev = (f, a) => p.evaluate(f, a); const has = async (s) => { try { return !!(await p.$(s)); } catch { return false; } };
await p.goto('http://127.0.0.1:8178/play.html?runner=1&roadtier=low', { waitUntil: 'commit', timeout: 120000 });
for (let i = 0; i < 180 && !(await has('[data-testid="rr-runner"]')); i++) await p.waitForTimeout(1000);
await p.waitForTimeout(3000);
await ev(() => { const S = window.__rrRunner(); S.nextOb = S.nextCoin = S.nextPow = S.nextRide = 1e12; S.R.nextQAt = 1e9; });
if (ride !== 'walk') { await ev((r) => window.__rrRunner().qa.setRide(r), ride); await p.waitForTimeout(6000); await ev(() => { const S = window.__rrRunner(); S.nextOb = S.nextCoin = S.nextPow = S.nextRide = 1e12; S.rideLeft = 1e9; }); }
// snapshot the vehicle subtree world matrices + bones + camera
const snap = () => ev(() => new Promise((res) => { (globalThis).__rrQaScene = {}; requestAnimationFrame(() => requestAnimationFrame(() => { const q = window.__rrQaScene; const S = window.__rrRunner(); res({ nodes: q.nodes, cam: q.cam, frozen: q.frozen, t: q.t, D: S.D }); })); }));
const diff = (a, b) => { let mx = 0, at = -1; const A = a.nodes || [], B = b.nodes || []; for (let i = 0; i < Math.min(A.length, B.length); i++) { const d = Math.abs(A[i] - B[i]); if (d > mx) { mx = d; at = i; } } let cm = 0; for (let i = 0; i < 8; i++) cm = Math.max(cm, Math.abs(a.cam[i] - b.cam[i])); return { n: A.length / 9, len: [A.length, B.length], maxNode: +mx.toFixed(6), at, maxCam: +cm.toFixed(6), dD: +(b.D - a.D).toFixed(4), t: [+(a.t ?? 0).toFixed(3), +(b.t ?? 0).toFixed(3)], frozen: [a.frozen, b.frozen] }; };
const samples = async (n, gap) => { const s = []; for (let i = 0; i < n; i++) { s.push(await snap()); await p.waitForTimeout(gap); } return s; };
await ev(() => window.__rrRunner().qa.manual(false)); await p.waitForTimeout(1500); // real-time play, as on the phone
const pre = await samples(3, 300); const moving = diff(pre[0], pre[2]);
await ev(() => { const S = window.__rrRunner(); S.qaSpawn('qmark', { ahead: 60, lane: S.lane, band: S.ride === 'heli' ? -1 : 0 }); // heli: the ? at the 4 m band, where the heli cruises (band 0 sits at 11 m, above it)
});
for (let i = 0; i < 40 && !(await has('[data-testid="rr-run-question"]')); i++) await p.waitForTimeout(150);
const q = await has('[data-testid="rr-run-question"]'); await p.waitForTimeout(600);
await p.waitForTimeout(400); const fr = await samples(7, 500); await p.screenshot({ path: '/workspace/rr-runner/shots/freeze/q-' + ride + '.png' });
const fz = fr.slice(1).map((x) => diff(fr[0], x));
const item = await ev(() => window.__rrRunner().qa.qItem()); for (const ch of String(Math.max(1, Math.round(item.price)))) await p.click('[data-testid="road-key-' + ch + '"]').catch(() => {});
await p.click('[data-testid="road-submit"]').catch(() => {}); for (let i = 0; i < 50 && (await has('[data-testid="rr-run-question"]')); i++) await p.waitForTimeout(300);
const r0 = await snap(); await p.waitForTimeout(800); const r1 = await snap();
console.log(JSON.stringify({ ride, q, moving, fz, resume: { closed: !(await has('[data-testid="rr-run-question"]')), ...diff(r0, r1), dFromFrozen: +(r0.D - fr[0].D).toFixed(3) }, errs })); await b.close();
