import { chromium } from 'playwright'; import fs from 'fs';
// stage 6: natural ? mark placement per mode (fixed clock): lane / band reachable, gap to obstacles and coins over each mark's lifetime; plus a close shot
const PORT = process.env.PORT || 8178; const DIR = '/workspace/rr-runner/shots/s6/'; fs.mkdirSync(DIR, { recursive: true });
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
await ctx.route('**/*', (r) => (/^http:\/\/127\.0\.0\.1/.test(r.request().url()) ? r.continue() : r.abort()));
const p = await ctx.newPage(); const ev = (f, a) => p.evaluate(f, a); const has = async (s) => { try { return !!(await p.$(s)); } catch { return false; } };
await p.goto('http://127.0.0.1:' + PORT + '/play.html?runner=1&roadtier=low', { waitUntil: 'commit', timeout: 120000 });
for (let i = 0; i < 180 && !(await has('[data-testid="rr-runner"]')); i++) await p.waitForTimeout(1000);
await p.waitForTimeout(2000);
const out = {};
for (const m of ['walk', 'sports', 'heli']) {
  if (m !== 'walk') { await ev((m) => window.__rrRunner().qa.setRide(m), m); await p.waitForTimeout(5000); }
  out[m] = await ev(() => { const S = window.__rrRunner(); S.qa.manual(true); S.invuln = 1e9; S.rideLeft = S.ride === 'walk' ? 0 : 1e9; S.nextRide = 1e12; S.R.qOut = false; S.R.nextQAt = S.R.active + 3;
    const marks = []; const track = new Map();
    for (let i = 0; i < 1200; i++) { S.qa.step(1, 0.1); S.invuln = 1e9;
      for (const L of S.items) { if (L.kind !== 'qmark' || !L.alive) continue; if (!track.has(L)) { L.h0 = 99; L.h1 = 100; const rec = { lane: L.lane, band: L.band, y: L.y, ahead: +(L.d - S.D).toFixed(1), minOb: 1e9, coins: 0 }; track.set(L, rec); marks.push(rec); }
        const rec = track.get(L); for (const o of S.items) { if (!o.alive || o === L) continue; const dd = Math.abs(o.d - L.d); if (o.kind === 'obstacle' && (o.lane === L.lane || o.ob === 'jump' || o.ob === 'slide') && (S.ride !== 'heli' || o.band === L.band)) rec.minOb = Math.min(rec.minOb, +dd.toFixed(1)); if (o.kind === 'coin' && o.lane === L.lane && dd < 4) rec.coins++; } }
      for (const [L] of track) if (!L.alive || L.d < S.D - 3) { if (L.alive) { L.alive = false; L.obj.parent?.remove(L.obj); } track.delete(L); S.R.qOut = false; S.R.nextQAt = S.R.active + 4 + Math.random() * 4; }
    }
    S.R.nextQAt = 1e9; return marks; });
  await ev(() => { window.__rrRunner().qa.manual(false); }); await p.waitForTimeout(2500); await ev(() => { const S = window.__rrRunner(); S.qaSpawn('qmark', { ahead: S.ride === 'heli' ? 34 : 16, lane: S.ride === 'heli' ? 1 : 0, band: 0 }); S.items.filter((l) => l.alive && l.kind === 'coin').forEach((l) => { l.alive = false; l.obj.parent?.remove(l.obj); }); S.items[S.items.length - 1].h0 = 99; S.items[S.items.length - 1].h1 = 100; });
  await p.waitForTimeout(500); await p.screenshot({ path: DIR + 'qmark-' + m + '.png' });
}
const sum = Object.fromEntries(Object.entries(out).map(([m, a]) => [m, { n: a.length, lanes: [...new Set(a.map((x) => x.lane))], bands: [...new Set(a.map((x) => x.band))], ys: [...new Set(a.map((x) => x.y))], minOb: Math.min(...a.map((x) => x.minOb)), under9: a.filter((x) => x.minOb < 9).length, coinOverlap: a.reduce((s, x) => s + x.coins, 0), ahead: [Math.min(...a.map((x) => x.ahead)), Math.max(...a.map((x) => x.ahead))] }]));
console.log(JSON.stringify(sum)); fs.writeFileSync(DIR + 'placement.json', JSON.stringify({ sum, out }, null, 1));
await b.close();
