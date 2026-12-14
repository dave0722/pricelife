/**
 * PRICELIFE WORLD speedway SITE (David t1025u): the ONE place that says where the racetrack stands, with no imports so
 * layout.ts can use it (to keep houses off the site) without a cycle. Everything about the track is authored in LOCAL metres
 * (x east, z south, the facility's own frame) and mapped into the world through the active site's placement.
 *
 * Two sites, each with its own circuit layout (track.ts LAYOUTS) fitted to its ground:
 *  - 'eastside'  (the CURRENT world, pricelife-world): open land east of Eastside Avenue between the east ends of
 *                1st / 2nd Street and the coast (x ~ 270..398, z ~ -148..232); the 2nd Street dead end (z 60) is the gate.
 *  - 'parcel'    (the REBUILT world, branch world-rebuild): the reserved, empty "Speedway site" parcel in the new Starter
 *                Neighborhood, RACE_PARCEL x -820..-500, z 845..1045 (docs-world/RACETRACK-PARCEL.md on world-rebuild);
 *                entrance from the Wharf Street 2 dead end on the south edge; graded flat with trackPad().
 * When world-rebuild merges, flip TRACK_SITE_DEFAULT to 'parcel' (one line) and apply trackPad() + trackReserve() in
 * geo/places.ts (see docs-world/SPEEDWAY-REBUILD.md).
 */
export type TrackSiteId = 'eastside' | 'parcel';
export const TRACK_SITE_DEFAULT: TrackSiteId = 'parcel';
interface SiteDef { x: number; z: number; rot: number; box: { minX: number; minZ: number; maxX: number; maxZ: number }; label: string }
export const TRACK_SITES: Record<TrackSiteId, SiteDef> = {
  eastside: { x: 354, z: 0, rot: 0, box: { minX: -82, minZ: -148, maxX: 44, maxZ: 232 }, label: 'east side of the Starter Neighborhood, at the end of 2nd Street' },
  parcel: { x: -638, z: 959, rot: 0, box: { minX: -176, minZ: -108, maxX: 132, maxZ: 80 }, label: 'Speedway site, south Starter Neighborhood (end of Wharf Street)' },
};
/** the active site (mutable in place so importers keep their reference; tests switch with setTrackSite) */
export const TRACK_PLACEMENT = { id: TRACK_SITE_DEFAULT as TrackSiteId, x: 0, z: 0, rot: 0, version: 0 };
/** the whole facility's footprint in local metres: houses are kept off it (layout.ts buildLots) */
export const TRACK_BOX = { minX: 0, minZ: 0, maxX: 0, maxZ: 0 };
export function setTrackSite(id: TrackSiteId) { const s = TRACK_SITES[id]; Object.assign(TRACK_PLACEMENT, { id, x: s.x, z: s.z, rot: s.rot, version: TRACK_PLACEMENT.version + 1 }); Object.assign(TRACK_BOX, s.box); }
setTrackSite(TRACK_SITE_DEFAULT);
export const trackSiteLabel = () => TRACK_SITES[TRACK_PLACEMENT.id].label;
const C = () => Math.cos(TRACK_PLACEMENT.rot), S = () => Math.sin(TRACK_PLACEMENT.rot);
export function toWorld(lx: number, lz: number): { x: number; z: number } { const c = C(), s = S(); return { x: TRACK_PLACEMENT.x + lx * c - lz * s, z: TRACK_PLACEMENT.z + lx * s + lz * c }; }
export function toLocal(x: number, z: number): { x: number; z: number } { const c = C(), s = S(), dx = x - TRACK_PLACEMENT.x, dz = z - TRACK_PLACEMENT.z; return { x: dx * c + dz * s, z: -dx * s + dz * c }; }
/** local heading -> world heading (heading 0 faces -Z, +heading turns left) */
export const headingToWorld = (h: number) => h - TRACK_PLACEMENT.rot;
/** is a world point (with padding) inside the facility footprint? */
export function inTrackSite(x: number, z: number, pad = 0): boolean { const l = toLocal(x, z); return l.x > TRACK_BOX.minX - pad && l.x < TRACK_BOX.maxX + pad && l.z > TRACK_BOX.minZ - pad && l.z < TRACK_BOX.maxZ + pad; }
