import { natY, terrainY, surfaceY, AIRPORT, AIRPORT_GATE, LANDMARKS, STREETS, MARINA, BOUNDARIES, SPAWN, isWater, buildLots, districtAt, WATER_Y } from '../../src/world/layout';
import { route } from '../../src/world/route';
console.log('airport level', AIRPORT.level, 'gate ground', terrainY(AIRPORT_GATE.x + 10, AIRPORT_GATE.z).toFixed(1), 'inside', terrainY(170, -1064).toFixed(1), 'east ave', surfaceY(240, -1062).toFixed(1));
for (const z of [-1240, -1340, -1440, -1460, -1500, -1560, -1620, -1680, -1700, -1720, -1740, -1760, -1780, -1800]) {
  let row = ''; for (let x = -400; x <= 400; x += 20) row += natY(x, z) < WATER_Y ? '~' : '#'; console.log(String(z).padStart(6), row, 'spine', surfaceY(0, z).toFixed(1));
}
for (const l of LANDMARKS) if (terrainY(l.x, l.z) < 0.5) console.log('LANDMARK LOW', l.model, l.x, l.z, terrainY(l.x, l.z).toFixed(1));
for (const s of STREETS) { const n = 20; for (let i = 0; i <= n; i++) { const a = s.from + (s.to - s.from) * i / n; const x = s.axis === 'z' ? s.at : a, z = s.axis === 'z' ? a : s.at; if (isWater(x, z)) { console.log('STREET WATER', s.id, x.toFixed(0), z.toFixed(0)); break; } } }
for (const z of [-1530, -1560, -1590, -1620]) { let cx = 0; for (let x = -300; x > -420; x--) if (natY(x, z) < WATER_Y) { cx = x; break; } console.log('island W coast at z', z, 'x', cx, 'marina', MARINA.x); }
const lots = buildLots(); const by: Record<string, number> = {}; for (const l of lots) by[l.district] = (by[l.district] ?? 0) + 1; console.log('lots', JSON.stringify(by), 'in airport', lots.filter((l) => l.house.x > AIRPORT.x0 - 5 && l.house.x < AIRPORT.x1 + 5 && l.house.z < AIRPORT.z0 + 5 && l.house.z > AIRPORT.z1 - 5).length);
const r = route(SPAWN.x, SPAWN.z, AIRPORT_GATE.x + 8, AIRPORT_GATE.z);
const crossed: string[] = []; for (let i = 1; i < r.pts.length; i++) { const [ax, az] = r.pts[i - 1], [bx, bz] = r.pts[i]; for (const b of BOUNDARIES) if ((az - b.z) * (bz - b.z) < 0) crossed.push(`${b.id}@x${Math.round(ax)}`); }
console.log('route spawn->airport gate', Math.round(r.length), 'm; gates crossed:', crossed.join(', '), '; end district', districtAt(AIRPORT_GATE.z));
console.log(JSON.stringify(r.pts.map(([x, z]) => [Math.round(x), Math.round(z)])));
