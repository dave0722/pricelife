import { buildLots, staticColliders } from '../../src/world/layout';
import { track, HALF_W, WALL_OFF, trackReserve } from '../../src/world/track';
import { onRoad, isWater, districtOf, roadNear, terrainY, natY, RACE_PARCEL } from '../../src/world/geo/world';
import { LANDMARKS, DEALERS, STATIONS, SPAWN } from '../../src/world/geo/places';
const T = track(); const lots = buildLots(); const cols = staticColliders(lots);
const inObb = (k: any, x: number, z: number, m: number) => { const dx = x - k.x, dz = z - k.z, c = Math.cos(k.h), s = Math.sin(k.h); const lx = dx * c - dz * s, lz = dx * s + dz * c; return Math.abs(lx) < k.hx + m && Math.abs(lz) < k.hz + m; };
const hit = (x: number, z: number, m: number) => cols.find((k: any) => (k.kind === 'box' ? x > k.minX - m && x < k.maxX + m && z > k.minZ - m && z < k.maxZ + m : k.kind === 'circle' ? Math.hypot(x - k.x, z - k.z) < k.r + m : k.kind === 'obb' ? inObb(k, x, z, m) : false));
const bad: string[] = []; const roadBad: string[] = [];
for (const p of T.pts) for (const o of [-WALL_OFF, -HALF_W, 0, HALF_W, WALL_OFF]) { const x = p.x + Math.cos(p.h) * o, z = p.z - Math.sin(p.h) * o; const h = hit(x, z, 0.5); if (h) bad.push(`${(h as any).id ?? (h as any).kind}@${x.toFixed(0)},${z.toFixed(0)}`); if (onRoad(x, z, 1)) roadBad.push(`${x.toFixed(0)},${z.toFixed(0)}`); if (isWater(x, z)) roadBad.push('water'); if (districtOf(x, z) !== 'starter') roadBad.push('district'); }
const fac = [T.kiosk, T.gate, T.board, ...T.pitBoxes, ...T.grandstands, T.parking]; for (const f of fac) { const h = hit(f.x, f.z, 1); if (h) bad.push(`facility hit ${(h as any).id}`); }
console.log('lots', lots.length, 'colliders', cols.length, 'reserve obbs', trackReserve().length);
console.log('track ribbon blocked by lots/colliders:', bad.length, bad.slice(0, 10)); console.log('ribbon on roads/water/other district:', roadBad.length, roadBad.slice(0, 10));
const lm = LANDMARKS.filter((l) => Math.hypot(l.x - T.kiosk.x, l.z - T.kiosk.z) < 200).map((l) => l.model); console.log('landmarks within 200 m of the kiosk:', lm);
const rn = roadNear(T.gate.x, T.gate.z, 40); console.log('gate', T.gate.x.toFixed(1), T.gate.z.toFixed(1), 'road', rn?.r.name, rn?.d.toFixed(1)); console.log('kiosk', T.kiosk.x.toFixed(1), T.kiosk.z.toFixed(1), 'start', T.pts[0].x.toFixed(1), T.pts[0].z.toFixed(1), 'lap', T.length.toFixed(0), 'spawn dist', Math.hypot(SPAWN.x - T.kiosk.x, SPAWN.z - T.kiosk.z).toFixed(0));
console.log('dealers/stations near:', [...DEALERS, ...STATIONS].filter((d: any) => Math.hypot(d.x - T.kiosk.x, d.z - T.kiosk.z) < 180).map((d: any) => d.id ?? d.model));

let out = 0, ylo = 1e9, yhi = -1e9; for (const p of T.pts) { for (const o of [-WALL_OFF - 0.5, WALL_OFF + 0.5]) { const x = p.x + Math.cos(p.h) * o, z = p.z - Math.sin(p.h) * o; if (x < RACE_PARCEL.x0 + 6 || x > RACE_PARCEL.x1 - 6 || z < RACE_PARCEL.z0 + 6 || z > RACE_PARCEL.z1 - 6) out++; } const y = terrainY(p.x, p.z); ylo = Math.min(ylo, y); yhi = Math.max(yhi, y); }
console.log('walls closer than 6 m to the parcel edge:', out, '| graded track height', ylo.toFixed(2), '..', yhi.toFixed(2), '(natural', Math.min(...T.pts.map((p) => natY(p.x, p.z))).toFixed(1), '..', Math.max(...T.pts.map((p) => natY(p.x, p.z))).toFixed(1), ')');
const g0 = T.pitEntry[0]; console.log('drive-in start', g0.x.toFixed(0), g0.z.toFixed(0), 'y', terrainY(g0.x, g0.z).toFixed(2), 'road', roadNear(g0.x, g0.z, 20)?.r.name);
