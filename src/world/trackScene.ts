/**
 * PRICELIFE WORLD speedway 3D (David t1025u): builds the whole facility from track.ts into the scene's `overlay` group.
 * Everything is draped on the real ground (surfaceY, the surface the wheels roll on), merged into a few meshes or
 * instanced (asphalt, markings, kerbs, walls, tyre walls, poles, spectators), shares its materials, casts no shadows and
 * is drawn once: ~40 draw calls, no per-frame work except the start lights, flags and (high quality) a spectator wave.
 * Barriers and buildings also register static colliders, so the player and the AI hit the same walls. Procedural only
 * (no files, no downloads, no third-party art): CC0-clean by construction.
 */
import * as THREE from 'three';
import type { WorldScene, WorldQuality } from './scene';
import { gapped as gappedAt, trackColliders, pitWallPieces, wallStretch } from './trackColliders';
import { surfaceY, rng } from './layout';
import { track, layout, inRect, HALF_W, KERB_W, WALL_OFF, TRACK_W } from './track';
import { toLocal, toWorld, TRACK_PLACEMENT } from './trackSite';

const GY = (x: number, z: number) => surfaceY(x, z);
const C = (c: string) => new THREE.Color(c);
type Geo = THREE.BufferGeometry;

/** ribbon along a polyline between lateral offsets offL..offR (right-hand = +), draped on the ground; colour per segment (null = skip) */
function ribbon(pts: { x: number; z: number; h: number }[], offL: number, offR: number, up: number, color: (i: number) => THREE.Color | null, closed = true): Geo {
  const n = pts.length; const pos: number[] = [], clr: number[] = [], idx: number[] = []; let v = 0; const segs = closed ? n : n - 1; const m = Math.max(1, Math.ceil((offR - offL) / 3.6)); // lateral cells follow the 5 m terrain lattice
  for (let i = 0; i < segs; i++) { const c = color(i); if (!c) continue; const a = pts[i], b = pts[(i + 1) % n];
    for (let k = 0; k < m; k++) { const o0 = offL + ((offR - offL) * k) / m, o1 = offL + ((offR - offL) * (k + 1)) / m;
      for (const [p, o] of [[a, o0], [a, o1], [b, o0], [b, o1]] as const) { const x = p.x + Math.cos(p.h) * o, z = p.z - Math.sin(p.h) * o; pos.push(x, GY(x, z) + up, z); clr.push(c.r, c.g, c.b); }
      idx.push(v, v + 1, v + 2, v + 1, v + 3, v + 2); v += 4; } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(clr, 3)); g.setIndex(idx); g.computeVertexNormals(); return g;
}
/** vertical fence ribbon (ground + h0 .. ground + h1) at lateral offset `off` */
function wall(pts: { x: number; z: number; h: number }[], off: number, h0: number, h1: number, color: THREE.Color, skip?: (i: number) => boolean): Geo {
  const pos: number[] = [], clr: number[] = [], idx: number[] = []; let v = 0; const n = pts.length;
  for (let i = 0; i < n; i++) { if (skip?.(i)) continue; const a = pts[i], b = pts[(i + 1) % n]; const q = [[a, h0], [a, h1], [b, h0], [b, h1]] as const;
    for (const [p, y] of q) { const x = p.x + Math.cos(p.h) * off, z = p.z - Math.sin(p.h) * off; pos.push(x, GY(x, z) + y, z); clr.push(color.r, color.g, color.b); } idx.push(v, v + 1, v + 2, v + 1, v + 3, v + 2); v += 4; }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(clr, 3)); g.setIndex(idx); g.computeVertexNormals(); return g;
}
const paint = (g: Geo, c: THREE.Color) => { const k = g.attributes.position.count; const a = new Float32Array(k * 3); for (let i = 0; i < k; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; } g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g; };
function merge(geos: Geo[]): Geo {
  const gs = geos.filter((g) => g.attributes.position.count).map((g) => (g.index ? g.toNonIndexed() : g)); let cnt = 0; for (const g of gs) cnt += g.attributes.position.count;
  const pos = new Float32Array(cnt * 3), nor = new Float32Array(cnt * 3), clr = new Float32Array(cnt * 3).fill(1); let o = 0;
  for (const g of gs) { pos.set(g.attributes.position.array as Float32Array, o * 3); if (g.attributes.normal) nor.set(g.attributes.normal.array as Float32Array, o * 3); if (g.attributes.color) clr.set(g.attributes.color.array as Float32Array, o * 3); o += g.attributes.position.count; }
  const m = new THREE.BufferGeometry(); m.setAttribute('position', new THREE.BufferAttribute(pos, 3)); m.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); m.setAttribute('color', new THREE.BufferAttribute(clr, 3)); return m;
}
/** a coloured box (w across, h tall, d along its heading) sitting on `y0`, placed at world (x, z) with heading h (front = -Z local) */
function bx(w: number, h: number, d: number, x: number, y0: number, z: number, hd: number, c: THREE.Color, ox = 0, oz = 0, oy = 0): Geo {
  const g = new THREE.BoxGeometry(w, h, d); g.translate(ox, oy + h / 2, oz); g.rotateY(hd); g.translate(x, y0, z); return paint(g, c);
}
function canvasTex(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void) { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d')!); const t = new THREE.CanvasTexture(c); t.anisotropy = 4; t.colorSpace = THREE.SRGBColorSpace; return { tex: t, canvas: c }; }
const glowText = (g: CanvasRenderingContext2D, text: string, x: number, y: number, size: number, color: string, align: CanvasTextAlign = 'center') => { g.font = `900 ${size}px system-ui, sans-serif`; g.textAlign = align; g.textBaseline = 'middle'; g.shadowColor = color; g.shadowBlur = size * 0.4; g.fillStyle = '#fff'; g.fillText(text, x, y); g.shadowBlur = 0; };

export interface TrackScene {
  /** start lights: 0 off, 1..5 that many red, 6 green (GO) */
  setLights(n: number): void;
  /** timing board + big leaderboard */
  setBoard(title: string, lines: { l: string; r: string; c?: string }[]): void;
  /** glowing pad + beam on a grid slot (the player's), null to hide */
  highlightSlot(i: number | null): void;
  /** the next checkpoint gate: an arch of light over the track (null hides it); final = the finish line (gold) */
  showGate(g: { x: number; z: number; h: number } | null, final?: boolean, after?: { x: number; z: number; h: number } | null, afterFinal?: boolean): void;
  kioskPoint: { x: number; z: number };
  dispose(): void;
}
const SPEC_COUNT: Record<WorldQuality, number> = { 'optimized-high': 160, high: 240, ultra: 360 };

export function buildTrackScene(scene: WorldScene, quality: WorldQuality): TrackScene {
  const T = track(); const P = T.pts; const n = P.length; const root = new THREE.Group(); root.name = 'speedway'; scene.overlay.add(root);
  const dispo: { dispose(): void }[] = []; const D = <X extends { dispose(): void }>(x: X) => { dispo.push(x); return x; };
  const addMesh = (g: Geo, m: THREE.Material, order = 0) => { const me = new THREE.Mesh(D(g), m); me.frustumCulled = false; me.renderOrder = order; root.add(me); return me; };
  const lit = D(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, metalness: 0.05 }));
  const flat = D(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
  const marks = D(new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }));
  const glow = D(new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }));
  const ASPH = C('#2a2833'), ASPH2 = C('#312e3c'), PIT = C('#3a3746'), WHITE = C('#e8e8f2'), RED = C('#d6283a'), GRAVEL = C('#8d7d66'), CONC = C('#bdbacb'), CONC2 = C('#9692a9');
  const NEON = { purple: C('#B07BFF'), blue: C('#22E6FF'), gold: C('#FFD23F'), mag: C('#FF3FD0') };
  const W = toWorld;
  const gapped = gappedAt;

  // ---------- asphalt, kerbs, run-off, markings
  addMesh(ribbon(P, -HALF_W, HALF_W, 0.1, (i) => (Math.floor(i / 6) % 2 ? ASPH : ASPH2)), flat, 1);
  const corner = (i: number) => Math.abs(P[i].k) > 0.018;
  { const k: Geo[] = [];
    for (const side of [-1, 1]) { const a = side * HALF_W, b = side * (HALF_W + KERB_W), g0 = side * (HALF_W + KERB_W), g1 = side * WALL_OFF;
      k.push(ribbon(P, Math.min(a, b), Math.max(a, b), 0.13, (i) => (gapped(i, side) ? null : corner(i) ? (i % 2 ? RED : WHITE) : WHITE)));
      k.push(ribbon(P, Math.min(g0, g1), Math.max(g0, g1), 0.07, (i) => (!gapped(i, side) && corner(i) && Math.sign(P[i].k) === side ? GRAVEL : null))); } // gravel trap on the OUTSIDE of corners
    addMesh(merge(k), flat, 2); }
  { const m: Geo[] = [];
    for (const side of [-1, 1]) m.push(ribbon(P, side * (HALF_W - 0.75), side * (HALF_W - 0.5), 0.14, () => WHITE));
    m.push(ribbon(P, -0.09, 0.09, 0.14, (i) => (Math.floor(i / 4) % 2 ? null : C('#8f8da3'))));
    const hairs: number[] = []; for (let i = 0; i < n; i++) if (Math.abs(P[i].k) > 0.065 && !hairs.some((j) => Math.min(Math.abs(i - j), n - Math.abs(i - j)) < 60)) hairs.push(i);
    for (const hi of hairs) for (const back of [52, 34, 16]) { const i = (hi - Math.round(back / T.ds) + n) % n; m.push(ribbon([P[i], P[(i + 1) % n]], -HALF_W + 0.8, HALF_W - 0.8, 0.15, () => WHITE, false)); }
    for (const g of T.grid) { const fx = -Math.sin(g.h), fz = -Math.cos(g.h), rx = Math.cos(g.h), rz = -Math.sin(g.h);
      const q = (cx: number, cz: number, w: number, d: number) => { const geo = new THREE.PlaneGeometry(w, d); geo.rotateX(-Math.PI / 2); geo.rotateY(g.h); geo.translate(cx, GY(cx, cz) + 0.16, cz); return paint(geo, WHITE); };
      m.push(q(g.x - fx * 2.8, g.z - fz * 2.8, 2.7, 0.2), q(g.x + rx * 1.35, g.z + rz * 1.35 - fz * 0.2, 0.2, 5.4), q(g.x - rx * 1.35, g.z - rz * 1.35 - fz * 0.2, 0.2, 5.4)); }
    addMesh(merge(m), marks, 3); }
  { const { tex } = canvasTex(256, 64, (g) => { for (let y = 0; y < 4; y++) for (let x = 0; x < 16; x++) { g.fillStyle = (x + y) % 2 ? '#fff' : '#111'; g.fillRect(x * 16, y * 16, 16, 16); } }); D(tex);
    const s = P[0]; const geo = new THREE.PlaneGeometry(TRACK_W, 2.6); geo.rotateX(-Math.PI / 2); geo.rotateY(s.h); geo.translate(s.x, GY(s.x, s.z) + 0.17, s.z);
    const m = new THREE.Mesh(D(geo), D(new THREE.MeshBasicMaterial({ map: tex, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6 }))); m.renderOrder = 4; m.frustumCulled = false; root.add(m); }

  // ---------- pit lane, grid apron, entrance road, parking lot
  const rect = (x0: number, z0: number, x1: number, z1: number, c: THREE.Color, up = 0.1): Geo => { // subdivided every 4 m so it follows the terrain lattice (a 4-vertex quad would cut into slopes)
    const nx = Math.max(1, Math.ceil(Math.abs(x1 - x0) / 4)), nz = Math.max(1, Math.ceil(Math.abs(z1 - z0) / 4)); const pos: number[] = [], idx: number[] = [];
    for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) { const q = W(x0 + ((x1 - x0) * i) / nx, z0 + ((z1 - z0) * j) / nz); pos.push(q.x, GY(q.x, q.z) + up, q.z); }
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const a = j * (nx + 1) + i, b2 = a + 1, c2 = a + nx + 1, d = c2 + 1; idx.push(a, c2, b2, b2, c2, d); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); return paint(g, c); };
  const line = (pts: { x: number; z: number }[]) => pts.map((p, i, a) => { const b = a[Math.min(a.length - 1, i + 1)], c = a[Math.max(0, i - 1)]; return { x: p.x, z: p.z, h: Math.atan2(-(b.x - c.x), -(b.z - c.z)) }; });
  { const pl = line(T.pitLane), re = line(T.pitEntry);
    const g: Geo[] = [ribbon(pl, -4.2, 4.2, 0.1, () => PIT, false), ribbon(pl, 3.7, 3.95, 0.14, () => NEON.gold, false), ribbon(pl, -3.95, -3.7, 0.14, () => NEON.gold, false), ribbon(re, -4.6, 4.6, 0.1, () => PIT, false)];
    for (const r of layout().aprons) g.push(rect(r[0], r[1], r[2], r[3], PIT)); if (TRACK_PLACEMENT.id === 'eastside') g.push(rect(-24.4, 2, -24, 56, NEON.gold, 0.14));
    const pk = T.parking; const pc = toLocal(pk.x, pk.z); const x0 = pc.x - pk.w / 2, x1 = pc.x + pk.w / 2, z0 = pc.z - pk.d / 2, z1 = pc.z + pk.d / 2; g.push(rect(x0, z0, x1, z1, C('#35323f')));
    for (let k = 0; k <= 10; k++) { const x = x0 + 2 + k * ((pk.w - 4) / 10); g.push(rect(x - 0.1, z0 + 2, x + 0.1, z0 + 9, WHITE, 0.14), rect(x - 0.1, z1 - 9, x + 0.1, z1 - 2, WHITE, 0.14)); }
    g.push(rect(x0, z0 - 0.4, x1, z0 + 0.4, NEON.purple, 0.14)); // purple lip where the lot meets 2nd Street
    addMesh(merge(g), flat, 1); }

  // ---------- barriers (collidable), tyre walls, neon top strips, catch fence
  const wallN = (side: number) => { const out: number[] = []; for (let i = 0; i < n; i += 3) if (!gapped(i, side)) out.push(i); return out; };
  { const L = 6.15, thick = 0.8, hgt = 1.08; const geo = paint(new THREE.BoxGeometry(thick, hgt, L), C('#ffffff')); geo.translate(0, hgt / 2, 0);
    const list: { x: number; z: number; h: number; c: THREE.Color; sz?: number }[] = []; const tyres: { x: number; z: number; h: number; c: THREE.Color }[] = [];
    for (const side of [-1, 1]) for (const i of wallN(side)) { const j = (i + 1) % n; const p = P[j]; const x = p.x + Math.cos(p.h) * side * WALL_OFF, z = p.z - Math.sin(p.h) * side * WALL_OFF;
      list.push({ x, z, h: p.h, c: (i / 3) % 2 ? CONC : CONC2, sz: wallStretch(p.k, side) });       if (Math.abs(p.k) > 0.02 && Math.sign(p.k) === side) { const tx = p.x + Math.cos(p.h) * side * (WALL_OFF - 0.95), tz = p.z - Math.sin(p.h) * side * (WALL_OFF - 0.95); tyres.push({ x: tx, z: tz, h: p.h, c: (i / 3) % 2 ? RED : WHITE }); } }
    // pit wall between the pit lane and the track (low, collidable)
    for (const w of pitWallPieces()) list.push({ x: w.x, z: w.z, h: w.h, c: CONC2 });
    const im = new THREE.InstancedMesh(D(geo), lit, list.length); const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), S = new THREE.Vector3(1, 1, 1), E = new THREE.Euler();
    // instanceColor multiplies the (white) vertex colours
    list.forEach((b, i) => { E.set(0, b.h, 0); Q.setFromEuler(E); S.set(1, 1, b.sz ?? 1); M.compose(new THREE.Vector3(b.x, GY(b.x, b.z), b.z), Q, S); im.setMatrixAt(i, M); im.setColorAt(i, b.c); }); im.frustumCulled = false; root.add(im);
    if (tyres.length) { const tg = paint(new THREE.CylinderGeometry(0.46, 0.46, 1.0, 10), C('#ffffff')); tg.translate(0, 0.5, 0); const ti = new THREE.InstancedMesh(D(tg), lit, tyres.length * 4);
      let k = 0; for (const t of tyres) for (let q = 0; q < 4; q++) { const along = (q - 1.5) * 1.5; const fx = -Math.sin(t.h), fz = -Math.cos(t.h); const x = t.x + fx * along, z = t.z + fz * along; M.compose(new THREE.Vector3(x, GY(x, z), z), new THREE.Quaternion(), new THREE.Vector3(1, 1.15, 1)); ti.setMatrixAt(k, M); ti.setColorAt(k, t.c); k++; }
      ti.frustumCulled = false; root.add(ti); }
    // neon strips along the top of the walls: purple on the left, electric blue on the right
    const nl: Geo[] = []; for (const side of [-1, 1]) nl.push(ribbon(P, side * (WALL_OFF - 0.28), side * (WALL_OFF + 0.28), hgt + 0.02, (i) => (gapped(i, side) ? null : side < 0 ? NEON.purple : NEON.blue)));
    addMesh(merge(nl), glow, 3);
    // catch fence along the pit straight (both sides) + the spectator side
    const show = (i: number) => layout().showcase.some((r) => inRect(r, P[i].lx, P[i].lz)); const fz = (i: number, side: number) => !show(i) || gapped(i, side);
    addMesh(merge([wall(P, -WALL_OFF - 0.1, 1.0, 3.8, C('#6dd5ff'), (i) => fz(i, -1)), wall(P, WALL_OFF + 0.1, 1.0, 3.8, C('#6dd5ff'), (i) => fz(i, 1))]), D(new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.12, side: THREE.DoubleSide, depthWrite: false, toneMapped: false })), 5); }

  // ---------- light poles every ~36 m on the outside of the walls
  { const pg = new THREE.CylinderGeometry(0.09, 0.13, 7.6, 6); pg.translate(0, 3.8, 0); const hg = new THREE.BoxGeometry(1.7, 0.18, 0.5); hg.translate(0, 7.55, 0);
    const spots: { x: number; z: number; h: number }[] = []; for (let i = 6; i < n; i += 18) for (const side of [-1, 1]) { if (gapped(i, side)) continue; const p = P[i]; const o = side * (WALL_OFF + 1.6); spots.push({ x: p.x + Math.cos(p.h) * o, z: p.z - Math.sin(p.h) * o, h: p.h + (side > 0 ? 0 : Math.PI) }); }
    const pm = new THREE.InstancedMesh(D(pg), D(new THREE.MeshStandardMaterial({ color: '#4a4660', roughness: 0.6 })), spots.length), hm = new THREE.InstancedMesh(D(hg), D(new THREE.MeshBasicMaterial({ color: '#fff4c8', toneMapped: false })), spots.length); const M = new THREE.Matrix4(), E = new THREE.Euler(), Q = new THREE.Quaternion();
    spots.forEach((s, i) => { E.set(0, s.h, 0); Q.setFromEuler(E); M.compose(new THREE.Vector3(s.x, GY(s.x, s.z), s.z), Q, new THREE.Vector3(1, 1, 1)); pm.setMatrixAt(i, M); hm.setMatrixAt(i, M); }); pm.frustumCulled = hm.frustumCulled = false; root.add(pm, hm); }

  // ---------- pit garages, grandstands, kiosk, board, gate arch
  const solids: Geo[] = []; const glows: Geo[] = []; const specSeats: { x: number; y: number; z: number; h: number }[] = [];
  const teamC = [NEON.purple, NEON.blue, NEON.gold, NEON.mag];
  T.pitBoxes.forEach((b, k) => { const gy = GY(b.x, b.z); const fx = -Math.sin(b.h), fz = -Math.cos(b.h);
    solids.push(bx(10.4, 4.4, 9, b.x, gy - 1, b.z, b.h, C('#2c2742'), 0, 0, 0)); // sunk 1 m so a sloping pad never shows a gap
    solids.push(bx(8.8, 3.1, 0.3, b.x + fx * 4.55, gy, b.z + fz * 4.55, b.h, C('#07050f'), 0, 0, 0));        // dark open bay
    glows.push(bx(9.4, 0.28, 0.2, b.x + fx * 4.62, gy + 3.55, b.z + fz * 4.62, b.h, teamC[k % 4]));            // neon lintel
    solids.push(bx(3.2, 0.9, 1.6, b.x + fx * 1.0, gy + 3.4, b.z + fz * 1.0, b.h, C('#201c33')));              // roof unit
    });
  T.grandstands.forEach((s) => { const gy = GY(s.x, s.z); const fx = -Math.sin(s.h), fz = -Math.cos(s.h), rx = Math.cos(s.h), rz = -Math.sin(s.h); const step = s.d / s.rows;
    for (let r = 0; r < s.rows; r++) { const back = -fx; const ox = s.x - fx * (-s.d / 2 + step * (r + 0.5)) * -1, oz = s.z - fz * (-s.d / 2 + step * (r + 0.5)) * -1; // rows rise AWAY from the track (behind = -forward)
      const cx = s.x + fx * (s.d / 2 - step * (r + 0.5)), cz = s.z + fz * (s.d / 2 - step * (r + 0.5)); const hh = 0.9 * (r + 1);
      solids.push(bx(s.w, hh + 1, step, cx, gy - 1, cz, s.h, r % 2 ? C('#4a3d8f') : C('#3a6fb0')));
      glows.push(bx(s.w, 0.1, step * 0.28, cx + fx * step * 0.3, gy + hh, cz + fz * step * 0.3, s.h, [NEON.purple, NEON.blue, NEON.gold][r % 3]));
      const per = Math.floor(s.w / 1.15); for (let q = 0; q < per; q++) specSeats.push({ x: cx + rx * (-s.w / 2 + (q + 0.5) * (s.w / per)), y: gy + hh, z: cz + rz * (-s.w / 2 + (q + 0.5) * (s.w / per)), h: s.h }); void ox; void oz; void back; }
    const rx0 = s.x - fx * (s.d / 2 - 0.5), rz0 = s.z - fz * (s.d / 2 - 0.5); solids.push(bx(s.w + 1, 0.25, s.d + 1.2, s.x - fx * 0.3, gy + 0.9 * s.rows + 3.4, s.z - fz * 0.3, s.h, C('#2a2540'))); // roof canopy
    for (const e of [-1, 1]) solids.push(bx(0.35, 3.6, 0.35, rx0 + rx * e * (s.w / 2), gy + 0.9 * s.rows, rz0 + rz * e * (s.w / 2), s.h, C('#2a2540')));
    });
  // kiosk: registration building (glass front toward 2nd Street), awning, neon sign
  const K = T.kiosk; const kg = GY(K.x, K.z), kfx = -Math.sin(K.h), kfz = -Math.cos(K.h);
  solids.push(bx(11, 4.2, 6.5, K.x, kg - 0.5, K.z, K.h, C('#34304d')), bx(9.4, 2.6, 0.2, K.x + kfx * 3.3, kg + 0.4, K.z + kfz * 3.3, K.h, C('#10213f')), bx(12, 0.25, 3.2, K.x + kfx * 4.2, kg + 3.3, K.z + kfz * 4.2, K.h, C('#2a2540')));
  glows.push(bx(9.4, 0.22, 0.25, K.x + kfx * 3.35, kg + 3.0, K.z + kfz * 3.35, K.h, NEON.gold), bx(9.4, 0.22, 0.25, K.x + kfx * 3.35, kg + 0.35, K.z + kfz * 3.35, K.h, NEON.purple));
    const kioskPoint = { x: K.x + kfx * 7.2, z: K.z + kfz * 7.2 };
  // front gate pillars (collidable); the sign beam is a textured plane below
  const G = T.gate; const gh = layout().gateHalf; const gfx = -Math.sin(G.h), gfz = -Math.cos(G.h), grx = Math.cos(G.h), grz = -Math.sin(G.h);
  for (const o of [-1, 1]) { const x = G.x + grx * o * gh, z = G.z + grz * o * gh; solids.push(bx(1.3, 8.4, 1.3, x, GY(x, z) - 0.5, z, G.h, C('#2a2540'))); glows.push(bx(0.2, 8.0, 0.2, x - gfx * 0.75, GY(x, z), z - gfz * 0.75, G.h, o < 0 ? NEON.purple : NEON.blue)); }
  solids.push(bx(gh * 2 + 1.8, 2.6, 1.2, G.x, GY(G.x, G.z) + 7.2, G.z, G.h, C('#241f3a'))); glows.push(bx(gh * 2 + 1.8, 0.2, 0.15, G.x - gfx * 0.65, GY(G.x, G.z) + 7.1, G.z - gfz * 0.65, G.h, NEON.gold));
  addMesh(merge(solids), lit, 1); addMesh(merge(glows), glow, 2);
  // texture signs: gate banner, kiosk sign, directional signs, timing board
  const signMat = (tex: THREE.Texture) => D(new THREE.MeshBasicMaterial({ map: tex, toneMapped: false, side: THREE.DoubleSide, transparent: true }));
  const plane = (w: number, h: number, x: number, y: number, z: number, rotY: number, mat: THREE.Material) => { const m = new THREE.Mesh(D(new THREE.PlaneGeometry(w, h)), mat); m.position.set(x, y, z); m.rotation.y = rotY; m.frustumCulled = false; m.renderOrder = 6; root.add(m); return m; };
  { const { tex } = canvasTex(1024, 192, (g) => { g.fillStyle = '#120a2e'; g.fillRect(0, 0, 1024, 192); g.strokeStyle = '#B07BFF'; g.lineWidth = 8; g.strokeRect(6, 6, 1012, 180); glowText(g, 'PRICELIFE SPEEDWAY', 512, 84, 86, '#B07BFF'); glowText(g, 'RACE  ·  WIN  ·  GET RICH', 512, 156, 40, '#FFD23F'); }); D(tex);
    plane(19, 3.5, G.x - gfx * 0.7, GY(G.x, G.z) + 7.2, G.z - gfz * 0.7, G.h, signMat(tex)); plane(19, 3.5, G.x + gfx * 0.7, GY(G.x, G.z) + 7.2, G.z + gfz * 0.7, G.h + Math.PI, signMat(tex)); }
  { const { tex } = canvasTex(512, 128, (g) => { g.fillStyle = '#0b1230'; g.fillRect(0, 0, 512, 128); g.strokeStyle = '#22E6FF'; g.lineWidth = 6; g.strokeRect(4, 4, 504, 120); glowText(g, 'REGISTER TO RACE', 256, 50, 56, '#22E6FF'); glowText(g, 'Sprint · Circuit · Championship', 256, 98, 28, '#FFD23F'); }); D(tex);
    plane(8.6, 2.1, K.x + kfx * 3.45, kg + 4.4, K.z + kfz * 3.45, K.h + Math.PI, signMat(tex)); }
  const arrowSign = (x: number, z: number, faceH: number, dir: 'right' | 'left') => { // roadside "SPEEDWAY ->" board on a post, facing along heading faceH
    const { tex } = canvasTex(512, 192, (g) => { g.fillStyle = '#0d0a24'; g.fillRect(0, 0, 512, 192); g.strokeStyle = '#B07BFF'; g.lineWidth = 8; g.strokeRect(5, 5, 502, 182); glowText(g, 'SPEEDWAY', 210, 70, 76, '#fff'); glowText(g, 'PRICELIFE RACING', 215, 138, 32, '#FFD23F');
      g.fillStyle = '#22E6FF'; g.beginPath(); const ax = dir === 'right' ? 430 : 82, s = dir === 'right' ? 1 : -1; g.moveTo(ax - 50 * s, 70); g.lineTo(ax, 70); g.lineTo(ax, 40); g.lineTo(ax + 55 * s, 96); g.lineTo(ax, 152); g.lineTo(ax, 122); g.lineTo(ax - 50 * s, 122); g.closePath(); g.fill(); }); D(tex);
    const pg = new THREE.CylinderGeometry(0.07, 0.07, 3.4, 6); pg.translate(0, 1.7, 0); const pm = new THREE.Mesh(D(pg), D(new THREE.MeshStandardMaterial({ color: '#4a4660' }))); pm.position.set(x, GY(x, z), z); root.add(pm);
    plane(3.0, 1.12, x, GY(x, z) + 3.2, z, faceH, signMat(tex)); };
  // Eastside Avenue / 2nd Street corner and Bay Boulevard / 2nd Street corner, plus one on 2nd Street itself
  if (TRACK_PLACEMENT.id === 'eastside') { arrowSign(246.6, 69.6, 0, 'right'); arrowSign(233.4, 50.6, Math.PI, 'left'); arrowSign(7.0, 69.6, 0, 'right'); arrowSign(-7.0, 50.6, Math.PI, 'left'); }
  for (const sg of T.signs) arrowSign(sg.x, sg.z, sg.h, sg.text === 'left' ? 'left' : 'right');
  // timing board + big leaderboard (canvas, redrawn on demand)
  const B = T.board; const boardC = canvasTex(1024, 512, () => {}); D(boardC.tex); const bctx = boardC.canvas.getContext('2d')!;
  const drawBoard = (title: string, lines: { l: string; r: string; c?: string }[]) => { const g = bctx; g.fillStyle = '#0a0620'; g.fillRect(0, 0, 1024, 512); g.strokeStyle = '#B07BFF'; g.lineWidth = 10; g.strokeRect(8, 8, 1008, 496); g.fillStyle = '#22E6FF'; g.fillRect(8, 84, 1008, 4);
    glowText(g, title, 512, 48, 54, '#B07BFF'); lines.slice(0, 7).forEach((ln, i) => { const y = 132 + i * 54; g.textBaseline = 'middle'; g.font = '800 38px system-ui, sans-serif'; g.shadowBlur = 0; g.fillStyle = ln.c ?? '#fff'; g.textAlign = 'left'; g.fillText(ln.l, 40, y); g.textAlign = 'right'; g.fillText(ln.r, 984, y); }); boardC.tex.needsUpdate = true; };
  drawBoard('SPEEDWAY TIMING', [{ l: 'Best lap', r: '--' }, { l: 'Races', r: '0' }]);
  { const bgY = GY(B.x, B.z); const bm = signMat(boardC.tex); const w = 14, h = 7; const fx = -Math.sin(B.h), fz = -Math.cos(B.h);
    plane(w, h, B.x + fx * 0.2, bgY + 8.4, B.z + fz * 0.2, B.h + Math.PI, bm);
    for (const o of [-1, 1]) { const px = B.x + Math.cos(B.h) * o * 5.5, pz = B.z - Math.sin(B.h) * o * 5.5; solids.length = 0; const g = bx(0.4, 5.2, 0.4, px, GY(px, pz) - 0.5, pz, B.h, C('#2a2540')); addMesh(g, lit, 1); }
    }

  // ---------- start gantry + lights
  const S0 = P[0]; const sg = GY(S0.x, S0.z); const lightMats: THREE.MeshBasicMaterial[] = []; let lightsN = 0;
  { const g: Geo[] = []; for (const o of [-1, 1]) { const px = S0.x + Math.cos(S0.h) * o * (HALF_W + 2.2), pz = S0.z - Math.sin(S0.h) * o * (HALF_W + 2.2); g.push(bx(0.9, 7.4, 0.9, px, GY(px, pz) - 0.5, pz, S0.h, C('#241f3a'))); }
    g.push(bx(TRACK_W + 5.4, 1.3, 1.0, S0.x, sg + 6.5, S0.z, S0.h, C('#241f3a'))); addMesh(merge(g), lit, 1);
    const lg = new THREE.CircleGeometry(0.42, 16); D(lg);
    for (let k = 0; k < 5; k++) { const m = D(new THREE.MeshBasicMaterial({ color: '#2a0a10', toneMapped: false })); lightMats.push(m); const o = (k - 2) * 1.35; const mesh = new THREE.Mesh(lg, m); mesh.position.set(S0.x + Math.cos(S0.h) * o + Math.sin(S0.h) * 0.52, sg + 6.5, S0.z - Math.sin(S0.h) * o + Math.cos(S0.h) * 0.52); mesh.rotation.y = S0.h; mesh.frustumCulled = false; mesh.renderOrder = 6; root.add(mesh); }
    const { tex } = canvasTex(512, 96, (gg) => { gg.fillStyle = '#120a2e'; gg.fillRect(0, 0, 512, 96); glowText(gg, 'START / FINISH', 256, 48, 52, '#FFD23F'); }); D(tex); plane(8, 1.5, S0.x + Math.sin(S0.h) * 0.52, sg + 8.1, S0.z + Math.cos(S0.h) * 0.52, S0.h, signMat(tex)); plane(8, 1.5, S0.x - Math.sin(S0.h) * 0.52, sg + 8.1, S0.z - Math.cos(S0.h) * 0.52, S0.h + Math.PI, signMat(tex)); }
  const setLights = (k: number) => { lightsN = k; lightMats.forEach((m, i) => m.color.set(k >= 6 ? '#27ff6a' : i < k ? '#ff2438' : '#2a0a10')); };

  // ---------- flags (animated), spectators
  const flags: { geo: THREE.PlaneGeometry; base: Float32Array; ph: number }[] = [];
  { const cols = ['#B07BFF', '#22E6FF', '#FFD23F', '#FF3FD0']; const poleG = new THREE.CylinderGeometry(0.06, 0.07, 7, 6); poleG.translate(0, 3.5, 0); D(poleG); const poleM = D(new THREE.MeshStandardMaterial({ color: '#cfcce0' })); let k = 0;
    for (let i = 4; i < n; i += 10) { const p = P[i]; if (!layout().showcase.some((r) => inRect(r, p.lx, p.lz))) continue; for (const side of [1]) { const o = side * (WALL_OFF + 3.4); const x = p.x + Math.cos(p.h) * o, z = p.z - Math.sin(p.h) * o; const pm = new THREE.Mesh(poleG, poleM); pm.position.set(x, GY(x, z), z); root.add(pm);
      const fg = new THREE.PlaneGeometry(2.2, 1.3, 8, 1); fg.translate(1.1, 0, 0); const base = (fg.attributes.position.array as Float32Array).slice(); const m = D(new THREE.MeshBasicMaterial({ color: cols[k % 4], side: THREE.DoubleSide, toneMapped: false })); const fm = new THREE.Mesh(D(fg), m); fm.position.set(x, GY(x, z) + 6.2, z); fm.rotation.y = p.h; fm.frustumCulled = false; root.add(fm); flags.push({ geo: fg, base, ph: k * 0.9 }); k++; } } }
  let spec: THREE.InstancedMesh | null = null, head: THREE.InstancedMesh | null = null; const specBase: { x: number; y: number; z: number; ph: number }[] = [];
  { const cnt = Math.min(specSeats.length, SPEC_COUNT[quality]); const rnd = rng(1025); const pal = ['#B07BFF', '#22E6FF', '#FFD23F', '#FF3FD0', '#4CD07D', '#ff7a45', '#e8e8f2'];
    const bg = new THREE.CapsuleGeometry(0.2, 0.42, 2, 6); bg.translate(0, 0.45, 0); const hg = new THREE.SphereGeometry(0.17, 7, 6); hg.translate(0, 1.03, 0);
    spec = new THREE.InstancedMesh(D(bg), D(new THREE.MeshLambertMaterial({ color: '#ffffff' })), cnt); head = new THREE.InstancedMesh(D(hg), D(new THREE.MeshLambertMaterial({ color: '#ffffff' })), cnt); const M = new THREE.Matrix4(), E = new THREE.Euler(), Q = new THREE.Quaternion();
    const order = specSeats.map((s, i) => [rnd(), i] as const).sort((a, b) => a[0] - b[0]).slice(0, cnt).map((a) => specSeats[a[1]]);
    order.forEach((s, i) => { E.set(0, s.h + Math.PI, 0); Q.setFromEuler(E); const y = s.y + 0.06; M.compose(new THREE.Vector3(s.x, y, s.z), Q, new THREE.Vector3(1, 1, 1)); spec!.setMatrixAt(i, M); head!.setMatrixAt(i, M); spec!.setColorAt(i, C(pal[Math.floor(rnd() * pal.length)])); head!.setColorAt(i, C(['#e8c19a', '#c58c64', '#8d5a3b', '#f1d3b0'][Math.floor(rnd() * 4)])); specBase.push({ x: s.x, y, z: s.z, ph: rnd() * 6.28 }); });
    spec.frustumCulled = head.frustumCulled = false; root.add(spec, head); }
  // ---------- grid slot highlight
  const hiG = new THREE.RingGeometry(1.1, 1.6, 28); hiG.rotateX(-Math.PI / 2); const hiBeam = new THREE.CylinderGeometry(0.5, 0.9, 1, 12, 1, true); hiBeam.translate(0, 0.5, 0);
  const hiM = D(new THREE.MeshBasicMaterial({ color: '#9BFF3D', transparent: true, opacity: 0.85, depthWrite: false, toneMapped: false, side: THREE.DoubleSide })); const hiBM = D(new THREE.MeshBasicMaterial({ color: '#9BFF3D', transparent: true, opacity: 0.3, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, side: THREE.DoubleSide }));
  const hi = new THREE.Group(); const hr = new THREE.Mesh(D(hiG), hiM), hb = new THREE.Mesh(D(hiBeam), hiBM); hb.scale.y = 20; hi.add(hr, hb); hi.visible = false; root.add(hi);

  // ---------- the checkpoint gates (t1037u): the NEXT one is a SOLID blue arch (opaque, no blending, so no phone GPU / tier / sort order can lose it,
  // and it stays saturated blue against a pale daytime sky: the old see-through cyan frame washed out on a phone screen), with a chevron banner,
  // a blue stripe draped on the asphalt and a light beam above each post; the one after is a smaller-contrast preview (same solid build, darker blue)
  type Arch = { g: THREE.Group; solid: THREE.MeshBasicMaterial; trim: THREE.MeshBasicMaterial; beam: THREE.MeshBasicMaterial | null; banner: THREE.MeshBasicMaterial; stripe: THREE.Mesh; stripeM: THREE.MeshBasicMaterial; strong: boolean; key?: string };
  const BLUE = new THREE.Color('#1f7bff'), BLUE_HI = new THREE.Color('#5fb8ff'), BLUE_DIM = new THREE.Color('#2f5fb0'), GOLD_C = new THREE.Color('#ffc21a'), GOLD_HI = new THREE.Color('#ffe27a'), NAVY = new THREE.Color('#0b1640');
  const bannerTex = (gold: boolean) => D(canvasTex(512, 128, (c) => { c.fillStyle = gold ? '#111' : '#1f7bff'; c.fillRect(0, 0, 512, 128);
    if (gold) { for (let x = 0; x < 16; x++) for (let y = 0; y < 4; y++) if ((x + y) % 2) { c.fillStyle = '#fff'; c.fillRect(x * 32, y * 32, 32, 32); } c.strokeStyle = '#ffc21a'; c.lineWidth = 14; c.strokeRect(7, 7, 498, 114); }
    else { c.strokeStyle = '#ffffff'; c.lineWidth = 16; c.lineJoin = 'round'; c.lineCap = 'round'; for (let k = 0; k < 6; k++) { const x0 = 46 + k * 84; c.beginPath(); c.moveTo(x0, 40); c.lineTo(x0 + 26, 88); c.lineTo(x0 + 52, 40); c.stroke(); } /* down-pointing chevrons: drive through here (reads the same from both sides) */ c.strokeStyle = '#0b1640'; c.lineWidth = 10; c.strokeRect(5, 5, 502, 118); } }).tex);
  const texBlue = bannerTex(false), texGold = bannerTex(true);
  const SW = HALF_W * 2 - 1.2, SD = 1.6; // stripe across the track (inside the edge lines), 1.6 m deep
  const mkArch = (strong: boolean): Arch => {
    const g = new THREE.Group(); const half = HALF_W + 0.9; const sc = strong ? 1 : 0.8;
    const solid = D(new THREE.MeshBasicMaterial({ color: strong ? BLUE : BLUE_DIM, toneMapped: false, fog: false }));
    const trim = D(new THREE.MeshBasicMaterial({ color: NAVY, toneMapped: false, fog: false }));
    const banner = D(new THREE.MeshBasicMaterial({ map: texBlue, toneMapped: false, fog: false, color: strong ? '#ffffff' : '#9aa8c8' }));
    const add = (geo: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number) => { const me = new THREE.Mesh(D(geo), m); me.position.set(x, y, z); me.frustumCulled = false; g.add(me); return me; };
    const H = 7.6 * sc;
    for (const o of [-1, 1]) { add(new THREE.BoxGeometry(1.1, H, 1.1), solid, o * half, H / 2, 0); add(new THREE.BoxGeometry(1.5, 0.7, 1.5), trim, o * half, 0.35, 0); add(new THREE.BoxGeometry(0.16, H * 0.86, 1.16), trim, o * (half - 0.5), H * 0.47, 0); } // thin navy edge on the inner side only: the posts read as solid blue from the front
    add(new THREE.BoxGeometry(half * 2 + 1.1, 1.9 * sc, 0.7), banner, 0, H - 0.95 * sc + 0.4, 0);
    add(new THREE.BoxGeometry(half * 2 + 1.5, 0.3, 0.9), trim, 0, H - 1.9 * sc + 0.25, 0);
    let beam: THREE.MeshBasicMaterial | null = null;
    if (strong) { beam = D(new THREE.MeshBasicMaterial({ color: BLUE_HI, transparent: true, opacity: 0.32, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, fog: false, side: THREE.DoubleSide }));
      for (const o of [-1, 1]) { const b = add(new THREE.CylinderGeometry(0.5, 0.5, 40, 10, 1, true), beam, o * half, H + 20, 0); b.renderOrder = 9; } }
    // the stripe is draped on the real track surface (rebuilt when the gate moves), slightly above the painted lines; opaque, polygon-offset so it never z-fights
    const stripeM = D(new THREE.MeshBasicMaterial({ color: strong ? BLUE : BLUE_DIM, toneMapped: false, fog: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6 }));
    const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(9 * 2 * 3), 3)); const si: number[] = []; for (let i = 0; i < 8; i++) si.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2); sg.setIndex(si);
    const stripe = new THREE.Mesh(D(sg), stripeM); stripe.frustumCulled = false; stripe.visible = false; root.add(stripe);
    g.name = strong ? 'checkpoint-next' : 'checkpoint-after'; stripe.name = g.name + '-stripe'; g.visible = false; root.add(g); return { g, solid, trim, beam, banner, stripe, stripeM, strong };
  };
  const archA = mkArch(true), archB = mkArch(false); let gatePulse = 0;
  const pulseC = new THREE.Color();
  const setArch = (a: Arch, p: { x: number; z: number; h: number } | null | undefined, gold: boolean) => {
    if (!p) { a.g.visible = false; a.stripe.visible = false; a.key = undefined; return; }
    const key = `${p.x}|${p.z}|${p.h}|${gold}`; if (a.key === key && a.g.visible) return; a.key = key;
    a.g.position.set(p.x, GY(p.x, p.z), p.z); a.g.rotation.y = p.h;
    const base = gold ? GOLD_C : a.strong ? BLUE : BLUE_DIM; a.solid.color.copy(base); a.stripeM.color.copy(base); if (a.beam) a.beam.color.copy(gold ? GOLD_HI : BLUE_HI);
    a.banner.map = gold ? texGold : texBlue; a.banner.needsUpdate = true;
    const arr = (a.stripe.geometry.attributes.position as THREE.BufferAttribute).array as Float32Array; const rx = Math.cos(p.h), rz = -Math.sin(p.h), fx = -Math.sin(p.h), fz = -Math.cos(p.h);
    for (let i = 0; i <= 8; i++) { const o = -SW / 2 + (SW * i) / 8; for (let j = 0; j < 2; j++) { const d = (j ? 1 : -1) * SD / 2; const x = p.x + rx * o + fx * d, z = p.z + rz * o + fz * d; const k = (i * 2 + j) * 3; arr[k] = x; arr[k + 1] = GY(x, z) + 0.17; arr[k + 2] = z; } }
    a.stripe.geometry.attributes.position.needsUpdate = true; a.stripe.geometry.computeBoundingSphere(); a.stripe.visible = true; a.g.visible = true; (a.g as any).__gold = gold;
  };
  const removeCols = scene.addStaticColliders(trackColliders());
  let t = 0, fr = 0;
  const bb = T.bbox; let near = true;
  const off = scene.addTicker((dt) => { t += dt; fr++;
    if (archA.g.visible) { gatePulse = 0.5 + 0.5 * Math.sin(t * 5); const gold = (archA.g as any).__gold; pulseC.copy(gold ? GOLD_C : BLUE).lerp(gold ? GOLD_HI : BLUE_HI, gatePulse * 0.55); archA.solid.color.copy(pulseC); archA.stripeM.color.copy(pulseC); if (archA.beam) archA.beam.opacity = 0.22 + 0.16 * gatePulse; }
    if (fr % 15 === 1) { const q = scene.pose(); const nn = q.x > bb.minX - 420 && q.x < bb.maxX + 420 && q.z > bb.minZ - 420 && q.z < bb.maxZ + 420; if (nn !== near) { near = nn; root.visible = nn; } }
    if (!near) return;
    for (const f of flags) { const a = f.geo.attributes.position.array as Float32Array; for (let i = 0; i < a.length; i += 3) { const u = f.base[i] / 2.2; a[i + 2] = Math.sin(t * 5 - u * 5 + f.ph) * 0.28 * u; a[i + 1] = f.base[i + 1] + Math.sin(t * 3.4 - u * 3 + f.ph) * 0.07 * u; } f.geo.attributes.position.needsUpdate = true; }
    if (hi.visible) { const k = 1 + 0.08 * Math.sin(t * 6); hr.scale.setScalar(k); hiM.opacity = 0.7 + 0.25 * Math.sin(t * 6); }
    if (spec && head && (quality === 'high' || quality === 'ultra') && fr % 3 === 0) { const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(); const cheer = lightsN >= 6 || (globalThis as any).__raceCheer;
      for (let i = fr % 4; i < specBase.length; i += 4) { const b = specBase[i]; spec.getMatrixAt(i, M); const y = b.y + (cheer ? Math.abs(Math.sin(t * 6 + b.ph)) * 0.22 : Math.sin(t * 1.5 + b.ph) * 0.015); M.setPosition(b.x, y, b.z); spec.setMatrixAt(i, M); head.setMatrixAt(i, M); } spec.instanceMatrix.needsUpdate = head.instanceMatrix.needsUpdate = true; void Q; void E; } });
  return {
    setLights, kioskPoint,
    setBoard: drawBoard,
    showGate(g, final, after, afterFinal) { if (!g) { setArch(archA, null, false); setArch(archB, null, false); return; } setArch(archA, g, !!final); setArch(archB, after, !!afterFinal); },
    highlightSlot(i) { if (i == null || !T.grid[i]) { hi.visible = false; return; } const s = T.grid[i]; hi.position.set(s.x, GY(s.x, s.z) + 0.22, s.z); hi.visible = true; },
    dispose() { off(); removeCols(); scene.overlay.remove(root); for (const d of dispo) d.dispose(); },
  };
}
