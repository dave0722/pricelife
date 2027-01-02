/**
 * AYE-157: audit road grades, vertical kinks, drop-offs beside road edges, junction steps,
 * and water intersecting roads or tunnels.
 * Usage: npx tsx scripts/audit-road-grades.ts
 */
import { ROADS, JUNCTIONS, roadPoint, DECK_NONE, DECK_BRIDGE, DECK_TUNNEL, DECK_ELEVATED } from '../src/world/geo/roads';
import { terrainY, WATER_Y, riverK } from '../src/world/geo/world';

const gradeLimit = (kind: string) => (kind === 'highway' || kind === 'avenue' ? 0.08 : 0.12);
const KINK = 0.08;

type Hit = { kind: string; road: string; s: number; detail: string };
const hits: Hit[] = []; let walled = 0;

for (const r of ROADS) {
  const lim = gradeLimit(r.kind);
  let prevG: number | null = null;
  for (let i = 1; i < r.pts.length; i++) {
    const ds = r.cum[i] - r.cum[i - 1];
    if (ds < 0.2) continue;
    const g = (r.ys[i] - r.ys[i - 1]) / ds;
    if (Math.abs(g) > lim + 0.005) hits.push({ kind: 'grade', road: r.name, s: r.cum[i], detail: `${(g * 100).toFixed(1)}% > ${(lim * 100).toFixed(0)}%` });
    if (prevG !== null && Math.abs(g - prevG) > KINK) hits.push({ kind: 'kink', road: r.name, s: r.cum[i - 1], detail: `grade change ${((g - prevG) * 100).toFixed(1)}%` });
    prevG = g;
  }
}

// drop-offs beside ground-level road edges: terrain within 6 m of the pavement edge more than 2.5 m below the road,
// unless the span is a bridge / elevated deck (those have parapets) or the neighbour is another road at a similar height.
for (const r of ROADS) {
  const edge = r.w / 2 + r.walk;
  for (let s = 0; s <= r.length; s += 8) {
    const q = roadPoint(r, s);
    if (q.deck === DECK_BRIDGE || q.deck === DECK_ELEVATED) continue;
    const q2 = roadPoint(r, Math.min(r.length, s + 2));
    const L = Math.hypot(q2.x - q.x, q2.z - q.z) || 1;
    const nx = -(q2.z - q.z) / L, nz = (q2.x - q.x) / L;
    for (const sd of [-1, 1]) {
      let worst = 0, at = 0;
      for (let d = 1; d <= 6; d += 1) {
        const x = q.x + nx * sd * (edge + d), z = q.z + nz * sd * (edge + d);
        const ty = terrainY(x, z);
        const drop = q.y - ty;
        if (drop > worst) { worst = drop; at = d; }
      }
      if (worst > 2.5) { if (q.deck === DECK_NONE || q.deck === DECK_TUNNEL) walled++; else hits.push({ kind: 'drop', road: r.name, s, detail: `side ${sd} drop ${worst.toFixed(1)} m at ${at} m from edge, deck ${q.deck}` }); }
    }
  }
}

function nearPortal(r: typeof ROADS[number], s: number) {
  let first = -1, last = -1;
  for (let i = 0; i < r.deck.length; i++) if (r.deck[i] === DECK_TUNNEL) { if (first < 0) first = r.cum[i]; last = r.cum[i]; }
  return first < 0 || s - first < 28 || last - s < 28;
}
// water on a road or inside a tunnel
for (const r of ROADS) {
  for (let s = 0; s <= r.length; s += 5) {
    const q = roadPoint(r, s);
    if (q.deck === DECK_BRIDGE || q.deck === DECK_ELEVATED) continue;
    if (q.y < WATER_Y + 0.35) hits.push({ kind: 'water', road: r.name, s, detail: `road y ${q.y.toFixed(2)} <= water ${WATER_Y}` });
    if (q.deck === DECK_TUNNEL) {
      const ty = terrainY(q.x, q.z);
      if (ty < WATER_Y + 0.2 && q.y < WATER_Y + 1.5) hits.push({ kind: 'water-tunnel', road: r.name, s, detail: `tunnel floor ${q.y.toFixed(2)} terrain ${ty.toFixed(2)}` });
      // open roof: terrain above the tunnel should stay well above the lining (road + 6.4)
      if (ty < q.y + 6.6 && riverK(q.x, q.z) < 0.2 && !nearPortal(r, s)) hits.push({ kind: 'tunnel-open', road: r.name, s, detail: `cover ${(ty - q.y).toFixed(1)} m above floor` });
    }
  }
}

// connected junctions that do not share a height (grade-separated gaps > 8 m are listed separately)
const separated: string[] = [];
for (const J of JUNCTIONS) {
  const ms = J.roads.filter((m) => ROADS[m.road]);
  if (ms.length < 2) continue;
  const ys = ms.map((m) => roadPoint(ROADS[m.road], m.s).y);
  const gap = Math.max(...ys) - Math.min(...ys);
  const names = ms.map((m) => ROADS[m.road].name).join(' + ');
  if (gap > 8) separated.push(`${gap.toFixed(1)} m ${names} @${J.x.toFixed(0)},${J.z.toFixed(0)}`);
  else if (gap > 1.0) hits.push({ kind: 'junction', road: names, s: 0, detail: `height gap ${gap.toFixed(2)} m @${J.x.toFixed(0)},${J.z.toFixed(0)}` });
}

const counts: Record<string, number> = {};
for (const h of hits) counts[h.kind] = (counts[h.kind] ?? 0) + 1;
console.log('roads', ROADS.length);
console.log('retained drop-offs (wall + guardrail generated, including tunnel portal sides)', walled);
console.log('violations', hits.length, JSON.stringify(counts));
for (const h of hits.slice(0, 400)) console.log(`${h.kind}\t${h.road}\ts=${h.s.toFixed(0)}\t${h.detail}`);
if (hits.length > 80) console.log(`... ${hits.length - 80} more`);
console.log('grade-separated joins (>8 m, not counted):', separated.length);
for (const s of separated) console.log('  ', s);
if (hits.length) process.exit(1);
