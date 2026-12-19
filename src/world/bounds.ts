/** Playable open-world extent (metres). X east, Z south (north = -Z). WORLD REBUILD: the whole mainland + Billionaire Island (see geo/region.ts). */
export const WORLD_EXTENT = { minX: -1900, maxX: 3150, minZ: -2250, maxZ: 1500 };
/** Open airspace ceiling (m, world Y). Far above the tallest tower, the observation tower and the bridge cables. */
export const WORLD_CEILING = 560;
/** Above this height over the ground a flying vehicle skips ground-prop colliders (houses, trees, lamps). District walls and the map edge still apply. */
export const FLY_CLEAR = 10;
/** Legacy constant (old straight Starter | Suburban wall); kept for tests only. The real borders are polygons (geo/region.ts). */
export const GATE_Z = -160;
