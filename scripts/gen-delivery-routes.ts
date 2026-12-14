// Re-derives the delivery routes for the rebuilt map -> src/world/geo/deliveryRoutes.json (checked in, deterministic).
// Run: npx esbuild scripts/gen-delivery-routes.ts --bundle --platform=node --outfile=/tmp/gdr.js --loader:.glb=empty --log-level=error && node /tmp/gdr.js
//
// Rules (David t1038u/t1040u): routes scale with the district (linear scale = sqrt of the measured playable-area ratio,
// docs-world/REBUILD-REPORT.md), stops spread along real roads, a minimum spacing between consecutive stops, every leg
// reachable by the road graph and inside the contract's own district (district gates stay meaningful), and pay follows the
// SAME points-per-metre each contract had before (frozenContracts.json), so pay per metre and per minute stays put.
// Anti-cheat floor keeps its formula: max(8, floor(nominal / 70)) with nominal = 1.25 x straight-line total (the old metric).
import fs from 'fs';
import { DISTRICT_ORDER } from '../src/world/layout';
import { ADDRESS_SPOTS, BOARD_SPOT, type Spot } from '../src/world/spots';
import { routeInDistrict } from '../src/world/route';
import { CONTRACT_DEFS } from '../src/world/deliveries';
import frozen from '../src/world/geo/frozenContracts.json';
import { ROUTE_RULES as R } from '../src/world/deliveryRules';

const FZ = frozen as Record<string, { points: number; stopPoints: number[]; timeLimit: number | null; minSeconds: number; distance: number }>;
const AREA: Record<string, number> = { starter: 877764 / 289408, suburban: 968196 / 247212, downtown: 871044 / 222048, hills: 1217248 / 204240, island: 443492 / 151768, elite: 732192 / 185644 };
const h = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);
let detour: number = R.maxDetour;
const cache = new Map<string, number | null>();
/** road length of a leg, or null when it is not a clean in-district road trip */
function leg(d: string, a: Spot, b: Spot, boardLeg = false): number | null {
  const k = a.id + '>' + b.id + (boardLeg ? 'B' : '') + detour; if (cache.has(k)) return cache.get(k)!;
  // the board leg may start in a road pocket that only exits through another district (Suburban's board): then it counts as 1.25 x straight, like the original contracts did
  if (boardLeg) { const st = h(a, b); const r = leg(d, a, b); const exists = !!routeInDistrict(d as any, a.x, a.z, b.x, b.z); // a real but silly detour (island ring) is rejected, not papered over
    const v = r ?? (!exists && st >= R.minStraight && st * 1.25 >= R.minLeg ? st * 1.25 : null); cache.set(k, v); return v; }
  let res: number | null = null; const st = h(a, b);
  if (st >= R.minStraight) { const r = routeInDistrict(d as any, a.x, a.z, b.x, b.z); if (!r) { cache.set(k, null); return null; } const n = r.pts.length;
    const first = Math.hypot(r.pts[1][0] - r.pts[0][0], r.pts[1][1] - r.pts[0][1]), last = Math.hypot(r.pts[n - 1][0] - r.pts[n - 2][0], r.pts[n - 1][1] - r.pts[n - 2][1]);
    if (first <= R.maxOffRoad && last <= R.maxOffRoad && r.length >= R.minLeg && r.length / st <= detour) res = r.length; }
  cache.set(k, res); return res;
}
const out: Record<string, unknown> = {}; const report: string[] = [];
for (const d of DISTRICT_ORDER) {
  const S = Math.sqrt(AREA[d]); const board = BOARD_SPOT(d); const addr = ADDRESS_SPOTS(d); const taken: Spot[] = []; const streets = new Map<string, number>(); let prevBearing: number | null = null;
  CONTRACT_DEFS[d].forEach(([, , , , nStops], k) => {
    const id = `job-${d}-${k}`; const fz = FZ[id]; const target = Math.max(fz.distance * S, (nStops + 1) * R.minLeg * 1.2); const L = target / (nStops + 1);
    const farFromOthers = (p: Spot, mine: Spot[]) => taken.every((t) => h(t, p) >= R.minApartContracts * relax) && h(board, p) >= R.minApartInRoute * relax && mine.every((m) => h(m, p) >= R.minApartInRoute * relax);
    let lo = 0.6, hi = 1.5, beam = 7, relax = 1; let relaxedUsed = false;
    const cands = (from: Spot, mine: Spot[], bl = false) => addr.filter((p) => p !== from && !mine.includes(p) && farFromOthers(p, mine) && h(from, p) <= L * (hi + 0.1) && h(from, p) >= L * lo * 0.67)
      .map((p) => ({ p, r: leg(d, from, p, bl) })).filter((x): x is { p: Spot; r: number } => x.r != null && x.r >= L * lo && x.r <= L * hi).sort((a, b) => Math.abs(a.r - L) - Math.abs(b.r - L)).slice(0, beam);
    let best: { sc: number; pts: Spot[]; len: number } | null = null;
    const dfs = (from: Spot, mine: Spot[], len: number, depth: number) => {
      if (depth === nStops + 1) { const sc = Math.abs(len - target) / target + (mine.some((m) => (streets.get(m.street) ?? 0) > 0) ? 0.12 : 0)
          + (prevBearing != null && Math.abs(((Math.atan2(mine[0].z - board.z, mine[0].x - board.x) - prevBearing + 3 * Math.PI) % (2 * Math.PI)) - Math.PI) < 0.5 ? 0.08 : 0);
        if (!best || sc < best.sc) best = { sc, pts: mine.slice(), len }; return; }
      for (const c of cands(from, mine)) { mine.push(c.p); dfs(c.p, mine, len + c.r, depth + 1); mine.pop(); } };
    for (const [l, hh, bm, rx, dt] of (nStops === 1 ? [[0.6, 1.5, 16, 1], [0.45, 1.8, 20, 1], [0.3, 2.4, 24, 1], [0.3, 2.4, 24, 0.75], [0.3, 2.4, 24, 0.75, 2.5]] : [[0.6, 1.5, 7, 1], [0.45, 1.8, 8, 1], [0.3, 2.4, 10, 1], [0.3, 2.4, 10, 0.75], [0.3, 2.4, 10, 0.75, 2.5]]) as number[][]) { lo = l; hi = hh; beam = bm; relax = rx; detour = dt ?? R.maxDetour; relaxedUsed = rx < 1; // widen the window only when nothing fits
      const first = cands(board, [], true); // pickup candidates (board leg)
      for (const c of first) dfs(c.p, [c.p], c.r, 1);
      if (best) break; }
    if (!best) throw new Error(`${id}: no route found (target ${Math.round(target)} m)`);
    const b = best as { sc: number; pts: Spot[]; len: number };
    // exact legs
    const chain = [board, ...b.pts]; const legs: number[] = []; for (let i = 1; i < chain.length; i++) legs.push(leg(d, chain[i - 1], chain[i], i === 1)!);
    const D = legs.reduce((x, y) => x + y, 0); const straight = chain.slice(1).reduce((s, p, i) => s + h(chain[i], p), 0); const ratio = D / fz.distance; const nominal = 1.25 * straight;
    let kk = ratio; const sum0 = fz.stopPoints.reduce((a, c) => a + c, 0) * ratio; if (sum0 > R.maxPoints) kk = ratio * R.maxPoints / sum0; // the server's existing per-contract bound (check points between 0 and 400)
    const stopPoints = fz.stopPoints.map((p) => Math.floor(p * kk)); const points = stopPoints.reduce((a, c) => a + c, 0);
    out[id] = { pickup: b.pts[0].id, stops: b.pts.slice(1).map((p) => p.id), distance: Math.round(D), points, stopPoints, timeLimit: fz.timeLimit == null ? null : Math.round(D / R.urgentMps + R.urgentBase), minSeconds: Math.max(R.minSecondsFloor, Math.floor(nominal / R.maxMps)) };
    b.pts.forEach((p) => { taken.push(p); streets.set(p.street, (streets.get(p.street) ?? 0) + 1); }); prevBearing = Math.atan2(b.pts[0].z - board.z, b.pts[0].x - board.x);
    report.push(`${id}${kk !== ratio ? ' (CLAMPED)' : ''}${relaxedUsed ? ' (spacing relaxed to 75%)' : ''}${detour > R.maxDetour ? ' (detour limit ' + detour + ')' : ''} target ${Math.round(target)} got ${Math.round(D)} legs ${legs.map(Math.round).join('/')} pts ${fz.points}->${points}`);
  });
}
fs.writeFileSync('src/world/geo/deliveryRoutes.json', JSON.stringify({ version: 2, contracts: out }, null, 1) + '\n'); console.log(report.join('\n'));
