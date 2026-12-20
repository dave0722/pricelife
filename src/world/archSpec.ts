/** t973u: per-district procedural building library: footprint data (no THREE, safe for layout + map + node QA).
 * Each model is a whole LOT in metres, origin at the lot centre on the ground, front (street side) facing local +z.
 * lot: [width x, depth z, height y]; body: the building's solid box [w, d, centre z] (the collider; yards/pools stay walkable);
 * drive: local x of the driveway at the front edge (luxury lots have their own gated drive, so the street apron lines up). */
export interface ProcSpec { lot: [number, number, number]; body: [number, number, number]; drive?: number;
  /** t976u: local y of a FLAT walkable roof over the body (aircraft can land, you can walk it); absent = sloped roof (not walkable) */
  roof?: number;
  /** walkable roof rectangle [cx, cz, w, d] local (default = the body) */
  roofRect?: [number, number, number, number];
  /** t976u: solid low obstacles inside the lot (fountain basins, pools): [x, z, r] circles or [x, z, w, d] boxes, local, height h */
  solids?: { c?: [number, number, number]; b?: [number, number, number, number]; h: number }[];
  /** t976u: where a parked car may stand inside the lot (local x, z, yaw) - validated, never on a fountain / pool */
  park?: [number, number, number] }
export const PROC: Record<string, ProcSpec> = {
  // ---- Starter: small, cheap, aging, close together
  'proc-st-shotgun': { lot: [8.5, 16, 6.2], body: [6, 11, -1.5], drive: 3.2 },
  'proc-st-bungalow': { lot: [11, 14, 5.4], body: [9, 8, -1.5], drive: -4.2 },
  'proc-st-duplex': { lot: [13, 14, 8.6], body: [12, 9, -1.5] },
  'proc-st-brickrow': { lot: [8, 13, 7.6], body: [7, 10, -1], roof: 7.1 }, // t1041u: 7.1 = the visible cornice-slab top (6.4 + 0.7); the tar sheet at 6.47 is buried inside it, so the deck used to sit 0.63 m under the roof you see
  'proc-st-walkup': { lot: [15, 15, 10.6], body: [14, 11, -1.5], roof: 10.1 }, // t1041u: 9.6 wall + 0.5 cornice slab (the 9.67 tar sheet is inside it)
  'proc-st-boarded': { lot: [10, 15, 8.4], body: [8, 8, -1.5] },
  // ---- Luxury Hills: real luxury architecture on big gated lots
  'proc-lx-modern': { lot: [36, 34, 9], body: [24, 11, -8], drive: 13, roof: 7.75, roofRect: [3, -8.5, 23.6, 10.6], solids: [{ b: [-4, 6, 14.4, 4.6], h: 0.7 }], park: [13.2, 8, 0] },
  'proc-lx-medit': { lot: [38, 36, 10.5], body: [30, 22, -6], drive: -14, solids: [{ c: [0, 11, 1.7], h: 0.8 }, { b: [0, 1, 10.4, 4.9], h: 0.7 }], park: [-14, 12, 0] },
  'proc-lx-estate': { lot: [44, 40, 13], body: [38, 13, -10], drive: 0, solids: [{ c: [0, 10, 2.3], h: 1.0 }, { b: [0, -18.5, 16.4, 3.6], h: 0.7 }, { b: [-12, 6, 12, 1], h: 1.1 }, { b: [12, 6, 12, 1], h: 1.1 }, { b: [-18.5, 12, 1, 10], h: 1.1 }, { b: [18.5, 12, 1, 10], h: 1.1 }], park: [-4.8, 12.5, Math.PI / 2] },
  'proc-lx-hillside': { lot: [34, 34, 12], body: [28, 16, -7], drive: 12, roof: 10.95, roofRect: [3, -11.7, 15.6, 8.6], solids: [{ b: [0, 2.5, 30.4, 3.2], h: 3.45 }], park: [12, 12, 0] },
  'proc-lx-tennis': { lot: [22, 40, 3.6], body: [0.1, 0.1, 0] },
  // ---- Suburban Heights: newer, larger 2-story detached homes with attached garages, lawns, porches; townhouse rows
  'proc-sb-colonial': { lot: [24, 24, 10.5], body: [19, 10, -3], drive: 7.5 },
  'proc-sb-craftsman': { lot: [22, 24, 10], body: [18, 11, -3], drive: -6.5 },
  'proc-sb-farmhouse': { lot: [24, 24, 11], body: [20, 10, -3], drive: 7.5 },
  'proc-sb-townhomes': { lot: [30, 18, 10], body: [28, 10, -2.5], roof: 8.8 },
  // ---- Downtown: dense glass towers, condos, hotels on storefront podiums
  'proc-dt-glass': { lot: [30, 30, 76], body: [30, 30, 0], roof: 76, roofRect: [0, 0, 15.6, 15.6] },
  'proc-dt-glasstall': { lot: [30, 30, 104], body: [30, 30, 0], roof: 104, roofRect: [0, 0, 15.6, 15.6] },
  'proc-dt-condo': { lot: [26, 22, 56], body: [26, 22, 0], roof: 55.4, roofRect: [0, 0, 23.6, 19.6] },
  'proc-dt-hotel': { lot: [36, 20, 62], body: [36, 20, 0], roof: 59, roofRect: [0, 0, 33.6, 15.6] },
  // ---- Billionaire Island: enormous waterfront compounds and resorts
  'proc-is-compound': { lot: [56, 48, 12], body: [40, 14, -12], drive: 20, roof: 8.75, roofRect: [-4, -12.5, 25.6, 14.6], solids: [{ b: [-2, 6, 26.4, 7.4], h: 1.0 }], park: [20, 11, 0] },
  'proc-is-resort': { lot: [50, 40, 22], body: [48, 18, -9], roof: 20.75, roofRect: [0, -13, 37, 11], /* t1041u: flat resort roof (mesh top-down scan) */ solids: [{ b: [-2, 12, 26.4, 7.4], h: 0.9 }, { c: [13, 12, 3.1], h: 0.9 }] },
  'proc-is-cubic': { lot: [44, 40, 13], body: [30, 16, -8], drive: -15, solids: [{ b: [-4, 8, 16.4, 4.9], h: 0.7 }], park: [-15, 11, 0] },
  // ---- Elite International: monumental futuristic landmark towers, HQs, plazas
  'proc-el-twist': { lot: [36, 36, 150], body: [26, 26, 0] },
  'proc-el-spire': { lot: [36, 36, 182], body: [30, 30, 0] },
  'proc-el-sail': { lot: [40, 30, 170], body: [34, 18, 0] },
  'proc-el-hq': { lot: [64, 64, 30], body: [64, 64, 0], roof: 27.3, roofRect: [0, -26, 64, 12] }, // t1041u: flat HQ roof
};
/** t986u: a flat roof's solid fittings, deterministic (same boxes drawn and collided): parapet ring + 4 plant boxes: [cx, cz, w, d, h] local */
export function roofFittings(sp: ProcSpec): { parapet: [number, number, number, number][]; boxes: [number, number, number, number, number][]; rect: [number, number, number, number] } | null {
  if (sp.roof === undefined) return null; const rect = sp.roofRect ?? [0, sp.body[2], sp.body[0] - 0.4, sp.body[1] - 0.4]; const [cx, cz, w, d] = rect; const t = 0.3;
  const parapet: [number, number, number, number][] = [[cx, cz - d / 2 + t / 2, w, t], [cx, cz + d / 2 - t / 2, w, t], [cx - w / 2 + t / 2, cz, t, d - 2 * t], [cx + w / 2 - t / 2, cz, t, d - 2 * t]];
  const k = Math.min(w, d); const s = Math.max(1.2, Math.min(3, k * 0.17)); const F: [number, number, number, number, number][] = [[-0.24, -0.2, 1, 1, 2.2], [0.2, -0.24, 0.9, 0.8, 0.7], [-0.16, 0.22, 0.85, 1, 0.7], [0.26, 0.2, 0.8, 0.8, 1.9]];
  return { parapet, boxes: F.map(([fx, fz, sw, sd, h]) => [cx + fx * w, cz + fz * d, s * sw, s * sd, h] as [number, number, number, number, number]), rect }; }
export const PROC_DIMS: Record<string, [number, number, number]> = Object.fromEntries(Object.entries(PROC).map(([k, v]) => [k, v.lot]));
