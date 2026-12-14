// t969u night lights: same 6 cameras before/after. usage: node _t969.mjs before|after
import { chromium } from 'playwright';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)); const L = (...a) => console.log(new Date().toTimeString().slice(0, 8), ...a); const O = `/workspace/world-proof/v4/t969/${process.argv[2]}/`;
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, serviceWorkers: 'block' }); const p = await ctx.newPage();
p.on('pageerror', (e) => L('PAGEERR', e.message)); const S = (f, a) => p.evaluate(f, a);
await p.goto('https://pricelife-preview-2f6f0adbfa.pricelife.workers.dev/?unlockAll=1'); await p.waitForFunction(() => window.__worldScene && window.__worldLoaded, null, { timeout: 1500000 }); await sleep(3000);
L('READY', await S(() => (navigator.serviceWorker, document.querySelector('script')?.src)));
await S(() => window.__worldScene.setQuality('medium')); await S(() => window.__worldScene.setTimeOfDay('night'));
const cams = [
  ['1-downtown-street', [0, -700], [8, 6, -655], [0, 5, -725]],
  ['2-downtown-rooftops', [0, -640], [70, 85, -560], [0, 15, -700]],
  ['3-residential', [-120, -330], [-112, 5, -298], [-122, 2, -365]],
  ['4-streetlights-starter', [2.2, 100], [-7, 4, 92], [3, 5, 55]],
  ['5-storefronts-market-st', [-200, -690], [-186, 3.5, -688], [-212, 4, -708]],
  ['6-overview-roads-terrain', [0, 60], [20, 150, 170], [0, 0, -300]],
];
for (const [n, [tx, tz], c, l] of cams) { if (process.argv[3] && !n.includes(process.argv[3])) continue;
  await S(([x, z]) => window.__worldScene.qaTeleport(x, z, 0), [tx, tz]); await sleep(9000); const y = (await S(() => window.__worldScene.pose())).y;
  await S(([a, k]) => window.__worldScene.freeCam(a, k), [[c[0], y + c[1], c[2]], [l[0], y + l[1], l[2]]]); await sleep(9000);
  await p.screenshot({ path: O + n + '.png', timeout: 300000 }); L('shot', n, y);
}
await S(() => window.__worldScene.freeCam(null)); await b.close(); L('DONE');
