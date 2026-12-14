import { chromium } from 'playwright';
import { mkdirSync, rmSync, writeFileSync } from 'fs';
// t1086u section 10: a 412x915 (Android) flight recording driven by real CDP finger drags, frame by frame on the fixed clock
// (10 fps: one 0.1 s game step per video frame), so the box's CPU renderer does not slow the game down in the video
const PORT = process.env.PORT || 8178; const FR = '/workspace/rr-runner/video/flight-frames/'; rmSync(FR, { recursive: true, force: true }); mkdirSync(FR, { recursive: true });
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const ctx = await b.newContext({ viewport: { width: 412, height: 915 }, hasTouch: true, isMobile: true, serviceWorkers: 'block' });
await ctx.route('**/*', (r) => (/^http:\/\/127\.0\.0\.1/.test(r.request().url()) ? r.continue() : r.abort()));
const p = await ctx.newPage(); const ev = (f, a) => p.evaluate(f, a); const has = async (s) => { try { return !!(await p.$(s)); } catch { return false; } };
const cdp = await ctx.newCDPSession(p); const touch = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map((q) => ({ x: q.x, y: q.y, id: 1, radiusX: 6, radiusY: 6, force: 1 })) });
await p.goto('http://127.0.0.1:' + PORT + '/play.html?runner=1&roadtier=low', { waitUntil: 'commit', timeout: 120000 });
for (let i = 0; i < 180 && !(await has('[data-testid="rr-runner"]')); i++) await p.waitForTimeout(1000);
await p.waitForTimeout(2500);
await ev(() => { const S = window.__rrRunner(); S.nextOb = S.nextCoin = S.nextPow = S.nextRide = 1e12; S.R.nextQAt = 1e9; S.qa.setRide('heli'); }); await p.waitForTimeout(5000);
await ev(() => { const d = document.createElement('div'); d.id = 'qa-cap'; d.style.cssText = 'position:fixed;left:0;right:0;top:150px;text-align:center;font:800 17px system-ui;color:#fff;text-shadow:0 0 6px #000,0 0 2px #000;z-index:99999;pointer-events:none';
  const f = document.createElement('div'); f.id = 'qa-fing'; f.style.cssText = 'position:fixed;width:44px;height:44px;margin:-22px 0 0 -22px;border-radius:22px;background:rgba(255,255,255,.35);border:3px solid #fff;z-index:99999;pointer-events:none;display:none'; document.body.append(d, f); });
const cap = (t) => ev((t) => { document.getElementById('qa-cap').textContent = t; }, t); const fing = (x, y) => ev(([x, y]) => { const f = document.getElementById('qa-fing'); if (x == null) f.style.display = 'none'; else { f.style.display = 'block'; f.style.left = x + 'px'; f.style.top = y + 'px'; } }, [x, y]);
const calm = () => ev(() => { const S = window.__rrRunner(); S.qa.manual(true); S.nextOb = S.nextCoin = S.nextPow = S.nextRide = 1e12; S.R.nextQAt = 1e9; S.rideLeft = 1e9; S.R.powers = {}; });
let n = 0; const frame = async (k0 = 1) => { const k = Math.max(1, Math.round(k0 / 3)); for (let i = 0; i < k; i++) { await ev(() => window.__rrRunner().qa.step(1, 1 / 10)); await p.screenshot({ path: FR + String(n++).padStart(5, '0') + '.jpg', type: 'jpeg', quality: 72 }); } };
const st = () => ev(() => { const S = window.__rrRunner(); return { tx: S.airTX, ty: S.airTY, x: S.x, y: S.yA, hits: S.R.hits, lives: S.R.lives, coins: S.R.coinValue, q: !!document.querySelector('[data-testid="rr-run-question"]') }; });
// a real finger drag from (206, 600) that brings the aim to (gx, gy) metres over k frames
const PX = (0.7 * 412) / 20, PY = (0.5 * 915) / 35;
const dragTo = async (gx, gy, k0 = 24, y0 = 600) => { const k = Math.max(4, Math.round(k0 / 3)); const s = await st(); const dx = (gx - s.tx) * PX, dy = -(gy - s.ty) * PY; const x0 = 206; await touch('touchStart', [{ x: x0, y: y0 }]); await fing(x0, y0); await frame(2);
  for (let i = 1; i <= k; i++) { const x = x0 + (dx * i) / k, y = y0 + (dy * i) / k; await touch('touchMove', [{ x, y }]); await fing(x, y); await frame(); } await touch('touchEnd', []); await fing(null); };
const spawn = (kind, aheadS, ok) => ev(([kind, aheadS, ok]) => { const S = window.__rrRunner(); for (let i = 0; i < 40; i++) { S.items.forEach((l) => { if (l.alive && l.kind === 'obstacle') { l.alive = false; l.obj.parent?.remove(l.obj); } }); const P = S.qa.spawnAir(kind, S.v * aheadS).parts; if (new Function('P', 'return ' + ok)(P)) return P; } return null; }, [kind, aheadS, ok]);
const log = [];
// every segment ends only after everything it spawned is behind the heli (a structure left ahead used to hit the next segment's flight)
const passAll = async (max = 90) => { for (let i = 0; i < max; i++) { const left = await ev(() => { const S = window.__rrRunner(); return S.items.some((l) => l.alive && l.kind !== 'coin' && l.d + (l.hl || 1) + 3 > S.D) || S.items.some((l) => l.alive && l.kind === 'coin' && l.pop <= 0 && l.d + 3 > S.D); }); if (!left) return i; await frame(3); } return -1; };
await calm(); await ev(() => { const S = window.__rrRunner(); S.airTX = S.x = 0; S.airTY = S.yA = 4; S.invuln = 0; S.R.lives = 3; }); await cap('Finger flight · 412x915 · heli ' + (await ev(() => Math.round(window.__rrRunner().v * 3.6))) + ' km/h'); await frame(20);
await cap('1 · Finger drag LEFT = steer left'); await dragTo(-8, 4); await frame(14); log.push({ p: 1, ...(await st()) });
await cap('2 · Finger drag RIGHT = steer right'); await dragTo(8, 4); await frame(14); log.push({ p: 2, ...(await st()) });
await cap('3 · Drag UP = climb'); await dragTo(0, 22, 24, 700); await frame(16); log.push({ p: 3, ...(await st()) });
await cap('4 · Drag DOWN = descend'); await dragTo(0, 2, 24, 420); await frame(16); log.push({ p: 4, ...(await st()) });
// 5: a low crane boom across the whole road: climb over it
let P = await spawn('boom', 2.6, 'P[0].h1 <= 6'); await cap('5 · Low crane boom ahead: climb OVER it'); let h = (await st()).hits; await dragTo(0, P[0].h1 + 4.5, 20, 700); await passAll(); log.push({ p: 5, part: P[0], ...(await st()), hit: (await st()).hits > h });
// 6: elevated platform: drop under it
P = await spawn('deck', 2.6, 'true'); await cap('6 · Elevated platform: fly UNDER it'); h = (await st()).hits; await dragTo(P[0].x, P[0].h0 - 4, 20, 450); await passAll(); log.push({ p: 6, part: P[0], ...(await st()), hit: (await st()).hits > h });
// 7: tall tower: steer around
P = await spawn('tower', 2.8, 'Math.abs(P[0].x) > 4'); await cap('7 · Floating ad blimp / balloon: steer AROUND it'); await dragTo(0, 10, 10); h = (await st()).hits; await dragTo(P[0].x > 0 ? -7 : 7, 10, 18); await passAll(); log.push({ p: 7, part: P[0], ...(await st()), hit: (await st()).hits > h });
// 8: an aerial coin up high
await cap('8 · Aerial coin up high: climb to collect'); let c0 = (await st()).coins; await ev(() => { const S = window.__rrRunner(); S.qaSpawn('coin', { ahead: S.v * 2.4, lane: 1, band: 2 }); S.qaSpawn('coin', { ahead: S.v * 2.5, lane: 1, band: 2 }); });
const cy = await ev(() => { const S = window.__rrRunner(); return S.items.filter((l) => l.alive && l.kind === 'coin').map((l) => [l.x, l.y])[0]; }); await dragTo(cy[0], cy[1], 22, 700); await passAll(); await frame(6); log.push({ p: 8, coin: cy, ...(await st()), got: (await st()).coins - c0 });
// 9: a question mark at mid altitude
await cap('9 · Question mark: fly into it'); await ev(() => { const S = window.__rrRunner(); S.qaSpawn('qmark', { ahead: S.v * 2.4, lane: -1, band: 0 }); });
const qy = await ev(() => { const S = window.__rrRunner(); const L = S.items.filter((l) => l.alive && l.kind === 'qmark')[0]; return [L.x, L.y]; }); await dragTo(qy[0], qy[1], 22, 500);
for (let i = 0; i < 90 && (await ev(() => window.__rrRunner().R.state)) !== 'question'; i++) await frame(3);
for (let i = 0; i < 6; i++) await frame(3); /* the 0.35 s pickup pop, then the panel */
for (let i = 0; i < 40 && !(await st()).q; i++) await p.waitForTimeout(150);
log.push({ p: 9, mark: qy, ...(await st()) }); for (let i = 0; i < 8; i++) await p.screenshot({ path: FR + String(n++).padStart(5, '0') + '.jpg', type: 'jpeg', quality: 72 });
if ((await st()).q) { const item = await ev(() => window.__rrRunner().qa.qItem()); for (const ch of String(Math.max(1, Math.round(item.price)))) { await p.click('[data-testid="road-key-' + ch + '"]'); await p.screenshot({ path: FR + String(n++).padStart(5, '0') + '.jpg', type: 'jpeg', quality: 72 }); } await p.click('[data-testid="road-submit"]');
  for (let i = 0; i < 60 && (await st()).q; i++) { await p.waitForTimeout(120); await p.screenshot({ path: FR + String(n++).padStart(5, '0') + '.jpg', type: 'jpeg', quality: 72 }); } }
log.push({ p: '9-after', ...(await st()) });
await calm(); await ev(() => { const S = window.__rrRunner(); S.invuln = 0; S.R.nextQAt = 1e9; });
// 10: a near miss (no hit, hearts stay) then a real intersection (hit)
P = await spawn('boom', 2.6, 'P[0].h1 <= 6'); await cap('10a · Skim 0.6 m over the boom: NO hit'); h = (await st()).hits; await dragTo(0, P[0].h1 + 1.2 + 0.6, 18, 700); await passAll(); log.push({ p: '10a', part: P[0], ...(await st()), hit: (await st()).hits > h });
await ev(() => { window.__rrRunner().invuln = 0; }); P = await spawn('boom', 2.6, 'P[0].h1 <= 6'); await cap('10b · Into the boom: HIT (only on contact)'); h = (await st()).hits; await dragTo(0, (P[0].h0 + P[0].h1) / 2, 18, 420); await passAll(); log.push({ p: '10b', part: P[0], ...(await st()), hit: (await st()).hits > h });
await cap(''); await frame(10);
writeFileSync('/workspace/rr-runner/video/flight-demo-log.json', JSON.stringify(log, null, 1)); console.log(JSON.stringify({ frames: n, log: log.map((l) => ({ p: l.p, tx: +l.tx.toFixed(1), ty: +l.ty.toFixed(1), y: +l.y.toFixed(1), hit: l.hit, got: l.got, q: l.q, lives: l.lives })) })); await b.close();
