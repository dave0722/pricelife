// Air drive start QA (Nov 29): E2E+preview build on 127.0.0.1 (node qa/serve.mjs dist-e2e 8177), ?ride=jet&power=5; logs coins left behind the ride. NOT for live.
// probe: autopilot through air drives on an E2E build (127.0.0.1 only), log coins that vanish without being collected
import { chromium } from 'playwright';
const BASE = process.env.BASE || 'http://127.0.0.1:8177'; const RIDE = process.env.RIDE || 'jet'; const DRIVES = Number(process.env.DRIVES || 2);
const AUTO = process.env.AUTO !== '0';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const click = (p, sel) => p.click(sel, { force: true, timeout: 15000 });
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const ctx = await b.newContext({ viewport: { width: 412, height: 915 }, deviceScaleFactor: 1, serviceWorkers: 'block' });
await ctx.route('**/*', (r) => (/^http:\/\/127\.0\.0\.1/.test(r.request().url()) ? r.continue() : r.abort()));
const p = await ctx.newPage(); p.on('pageerror', (e) => console.log('PAGEERR', e.message));
await p.goto(`${BASE}/?ride=${RIDE}&perf=1${process.env.Q || ''}`, { waitUntil: 'domcontentloaded' });
await p.waitForSelector('[data-testid="road-submit"]', { timeout: 180000 });
await p.waitForFunction(() => window.__roadPerf?.renderer, null, { timeout: 120000 }).then(() => p.evaluate(() => { window.__roadPerf.renderer.render = function () {}; }));
for (let d = 0; d < DRIVES; d++) {
  await p.waitForSelector('[data-testid="road-submit"]', { timeout: 120000 });
  const exact = await p.evaluate(() => window.__roadDebug?.price ?? null);
  for (const ch of String(Math.max(1, Math.round(exact || 10)))) await click(p, `[data-testid="road-key-${ch}"]`);
  await click(p, '[data-testid="road-submit"]');
  await p.waitForSelector('[data-testid="road-drive"]', { timeout: 120000 }); await click(p, '[data-testid="road-drive"]');
  // in-page sampler every animation frame: coins near the ride, ride x/y
  await p.evaluate(() => { window.__inpage = true; const log = (window.__probe = []); let prev = new Map(); let lastCol = 0;
    const HITCH = Number(new URLSearchParams(location.search).get('hitch') || 0); const tick = () => { const st = window.__roadDebug?.coins?.(); if (st && st.active) { if (HITCH && st.t < 3500) { const e = performance.now() + HITCH; while (performance.now() < e) {} } if (window.__inpage) { const ahead = st.coins.filter((c) => c[0] > 1).sort((a, c) => a[0] - c[0]); const tg = ahead[0]; if (tg) window.__roadDebug.steer(Math.max(-1, Math.min(1, tg[1] / 4.8))); }
        const cur = new Map(); for (const c of st.coins) cur.set(`${c[1]}|${c[2]}|${c[3]}`, c);
        const s = window.__roadDebug.scene().stats();
        if (st.collected < lastCol) lastCol = 0;
        for (const [k, c] of prev) if (!cur.has(k)) {} // keys shift with travel; use the raw list instead
        log.push({ v: Math.round(window.__roadDebug.scene().stats().speed ?? -1), t: st.t, col: st.collected, x: st.rideX, y: st.rideY, alt: s.alt, near: st.coins.filter((c) => c[0] > -6 && c[0] < 30) });
      } requestAnimationFrame(tick); }; requestAnimationFrame(tick); });
  const t0 = Date.now();
  while (Date.now() - t0 < 120000) {
    const st = await p.evaluate(() => window.__roadDebug?.coins?.());
    if (!st || !st.active) { if (Date.now() - t0 > 3000) break; await sleep(50); continue; }
    if (false) { const ahead = (st.coins || []).filter((c) => c[0] > 1).sort((a, c) => a[0] - c[0]); const tgt = ahead[0];
      if (tgt) await p.evaluate(([x, dy]) => { window.__roadDebug.steer(Math.max(-1, Math.min(1, x / 4.8))); }, [tgt[1], 0]);
      if (tgt && tgt[2] != null) await p.evaluate((y) => { const c = y < 3 ? -0.75 : y < 8 ? 0 : 0.4; window.__roadDebug.scene().setClimb(c); }, tgt[2]); }
    await sleep(30);
  }
  const log = await p.evaluate(() => window.__probe);
  // a coin "passed": present with offset in (0, 8] then gone at the next sample while collected did not rise enough
  let misses = [];
  for (let i = 1; i < log.length; i++) { const a = log[i - 1], c = log[i]; const goneN = a.near.filter((k) => k[0] < 6).length - c.near.filter((k) => k[0] < 6 && k[0] > -6).length; }
  // simpler: report every sample where a coin sits within 3 m ahead/behind of the ride, with its lateral/vertical offset
  const close = log.filter((r) => r.near.some((k) => k[0] < -0.5));
  const end = log[log.length - 1];
  console.log(`drive ${d}: samples ${log.length}, collected ${end?.col}, t_end ${end?.t}`);
  for (const r of close) for (const k of r.near.filter((k) => k[0] < -0.5)) console.log(`  t=${r.t.toFixed(0)} col=${r.col} ride x=${r.x?.toFixed(2)} y=${r.y?.toFixed(2)} alt=${r.alt} | coin dT=${k[0]} x=${k[1]} y=${k[2]} boost=${k[3]}`);
  for (const r of log.filter((r, i) => r.t < 4500 && i % 6 === 0)) console.log(`   t=${r.t.toFixed(0)} col=${r.col} x=${r.x?.toFixed(2)} y=${r.y?.toFixed(2)} near=${JSON.stringify(r.near)} v=${r.v}`);
  console.log('  first samples', JSON.stringify(log.slice(0, 3).map((r) => ({ t: r.t, x: r.x, y: r.y, alt: r.alt }))));
}
await b.close();
