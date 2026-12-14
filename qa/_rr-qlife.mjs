import { chromium } from 'playwright';
// does the question timer / a slow-but-correct answer cost a life? (real clock; Classic rule: timeout = way off = -1 life)
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const ctx = await b.newContext({ viewport: { width: 412, height: 915 }, serviceWorkers: 'block' });
await ctx.route('**/*', (r) => (/^http:\/\/127\.0\.0\.1/.test(r.request().url()) ? r.continue() : r.abort()));
const p = await ctx.newPage(); const ev = (f, a) => p.evaluate(f, a); const has = async (s) => { try { return !!(await p.$(s)); } catch { return false; } };
await p.goto('http://127.0.0.1:8178/play.html?runner=1&roadtier=low', { waitUntil: 'commit', timeout: 120000 });
for (let i = 0; i < 180 && !(await has('[data-testid="rr-runner"]')); i++) await p.waitForTimeout(1000);
await p.waitForTimeout(2500);
await ev(() => { const S = window.__rrRunner(); S.qa.manual(true); S.nextOb = S.nextCoin = S.nextPow = S.nextRide = 1e12; S.R.nextQAt = 1e9; S.invuln = 1e9; });
const open = async () => { await ev(() => { const S = window.__rrRunner(); S.qaSpawn('qmark', { ahead: 60, lane: S.lane }); for (let i = 0; i < 80 && S.R.state !== 'question'; i++) S.qa.step(1, 1 / 30); for (let i = 0; i < 20; i++) S.qa.step(1, 1 / 30); }); for (let i = 0; i < 40 && !(await has('[data-testid="rr-run-question"]')); i++) await p.waitForTimeout(150); };
const lives = () => ev(() => { const S = window.__rrRunner(); const g = S.g.run.guesses; return { lives: S.R.lives, last: g.length ? { pick: g[g.length - 1].pick, pct: g[g.length - 1].pctOff, to: g[g.length - 1].timedOut } : null, state: S.R.state }; });
const out = {};
await open(); const item = await ev(() => window.__rrRunner().qa.qItem()); const t0 = Date.now();
for (const ch of String(Math.max(1, Math.round(item.price)))) await p.click('[data-testid="road-key-' + ch + '"]'); await p.click('[data-testid="road-submit"]'); out.prompt = { price: item.price, tookMs: Date.now() - t0, ...(await lives()) };
for (let i = 0; i < 40 && (await has('[data-testid="rr-run-question"]')); i++) await p.waitForTimeout(300);
await ev(() => { const S = window.__rrRunner(); S.invuln = 1e9; });
await open(); const t1 = Date.now(); await p.waitForFunction(() => window.__rrRunner().R.state !== 'question', null, { timeout: 40000 }).catch(() => {}); out.timeout = { waitedMs: Date.now() - t1, ...(await lives()) };
console.log(JSON.stringify(out)); await b.close();
