import { terrainY, surfaceY, STREETS, isWater, buildLots, WATER_Y, RIVER_BRIDGES, riverZ, SPAWN } from '../../src/world/layout';
import { route } from '../../src/world/route';
for (let z = -40; z >= -2100; z -= 40) { let row = ''; for (let x = -460; x <= 460; x += 12) row += terrainY(x, z) < WATER_Y ? '~' : STREETS.some((s) => (s.axis === 'z' ? Math.abs(x - s.at) < 6 && z <= Math.max(s.from, s.to) && z >= Math.min(s.from, s.to) : Math.abs(z - s.at) < 20 && x <= Math.max(s.from, s.to) && x >= Math.min(s.from, s.to))) ? '+' : '#'; console.log(String(z).padStart(6), row); }
console.log('bridges', RIVER_BRIDGES.map((b) => `${b.s.name}@${Math.round(b.t0)}..${Math.round(b.t1)}`).join(' | '));
let wet = 0; for (const s of STREETS) for (let i = 0; i <= 40; i++) { const a = s.from + (s.to - s.from) * i / 40; const x = s.axis === 'z' ? s.at : a, z = s.axis === 'z' ? a : s.at; if (surfaceY(x, z) < WATER_Y + 0.2) { wet++; console.log('ROAD WET', s.name, x.toFixed(0), z.toFixed(0), surfaceY(x, z).toFixed(2)); } }
console.log('wet road samples', wet, 'riverZ(-300,0,300)', riverZ(-300).toFixed(0), riverZ(0).toFixed(0), riverZ(300).toFixed(0));
const lots = buildLots(); const by: Record<string, number> = {}; for (const l of lots) by[l.district] = (by[l.district] ?? 0) + 1; console.log('lots', lots.length, JSON.stringify(by), 'industrial', lots.filter((l) => l.house.model.startsWith('container') || l.house.model === "garage").length, 'in water', lots.filter((l) => isWater(l.house.x, l.house.z)).length);
const r = route(SPAWN.x, SPAWN.z, -150, -400); console.log('route to Willow Close', Math.round(r.length));
import { expanded, graph } from '../../src/world/route';
for (const [n, bx, bz] of [['island marina', -250, -1560], ['elite', 120, -1950], ['airport gate', 232, -1062], ['downtown east', 300, -700]] as const) {
  const rr = route(SPAWN.x, SPAWN.z, bx, bz); let wetPts = 0; for (let i = 2; i < rr.pts.length - 1; i++) { const [ax, az] = rr.pts[i - 1], [cx, cz] = rr.pts[i]; for (let k = 0; k <= 10; k++) { const x = ax + (cx - ax) * k / 10, z = az + (cz - az) * k / 10; if (isWater(x, z)) wetPts++; } }
  console.log('route ->', n, Math.round(rr.length), 'm, nodes', rr.pts.length, 'expanded', expanded, '/', graph().length, 'water samples', wetPts);
}
import { CURVES, curveDist } from '../../src/world/layout';
console.log('curves', CURVES.map((c) => `${c.name}:${c.pts.length}`).join(' '), 'curve lots', buildLots().filter((l) => curveDist(l.house.x, l.house.z) < 25).length);
const re = route(SPAWN.x, SPAWN.z, 384, -1500); console.log('route to expressway mid', Math.round(re.length));
for (const z of [-1210, -1300, -1500, -1700, -1800]) console.log('expressway y at', z, surfaceY(384, z).toFixed(1), 'water', WATER_Y);
const rc = route(SPAWN.x, SPAWN.z, -180, -425); console.log('route to crescent apex', Math.round(rc.length), rc.pts.length);
