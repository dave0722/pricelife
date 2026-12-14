/**
 * PRICELIFE WORLD: Meridian Fountain (David t1042u), pure data (no three.js): where it stands, its profile, graded ground,
 * colliders, walkable rim decks and the water jets, so the 3D scene (fountain.ts), the world generator (graded pad), the
 * collision / deck systems and the unit test all share ONE truth. Local metres: (0,0) = the plaza centre at ground level.
 */
import { natY } from './geo/region';
import type { OBB2 } from './geo/math';

export type FountainQuality = 'low' | 'medium' | 'high' | 'ultra';
/** centre of Meridian Plaza (inside Meridian Circle, Elite International) and the ground level of the graded pad */
export const FOUNTAIN = {
  id: 'meridian-fountain', name: 'Meridian Fountain', x: 820, z: -760,
  level: Math.round(natY(820, -760) * 100) / 100,
  /** outer radius of the stone (the basin is 2 * R wide) and rim top height */
  R: 19.6, rimH: 0.8, rimIn: 17.6,
  /** the graded square pad (half side) + blend, and the paved apron radius around the basin */
  padHalf: 34, padBlend: 14, apron: 33,
  /** water surface heights above ground: outer basin, second tier, third tier */
  w1: 0.58, w2: 4.4, w3: 8.05,
  /** the central nozzle: height of its base, and the height the main jet climbs */
  nozzleY: 10.75, jetH: 22,
} as const;

/** half-profile of the whole stone body, [radius, height] going clockwise so the solid stays on the right (outward normals) */
export const PROFILE: [number, number][] = (() => {
  const p: [number, number][] = [[19.6, 0], [19.6, 0.7], [19.68, 0.7], [19.68, 0.8], [17.6, 0.8], [17.6, 0.25], [3.5, 0.25], [3.5, 0.55], [2.6, 0.78], [2.6, 3.0]];
  const bowl = (r0: number, y0: number, r1: number, yEdge: number) => { for (const u of [0.1, 0.22, 0.38, 0.56, 0.76, 1]) p.push([r0 + (r1 - r0) * u, y0 + yEdge * (2 * u - u * u)]); };
  bowl(2.6, 3.0, 11.0, 0.7); // tier 2 underside
  p.push([11.0, 4.55], [10.3, 4.55], [10.3, 4.1], [2.6, 4.1], [2.0, 4.35], [2.0, 7.0]);
  bowl(2.0, 7.0, 5.8, 0.5); // tier 3 underside
  p.push([5.8, 8.2], [5.2, 8.2], [5.2, 7.8], [1.3, 7.8], [1.3, 8.6], [0.95, 8.9], [0.95, 9.8], [1.25, 10.0], [1.25, 10.25], [0.45, 10.5], [0.45, 10.7], [0, 10.75]);
  return p;
})();

export interface FountainCollider { kind: 'circle'; x: number; z: number; r: number; id: string; minY?: number; maxY?: number; layer?: 'ground' | 'all' }
/** world-space solids: the basin (ground level, blocks cars and walkers up to just under the rim top, so you jump / climb onto the
 * rim and walk on it) + the tier bowls and the central column (block aircraft too) */
export function fountainColliders(): FountainCollider[] {
  const { x, z, level: y, R, rimH } = FOUNTAIN;
  return [
    { kind: 'circle', x, z, r: R, id: 'fountain', maxY: y + rimH - 0.05 },
    { kind: 'circle', x, z, r: 11.1, id: 'fountain', minY: y + 3.3, maxY: y + 4.7, layer: 'all' },
    { kind: 'circle', x, z, r: 5.9, id: 'fountain', minY: y + 7.2, maxY: y + 8.3, layer: 'all' },
    { kind: 'circle', x, z, r: 1.5, id: 'fountain', maxY: y + 10.8, layer: 'all' },
  ];
}
export interface FountainDeck { minX: number; maxX: number; minZ: number; maxZ: number; top: number; obb: OBB2 }
/** the rim (a 1.9 m wide ring, top = rimH) as oriented slabs, for the roof-deck system: stand and walk on it, fall off its edges */
export function fountainDecks(n = 40): FountainDeck[] {
  const { x, z, level, R, rimIn, rimH } = FOUNTAIN; const rm = (R + rimIn) / 2, hz = (R - rimIn) / 2 + 0.05, hx = (Math.PI * rm) / n + 0.12; const out: FountainDeck[] = [];
  for (let i = 0; i < n; i++) { const a = ((i + 0.5) / n) * Math.PI * 2; const o: OBB2 = { x: x + Math.cos(a) * rm, z: z + Math.sin(a) * rm, hx, hz, h: Math.PI / 2 - a };
    const ex = Math.abs(Math.cos(o.h)) * hx + Math.abs(Math.sin(o.h)) * hz, ez = Math.abs(Math.sin(o.h)) * hx + Math.abs(Math.cos(o.h)) * hz;
    out.push({ minX: o.x - ex, maxX: o.x + ex, minZ: o.z - ez, maxZ: o.z + ez, top: level + rimH, obb: o }); }
  return out;
}
/** the graded ground the fountain stands on (geo/world.ts addPad): one flat square, blending into the plaza over padBlend */
export function fountainPad() { const { x, z, level, padHalf, padBlend } = FOUNTAIN; return { x, z, hx: padHalf, hz: padHalf, h: 0, level, blend: padBlend }; }

export interface JetSpec {
  /** 0 centre column, 1 satellites, 2 tier-3 ring, 3 tier-2 ring, 4 outer-rim inward jets, 5 grand arcs */
  group: number;
  phi: number; r0: number; range: number; y0: number; dy: number; apex: number; w: number; speed: number; phase: number;
}
/** every jet: position(t) = start + range * t (horizontal, along phi) ; y = y0 + dy * t + 4 * apex * t * (1 - t) ; t = 0 at the nozzle, 1 where it lands */
export function jetList(q: FountainQuality): JetSpec[] {
  const f = FOUNTAIN, out: JetSpec[] = []; const low = q === 'low', med = q === 'medium';
  const ring = (group: number, n: number, o: Omit<JetSpec, 'group' | 'phi' | 'phase'>, off = 0) => { for (let i = 0; i < n; i++) out.push({ group, phi: ((i + off) / n) * Math.PI * 2, phase: (i * 0.618) % 1, ...o }); };
  out.push({ group: 0, phi: 0, r0: 0, range: 0, y0: f.nozzleY, dy: f.jetH, apex: 0, w: 0.62, speed: 0.55, phase: 0 });
  ring(1, low ? 6 : 8, { r0: 0.7, range: 3.2, y0: f.nozzleY - 0.05, dy: f.w3 - f.nozzleY, apex: 6, w: 0.16, speed: 0.7 }, 0.5);
  ring(5, low ? 6 : 10, { r0: 2.2, range: 15, y0: f.nozzleY - 0.2, dy: f.w1 - (f.nozzleY - 0.2), apex: 12, w: 0.2, speed: 0.5 });
  ring(2, low ? 8 : 12, { r0: 4.3, range: 5.4, y0: f.w3 + 0.1, dy: f.w2 - f.w3 - 0.1, apex: 3.4, w: 0.13, speed: 0.75 }, 0.25);
  ring(3, low ? 12 : med ? 16 : 24, { r0: 9.6, range: 6.6, y0: f.w2 + 0.1, dy: f.w1 - f.w2 - 0.1, apex: 2.6, w: 0.11, speed: 0.8 });
  if (!low) ring(4, med ? 24 : 40, { r0: 17.1, range: -4.2, y0: f.w1 + 0.12, dy: -0.12, apex: 2.4, w: 0.085, speed: 0.9 }, 0.5);
  return out;
}
/** falling sheets between tiers: [top radius, top y, bottom radius, bottom y] */
export const SHEETS: [number, number, number, number][] = [[5.9, 8.2, 6.6, FOUNTAIN.w2 + 0.05], [11.1, 4.55, 11.9, FOUNTAIN.w1 + 0.05]];
/** where the pools are: [inner radius, outer radius, water height] */
export const POOLS: [number, number, number][] = [[3.5, 17.6, FOUNTAIN.w1], [2.0, 10.3, FOUNTAIN.w2], [1.3, 5.2, FOUNTAIN.w3]];
