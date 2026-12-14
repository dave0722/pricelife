import '../world-rebuild/domstub';
const root = new URL('../..', import.meta.url).pathname.replace(/\/$/, '');
const L = await import(`${root}/src/world/layout.ts`);
const lots = L.buildLots(); const by: any = {}; for (const l of lots) by[l.district] = (by[l.district] ?? 0) + 1; console.log('lots', lots.length, JSON.stringify(by), 'graded', lots.filter((l: any) => l.grade).length, 'found', lots.filter((l: any) => l.found).length);
// grade check: max |terrainY - level| inside graded lots (sample 5x5)
let worst = 0; for (const l of lots) { const g = l.grade; if (!g) continue; for (let a = -1; a <= 1; a += 0.5) for (let b = -1; b <= 1; b += 0.5) { const c = Math.cos(g.h), s = Math.sin(g.h); const lx = a * (g.hx - 0.6), lz = b * (g.hz - 0.6); const x = g.x + lx * c + lz * s, z = g.z - lx * s + lz * c; worst = Math.max(worst, Math.abs(L.terrainY(x, z) - g.level)); } }
console.log('max lot interior deviation', worst.toFixed(3));
const devs: number[] = []; let nearRoad = 0; for (const l of lots) { const g = l.grade; if (!g) continue; let w = 0; for (let a = -1; a <= 1; a += 0.5) for (let b = -1; b <= 1; b += 0.5) { const c = Math.cos(g.h), s = Math.sin(g.h); const lx = a * (g.hx - 0.6), lz = b * (g.hz - 0.6); const x = g.x + lx * c + lz * s, z = g.z - lx * s + lz * c; const d = Math.abs(L.terrainY(x, z) - g.level); if (d > w) { w = d; } } devs.push(w); }
devs.sort((a, b) => a - b); console.log('per-lot max dev p50', devs[devs.length >> 1].toFixed(3), 'p90', devs[Math.floor(devs.length * 0.9)].toFixed(3), 'p99', devs[Math.floor(devs.length * 0.99)].toFixed(3), '>0.1:', devs.filter((d) => d > 0.1).length);
