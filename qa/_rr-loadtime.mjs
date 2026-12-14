// rr-gfx loading screen: cold load timing under throttled networks (SwiftShader headless: GPU/shader time is pessimistic)
import { chromium } from 'playwright';
const PORT = process.env.PORT || 8179; const NET = process.env.NET || '4g'; const DIR = process.env.DIR || '/workspace/rr-runner/shots/load/';
const NETS = { '4g': { latency: 85, downloadThroughput: 9e6 / 8, uploadThroughput: 1.5e6 / 8 }, 'fast3g': { latency: 562, downloadThroughput: 1.44e6 / 8, uploadThroughput: 0.675e6 / 8 }, none: null };
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const ctx = await b.newContext({ viewport: { width: 412, height: 915 }, deviceScaleFactor: 2, serviceWorkers: 'block' });
await ctx.route('**/*', (r) => (/^http:\/\/127\.0\.0\.1/.test(r.request().url()) ? r.continue() : r.abort()));
await ctx.addInitScript(() => { window.__runLog = []; window.__t0 = Date.now(); });
const p = await ctx.newPage(); const cdp = await ctx.newCDPSession(p); await cdp.send('Network.enable'); await cdp.send('Network.setCacheDisabled', { cacheDisabled: false });
if (NETS[NET]) await cdp.send('Network.emulateNetworkConditions', { offline: false, ...NETS[NET] });
let bytes = 0, reqs = 0; const urls = {}; const per = []; cdp.on('Network.requestWillBeSent', (e) => { urls[e.requestId] = e.request.url; }); cdp.on('Network.loadingFinished', (e) => { bytes += e.encodedDataLength; reqs++; per.push([e.encodedDataLength, (urls[e.requestId] || '').replace(/^https?:\/\/[^/]+/, '').split('?')[0], Date.now() - t0]); });
const errs = []; p.on('pageerror', (e) => errs.push(String(e).slice(0, 200)));
const t0 = Date.now(); const T = {}; const mark = (k) => { if (!(k in T)) T[k] = Date.now() - t0; };
await p.goto('http://127.0.0.1:' + PORT + '/play.html?runner=1&roadtier=medium', { waitUntil: 'commit', timeout: 300000 });
let shotMid = false; const labels = [];
for (let i = 0; i < 1800; i++) {
  const st = await p.evaluate(() => ({ load: !!document.querySelector('[data-testid="rr-loading"]'), lab: document.querySelector('[data-testid="rr-loading-label"]')?.textContent || '', run: !!document.querySelector('[data-testid="rr-runner"]'), ms: window.__rrLoadMs })).catch(() => ({}));
  if (st.load) { mark('loadingShown'); if (st.lab && (labels.at(-1)||[])[1] !== st.lab) labels.push([Date.now() - t0, st.lab]); if (!shotMid && /\((\d+)\/(\d+)\)/.test(st.lab)) { const m = st.lab.match(/\((\d+)\/(\d+)\)/); if (+m[1] >= 3) { shotMid = true; await p.screenshot({ path: DIR + 'loading-' + NET + '.png', timeout: 120000 }); } } if (/failed/.test(st.lab)) { T.failed = st.lab; break; } }
  if (st.run) { mark('runActive'); T.preloadMs = st.ms; await p.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))); mark('firstRunFrame'); await p.screenshot({ path: DIR + 'first-frame-' + NET + '.png', timeout: 120000 }); break; }
  await p.waitForTimeout(250);
}
if (process.env.TOP) { const fs = await import('node:fs'); fs.writeFileSync(process.env.TOP, JSON.stringify(per.sort((a, b) => b[0] - a[0]))); }
for (let i = 0; i < 160 && T.firstRunFrame; i++) { const d = await p.evaluate(() => window.__rrBgDone).catch(() => null); if (d) break; await p.waitForTimeout(500); }
const runLog = await p.evaluate(() => ({ on: (window.__runLog || []).find((e) => e.e === 'on' && e.v)?.at, firstTick: window.__rrFirstTick, dtLoadedAt: window.__rrDtLoadedAt, bgDone: window.__rrBgDone, preloadMs: window.__rrLoadMs })).catch(() => null); const nav = await p.evaluate(() => performance.timeOrigin - window.__t0).catch(() => 0);
console.log(JSON.stringify({ runLog, nav }));
console.log(JSON.stringify({ NET, T, MB: +(bytes / 1048576).toFixed(1), reqs, labels: labels.slice(0, 20), errs }, null, 1));
await b.close();
