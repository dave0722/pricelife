// Measures the REBUILT world with the exact same method as measure-old.ts. Usage: bun qa/world-rebuild/measure-new.ts
import './domstub';
import { measure, type Probe } from './measure-core';
const root = new URL('../..', import.meta.url).pathname.replace(/\/$/, '');
const L = await import(`${root}/src/world/layout.ts`);
const { buildStations } = await import(`${root}/src/world/stations.ts`);
const { buildAirport } = await import(`${root}/src/world/airport.ts`);
const lots = L.buildLots(); const cols = [...L.staticColliders(lots), ...buildStations().colliders, ...buildAirport().colliders];
const H = 16; const grid = new Map<number, any[]>(); const key = (i: number, j: number) => i * 100003 + j;
for (const c of cols) { let x0, x1, z0, z1; if (c.kind === 'box') { x0 = c.minX; x1 = c.maxX; z0 = c.minZ; z1 = c.maxZ; } else { const r = c.kind === 'circle' ? c.r : Math.hypot(c.hx, c.hz); x0 = c.x - r; x1 = c.x + r; z0 = c.z - r; z1 = c.z + r; }
  if (c.id === 'edge') continue; for (let i = Math.floor(x0 / H); i <= Math.floor(x1 / H); i++) for (let j = Math.floor(z0 / H); j <= Math.floor(z1 / H); j++) { const k = key(i, j); (grid.get(k) ?? grid.set(k, []).get(k)!).push(c); } }
const inside = (c: any, x: number, z: number) => { if (c.kind === 'box') return x >= c.minX && x <= c.maxX && z >= c.minZ && z <= c.maxZ; if (c.kind === 'circle') return Math.hypot(x - c.x, z - c.z) <= c.r;
  const dx = x - c.x, dz = z - c.z, co = Math.cos(c.h), s = Math.sin(c.h); const lx = dx * co - dz * s, lz = dx * s + dz * co; return Math.abs(lx) <= c.hx && Math.abs(lz) <= c.hz; };
const probe: Probe = {
  extent: L.WORLD_EXTENT, spawn: L.SPAWN, isWater: L.isWater, surfaceY: (x, z) => L.surfaceY(x, z),
  solid: (x, z) => { const g = L.surfaceY(x, z); for (const c of grid.get(key(Math.floor(x / H), Math.floor(z / H))) ?? []) { if (c.minY !== undefined && c.minY > g + 0.5) continue; if (c.maxY !== undefined && c.maxY < g + 1) continue; if (inside(c, x, z)) return true; } return false; },
  district: (x, z) => L.districtAt(z, x), inAirport: (x, z) => L.inAirport(x, z),
  roadDist: (x, z) => { const h = L.roadNear(x, z, 70); return h ? Math.max(0, h.d - h.r.w / 2) : 999; },
};
const t0 = performance.now(); const r = measure(probe);
// road network + connectivity
const km: Record<string, number> = {}; const kindKm: Record<string, number> = {}; for (const q of L.ROADS) { km[q.district] = (km[q.district] ?? 0) + q.length / 1000; kindKm[q.kind] = (kindKm[q.kind] ?? 0) + q.length / 1000; }
const seen = new Set<number>([0]); const st = [0]; while (st.length) { const n = st.pop()!; for (const e of L.NODES[n].adj) if (!seen.has(e.to)) { seen.add(e.to); st.push(e.to); } }
const lotsBy: Record<string, number> = {}; for (const l of lots) lotsBy[l.district] = (lotsBy[l.district] ?? 0) + 1;
const gatesBy: Record<string, number> = {}; for (const g of L.GATES) gatesBy[g.district] = (gatesBy[g.district] ?? 0) + 1;
const named = new Set(L.ROADS.map((q: any) => q.name)); const areasBy: Record<string, number> = {}; for (const a of L.AREAS) areasBy[a.kind] = (areasBy[a.kind] ?? 0) + 1;
const bridge = L.ROADS.find((q: any) => q.name === 'Crown Bridge');
// island reachable by road from spawn (graph path to a node on the island)
const islandNodes = L.NODES.filter((n: any) => L.districtOf(n.x, n.z) === 'island').map((n: any) => n.id);
console.log(JSON.stringify({ world: 'after (world-rebuild)', colliders: cols.length, lots: lots.length, lotsByDistrict: lotsBy, ms: Math.round(performance.now() - t0), ...r,
  roads: { count: L.ROADS.length, uniqueNames: named.size, km: +(L.ROADS.reduce((t: number, q: any) => t + q.length, 0) / 1000).toFixed(1), byDistrictKm: Object.fromEntries(Object.entries(km).map(([k, v]) => [k, +v.toFixed(1)])), byKindKm: Object.fromEntries(Object.entries(kindKm).map(([k, v]) => [k, +v.toFixed(1)])),
    junctions: L.JUNCTIONS.length, signals: L.JUNCTIONS.filter((j: any) => j.signal).length, culDeSacs: L.ROADS.filter((q: any) => q.bulb).length, nodes: L.NODES.length, edges: L.EDGES.length, reachableNodes: seen.size, connected: seen.size === L.NODES.length },
  gates: gatesBy, areas: areasBy, islandRoadNodes: islandNodes.length, islandReachable: islandNodes.every((i: number) => seen.has(i)),
  crownBridge: bridge ? { length: Math.round(bridge.length), maxDeckY: +Math.max(...bridge.ys).toFixed(1) } : null }, null, 1));
