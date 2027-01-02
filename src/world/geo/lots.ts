/**
 * WORLD REBUILD — lots along every road, facing it at the road's own angle (no 90-degree grid): per-district architecture
 * pools (unchanged procedural + CC0 libraries), oriented colliders (OBB), oriented walkable decks (lot plazas, flat roofs),
 * podium / foundation where the ground falls away, driveways at the kerb.
 */
import type { Collider } from '../physics';
import type { DistrictId } from '../districts';
import { PROC, roofFittings } from '../archSpec';
import { obbOverlap, rng, Grid, pointInPoly, type OBB2 } from './math';
import { ROADS, DECK_NONE, roadPoint, terrainY, roadClear, districtOf, coastDist, riverK, inAirportRect, AREAS, JUNCTIONS, setLotGrades, type Road, type LotGrade } from './world';
import { FOOT, frontAt, corners, obbSamples, reservedHit, type Place } from './places';
import { glbRoofPieces, lotObb, deckOf, obbCol, type Deck } from './roofs';
import { DIMS } from '../footprints';

export type { Deck };
export interface Lot { grade?: LotGrade; decks?: Deck[]; solids?: Collider[]; area?: Collider; house: Place; found?: { x: number; z: number; w: number; d: number; rotY: number; y0: number; y1: number }; driveway?: { x: number; z: number; w: number; d: number; rotY: number; walk: number; roadY: number; lotY: number; district: DistrictId }; collider: Collider; district: DistrictId; obb: OBB2 }
interface Style { pool: [string, number][]; sc: [number, number]; gap: [number, number]; skip: number; drive: boolean; maxSlope: number; setback?: number; onPodium?: boolean }
const STYLE: Record<DistrictId, Style> = {
  starter: { pool: [['proc-st-shotgun', 3], ['proc-st-bungalow', 3], ['proc-st-duplex', 2], ['proc-st-brickrow', 2], ['proc-st-walkup', 1.2], ['proc-st-boarded', 1.4], ['village-shop', 0.7], ['general-store', 0.6], ['abandoned-warehouse', 0.35]], sc: [0.95, 1.06], gap: [1.2, 4.5], skip: 0.08, drive: true, maxSlope: 2.2, setback: 3 },
  suburban: { pool: [['proc-sb-colonial', 3], ['proc-sb-craftsman', 3], ['proc-sb-farmhouse', 3], ['proc-sb-townhomes', 1.6]], sc: [0.95, 1.05], gap: [3, 9], skip: 0.1, drive: true, maxSlope: 3.2 },
  downtown: { pool: [['proc-dt-glass', 2.2], ['proc-dt-glasstall', 1.6], ['proc-dt-condo', 2], ['proc-dt-hotel', 1.3], ['skyscraper-kit', 1], ['office-tower', 1], ['korean-apartment-tower', 0.8], ['pencil-building', 0.8], ['corner-shop-block', 1.4], ['parking-garage', 1], ['mixed-tenant-block', 1.2]], sc: [1, 1.12], gap: [1, 4], skip: 0.04, drive: false, maxSlope: 3 },
  hills: { pool: [['proc-lx-modern', 3], ['proc-lx-medit', 3], ['proc-lx-estate', 2], ['proc-lx-hillside', 2.5], ['proc-lx-tennis', 0.8]], sc: [0.96, 1.06], gap: [5, 14], skip: 0.1, drive: true, maxSlope: 8, setback: 9, onPodium: true },
  // WORLD REBUILD: island estates: the three island compounds + seafront villas (smaller footprints), tighter frontage, so the island reads as a gated estate coast
  island: { pool: [['proc-is-compound', 2.2], ['proc-lx-modern', 2], ['proc-is-cubic', 2], ['proc-lx-medit', 2], ['proc-is-resort', 1.2], ['proc-lx-hillside', 1.5]], sc: [0.94, 1.02], gap: [3, 8], skip: 0.06, drive: true, maxSlope: 8, setback: 6, onPodium: true },
  elite: { pool: [['proc-el-twist', 2], ['proc-el-spire', 1.6], ['proc-el-sail', 1.6], ['proc-el-hq', 1]], sc: [0.95, 1.08], gap: [12, 26], skip: 0.15, drive: false, maxSlope: 3.5, setback: 8 },
};
const INDUSTRIAL_STYLE: Style = { pool: [['container-stack-40-ft-two-high', 3], ['garage', 2], ['abandoned-warehouse', 1.5]], sc: [1.3, 1.6], gap: [4, 12], skip: 0.15, drive: false, maxSlope: 3 };
const NO_BUILD = ['park', 'golf', 'forest', 'beach', 'plaza', 'marina', 'reserved'];
const areaKind = (x: number, z: number) => { for (const a of AREAS) if (pointInPoly(x, z, a.poly)) return a.kind; return null; };
export { lotObb };

let _lots: Lot[] | null = null;
export const LOT_DBG: Record<string, number> = {}; const W_ = (k: string) => { LOT_DBG[k] = (LOT_DBG[k] ?? 0) + 1; };
export function buildLots(): Lot[] {
  if (_lots) return _lots;
  const out: Lot[] = []; let r = rng(905); const rrN = new Map<Style, number>(); const LG = new Grid<OBB2>(48);
  const hitLots = (o: OBB2, pad: number) => { const e = Math.hypot(o.hx, o.hz) + pad; for (const q of LG.query(o.x - e, o.z - e, o.x + e, o.z + e)) if (obbOverlap(q, o, pad)) return true; return false; };
  const jGrid = new Grid<{ x: number; z: number }>(40); for (const j of JUNCTIONS) jGrid.add(j, j.x, j.z, j.x, j.z);
  const nearJ = (x: number, z: number, d: number) => { for (const j of jGrid.query(x - d, z - d, x + d, z + d)) if (Math.hypot(j.x - x, j.z - z) < d) return true; return false; };
  const roads = [...ROADS].sort((a, b) => (a.kind === 'highway' ? 1 : 0) - (b.kind === 'highway' ? 1 : 0)); // local streets claim their frontage first
  const seedOf = (t: string) => { let h = 2166136261; for (let i = 0; i < t.length; i++) { h ^= t.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0) % 1000003; };
  for (const road of roads) for (const side of [-1, 1]) {
    r = rng(905 + seedOf(road.name + ':' + side)); // per-frontage stream: editing one area never reshuffles the rest of the world
    let s = 10;
    while (s < road.length - 8) {
      const p0 = roadPoint(road, s); const probe = { x: p0.x - p0.tz * side * 22, z: p0.z + p0.tx * side * 22 };
      const dz = districtOf(probe.x, probe.z); const ak = areaKind(probe.x, probe.z);
      const st = ak === 'industrial' || ak === 'port' ? INDUSTRIAL_STYLE : STYLE[dz];
      const big = st === STYLE.hills || st === STYLE.island || st === STYLE.elite;
      const rr = big ? (rrN.set(st, (rrN.get(st) ?? 0) + 1 + (r() < 0.3 ? 1 : 0)), rrN.get(st)!) : -1;
      const pick = rr >= 0 ? st.pool[rr % st.pool.length][0] : (() => { const tot = st.pool.reduce((a, b) => a + b[1], 0); let k = r() * tot; for (const [m, w] of st.pool) { k -= w; if (k <= 0) return m; } return st.pool[0][0]; })();
      const sc = st.sc[0] + r() * (st.sc[1] - st.sc[0]); const [fw, fd] = FOOT[pick] ?? [10, 10]; const w = fw * sc, depth = fd * sc;
      const along = Math.max(w, 6); const tc = s + along / 2; s += along + st.gap[0] + r() * (st.gap[1] - st.gap[0]);
      if (r() < st.skip) { s += 8 + r() * 30; continue; }
      if (tc > road.length - 8) break;
      const pc = roadPoint(road, tc); if (pc.deck !== DECK_NONE || roadPoint(road, tc - along / 2).deck !== DECK_NONE || roadPoint(road, tc + along / 2).deck !== DECK_NONE) { W_(dz + ':deck'); continue; }
      if (nearJ(pc.x, pc.z, st === STYLE.island ? Math.min(along / 2, 14) + 4 : along / 2 + 4)) { W_(dz + ':junc'); continue; }
      const extra = st.setback ?? 6; const f = frontAt(road, tc, side, w, depth, extra); const o = f.obb;
      if (districtOf(o.x, o.z) !== dz && st !== INDUSTRIAL_STYLE) { W_(dz + ':dist'); continue; }
      if (inAirportRect(o.x, o.z, Math.max(w, depth) / 2 + 10)) continue;
      const cs = corners({ ...o, hx: o.hx + 0.5, hz: o.hz + 0.5 });
      const pts = obbSamples({ ...o, hx: o.hx + 0.5, hz: o.hz + 0.5 }, 3);
      if (pts.some((c) => coastDist(c.x, c.z) < 3)) { W_(dz + ':coast'); continue; } if (pts.some((c) => NO_BUILD.includes(areaKind(c.x, c.z) ?? ''))) { W_(dz + ':area'); continue; } if (pts.some((c) => riverK(c.x, c.z) > 0.01 || roadClear(c.x, c.z) < 0.4)) { W_(dz + ':road'); continue; }
      if (reservedHit(o, 2) || hitLots(o, 1.5)) { W_(dz + ':lot'); continue; }
      const ys = cs.map((c) => terrainY(c.x, c.z)); const yMin = Math.min(...ys), yMax = Math.max(...ys);
      if (yMin < 0.6 || yMax - yMin > st.maxSlope) { W_(dz + ':slope'); continue; }
      if (Math.abs((yMin + yMax) / 2 - pc.y) > st.maxSlope + 2.5) { W_(dz + ':kerb'); continue; }
      const ps = PROC[pick]; // t1200u: podium estates never sit > 1.4 m above their front curb (driveways stay <= ~13 deg)
      const yy = ps && st.onPodium ? Math.max(Math.min(yMax + 0.05, pc.y + 1.4), Math.min(yMax + 0.05, yMin + 0.05)) : (yMin + yMax) / 2;
      const hp: Place = { model: pick, x: o.x, z: o.z, rotY: o.h, scale: sc, y: yy };
      const lx = Math.cos(o.h), lz = -Math.sin(o.h); // the lot's local +x in world
      const dLen = ps ? extra + 0.5 : 6.5; const off = ps ? (ps.drive ?? 0) * sc : (w / 2 - 2) * (r() < 0.5 ? -1 : 1);
      const hasDrive = st.drive && (!ps || ps.drive !== undefined);
      const drive = hasDrive ? { x: f.kx + f.nx * (dLen / 2) + lx * off, z: f.kz + f.nz * (dLen / 2) + lz * off, w: ps && st.onPodium ? 5.2 : 3.6, d: dLen, rotY: o.h, walk: road.walk, roadY: pc.y, lotY: yy, district: dz } : undefined;
      let col: Collider = obbCol(o, `house:${pick}`); const decks: Deck[] = []; const solids: Collider[] = [];
      if (!ps) { const gp = glbRoofPieces(pick, hp, o, `house:${pick}`, DIMS[pick]?.[2] ?? 10); col = gp.cols[0]; decks.push(...gp.decks); solids.push(...gp.cols.slice(1)); } /* t1041u: GLB buildings register their true flat roofs */
      if (ps) { const [bw, bd, bz] = ps.body; const bo = lotObb(hp, 0, bz, bw, bd); col = obbCol(bo, `house:${pick}`, { maxY: ps.roof !== undefined ? yy + ps.roof * sc - 0.05 : yy + ps.lot[2] * sc, air: true }); /* t1041u: the wall stands up to the roof (or the whole mesh when sloped) and also blocks aircraft below that */
        decks.push(deckOf(lotObb(hp, 0, 0, ps.lot[0], ps.lot[1]), yy + 0.05));
        if (ps.roof !== undefined) { const [rx, rz, rw, rd] = ps.roofRect ?? [0, bz, bw - 0.4, bd - 0.4]; decks.push(deckOf(lotObb(hp, rx, rz, rw, rd), yy + ps.roof * sc)); }
        { const rf = roofFittings(ps); if (rf) { const top = yy + ps.roof! * sc; const bx = (c: [number, number, number, number], h: number, id: string) => solids.push(obbCol(lotObb(hp, c[0], c[1], c[2], c[3]), id, { minY: top - 0.4, maxY: top + h * sc - 0.05 }));
            for (const q of rf.parapet) bx(q, 0.9, 'parapet'); for (const b5 of rf.boxes) { bx([b5[0], b5[1], b5[2], b5[3]], b5[4], 'rooftop-unit'); if (b5[4] <= 0.75) decks.push(deckOf(lotObb(hp, b5[0], b5[1], b5[2], b5[3]), top + b5[4] * sc)); } } }
        for (const so of ps.solids ?? []) { if (so.c) { const q = lotObb(hp, so.c[0], so.c[1], 0, 0); solids.push({ kind: 'circle', x: q.x, z: q.z, r: so.c[2] * sc, id: 'fountain', maxY: yy + so.h }); }
          else if (so.b) solids.push(obbCol(lotObb(hp, so.b[0], so.b[1], so.b[2], so.b[3]), 'pool', { maxY: yy + so.h })); }
        if (yy - yMin > 0.7) {
          // t1200u: the podium retaining wall never spans the driveway opening (local +z faces the street)
          const lw = ps.lot[0], ld = ps.lot[1];
          if (drive) {
            const dcx = ps.drive ?? 0; const gap = (drive.w + 1.2) / sc;
            const lx0 = -lw / 2, lx1 = Math.max(-lw / 2, dcx - gap / 2), rx0 = Math.min(lw / 2, dcx + gap / 2), rx1 = lw / 2;
            if (lx1 - lx0 > 0.3) solids.push(obbCol(lotObb(hp, (lx0 + lx1) / 2, 0, lx1 - lx0, ld), 'podium', { maxY: yy - 0.6 }));
            if (rx1 - rx0 > 0.3) solids.push(obbCol(lotObb(hp, (rx0 + rx1) / 2, 0, rx1 - rx0, ld), 'podium', { maxY: yy - 0.6 }));
          } else solids.push(obbCol(lotObb(hp, 0, 0, lw, ld), 'podium', { maxY: yy - 0.6 }));
        } }
      LG.add(o, o.x - 40, o.z - 40, o.x + 40, o.z + 40);
      out.push({ house: hp, district: st === INDUSTRIAL_STYLE ? districtOf(o.x, o.z) : dz, obb: o,
        // WORLD POLISH: level lots are graded into the terrain (setLotGrades below), so only podium estates keep a retaining wall
        found: st.onPodium && yMax - yMin > 0.35 ? { x: o.x, z: o.z, w: o.hx * 2, d: o.hz * 2, rotY: o.h, y0: yMin - 0.4, y1: yy + 0.05 } : undefined,
        grade: st.onPodium ? undefined : { x: o.x, z: o.z, hx: o.hx + 0.6, hz: o.hz + 0.6, h: o.h, level: yy, blend: Math.max(3.5, (yMax - yMin) * 2.6) },
        driveway: drive, collider: col, decks: decks.length ? decks : undefined, solids: solids.length ? solids : undefined, area: ps ? obbCol(o, 'lot') : undefined });
    }
  }
  // WORLD POLISH: grade every level lot into the ground after the whole layout is fixed (so lot picks / counts are unchanged)
  setLotGrades(out.map((l) => l.grade).filter((g): g is LotGrade => !!g));
  return (_lots = out);
}
void ({} as Road);
