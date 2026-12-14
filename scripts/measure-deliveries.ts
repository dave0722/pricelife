// Measures every delivery contract on the current map: road legs (A* on the road graph), straight legs, stop spacing,
// (legs use roads that stay inside the district when such a route exists, else the plain shortest route and are counted in legsNotInDistrict), points, $ at a $0 fortune. Usage:
//   npx esbuild scripts/measure-deliveries.ts --bundle --platform=node --outfile=/tmp/md.js --loader:.glb=empty --log-level=error && node /tmp/md.js out.json
import fs from 'fs';
import { CONTRACTS } from '../src/world/deliveries';
import { BOARD_SPOT } from '../src/world/spots';
import { route, routeInDistrict } from '../src/world/route';
import { districtAt } from '../src/world/layout';
import { credit, newLedger } from '../src/world/economy';
const h = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);
export const dollars0 = (pts: number) => { const r = credit(newLedger(), { source: 'delivery', ref: 'm', points: pts, fortune: 0, label: 'm' }); return r.ok ? r.tx.amount : 0; };
const rows = CONTRACTS.map((c) => {
  const p = [BOARD_SPOT(c.district), c.pickup, ...c.stops]; const road: number[] = [], straight: number[] = []; let outside = 0, samples = 0, noStrict = 0;
  for (let i = 1; i < p.length; i++) { const strict = routeInDistrict(c.district, p[i - 1].x, p[i - 1].z, p[i].x, p[i].z); if (!strict && i > 1) noStrict++; const r0 = route(p[i - 1].x, p[i - 1].z, p[i].x, p[i].z); const pocket = !strict && i === 1; const r = strict ?? r0; // a board in a road pocket with no in-district exit counts 1.25 x straight, as the original contracts did
    road.push(pocket ? 1.25 * Math.hypot(p[0].x - p[1].x, p[0].z - p[1].z) : r.length); straight.push(h(p[i - 1], p[i]));
    for (const q of r.pts.slice(1, -1)) { samples++; if (districtAt(q[1], q[0]) !== c.district) outside++; } }
  let minPair = Infinity; for (let i = 0; i < p.length; i++) for (let j = i + 1; j < p.length; j++) minPair = Math.min(minPair, h(p[i], p[j]));
  const tot = road.reduce((a, b) => a + b, 0);
  return { id: c.id, district: c.district, type: c.type, stops: c.stops.length, roadLegs: road.map(Math.round), straightLegs: straight.map(Math.round), roadTotal: Math.round(tot), straightTotal: Math.round(straight.reduce((a, b) => a + b, 0)),
    meanLeg: Math.round(tot / road.length), minLeg: Math.round(Math.min(...road)), minPairStraight: Math.round(minPair), legsNotInDistrict: noStrict, outsidePct: +(100 * outside / Math.max(1, samples)).toFixed(1),
    nominal: c.distance, points: c.points, usd0: dollars0(c.points), timeLimit: c.timeLimit, minSeconds: c.minSeconds, pickup: c.pickup.id, stopIds: c.stops.map((s) => s.id) };
});
fs.writeFileSync(process.argv[2] ?? '/dev/stdout', JSON.stringify(rows, null, 1)); console.log('measured', rows.length);
