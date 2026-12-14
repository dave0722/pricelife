// t1099u QA: 412x915 runner question screenshot showing one of the new items. Local build on 127.0.0.1 only; every other host is aborted (nothing reaches Supabase).
import { chromium } from 'playwright'; import fs from 'node:fs';
const PORT = process.env.PORT || 8261; const OUT = process.env.OUT || '/workspace/rr-items-shots';
fs.mkdirSync(OUT, { recursive: true });
const NEW = new Set(); for (const f of ['20261205224500_road_extra2_items.sql', '20261206230000_road_extra3_items.sql', '20261212180000_hol_extra3_items.sql']) for (const m of fs.readFileSync('supabase/migrations/' + f, 'utf8').matchAll(/^\('([^']+)'/gm)) NEW.add(m[1]);
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
let done = false; const log = [];
for (let attempt = 1; attempt <= 14 && !done; attempt++) {
  const ctx = await b.newContext({ viewport: { width: 412, height: 915 }, serviceWorkers: 'block' });
  await ctx.route('**/*', (r) => (/^http:\/\/127\.0\.0\.1/.test(r.request().url()) ? r.continue() : r.abort()));
  const p = await ctx.newPage(); const ev = (f, a) => p.evaluate(f, a); const has = async (s) => { try { return !!(await p.$(s)); } catch { return false; } };
  await p.goto('http://127.0.0.1:' + PORT + '/play.html?runner=1&roadtier=low', { waitUntil: 'commit', timeout: 120000 });
  for (let i = 0; i < 180 && !(await has('[data-testid="rr-runner"]')); i++) await p.waitForTimeout(1000);
  await p.waitForTimeout(2000);
  const ids = await ev(() => window.__rrRunner().g.run.itemIds);
  const nNew = ids.filter((x) => NEW.has(x)).length; log.push({ attempt, ids, nNew });
  if (!NEW.has(ids[0])) { await ctx.close(); continue; }
  await ev(() => { const S = window.__rrRunner(); S.qa.manual(true); S.nextOb = S.nextCoin = S.nextPow = S.nextRide = 1e12; S.R.nextQAt = 1e9; S.items.forEach((l) => { if (l.alive) { l.alive = false; l.obj.parent?.remove(l.obj); } }); S.invuln = 0; });
  await ev(() => { const S = window.__rrRunner(); S.qaSpawn('qmark', { ahead: 60, lane: S.lane }); });
  for (let i = 0; i < 80 && !(await has('[data-testid="rr-run-question"]')); i++) await ev(() => window.__rrRunner().qa.step(1, 1 / 30));
  await p.waitForTimeout(1200);
  if (await has('[data-testid="rr-run-question"]')) { await p.screenshot({ path: OUT + '/runner-question-new-item.png' }); const txt = await ev(() => document.querySelector('[data-testid="rr-run-question"]')?.innerText ?? ''); log.push({ question: txt.replace(/\s+/g, ' ').slice(0, 200), itemId: ids[0] }); done = true; }
  await ctx.close();
}
fs.writeFileSync(OUT + '/log.json', JSON.stringify(log, null, 1)); console.log(JSON.stringify({ done, tries: log.filter((l) => l.attempt).length, last: log.slice(-2) }));
await b.close();
