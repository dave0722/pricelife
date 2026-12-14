// t940u: World loading under Chrome network throttling (CDP). Usage: PROFILE=fast|moderate|slow3g|latency|intermittent|failed|cached node qa/world/_net.mjs
import { chromium } from 'playwright'; import fs from 'fs';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const NAME = process.env.PROFILE || 'fast'; const O = '/workspace/world-proof/v4/net/'; const URL0 = process.env.URL0 || 'http://127.0.0.1:8192/';
const NET = { fast: null, moderate: { d: 9e6, l: 170 }, slow3g: { d: 400e3, l: 400 }, latency: { d: 1.6e6, l: 1500 }, intermittent: { d: 9e6, l: 170 }, failed: { d: 9e6, l: 170 }, cached: { d: 400e3, l: 400 } };
const MAXMS = { fast: 240e3, moderate: 240e3, slow3g: 600e3, latency: 400e3, intermittent: 300e3, failed: 240e3, cached: 240e3 }[NAME];
const sw = NAME === 'cached';
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, serviceWorkers: sw ? 'allow' : 'block', deviceScaleFactor: 2 });
if (NAME === 'intermittent') await ctx.route(/\/(world|road)\/.*\.(glb|gltf|bin|hdr|jpg)/, (r) => (Math.random() < 0.25 ? r.abort('connectionreset') : r.continue()));
if (NAME === 'failed') await ctx.route(/(kei-van|plane-tree|street-lamp|runner-anims|village-house)\.glb/, (r) => r.abort('connectionrefused'));
const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => { if (m.type() === 'warning' && /world/i.test(m.text())) errs.push('warn: ' + m.text().slice(0, 100)); });
const cdp = await ctx.newCDPSession(p); await cdp.send('Network.enable'); await cdp.send('Performance.enable');
let t0 = 0, bytes = 0, byWorld = 0, reqs = 0, fromCache = 0; const failedReq = []; const meta = new Map();
cdp.on('Network.requestWillBeSent', (e) => meta.set(e.requestId, { url: e.request.url, t: e.timestamp * 1000 }));
cdp.on('Network.responseReceived', (e) => { const m = meta.get(e.requestId); if (m) { m.status = e.response.status; m.sw = e.response.fromServiceWorker; m.cache = e.response.fromDiskCache || e.response.fromPrefetchCache; } });
cdp.on('Network.loadingFinished', (e) => { const m = meta.get(e.requestId); if (!m || !t0) return; reqs++; bytes += e.encodedDataLength; if (/\/(world|road)\//.test(m.url)) byWorld += e.encodedDataLength; if (m.sw || m.cache) fromCache++; if (m.status >= 400) failedReq.push(m.status + ' ' + m.url.split('/').pop()); });
cdp.on('Network.loadingFailed', (e) => { const m = meta.get(e.requestId); if (m && t0 && !e.canceled) failedReq.push('ERR ' + e.errorText + ' ' + m.url.split('/').pop().split('?')[0]); });
await p.goto(URL0); await p.waitForFunction(() => typeof window.__goQA === 'function', null, { timeout: 120000 }); await sleep(1500);
if (sw) { // warm run: register the service worker, load the world once so its asset cache fills, then reload
  await p.evaluate(() => navigator.serviceWorker.register('sw.js').then(() => navigator.serviceWorker.ready)); await sleep(8000);
  await p.reload(); await p.waitForFunction(() => typeof window.__goQA === 'function', null, { timeout: 120000 });
  await p.evaluate(() => window.__goQA('world')); await p.waitForFunction(() => window.__worldLoaded, null, { timeout: 400000 }); await sleep(3000);
  console.log('warm run done; sw controlled:', await p.evaluate(() => !!navigator.serviceWorker.controller)); await p.reload(); await p.waitForFunction(() => typeof window.__goQA === 'function', null, { timeout: 120000 }); await sleep(1500);
}
if (NET[NAME]) await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: NET[NAME].l, downloadThroughput: NET[NAME].d / 8, uploadThroughput: NET[NAME].d / 8 / 4 });
t0 = Date.now(); await p.evaluate(() => window.__goQA('world'));
const T = {}; let shotPl = false; const poll = async () => p.evaluate(() => ({ ff: !!window.__worldFirstFrame, pl: !!window.__worldPlayable, ld: !!window.__worldLoaded, ov: !!document.querySelector('[data-testid="world-loading"]'), fatal: !!document.querySelector('[data-testid="world-fatal"]'), pct: document.querySelector('[data-testid="world-loading-pct"]')?.innerText ?? document.querySelector('[data-testid="world-loading-banner"]')?.innerText ?? '' })).catch(() => null);
let lastPct = '';
while (Date.now() - t0 < MAXMS) { const s = await poll(); if (!s) { await sleep(500); continue; } const el = Date.now() - t0;
  if (s.pct && s.pct !== lastPct) { lastPct = s.pct; }
  if (s.ff && !T.firstFrame) T.firstFrame = el; if (s.pl && !T.playable) { T.playable = el; T.mbAtPlayable = +(bytes / 1048576).toFixed(2); } if (!s.ov && s.pl && !T.overlayGone) T.overlayGone = el;
  if (s.fatal && !T.fatal) { T.fatal = el; break; }
  if (T.overlayGone && !shotPl) { shotPl = true; await sleep(1200); await p.screenshot({ path: `${O}${NAME}-1-playable.png`, timeout: 120000 }); }
  if (s.ld) { T.ready = el; break; } await sleep(400); }
// controls respond as soon as it is playable?
let ctl = null; try { ctl = await p.evaluate(async () => { const sc = window.__worldScene; if (!sc) return null; const a = sc.pose(); window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyW', key: 'w' })); await new Promise((r) => setTimeout(r, 3000)); window.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyW', key: 'w' })); const b = sc.pose(); return Math.hypot(b.x - a.x, b.z - a.z); }); } catch {}
const st = await p.evaluate(() => window.__worldStats ? window.__worldStats() : null).catch(() => null); const pm = await cdp.send('Performance.getMetrics').catch(() => null);
const heap = pm?.metrics?.find((m) => m.name === 'JSHeapUsedSize')?.value;
await p.screenshot({ path: `${O}${NAME}-2-end.png`, timeout: 120000 });
const out = { profile: NAME, ms: T, stoppedAtMs: Date.now() - t0, reqsAfterStart: reqs, totalMB: +(bytes / 1048576).toFixed(2), worldAssetMB: +(byWorld / 1048576).toFixed(2), servedFromCache: fromCache, failedRequests: failedReq.length, failedList: [...new Set(failedReq)].slice(0, 12), pct: lastPct, driveMovedM: ctl && +ctl.toFixed(1),
  stats: st && { fps: +st.fps.toFixed(1), frameMs: +st.frameMsAvg.toFixed(1), calls: st.calls, tris: st.tris, loadMs: st.loadMs && Math.round(st.loadMs), firstFrameMs: st.firstFrameMs && Math.round(st.firstFrameMs), playableMs: st.playableMs && Math.round(st.playableMs), nearMs: st.nearMs && Math.round(st.nearMs), net: { ...st.net, bytes: +(st.net.bytes / 1048576).toFixed(2), mbps: +st.net.mbps.toFixed(2), failed: st.net.failed.length }, failedAssets: st.failedAssets.map((u) => u.split('/').pop().split('?')[0]).slice(0, 10), geometries: st.geometries, textures: st.textures, heapMB: st.heapMB, quality: st.quality },
  jsHeapMB: heap && +(heap / 1048576).toFixed(0), errors: errs.slice(0, 6) };
fs.writeFileSync(`${O}${NAME}.json`, JSON.stringify(out, null, 1)); console.log(JSON.stringify(out)); await b.close();
