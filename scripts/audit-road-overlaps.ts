/**
 * Audit & regression check: verify that NO lot (house/building/podium) or landmark overlaps any road carriageway or sidewalk.
 * Usage: npx tsx scripts/audit-road-overlaps.ts
 */
import { buildLots } from '../src/world/geo/lots';
import { ROADS, roadClear, roadNear } from '../src/world/geo/world';
import { LANDMARKS, FOOT } from '../src/world/geo/places';
import { pointInObb, segDist, type OBB2 } from '../src/world/geo/math';

function obbHitsRoad(obb: OBB2, margin = 0.25): { road: string; clear: number; x: number; z: number } | null {
  const c = Math.cos(obb.h), s = Math.sin(obb.h);
  const hx = obb.hx + margin, hz = obb.hz + margin;
  // Dense grid sample across OBB (every <= 3m along both axes, including edges & center)
  const nx = Math.max(2, Math.ceil((hx * 2) / 3));
  const nz = Math.max(2, Math.ceil((hz * 2) / 3));
  let worst: { road: string; clear: number; x: number; z: number } | null = null;
  for (let ix = 0; ix <= nx; ix++) {
    const lx = -hx + (2 * hx * ix) / nx;
    for (let iz = 0; iz <= nz; iz++) {
      const lz = -hz + (2 * hz * iz) / nz;
      const wx = obb.x + lx * c + lz * s;
      const wz = obb.z - lx * s + lz * c;
      const cl = roadClear(wx, wz);
      if (cl < 0) {
        if (!worst || cl < worst.clear) {
          const near = roadNear(wx, wz, 25);
          worst = { road: near ? near.r.name : 'unknown', clear: cl, x: wx, z: wz };
        }
      }
    }
  }
  return worst;
}

const lots = buildLots();
const lotHits: { idx: number; district: string; model: string; x: number; z: number; hx: number; hz: number; hasPodium: boolean; road: string; clear: number }[] = [];
for (let i = 0; i < lots.length; i++) {
  const lot = lots[i];
  const hit = obbHitsRoad(lot.obb, 0.25);
  if (hit) {
    lotHits.push({
      idx: i,
      district: lot.district,
      model: lot.house.model,
      x: Math.round(lot.obb.x * 10) / 10,
      z: Math.round(lot.obb.z * 10) / 10,
      hx: Math.round(lot.obb.hx * 10) / 10,
      hz: Math.round(lot.obb.hz * 10) / 10,
      hasPodium: !!lot.found,
      road: hit.road,
      clear: Math.round(hit.clear * 100) / 100,
    });
  }
}

const landmarkHits: { model: string; x: number; z: number; road: string; clear: number }[] = [];
for (const lm of LANDMARKS) {
  const [fw, fd] = FOOT[lm.model] ?? [10, 10];
  const sc = lm.scale ?? 1;
  const obb: OBB2 = { x: lm.x, z: lm.z, hx: (fw * sc) / 2, hz: (fd * sc) / 2, h: lm.rotY ?? 0 };
  const hit = obbHitsRoad(obb, 0);
  if (hit) {
    landmarkHits.push({
      model: lm.model,
      x: Math.round(lm.x * 10) / 10,
      z: Math.round(lm.z * 10) / 10,
      road: hit.road,
      clear: Math.round(hit.clear * 100) / 100,
    });
  }
}

console.log(`Audited ${lots.length} lots and ${LANDMARKS.length} landmarks across ${ROADS.length} roads.`);
console.log(`Lot road-overlaps: ${lotHits.length}`);
for (const h of lotHits.slice(0, 40)) {
  console.log(`  [${h.district}] ${h.model} @ (${h.x},${h.z}) size ${h.hx*2}x${h.hz*2} podium=${h.hasPodium} -> road "${h.road}" clear=${h.clear}m`);
}
if (lotHits.length > 40) console.log(`  ... and ${lotHits.length - 40} more`);
console.log(`Landmark road-overlaps: ${landmarkHits.length}`);
for (const h of landmarkHits) {
  console.log(`  [LANDMARK] ${h.model} @ (${h.x},${h.z}) -> road "${h.road}" clear=${h.clear}m`);
}
if (lotHits.length > 0 || landmarkHits.length > 0) process.exit(1);
