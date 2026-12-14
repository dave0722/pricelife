import { chromium } from 'playwright';
const K = +(process.env.K || 5); // runner SPEED_K: spawn distances and press gaps scale with speed (constant reaction time)
// deterministic runner tests: the road runs on a fixed-step clock (S.qa.manual + S.qa.step), never on real-time key timing
const DIR = '/workspace/rr-runner/shots/v4q/'; const PORT = process.env.PORT || 8178;
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-precise-memory-info'] });
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
await ctx.route('**/*', (r) => (/^http:\/\/127\.0\.0\.1/.test(r.request().url()) ? r.continue() : r.abort()));
await ctx.addInitScript((k) => { window.__runLog = []; window.K = k; }, K);

import fs from 'fs';
// local mock of lb_road_submit (supabase/migrations/20261201120000_road_progress.sql road.submit): same argument checks, item table from the seeded pools
const POOL = new Map();
for (const f of ['supabase/showdown-pool.json', 'supabase/items-v3.json']) { try { for (const it of JSON.parse(fs.readFileSync(f, 'utf8')).items) POOL.set(it.id, it.price); } catch {} }
for (const f of fs.readdirSync('supabase/migrations').filter((f) => /item/.test(f))) { const t = fs.readFileSync('supabase/migrations/' + f, 'utf8'); for (const m of t.matchAll(/\(\s*'([a-z0-9][a-z0-9_-]+)'\s*,\s*'[^']*'\s*,[^)]*?([0-9]+(?:\.[0-9]+)?)\s*[,)]/g)) if (!POOL.has(m[1])) POOL.set(m[1], +m[2]); }
const calls = [];
const mockSubmit = (a) => { const err = (e) => { calls.push({ a, error: e }); throw new Error(e); };
  if (!a.p_run || !/^[0-9a-f-]{36}$/.test(a.p_run) || !a.p_ride) err('bad_run');
  const n = a.p_items?.length ?? 0; if (n < 1 || n > 10 || a.p_picks.length !== n || new Set(a.p_items).size !== n) err('bad_run');
  const prices = a.p_items.map((id) => POOL.get(id)); if (prices.some((p) => p == null)) err('bad_items:' + a.p_items.filter((id) => !POOL.has(id)).join(','));
  for (const p of a.p_picks) if (p != null && (typeof p !== 'number' || p <= 0 || p > 1e13)) err('bad_run');
  const per = a.p_picks.map((p, i) => (p == null ? 0 : Math.round(Math.max(0, 100 - (Math.abs(p - prices[i]) / prices[i]) * 100))));
  calls.push({ a, ok: true, prices, per }); return { status: 'ok', earned: per.reduce((x, y) => x + y, 0), points: per.reduce((x, y) => x + y, 0) }; };
await ctx.exposeFunction('__rrMockNode', (a) => { try { return { r: mockSubmit(a) }; } catch (e) { return { e: String(e.message) }; } });
await ctx.addInitScript(() => { window.__rrSubmitMock = async (a) => { const x = await window.__rrMockNode(a); if (x.e) throw new Error(x.e); return x.r; }; });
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

const snap = () => ev(() => { const S = window.__rrRunner(); return { D: S.D, x: S.x, y: S.y, lane: S.lane, v: S.v, lives: S.R.lives, coins: S.R.coins, coinValue: S.R.coinValue, active: S.R.active, ride: S.ride, items: S.items.filter((l) => l.alive).map((l) => l.kind + ':' + l.d.toFixed(2) + ':' + l.x.toFixed(2)).join('|'), score: S.R.score ?? null }; });
const out = { qs: [] };
await ev(() => { const S = window.__rrRunner(); S.nextOb = S.nextPow = S.nextRide = 1e12; S.R.nextQAt = 1e9; });
const openQ = async () => { await ev(() => { const S = window.__rrRunner(); S.qaSpawn('qmark', { ahead: 60, lane: S.lane }); }); for (let i = 0; i < 80 && !(await has('[data-testid="rr-run-question"]')); i++) { await run(0.1, 1 / 30); } await p.waitForTimeout(500); return has('[data-testid="road-submit"]'); };
const typeAndSubmit = async (v) => { for (const ch of String(v)) await p.click('[data-testid="road-key-' + ch + '"]'); await p.click('[data-testid="road-submit"]'); };
for (let k = 0; k < 10; k++) {
  const opened = await openQ(); const item = await ev(() => window.__rrRunner().qa.qItem());
  const pick = k === 2 ? Math.round(item.price * 12) + 1 : Math.max(1, Math.round(item.price * (k % 2 ? 1.05 : 1)));
  const rec = { k, opened, id: item.id, price: item.price, pick };
  if (k === 0) { await shot('q-open'); const a = await snap(); await run(1, 1 / 30); await p.waitForTimeout(1500); const b = await snap(); rec.frozen = JSON.stringify(a) === JSON.stringify(b); rec.before = a;
    rec.timerText = await p.evaluate(() => document.body.innerText.match(/QUESTION \d+ OF 10/)?.[0] ?? null); rec.hasPrompt = await p.evaluate(() => /average price/i.test(document.body.innerText)); rec.hasRange = await has('[data-testid="road-hint"]'); }
  await typeAndSubmit(pick); if (k === 0) { await shot('q-locked'); await p.waitForSelector('[data-testid="rr-q-feedback"]', { timeout: 4000 }).catch(() => {}); rec.feedback = await p.evaluate(() => document.querySelector('[data-testid="rr-q-feedback"]')?.innerText ?? null); await shot('q-feedback'); }
  for (let w = 0; w < 30 && (await has('[data-testid="rr-run-question"]')); w++) await p.waitForTimeout(500); rec.closed = !(await has('[data-testid="rr-run-question"]'));
  if (k === 0) { const c = await snap(); rec.after = c; rec.resume = { sameD: c.D === rec.before.D, sameLane: c.lane === rec.before.lane, sameX: c.x === rec.before.x, sameV: c.v === rec.before.v, sameLives: c.lives === rec.before.lives, sameCoins: c.coins === rec.before.coins, ride: c.ride }; await run(0.5, 1 / 30); rec.movesAfter = (await snap()).D > c.D; }
  rec.R = await ev(() => { const R = window.__rrRunner().R; return { answered: R.answered, lives: R.lives, state: R.state, items: R.items.length }; });
  out.qs.push(rec); if (rec.R.state === 'over') break; }
await run(8, 1 / 30); await p.waitForTimeout(2500); await shot('results');
out.mockCalls = calls; out.resultsText = await p.evaluate(() => document.body.innerText.slice(0, 400)); out.errors = errs.slice(0, 5);
console.log(JSON.stringify(out)); await b.close();
