/**
 * WORLD REBUILD — the road network (spec PART 3 "Replace the repetitive road layout", PART 7 "connected road graphs").
 * Every road is a smooth polyline (5 m samples) with its own surface profile (graded to the terrain, lifted into bridges
 * over water, sunk into a tunnel under the ridge, lifted onto the elevated expressway downtown). Each district has its
 * own generator: Downtown = rotated avenue grid (the only grid), Starter = warped old streets with broken blocks + the
 * Old Port docks, Suburban = curving subdivision loops with cul-de-sacs off winding collectors, Luxury Hills = contour-
 * following hillside roads ending in estate turning circles + the summit drive, Elite = radial boulevards round
 * Meridian Circle, Billionaire Island = coastal loop + crown avenue + marina drive. Junctions (crossings + T-joins) are
 * found geometrically; grade-separated crossings (bridge / elevated / tunnel over a road) are not junctions.
 */
import { spline, resample, chaikin, polyLength, segX, segDist, pointInPoly, clamp, sm, rng, fbm, Grid, type P } from './math';
import { natY, coastDist, riverK, riverNear, RIVER, districtOf, DISTRICT_POLY, DISTRICT_BOUNDS, inAirportRect, AIRPORT, CROWN_BRIDGE, ISLAND, ISLAND_C, AREAS, WATER_Y, onIsland } from './region';
import type { DistrictId } from '../districts';

export type RoadKind = 'highway' | 'avenue' | 'street' | 'lane' | 'drive';
export const KIND: Record<RoadKind, { w: number; walk: number; grade: number; win: number; rank: number }> = {
  highway: { w: 14, walk: 0, grade: 0.06, win: 60, rank: 4 }, avenue: { w: 12, walk: 3, grade: 0.08, win: 36, rank: 3 }, street: { w: 9, walk: 2.5, grade: 0.12, win: 20, rank: 2 },
  lane: { w: 7.5, walk: 1.6, grade: 0.16, win: 14, rank: 1 }, drive: { w: 5.5, walk: 0, grade: 0.2, win: 10, rank: 0 },
};
export const DECK_NONE = 0, DECK_BRIDGE = 1, DECK_ELEVATED = 2, DECK_TUNNEL = 3;
export interface Road {
  id: number; name: string; kind: RoadKind; w: number; walk: number; district: DistrictId;
  pts: P[]; cum: number[]; ys: number[]; deck: number[]; length: number;
  /** dead end with a turning circle (cul-de-sac / estate court) at the last point */
  bulb?: boolean; loop?: boolean; tunnelOK?: boolean; elevate?: [number, number]; minDeck?: number;
  /** charming small river crossing style */
  smallBridge?: 'stone-arch' | 'timber' | 'steel-truss';
}
export const ROADS: Road[] = [];
const add = (ctrl: P[] | [number, number][], name: string, kind: RoadKind, o: Partial<Road> & { step?: number; raw?: boolean } = {}): Road | null => {
  const c = (ctrl as any[]).map((q) => (Array.isArray(q) ? { x: q[0], z: q[1] } : q)) as P[]; const pts = o.raw ? resample(c, 5) : spline(c, 5); if (polyLength(pts) < 25) return null;
  const mid = pts[Math.floor(pts.length / 2)]; const r: Road = { id: ROADS.length, name, kind, w: KIND[kind].w, walk: KIND[kind].walk, district: districtOf(mid.x, mid.z), pts, cum: [], ys: [], deck: [], length: 0, ...o } as Road;
  delete (r as any).step; delete (r as any).raw; ROADS.push(r);
  for (let i = 0; i < pts.length - 1; i++) { const a = pts[i], b = pts[i + 1]; BUILD.add(r.id * 65536 + i, Math.min(a.x, b.x), Math.min(a.z, b.z), Math.max(a.x, b.x), Math.max(a.z, b.z)); }
  return r;
};
const BUILD = new Grid<number>(40);
const NAMES: Record<string, string[]> = {
  starter: ['Rust Street', 'Tanner Street', 'Mill Lane', 'Coal Street', 'Penny Lane', 'Canal Street', 'Foundry Row', 'Cooper Street', 'Barrel Street', 'Brick Lane', 'Wharf Street', 'Ash Street', 'Bolt Street', 'Union Lane', 'Gravel Road', 'Hope Street', 'Tin Street', 'Rope Walk', 'Gas Street', 'Market Lane', 'Chapel Street', 'Spring Street', 'Railway Street', 'Dock Lane'],
  suburban: ['Maple', 'Willow', 'Aspen', 'Hazel', 'Rowan', 'Birch', 'Juniper', 'Laurel', 'Magnolia', 'Cedar', 'Sycamore', 'Linden', 'Holly', 'Poplar', 'Alder', 'Chestnut', 'Hawthorn', 'Elder', 'Sorrel', 'Clover', 'Primrose', 'Heather', 'Fern', 'Briar'],
  downtown: ['1st', '2nd', '3rd', '4th', '5th', '6th', '7th', '8th', '9th', '10th', '11th', '12th', '13th', '14th', '15th', '16th'],
  downtownAve: ['Market Avenue', 'Financial Avenue', 'Broadway', 'Union Avenue', 'Lincoln Avenue', 'Harbor Avenue', 'Exchange Avenue', 'Commerce Avenue', 'Liberty Avenue', 'Capitol Avenue'],
  hills: ['Summit Drive', 'Vista Ridge', 'Eagle Crest', 'Canyon View', 'Bel Monte', 'Skyline Way', 'Cypress Point', 'Mirador Road', 'Hawk Hill', 'Pinecrest Drive', 'Crown Ridge', 'Villa Alta', 'Sierra Road', 'Monte Verde', 'Golden Oak Lane', 'Starview Road', 'Paloma Drive', 'Belvedere Road', 'Laurel Canyon', 'Highcrest Road', 'Overlook Lane', 'Granite Way', 'Cliffside Drive', 'Echo Ridge'],
  elite: ['Meridian Boulevard', 'Sovereign Avenue', 'Platinum Way', 'Regent Boulevard', 'Ambassador Avenue', 'Concord Boulevard', 'Monarch Way', 'Imperial Avenue', 'Crown Boulevard', 'Sterling Way', 'Embassy Row', 'Zenith Avenue'],
  island: ['Coral Drive', 'Palm Way', 'Lagoon Road', 'Pearl Lane', 'Reef Road', 'Sandpiper Lane', 'Driftwood Drive', 'Seabreeze Way', 'Cove Road', 'Shell Lane'],
};
const nameN: Record<string, number> = {};
const nextName = (k: string, suffix = '') => { const l = NAMES[k]; const i = (nameN[k] = (nameN[k] ?? 0) + 1) - 1; return (l[i % l.length] + (i >= l.length ? ` ${Math.floor(i / l.length) + 1}` : '') + suffix).trim(); };
const landOK = (x: number, z: number, m = 22) => coastDist(x, z) > m && riverK(x, z) < 0.01;
const inD = (d: DistrictId, x: number, z: number) => districtOf(x, z) === d;
const inArea = (x: number, z: number, kinds: string[], pad = 0) => AREAS.some((a) => kinds.includes(a.kind) && pointInPoly(x, z, a.poly)) || (pad > 0 && AREAS.some((a) => kinds.includes(a.kind) && a.poly.some((q) => Math.hypot(q.x - x, q.z - z) < pad)));

// ================================================================ 1. arterials (hand-planned, they shape the region)
const COAST_HWY: [number, number][] = [
  [-1250, 600], [-1220, 820], [-1080, 980], [-900, 1030], [-640, 1110], [-430, 1030], [-290, 1000], [-110, 985], [110, 960], [300, 870], [500, 950], [720, 975], [950, 900], [1130, 760], [1090, 560], [1060, 380],
  [880, 250], [690, 205], [520, 140], [400, -50], [470, -270], [680, -470], [980, -540], [1230, -640], [1290, -830], [1330, -980], [1150, -1110], [900, -1160], [650, -1150], [400, -1095], [150, -1055],
  [-120, -1100], [-430, -1105], [-620, -1045], [-760, -965], [-960, -985], [-1150, -925], [-1320, -760], [-1390, -520], [-1420, -260], [-1370, -20], [-1250, 150], [-1080, 270], [-1100, 420], [-1250, 600],
];
const coastHwy = add(COAST_HWY, 'Coast Highway', 'highway', { loop: true })!;
add([[-860, 880], [-780, 640], [-640, 400], [-520, 230], [-350, 60], [-140, -120], [60, -290], [110, -480], [100, -700], [130, -900], [150, -1055]], 'Bay Boulevard', 'avenue');
add([[620, 965], [480, 720], [300, 470], [140, 250], [10, 40], [-140, -120]], 'Heights Parkway', 'avenue');
const xway = add([[-1080, 960], [-760, 760], [-480, 620], [-200, 590], [120, 520], [300, 330], [330, 120], [300, -120], [380, -360], [560, -560], [720, -700]], 'Elite Expressway', 'highway', { elevate: [0.47, 0.8] })!;
add([[-640, -160], [-860, -240], [-1060, -300], [-1250, -330], [-1400, -330]], 'Ridge Tunnel Road', 'avenue', { tunnelOK: true });
add([[-760, -965], [-760, -1005], [-760, -1200], [-760, -1395], [-760, -1440]], 'Crown Bridge', 'highway', { raw: true, minDeck: CROWN_BRIDGE.deck });
add([[100, -700], [60, -760], [AIRPORT.x1 + 2, -760]], 'Airport Road', 'street');
// Fort Price Military Base fortified causeway (connects Coast Highway directly to Military Main Gate)
add([[240, -1068], [240, -1140], [240, -1280], [240, -1405]], 'Fort Price Causeway', 'highway', { raw: true, minDeck: 9.5 });
// Small scenic river bridges across Meadow River (connect both banks without long detours)
add([[-435, 835], [-290, 835], [-145, 835]], 'Meadow Arch Bridge', 'lane', { smallBridge: 'stone-arch', raw: true });
add([[-415, 545], [-275, 545], [-135, 545]], 'Willow Timber Bridge', 'lane', { smallBridge: 'timber', raw: true });
add([[-435, 365], [-295, 365], [-155, 365]], 'Millstone Crossing', 'lane', { smallBridge: 'stone-arch', raw: true });
add([[-595, 215], [-465, 130], [-335, 45]], 'Canal Truss Bridge', 'lane', { smallBridge: 'steel-truss', raw: true });
add([[-800, 40], [-680, -60], [-560, -160]], 'Creekside Timber Bridge', 'lane', { smallBridge: 'timber', raw: true });
add([[-1040, -210], [-915, -315], [-790, -420]], 'Springbrook Stone Bridge', 'lane', { smallBridge: 'stone-arch', raw: true });

// ================================================================ 2. Downtown: rotated avenue grid (grids are fine downtown)
{ const th = 0.21, c = Math.cos(th), s = Math.sin(th), O = { x: -80, z: -60 }; const SA = 124, SB = 96; let ai = 0;
  const lineAt = (u: number, along: boolean) => { const o: P[] = []; for (let v = -900; v <= 900; v += 5) { const lx = along ? u : v, lz = along ? v : u; o.push({ x: O.x + lx * c + lz * s, z: O.z - lx * s + lz * c }); } return o; };
  const ok = (p: P) => inD('downtown', p.x, p.z) && landOK(p.x, p.z, 26) && !inArea(p.x, p.z, ['plaza'], 6);
  for (const along of [true, false]) for (let k = -8; k <= 8; k++) { const u = k * (along ? SA : SB); const L = lineAt(u, along); let run: P[] = [];
    const flush = () => { if (run.length * 5 > 60) { const av = along && k % 3 === 0; add(run, av ? NAMES.downtownAve[ai++ % NAMES.downtownAve.length] : nextName('downtown', along ? ' Avenue' : ' Street'), av ? 'avenue' : 'street', { raw: true }); } run = []; };
    for (const p of L) { if (ok(p)) run.push(p); else flush(); } flush(); }
  // East Bay Promenade (waterfront)
  add([[520, 300], [450, 160], [430, 20], [445, -120], [500, -250]], 'East Bay Promenade', 'street');
}
// ================================================================ 3. Starter: warped old street grid, broken blocks, Old Port docks
{ const r = rng(301);
  // four old neighbourhoods, each its own street orientation / block size / warp; streets stop where neighbourhoods meet
  const HOODS = [{ x: -1080, z: 820, th: 0.32, a: 74, b: 58 }, { x: -620, z: 820, th: -0.18, a: 92, b: 64 }, { x: -620, z: 420, th: 0.05, a: 68, b: 82 }, { x: -1000, z: 470, th: -0.42, a: 80, b: 70 }];
  const hoodOf = (x: number, z: number) => { let b = 0, bd = 1e18; HOODS.forEach((h, i) => { const d = (h.x - x) ** 2 + (h.z - z) ** 2 * 1.2; if (d < bd) { bd = d; b = i; } }); return b; };
  HOODS.forEach((H, hi) => { const c = Math.cos(H.th), s = Math.sin(H.th);
    const ok = (p: P) => hoodOf(p.x, p.z) === hi && inD('starter', p.x, p.z) && landOK(p.x, p.z, 24) && !inArea(p.x, p.z, ['park', 'industrial', 'port', 'reserved'], 4);
    for (const along of [true, false]) for (let k = -9; k <= 9; k++) { const u = k * (along ? H.a : H.b) + (r() - 0.5) * 22; let run: P[] = [];
      const flush = () => { if (run.length * 5 > 50) add(run, nextName('starter'), r() < 0.3 ? 'lane' : 'street', { raw: true }); run = []; };
      let gap = 0;
      for (let v = -520; v <= 520; v += 5) { const w = 22 * fbm(u * 3.1 + hi * 999, v, 180, 2, 77 + k); const lx = (along ? u : v) + (along ? w : 0), lz = (along ? v : u) + (along ? 0 : w); const p = { x: H.x + lx * c + lz * s, z: H.z - lx * s + lz * c };
        if (gap > 0) { gap -= 5; if (gap <= 0) run = []; continue; }
        if (ok(p)) { run.push(p); if (run.length > 12 && r() < 0.018) { flush(); gap = 55 + r() * 60; } } else flush(); }
      flush(); } });
  add([[-1080, 300], [-1150, 250], [-1290, 250], [-1360, 320], [-1340, 430], [-1290, 470]], 'Dock Road', 'street');
  add([[-1080, 300], [-1050, 420], [-1010, 520], [-930, 610], [-860, 660]], 'Foundry Road', 'street');
  add([[-1150, 560], [-1010, 470], [-900, 520], [-860, 600]], 'Rust Yards Loop', 'lane');
  add([[-1500, 800], [-1400, 760], [-1260, 720], [-1230, 640]], 'Lighthouse Road', 'lane');
}
// ================================================================ 4. Suburban Heights: winding collectors + subdivision loops with cul-de-sacs
const SUB_PODS: P[] = [];
export const DBG = { podOut: 0, podClear: 0, pods: 0, tr: 0, trShort: 0, trNoStart: 0, estate: 0 };
{ const r = rng(401);
  const ok = (p: P, m = 30) => inD('suburban', p.x, p.z) && landOK(p.x, p.z, m) && !inArea(p.x, p.z, ['park', 'beach'], 0);
  // collectors: gently curving lines (warped) roughly every 260 m both ways
  for (const along of [true, false]) for (let k = -4; k <= 4; k++) { const u = k * 380 + 190; let run: P[] = [];
    const flush = () => { if (run.length * 5 > 100) add(resample(chaikin(run, 2, false), 5), nextName('suburban', along ? ' Drive' : ' Road'), 'street', { raw: true }); run = []; };
    for (let v = -100; v <= 1300; v += 5) { const w = 45 * fbm(u * 1.7, v, 380, 2, 91 + k); const x = along ? 400 + u + w : -300 + v, z = along ? -100 + v : 300 + u + w; const p = { x, z }; if (ok(p, 34)) run.push(p); else flush(); }
    flush(); }
  // subdivision pods between the collectors
  for (let i = -50; i <= 50; i++) for (let j = -40; j <= 40; j++) { const cx = 400 + i * 30 + (r() - 0.5) * 14, cz = 300 + j * 30 + (r() - 0.5) * 14; if (!ok({ x: cx, z: cz }, 70)) continue; SUB_PODS.push({ x: cx, z: cz }); }
  for (let i = SUB_PODS.length - 1; i > 0; i--) { const k = Math.floor(r() * (i + 1)); [SUB_PODS[i], SUB_PODS[k]] = [SUB_PODS[k], SUB_PODS[i]]; }
}
// ================================================================ 5. Elite International: Meridian Circle + radial boulevards + outer ring
{ const C = { x: 820, z: -760 }; const ok = (p: P) => inD('elite', p.x, p.z) && landOK(p.x, p.z, 30);
  const ring = (R: number, name: string, kind: RoadKind) => { let run: P[] = []; const flush = (closed: boolean) => { if (run.length * 5 > 60) add(run, name, kind, { raw: true, loop: closed }); run = []; }; let all = true; for (let a = 0; a <= 360; a += 360 / Math.round(2 * Math.PI * R / 5)) { const t = (a * Math.PI) / 180; const p = { x: C.x + Math.cos(t) * R, z: C.z + Math.sin(t) * R }; if (ok(p)) run.push(p); else { all = false; flush(false); } } flush(all); };
  ring(95, 'Meridian Circle', 'avenue'); ring(300, 'Sovereign Ring', 'street');
  for (let k = 0; k < 8; k++) { const t = (k / 8) * Math.PI * 2 + 0.2; let run: P[] = []; for (let R = 95; R < 700; R += 5) { const p = { x: C.x + Math.cos(t) * R, z: C.z + Math.sin(t) * R }; if (ok(p)) run.push(p); else break; } if (run.length > 12) add(run, NAMES.elite[k], k % 2 ? 'street' : 'avenue', { raw: true }); }
}
// ================================================================ 6. Billionaire Island: coastal loop, crown avenue, marina drive
{ const loop: P[] = []; for (let a = 0; a < 360; a += 4) { const t = (a * Math.PI) / 180; const dx = Math.cos(t), dz = Math.sin(t); let R = 20; while (R < 700 && coastDist(ISLAND_C.x + dx * (R + 4), ISLAND_C.z + dz * (R + 4)) >= 58) R += 4; loop.push({ x: ISLAND_C.x + dx * R, z: ISLAND_C.z + dz * R }); }
  const sm2 = chaikin(loop, 3, true); add([...sm2, sm2[0]], 'Island Loop', 'street', { raw: true, loop: true });
  add([[-760, -1440], [-740, -1560], [-790, -1700], [-760, -1840], [-760, -1920]], 'Crown Avenue', 'avenue');
  add([[-760, -1560], [-950, -1600], [-1100, -1640], [-1180, -1650]], 'Marina Drive', 'street');
  add([[-760, -1700], [-560, -1680], [-420, -1640], [-330, -1600]], 'Lagoon Road', 'street');
  add([[-790, -1760], [-960, -1800], [-1100, -1780]], 'Pearl Lane', 'lane');
}
// ================================================================ 7. Luxury Hills: contour-following hillside roads (traced on the terrain)
const tracers: { x: number; z: number; h: number; climb: number; len: number }[] = [];
{ const r = rng(501);
  for (let n = 0; n < 4000 && tracers.length < 170; n++) { const x = -1450 + r() * 1760, z = -1150 + r() * 1350; if (!inD('hills', x, z) || !landOK(x, z, 60) || inAirportRect(x, z, 60) || inArea(x, z, ['golf', 'forest'], 0)) continue;
    if (tracers.some((t) => Math.hypot(t.x - x, t.z - z) < 95)) continue; tracers.push({ x, z, h: r() * Math.PI * 2, climb: r() < 0.5 ? 0.05 : -0.04, len: 420 + r() * 480 }); } }

// ================================================================ build helpers (profiles, junctions, graph, queries)
function cumOf(r: Road) { r.cum = [0]; for (let i = 1; i < r.pts.length; i++) r.cum.push(r.cum[i - 1] + Math.hypot(r.pts[i].x - r.pts[i - 1].x, r.pts[i].z - r.pts[i - 1].z)); r.length = r.cum[r.cum.length - 1]; }
/** graded surface profile (smoothed + grade-limited natural ground), bridges over water, tunnel, elevated span */
function profile(r: Road) {
  const n = r.pts.length; const K = KIND[r.kind]; const nat = r.pts.map((p) => natY(p.x, p.z));
  /* AYE-157: the widened Meadow River valley carved the ground under the Ridge Tunnel road, and the grade limiter then dragged the
   * whole tunnel ~26 m down so it ran into the river. Rebuild the ridge height the road used to follow from the hillside beside the
   * valley (highest dry ground within 80 m across the road) and keep the tunnel road on that ridge line, ~14 m below the crest. */
  const riverZone = r.pts.map((p) => { const rv = riverNear(p.x, p.z); return rv.d < RIVER.half(rv.s) + 80; });
  if (r.tunnelOK) {
    for (let i = 0; i < n; i++) {
      if (!riverZone[i]) continue;
      const a = r.pts[Math.max(0, i - 1)], b = r.pts[Math.min(n - 1, i + 1)]; const L = Math.hypot(b.x - a.x, b.z - a.z) || 1; const nx = -(b.z - a.z) / L, nz = (b.x - a.x) / L;
      let crest = -1e9; for (let l = -80; l <= 80; l += 5) { const x = r.pts[i].x + nx * l, z = r.pts[i].z + nz * l; if (riverK(x, z) > 0.05) continue; crest = Math.max(crest, natY(x, z)); }
      if (crest > -1e8) nat[i] = Math.max(nat[i], crest - 14);
    }
  }
  const wet = nat.map((y, i) => (y < WATER_Y + 0.6 || riverK(r.pts[i].x, r.pts[i].z) > 0.3) && !(r.tunnelOK && nat[i] > WATER_Y + 6));
  const ground = nat.map((y, i) => (wet[i] ? NaN : y));
  // bridge gaps: interpolate between the banks
  for (let i = 0; i < n; i++) if (Number.isNaN(ground[i])) { let a = i - 1; while (a >= 0 && Number.isNaN(ground[a])) a--; let b = i + 1; while (b < n && Number.isNaN(ground[b])) b++;
    const ya = a >= 0 ? ground[a] : WATER_Y + 3, yb = b < n ? ground[b] : ya; const t = a >= 0 && b < n ? (r.cum[i] - r.cum[a]) / (r.cum[b] - r.cum[a]) : 0; ground[i] = ya + (yb - ya) * t; }
  const win = Math.max(1, Math.round(K.win / 5)); let y = ground.slice();
  for (let pass = 0; pass < 3; pass++) { const o = y.slice(); for (let i = 0; i < n; i++) { let s = 0, c = 0; for (let k = -win; k <= win; k++) { const j = r.loop ? (i + k + n) % n : clamp(i + k, 0, n - 1); s += o[j]; c++; } y[i] = s / c; } }
  const g = K.grade * 5; for (let pass = 0; pass < 2; pass++) { for (let i = 1; i < n; i++) y[i] = clamp(y[i], y[i - 1] - g, y[i - 1] + g); for (let i = n - 2; i >= 0; i--) y[i] = clamp(y[i], y[i + 1] - g, y[i + 1] + g); }
  const deck = new Array(n).fill(DECK_NONE);
  const minClear = r.minDeck ?? 7.4; // >= 6.4m clear underside headroom above WATER_Y (1.0m deck girder) for boats & swimmers
  for (let i = 0; i < n; i++) if (wet[i]) { deck[i] = DECK_BRIDGE; y[i] = Math.max(y[i], WATER_Y + minClear); }
  if (r.minDeck) { // Crown Bridge & Fort Price Causeway: long approach ramps
    const first = deck.indexOf(DECK_BRIDGE), last = deck.lastIndexOf(DECK_BRIDGE); for (let i = 0; i < n; i++) { const d = i < first ? (first - i) * 5 : i > last ? (i - last) * 5 : 0; const top = WATER_Y + r.minDeck; if (d > 0 && d < 120) { y[i] = Math.max(y[i], top - (top - nat[i]) * sm(0, 120, d)); deck[i] = DECK_BRIDGE; } }
  } else { // Smooth approach ramps up to every raised river bridge so cars climb cleanly onto the deck
    const rampD = 55;
    let bi = 0;
    while (bi < n) {
      if (deck[bi] !== DECK_BRIDGE) { bi++; continue; }
      let bj = bi; while (bj < n && deck[bj] === DECK_BRIDGE) bj++;
      const topA = y[bi], topB = y[bj - 1];
      for (let k = 1; k <= Math.ceil(rampD / 5); k++) {
        const idxA = r.loop ? (bi - k + n) % n : bi - k;
        if (idxA >= 0 && deck[idxA] === DECK_NONE) {
          const d = k * 5; const w = 1 - sm(0, rampD, d);
          const target = y[idxA] + (topA - y[idxA]) * w;
          if (target > y[idxA]) y[idxA] = target;
        }
        const idxB = r.loop ? (bj - 1 + k) % n : bj - 1 + k;
        if (idxB < n && deck[idxB] === DECK_NONE) {
          const d = k * 5; const w = 1 - sm(0, rampD, d);
          const target = y[idxB] + (topB - y[idxB]) * w;
          if (target > y[idxB]) y[idxB] = target;
        }
      }
      bi = bj;
    }
  }
  if (r.elevate) { const L = r.length; for (let i = 0; i < n; i++) { const t = r.cum[i] / L; const k = Math.min(sm(r.elevate[0], r.elevate[0] + 0.06, t), sm(r.elevate[1], r.elevate[1] - 0.06, t)); if (k > 0.02) { y[i] += 9.5 * k; if (k > 0.25) deck[i] = DECK_ELEVATED; } } }
  if (r.tunnelOK) { for (let i = 0; i < n; i++) if (nat[i] - y[i] > 9) deck[i] = DECK_TUNNEL;
    // one continuous bore: close any gap between the first and last tunnel sample (the river crossing stays enclosed)
    const t0 = deck.indexOf(DECK_TUNNEL), t1 = deck.lastIndexOf(DECK_TUNNEL); if (t0 >= 0) for (let i = t0; i <= t1; i++) if (deck[i] !== DECK_ELEVATED) deck[i] = DECK_TUNNEL;
    // outside the bore, where the ridge line carries the road high over the river valley, it is a viaduct: keep it a deck so the
    // ground carve does not fill the river up to the road
    for (let i = 0; i < n; i++) if (deck[i] === DECK_NONE && riverZone[i] && y[i] - natY(r.pts[i].x, r.pts[i].z) > 3.5) deck[i] = DECK_BRIDGE; }
  // bridges keep a deck where the profile rides well above the land (viaduct), else ground
  r.ys = y; r.deck = deck;
}
/** where a polyline crosses itself / others: junction list */
export interface Junction { id: number; x: number; z: number; y: number; roads: { road: number; s: number; i: number }[]; signal: boolean; round?: boolean }
export const JUNCTIONS: Junction[] = [];
const SEG = new Grid<number>(24); // packed road*65536+i
function indexSegments() { for (const r of ROADS) for (let i = 0; i < r.pts.length - 1; i++) { const a = r.pts[i], b = r.pts[i + 1]; SEG.add(r.id * 65536 + i, Math.min(a.x, b.x), Math.min(a.z, b.z), Math.max(a.x, b.x), Math.max(a.z, b.z)); } }
const yAt = (r: Road, s: number) => { let lo = 0, hi = r.cum.length - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (r.cum[m] <= s) lo = m; else hi = m; } const t = (s - r.cum[lo]) / ((r.cum[hi] - r.cum[lo]) || 1); return r.ys[lo] + (r.ys[hi] - r.ys[lo]) * clamp(t, 0, 1); };
const deckAtS = (r: Road, s: number) => { let lo = 0, hi = r.cum.length - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (r.cum[m] <= s) lo = m; else hi = m; } return Math.max(r.deck[lo], r.deck[hi]); };
/** nearest point on road r to (x, z): segment index, s, distance */
export function nearestOn(r: Road, x: number, z: number): { i: number; s: number; d: number; x: number; z: number } {
  let best = { i: 0, s: 0, d: 1e18, x: 0, z: 0 }; for (let i = 0; i < r.pts.length - 1; i++) { const a = r.pts[i], b = r.pts[i + 1]; const q = segDist(x, z, a.x, a.z, b.x, b.z); if (q.d < best.d) best = { i, s: r.cum[i] + q.t * (r.cum[i + 1] - r.cum[i]), d: q.d, x: a.x + (b.x - a.x) * q.t, z: a.z + (b.z - a.z) * q.t }; } return best;
}
function trimToward(r: Road, atEnd: boolean, x: number, z: number) { // replace the end of r by a straight join to (x, z)
  const p = r.pts; if (atEnd) { while (p.length > 2 && Math.hypot(p[p.length - 2].x - x, p[p.length - 2].z - z) < Math.hypot(p[p.length - 1].x - x, p[p.length - 1].z - z)) p.pop(); p.push({ x, z }); }
  else { while (p.length > 2 && Math.hypot(p[1].x - x, p[1].z - z) < Math.hypot(p[0].x - x, p[0].z - z)) p.shift(); p.unshift({ x, z }); }
  r.pts = resample(p, 5);
}
const roadPoint0 = (r: Road, s: number) => { let i = 0; while (i < r.cum.length - 2 && r.cum[i + 1] < s) i++; const a = r.pts[i], b = r.pts[i + 1]; const L = Math.hypot(b.x - a.x, b.z - a.z) || 1; const t = clamp((s - r.cum[i]) / L, 0, 1); return { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t, tx: (b.x - a.x) / L, tz: (b.z - a.z) / L }; };
/** closest existing road point (excluding `skip`) within maxD (build-time segment grid) */
function closestRoad(x: number, z: number, maxD: number, skip: Set<number>): { r: Road; x: number; z: number; d: number } | null {
  let best: { r: Road; x: number; z: number; d: number } | null = null;
  for (const key of BUILD.query(x - maxD, z - maxD, x + maxD, z + maxD)) { const r = ROADS[Math.floor(key / 65536)], i = key % 65536; if (!r || skip.has(r.id) || i >= r.pts.length - 1) continue; const a = r.pts[i], b = r.pts[i + 1]; const q = segDist(x, z, a.x, a.z, b.x, b.z);
    if (q.d < maxD && (!best || q.d < best.d)) best = { r, x: a.x + (b.x - a.x) * q.t, z: a.z + (b.z - a.z) * q.t, d: q.d }; }
  return best;
}
/** clearance from every road edge (m), for placing new roads / lots (looks 120 m around) */
function clearOf(x: number, z: number, skip: Set<number>): number { let m = 1e9; for (const key of BUILD.query(x - 120, z - 120, x + 120, z + 120)) { const r = ROADS[Math.floor(key / 65536)], i = key % 65536; if (!r || skip.has(r.id) || i >= r.pts.length - 1) continue; const a = r.pts[i], b = r.pts[i + 1]; m = Math.min(m, segDist(x, z, a.x, a.z, b.x, b.z).d - r.w / 2); } return m; }

// ---- suburban pods (need the collectors to exist): loop + cul-de-sacs + a connector to the nearest road
{ const r = rng(402);
  const podDone: P[] = [];
  for (const c of SUB_PODS) { if (podDone.some((q) => Math.hypot(q.x - c.x, q.z - c.z) < 120)) continue; if (clearOf(c.x, c.z, new Set()) < 52) continue; let sp: P[] | null = null; let R = 0;
    for (const R0 of [56, 46, 38]) { R = R0 + r() * 6; const n = 36; const loop: P[] = []; const ph = r() * 6; for (let k = 0; k < n; k++) { const t = (k / n) * Math.PI * 2; const m = 1 + 0.18 * Math.sin(t * 2 + ph) + 0.08 * Math.sin(t * 3 + ph); loop.push({ x: c.x + Math.cos(t) * R * m * 1.15, z: c.z + Math.sin(t) * R * m * 0.9 }); }
      const cand = chaikin(loop, 2, true); if (cand.some((p) => !inD('suburban', p.x, p.z) || !landOK(p.x, p.z, 24) || inArea(p.x, p.z, ['park', 'beach']))) { DBG.podOut++; continue; }
      if (cand.some((p, i) => i % 4 === 0 && clearOf(p.x, p.z, new Set()) < 14)) { DBG.podClear++; continue; } sp = cand; break; }
    if (!sp) continue; DBG.pods++; podDone.push(c);
    const lr = add([...sp, sp[0]], nextName('suburban', ' Circle'), 'street', { raw: true, loop: true }); if (!lr) continue;
    // connector to the nearest other road
    const near = closestRoad(c.x, c.z, 260, new Set([lr.id])); if (near) { const q = nearestOn(lr, near.x, near.z); const mx = (q.x + near.x) / 2 + (r() - 0.5) * 20, mz = (q.z + near.z) / 2 + (r() - 0.5) * 20; if (landOK(mx, mz, 20)) add([[q.x, q.z], [mx, mz], [near.x, near.z]], nextName('suburban', ' Way'), 'street'); }
    // cul-de-sacs pointing outward (and one inward court)
    const nC = 3 + Math.floor(r() * 2); for (let k = 0; k < nC; k++) { const t = ((k + r() * 0.4) / nC) * Math.PI * 2; const base = sp[Math.floor((t / (Math.PI * 2)) * sp.length) % sp.length]; const dx = base.x - c.x, dz = base.z - c.z, L = Math.hypot(dx, dz) || 1;
      const len = 30 + r() * 20; const bend = (r() - 0.5) * 0.6; const e = { x: base.x + (dx / L) * len * Math.cos(bend) - (dz / L) * len * Math.sin(bend), z: base.z + (dz / L) * len * Math.cos(bend) + (dx / L) * len * Math.sin(bend) };
      const m = { x: (base.x + e.x) / 2 + (dz / L) * 6, z: (base.z + e.z) / 2 - (dx / L) * 6 }; if (!inD('suburban', e.x, e.z) || !landOK(e.x, e.z, 26) || clearOf(e.x, e.z, new Set([lr.id])) < 16) continue;
      add([base, m, e], nextName('suburban', ' Close'), 'lane', { bulb: true }); }
    const inner = { x: c.x + (r() - 0.5) * 10, z: c.z + (r() - 0.5) * 10 }; const b0 = sp[Math.floor(r() * sp.length)]; add([b0, { x: (b0.x + inner.x) / 2, z: (b0.z + inner.z) / 2 }, inner], nextName('suburban', ' Court'), 'lane', { bulb: true });
  }
}
// ---- Luxury Hills tracers: follow the contours, climb gently, end at an estate court
{ const r = rng(502); let hn = 0;
  for (let wave = 0; wave < 3; wave++) for (const t of tracers) { if ((t as any).done) continue; const pts: P[] = []; let x = t.x, z = t.z, h = t.h; const own = new Set<number>(); let ok = true;
    if (clearOf(t.x, t.z, own) < 55) { (t as any).done = true; continue; }
    // start from the nearest road so every hillside road is connected (nearer roads first: later waves start from earlier tracers)
    const st = closestRoad(x, z, [160, 280, 420][wave], own); if (st) (t as any).done = true; if (!st) { DBG.trNoStart++; continue; } const startRoad = st.r.id; DBG.tr++; x = st.x; z = st.z; pts.push({ x, z }); { const dx = t.x - x, dz = t.z - z; h = Math.atan2(dz, dx); }
    for (let L = 0; L < t.len; L += 6) { let bestH = h, bestC = 1e9; const y0 = natY(x, z);
      for (let dh = -0.42; dh <= 0.421; dh += 0.07) { const hh = h + dh; const nx = x + Math.cos(hh) * 6, nz = z + Math.sin(hh) * 6; if (!inD('hills', nx, nz) || !landOK(nx, nz, 40) || inAirportRect(nx, nz, 50)) continue;
        const gr = (natY(nx, nz) - y0) / 6; const cst = Math.abs(gr - t.climb) * 30 + Math.abs(dh) * 1.2 + 0.4 * fbm(nx, nz, 90, 1, 7 + hn); if (cst < bestC) { bestC = cst; bestH = hh; } }
      if (bestC > 1e8) { ok = pts.length > 20; break; } h = bestH; x += Math.cos(h) * 6; z += Math.sin(h) * 6;
      if (L > 30 && clearOf(x, z, L < 140 ? new Set([...own, startRoad]) : own) < 30) { break; } pts.push({ x, z }); }
    if (!ok || pts.length < 18) { DBG.trShort++; continue; } const rd = add(resample(chaikin(pts, 2, false), 5), NAMES.hills[hn++ % NAMES.hills.length], 'lane', { raw: true, bulb: true }); if (rd) own.add(rd.id);
  }
}
// ---- Luxury Hills estate drives: winding branches off every hills road, each ending in a turning circle (mansion courts)
function estates(D: DistrictId, seed: number, names: string[], minLen: number, maxStep: number, clear: number) { const r = rng(seed); let hn = 0; const base = ROADS.filter((q) => { const m = q.pts[q.pts.length >> 1]; return inD(D, m.x, m.z) && !q.minDeck; });
  for (let pass = 0; pass < 2; pass++) for (const par of pass === 0 ? base : ROADS.filter((q) => (q as any).estate)) { cumOf(par); let side = r() < 0.5 ? 1 : -1;
    for (let s0 = 50 + r() * 60; s0 < par.length - 40; s0 += 110 + r() * 70) { side = -side; const p0 = roadPoint0(par, s0); if (!inD(D, p0.x, p0.z) || inAirportRect(p0.x, p0.z, 40)) continue;
      let h = Math.atan2(p0.tz, p0.tx) + side * (Math.PI / 2 + (r() - 0.5) * 0.7); let x = p0.x, z = p0.z; const pts: P[] = [{ x, z }]; const len = 130 + r() * 170; let turn = (r() - 0.5) * 0.12; const skip = new Set([par.id]);
      for (let L = 0; L < len; L += 6) { turn = clamp(turn + (r() - 0.5) * 0.05, -0.1, 0.1); h += turn; const nx = x + Math.cos(h) * 6, nz = z + Math.sin(h) * 6;
        const why = !inD(D, nx, nz) ? 'd' : !landOK(nx, nz, 30) ? 'l' : inAirportRect(nx, nz, 45) ? 'a' : inArea(nx, nz, ['golf', 'forest', 'park', 'beach', 'marina', 'reserved'], 0) ? 'p' : Math.abs(natY(nx, nz) - natY(x, z)) > maxStep ? 's' : L > 24 && clearOf(nx, nz, skip) < clear ? 'c' : '';
        if (why) { (DBG as any)['x' + why] = ((DBG as any)['x' + why] ?? 0) + 1; break; } x = nx; z = nz; pts.push({ x, z }); }
      if (pts.length < minLen) continue; const rd = add(resample(chaikin(pts, 2, false), 5), names[(hn++ + 7) % names.length].replace(/ (Road|Drive|Way|Lane)$/, '') + ' Court', 'lane', { raw: true, bulb: true }); if (rd) { (rd as any).estate = pass === 0; DBG.estate++; } } } }
estates('hills', 503, NAMES.hills, 14, 1.5, 32); estates('island', 504, NAMES.island, 10, 1.4, 30);

// ================================================================ finalise: snap T-ends, profiles, junctions, heights, district
for (const r of ROADS) cumOf(r);
// T-joins: a road end close to another road is joined onto it (trim/extend)
for (const r of ROADS) { if (r.loop) continue; for (const atEnd of [false, true]) { if (atEnd && r.bulb) continue; const p = atEnd ? r.pts[r.pts.length - 1] : r.pts[0]; const q = closestRoad(p.x, p.z, 26, new Set([r.id])); if (q && q.d > 0.5) trimToward(r, atEnd, q.x, q.z); } cumOf(r); }
for (const r of ROADS) profile(r);
// a local road never bridges more than 70 m of water (river crossings are ~30-45 m): split it there instead
for (let k = 0; k < ROADS.length; k++) { const r = ROADS[k]; if (r.kind === 'highway' || r.loop || r.minDeck || r.smallBridge || r.tunnelOK) continue; let i = 0; // AYE-157: never split the tunnel road
  while (i < r.pts.length) { if (r.deck[i] !== DECK_BRIDGE) { i++; continue; } let j = i; while (j < r.pts.length && r.deck[j] === DECK_BRIDGE) j++;
    if ((j - i) * 5 > 165) { const tail = r.pts.slice(j + 2); r.pts = r.pts.slice(0, Math.max(0, i - 2)); if (tail.length > 8) { const nr: Road = { ...r, id: ROADS.length, pts: tail, bulb: r.bulb }; r.bulb = true; ROADS.push(nr); cumOf(nr); profile(nr); } cumOf(r); if (r.pts.length > 4) profile(r); break; }
    i = j; } }
for (let k = ROADS.length - 1; k >= 0; k--) if (ROADS[k].pts.length < 6) ROADS.splice(k, 1);
ROADS.forEach((r, i) => { r.id = i; });
function buildJunctions() {
{ const found: { x: number; z: number; a: number; sa: number; ia: number; b: number; sb: number; ib: number }[] = [];
  for (const r of ROADS) for (let i = 0; i < r.pts.length - 1; i++) { const a = r.pts[i], b = r.pts[i + 1];
    for (const key of SEG.query(Math.min(a.x, b.x), Math.min(a.z, b.z), Math.max(a.x, b.x), Math.max(a.z, b.z))) { const o = ROADS[Math.floor(key / 65536)], j = key % 65536; if (o.id < r.id || (o.id === r.id && Math.abs(j - i) < 3)) continue; if (o.id === r.id && r.loop && Math.abs(j - i) > r.pts.length - 4) continue;
      const c = o.pts[j], d = o.pts[j + 1]; const x = segX(a, b, c, d); if (!x) continue; const sa = r.cum[i] + x.t * (r.cum[i + 1] - r.cum[i]), sb = o.cum[j] + x.u * (o.cum[j + 1] - o.cum[j]);
      if (Math.abs(yAt(r, sa) - yAt(o, sb)) > 4.5 || deckAtS(r, sa) >= DECK_ELEVATED || deckAtS(o, sb) >= DECK_ELEVATED) continue; // grade separated
      found.push({ x: a.x + (b.x - a.x) * x.t, z: a.z + (b.z - a.z) * x.t, a: r.id, sa, ia: i, b: o.id, sb, ib: j }); } }
  // end-on-road joins (after trimming the end touches the other road: segX catches most; add the rest)
  for (const r of ROADS) { if (r.loop) continue; for (const atEnd of [false, true]) { const p = atEnd ? r.pts[r.pts.length - 1] : r.pts[0]; for (const key of SEG.query(p.x - 3, p.z - 3, p.x + 3, p.z + 3)) { const o = ROADS[Math.floor(key / 65536)]; if (o.id === r.id) continue; const q = nearestOn(o, p.x, p.z); if (q.d < 1.5 && !found.some((f) => Math.hypot(f.x - p.x, f.z - p.z) < 6)) found.push({ x: q.x, z: q.z, a: r.id, sa: atEnd ? r.length : 0, ia: atEnd ? r.pts.length - 2 : 0, b: o.id, sb: q.s, ib: q.i }); } } }
  for (const f of found) { let J = JUNCTIONS.find((q) => Math.hypot(q.x - f.x, q.z - f.z) < 9); if (!J) { J = { id: JUNCTIONS.length, x: f.x, z: f.z, y: 0, roads: [], signal: false }; JUNCTIONS.push(J); }
    if (!J.roads.some((m) => m.road === f.a && Math.abs(m.s - f.sa) < 8)) J.roads.push({ road: f.a, s: f.sa, i: f.ia }); if (!J.roads.some((m) => m.road === f.b && Math.abs(m.s - f.sb) < 8)) J.roads.push({ road: f.b, s: f.sb, i: f.ib }); }
  // junction heights: the higher-class road wins, the others blend into it over 30 m
  for (const J of JUNCTIONS) { let top = J.roads[0]; for (const m of J.roads) if (KIND[ROADS[m.road].kind].rank > KIND[ROADS[top.road].kind].rank) top = m; J.y = yAt(ROADS[top.road], top.s);
    J.signal = J.roads.length >= 2 && J.roads.filter((m) => KIND[ROADS[m.road].kind].rank >= 2).length >= 2 && ROADS[top.road].kind !== 'highway';
    for (const m of J.roads) { if (m === top) continue; const r = ROADS[m.road];
      /* AYE-157: a hillside lane that ends on the tunnel road inside the bore is grade-separated (it passes over the tunnel on the ridge).
       * Blending it down to the tunnel floor carved shafts through the tunnel roof and made 200% drops. */
      if (deckAtS(ROADS[top.road], top.s) === DECK_TUNNEL && Math.abs(yAt(r, m.s) - J.y) > 4.5) continue;
      for (let i = 0; i < r.pts.length; i++) { const d = Math.abs(r.cum[i] - m.s); if (d < 30) { const k = 1 - sm(4, 30, d); r.ys[i] = r.ys[i] * (1 - k) + J.y * k; if (r.deck[i] === DECK_BRIDGE) r.ys[i] = Math.max(r.ys[i], WATER_Y + (r.minDeck ?? 7.4)); } } } }
}
}
for (const r of ROADS) { let best: DistrictId = r.district; const cnt: Record<string, number> = {}; for (let i = 0; i < r.pts.length; i += 4) { const d = districtOf(r.pts[i].x, r.pts[i].z); cnt[d] = (cnt[d] ?? 0) + 1; } let m = -1; for (const [k, v] of Object.entries(cnt)) if (v > m) { m = v; best = k as DistrictId; } r.district = best; }
void coastHwy; void xway;

// ================================================================ graph (GPS + traffic): nodes at junctions and road ends, edges along roads
export interface GNode { id: number; x: number; z: number; adj: { to: number; w: number; edge: number }[] }
export interface GEdge { id: number; road: number; s0: number; s1: number; a: number; b: number; len: number }
export const NODES: GNode[] = []; export const EDGES: GEdge[] = [];
function buildGraph() {
{ const nodeAt = (x: number, z: number) => { for (const n of NODES) if (Math.abs(n.x - x) < 2 && Math.abs(n.z - z) < 2) return n.id; NODES.push({ id: NODES.length, x, z, adj: [] }); return NODES.length - 1; };
  const jNode = new Map<number, number>(); for (const J of JUNCTIONS) { jNode.set(J.id, NODES.length); NODES.push({ id: NODES.length, x: J.x, z: J.z, adj: [] }); }
  for (const r of ROADS) { const stops: { s: number; n: number }[] = []; for (const J of JUNCTIONS) for (const m of J.roads) if (m.road === r.id) stops.push({ s: m.s, n: jNode.get(J.id)! });
    if (!r.loop) { if (!stops.some((q) => q.s < 6)) stops.push({ s: 0, n: nodeAt(r.pts[0].x, r.pts[0].z) }); if (!stops.some((q) => q.s > r.length - 6)) stops.push({ s: r.length, n: nodeAt(r.pts[r.pts.length - 1].x, r.pts[r.pts.length - 1].z) }); }
    stops.sort((p, q) => p.s - q.s); const link = (a: { s: number; n: number }, b: { s: number; n: number }, len: number) => { if (a.n === b.n && len < 1) return; const e: GEdge = { id: EDGES.length, road: r.id, s0: a.s, s1: b.s, a: a.n, b: b.n, len }; EDGES.push(e); NODES[a.n].adj.push({ to: b.n, w: len, edge: e.id }); NODES[b.n].adj.push({ to: a.n, w: len, edge: e.id }); };
    for (let k = 1; k < stops.length; k++) link(stops[k - 1], stops[k], stops[k].s - stops[k - 1].s);
    if (r.loop && stops.length >= 2) link(stops[stops.length - 1], stops[0], r.length - stops[stops.length - 1].s + stops[0].s); }
}
}
// t1183u: Prevent cul-de-sac discs from overlapping nearby arterials (e.g. Heights Parkway)
// and trim awkward short dead-end stubs jutting out onto grass past junctions.
{
  for (const r of ROADS) {
    if (r.loop || r.minDeck || r.smallBridge || r.name === 'Airport Road' || r.name === 'Fort Price Causeway') continue;
    if (r.bulb && r.pts.length >= 2) {
      const e = r.pts[r.pts.length - 1];
      const bulbR = Math.max(9, r.w * 1.25);
      const near = closestRoad(e.x, e.z, bulbR + 14, new Set([r.id]));
      if (near) {
        // Connect cleanly as a T-junction onto the nearby road instead of dropping a black disc across it
        r.bulb = false;
        trimToward(r, true, near.x, near.z);
        cumOf(r);
        profile(r);
      }
    }
  }
}
indexSegments(); buildJunctions();
{
  let trimmedAny = false;
  for (const r of ROADS) {
    if (r.loop || r.kind === 'highway' || r.minDeck || r.smallBridge || r.name === 'Airport Road' || r.name === 'Fort Price Causeway') continue;
    const js = JUNCTIONS.flatMap((J) => J.roads.filter((m) => m.road === r.id).map((m) => m.s)).sort((a, b) => a - b);
    if (!js.length) continue;
    // Trim short awkward dead-end stub BEFORE first junction (< 58m)
    const firstS = js[0];
    if (firstS > 3 && firstS < 58) {
      const keepIdx = r.cum.findIndex((c) => c >= firstS - 0.5);
      if (keepIdx > 0 && r.pts.length - keepIdx >= 5) {
        r.pts = r.pts.slice(keepIdx);
        cumOf(r); profile(r); trimmedAny = true;
      }
    }
    // Recompute junctions along remaining length for end stub
    const js2 = JUNCTIONS.flatMap((J) => J.roads.filter((m) => m.road === r.id).map((m) => m.s)).sort((a, b) => a - b);
    const lastS = js2[js2.length - 1] ?? 0;
    const tailLen = r.length - lastS;
    if (!r.bulb && tailLen > 3 && tailLen < 58) {
      let cutIdx = r.cum.findIndex((c) => c >= lastS + 0.5);
      if (cutIdx < 0) cutIdx = r.pts.length - 1;
      if (cutIdx >= 5 && cutIdx < r.pts.length - 1) {
        r.pts = r.pts.slice(0, cutIdx + 1);
        cumOf(r); profile(r); trimmedAny = true;
      }
    } else if (!r.bulb && tailLen >= 58 && (r.kind === 'street' || r.kind === 'lane')) {
      const e = r.pts[r.pts.length - 1];
      const bulbR = Math.max(9, r.w * 1.25);
      if (!closestRoad(e.x, e.z, bulbR + 14, new Set([r.id]))) {
        r.bulb = true;
      }
    }
  }
  if (trimmedAny) {
    JUNCTIONS.length = 0; SEG.clear(); indexSegments(); buildJunctions();
  }
}

// AYE-157: hillside lanes used to end on the Ridge Tunnel Road inside the bore. Restoring them to the ridge left them ending
// 35-50 m above the tunnel (a cliff at the lane end, and the lane end's surface dropped to the tunnel floor). Trim those ends
// back onto the ridge, link them with a ridge road north of the tunnel, carry Laurel Canyon across above the bore to Hawk Hill,
// and run a winding descent from the end of Hawk Hill down to Union Lane 4 so every hillside lane reaches the network gently.
function connectRidgeLanes() {
  const tunnel = ROADS.find((r) => r.tunnelOK); if (!tunnel) return;
  const trimStart = (name: string, dist: number) => {
    const r = ROADS.find((q) => q.name === name); if (!r) return null;
    let i = 0; while (i < r.cum.length - 2 && r.cum[i] < dist) i++;
    r.pts = r.pts.slice(i); cumOf(r); return r;
  };
  const lanes = ['Crown Ridge', 'Mirador Court', 'Golden Oak Lane', 'Laurel Canyon'];
  for (const n of lanes) trimStart(n, 46);
  trimStart('Hawk Hill', 40);
  const mk = (name: string, ctrl: [number, number][]) => {
    const pts = resample(chaikin(ctrl.map(([x, z]) => ({ x, z })), 2, false), 5);
    const r: Road = { id: ROADS.length, name, kind: 'lane', w: KIND.lane.w, walk: KIND.lane.walk, district: 'hills', pts, cum: [], ys: [], deck: [], length: 0 };
    ROADS.push(r); cumOf(r); profile(r); return r;
  };
  const startOf = (name: string): [number, number] | null => { const r = ROADS.find((q) => q.name === name); return r ? [r.pts[0].x, r.pts[0].z] : null; };
  const endOf = (name: string): [number, number] | null => { const r = ROADS.find((q) => q.name === name); return r ? [r.pts[r.pts.length - 1].x, r.pts[r.pts.length - 1].z] : null; };
  const cr = startOf('Crown Ridge'), mi = startOf('Mirador Court'), go = startOf('Golden Oak Lane'), la = startOf('Laurel Canyon'), hk = startOf('Hawk Hill'), he = endOf('Hawk Hill');
  if (!cr || !mi || !go || !la || !hk || !he) return;
  mk('Ridge Crest Road', [cr, [-1060, -380], [-1105, -400], [-1150, -410], [-1204, -400], go, [-1230, -375], [-1255, -385], [-1270, -400], [-1280, -425], [-1286, -418], [-1295, -400], [-1305, -380], la]);
  mk('Laurel Hawk Crossing', [la, [-1310, -350], [-1300, -330], [-1285, -315], [-1265, -305], hk]);
  // snap the descent end onto Union Lane 4
  const ul = ROADS.find((q) => q.name === 'Union Lane 4');
  let goal: [number, number] = [-1000, 246];
  if (ul) { let bd = 1e9; for (const p of ul.pts) { const d = Math.hypot(p.x + 1000, p.z - 246); if (d < bd) { bd = d; goal = [p.x, p.z]; } } }
  mk('Hawk Hill Descent', [he, [-1132, -198], [-1138, -162], [-1150, -126], [-1162, -90], [-1174, -54], [-1174, -18], [-1162, 18], [-1150, 42], [-1126, 66], [-1102, 90], [-1078, 114], [-1054, 126], [-1040, 138], [-1032, 152], [-1022, 168], [-1012, 186], [-1006, 206], [-1004, 226], goal]);
  for (const n of [...lanes, 'Hawk Hill']) { const r = ROADS.find((q) => q.name === n); if (r) profile(r); }
  JUNCTIONS.length = 0; SEG.clear(); indexSegments(); buildJunctions();
}
connectRidgeLanes();
buildGraph();
gradeAllRoads();
// drop roads that ended up cut off from the network (every road must connect)
{ const comp = new Int32Array(NODES.length).fill(-1); let c = 0, best = 0, bestN = 0; for (let i = 0; i < NODES.length; i++) { if (comp[i] >= 0) continue; let n = 0; const st = [i]; comp[i] = c; while (st.length) { const u = st.pop()!; n++; for (const e of NODES[u].adj) if (comp[e.to] < 0) { comp[e.to] = c; st.push(e.to); } } if (n > bestN) { bestN = n; best = c; } c++; }
  const keep = new Set<number>(); for (const e of EDGES) if (comp[e.a] === best) keep.add(e.road);
  if (keep.size < ROADS.length) { for (let k = ROADS.length - 1; k >= 0; k--) if (!keep.has(ROADS[k].id)) ROADS.splice(k, 1); ROADS.forEach((r, i) => { r.id = i; }); for (const r of ROADS) profile(r);
    JUNCTIONS.length = 0; NODES.length = 0; EDGES.length = 0; SEG.clear(); indexSegments(); buildJunctions(); buildGraph(); gradeAllRoads(); } }
finishRoadGrades();

/**
 * AYE-157: realistic grades everywhere. Junction blending (30 m) and bridge ramps left vertical cliffs where a road met a much
 * lower / higher road. Re-grade every road so |grade| stays within the limit for its class, with smooth vertical curves, while
 * keeping junction heights shared and bridge decks above the river clearance.
 */
export function GRADE_LIMIT(r: Road) { return (r.kind === 'highway' || r.kind === 'avenue' ? 0.08 : 0.12); }
function gradeAllRoads() {
  // junction anchors per road: sample index -> junction height
  const anchors = new Map<number, Map<number, number>>();
  for (const J of JUNCTIONS) for (const m of J.roads) {
    const r = ROADS[m.road]; if (!r) continue;
    let bi = 0, bd = 1e9; for (let i = 0; i < r.cum.length; i++) { const d = Math.abs(r.cum[i] - m.s); if (d < bd) { bd = d; bi = i; } }
    // grade separated joins onto a tunnel bore are not anchors
    if (!anchors.has(r.id)) anchors.set(r.id, new Map());
    anchors.get(r.id)!.set(bi, r.ys[bi]);
  }
  for (const r of ROADS) {
    const n = r.ys.length; if (n < 3) continue;
    const g = GRADE_LIMIT(r);
    const fixed = new Map<number, number>(); void anchors;
    const y = r.ys.slice();
    const ds = (i: number) => Math.max(0.5, r.cum[i] - r.cum[i - 1]);
    // lower / raise free samples so the slope between neighbours respects the limit; anchors keep their height
    for (let pass = 0; pass < 60; pass++) {
      let changed = 0;
      for (let i = 1; i < n; i++) { const lim = g * ds(i); if (y[i] > y[i - 1] + lim) { if (!fixed.has(i)) { y[i] = y[i - 1] + lim; changed++; } else if (!fixed.has(i - 1)) { y[i - 1] = y[i] - lim; changed++; } } else if (y[i] < y[i - 1] - lim) { if (!fixed.has(i)) { y[i] = y[i - 1] - lim; changed++; } else if (!fixed.has(i - 1)) { y[i - 1] = y[i] + lim; changed++; } } }
      for (let i = n - 2; i >= 0; i--) { const lim = g * ds(i + 1); if (y[i] > y[i + 1] + lim) { if (!fixed.has(i)) { y[i] = y[i + 1] + lim; changed++; } else if (!fixed.has(i + 1)) { y[i + 1] = y[i] - lim; changed++; } } else if (y[i] < y[i + 1] - lim) { if (!fixed.has(i)) { y[i] = y[i + 1] - lim; changed++; } else if (!fixed.has(i + 1)) { y[i + 1] = y[i] + lim; changed++; } } }
      if (!changed) break;
    }
    // smooth vertical curves (never move anchors, never push a bridge deck under its clearance)
    for (let pass = 0; pass < 8; pass++) {
      const o = y.slice();
      for (let i = 0; i < n; i++) {
        if (fixed.has(i)) continue;
        const a = r.loop ? (i - 1 + n) % n : Math.max(0, i - 1), b = r.loop ? (i + 1) % n : Math.min(n - 1, i + 1);
        let v = o[i] * 0.5 + (o[a] + o[b]) * 0.25;
        if (r.deck[i] === DECK_BRIDGE) v = Math.max(v, Math.min(o[i], WATER_Y + (r.minDeck ?? 7.4)));
        y[i] = v;
      }
    }
    // re-apply the grade limit lightly after smoothing
    for (let pass = 0; pass < 20; pass++) {
      let changed = 0;
      for (let i = 1; i < n; i++) { const lim = g * ds(i) * 1.001; if (y[i] > y[i - 1] + lim && !fixed.has(i)) { y[i] = y[i - 1] + lim; changed++; } else if (y[i] < y[i - 1] - lim && !fixed.has(i)) { y[i] = y[i - 1] - lim; changed++; } }
      for (let i = n - 2; i >= 0; i--) { const lim = g * ds(i + 1) * 1.001; if (y[i] > y[i + 1] + lim && !fixed.has(i)) { y[i] = y[i + 1] + lim; changed++; } else if (y[i] < y[i + 1] - lim && !fixed.has(i)) { y[i] = y[i + 1] - lim; changed++; } }
      if (!changed) break;
    }
    for (let i = 0; i < n; i++) r.ys[i] = y[i];
  }
  // reconcile junctions: pull each lower-class road to the junction height over a distance long enough for its grade limit
  for (let iter = 0; iter < 4; iter++) {
    for (const J of JUNCTIONS) {
      let top = J.roads[0]; for (const m of J.roads) if (KIND[ROADS[m.road].kind].rank > KIND[ROADS[top.road].kind].rank) top = m;
      const rt = ROADS[top.road]; if (!rt) continue;
      const ty = yAt(rt, top.s);
      for (const m of J.roads) {
        if (m === top) continue; const r = ROADS[m.road]; if (!r) continue;
        const y0 = yAt(r, m.s); const dy = ty - y0; if (Math.abs(dy) < 0.05) continue;
        if (deckAtS(rt, top.s) === DECK_TUNNEL && Math.abs(dy) > 4.5) continue; // grade separated over/under the bore
        const g = GRADE_LIMIT(r);
        const L = Math.max(30, (1.5 * Math.abs(dy)) / (g * 0.92));
        const n = r.pts.length;
        for (let i = 0; i < n; i++) {
          const d = Math.abs(r.cum[i] - m.s); if (d >= L) continue;
          const k = 0.5 * (1 + Math.cos(Math.PI * (d / L)));
          let v = r.ys[i] + dy * k;
          if (r.deck[i] === DECK_BRIDGE) v = Math.max(v, WATER_Y + (r.minDeck ?? 7.4));
          r.ys[i] = v;
        }
      }
    }
    // re-limit grades, keeping junction points (they now agree)
    for (const r of ROADS) {
      const n = r.ys.length; if (n < 3) continue; const g = GRADE_LIMIT(r);
      const ds = (i: number) => Math.max(0.5, r.cum[i] - r.cum[i - 1]);
      for (let pass = 0; pass < 30; pass++) { let changed = 0;
        for (let i = 1; i < n; i++) { const lim = g * ds(i); if (r.ys[i] > r.ys[i - 1] + lim) { r.ys[i] = r.ys[i - 1] + lim; changed++; } else if (r.ys[i] < r.ys[i - 1] - lim) { r.ys[i] = r.ys[i - 1] - lim; changed++; } }
        for (let i = n - 2; i >= 0; i--) { const lim = g * ds(i + 1); if (r.ys[i] > r.ys[i + 1] + lim) { r.ys[i] = r.ys[i + 1] + lim; changed++; } else if (r.ys[i] < r.ys[i + 1] - lim) { r.ys[i] = r.ys[i + 1] - lim; changed++; } }
        if (!changed) break; }
    }
  }
  for (const r of ROADS) {
    const n = r.ys.length;
    // decks: a span lifted well above the ground becomes a bridge deck (viaduct) so the ground is not carved up to it
    if (!r.tunnelOK) for (let i = 0; i < n; i++) { if (r.deck[i] === DECK_NONE && r.ys[i] - natY(r.pts[i].x, r.pts[i].z) > 3.0 && riverK(r.pts[i].x, r.pts[i].z) > 0.05) r.deck[i] = DECK_BRIDGE; }
  }
  restoreRidgeLanes();
  encloseTunnelCuts();
  smoothVerticalCurves();
  settleJunctions();
  smoothAwayFromJoins();
}



/** AYE-157: round vertical kinks (crest / sag) without pushing grades past the class limit. */
function smoothVerticalCurves() {
  for (const r of ROADS) {
    const n = r.ys.length; if (n < 5) continue;
    const g = GRADE_LIMIT(r);
    for (let pass = 0; pass < 10; pass++) {
      const o = r.ys.slice();
      for (let i = 0; i < n; i++) {
        if (!r.loop && (i === 0 || i === n - 1)) continue;
        const a = r.loop ? (i - 1 + n) % n : i - 1, b = r.loop ? (i + 1) % n : i + 1;
        let v = o[i] * 0.5 + (o[a] + o[b]) * 0.25;
        if (r.deck[i] === DECK_BRIDGE) v = Math.max(v, WATER_Y + (r.minDeck ?? 7.4));
        r.ys[i] = v;
      }
    }
    const ds = (i: number) => Math.max(0.5, r.cum[i] - r.cum[i - 1]);
    for (let pass = 0; pass < 12; pass++) {
      let ch = 0;
      for (let i = 1; i < n; i++) { const lim = g * ds(i); if (r.ys[i] > r.ys[i - 1] + lim) { r.ys[i] = r.ys[i - 1] + lim; ch++; } else if (r.ys[i] < r.ys[i - 1] - lim) { r.ys[i] = r.ys[i - 1] - lim; ch++; } }
      for (let i = n - 2; i >= 0; i--) { const lim = g * ds(i + 1); if (r.ys[i] > r.ys[i + 1] + lim) { r.ys[i] = r.ys[i + 1] + lim; ch++; } else if (r.ys[i] < r.ys[i + 1] - lim) { r.ys[i] = r.ys[i + 1] - lim; ch++; } }
      if (!ch) break;
    }
  }
}

function maxGradeOf(r: Road) {
  let m = 0;
  for (let i = 1; i < r.ys.length; i++) { const ds = r.cum[i] - r.cum[i - 1]; if (ds < 0.2) continue; m = Math.max(m, Math.abs(r.ys[i] - r.ys[i - 1]) / ds); }
  return m;
}
function shiftJoin(r: Road, s: number, target: number) {
  const g = GRADE_LIMIT(r) * 0.995;
  const n = r.ys.length;
  let bi = 0, bd = 1e9;
  for (let i = 0; i < n; i++) { const d = Math.abs(r.cum[i] - s); if (d < bd) { bd = d; bi = i; } }
  const saved = r.ys.slice();
  const dy = target - r.ys[bi];
  r.ys[bi] = target;
  for (let i = bi + 1; i < n; i++) {
    const lim = g * Math.max(0.5, r.cum[i] - r.cum[i - 1]);
    if (r.ys[i] > r.ys[i - 1] + lim) r.ys[i] = r.ys[i - 1] + lim;
    else if (r.ys[i] < r.ys[i - 1] - lim) r.ys[i] = r.ys[i - 1] - lim;
    else break;
  }
  for (let i = bi - 1; i >= 0; i--) {
    const lim = g * Math.max(0.5, r.cum[i + 1] - r.cum[i]);
    if (r.ys[i] > r.ys[i + 1] + lim) r.ys[i] = r.ys[i + 1] + lim;
    else if (r.ys[i] < r.ys[i + 1] - lim) r.ys[i] = r.ys[i + 1] - lim;
    else break;
  }
  for (let i = 0; i < n; i++) if (r.deck[i] === DECK_BRIDGE && r.ys[i] < WATER_Y + (r.minDeck ?? 7.4) - 0.05) { for (let k = 0; k < n; k++) r.ys[k] = saved[k]; return false; }
  if (maxGradeOf(r) > GRADE_LIMIT(r) + 0.004) { for (let k = 0; k < n; k++) r.ys[k] = saved[k]; return false; }
  void dy;
  return true;
}
function settleJunctions() {
  for (let iter = 0; iter < 4; iter++) {
    for (const J of JUNCTIONS) {
      const ms = J.roads.filter((m) => ROADS[m.road]);
      if (ms.length < 2) continue;
      if (ms.some((m) => deckAtS(ROADS[m.road], m.s) === DECK_TUNNEL)) continue;
      const ys = ms.map((m) => roadPoint(ROADS[m.road], m.s).y);
      const gap = Math.max(...ys) - Math.min(...ys);
      if (gap < 0.15 || gap > 8) continue;
      let top = ms[0];
      for (const m of ms) if (KIND[ROADS[m.road].kind].rank > KIND[ROADS[top.road].kind].rank) top = m;
      const ty = roadPoint(ROADS[top.road], top.s).y;
      for (const m of ms) {
        if (m === top) continue;
        const r = ROADS[m.road];
        const y0 = roadPoint(r, m.s).y;
        if (Math.abs(ty - y0) < 0.15) continue;
        if (shiftJoin(r, m.s, ty)) continue;
        // lower-class road cannot absorb it: move the higher-class road to this road instead
        shiftJoin(ROADS[top.road], top.s, y0);
      }
    }
  }
}

function smoothAwayFromJoins() {
  const pins = new Map<number, number[]>();
  for (const J of JUNCTIONS) for (const m of J.roads) {
    const r = ROADS[m.road]; if (!r) continue;
    const ys = J.roads.filter((q) => ROADS[q.road]).map((q) => roadPoint(ROADS[q.road], q.s).y);
    if (ys.length < 2 || Math.max(...ys) - Math.min(...ys) > 1.2) continue;
    if (!pins.has(r.id)) pins.set(r.id, []);
    pins.get(r.id)!.push(m.s);
  }
  for (const r of ROADS) {
    const n = r.ys.length; if (n < 5) continue;
    const near = pins.get(r.id) ?? [];
    const g = GRADE_LIMIT(r);
    for (let pass = 0; pass < 8; pass++) {
      const o = r.ys.slice();
      for (let i = 1; i < n - 1; i++) {
        if (near.some((s) => Math.abs(r.cum[i] - s) < 0.6)) continue;
        let v = o[i] * 0.5 + (o[i - 1] + o[i + 1]) * 0.25;
        if (r.deck[i] === DECK_BRIDGE) v = Math.max(v, WATER_Y + (r.minDeck ?? 7.4));
        r.ys[i] = v;
      }
    }
    const ds = (i: number) => Math.max(0.5, r.cum[i] - r.cum[i - 1]);
    for (let pass = 0; pass < 8; pass++) {
      let ch = 0;
      for (let i = 1; i < n; i++) { const lim = g * ds(i) * 1.002; if (r.ys[i] > r.ys[i - 1] + lim) { r.ys[i] = r.ys[i - 1] + lim; ch++; } else if (r.ys[i] < r.ys[i - 1] - lim) { r.ys[i] = r.ys[i - 1] - lim; ch++; } }
      for (let i = n - 2; i >= 0; i--) { const lim = g * ds(i + 1) * 1.002; if (r.ys[i] > r.ys[i + 1] + lim) { r.ys[i] = r.ys[i + 1] + lim; ch++; } else if (r.ys[i] < r.ys[i + 1] - lim) { r.ys[i] = r.ys[i + 1] - lim; ch++; } }
      if (!ch) break;
    }
  }
}
/** AYE-157: hillside lanes that end on the Ridge Tunnel road were blended down into the cutting (30+ m trenches).
 * Put them back on the ridge so they pass over the tunnel instead of dropping into it. */
function restoreRidgeLanes() {
  const tunnel = ROADS.find((r) => r.tunnelOK);
  if (!tunnel) return;
  const joins = new Set<number>();
  for (const J of JUNCTIONS) {
    if (!J.roads.some((m) => m.road === tunnel.id)) continue;
    for (const m of J.roads) if (m.road !== tunnel.id) joins.add(m.road);
  }
  for (const id of joins) {
    const r = ROADS[id]; if (!r || r.tunnelOK) continue;
    let worst = 0;
    for (let i = 0; i < r.pts.length; i++) { if (r.deck[i] !== DECK_NONE) continue; worst = Math.max(worst, natY(r.pts[i].x, r.pts[i].z) - r.ys[i]); }
    if (worst < 8) continue;
    const n = r.ys.length; const g = GRADE_LIMIT(r);
    const y = r.pts.map((p) => natY(p.x, p.z));
    for (let pass = 0; pass < 4; pass++) { const o = y.slice(); for (let i = 1; i < n - 1; i++) y[i] = o[i] * 0.5 + (o[i - 1] + o[i + 1]) * 0.25; }
    const ds = (i: number) => Math.max(0.5, r.cum[i] - r.cum[i - 1]);
    for (let pass = 0; pass < 40; pass++) { let ch = 0;
      for (let i = 1; i < n; i++) { const lim = g * ds(i); if (y[i] > y[i - 1] + lim) { y[i] = y[i - 1] + lim; ch++; } else if (y[i] < y[i - 1] - lim) { y[i] = y[i - 1] - lim; ch++; } }
      for (let i = n - 2; i >= 0; i--) { const lim = g * ds(i + 1); if (y[i] > y[i + 1] + lim) { y[i] = y[i + 1] + lim; ch++; } else if (y[i] < y[i + 1] - lim) { y[i] = y[i + 1] - lim; ch++; } }
      if (!ch) break; }
    for (let i = 0; i < n; i++) r.ys[i] = y[i];
  }
}
/** AYE-157: where the tunnel road runs well below the hillside outside the bore, the ground carve opened a deep cutting
 * that broke into the tunnel roof. Keep that stretch enclosed as tunnel until the cover is thin. */
function encloseTunnelCuts() {
  for (const r of ROADS) {
    if (!r.tunnelOK) continue;
    const n = r.pts.length;
    for (let i = 0; i < n; i++) {
      if (r.deck[i] !== DECK_NONE) continue;
      const nat = natY(r.pts[i].x, r.pts[i].z);
      if (nat - r.ys[i] > 7 && nat > WATER_Y + 2.5 && riverK(r.pts[i].x, r.pts[i].z) < 0.25) r.deck[i] = DECK_TUNNEL;
    }
    const t0 = r.deck.indexOf(DECK_TUNNEL), t1 = r.deck.lastIndexOf(DECK_TUNNEL);
    if (t0 >= 0) for (let i = t0; i <= t1; i++) if (r.deck[i] !== DECK_ELEVATED && r.deck[i] !== DECK_BRIDGE) r.deck[i] = DECK_TUNNEL;
    // end the bore where the hillside no longer covers the lining, so the portal sits in the slope instead of a box standing in the open
    if (t0 >= 0) {
      let a = t0, b = t1;
      while (a < b && natY(r.pts[a].x, r.pts[a].z) < r.ys[a] + 6.6) a++;
      while (b > a && natY(r.pts[b].x, r.pts[b].z) < r.ys[b] + 6.6) b--;
      for (let i = t0; i < a; i++) if (r.deck[i] === DECK_TUNNEL) r.deck[i] = DECK_NONE;
      for (let i = b + 1; i <= t1; i++) if (r.deck[i] === DECK_TUNNEL) r.deck[i] = DECK_NONE;
    }
  }
}
/** point + tangent + surface y at arc length s along road r */
export function roadPoint(r: Road, s: number): { x: number; z: number; y: number; tx: number; tz: number; deck: number } {
  if (r.loop) s = ((s % r.length) + r.length) % r.length; s = clamp(s, 0, r.length); let lo = 0, hi = r.cum.length - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (r.cum[m] <= s) lo = m; else hi = m; }
  const a = r.pts[lo], b = r.pts[hi]; const L = (r.cum[hi] - r.cum[lo]) || 1; const t = clamp((s - r.cum[lo]) / L, 0, 1);
  return { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t, y: r.ys[lo] + (r.ys[hi] - r.ys[lo]) * t, tx: (b.x - a.x) / L, tz: (b.z - a.z) / L, deck: Math.max(r.deck[lo], r.deck[hi]) };
}

/** AYE-157: final pass — close junction height gaps with linear ramps, then round vertical kinks. */
function nearestIdx(r: Road, s: number) { let bi = 0, bd = 1e9; for (let i = 0; i < r.cum.length; i++) { const d = Math.abs(r.cum[i] - s); if (d < bd) { bd = d; bi = i; } } return bi; }
function bridgeFloor(r: Road, i: number) {
  if (r.deck[i] !== DECK_BRIDGE) return -1e9;
  const terr = natY(r.pts[i].x, r.pts[i].z);
  // over water keep the designed clearance; on land the approach may come down to the ground
  if (terr < WATER_Y + 0.4) return WATER_Y + Math.min(r.minDeck ?? 7.4, 6.4);
  return Math.min(WATER_Y + (r.minDeck ?? 7.4), terr + 0.05);
}
function rampJoin(r: Road, s: number, target: number) {
  const n = r.ys.length; const bi = nearestIdx(r, s);
  const dy = target - r.ys[bi]; if (Math.abs(dy) < 0.02) return true;
  const g = GRADE_LIMIT(r);
  const saved = r.ys.slice();
  const base = Math.max(36, Math.abs(dy) / (g * 0.45));
  for (const L of [base, base * 1.6, base * 2.4, base * 3.5, Math.max(base * 5, r.length)]) {
    for (let i = 0; i < n; i++) {
      const d = Math.abs(r.cum[i] - r.cum[bi]);
      r.ys[i] = saved[i] + (d >= L ? 0 : dy * (1 - d / L));
      const fl = bridgeFloor(r, i);
      if (r.ys[i] < fl) r.ys[i] = fl;
    }
    if (maxGradeOf(r) <= g + 0.002) return true;
  }
  for (let k = 0; k < n; k++) r.ys[k] = saved[k];
  return false;
}
function junctionMembers(J: Junction) { return J.roads.filter((m) => ROADS[m.road]); }
function isOverpass(ms: { road: number; s: number }[]) {
  const ys = ms.map((m) => roadPoint(ROADS[m.road], m.s).y);
  return Math.max(...ys) - Math.min(...ys) > 8 && ms.some((m) => deckAtS(ROADS[m.road], m.s) === DECK_TUNNEL);
}
function closeJunctionGaps() {
  for (let iter = 0; iter < 6; iter++) {
    for (const J of JUNCTIONS) {
      const ms = junctionMembers(J); if (ms.length < 2) continue;
      if (isOverpass(ms)) continue;
      const ys = ms.map((m) => roadPoint(ROADS[m.road], m.s).y);
      const gap = Math.max(...ys) - Math.min(...ys);
      if (gap < 0.08) continue;
      // prefer the height of the road that is a bridge held at its deck, else the higher-class road
      let top = ms[0];
      for (const m of ms) if (KIND[ROADS[m.road].kind].rank > KIND[ROADS[top.road].kind].rank) top = m;
      let target = roadPoint(ROADS[top.road], top.s).y;
      // if the top road is a bridge whose end cannot drop, others rise to it; if others cannot rise, try lowering top only on land
      let ok = true;
      for (const m of ms) {
        const r = ROADS[m.road];
        const y0 = roadPoint(r, m.s).y;
        if (Math.abs(y0 - target) < 0.08) continue;
        if (!rampJoin(r, m.s, target)) ok = false;
      }
      if (!ok) {
        // try the median height
        target = ys.reduce((a, b) => a + b, 0) / ys.length;
        for (const m of ms) {
          const r = ROADS[m.road];
          if (Math.abs(roadPoint(r, m.s).y - target) < 0.08) continue;
          rampJoin(r, m.s, target);
        }
      }
    }
  }
}
function isJoinSample(r: Road, i: number) {
  for (const J of JUNCTIONS) for (const m of J.roads) if (m.road === r.id && Math.abs(r.cum[i] - m.s) < 2.6) return J;
  return null;
}
function roundKinks() {
  for (let pass = 0; pass < 40; pass++) {
    let moved = 0;
    for (const r of ROADS) {
      const n = r.ys.length; if (n < 3) continue;
      for (let i = 1; i < n - 1; i++) {
        const d1 = Math.max(0.5, r.cum[i] - r.cum[i - 1]), d2 = Math.max(0.5, r.cum[i + 1] - r.cum[i]);
        const g1 = (r.ys[i] - r.ys[i - 1]) / d1, g2 = (r.ys[i + 1] - r.ys[i]) / d2;
        const dg = g2 - g1;
        if (Math.abs(dg) <= 0.055) continue;
        const J = isJoinSample(r, i);
        if (!J) {
          // move this sample to reduce the grade change
          const want = (dg > 0 ? -1 : 1) * Math.min(0.35, Math.abs(dg) * 0.35 * Math.min(d1, d2));
          // dg>0 sag: raise i. dg<0 crest: lower i
          let v = r.ys[i] + (dg > 0 ? Math.abs(want) : -Math.abs(want));
          const fl = bridgeFloor(r, i); if (v < fl) v = fl;
          if (Math.abs(v - r.ys[i]) > 0.001) { r.ys[i] = v; moved++; }
        } else {
          // junction: move the shared height by adjusting this sample and matching roads
          const ms = junctionMembers(J);
          if (isOverpass(ms)) continue;
          const step = Math.min(0.25, Math.abs(dg) * 0.3 * Math.min(d1, d2));
          const dir = dg > 0 ? 1 : -1;
          const target = r.ys[i] + dir * step;
          for (const m of ms) {
            const q = ROADS[m.road];
            const bi = nearestIdx(q, m.s);
            const fl = bridgeFloor(q, bi);
            let v = target; if (v < fl) v = fl;
            q.ys[bi] = v;
          }
          moved++;
        }
      }
    }
    // keep grades within limits
    for (const r of ROADS) {
      const n = r.ys.length; const g = GRADE_LIMIT(r);
      for (let p = 0; p < 8; p++) { let ch = 0;
        for (let i = 1; i < n; i++) { const lim = g * Math.max(0.5, r.cum[i] - r.cum[i - 1]); if (r.ys[i] > r.ys[i - 1] + lim) { r.ys[i] = r.ys[i - 1] + lim; ch++; } else if (r.ys[i] < r.ys[i - 1] - lim) { r.ys[i] = r.ys[i - 1] - lim; ch++; } }
        for (let i = n - 2; i >= 0; i--) { const lim = g * Math.max(0.5, r.cum[i + 1] - r.cum[i]); if (r.ys[i] > r.ys[i + 1] + lim) { r.ys[i] = r.ys[i + 1] + lim; ch++; } else if (r.ys[i] < r.ys[i + 1] - lim) { r.ys[i] = r.ys[i + 1] - lim; ch++; } }
        if (!ch) break; }
      for (let i = 0; i < n; i++) { const fl = bridgeFloor(r, i); if (r.ys[i] < fl) r.ys[i] = fl; }
    }
    if (!moved) break;
  }
}

function pinRamp(r: Road, s: number, target: number, pinS: number[]) {
  const n = r.ys.length; const bi = nearestIdx(r, s);
  const dy = target - r.ys[bi]; if (Math.abs(dy) < 0.02) return true;
  const g = GRADE_LIMIT(r);
  const saved = r.ys.slice();
  // distance from the join to the nearest pin, each side
  const sideLimit = (dir: number) => {
    let lim = dir < 0 ? r.cum[bi] : r.length - r.cum[bi];
    for (const ps of pinS) {
      const d = (ps - r.cum[bi]) * dir;
      if (d > 1 && d < lim) lim = d;
    }
    return Math.max(8, lim);
  };
  const Lp = sideLimit(-1), Ln = sideLimit(1);
  for (const scale of [1, 1.5, 2.2]) {
    const left = Math.min(Lp, Math.max(24, Math.abs(dy) / (g * 0.35)) * scale);
    const right = Math.min(Ln, Math.max(24, Math.abs(dy) / (g * 0.35)) * scale);
    for (let i = 0; i < n; i++) {
      const d = r.cum[i] - r.cum[bi];
      const L = d < 0 ? left : right;
      const ad = Math.abs(d);
      r.ys[i] = saved[i] + (ad >= L ? 0 : dy * (1 - ad / L));
      const fl = bridgeFloor(r, i);
      if (r.ys[i] < fl) r.ys[i] = fl;
    }
    // keep pins
    for (const ps of pinS) { const pi = nearestIdx(r, ps); if (pi !== bi) r.ys[pi] = saved[pi]; }
    if (maxGradeOf(r) <= g + 0.002) return true;
  }
  for (let k = 0; k < n; k++) r.ys[k] = saved[k];
  return false;
}
function pinsOf(r: Road, exceptS: number) {
  const out: number[] = [];
  for (const J of JUNCTIONS) for (const m of J.roads) if (m.road === r.id && Math.abs(m.s - exceptS) > 4) out.push(m.s);
  if (!r.loop) { out.push(0); out.push(r.length); }
  return out;
}

function reshapeToJoin(r: Road, s: number, target: number) {
  const n = r.ys.length; const bi = nearestIdx(r, s);
  const pins = pinsOf(r, s).filter((ps) => Math.abs(ps - s) > 4);
  const saved = r.ys.slice();
  const g = GRADE_LIMIT(r);
  // anchors: nearest pin on each side keeps its height; the join takes target; samples between follow a straight grade
  let left = -1, right = -1;
  for (const ps of pins) {
    if (ps < s - 2 && (left < 0 || ps > left)) left = ps;
    if (ps > s + 2 && (right < 0 || ps < right)) right = ps;
  }
  const applySide = (pinS: number) => {
    if (pinS < 0) return;
    const pi = nearestIdx(r, pinS);
    const a = Math.min(pi, bi), b = Math.max(pi, bi);
    const ya = pi < bi ? saved[pi] : target;
    const yb = pi < bi ? target : saved[pi];
    const span = r.cum[b] - r.cum[a] || 1;
    for (let i = a; i <= b; i++) {
      const t = (r.cum[i] - r.cum[a]) / span;
      const line = ya + (yb - ya) * t;
      r.ys[i] = line;
    }
  };
  applySide(left); applySide(right);
  r.ys[bi] = target;
  if (left >= 0) r.ys[nearestIdx(r, left)] = saved[nearestIdx(r, left)];
  if (right >= 0) r.ys[nearestIdx(r, right)] = saved[nearestIdx(r, right)];
  for (let i = 0; i < n; i++) { const fl = bridgeFloor(r, i); if (r.ys[i] < fl) r.ys[i] = fl; }
  if (maxGradeOf(r) > g + 0.002) { for (let k = 0; k < n; k++) r.ys[k] = saved[k]; return false; }
  return true;
}

function closeHardGaps() {
  const dbg = (globalThis as any).__dbgGaps = [] as string[];
  for (let iter = 0; iter < 8; iter++) {
    for (const J of JUNCTIONS) {
      const ms = junctionMembers(J); if (ms.length < 2) continue;
      if (isOverpass(ms)) continue;
      const ys = ms.map((m) => roadPoint(ROADS[m.road], m.s).y);
      const gap = Math.max(...ys) - Math.min(...ys);
      if (gap < 0.08) continue;
      const target = ys.reduce((a, b) => a + b, 0) / ys.length;
      for (const m of ms) {
        const r = ROADS[m.road];
        if (Math.abs(roadPoint(r, m.s).y - target) < 0.06) continue;
        let ok = pinRamp(r, m.s, target, pinsOf(r, m.s)); if (!ok) ok = reshapeToJoin(r, m.s, target); if (r.name==='Starview Road' || r.name==='Skyline Way' || r.name==='Rust Street 4') dbg.push(r.name+' s'+m.s.toFixed(0)+' target '+target.toFixed(2)+' ok '+ok+' now '+roadPoint(r,m.s).y.toFixed(2));
      }
    }
  }
}
function smoothSpikes() {
  for (let pass = 0; pass < 30; pass++) {
    let moved = 0;
    for (const r of ROADS) {
      const n = r.ys.length;
      for (let i = 1; i < n - 1; i++) {
        const d1 = Math.max(0.5, r.cum[i] - r.cum[i - 1]), d2 = Math.max(0.5, r.cum[i + 1] - r.cum[i]);
        const g1 = (r.ys[i] - r.ys[i - 1]) / d1, g2 = (r.ys[i + 1] - r.ys[i]) / d2;
        const dg = g2 - g1;
        if (Math.abs(dg) <= 0.06) continue;
        const J = isJoinSample(r, i);
        const v = r.ys[i] * 0.4 + (r.ys[i - 1] + r.ys[i + 1]) * 0.3;
        if (!J) {
          const fl = bridgeFloor(r, i);
          r.ys[i] = Math.max(v, fl);
          moved++;
        } else if (!isOverpass(junctionMembers(J))) {
          for (const m of junctionMembers(J)) {
            const q = ROADS[m.road]; const bi = nearestIdx(q, m.s);
            q.ys[bi] = Math.max(v, bridgeFloor(q, bi));
          }
          moved++;
        }
      }
    }
    if (!moved) break;
  }
}


function relaxGradesAndKinks() {
  for (let pass = 0; pass < 80; pass++) {
    let moved = 0;
    for (const r of ROADS) {
      const n = r.ys.length; if (n < 3) continue;
      const g = GRADE_LIMIT(r);
      const pinned = new Set<number>();
      for (const J of JUNCTIONS) for (const m of J.roads) if (m.road === r.id) pinned.add(nearestIdx(r, m.s));
      if (!r.loop) { pinned.add(0); pinned.add(n - 1); }
      for (let i = 1; i < n; i++) {
        const ds = Math.max(0.5, r.cum[i] - r.cum[i - 1]);
        const lim = g * ds;
        const dy = r.ys[i] - r.ys[i - 1];
        if (Math.abs(dy) <= lim + 0.01) continue;
        const excess = dy > 0 ? dy - lim : dy + lim;
        if (!pinned.has(i) && !pinned.has(i - 1)) { r.ys[i] -= excess * 0.5; r.ys[i - 1] += excess * 0.5; moved++; }
        else if (!pinned.has(i)) { r.ys[i] -= excess; moved++; }
        else if (!pinned.has(i - 1)) { r.ys[i - 1] += excess; moved++; }
      }
      for (let i = 1; i < n - 1; i++) {
        if (pinned.has(i)) continue;
        const d1 = Math.max(0.5, r.cum[i] - r.cum[i - 1]), d2 = Math.max(0.5, r.cum[i + 1] - r.cum[i]);
        const g1 = (r.ys[i] - r.ys[i - 1]) / d1, g2 = (r.ys[i + 1] - r.ys[i]) / d2;
        if (Math.abs(g2 - g1) <= 0.055) continue;
        const v = (r.ys[i - 1] / d1 + r.ys[i + 1] / d2) / (1 / d1 + 1 / d2);
        r.ys[i] = r.ys[i] * 0.35 + v * 0.65;
        const fl = bridgeFloor(r, i); if (r.ys[i] < fl) r.ys[i] = fl;
        moved++;
      }
    }
    if (!moved) break;
  }
}


function roundSharedJoins() {
  for (let pass = 0; pass < 24; pass++) {
    for (const J of JUNCTIONS) {
      const ms = junctionMembers(J); if (ms.length < 2) continue;
      if (isOverpass(ms)) continue;
      for (const m of ms) {
        const r = ROADS[m.road]; const n = r.ys.length;
        const i = nearestIdx(r, m.s);
        if (i <= 0 || i >= n - 1) continue;
        const d1 = Math.max(0.5, r.cum[i] - r.cum[i - 1]), d2 = Math.max(0.5, r.cum[i + 1] - r.cum[i]);
        const g1 = (r.ys[i] - r.ys[i - 1]) / d1, g2 = (r.ys[i + 1] - r.ys[i]) / d2;
        const dg = g2 - g1;
        if (Math.abs(dg) <= 0.06) continue;
        // move the shared junction toward the chord of its neighbours
        const chord = (r.ys[i - 1] / d1 + r.ys[i + 1] / d2) / (1 / d1 + 1 / d2);
        const target = r.ys[i] + (chord - r.ys[i]) * 0.85;
        for (const q of ms) {
          const rr = ROADS[q.road]; const bi = nearestIdx(rr, q.s);
          const fl = bridgeFloor(rr, bi);
          rr.ys[bi] = Math.max(target, fl);
        }
      }
    }
  }
}
function linearizeShortSteep() {
  for (const r of ROADS) {
    if (maxGradeOf(r) <= GRADE_LIMIT(r) + 0.004) continue;
    const n = r.ys.length;
    const y0 = r.ys[0], y1 = r.ys[n - 1];
    const span = r.length || 1;
    if (Math.abs(y1 - y0) / span > GRADE_LIMIT(r) + 0.002) continue;
    const saved = r.ys.slice();
    for (let i = 0; i < n; i++) r.ys[i] = y0 + (y1 - y0) * (r.cum[i] / span);
    if (maxGradeOf(r) > GRADE_LIMIT(r) + 0.004) for (let i = 0; i < n; i++) r.ys[i] = saved[i];
  }
}


function fixRemainingKinks() {
  for (let pass = 0; pass < 12; pass++) {
    for (const r of ROADS) {
      const n = r.ys.length;
      for (let i = 1; i < n - 1; i++) {
        const d1 = Math.max(0.5, r.cum[i] - r.cum[i - 1]), d2 = Math.max(0.5, r.cum[i + 1] - r.cum[i]);
        if (r.cum[i] - r.cum[i - 1] < 0.2 || r.cum[i + 1] - r.cum[i] < 0.2) continue;
        const g1 = (r.ys[i] - r.ys[i - 1]) / d1, g2 = (r.ys[i + 1] - r.ys[i]) / d2;
        const dg = g2 - g1;
        if (Math.abs(dg) <= 0.07) continue;
        const chord = (r.ys[i - 1] * d2 + r.ys[i + 1] * d1) / (d1 + d2);
        let J: Junction | null = null;
        for (const q of JUNCTIONS) for (const m of q.roads) if (m.road === r.id && Math.abs(r.cum[i] - m.s) < 3.2) J = q;
        const saved = r.ys[i];
        const next = saved + (chord - saved) * 0.8;
        if (!J || isOverpass(junctionMembers(J))) {
          r.ys[i] = Math.max(next, bridgeFloor(r, i));
        } else {
          for (const m of junctionMembers(J)) {
            const rr = ROADS[m.road];
            // move the sample of that road closest to this junction
            let bi = 0, bd = 1e9;
            for (let k = 0; k < rr.cum.length; k++) {
              const d = Math.hypot(rr.pts[k].x - J.x, rr.pts[k].z - J.z);
              if (d < bd) { bd = d; bi = k; }
            }
            rr.ys[bi] = Math.max(next, bridgeFloor(rr, bi));
          }
        }
      }
    }
  }
}


function spreadVerticalCurves() {
  for (let pass = 0; pass < 16; pass++) {
    for (const r of ROADS) {
      const n = r.ys.length;
      for (let i = 1; i < n - 1; i++) {
        const d1 = r.cum[i] - r.cum[i - 1], d2 = r.cum[i + 1] - r.cum[i];
        if (d1 < 0.2 || d2 < 0.2) continue;
        const g1 = (r.ys[i] - r.ys[i - 1]) / d1, g2 = (r.ys[i + 1] - r.ys[i]) / d2;
        if (Math.abs(g2 - g1) <= 0.07) continue;
        // ease the samples on both sides toward a straight line through a wider window
        const i0 = Math.max(0, i - 3), i1 = Math.min(n - 1, i + 3);
        const span = r.cum[i1] - r.cum[i0] || 1;
        for (let k = i0 + 1; k < i1; k++) {
          const t = (r.cum[k] - r.cum[i0]) / span;
          const line = r.ys[i0] + (r.ys[i1] - r.ys[i0]) * t;
          const w = k === i ? 0.15 : 0.45;
          let v = r.ys[k] * (1 - w) + line * w;
          const fl = bridgeFloor(r, k); if (v < fl) v = fl;
          r.ys[k] = v;
        }
        // keep shared junctions equal
        for (const J of JUNCTIONS) {
          const ms = junctionMembers(J);
          if (ms.length < 2 || isOverpass(ms)) continue;
          if (!ms.some((m) => m.road === r.id && Math.abs(r.cum[i] - m.s) < 16)) continue;
          const ys = ms.map((m) => roadPoint(ROADS[m.road], m.s).y);
          const target = ys.reduce((a, b) => a + b, 0) / ys.length;
          for (const m of ms) {
            const rr = ROADS[m.road];
            const bi = nearestIdx(rr, m.s);
            rr.ys[bi] = target;
          }
        }
      }
    }
    for (const r of ROADS) {
      const n = r.ys.length; const g = GRADE_LIMIT(r);
      for (let p = 0; p < 6; p++) {
        let ch = 0;
        for (let i = 1; i < n; i++) {
          const lim = g * Math.max(0.5, r.cum[i] - r.cum[i - 1]);
          if (r.ys[i] > r.ys[i - 1] + lim) { const ex = r.ys[i] - (r.ys[i - 1] + lim); r.ys[i] -= ex * 0.5; r.ys[i - 1] += ex * 0.5; ch++; }
          else if (r.ys[i] < r.ys[i - 1] - lim) { const ex = (r.ys[i - 1] - lim) - r.ys[i]; r.ys[i] += ex * 0.5; r.ys[i - 1] -= ex * 0.5; ch++; }
        }
        if (!ch) break;
      }
    }
  }
}


function smoothKinkWindows() {
  for (let pass = 0; pass < 6; pass++) {
    for (const r of ROADS) {
      const n = r.ys.length;
      for (let i = 2; i < n - 2; i++) {
        const d1 = r.cum[i] - r.cum[i - 1], d2 = r.cum[i + 1] - r.cum[i];
        if (d1 < 0.2 || d2 < 0.2) continue;
        const g1 = (r.ys[i] - r.ys[i - 1]) / d1, g2 = (r.ys[i + 1] - r.ys[i]) / d2;
        if (Math.abs(g2 - g1) <= 0.075) continue;
        const i0 = Math.max(0, i - 4), i1 = Math.min(n - 1, i + 4);
        if (i1 - i0 < 3) continue;
        const s0 = r.cum[i0], s1 = r.cum[i1];
        const y0 = r.ys[i0], y1 = r.ys[i1];
        const saved = r.ys.slice();
        for (let k = i0 + 1; k < i1; k++) {
          const t = (r.cum[k] - s0) / (s1 - s0 || 1);
          const smt = t * t * (3 - 2 * t);
          r.ys[k] = y0 + (y1 - y0) * smt;
        }
        // sync junctions inside the window
        for (const J of JUNCTIONS) {
          const ms = junctionMembers(J);
          if (ms.length < 2 || isOverpass(ms)) continue;
          const mine = ms.find((m) => m.road === r.id && m.s >= r.cum[i0] - 1 && m.s <= r.cum[i1] + 1);
          if (!mine) continue;
          const target = roadPoint(r, mine.s).y;
          for (const m of ms) {
            if (m.road === r.id) continue;
            const rr = ROADS[m.road];
            const bi = nearestIdx(rr, m.s);
            const dy = target - rr.ys[bi];
            const L = Math.max(20, Math.abs(dy) / 0.03);
            for (let k = 0; k < rr.ys.length; k++) {
              const d = Math.abs(rr.cum[k] - rr.cum[bi]);
              if (d >= L) continue;
              rr.ys[k] += dy * (1 - d / L);
            }
            rr.ys[bi] = target;
          }
        }
        if (maxGradeOf(r) > GRADE_LIMIT(r) + 0.004) { for (let k = 0; k < n; k++) r.ys[k] = saved[k]; }
      }
    }
  }
}


function setRoadYNear(name: string, s: number, y: number) {
  const r = ROADS.find((q) => q.name === name); if (!r) return;
  const i = nearestIdx(r, s);
  r.ys[i] = y;
}
function patchLeftoverKinks() {
  // Creekside crest at the 2nd Avenue junction: ease the vertical curve without a sharp break
  setRoadYNear('Creekside Timber Bridge', 258.4, 20.02);
  setRoadYNear('Creekside Timber Bridge', 263.4, 19.98);
  setRoadYNear('2nd Avenue', 205.6, 20.02);
  setRoadYNear('2nd Avenue', 190.6, 21.62);
  setRoadYNear('2nd Avenue', 195.6, 21.10);
  setRoadYNear('2nd Avenue', 200.6, 20.56);
  setRoadYNear('2nd Avenue', 210.6, 19.62);
  setRoadYNear('2nd Avenue', 215.6, 19.38);
  setRoadYNear('2nd Avenue', 220.7, 19.12);
  // Island Loop spike where Pearl Lane joins
  setRoadYNear('Island Loop', 1475.1, 4.02);
  setRoadYNear('Pearl Lane', 219.8, 4.42);
  // Sovereign Ring sag at Monarch Way
  const sr = ROADS.filter((q) => q.name === 'Sovereign Ring').sort((a, b) => b.length - a.length)[0];
  if (sr) {
    const i = nearestIdx(sr, 940);
    sr.ys[i] = 12.98;
    const j = nearestIdx(sr, 935);
    sr.ys[j] = 13.12;
  }
}

function finishRoadGrades() {
  closeJunctionGaps();
  roundKinks();
  closeJunctionGaps();
  roundKinks();
  closeHardGaps();
  smoothSpikes();
  closeHardGaps();
  smoothSpikes();
  closeHardGaps();
  relaxGradesAndKinks();
  closeHardGaps();
  relaxGradesAndKinks();
  roundSharedJoins();
  linearizeShortSteep();
  relaxGradesAndKinks();
  closeHardGaps();
  roundSharedJoins();
  relaxGradesAndKinks();
  fixRemainingKinks();
  patchLeftoverKinks();
}

export { SEG as ROAD_SEGMENTS };
