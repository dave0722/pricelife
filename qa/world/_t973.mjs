// t973u district architecture shots. usage: node _t973.mjs <baseURL> <outDir> [only-regex]
import { chromium } from 'playwright'; import fs from 'fs';
const [, , BASE, O, ONLY] = process.argv; fs.mkdirSync(O, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)); const L = (...a) => console.log(new Date().toTimeString().slice(0, 8), ...a);
const P = JSON.parse(fs.readFileSync(process.env.PROCPOS || '/tmp/procpos.json', 'utf8')); const C = JSON.parse(fs.readFileSync(process.env.CAMS || '/tmp/cams973.json', 'utf8'));
const LOT = { 'proc-sb-colonial': 24, 'proc-sb-craftsman': 24, 'proc-sb-farmhouse': 24, 'proc-sb-townhomes': 18, 'proc-dt-glass': 60, 'proc-dt-glasstall': 80, 'proc-dt-condo': 50, 'proc-dt-hotel': 50, 'proc-is-compound': 48, 'proc-is-resort': 50, 'proc-is-cubic': 40, 'proc-el-twist': 110, 'proc-el-spire': 120, 'proc-el-sail': 120, 'proc-el-hq': 70, 'proc-st-shotgun': 16, 'proc-st-bungalow': 14, 'proc-st-duplex': 14, 'proc-st-brickrow': 13, 'proc-st-walkup': 15, 'proc-st-boarded': 15, 'proc-lx-modern': 34, 'proc-lx-medit': 36, 'proc-lx-estate': 40, 'proc-lx-hillside': 34, 'proc-lx-tennis': 40 };
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, serviceWorkers: 'block' }); const p = await ctx.newPage();
p.on('pageerror', (e) => L('PAGEERR', e.message)); p.on('console', (m) => { if (/warn|error/.test(m.type()) && /proc|world/.test(m.text())) L('CONSOLE', m.text().slice(0, 200)); }); const S = (f, a) => p.evaluate(f, a);
await p.goto(BASE + '/?unlockAll=1'); await p.waitForFunction(() => window.__worldScene && window.__worldLoaded, null, { timeout: 1500000 }); await sleep(3000); L('READY');
await S(() => window.__worldScene.setQuality('medium')); await S(() => window.__worldScene.setTimeOfDay('day'));
const shots = [];
for (const d of ['starter', 'suburban', 'downtown', 'hills', 'island', 'elite']) { const c = C[d].c; shots.push([`D-${d}`, c[0], c[2], [c[0] + 95, c[1] + 85, c[2] + 95], [c[0], c[1] + 6, c[2]]]); }
for (const [m, v] of Object.entries(P)) { const [x, y, z, rot, sc] = v; const fx = Math.sin(rot), fz = Math.cos(rot), sx = fz, sz = -fx; const D = LOT[m] * sc; const k = /proc-(lx|is)/.test(m) ? 0.85 : /proc-(dt|el)/.test(m) ? 0.9 : 1.2;
  shots.push([`C-${m}`, x, z, [x + fx * (D * k + 6) + sx * D * 0.45, y + (/proc-(dt|el)/.test(m) ? 45 : /proc-(lx|is)/.test(m) ? 14 : 6), z + fz * (D * k + 6) + sz * D * 0.45], [x, y + (/proc-(dt|el)/.test(m) ? 40 : /proc-(lx|is)/.test(m) ? 3 : 2.5), z]]); }
for (const d of ['suburban', 'island', 'elite']) { const k = C[d].close; if (!k) continue; const fx = Math.sin(k.rot), fz = Math.cos(k.rot); const D = d === 'elite' ? 70 : 22; const H = d === 'elite' ? 30 : 6;
  shots.push([`C-${d}-${k.m}`, k.x, k.z, [k.x + fx * D + fz * D * 0.45, k.y + H, k.z + fz * D - fx * D * 0.45], [k.x, k.y + (d === 'elite' ? 25 : 3), k.z]]); }
for (const [n, tx, tz, cam, look] of shots) { if (ONLY && !new RegExp(ONLY).test(n)) continue;
  await S(([x, z]) => window.__worldScene.qaTeleport(x, z, 0), [tx, tz]); await sleep(8000);
  await S(([a, k]) => window.__worldScene.freeCam(a, k), [cam, look]); await sleep(8000); await p.screenshot({ path: `${O}/${n}.png`, timeout: 300000 }); L('shot', n); }
await b.close(); L('DONE');
