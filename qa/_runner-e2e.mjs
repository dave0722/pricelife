import { chromium } from 'playwright';
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const ctx = await b.newContext({ viewport: { width: 390, height: 780 }, serviceWorkers: 'block' });
await ctx.route('**/*', (r) => (/^http:\/\/127\.0\.0\.1/.test(r.request().url()) ? r.continue() : r.abort()));
const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(String(e).slice(0, 200)));
await p.goto('http://127.0.0.1:' + (process.env.PORT || 8177) + '/play.html?runner=1', { waitUntil: 'commit', timeout: 120000 });
const safe$ = async (s) => { try { return await p.$(s); } catch { return null; } };
const shot = (n) => p.screenshot({ path: '/workspace/rr-runner/shots/' + n + '.png' });
for (let i = 0; i < 90; i++) { await p.waitForTimeout(2000);
  if (await safe$('[data-testid="runner"]')) break;
  for (const id of ['btn-world', 'road-btn-world', 'title-play', 'btn-play']) { const el = await safe$('[data-testid="' + id + '"]'); if (el) { try { await el.click({ timeout: 2000 }); } catch {} break; } }
  if (i % 5 === 4) console.log('waiting', i, p.url(), await p.evaluate(() => [...document.querySelectorAll('[data-testid]')].slice(0, 10).map((e) => e.getAttribute('data-testid')).join(',')).catch(() => 'nav'));
}
const ok = !!(await safe$('[data-testid="runner"]')); console.log('runner started', ok);
if (ok) {
  await p.waitForTimeout(3000); const a = await p.evaluate(() => { const r = window.__runner(); return { s: r.S.s, lane: r.S.lane, live: r.S.live.filter((l) => l.alive).length, d: r.S.lastD, R: { ...r.S.R, items: undefined, picks: undefined } }; }); console.log('t+3', JSON.stringify(a));
  await shot('runner-start');
  await p.keyboard.press('KeyA'); await p.waitForTimeout(1200); const lane = await p.evaluate(() => { const r = window.__runner(); const pose = window.__worldScene.pose(); return { lane: r.S.lane, pose }; }); console.log('lane', JSON.stringify(lane));
  await p.keyboard.press('Space'); await p.waitForTimeout(250); console.log('jumpY', JSON.stringify(await p.evaluate(() => window.__worldScene.pose().y)));
  // run 40 s, answering questions when they pop
  const t0 = Date.now(); let fps = [];
  while (Date.now() - t0 < Number(process.env.RUN_S || 40) * 1000) { await p.waitForTimeout(1000);
    const st = await p.evaluate(() => window.__worldStats ? window.__worldStats().fps : 0); fps.push(st);
    // dodge: steer to a lane with no obstacle ahead
    await p.evaluate(() => { const r = window.__runner(); const S = r.S; if (!S) return; const ahead = S.live.filter((l) => l.alive && l.kind === 'obstacle' && l.s > S.s && l.s < S.s + 14);
      for (const o of ahead) { if (o.ob === 'jump' && o.s - S.s < 6) S.jump = true; else if (o.ob === 'slide' && o.s - S.s < 6) S.slideT = 0.85; else if (o.ob !== 'jump' && o.ob !== 'slide') { const myOff = [-2.2, 0, 2.2][S.lane + 1]; if (Math.abs(o.off - myOff) < 1.5) S.lane = S.lane === 1 ? 0 : S.lane + 1; } }
      const q = S.live.find((l) => l.alive && l.kind === 'qmark' && l.s > S.s); if (q) S.lane = Math.round(q.off / 2.2); });
    const qq = await safe$('[data-testid="runner-question"]'); if (qq) { await shot('question'); const before = await p.evaluate(() => ({ ...window.__worldScene.pose() })); await p.click('[data-testid="runner-opt-0"]'); await p.waitForTimeout(1800); const after = await p.evaluate(() => ({ ...window.__worldScene.pose() })); console.log('question resume', JSON.stringify({ before, after })); }
    if (await safe$('[data-testid="runner-results"]')) break; }
  const z = await p.evaluate(() => { const r = window.__runner(); const S = r.S; return S ? { s: Math.round(S.s), R: { lives: S.R.lives, coins: S.R.coinValue, hits: S.R.hits, answered: S.R.answered, collected: S.R.collected, active: Math.round(S.R.active), districts: S.R.districts } } : null; });
  console.log('end', JSON.stringify(z), 'fps', JSON.stringify(fps.slice(-10)), 'stats', JSON.stringify(await p.evaluate(() => { const s = window.__worldStats(); return { fps: s.fps, calls: s.calls, tris: s.tris, heapMB: s.heapMB, geometries: s.geometries, quality: s.quality }; })));
  await shot('runner-after');
}
console.log('errors', JSON.stringify(errs.slice(0, 5)));
await b.close();