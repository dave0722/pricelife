import { roadNear, natY, ROADS } from '../../src/world/geo/world';
// roads within 30 m of the parcel edge: sample perimeter
const seen = new Map<string, string>();
for (let t = 0; t < 1; t += 0.005) { const pts: [number, number][] = [[-820 + 320 * t, 845], [-820 + 320 * t, 1045], [-820, 845 + 200 * t], [-500, 845 + 200 * t]]; for (const [x, z] of pts) { const h = roadNear(x, z, 30); if (h && !seen.has(h.r.name)) seen.set(h.r.name, `${h.r.kind} w${h.r.w} at ${h.x.toFixed(0)},${h.z.toFixed(0)} d${h.d.toFixed(0)} y${h.y.toFixed(1)}`); } }
for (const [k, v] of seen) console.log(k, v);
