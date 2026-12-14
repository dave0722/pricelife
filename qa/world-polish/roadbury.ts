// scan: ground higher than the road surface (asphalt buried) / lower (floating), sampled along every ground road
import '../world-rebuild/domstub';
const root = new URL('../..', import.meta.url).pathname.replace(/\/$/, '');
const L = await import(`${root}/src/world/layout.ts`); L.buildLots(); const JG = await import(`${root}/src/world/geo/junctionGeo.ts`);
let n = 0, bad = 0, worst = 0, badRoads = new Set<number>(); const ex: any[] = [];
for (const r of L.ROADS) { if (r.kind === 'drive') continue;
  for (let s = 0; s < r.length; s += 2.5) { const p = L.roadPoint(r, s); if (p.deck !== 0) continue; for (const lat of [-r.w / 2 + 0.8, 0, r.w / 2 - 0.8]) { const x = p.x - p.tz * lat, z = p.z + p.tx * lat; const h = L.roadNear(x, z, 12); if (!h || h.r !== r || h.deck !== 0) continue; n++; const nearJ = JG.JGEO.some((g: any) => Math.hypot(g.j.x - x, g.j.z - z) < g.reach + 3);  const dy = L.terrainY(x, z) - h.y; if (Math.abs(dy) > 0.05 && !nearJ) { bad++; badRoads.add(r.id); { let o = false; for (const q of L.ROADS) { if (q === r || q.kind === 'drive') continue; const pp = L.roadNear(x, z, 40); } const hh = L.roadNear(x, z, 40); }  if (Math.abs(dy) > worst) worst = Math.abs(dy); if (ex.length < 5 || Math.abs(dy) > 0.2) ex.push({ road: r.name, x: +x.toFixed(0), z: +z.toFixed(0), dy: +dy.toFixed(2) }); } } } }
console.log('samples', n, 'off by >5cm', bad, 'roads', badRoads.size, 'worst', worst.toFixed(2)); console.log(JSON.stringify(ex.slice(0, 8)));
