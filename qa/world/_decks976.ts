import { buildLots, staticColliders } from '../../src/world/layout';
import { PROC } from '../../src/world/archSpec';
const L = buildLots(); const o: any = {};
for (const l of L) { const m = l.house.model; if (!m.startsWith('proc-') || o[m]) continue; const roof = l.decks?.find((d) => d.top > (l.house.y ?? 0) + 2);
  o[m] = { x: l.house.x, y: l.house.y, z: l.house.z, rotY: l.house.rotY, sc: l.house.scale, district: l.district, roof: roof ? { x: (roof.minX + roof.maxX) / 2, z: (roof.minZ + roof.maxZ) / 2, top: roof.top } : null, solids: l.solids?.map((s) => s.id) }; }
console.log(JSON.stringify(o)); void PROC; void staticColliders;
