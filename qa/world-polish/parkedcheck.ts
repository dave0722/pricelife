// parked / display cars must sit on a road, a dealer pad or inside a lot; reports the rest (usage: bun qa/world-polish/parkedcheck.ts <parked.json>)
import '../world-rebuild/domstub';
import fs from 'fs';
const root = new URL('../..', import.meta.url).pathname.replace(/\/$/, '');
const L = await import(`${root}/src/world/layout.ts`); L.buildLots();
const list: any[] = JSON.parse(fs.readFileSync(process.argv[2], 'utf8')); const bad: any[] = [];
for (const c of list) { const h = L.roadNear(c.x, c.z, 14); const onR = h && h.d < h.r.w / 2 + 0.3; const pad = L.PAD_LIST?.some((p: any) => { const dx = c.x - p.x, dz = c.z - p.z, cs = Math.cos(p.h), sn = Math.sin(p.h); return Math.abs(dx * cs - dz * sn) < p.hx + 1 && Math.abs(dx * sn + dz * cs) < p.hz + 1; });
  const dy = h ? L.terrainY(c.x, c.z) - h.y : 0; if (!onR && !pad) bad.push({ ...c, d: h ? +h.d.toFixed(1) : null, road: h?.r.name }); else if (onR && Math.abs(dy) > 0.12) bad.push({ ...c, buried: +dy.toFixed(2), road: h!.r.name }); }
console.log('cars', list.length, 'not on road/pad or buried', bad.length); console.log(JSON.stringify(bad.slice(0, 12)));
