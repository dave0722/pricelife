// scan: road ends that stop in the open (no junction / bulb / gate / deck link), cut spans with no junction surface, parked cars off road
import '../world-rebuild/domstub';
const root = new URL('../..', import.meta.url).pathname.replace(/\/$/, '');
const L = await import(`${root}/src/world/layout.ts`);
const JG = await import(`${root}/src/world/geo/junctionGeo.ts`);
const near = process.argv[2] ? process.argv[2].split(',').map(Number) : null;
const rows: any[] = [];
for (const r of L.ROADS) { if (r.kind === 'drive' || r.loop) continue;
  for (const end of [0, 1]) { const p = end ? r.pts[r.pts.length - 1] : r.pts[0]; const s = end ? r.length : 0;
    if (r.deck[end ? r.deck.length - 1 : 0] !== 0) continue;
    const hasJ = L.JUNCTIONS.some((j: any) => Math.hypot(j.x - p.x, j.z - p.z) < Math.max(14, r.w + r.walk + 6));
    if (hasJ) continue; if (end && r.bulb) continue;
    rows.push({ road: r.id, name: r.name, kind: r.kind, end, x: +p.x.toFixed(1), z: +p.z.toFixed(1), district: r.district, walk: r.walk, w: r.w, bulb: !!r.bulb }); } }
console.log('open road ends', rows.length);
const by: any = {}; for (const r of rows) by[r.district + ':' + r.kind] = (by[r.district + ':' + r.kind] ?? 0) + 1; console.log(JSON.stringify(by));
for (const r of rows.filter((q) => !near || Math.hypot(q.x - near[0], q.z - near[1]) < (near[2] ?? 120))) console.log(JSON.stringify(r));
