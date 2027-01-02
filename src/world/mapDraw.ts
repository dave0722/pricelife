/**
 * One 2D map renderer for BOTH the circular HUD minimap and the full-screen map.
 * t959u: an open-world road atlas generated from the real world (every coordinate below is the 3D world's own):
 * charcoal land with NW hillshade and contours sampled from terrainY, blue water with depth (ocean, Harbor Strait,
 * Elite Sound, Meadow River), sand beaches, green parks/forest, building footprints from the real lots and landmarks,
 * a road hierarchy (highways / boulevards / local streets / cul-de-sacs), bridges wherever a road crosses water, the
 * tunnel, the airport's runway, taxiways, apron, terminal and hangars, marina piers, subtle district tints with names set
 * into the map (no pills), lock checkpoints on the gate roads, clustered POIs and collision-free labels.
 * The static layer is rendered once into an offscreen canvas (mobile-friendly); each frame only blits it + overlays.
 */
import { getMarinaDocks } from './waterSystem';
import { ROADS, GATES, AREAS, RIVER_PTS, RIVER, BORDERS, DISTRICT_POLY, DISTRICT_LABEL as GEO_LABEL, CROWN_BRIDGE, RUNWAYS, DECK_BRIDGE, DECK_ELEVATED, DECK_TUNNEL, APRON, AIRPORT, AIRPORT_GATE, AIRPORT_GATE_ON, MILITARY_BASE, MILITARY_AIRSPACE, MILITARY_RUNWAY, WORLD_EXTENT, terrainY, WATER_Y, DISTRICT_ORDER,
  LANDMARKS, FOOT, MARINA_SLIPS, SUMMIT, buildLots, districtOf, areaAt, type Road } from './layout';
import { DISTRICTS, gateInfo, type DistrictId } from './districts';
import { MOUNTAIN_ROAD, MOUNTAIN_TRAILS, MOUNTAIN_LAKE, MOUNTAIN_SUMMIT } from './mountainData';

export interface Poi { x: number; z: number; glyph: string; color: string; label?: string; kind: string; pill?: boolean; dim?: boolean }
export interface MapState { player: { x: number; z: number; heading: number }; car?: { x: number; z: number } | null; unlocked: ReadonlySet<string>; netWorth: number;
  pois: Poi[]; route?: [number, number][] | null; routeColor?: string; mission?: [number, number][] | null; target?: { x: number; z: number; color: string } | null;
  /** t959u: POI kinds filtered out, player-marker toggle, selected district highlight */
  hidden?: ReadonlySet<string>; showPlayer?: boolean; selected?: DistrictId | null }
export interface MapView { cx: number; cz: number; s: number; rot: number; W: number; H: number }

const X0 = WORLD_EXTENT.minX - 60, Z0 = WORLD_EXTENT.minZ - 80, WW = WORLD_EXTENT.maxX - WORLD_EXTENT.minX + 120, WH = WORLD_EXTENT.maxZ - WORLD_EXTENT.minZ + 160; const PPM = 0.75; /* WORLD REBUILD: 3.7 x 3.75 km world -> ~2.9k x 3k px static layer (fits iOS canvas limits) */
export const money = (n: number) => (n >= 1e12 ? `$${+(n / 1e12).toFixed(2)}T` : n >= 1e9 ? `$${+(n / 1e9).toFixed(1)}B` : n >= 1e6 ? `$${+(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `$${Math.round(n / 1e3)}K` : `$${n}`);
const hex = (c: string): [number, number, number] => [parseInt(c.slice(1, 3), 16), parseInt(c.slice(3, 5), 16), parseInt(c.slice(5, 7), 16)];
const DCOL = Object.fromEntries(DISTRICTS.map((d) => [d.id, hex(d.color)])) as Record<string, [number, number, number]>;
/** where the district name sits (world coordinates, from the geography) */
export const DISTRICT_LABEL: Record<string, [number, number]> = GEO_LABEL;
/** 0 highway / expressway, 1 avenue, 2 street / lane / drive */
export const roadClass = (r: Road): 0 | 1 | 2 => (r.kind === 'highway' ? 0 : r.kind === 'avenue' ? 1 : 2);
const RW = [12, 9, 6], RC = ['#e0a84e', '#c3c6cd', '#7c8089'], CAS = ['#3a2a10', '#16181c', '#16181c'];
const rpts = (r: Road, a = 0, b = r.pts.length - 1): [number, number][] => r.pts.slice(a, b + 1).map((p) => [p.x, p.z]);
/** index ranges of a road that are bridge / elevated / tunnel */
const deckRuns = (r: Road, kind: number): [number, number][] => { const out: [number, number][] = []; let a = -1; for (let i = 0; i < r.pts.length; i++) { const on = r.deck[i] === kind; if (on && a < 0) a = i; if ((!on || i === r.pts.length - 1) && a >= 0) { out.push([Math.max(0, a - 1), Math.min(r.pts.length - 1, on ? i : i)]); a = -1; } } return out; };
let base: HTMLCanvasElement | null = null;
function baseLayer(): HTMLCanvasElement {
  if (base) return base;
  const c = document.createElement('canvas'); c.width = Math.round(WW * PPM); c.height = Math.round(WH * PPM); const g = c.getContext('2d')!;
  const st = 3; const gw = Math.ceil(c.width / st) + 1, gh = Math.ceil(c.height / st) + 1; const m = st / PPM;
  const hy = new Float32Array(gw * gh); for (let j = 0; j < gh; j++) for (let i = 0; i < gw; i++) hy[j * gw + i] = terrainY(X0 + i * m, Z0 + j * m);
  const H = (i: number, j: number) => hy[Math.min(gh - 1, Math.max(0, j)) * gw + Math.min(gw - 1, Math.max(0, i))]; const wet = (y: number) => y < WATER_Y + 0.05;
  const near = (i: number, j: number, r: number, w: boolean) => { for (let dj = -r; dj <= r; dj++) for (let di = -r; di <= r; di++) if (wet(H(i + di, j + dj)) === w) return true; return false; };
  const im = g.createImageData(c.width, c.height); const CC = new Float32Array(gw * gh * 3);
  for (let j = 0; j < gh; j++) for (let i = 0; i < gw; i++) {
    const y = H(i, j); const x = X0 + i * m, z = Z0 + j * m; let r: number, gg: number, b: number;
    if (wet(y)) { const k = Math.min(1, Math.max(0, (WATER_Y - y) / 9)); r = 44 - 26 * k; gg = 98 - 46 * k; b = 150 - 52 * k; if (near(i, j, 1, false)) { r = 92; gg = 150; b = 196; } }
    else {
      const sx = (H(i + 1, j) - H(i - 1, j)) / (2 * m), sz = (H(i, j + 1) - H(i, j - 1)) / (2 * m); const shade = Math.max(-0.6, Math.min(0.6, (sx + sz) * -0.9));
      const k = Math.min(1, Math.max(0, y / 80));
      r = 38 + 10 * k + 30 * shade; gg = 40 + 14 * k + 30 * shade; b = 44 + 6 * k + 30 * shade;
      if (y > 38 && Math.hypot(sx, sz) > 0.18) { r -= 6; gg += 6; b -= 6; }
      if (Math.floor(y / 10) !== Math.floor(H(i + 1, j) / 10) || Math.floor(y / 10) !== Math.floor(H(i, j + 1) / 10)) { r += 7; gg += 7; b += 7; }
      const a0 = areaAt(x, z);
      if (a0 && (a0.kind === 'beach' || a0.kind === 'marina') || (y < 2.2 && near(i, j, 2, true))) { r = 150; gg = 134; b = 98; }
      else { const col = a0 && (a0.kind === 'industrial' || a0.kind === 'port') ? [150, 120, 80] : DCOL[districtOf(x, z)]; const a = 0.12; r = r * (1 - a) + col[0] * a; gg = gg * (1 - a) + col[1] * a; b = b * (1 - a) + col[2] * a; }
    }
    const q = (j * gw + i) * 3; CC[q] = r; CC[q + 1] = gg; CC[q + 2] = b;
  }
  for (let y = 0; y < c.height; y++) { const fj = y / st, j0 = Math.min(gh - 2, Math.floor(fj)), tj = fj - j0;
    for (let x = 0; x < c.width; x++) { const fi = x / st, i0 = Math.min(gw - 2, Math.floor(fi)), ti = fi - i0; const o = (y * c.width + x) * 4;
      const a00 = (j0 * gw + i0) * 3, a10 = a00 + 3, a01 = a00 + gw * 3, a11 = a01 + 3;
      for (let k = 0; k < 3; k++) im.data[o + k] = (CC[a00 + k] * (1 - ti) + CC[a10 + k] * ti) * (1 - tj) + (CC[a01 + k] * (1 - ti) + CC[a11 + k] * ti) * tj;
      im.data[o + 3] = 255; } }
  g.putImageData(im, 0, 0);
  g.setTransform(PPM, 0, 0, PPM, -X0 * PPM, -Z0 * PPM); // world metres from here on
  g.lineCap = 'round'; g.lineJoin = 'round';
  const poly = (pts: { x: number; z: number }[]) => { g.beginPath(); pts.forEach((p, i) => (i ? g.lineTo(p.x, p.z) : g.moveTo(p.x, p.z))); g.closePath(); };
  // parks / golf / forest / plazas (real area polygons)
  for (const a of AREAS) { const f = a.kind === 'park' || a.kind === 'golf' ? 'rgba(64,122,72,0.72)' : a.kind === 'forest' ? 'rgba(40,86,52,0.7)' : a.kind === 'plaza' ? 'rgba(120,116,108,0.5)' : null; if (!f) continue; poly(a.poly); g.fillStyle = f; g.fill(); }
  g.beginPath(); g.arc(SUMMIT.x, SUMMIT.z, 24, 0, 7); g.fillStyle = 'rgba(64,122,72,0.6)'; g.fill();
  // river (centre line, its real width)
  g.strokeStyle = '#2c6296'; for (let k = 0; k < RIVER_PTS.length - 1; k++) { const s = k / (RIVER_PTS.length - 1); g.lineWidth = RIVER.half(s) * 2 - 2; g.beginPath(); g.moveTo(RIVER_PTS[k].x, RIVER_PTS[k].z); g.lineTo(RIVER_PTS[k + 1].x, RIVER_PTS[k + 1].z); g.stroke(); }
  // building footprints (the real lots, rotated, + landmarks)
  g.fillStyle = '#4a4d55'; g.strokeStyle = 'rgba(0,0,0,0.35)'; g.lineWidth = 0.6;
  const foot = (model: string, x: number, z: number, rot: number, sc: number) => { const f = FOOT[model]; if (!f) return; g.save(); g.translate(x, z); g.rotate(-rot); g.fillRect(-f[0] * sc / 2, -f[1] * sc / 2, f[0] * sc, f[1] * sc); g.strokeRect(-f[0] * sc / 2, -f[1] * sc / 2, f[0] * sc, f[1] * sc); g.restore(); };
  try { for (const l of buildLots()) foot(l.house.model, l.house.x, l.house.z, l.house.rotY, l.house.scale); } catch { /* footprints are decoration */ }
  for (const l of LANDMARKS) if (!/jet|lighthouse|billboard/.test(l.model)) foot(l.model, l.x, l.z, l.rotY, l.scale);
  // airport: apron, both runways (centreline, threshold bars), taxiways to the apron, hangars + tower, perimeter
  g.fillStyle = '#4b505b'; g.fillRect(APRON.x - APRON.w / 2, APRON.z - APRON.d / 2, APRON.w, APRON.d);
  const taxZ = [APRON.z - APRON.d / 2 + 30, APRON.z, APRON.z + APRON.d / 2 - 30];
  for (const z of taxZ) { g.lineCap = 'butt'; g.strokeStyle = '#5d636f'; g.lineWidth = 11; g.beginPath(); g.moveTo(RUNWAYS[0].x, z); g.lineTo(APRON.x - APRON.w / 2 + 2, z); g.stroke(); g.strokeStyle = '#e2b23c'; g.lineWidth = 1; g.stroke(); g.lineCap = 'round'; }
  // Fort Price Military Base runway, tarmac & restricted airspace boundary
  g.fillStyle = '#262d36';
  g.fillRect(MILITARY_BASE.x0, MILITARY_BASE.z1, MILITARY_BASE.x1 - MILITARY_BASE.x0, MILITARY_BASE.z0 - MILITARY_BASE.z1);
  g.fillStyle = '#475569';
  g.fillRect(MILITARY_RUNWAY.x - MILITARY_RUNWAY.w / 2, MILITARY_RUNWAY.z1, MILITARY_RUNWAY.w, MILITARY_RUNWAY.z0 - MILITARY_RUNWAY.z1);
  // Parked C-130J Super Hercules marker on Fort Price apron (395, -1740)
  g.fillStyle = '#94a3b8';
  g.fillRect(395 - 2.2, -1740 - 15, 4.4, 30);
  g.fillRect(395 - 20, -1740 - 3, 40, 5);
  g.fillRect(395 - 8, -1740 + 10, 16, 3);
  g.save();
  g.strokeStyle = 'rgba(239,68,68,0.85)';
  g.lineWidth = 4;
  g.setLineDash([14, 8]);
  g.strokeRect(MILITARY_AIRSPACE.x0, MILITARY_AIRSPACE.z1, MILITARY_AIRSPACE.x1 - MILITARY_AIRSPACE.x0, MILITARY_AIRSPACE.z0 - MILITARY_AIRSPACE.z1);
  g.restore();
  for (const rw of RUNWAYS) { g.fillStyle = '#2b2e35'; g.fillRect(rw.x - rw.w / 2, rw.z1, rw.w, rw.z0 - rw.z1);
    g.strokeStyle = '#e8e8e8'; g.lineWidth = 1.2; g.setLineDash([10, 8]); g.beginPath(); g.moveTo(rw.x, rw.z0 - 12); g.lineTo(rw.x, rw.z1 + 12); g.stroke(); g.setLineDash([]);
    g.fillStyle = '#e8e8e8'; for (const zz of [rw.z0 - 6, rw.z1 + 2]) for (let k = -3; k <= 3; k++) if (k) g.fillRect(rw.x + k * (rw.w / 8) - 1, zz, 2, 4); }
  g.fillStyle = '#6c7280'; for (const l of LANDMARKS) if (/hangar|control-tower/.test(l.model)) { const f = FOOT[l.model]; if (f) { g.save(); g.translate(l.x, l.z); g.rotate(-l.rotY); g.fillRect(-f[0] / 2, -f[1] / 2, f[0], f[1]); g.restore(); } }
  g.strokeStyle = 'rgba(200,205,215,0.45)'; g.lineWidth = 1; g.setLineDash([3, 3]); g.strokeRect(AIRPORT.x0, AIRPORT.z1, AIRPORT.x1 - AIRPORT.x0, AIRPORT.z0 - AIRPORT.z1); g.setLineDash([]);
  // connected marina piers & access walkways across all coastal districts
  void MARINA_SLIPS;
  for (const d of getMarinaDocks()) {
    g.strokeStyle = '#6c727d'; g.lineWidth = 4; g.beginPath(); g.moveTo(d.roadX, d.roadZ); g.lineTo(d.landX, d.landZ); g.stroke();
    g.strokeStyle = '#b89468'; g.lineWidth = 3.5; g.beginPath(); g.moveTo(d.landX, d.landZ); g.lineTo(d.seaX, d.seaZ); g.stroke();
  }
  // roads: casings, then fills, by hierarchy (locals under avenues under highways); cul-de-sac bulbs
  const line = (pts: [number, number][], w: number, col: string, dash?: number[]) => { if (pts.length < 2) return; g.beginPath(); pts.forEach(([x, z], i) => (i ? g.lineTo(x, z) : g.moveTo(x, z))); g.lineWidth = w; g.strokeStyle = col; g.setLineDash(dash ?? []); g.stroke(); g.setLineDash([]); };
  const sorted = [...ROADS].sort((a, b) => roadClass(b) - roadClass(a));
  const bulbR = (r: Road) => Math.max(9, r.w * 1.25);
  for (const r of sorted) { line(rpts(r), RW[roadClass(r)] + 3, CAS[roadClass(r)]); if (r.bulb) { const e = r.pts[r.pts.length - 1]; g.beginPath(); g.arc(e.x, e.z, bulbR(r) + 1.5, 0, 7); g.fillStyle = CAS[2]; g.fill(); } }
  for (const r of sorted) { line(rpts(r), RW[roadClass(r)], RC[roadClass(r)]); if (r.bulb) { const e = r.pts[r.pts.length - 1]; g.beginPath(); g.arc(e.x, e.z, bulbR(r), 0, 7); g.fillStyle = RC[2]; g.fill(); } }
  // bridges + the elevated expressway: a pale deck with dark edges; the Crown Bridge towers
  g.lineCap = 'butt';
  for (const r of ROADS) for (const kind of [DECK_BRIDGE, DECK_ELEVATED]) for (const [a, b] of deckRuns(r, kind)) { const p = rpts(r, a, b); const w = RW[roadClass(r)]; line(p, w + 7, '#101114'); line(p, w + 4.5, kind === DECK_BRIDGE ? '#d9d4c7' : '#b8b2a6'); line(p, w, RC[roadClass(r)]); }
  g.lineCap = 'round';
  g.fillStyle = '#d9d4c7'; for (const tz of CROWN_BRIDGE.towers) for (const sx of [-10, 10]) g.fillRect(CROWN_BRIDGE.x + sx - 2.2, tz - 2.2, 4.4, 4.4);
  // tunnels: the road goes dashed under the ridge
  for (const r of ROADS) for (const [a, b] of deckRuns(r, DECK_TUNNEL)) { const p = rpts(r, a, b); line(p, RW[roadClass(r)] + 3, '#2a2c31'); line(p, RW[roadClass(r)] - 3, RC[roadClass(r)], [5, 5]); }
  // Mount Price Ridge: Crystal Lake, Paved Mountain Highway, Dashed Off-Road Trails & Summit Deck
  g.save();
  g.beginPath(); g.ellipse(MOUNTAIN_LAKE.x, MOUNTAIN_LAKE.z, MOUNTAIN_LAKE.rx * 0.92, MOUNTAIN_LAKE.rz * 0.92, 0, 0, Math.PI * 2);
  g.fillStyle = '#2488b0'; g.fill();
  g.lineWidth = 3; g.strokeStyle = '#6fd4f0'; g.stroke();
  // Paved Mount Price Highway
  const mPts: [number, number][] = MOUNTAIN_ROAD.pts.map((p) => [p.x, p.z]);
  line(mPts, 13, '#101114'); line(mPts, 9, '#d6b45a');
  // Off-Road Trails (dashed)
  for (const tr of MOUNTAIN_TRAILS) {
    const tPts: [number, number][] = tr.pts.map((p) => [p.x, p.z]);
    const col = tr.surface === 'mud' ? '#8c603e' : tr.surface === 'rock' ? '#b8b2a8' : tr.surface === 'gravel' ? '#d4b483' : '#b88854';
    line(tPts, 5.5, col, [10, 8]);
  }
  // Summit Observation Deck
  g.beginPath(); g.arc(MOUNTAIN_SUMMIT.x, MOUNTAIN_SUMMIT.z, MOUNTAIN_SUMMIT.deckRadius, 0, Math.PI * 2);
  g.fillStyle = '#585c66'; g.fill(); g.lineWidth = 3; g.strokeStyle = '#FFD23F'; g.stroke();
  g.restore();
  g.setTransform(1, 0, 0, 1, 0, 0); base = c; return c;
}
/** kept for older callers (lock badges on the HUD) */
export function pill(g: CanvasRenderingContext2D, x: number, y: number, text: string, bg: string, fg = '#fff', fs = 12, sub?: string) {
  g.font = `800 ${fs}px system-ui, sans-serif`; let w = g.measureText(text).width; if (sub) { g.font = `600 ${Math.round(fs * 0.78)}px system-ui, sans-serif`; w = Math.max(w, g.measureText(sub).width); }
  const pw = w + fs * 1.2, ph = sub ? fs * 2.6 : fs * 1.7; g.beginPath(); g.roundRect(x - pw / 2, y - ph / 2, pw, ph, Math.min(8, ph / 2)); g.fillStyle = bg; g.fill();
  g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = fg; g.font = `800 ${fs}px system-ui, sans-serif`; g.fillText(text, x, sub ? y - fs * 0.5 : y + 0.5);
  if (sub) { g.font = `600 ${Math.round(fs * 0.78)}px system-ui, sans-serif`; g.fillStyle = 'rgba(255,255,255,0.85)'; g.fillText(sub, x, y + fs * 0.62); }
}
type Rect = [number, number, number, number];
const hit = (a: Rect, b: Rect) => a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1];
/** last frame's tappable things on the full map (district labels, POI clusters) for WorldMap's hit-testing */
export const mapHits: { districts: { id: DistrictId; r: Rect }[]; clusters: { x: number; z: number; n: number; r: Rect }[] } = { districts: [], clusters: [] };
/** water names, placed only where the point really is water */
const WATER_LABELS: [string, number, number, number][] = (() => { const out: [string, number, number, number][] = []; const cand: [string, number, number, number][] = [['Crown Strait', -760, -1190, 0], ['Crown Strait', -900, -1200, 0], ['Sunset Sea', -1750, -400, -Math.PI / 2], ['Sunset Sea', -1650, 200, -Math.PI / 2], ['Elite Sound', 900, -1200, 0], ['Elite Sound', 700, -1300, 0], ['Harbor Bay', 1400, 300, Math.PI / 2], ['Harbor Bay', 1600, -200, Math.PI / 2], ['Billionaire Bay', -760, -2050, 0]];
  const seen = new Set<string>(); for (const c of cand) if (!seen.has(c[0]) && terrainY(c[1], c[2]) < WATER_Y - 1) { seen.add(c[0]); out.push(c); }
  const m = RIVER_PTS[Math.floor(RIVER_PTS.length * 0.45)]; if (m) out.push([RIVER.name, m.x, m.z + 0.5, 0]); return out; })();
export function drawMap(g: CanvasRenderingContext2D, v: MapView, st: MapState, mini: boolean) {
  const { W, H } = v; const cs = Math.cos(v.rot), sn = Math.sin(v.rot);
  const T = (x: number, z: number): [number, number] => { const dx = (x - v.cx) * v.s, dz = (z - v.cz) * v.s; return [W / 2 + dx * cs - dz * sn, H / 2 + dx * sn + dz * cs]; };
  g.fillStyle = '#18324f'; g.fillRect(0, 0, W, H);
  g.save(); g.translate(W / 2, H / 2); g.rotate(v.rot); g.scale(v.s, v.s); g.translate(-v.cx, -v.cz);
  g.imageSmoothingEnabled = true; g.drawImage(baseLayer(), X0, Z0, WW, WH);
  if (st.selected) { const P = DISTRICT_POLY[st.selected]; if (P?.length) { g.beginPath(); P.forEach((p, k) => (k ? g.lineTo(p.x, p.z) : g.moveTo(p.x, p.z))); g.closePath(); g.fillStyle = 'rgba(255,255,255,0.07)'; g.fill(); } }
  const path = (pts: [number, number][], col: string, w: number) => { g.beginPath(); pts.forEach(([x, z], i) => (i ? g.lineTo(x, z) : g.moveTo(x, z))); g.lineWidth = w / v.s; g.strokeStyle = col; g.lineCap = 'round'; g.lineJoin = 'round'; g.stroke(); };
  if (st.mission?.length) { path(st.mission, 'rgba(0,0,0,0.65)', mini ? 7 : 9); path(st.mission, '#FFC93C', mini ? 4 : 5.5); }
  if (st.route?.length) { path(st.route, 'rgba(0,0,0,0.65)', mini ? 7 : 9); path(st.route, st.routeColor ?? '#FF4FD8', mini ? 4 : 5.5); }
  g.restore();
  const used: Rect[] = []; const free = (r: Rect) => !used.some((u) => hit(u, r)); mapHits.districts = []; mapHits.clusters = [];
  const text = (s: string, x: number, y: number, font: string, fill: string, halo = 'rgba(14,15,18,0.92)', rot = 0, force = false): boolean => {
    g.font = font; const w = g.measureText(s).width; const fs = parseFloat(font.replace(/^\D*\d+\s/, '')) || 12; const hw = rot ? fs / 2 + 2 : w / 2 + 2, hh = rot ? w / 2 + 2 : fs / 2 + 2; const r: Rect = [x - hw, y - hh, x + hw, y + hh];
    if (!force && !free(r)) return false; used.push(r); g.save(); g.translate(x, y); g.rotate(rot); g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round'; g.lineWidth = 3.5; g.strokeStyle = halo; g.strokeText(s, 0, 0); g.fillStyle = fill; g.fillText(s, 0, 0); g.restore(); return true; };
  const onScreen = (x: number, y: number, m = 0) => x > -m && y > -m && x < W + m && y < H + m;
  // t967: the irregular district borders (dashed, in the inner district's colour), drawn over land only
  if (v.s > 0.2) for (const k of Object.keys(BORDERS)) { const B = BORDERS[k]; const inner = [B.a, B.b].map((id) => DISTRICTS.find((q) => q.id === id)).filter(Boolean).sort((p, q) => q!.ord - p!.ord)[0]; if (!inner) continue; g.save(); g.setLineDash([6, 5]); g.lineWidth = Math.max(1.2, Math.min(2.6, 2 * v.s)); g.strokeStyle = inner.color + 'b0'; g.beginPath(); let pen = false;
    for (const p of B.pts) { const [px, py] = T(p.x, p.z); const land = terrainY(p.x, p.z) > WATER_Y + 0.2; if (land && pen) g.lineTo(px, py); else if (land) g.moveTo(px, py); pen = land; } g.stroke(); g.restore(); }
  // Mount Price Ridge & Summit label on full map only (minimap stays clean with zero clipped summit text)
  if (!mini) { const [sx, sy] = T(MOUNTAIN_SUMMIT.x, MOUNTAIN_SUMMIT.z); if (onScreen(sx, sy, 80)) { text('🏔 MOUNT PRICE SUMMIT (380m)', sx, sy - 16, '800 12px system-ui, sans-serif', '#FFD23F', 'rgba(10,12,18,0.92)', 0, true); } }
  // lock checkpoints: a red barrier across every gate road + a lock badge with the price on the main gate of each district
  { const badged = new Set<string>(); for (const gt of GATES) { const d = DISTRICTS.find((q) => q.id === gt.district)!; if (!d || d.ord === 0 || st.unlocked.has(gt.district)) continue; const [px, py] = T(gt.x, gt.z); if (!onScreen(px, py, 30)) continue;
    const k = Math.max(5, gt.half * v.s); const ang = -gt.heading + v.rot; const cx = Math.cos(ang) * k, cy = Math.sin(ang) * k; g.lineWidth = 3; g.strokeStyle = '#ff4a5c'; g.beginPath(); g.moveTo(px - cx, py - cy); g.lineTo(px + cx, py + cy); g.stroke();
    if (!mini && !badged.has(gt.district) && (gt.road.kind === 'highway' || gt.road.kind === 'avenue' || gt.district === 'island')) { badged.add(gt.district); g.beginPath(); g.arc(px, py, 9, 0, 7); g.fillStyle = '#2a0e14'; g.fill(); g.lineWidth = 1.5; g.strokeStyle = '#ff4a5c'; g.stroke(); g.font = '10px system-ui, "Apple Color Emoji", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#fff'; g.fillText('🔒', px, py + 0.5); used.push([px - 10, py - 10, px + 10, py + 10]);
      text(`${money(d.required)}`, px + 34, py, '800 11px system-ui, sans-serif', '#ff8a96'); } } }
  if (AIRPORT_GATE_ON && !st.unlocked.has('airport')) { const [px, py] = T(AIRPORT_GATE.x, AIRPORT_GATE.z); if (onScreen(px, py, 30)) { g.lineWidth = 3; g.strokeStyle = '#ff4a5c'; g.beginPath(); g.moveTo(px, py - Math.max(5, 9 * v.s)); g.lineTo(px, py + Math.max(5, 9 * v.s)); g.stroke(); } }
  // the player first (always visible, reserves its space)
  const showP = st.showPlayer !== false; const [ppx, ppy] = T(st.player.x, st.player.z); if (showP) used.push([ppx - 14, ppy - 14, ppx + 14, ppy + 14]);
  if (st.target) { const [px, py] = T(st.target.x, st.target.z); used.push([px - 10, py - 26, px + 10, py + 2]); }
  // names set into the map: districts, water, areas (full map only; the minimap stays clean)
  if (!mini) {
    const big = Math.round(Math.max(11, Math.min(22, 15 * Math.sqrt(v.s / 0.55))));
    for (const id of DISTRICT_ORDER) { const d = DISTRICTS.find((q) => q.id === id)!; const [lx, lz] = DISTRICT_LABEL[id]; let [px, py] = T(lx, lz); if (!onScreen(px, py, 80)) continue;
      const locked = d.ord > 0 && !st.unlocked.has(id); const nm = d.name.toUpperCase().split('').join('\u200A'); g.font = `900 ${big}px system-ui, sans-serif`; { const hw = g.measureText(`${locked ? '🔒 ' : ''}${nm}`).width / 2 + 8; px = Math.max(hw, Math.min(W - hw, px)); }
      if (text(`${locked ? '🔒 ' : ''}${nm}`, px, py, `900 ${big}px system-ui, sans-serif`, locked ? 'rgba(255,190,200,0.92)' : 'rgba(236,240,248,0.9)', 'rgba(10,11,14,0.85)', 0, true)) {
        g.font = `900 ${big}px system-ui, sans-serif`; const w = g.measureText(`${locked ? '🔒 ' : ''}${nm}`).width; mapHits.districts.push({ id, r: [px - w / 2 - 8, py - big, px + w / 2 + 8, py + big * 1.9] });
        text(locked ? `${money(d.required)} net worth · ${gateInfo(d, st.netWorth).pct}%` : id === 'starter' ? 'Home' : 'Unlocked', px, py + big * 0.95, `700 ${Math.round(big * 0.62)}px system-ui, sans-serif`, locked ? '#ff9aa6' : 'rgba(150,220,170,0.9)'); } }
    for (const [n, x, z, rot] of WATER_LABELS) { const [px, py] = T(x, z); if (onScreen(px, py)) text(n, px, py, `italic 600 ${Math.round(big * 0.66)}px Georgia, serif`, '#9fc6ea', 'rgba(16,40,66,0.9)', rot + v.rot); }
    if (v.s > 0.3) for (const a of AREAS) { if (a.kind === 'beach' || a.kind === 'reserved') continue; let cx = 0, cz = 0; for (const p of a.poly) { cx += p.x; cz += p.z; } cx /= a.poly.length; cz /= a.poly.length; const [px, py] = T(cx, cz); if (onScreen(px, py)) text(a.name, px, py, `700 ${Math.round(big * 0.56)}px system-ui, sans-serif`, '#d9dce4'); }
    if (v.s > 1.2) for (const rw of RUNWAYS) { const [px, py] = T(rw.x, rw.z0 - 40); if (onScreen(px, py)) text(`Runway ${rw.name}`, px, py, '700 10px system-ui, sans-serif', '#d9dce4'); }
    // street names along the roads when zoomed in (at the visible middle, rotated with the road)
    if (v.s >= 0.9) for (const r of ROADS) { if (r.bulb && v.s < 1.4) continue; const vis: number[] = []; for (let i = 0; i < r.pts.length; i++) { const [px, py] = T(r.pts[i].x, r.pts[i].z); if (onScreen(px, py, -30)) vis.push(i); } if (!vis.length) continue;
      const i = vis[Math.floor(vis.length / 2)]; const a = r.pts[Math.max(0, i - 1)], b = r.pts[Math.min(r.pts.length - 1, i + 1)]; const [px, py] = T(r.pts[i].x, r.pts[i].z); const [qx, qy] = T(b.x, b.z), [ox, oy] = T(a.x, a.z); let rot = Math.atan2(qy - oy, qx - ox); if (rot > Math.PI / 2) rot -= Math.PI; if (rot < -Math.PI / 2) rot += Math.PI;
      text(r.name, px, py, '600 10px system-ui, sans-serif', '#f2f3f6', 'rgba(14,15,18,0.95)', rot); }
  }
  // POIs, filtered, then clustered in screen space (greedy, by priority)
  const cell = mini ? 16 : v.s < 0.45 ? 40 : 26; const pois = st.pois.filter((p) => !st.hidden?.has(p.kind) && !(p.kind === 'hunt' && !mini && v.s < 0.5));
  const groups: { x: number; y: number; items: Poi[] }[] = [];
  for (const p of [...pois].sort((a, b) => (a.kind === 'job' ? -1 : 0) - (b.kind === 'job' ? -1 : 0))) { const [px, py] = T(p.x, p.z); if (!onScreen(px, py, 20)) continue;
    const gq = p.kind === 'job' ? undefined : groups.find((q) => q.items[0].kind !== 'job' && Math.hypot(q.x - px, q.y - py) < cell); if (gq) gq.items.push(p); else groups.push({ x: px, y: py, items: [p] }); }
  for (const q of groups) { const p = q.items[0]; const r = mini ? 7.5 : 10;
    if (q.items.length > 1) { const rr = r + 2; g.beginPath(); g.arc(q.x + 3, q.y - 3, rr, 0, 7); g.fillStyle = 'rgba(30,33,40,0.9)'; g.fill(); g.lineWidth = 1.5; g.strokeStyle = 'rgba(255,255,255,0.7)'; g.stroke();
      g.beginPath(); g.arc(q.x, q.y, rr, 0, 7); g.fillStyle = p.color; g.fill(); g.lineWidth = 1.8; g.strokeStyle = '#fff'; g.stroke();
      g.font = `${Math.round(rr * 1.0)}px system-ui, "Apple Color Emoji", "Segoe UI Emoji", sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#fff'; g.fillText(p.glyph, q.x, q.y + 0.5);
      const bx = q.x + rr * 0.8, by = q.y - rr * 0.8; g.beginPath(); g.arc(bx, by, mini ? 5.5 : 7, 0, 7); g.fillStyle = '#e8eaf0'; g.fill(); g.font = `900 ${mini ? 8 : 10}px system-ui, sans-serif`; g.fillStyle = '#14161a'; g.fillText(String(q.items.length), bx, by + 0.5);
      used.push([q.x - rr, q.y - rr, q.x + rr, q.y + rr]); if (!mini) { const w = screenToWorld(v, q.x, q.y); mapHits.clusters.push({ x: w.x, z: w.z, n: q.items.length, r: [q.x - rr - 4, q.y - rr - 4, q.x + rr + 4, q.y + rr + 4] }); } continue; }
    g.beginPath(); g.arc(q.x, q.y, r, 0, 7); g.globalAlpha = p.dim ? 0.6 : 1; g.fillStyle = p.dim ? 'rgba(40,44,60,0.9)' : p.color; g.fill(); g.lineWidth = 1.8; g.strokeStyle = '#fff'; g.stroke();
    g.font = `${Math.round(r * 1.05)}px system-ui, "Apple Color Emoji", "Segoe UI Emoji", sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#fff'; g.fillText(p.glyph, q.x, q.y + 0.5); g.globalAlpha = 1;
    used.push([q.x - r, q.y - r, q.x + r, q.y + r]); }
  if (!mini && v.s > 0.45) for (const q of groups) if (q.items.length === 1 && q.items[0].label) text(q.items[0].label!, q.x, q.y + 19, '700 10.5px system-ui, sans-serif', '#E6ECFF');
  if (st.target) { const [px, py] = T(st.target.x, st.target.z); g.beginPath(); g.moveTo(px, py); g.arc(px, py - 14, 8, Math.PI * 0.75, Math.PI * 2.25); g.closePath(); g.fillStyle = st.target.color; g.fill(); g.lineWidth = 2; g.strokeStyle = '#fff'; g.stroke(); }
  if (st.car) { const [px, py] = T(st.car.x, st.car.z); g.beginPath(); g.arc(px, py, mini ? 5 : 7, 0, 7); g.fillStyle = '#4CD07D'; g.fill(); g.lineWidth = 2; g.strokeStyle = '#0a1322'; g.stroke(); }
  // player arrow, pointing where the player faces in 3D (+ heading cone on the minimap)
  if (showP) { const ang = -st.player.heading + v.rot;
    g.save(); g.translate(ppx, ppy); g.rotate(ang);
    if (mini) { const gr = g.createRadialGradient(0, 0, 4, 0, 0, 70); gr.addColorStop(0, 'rgba(255,214,90,0.45)'); gr.addColorStop(1, 'rgba(255,214,90,0)'); g.beginPath(); g.moveTo(0, 0); g.arc(0, 0, 70, -Math.PI / 2 - 0.42, -Math.PI / 2 + 0.42); g.closePath(); g.fillStyle = gr; g.fill(); }
    const k = mini ? 1 : 1.25; g.beginPath(); g.moveTo(0, -11 * k); g.lineTo(8 * k, 9 * k); g.lineTo(0, 4 * k); g.lineTo(-8 * k, 9 * k); g.closePath(); g.fillStyle = '#fff'; g.fill(); g.lineWidth = 2; g.strokeStyle = '#0a1322'; g.stroke(); g.restore(); }
}
/** screen -> world for hit-testing taps on the full map */
export function screenToWorld(v: MapView, sx: number, sy: number): { x: number; z: number } {
  const dx = sx - v.W / 2, dy = sy - v.H / 2; const cs = Math.cos(-v.rot), sn = Math.sin(-v.rot); return { x: v.cx + (dx * cs - dy * sn) / v.s, z: v.cz + (dx * sn + dy * cs) / v.s };
}
export const fmtDist = (m: number) => (m >= 1000 ? `${(m / 1000).toFixed(1)} km` : `${Math.round(m / 10) * 10} m`);
