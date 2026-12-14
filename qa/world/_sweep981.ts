import { terrainY, surfaceY, meshY, districtAt } from '../../src/world/layout';
let over = 0, floatN = 0, worstOver = 0, worstFloat = 0, tot = 0, below = 0; const byD: Record<string, number> = {};
for (let z = -2060; z <= 240; z += 1.3) for (let x = -420; x <= 420; x += 1.3) { const m = meshY(x, z), s = surfaceY(x, z); tot++; if (s < m - 1e-6) below++; const d = m - terrainY(x, z); if (d > 0.3) over++; if (d < -0.3) { floatN++; const dd = districtAt(z, x); byD[dd] = Math.min(byD[dd] ?? 0, d); } worstOver = Math.max(worstOver, d); worstFloat = Math.min(worstFloat, d); }
console.log(JSON.stringify({ tot, groundBelowMesh: below, meshAbove0_3: over, worstMeshAbove: +worstOver.toFixed(2), meshBelowExact0_3: floatN, worstMeshBelow: +worstFloat.toFixed(2), worstBelowByDistrict: byD }));
