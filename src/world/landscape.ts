/**
 * WORLD REBUILD: the landscape round the playable land. The whole mainland + Billionaire Island now lie inside the terrain
 * chunk grid (INNER, 256 m chunks streamed by cityScene.ts), surrounded by an OCEAN to the horizon: one opaque plane with
 * depth-tinted water (turquoise shallows -> deep blue), shore foam and animated wave normals, all in one cheap shader (no
 * reflection pass, no transparency sorting). The seabed outside INNER is never visible under the opaque ocean, so there is no
 * outer terrain ring any more. Pure procedural geometry: nothing to download.
 */
import * as THREE from 'three';
import { natY, WATER_Y } from './geo/region';
import { sm } from './geo/math';
import { areaAt } from './geo/region';
import { mountainTrailNear, MOUNTAIN_SUMMIT } from './mountainData';
import { buildNextGenOcean, type WaterController } from './waterShader';

/** the terrain chunk grid (256 m chunks) covering every bit of land */
export const CHUNK = 256;
export const INNER = { x0: -2048, x1: 3328, z0: -2304, z1: 1536 };
/** the ocean plane / depth texture bounds */
export const OUTER = { x0: -6000, x1: 6000, z0: -6200, z1: 5400 };
/** ground height anywhere outside the chunk grid (open sea: natural seabed) */
export function outerY(x: number, z: number): number { return natY(x, z); }

// WORLD POLISH: tuned for the neutral lawn detail map (linear mean 0.55): a maintained lawn green, drier on high ground
const C = { grass: new THREE.Color('#8aa95e'), dry: new THREE.Color('#b0a96a'), rock: new THREE.Color('#867e75'), cliff: new THREE.Color('#6b6660'), snow: new THREE.Color('#edf3f8'), dirt: new THREE.Color('#8b6b49'), mud: new THREE.Color('#5b4633'), gravel: new THREE.Color('#9a9389'), alpineForest: new THREE.Color('#426b38'), sand: new THREE.Color('#dccb9c'), park: new THREE.Color('#7cb257'), forest: new THREE.Color('#5b8a42'), paved: new THREE.Color('#b9b2a6'), port: new THREE.Color('#9a958c'), wetSand: new THREE.Color('#b8a679'), seabed: new THREE.Color('#7d8c7a') };
/** ground colour from height + slope + land use */
export function groundColor(out: THREE.Color, x: number, z: number, y: number, slope: number): THREE.Color {
  out.copy(C.grass).lerp(C.dry, sm(8, 60, y) * 0.5); out.lerp(C.rock, Math.max(sm(0.45, 0.9, slope), sm(85, 110, y) * 0.6));
  out.lerp(C.sand, sm(1.6, 0.2, y) * sm(0.9, 0.2, slope)); out.lerp(C.wetSand, sm(-0.6, -1.6, y)); out.lerp(C.seabed, sm(-2.5, -6, y));
  if (x > 1280 && y > 6) {
    // Mount Price Ridge elevation zones: lush alpine forest -> rocky granite cliffs -> snow-capped peak
    out.lerp(C.alpineForest, sm(14, 48, y) * (1 - sm(182, 256, y)) * 0.72);
    out.lerp(C.cliff, Math.max(sm(0.38, 0.78, slope) * 0.85, sm(190, 268, y) * 0.65));
    out.lerp(C.snow, sm(286, 342, y) * (1 - sm(0.55, 0.92, slope) * 0.65));
    if (Math.hypot(x - MOUNTAIN_SUMMIT.x, z - MOUNTAIN_SUMMIT.z) < MOUNTAIN_SUMMIT.deckRadius + 4) out.lerp(C.paved, 0.85);
    const tr = mountainTrailNear(x, z, 7);
    if (tr && tr.d <= tr.trail.width * 0.62) {
      const tc = tr.trail.surface === 'mud' ? C.mud : tr.trail.surface === 'gravel' ? C.gravel : tr.trail.surface === 'rock' ? C.cliff : C.dirt;
      out.lerp(tc, 0.85);
    }
  }
  if (y > 0.3) { const a = areaAt(x, z); if (a) { const k = a.kind; if (k === 'park' || k === 'golf') out.lerp(C.park, 0.8); else if (k === 'forest') out.lerp(C.forest, 0.7); else if (k === 'beach' || k === 'marina') out.lerp(C.sand, 0.85); else if (k === 'plaza') out.lerp(C.paved, 0.85); else if (k === 'port' || k === 'industrial') out.lerp(C.port, 0.75); } }
  return out;
}

/** ocean: Phase 2 next-gen multi-scale water shader (normals, Fresnel, depth, refraction, caustics, foam, Gerstner); one draw */
export function buildOcean(heightAt: (x: number, z: number) => number): WaterController {
  return buildNextGenOcean(heightAt, INNER, OUTER);
}
