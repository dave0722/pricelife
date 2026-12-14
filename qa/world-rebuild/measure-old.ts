// Measures the CURRENT (pre-rebuild) world. Usage: bun qa/world-rebuild/measure-old.ts <worktree root>
import './domstub';
import { measure, type Probe } from './measure-core';
const root = process.argv[2] ?? '/workspace/wt-world';
const L = await import(`${root}/src/world/layout.ts`);
const { buildStations } = await import(`${root}/src/world/stations.ts`);
const { buildAirport } = await import(`${root}/src/world/airport.ts`);
const lots = L.buildLots(); const cols = [...L.staticColliders(lots), ...buildStations().colliders, ...buildAirport().colliders];
const H = 16; const grid = new Map<number, any[]>(); const key = (i: number, j: number) => i * 100003 + j;
for (const c of cols) { let x0, x1, z0, z1; if (c.kind === 'box') { x0 = c.minX; x1 = c.maxX; z0 = c.minZ; z1 = c.maxZ; } else { const r = c.kind === 'circle' ? c.r : Math.hypot(c.hx, c.hz); x0 = c.x - r; x1 = c.x + r; z0 = c.z - r; z1 = c.z + r; }
  if (c.id === 'edge') continue; for (let i = Math.floor(x0 / H); i <= Math.floor(x1 / H); i++) for (let j = Math.floor(z0 / H); j <= Math.floor(z1 / H); j++) { const k = key(i, j); (grid.get(k) ?? grid.set(k, []).get(k)!).push(c); } }
const inside = (c: any, x: number, z: number) => { if (c.kind === 'box') return x >= c.minX && x <= c.maxX && z >= c.minZ && z <= c.maxZ; if (c.kind === 'circle') return Math.hypot(x - c.x, z - c.z) <= c.r;
  const dx = x - c.x, dz = z - c.z, co = Math.cos(c.h), s = Math.sin(c.h); const lx = dx * co - dz * s, lz = dx * s + dz * co; return Math.abs(lx) <= c.hx && Math.abs(lz) <= c.hz; };
const segD = (x: number, z: number, ax: number, az: number, bx: number, bz: number) => { const vx = bx - ax, vz = bz - az, L2 = vx * vx + vz * vz || 1; const t = Math.max(0, Math.min(1, ((x - ax) * vx + (z - az) * vz) / L2)); return Math.hypot(ax + vx * t - x, az + vz * t - z); };
const probe: Probe = {
  extent: L.WORLD_EXTENT, spawn: L.SPAWN, isWater: L.isWater, surfaceY: (x, z) => L.surfaceY(x, z),
  solid: (x, z) => { const g = L.surfaceY(x, z); for (const c of grid.get(key(Math.floor(x / H), Math.floor(z / H))) ?? []) { if (c.minY !== undefined && c.minY > g + 0.5) continue; if (c.maxY !== undefined && c.maxY < g + 1) continue; if (inside(c, x, z)) return true; } return false; },
  district: (x, z) => L.districtAt(z, x), inAirport: (x, z) => L.inAirport(x, z),
  roadDist: (x, z) => { let d = Math.min(L.switchDist(x, z)); for (const s of L.STREETS) { const a = s.axis === 'z' ? segD(x, z, s.at, s.from, s.at, s.to) : segD(x, z, s.from, s.at, s.to, s.at); if (a < d) d = a; } return d; },
};
const t0 = performance.now(); const r = measure(probe);
console.log(JSON.stringify({ world: 'before (pricelife-world ' + root + ')', colliders: cols.length, lots: lots.length, ms: Math.round(performance.now() - t0), ...r }, null, 1));
