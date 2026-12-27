/** t973u: original procedural architecture per district (no third-party designs; all geometry/textures generated here, CC0-clean).
 * buildProc(slug) returns a THREE.Group for a whole lot (see archSpec.ts); the scene instances it exactly like a glTF model,
 * so it gets the same chunk streaming, distance culling, merge-by-material (a few draws per slug) and fitted night windows.
 * Materials and canvas textures are shared per library (one per scene) so all lots of a district batch together. */
import * as THREE from 'three';
import { roofFittings, PROC } from './archSpec';
import { applyDetail } from '../gfx/procSurface';

type Draw = (g: CanvasRenderingContext2D, n: number, r: () => number) => void;
const mkRng = (s: number) => () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
const hash = (s: string) => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h >>> 0; };

/** `lite` (Low quality / phones): window heads dropped (the sill + frame surround stay) to hold the triangle budget */
export function createProcLib(opts: { lite?: boolean } = {}) { const LITE = !!opts.lite;
  const texC = new Map<string, THREE.Texture | null>(); const matC = new Map<string, THREE.MeshStandardMaterial>();
  const tex = (key: string, n: number, draw: Draw): THREE.Texture | null => {
    if (texC.has(key)) return texC.get(key)!; let t: THREE.Texture | null = null;
    if (typeof document !== 'undefined') { const c = document.createElement('canvas'); c.width = c.height = n; const g = c.getContext('2d'); if (g) { draw(g, n, mkRng(hash(key))); t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; } }
    texC.set(key, t); return t;
  };
  const mat = (key: string, o: THREE.MeshStandardMaterialParameters, map?: THREE.Texture | null) => { let m = matC.get(key); if (!m) { m = new THREE.MeshStandardMaterial({ roughness: 0.85, ...o, map: map ?? null }); m.name = 'proc:' + key; if (/stucco|render|concrete|brick|plaster|stone|siding|wall|limestone|travertine/i.test(key) && !/glass|window|roof|tile|shingle/i.test(key)) applyDetail(m, 'wall', 0.55, 0.9); if (/^(hedge|frond|cypress)$/i.test(key)) applyDetail(m, 'foliage', 0.9, 1); matC.set(key, m); } return m; };
  // ---------------- textures (1 texture tile = 1 m unless noted by the UV tile size)
  const noise = (g: CanvasRenderingContext2D, n: number, r: () => number, a: number, cnt = 900) => { for (let i = 0; i < cnt; i++) { const v = r() < 0.5 ? 0 : 255; g.fillStyle = `rgba(${v},${v},${v},${a * r()})`; g.fillRect(r() * n, r() * n, 1 + r() * 3, 1 + r() * 3); } };
  const brick = (base: string, mortar: string, dirt: number): Draw => (g, n, r) => { g.fillStyle = mortar; g.fillRect(0, 0, n, n); const rows = 16, bh = n / rows, bw = n / 4; // tile = 1.1 m
    for (let y = 0; y < rows; y++) for (let x = -1; x < 5; x++) { const c = new THREE.Color(base).offsetHSL((r() - 0.5) * 0.03, (r() - 0.5) * 0.1, (r() - 0.5) * 0.12); g.fillStyle = '#' + c.getHexString(); g.fillRect(x * bw + (y & 1) * bw / 2 + 1, y * bh + 1, bw - 2, bh - 2); }
    noise(g, n, r, 0.25); const gr = g.createLinearGradient(0, 0, 0, n); gr.addColorStop(0, `rgba(30,25,20,0)`); gr.addColorStop(1, `rgba(30,25,20,${dirt})`); g.fillStyle = gr; g.fillRect(0, 0, n, n); };
  const siding = (base: string, peel: number): Draw => (g, n, r) => { g.fillStyle = base; g.fillRect(0, 0, n, n); const rows = 8; // tile = 1.6 m clapboard
    for (let y = 0; y < rows; y++) { g.fillStyle = 'rgba(0,0,0,0.22)'; g.fillRect(0, (y + 1) * n / rows - 2, n, 2); g.fillStyle = 'rgba(255,255,255,0.08)'; g.fillRect(0, y * n / rows, n, 2); }
    for (let i = 0; i < peel; i++) { g.fillStyle = r() < 0.6 ? 'rgba(150,135,115,0.85)' : 'rgba(95,85,72,0.7)'; const x = r() * n, y = r() * n; g.beginPath(); g.ellipse(x, y, 3 + r() * 14, 2 + r() * 6, r() * 3, 0, 6.3); g.fill(); }
    noise(g, n, r, 0.18); const gr = g.createLinearGradient(0, 0, 0, n); gr.addColorStop(0.6, 'rgba(40,35,25,0)'); gr.addColorStop(1, 'rgba(40,35,25,0.35)'); g.fillStyle = gr; g.fillRect(0, 0, n, n); };
  const shingle = (base: string, worn: number): Draw => (g, n, r) => { g.fillStyle = base; g.fillRect(0, 0, n, n); const rows = 10;
    for (let y = 0; y < rows; y++) for (let x = 0; x < 8; x++) { const c = new THREE.Color(base).offsetHSL(0, 0, (r() - 0.5) * 0.1 - (r() < worn ? 0.12 : 0)); g.fillStyle = '#' + c.getHexString(); g.fillRect(x * n / 8 + (y & 1) * n / 16, y * n / rows, n / 8 - 1, n / rows - 1); } noise(g, n, r, 0.2); };
  const tiles = (base: string): Draw => (g, n, r) => { g.fillStyle = base; g.fillRect(0, 0, n, n); const rows = 8, cols = 6; // barrel tiles
    for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) { const c = new THREE.Color(base).offsetHSL((r() - 0.5) * 0.03, 0, (r() - 0.5) * 0.12); const gx = x * n / cols, gy = y * n / rows; const gr = g.createLinearGradient(gx, 0, gx + n / cols, 0); gr.addColorStop(0, '#' + c.clone().offsetHSL(0, 0, -0.15).getHexString()); gr.addColorStop(0.5, '#' + c.getHexString()); gr.addColorStop(1, '#' + c.clone().offsetHSL(0, 0, -0.18).getHexString()); g.fillStyle = gr; g.fillRect(gx, gy, n / cols - 1, n / rows - 2); } };
  const plaster = (base: string, a: number): Draw => (g, n, r) => { g.fillStyle = base; g.fillRect(0, 0, n, n); noise(g, n, r, a, 2400); };
  const stone = (base: string): Draw => (g, n, r) => { g.fillStyle = '#7a7268'; g.fillRect(0, 0, n, n); const rows = 6; for (let y = 0; y < rows; y++) { let x = -r() * 30; while (x < n) { const w = 24 + r() * 40; const c = new THREE.Color(base).offsetHSL((r() - 0.5) * 0.04, (r() - 0.5) * 0.1, (r() - 0.5) * 0.14); g.fillStyle = '#' + c.getHexString(); g.fillRect(x + 1, y * n / rows + 1, w - 2, n / rows - 2); x += w; } } noise(g, n, r, 0.18); };
  const boards = (base: string): Draw => (g, n, r) => { g.fillStyle = base; g.fillRect(0, 0, n, n); for (let x = 0; x < 6; x++) { const c = new THREE.Color(base).offsetHSL(0, 0, (r() - 0.5) * 0.14); g.fillStyle = '#' + c.getHexString(); g.fillRect(x * n / 6, 0, n / 6 - 2, n); } noise(g, n, r, 0.3); };
  const graffiti: Draw = (g, n, r) => { g.fillStyle = '#8a7f74'; g.fillRect(0, 0, n, n); noise(g, n, r, 0.25); const cols = ['#e0306a', '#2fc4e8', '#f4d23c', '#7be04a', '#ffffff', '#9a4fe8'];
    for (let k = 0; k < 4; k++) { g.lineWidth = 6 + r() * 8; g.lineCap = 'round'; g.strokeStyle = cols[Math.floor(r() * cols.length)]; g.beginPath(); let x = r() * n * 0.4, y = n * (0.3 + r() * 0.4); g.moveTo(x, y); for (let i = 0; i < 6; i++) { x += 10 + r() * 30; y += (r() - 0.5) * 50; g.quadraticCurveTo(x - 10, y - 30 * r(), x, y); } g.stroke(); g.lineWidth = 2; g.strokeStyle = '#111'; g.stroke(); } };
  const lawn = (base: string, weeds: number): Draw => (g, n, r) => { g.fillStyle = base; g.fillRect(0, 0, n, n); for (let i = 0; i < 1600; i++) { const c = new THREE.Color(base).offsetHSL((r() - 0.5) * 0.05, 0, (r() - 0.5) * 0.18); g.fillStyle = '#' + c.getHexString(); g.fillRect(r() * n, r() * n, 2, 3); } for (let i = 0; i < weeds; i++) { g.fillStyle = r() < 0.5 ? 'rgba(120,100,60,0.6)' : 'rgba(70,60,40,0.5)'; g.beginPath(); g.arc(r() * n, r() * n, 2 + r() * 9, 0, 6.3); g.fill(); } };
  const cracked = (base: string): Draw => (g, n, r) => { g.fillStyle = base; g.fillRect(0, 0, n, n); noise(g, n, r, 0.3, 2000); g.strokeStyle = 'rgba(20,20,20,0.7)'; g.lineWidth = 1.5; for (let k = 0; k < 7; k++) { g.beginPath(); let x = r() * n, y = r() * n; g.moveTo(x, y); for (let i = 0; i < 8; i++) { x += (r() - 0.5) * 40; y += (r() - 0.5) * 40; g.lineTo(x, y); } g.stroke(); } };
  const pavers = (base: string): Draw => (g, n, r) => { g.fillStyle = '#8f877a'; g.fillRect(0, 0, n, n); for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) { const c = new THREE.Color(base).offsetHSL(0, 0, (r() - 0.5) * 0.07); g.fillStyle = '#' + c.getHexString(); g.fillRect(x * n / 4 + 1, y * n / 4 + 1, n / 4 - 2, n / 4 - 2); } noise(g, n, r, 0.1); };
  const court: Draw = (g, n) => { g.fillStyle = '#2f6e9e'; g.fillRect(0, 0, n, n); g.fillStyle = '#3c8a4e'; g.fillRect(0, 0, n, n * 0.08); g.fillRect(0, n * 0.92, n, n * 0.08); g.fillRect(0, 0, n * 0.12, n); g.fillRect(n * 0.88, 0, n * 0.12, n);
    g.strokeStyle = '#f4f4f0'; g.lineWidth = 3; g.strokeRect(n * 0.16, n * 0.12, n * 0.68, n * 0.76); g.strokeRect(n * 0.24, n * 0.12, n * 0.52, n * 0.76); g.beginPath(); g.moveTo(n * 0.24, n * 0.33); g.lineTo(n * 0.76, n * 0.33); g.moveTo(n * 0.24, n * 0.67); g.lineTo(n * 0.76, n * 0.67); g.moveTo(n / 2, n * 0.33); g.lineTo(n / 2, n * 0.67); g.stroke(); };
  // ---------------- materials
  const M = {
    brickOld: () => mat('brickOld', { roughness: 0.95 }, tex('brickOld', 256, brick('#8a4b38', '#9a9184', 0.45))),
    brickDark: () => mat('brickDark', { roughness: 0.95 }, tex('brickDark', 256, brick('#5e3a2e', '#7c766d', 0.55))),
    siding: (c: string, peel = 26) => { peel = Math.round(peel * 0.25); return mat('siding' + c + peel, { roughness: 0.9 }, tex('siding' + c + peel, 256, siding(c, peel))); }, // WORLD POLISH: weathered, not peeling off
    walkConc: () => mat('walkConc', { roughness: 0.9 }, tex('walkConc', 128, pavers('#b9b4ab'))),
    post: () => mat('post', { color: '#8d918f', roughness: 0.45, metalness: 0.6 }),
    shingle: (c: string, worn = 0.25) => mat('shingle' + c + worn, { roughness: 0.95 }, tex('shingle' + c + worn, 256, shingle(c, worn))),
    tarRoof: () => mat('tarRoof', { roughness: 0.98 }, tex('tarRoof', 128, cracked('#3d3c3a'))),
    plywood: () => mat('plywood', { roughness: 0.9 }, tex('plywood', 128, boards('#a08458'))),
    graffiti: () => mat('graffiti', { roughness: 0.9 }, tex('graffiti', 256, graffiti)),
    weeds: () => mat('weeds', { roughness: 1 }, tex('weeds', 256, lawn('#6c7a3c', 60))),
    dirtConc: () => mat('dirtConc', { roughness: 0.95 }, tex('dirtConc', 256, cracked('#8e8a82'))),
    rust: () => mat('rust', { color: '#6d4a33', roughness: 0.8, metalness: 0.4 }),
    chain: () => mat('chain', { color: '#8f948f', roughness: 0.5, metalness: 0.6, transparent: true, opacity: 0.55, depthWrite: false }),
    woodOld: () => mat('woodOld', { roughness: 0.95 }, tex('woodOld', 128, boards('#6e5a44'))),
    bars: () => mat('bars', { color: '#2b2b2b', roughness: 0.6, metalness: 0.7 }),
    glassDirty: () => mat('glassDirty', { color: '#3a4046', roughness: 0.35, metalness: 0.2 }),
    door: (c: string) => mat('door' + c, { color: c, roughness: 0.7 }),
    trim: (c: string) => mat('trim' + c, { color: c, roughness: 0.75 }),
    bin: () => mat('bin', { color: '#2e4a33', roughness: 0.7 }),
    // luxury
    stucco: (c: string) => mat('stucco' + c, { roughness: 0.92 }, tex('stucco' + c, 128, plaster(c, 0.07))),
    render: () => mat('render', { roughness: 0.6 }, tex('render', 128, plaster('#f1efea', 0.035))),
    terracotta: () => mat('terracotta', { roughness: 0.8 }, tex('terracotta', 256, tiles('#b5562f'))),
    slate: () => mat('slate', { roughness: 0.7 }, tex('slate', 256, shingle('#3e4650', 0.05))),
    limestone: () => mat('limestone', { roughness: 0.85 }, tex('limestone', 256, stone('#d8ccb4'))),
    stoneWall: () => mat('stoneWall', { roughness: 0.95 }, tex('stoneWall', 256, stone('#a39a8b'))),
    glass: () => mat('glass', { color: '#20303c', roughness: 0.06, metalness: 0.85, envMapIntensity: 1.6 }),
    glassRail: () => mat('glassRail', { color: '#9fc4d0', roughness: 0.05, metalness: 0.3, transparent: true, opacity: 0.28, depthWrite: false }),
    teak: () => mat('teak', { roughness: 0.6 }, tex('teak', 128, boards('#8a5a34'))),
    alu: () => mat('alu', { color: '#2a2c2f', roughness: 0.4, metalness: 0.8 }),
    pool: () => mat('pool', { color: '#29c5e8', roughness: 0.06, metalness: 0.12, emissive: '#0a6582', emissiveIntensity: 0.28, transparent: true, opacity: 0.8 }),
  poolLiner: () => mat('poolLiner', { color: '#083a52', roughness: 0.35, metalness: 0.05 }),
    travertine: () => mat('travertine', { roughness: 0.7 }, tex('travertine', 128, pavers('#e3d6bd'))),
    lawnLux: () => mat('lawnLux', { roughness: 0.95 }, tex('lawnLux', 256, lawn('#4f8a35', 0))),
    hedge: () => mat('hedge', { color: '#2f5a2a', roughness: 1 }),
    palmTrunk: () => mat('palmTrunk', { color: '#8a7358', roughness: 1 }),
    frond: () => mat('frond', { color: '#4a7a32', roughness: 0.9, side: THREE.DoubleSide }),
    cypress: () => mat('cypress', { color: '#26422a', roughness: 1 }),
    gold: () => mat('gold', { color: '#b8955a', roughness: 0.35, metalness: 0.9 }),
    court: () => mat('court', { roughness: 0.8 }, tex('court', 256, court)),
    fenceDark: () => mat('fenceDark', { color: '#1d3a2a', roughness: 0.7, transparent: true, opacity: 0.6, depthWrite: false }),
    water: () => mat('fountain', { color: '#5fc8e0', roughness: 0.05, metalness: 0.2 }),
  };
  // ---------------- geometry helpers (world-scaled UVs: `tile` metres per texture repeat)
  class B {
    g = new THREE.Group();
    add(geo: THREE.BufferGeometry, m: THREE.Material, noWin = false) { if (geo.index) { const ni = geo.toNonIndexed(); geo.dispose(); geo = ni; } const me = new THREE.Mesh(geo, m); me.castShadow = me.receiveShadow = true; if (noWin) me.userData.noWin = true; this.g.add(me); return me; }
    box(w: number, h: number, d: number, x: number, y: number, z: number, m: THREE.Material, tile = 1, noWin = false, ry = 0) { const g = new THREE.BoxGeometry(w, h, d); const uv = g.attributes.uv as THREE.BufferAttribute; const fd: [number, number][] = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
      for (let f = 0; f < 6; f++) for (let k = 0; k < 4; k++) { const j = f * 4 + k; uv.setXY(j, uv.getX(j) * fd[f][0] / tile, uv.getY(j) * fd[f][1] / tile); } if (ry) g.rotateY(ry); g.translate(0, h / 2, 0); const me = this.add(g, m, noWin); me.position.set(x, y, z); return me; }
    /** a single outward-facing quad on a wall face (y = bottom edge) */
    panel(face: 'f' | 'b' | 'l' | 'r', w: number, h: number, x: number, y: number, z: number, m: THREE.Material) { const g = new THREE.PlaneGeometry(w, h); g.translate(0, h / 2, 0); g.rotateY(face === 'f' ? 0 : face === 'b' ? Math.PI : face === 'l' ? -Math.PI / 2 : Math.PI / 2); const me = this.add(g, m, true); me.castShadow = false; me.position.set(x, y, z); return me; }
    poly(tris: number[], m: THREE.Material, tile = 1, noWin = false) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(tris, 3)); g.computeVertexNormals(); const n = g.attributes.normal, p = g.attributes.position; const uv = new Float32Array(p.count * 2);
      for (let i = 0; i < p.count; i++) { const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i)), az = Math.abs(n.getZ(i)); const [u, v] = ay > 0.7 ? [p.getX(i), p.getZ(i)] : ax > az ? [p.getZ(i), p.getY(i)] : [p.getX(i), p.getY(i)]; uv[i * 2] = u / tile; uv[i * 2 + 1] = v / tile; }
      g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); return this.add(g, m, noWin); }
    /** gable (ridgeHalf = w/2) or hip roof (ridgeHalf < w/2); ridge along x if w >= d */
    roof(w: number, d: number, h: number, x: number, y: number, z: number, m: THREE.Material, hip: boolean, tile = 1.5) {
      const swap = d > w; const W = swap ? d : w, D = swap ? w : d; const r = hip ? Math.max(0, (W - D) / 2) : W / 2;
      const P = (px: number, py: number, pz: number) => (swap ? [x - pz, y + py, z + px] : [x + px, y + py, z + pz]);
      const A = P(-W / 2, 0, -D / 2), Bq = P(W / 2, 0, -D / 2), C = P(W / 2, 0, D / 2), Dq = P(-W / 2, 0, D / 2), R1 = P(-r, h, 0), R2 = P(r, h, 0);
      const t = (...v: number[][]) => v.flat(); const tris = swap ? t(Dq, R2, C, Dq, R1, R2, Bq, R1, A, Bq, R2, R1, A, R1, Dq, C, R2, Bq) : t(Dq, C, R2, Dq, R2, R1, Bq, A, R1, Bq, R1, R2, A, Dq, R1, C, Bq, R2);
      return this.poly(tris, m, tile); }
    cyl(rt: number, rb: number, h: number, x: number, y: number, z: number, m: THREE.Material, seg = 8, noWin = true) { const g = new THREE.CylinderGeometry(rt, rb, h, seg); g.translate(x, y + h / 2, z); return this.add(g, m, noWin); }
    /** panes on one wall: face 'f' front(+z) 'b' back 'l' left(-x) 'r' right */
    wins(face: 'f' | 'b' | 'l' | 'r', cx: number, cz: number, w: number, d: number, ys: number[], n: number, pw: number, ph: number, m: THREE.Material, frame?: THREE.Material, skip: (i: number, f: number) => boolean = () => false) {
      const along = face === 'f' || face === 'b' ? w : d; ys.forEach((yy, fi) => { for (let i = 0; i < n; i++) { if (skip(i, fi)) continue; const a = ((i + 0.5) / n - 0.5) * along * 0.84;
        const [px, pz, rw, rd] = face === 'f' ? [cx + a, cz + d / 2 + 0.03, pw, 0.1] : face === 'b' ? [cx + a, cz - d / 2 - 0.03, pw, 0.1] : face === 'l' ? [cx - w / 2 - 0.03, cz + a, 0.1, pw] : [cx + w / 2 + 0.03, cz + a, 0.1, pw];
        const ox = face === 'l' ? -1 : face === 'r' ? 1 : 0, oz = face === 'f' ? 1 : face === 'b' ? -1 : 0, ww = Math.max(rw, rd);
        if (frame) { this.panel(face, ww + 0.2, ph + 0.2, px + ox * 0.005, yy - 0.1, pz + oz * 0.005, frame); // WORLD POLISH: frame surround + projecting sill + head (surround/pane are single quads: perf)
          const sw = rw > 0.2 ? rw + 0.34 : 0.26, sd = rd > 0.2 ? rd + 0.34 : 0.26;
          this.box(sw, 0.07, sd, px + ox * 0.08, yy - 0.17, pz + oz * 0.08, frame, 1, true); if (!LITE) this.box(sw - 0.06, 0.1, sd - 0.06, px + ox * 0.05, yy + ph + 0.08, pz + oz * 0.05, frame, 1, true); }
        const pane = frame ? this.panel(face, ww, ph, px + ox * 0.03, yy, pz + oz * 0.03, m) : this.box(rw, ph, rd, face === 'l' ? px - 0.04 : face === 'r' ? px + 0.04 : px, yy, face === 'f' ? pz + 0.04 : face === 'b' ? pz - 0.04 : pz, m, 1, true); if (m.name.includes('glass')) pane.userData.pane = face === 'f' ? [0, 1] : face === 'b' ? [0, -1] : face === 'l' ? [-1, 0] : [1, 0]; } }); }
    palm(x: number, z: number, h: number, y = 0) { const lean = 0.35; const tr = M.palmTrunk(); const segs = 4; for (let i = 0; i < segs; i++) { const g = new THREE.CylinderGeometry(0.16, 0.22, h / segs + 0.05, 6); const k = i / segs; g.translate(x + lean * k * k * h * 0.25, y + h * (k + 0.5 / segs), z); this.add(g, tr, true); }
      const tx = x + lean * h * 0.25, ty = y + h; const fm = M.frond(); fm.side = THREE.DoubleSide; for (let i = 0; i < 10; i++) { /* t1198u: arched drooping feather fronds */ const pos: number[] = [], idx: number[] = []; const N = 7; for (let k = 0; k <= N; k++) { const t = k / N; const zz = t * 3.2; const yy = 0.5 * t - 1.3 * t * t - (i % 2) * 0.25 * t; const w = (0.1 + 0.55 * Math.sin(Math.PI * Math.min(1, t * 0.9 + 0.08))) * (k % 2 ? 0.7 : 1); pos.push(-w, yy, zz, 0, yy + 0.05, zz, w, yy, zz); } for (let k = 0; k < N; k++) { const a = k * 3, b = a + 3; idx.push(a, b, a + 1, a + 1, b, b + 1, a + 1, b + 1, a + 2, a + 2, b + 1, b + 2); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); g.rotateX(-0.25 - (i % 3) * 0.18); g.rotateY((i / 10) * Math.PI * 2); g.translate(tx, ty, z); this.add(g, fm, true); } }
    cypress(x: number, z: number, h: number, y = 0) { this.cyl(0.12, 0.15, 0.8, x, y, z, M.palmTrunk()); const g = new THREE.ConeGeometry(0.75, h, 7); g.translate(x, y + 0.6 + h / 2, z); this.add(g, M.cypress(), true); }
    shrub(x: number, z: number, s: number, y = 0, m = M.hedge()) { const g = new THREE.IcosahedronGeometry(s, 0); g.scale(1, 0.75, 1); g.translate(x, y + s * 0.6, z); this.add(g, m, true); }
  }
  const R = (slug: string) => mkRng(hash(slug));

  // ================= STARTER =================
  const fenceBroken = (b: B, x0: number, x1: number, z: number, r: () => number, m = 'chain', worn = 0.04) => { // chain-link / timber fence; `worn` = share of missing panels + post lean (WORLD POLISH: kept up except on the boarded house)
    for (let x = x0; x < x1 - 0.1; x += 2.4) { const lean = (r() - 0.5) * 0.25 * worn * 6; b.box(0.08, 1.3, 0.08, x, 0, z, m === 'chain' ? M.post() : M.woodOld(), 1, true).rotation.z = lean; if (r() < worn) continue; b.box(Math.min(2.4, x1 - x), m === 'chain' ? 1.15 : 1, 0.04, x + 1.2, 0.05, z, m === 'chain' ? M.chain() : M.woodOld(), 1, true); } };
  const yardJunk = (b: B, x: number, z: number, r: () => number, junk = 0) => { b.box(0.6, 1.0, 0.7, x, 0, z, M.bin(), 1, true); b.box(0.62, 0.08, 0.72, x, 1.0, z, M.bin(), 1, true); if (r() < 0.5) b.box(0.6, 1.0, 0.7, x + 0.75, 0, z, M.trim('#3b4f6b'), 1, true); for (let i = 0; i < junk; i++) b.box(0.25 + r() * 0.3, 0.08, 0.2 + r() * 0.3, x + (r() - 0.5) * 4, 0, z + (r() - 0.5) * 3, i & 1 ? M.trim('#c9c3b5') : M.trim('#5a6a7a'), 1, true); };
  const stoop = (b: B, x: number, z: number, m: THREE.Material) => { for (let i = 0; i < 3; i++) b.box(1.6, 0.18 * (3 - i), 0.35, x, 0, z + i * 0.35, m, 1, true); };
  // WORLD POLISH: the lot is graded into the terrain lawn (lots.ts / world.ts), so no separate weedy lot slab (it read as patchy brown-green
  // squares); foundation planting along the front instead of random blobs, and a paved walk from the pavement to the front door
  const starterLot = (b: B, w: number, d: number, r: () => number) => { for (let i = 0; i < 4; i++) b.shrub(-w / 2 + 0.9 + ((i + 0.5) / 4) * (w - 1.8) * 0.45 + (r() - 0.5) * 0.4, d / 2 - 1.3 - r() * 0.6, 0.32 + r() * 0.2, 0, M.trim(r() < 0.5 ? '#4d6b2f' : '#5a7a34')); };
  const walkTo = (b: B, x: number, z0: number, z1: number) => { if (z1 - z0 > 0.4) b.box(1.1, 0.06, z1 - z0, x, 0.01, (z0 + z1) / 2, M.walkConc(), 1.5, true); };
  /** fascia + gutter along both eaves, downpipes at the front corners */
  const eaves = (b: B, w: number, d: number, y: number, z: number, m: THREE.Material) => { if (w >= d) for (const sz of [-1, 1]) b.box(w + 0.1, 0.16, 0.14, 0, y - 0.16, z + sz * (d / 2 + 0.02), m, 1, true); else for (const sx of [-1, 1]) b.box(0.14, 0.16, d + 0.1, sx * (w / 2 + 0.02), y - 0.16, z, m, 1, true);
    for (const sx of [-1, 1]) b.box(0.08, y - 0.2, 0.08, sx * (w / 2 - 0.15), 0.05, z + d / 2 - 0.12, m, 1, true); };
  const buildStarter = (slug: string): THREE.Group => {
    const b = new B(); const r = R(slug); const sp = PROC[slug]; const [lw, ld] = sp.lot; const [bw, bd, bz] = sp.body; starterLot(b, lw, ld, r); const fz = bz + bd / 2; const gls = M.glassDirty();
    // WORLD POLISH: every house stands on a real plinth (no wall floating 0.3 m over the lawn), has fascia + gutters + downpipes, glazed and
    // framed windows on all four sides (no blank back walls), a paved walk to the door, and kept-up fences. One boarded house type remains.
    const gutter = M.trim('#e9e6df');
    if (slug === 'proc-st-shotgun') { const wall = M.siding('#9fb3a0', 34); b.box(bw, 3.0, bd, 0, 0.35, bz, wall, 1.6); b.box(bw + 0.2, 0.35, bd + 0.2, 0, 0, bz, M.brickDark(), 1.1); b.roof(bw + 0.6, bd + 0.6, 2.2, 0, 3.35, bz, M.shingle('#4b4a48', 0.4), false); eaves(b, bw + 0.6, bd + 0.6, 3.37, bz, gutter);
      b.box(bw, 0.35, 2.2, 0, 0, fz + 1.1, M.woodOld(), 1, true); stoop(b, 0, fz + 2.2, M.dirtConc()); for (const sx of [-1, 1]) b.box(0.14, 2.6, 0.14, sx * (bw / 2 - 0.2), 0.35, fz + 2.0, M.trim('#d9d4c7'), 1, true); b.box(bw + 0.3, 0.12, 2.5, 0, 3.0, fz + 1.2, M.shingle('#4b4a48', 0.4), 1, true).rotation.x = 0.12;
      for (const sx of [-1, 1]) b.box(0.06, 0.9, 2.1, sx * (bw / 2 - 0.2), 0.35, fz + 1.1, M.trim('#d9d4c7'), 1, true); // porch rail
      b.box(1.15, 2.25, 0.1, -1.3, 0.35, fz + 0.01, M.trim('#d9d4c7'), 1, true); b.box(0.95, 2.05, 0.08, -1.3, 0.35, fz + 0.04, M.door('#5b3b2a')); b.wins('f', 1.4, bz, bw, bd, [1.0], 1, 1.0, 1.35, gls, M.trim('#d9d4c7')); b.wins('l', 0, bz, bw, bd, [1.1], 3, 0.9, 1.2, gls, M.trim('#d9d4c7')); b.wins('r', 0, bz, bw, bd, [1.1], 3, 0.9, 1.2, gls, M.trim('#d9d4c7')); b.wins('b', 0, bz, bw, bd, [1.1], 1, 0.9, 1.2, gls, M.trim('#d9d4c7'));
      walkTo(b, 0, fz + 3.2, ld / 2); fenceBroken(b, -lw / 2, lw / 2, ld / 2 - 0.3, r, 'wood'); yardJunk(b, lw / 2 - 0.8, bz - bd / 2 + 1.5, r); }
    else if (slug === 'proc-st-bungalow') { const wall = M.siding('#c8b77a', 30); b.box(bw + 0.1, 0.32, bd + 0.1, 0, 0, bz, M.dirtConc(), 2); b.box(bw, 2.8, bd, 0, 0.3, bz, wall, 1.6); b.roof(bw + 1, bd + 1, 1.8, 0, 3.1, bz, M.shingle('#5a5048', 0.35), true); eaves(b, bw + 1, bd + 1, 3.12, bz, gutter);
      b.box(4.2, 0.48, 2.0, -1.5, 0, fz + 1.0, M.dirtConc(), 2, true); for (const sx of [-3.4, 0.4]) b.box(0.16, 2.6, 0.16, sx, 0.48, fz + 1.8, M.trim('#e6e0d0'), 1, true); b.roof(4.6, 2.4, 0.6, -1.5, 3.0, fz + 1.2, M.shingle('#5a5048', 0.35), false);
      b.box(1.15, 2.25, 0.1, -1.5, 0.3, fz + 0.01, M.trim('#e6e0d0'), 1, true); b.box(0.95, 2.05, 0.08, -1.5, 0.3, fz + 0.04, M.door('#7a2e22')); b.wins('f', 2.2, bz, 4, bd, [1.0], 2, 1.0, 1.3, gls, M.trim('#e6e0d0')); b.wins('l', 0, bz, bw, bd, [1.0], 2, 1.0, 1.3, gls, M.trim('#e6e0d0')); b.wins('r', 0, bz, bw, bd, [1.0], 2, 1.0, 1.3, gls, M.trim('#e6e0d0')); b.wins('b', 0, bz, bw, bd, [1.0], 2, 1.0, 1.2, gls, M.trim('#e6e0d0'));
      b.box(0.7, 0.5, 0.45, bw / 2 + 0.25, 1.4, bz + 1, M.trim('#b8b8b0'), 1, true); walkTo(b, -1.5, fz + 2.0, ld / 2); fenceBroken(b, -lw / 2, lw / 2, ld / 2 - 0.3, r, 'wood'); yardJunk(b, -lw / 2 + 1, bz - 2, r); }
    else if (slug === 'proc-st-duplex') { b.box(bw + 0.1, 0.32, bd + 0.1, 0, 0, bz, M.brickDark(), 1.1); b.box(bw / 2, 5.6, bd, -bw / 4, 0.3, bz, M.siding('#9aa8b8', 18), 1.6); b.box(bw / 2, 5.6, bd, bw / 4, 0.3, bz, M.siding('#c99c86', 44), 1.6); b.roof(bw + 0.6, bd + 0.6, 2.4, 0, 5.9, bz, M.shingle('#3e3d3c', 0.3), false); eaves(b, bw + 0.6, bd + 0.6, 5.92, bz, gutter);
      for (const sx of [-1, 1]) { b.box(1.15, 2.25, 0.1, sx * 1.0, 0.3, fz + 0.01, M.trim('#d0cabd'), 1, true); b.box(0.95, 2.05, 0.08, sx * 1.0, 0.3, fz + 0.04, M.door(sx < 0 ? '#2d4a5e' : '#6b4630')); stoop(b, sx * 1.0, fz + 0.1, M.dirtConc()); b.box(2.2, 0.1, 1.2, sx * 1.0, 2.6, fz + 0.6, M.trim('#d0cabd'), 1, true); walkTo(b, sx * 1.0, fz + 1.15, ld / 2); }
      b.wins('f', 0, bz, bw, bd, [1.0, 3.6], 4, 0.95, 1.3, gls, M.trim('#e6e0d0'), (i, f) => f === 0 && (i === 1 || i === 2)); b.wins('l', 0, bz, bw, bd, [1.0, 3.6], 3, 0.9, 1.2, gls, M.trim('#e6e0d0')); b.wins('r', 0, bz, bw, bd, [1.0, 3.6], 3, 0.9, 1.2, gls, M.trim('#e6e0d0')); b.wins('b', 0, bz, bw, bd, [1.0, 3.6], 4, 0.9, 1.2, gls, M.trim('#e6e0d0'));
      b.box(0.7, 0.45, 0.5, -3.3, 3.6, fz + 0.25, M.trim('#b8b8b0'), 1, true); fenceBroken(b, -lw / 2, -1.8, ld / 2 - 0.3, r); fenceBroken(b, 1.8, lw / 2, ld / 2 - 0.3, r, 'wood'); yardJunk(b, -lw / 2 + 0.7, fz + 1.5, r); }
    else if (slug === 'proc-st-brickrow') { b.box(bw, 6.4, bd, 0, 0, bz, M.brickOld(), 1.1); b.box(bw + 0.2, 0.7, bd + 0.2, 0, 6.4, bz, M.brickDark(), 1.1); b.box(bw - 0.4, 0.05, bd - 0.4, 0, 6.42, bz, M.tarRoof(), 3, true); b.box(bw + 0.25, 0.25, bd + 0.25, 0, 3.15, bz, M.dirtConc(), 2, true);
      b.box(1.2, 2.4, 0.1, -1.8, 0.55, fz + 0.01, M.dirtConc(), 1, true); b.box(1.0, 2.2, 0.08, -1.8, 0.55, fz + 0.04, M.door('#3a2a22')); stoop(b, -1.8, fz + 0.1, M.dirtConc()); b.wins('f', 1.0, bz, 4.6, bd, [1.0], 2, 0.9, 1.4, gls, M.dirtConc()); b.wins('f', 0, bz, bw, bd, [3.9], 3, 0.9, 1.4, gls, M.dirtConc());
      b.wins('l', 0, bz, bw, bd, [1.0, 3.9], 3, 0.9, 1.3, gls, M.dirtConc()); b.wins('r', 0, bz, bw, bd, [1.0, 3.9], 3, 0.9, 1.3, gls, M.dirtConc()); b.wins('b', 0, bz, bw, bd, [1.0, 3.9], 3, 0.9, 1.3, gls, M.dirtConc()); b.box(0.08, 6.8, 0.08, bw / 2 - 0.15, 0, fz + 0.05, gutter, 1, true);
      walkTo(b, -1.8, fz + 1.15, ld / 2); yardJunk(b, bw / 2 - 0.6, fz + 1.4, r); fenceBroken(b, 0, lw / 2, ld / 2 - 0.3, r); }
    else if (slug === 'proc-st-walkup') { b.box(bw, 9.6, bd, 0, 0, bz, M.brickDark(), 1.1); b.box(bw + 0.2, 0.5, bd + 0.2, 0, 9.6, bz, M.dirtConc(), 2); b.box(bw - 0.4, 0.05, bd - 0.4, 0, 9.62, bz, M.tarRoof(), 3, true); b.box(bw + 0.12, 0.6, bd + 0.12, 0, 0, bz, M.dirtConc(), 2, true); // base course
      b.box(1.6, 1.4, 1.2, 3.5, 9.65, bz - 2, M.trim('#9b9890'), 1, true); b.box(0.9, 0.6, 0.9, -4, 9.65, bz + 1, M.trim('#b0aca2'), 1, true); // roof bulkhead + AC
      b.box(2.2, 2.7, 0.12, 0, 0.3, fz + 0.01, M.dirtConc(), 1, true); b.box(1.8, 2.4, 0.08, 0, 0.3, fz + 0.05, M.door('#3a3530')); stoop(b, 0, fz + 0.1, M.dirtConc()); b.box(2.6, 0.15, 1.3, 0, 2.9, fz + 0.65, M.dirtConc(), 1, true); b.cyl(0.12, 0.08, 0.25, -0.8, 2.3, fz + 0.2, M.trim('#f3e3b0'));
      b.wins('f', 0, bz, bw, bd, [1.1, 4.3, 7.4], 5, 1.0, 1.5, gls, M.dirtConc(), (i, f) => f === 0 && i === 2); b.wins('l', 0, bz, bw, bd, [1.1, 4.3, 7.4], 4, 1.0, 1.5, gls, M.dirtConc()); b.wins('r', 0, bz, bw, bd, [1.1, 4.3, 7.4], 4, 1.0, 1.5, gls, M.dirtConc()); b.wins('b', 0, bz, bw, bd, [1.1, 4.3, 7.4], 5, 1.0, 1.5, gls, M.dirtConc());
      for (const yy of [3.2, 6.4]) { b.box(3.2, 0.08, 1.0, -4.5, yy, fz + 0.5, M.bars(), 1, true); b.box(3.2, 0.9, 0.04, -4.5, yy, fz + 1.0, M.bars(), 1, true); } b.box(0.6, 6.4, 0.06, -3.2, 0, fz + 0.75, M.bars(), 1, true); // fire escape
      b.box(1.6, 1.3, 1.1, bw / 2 + 0.6, 0, fz - 1.5, M.trim('#3d5b45'), 1, true); walkTo(b, 0, fz + 1.15, ld / 2); yardJunk(b, -bw / 2 + 1, fz + 1.8, r); }
    else { // boarded (the one vacant house type): boarded ground floor, otherwise intact
      const wall = M.siding('#b9b4aa', 70); b.box(bw + 0.1, 0.42, bd + 0.1, 0, 0, bz, M.brickDark(), 1.1); b.box(bw, 5.4, bd, 0, 0.4, bz, wall, 1.6); b.roof(bw + 0.6, bd + 0.6, 2.6, 0, 5.8, bz, M.shingle('#3a3836', 0.7), false); eaves(b, bw + 0.6, bd + 0.6, 5.82, bz, gutter);
      b.box(bw, 0.4, 2.2, 0, 0, fz + 1.1, M.woodOld(), 1, true); b.box(0.14, 2.4, 0.14, -bw / 2 + 0.2, 0.4, fz + 2.0, M.woodOld(), 1, true); b.box(0.14, 2.4, 0.14, bw / 2 - 0.2, 0.4, fz + 2.0, M.woodOld(), 1, true); b.box(bw + 0.3, 0.12, 2.5, 0, 3.0, fz + 1.2, M.shingle('#3a3836', 0.7), 1, true).rotation.x = 0.14;
      b.box(1.0, 2.1, 0.1, 0, 0.6, fz + 0.04, M.plywood()); b.wins('f', 0, bz, bw, bd, [1.2], 3, 1.0, 1.3, M.plywood(), undefined, (i) => i === 1); b.wins('f', 0, bz, bw, bd, [3.8], 3, 1.0, 1.3, gls, M.trim('#d6d0c4'));
      b.wins('l', 0, bz, bw, bd, [1.2, 3.8], 2, 1.0, 1.3, gls, M.trim('#d6d0c4')); b.wins('r', 0, bz, bw, bd, [1.2, 3.8], 2, 1.0, 1.3, gls, M.trim('#d6d0c4')); b.wins('b', 0, bz, bw, bd, [1.2, 3.8], 2, 1.0, 1.3, gls, M.trim('#d6d0c4'));
      walkTo(b, 0, fz + 2.2, ld / 2); fenceBroken(b, -lw / 2, lw / 2, ld / 2 - 0.3, r, 'wood', 0.2); yardJunk(b, -lw / 2 + 1, fz + 1.5, r, 2); }
    return b.g;
  };

  // ================= LUXURY HILLS =================
  const gate = (b: B, lw: number, ld: number, dx: number, wallM: THREE.Material, capM: THREE.Material) => { const z = ld / 2 - 0.4; const gw = 6.4; // stone/stucco front wall, pillars with lamps, iron gate leaves swung wide open inward so cars drive straight out
    for (const [a, c] of [[-lw / 2, dx - gw / 2], [dx + gw / 2, lw / 2]]) if (c - a > 0.3) b.box(c - a, 1.3, 0.45, (a + c) / 2, 0, z, wallM, 1.2, true);
    for (const sx of [-1, 1]) {
      const px = dx + sx * (gw / 2 + 0.4);
      b.box(0.8, 2.4, 0.8, px, 0, z, wallM, 1.2, true); b.box(0.95, 0.18, 0.95, px, 2.4, z, capM, 1, true); b.box(0.3, 0.4, 0.3, px, 2.58, z, M.gold(), 1, true);
      // Open iron gate leaf tucked inward along the driveway edge (leaves full 5.6m clear driving opening)
      const leafLen = 2.3; const gx = dx + sx * (gw / 2 - 0.12); const gz = z - leafLen / 2 - 0.15;
      for (let i = 0; i < 6; i++) b.box(0.05, 1.85, 0.05, gx, 0.1, z - 0.25 - i * (leafLen - 0.2) / 5, M.alu(), 1, true);
      b.box(0.07, 0.07, leafLen, gx, 1.9, gz, M.alu(), 1, true); b.box(0.07, 0.07, leafLen, gx, 0.35, gz, M.alu(), 1, true);
    } };
  const drive = (b: B, dx: number, z0: number, z1: number, w = 5.4) => {
    const ww = Math.max(w, 5.2);
    b.box(ww, 0.07, z1 - z0 + 0.4, dx, 0.025, (z0 + z1) / 2, M.travertine(), 1.6, true);
    // Subtle stone curbing along both edges of the estate driveway
    for (const sx of [-1, 1]) b.box(0.22, 0.1, z1 - z0, dx + sx * (ww / 2 + 0.11), 0.025, (z0 + z1) / 2, M.stoneWall(), 1.5, true);
  };
  const pool = (b: B, x: number, z: number, w: number, d: number, deck = 2) => {
    // Perimeter travertine coping around recessed deep-blue liner + translucent water surface (matches PROC_POOLS)
    b.box(w + deck * 2, 0.34, deck, x, 0, z - d / 2 - deck / 2, M.travertine(), 1.6, true);
    b.box(w + deck * 2, 0.34, deck, x, 0, z + d / 2 + deck / 2, M.travertine(), 1.6, true);
    b.box(deck, 0.34, d, x - w / 2 - deck / 2, 0, z, M.travertine(), 1.6, true);
    b.box(deck, 0.34, d, x + w / 2 + deck / 2, 0, z, M.travertine(), 1.6, true);
    b.box(w, 0.04, d, x, 0.02, z, M.poolLiner(), 1, true);
    b.box(w, 0.04, d, x, 0.26, z, M.pool(), 1, true);
    // Stainless steel climb-out handrails at shallow end
    for (const rz of [-0.28, 0.28]) { b.cyl(0.03, 0.03, 0.85, x - w / 2 - 0.18, 0.28, z + rz, M.alu()); b.cyl(0.03, 0.03, 0.45, x - w / 2 + 0.12, 0.32, z + rz, M.alu()); }
    for (let i = 0; i < 3; i++) { b.box(0.7, 0.35, 1.9, x - w / 2 + 1.2 + i * 1.3, 0.34, z + d / 2 + deck - 1.1, M.render(), 1, true); }
    b.cyl(0.04, 0.04, 2.2, x + w / 2 + 1, 0.34, z + d / 2 + 0.8, M.alu()); const pg = new THREE.ConeGeometry(1.3, 0.5, 10); pg.translate(x + w / 2 + 1, 2.6, z + d / 2 + 0.8); b.add(pg, M.render(), true);
  };
  const luxLot = (b: B, lw: number, ld: number) => b.box(lw, 0.05, ld, 0, 0, 0, M.lawnLux(), 3, true);
  const buildLux = (slug: string): THREE.Group => {
    const b = new B(); const r = R(slug); const sp = PROC[slug]; const [lw, ld] = sp.lot; const dx = sp.drive ?? 0; luxLot(b, lw, ld); const G = M.glass();
    if (slug === 'proc-lx-modern') { // two cantilevered boxes: glass ground floor + white render upper with teak fins, flat roofs, infinity pool
      const z0 = -8; b.box(18, 3.6, 10, -2, 0.1, z0, G); b.box(4, 3.6, 10, 8.5, 0.1, z0, M.render(), 2); b.box(26, 0.35, 12.5, 1, 3.7, z0 + 0.6, M.render(), 2); // slab overhang
      b.box(22, 3.4, 9, 3, 4.05, z0 - 1.0, M.render(), 2); b.box(14, 2.6, 0.12, 0, 4.45, z0 + 3.55, G, 1, false); b.box(24, 0.3, 11, 3, 7.45, z0 - 0.5, M.render(), 2);
      for (let i = 0; i < 9; i++) b.box(0.12, 3.2, 0.35, 9.2 + i * 0.45, 4.1, z0 + 3.6, M.teak(), 1, true); b.box(6, 3.4, 0.1, -8.5, 4.05, z0 - 5.55, M.teak(), 1.5, true);
      b.box(13, 1.1, 0.04, -2.5, 3.95, z0 + 6.7, M.glassRail(), 1, true); // terrace rail
      b.box(5.8, 3.0, 6, 13, 0.1, z0 - 1, M.stoneWall(), 1.5); b.box(5.0, 2.5, 0.08, 13, 0.1, z0 + 2.03, M.alu(), 1, true); // garage wing (stone) with aluminium door
      pool(b, -4, 6, 14, 4.2); drive(b, dx, z0 + 2, ld / 2, 4); gate(b, lw, ld, dx, M.stoneWall(), M.render());
      for (const x of [-16, -12, 16]) b.cypress(x, ld / 2 - 2.5, 5.5 + r() * 2); for (let i = 0; i < 6; i++) b.shrub(-15 + i * 1.6, z0 + 6.2, 0.6); }
    else if (slug === 'proc-lx-medit') { // U-plan stucco villa, terracotta hip roofs, arched loggia (columns), courtyard pool, palms, fountain
      const z0 = -10, S = M.stucco('#e9dcc2'), T = M.terracotta(); b.box(20, 6.4, 10, 0, 0.2, z0, S, 1.5); b.roof(21.4, 11.4, 2.8, 0, 6.6, z0, T, true, 1.4);
      for (const sx of [-1, 1]) { b.box(7, 3.8, 12, sx * 11.5, 0.2, z0 + 9, S, 1.5); b.roof(8.2, 13.2, 1.8, sx * 11.5, 4.0, z0 + 9, T, true, 1.4); b.wins('f', sx * 11.5, z0 + 9, 7, 12, [1.1], 2, 1.1, 1.7, G, M.trim('#6b4a2e')); b.wins(sx < 0 ? 'l' : 'r', sx * 11.5, z0 + 9, 7, 12, [1.1], 3, 1.1, 1.7, G, M.trim('#6b4a2e')); }
      for (let i = 0; i < 6; i++) b.cyl(0.24, 0.28, 3.0, -7 + i * 2.8, 0.2, z0 + 6.2, S, 10); b.box(17, 0.6, 1.6, 0, 3.2, z0 + 5.8, S, 1.5); b.roof(17.6, 2.2, 0.6, 0, 3.8, z0 + 5.8, T, false, 1.4); // loggia
      b.wins('f', 0, z0, 20, 10, [3.9], 6, 1.1, 1.8, G, M.trim('#6b4a2e')); b.wins('f', 0, z0, 20, 10, [0.9], 4, 1.4, 2.2, G, M.trim('#6b4a2e')); b.wins('l', 0, z0, 20, 10, [3.9], 3, 1.0, 1.6, G, M.trim('#6b4a2e')); b.wins('r', 0, z0, 20, 10, [3.9], 3, 1.0, 1.6, G, M.trim('#6b4a2e'));
      for (let i = 0; i < 6; i++) b.box(1.1, 0.12, 0.6, -7 + i * 2.8, 3.8, z0 + 5.2 + 0.4, M.alu(), 1, true); pool(b, 0, z0 + 11, 10, 4.5); b.cyl(1.4, 1.6, 0.6, 0, 0, ld / 2 - 7, M.limestone(), 14); b.cyl(0.2, 0.3, 1.4, 0, 0.6, ld / 2 - 7, M.limestone(), 8); b.cyl(1.25, 1.25, 0.05, 0, 0.55, ld / 2 - 7, M.water(), 14);
      drive(b, dx, z0 + 15, ld / 2, 4); b.box(14, 0.05, 4, -7, 0.02, ld / 2 - 7, M.travertine(), 1.6, true); gate(b, lw, ld, dx, S, T);
      for (const [x, z] of [[17, -2], [-17, -2]]) b.palm(x, z, 7 + r() * 3); for (const x of [-15, -9, 9, 15]) b.cypress(x, -16, 6 + r() * 2); }
    else if (slug === 'proc-lx-estate') { // symmetric limestone estate: centre block + wings, slate hip roofs, columned portico with pediment, motor court + fountain, clipped hedges
      const z0 = -10, Ls = M.limestone(), Sl = M.slate(); b.box(16, 9, 13, 0, 0.3, z0, Ls, 1.2); b.roof(17, 14, 3.6, 0, 9.3, z0, Sl, true, 1.2); b.box(16.4, 0.4, 13.4, 0, 9.0, z0, M.render(), 2, true);
      for (const sx of [-1, 1]) { b.box(11, 6.6, 11, sx * 13.5, 0.3, z0, Ls, 1.2); b.roof(11.8, 11.8, 2.6, sx * 13.5, 6.9, z0, Sl, true, 1.2); b.wins('f', sx * 13.5, z0, 11, 11, [1.2, 4.4], 3, 1.2, 2.0, G, M.render()); b.wins(sx < 0 ? 'l' : 'r', sx * 13.5, z0, 11, 11, [1.2, 4.4], 3, 1.2, 2.0, G, M.render()); b.box(1.2, 1.6, 1.2, sx * 16, 9.5, z0 - 2, Ls, 1.2, true); }
      for (let i = 0; i < 4; i++) b.cyl(0.38, 0.42, 6.6, -4.5 + i * 3, 0.6, z0 + 9, M.render(), 12); b.box(11, 0.8, 3.6, 0, 7.2, z0 + 8.2, M.render(), 2); b.roof(11.6, 4.0, 1.6, 0, 8.0, z0 + 8.4, Ls, false, 1.2).rotation.y = 0; // portico
      for (let i = 0; i < 4; i++) b.box(11 - i * 0.2, 0.15 * (4 - i), 0.5, 0, 0.3, z0 + 10.6 + i * 0.5, M.render(), 1, true); b.box(2.0, 3.2, 0.1, 0, 0.9, z0 + 6.53, M.door('#2a2a30')); b.wins('f', 0, z0, 16, 13, [5.2], 5, 1.2, 2.2, G, M.render()); b.wins('b', 0, z0, 16, 13, [1.4, 5.2], 5, 1.2, 2.2, G, M.render());
      b.cyl(7, 7, 0.05, 0, 0, z0 + 20, M.travertine(), 24); b.cyl(2.0, 2.2, 0.7, 0, 0.05, z0 + 20, Ls, 16); b.cyl(1.85, 1.85, 0.05, 0, 0.7, z0 + 20, M.water(), 16); b.cyl(0.3, 0.5, 1.8, 0, 0.7, z0 + 20, Ls, 10); b.cyl(0.9, 0.3, 0.3, 0, 2.5, z0 + 20, Ls, 10);
      drive(b, dx, z0 + 26, ld / 2, 5); gate(b, lw, ld, dx, M.limestone(), M.render()); for (const sx of [-1, 1]) { b.box(12, 1.0, 1.0, sx * 12, 0, z0 + 16, M.hedge(), 1, true); b.box(1.0, 1.0, 10, sx * 18.5, 0, z0 + 22, M.hedge(), 1, true); for (let i = 0; i < 3; i++) b.cypress(sx * (8 + i * 4), ld / 2 - 2, 5); }
      pool(b, 0, -18.5, 16, 3.2, 1.2); }
    else if (slug === 'proc-lx-hillside') { // multi-level terraced house on a stone podium (retaining walls), stacked glass tiers stepping back, pool on the podium
      const St = M.stoneWall(); b.box(30, 3.2, 20, 0, 0, -6, St, 1.5); b.box(30.4, 0.25, 20.4, 0, 3.2, -6, M.render(), 2, true); for (let i = 0; i < 5; i++) b.box(3, 0.2 * (5 - i), 0.45, -12, 0, 4 + i * 0.45, M.render(), 1, true);
      b.box(22, 3.6, 10, 1, 3.45, -10, G); b.box(23, 0.3, 11.5, 1, 7.05, -9.4, M.render(), 2); for (const x of [-10, 12]) b.box(0.6, 3.6, 10, x, 3.45, -10, M.render(), 2);
      b.box(15, 3.3, 7.5, 3, 7.35, -12, G); b.box(16, 0.3, 9, 3, 10.65, -11.7, M.render(), 2); b.box(5, 3.3, 7.5, -7, 7.35, -12, M.teak(), 1.5); b.box(22.5, 1.0, 0.04, 1, 3.45, -3.6, M.glassRail(), 1, true); b.box(15, 1.0, 0.04, 3, 7.35, -7.4, M.glassRail(), 1, true);
      pool(b, 2, 0.5, 15, 3.4, 1.2); for (const x of [-13, 13]) b.box(0.04, 1.0, 20, x + 1.8, 3.45, -6, M.glassRail(), 1, true); b.box(6, 2.8, 0.1, 10, 0.1, 4.05, M.alu(), 1, true); // podium garage door
      drive(b, dx, 4, ld / 2, 4); gate(b, lw, ld, dx, St, M.render()); /* t1198u: front courtyard / driveway kept clear of palms */ for (let i = 0; i < 8; i++) b.shrub(-14 + i * 3.6, 5.5, 0.55); }
    else { // tennis court with dark windscreen fence, lights
      { const g = new THREE.PlaneGeometry(lw, ld); g.rotateX(-Math.PI / 2); g.translate(0, 0.06, 0); b.add(g, M.court(), true); } b.box(12.8, 0.9, 0.05, 0, 0.05, 0, M.alu(), 1, true);
      for (const [w, d, x, z] of [[lw, 0.05, 0, -ld / 2], [lw, 0.05, 0, ld / 2], [0.05, ld, -lw / 2, 0], [0.05, ld, lw / 2, 0]] as const) b.box(w, 3.4, d, x, 0.05, z, M.fenceDark(), 1, true);
      for (const [x, z] of [[-lw / 2, -ld / 4], [lw / 2, -ld / 4], [-lw / 2, ld / 4], [lw / 2, ld / 4]]) { b.cyl(0.07, 0.09, 7, x, 0, z, M.alu()); b.box(0.8, 0.25, 0.5, x * 0.96, 7, z, M.alu(), 1, true); } }
    return b.g;
  };
  // ================= extra textures / materials for the other districts
  const curtain = (base: string, mull: string, spandrel: string, bays: number): Draw => (g, n, r) => { // 1 tile = one 3.6 m floor x 3.6 m
    const gr = g.createLinearGradient(0, 0, n, n); const c = new THREE.Color(base); gr.addColorStop(0, '#' + c.clone().offsetHSL(0, 0, 0.08).getHexString()); gr.addColorStop(0.55, base); gr.addColorStop(1, '#' + c.clone().offsetHSL(0, 0, -0.06).getHexString()); g.fillStyle = gr; g.fillRect(0, 0, n, n);
    g.fillStyle = spandrel; g.fillRect(0, n * 0.8, n, n * 0.2); g.fillStyle = mull; for (let i = 0; i <= bays; i++) g.fillRect(i * n / bays - 2, 0, 4, n); g.fillRect(0, n * 0.8 - 2, n, 4); g.fillRect(0, 0, n, 3);
    for (let i = 0; i < bays; i++) if (r() < 0.35) { g.fillStyle = 'rgba(230,220,200,0.10)'; g.fillRect(i * n / bays + 3, 4, n / bays - 6, n * 0.75); } };
  const beach: Draw = (g, n, r) => { g.fillStyle = '#e8d8b0'; g.fillRect(0, 0, n, n); noise(g, n, r, 0.12, 2000); };
  const helipad: Draw = (g, n) => { g.fillStyle = '#3a3d42'; g.fillRect(0, 0, n, n); g.strokeStyle = '#f2f2f2'; g.lineWidth = n * 0.03; g.beginPath(); g.arc(n / 2, n / 2, n * 0.4, 0, 6.3); g.stroke(); g.fillStyle = '#f2f2f2'; g.fillRect(n * 0.36, n * 0.3, n * 0.07, n * 0.4); g.fillRect(n * 0.57, n * 0.3, n * 0.07, n * 0.4); g.fillRect(n * 0.36, n * 0.47, n * 0.28, n * 0.06); };
  const garageDoor: Draw = (g, n) => { g.fillStyle = '#ecebe6'; g.fillRect(0, 0, n, n); g.fillStyle = 'rgba(0,0,0,0.12)'; for (let i = 1; i < 5; i++) g.fillRect(0, i * n / 5, n, 3); for (let i = 1; i < 4; i++) g.fillRect(i * n / 4, 0, 2, n); };
  const X = {
    glassBlue: () => mat('glass-cw-blue', { roughness: 0.12, metalness: 0.7 }, tex('cwBlue', 256, curtain('#34506a', '#c8ccd0', '#2a3540', 2))),
    glassTeal: () => mat('glass-cw-teal', { roughness: 0.1, metalness: 0.75 }, tex('cwTeal', 256, curtain('#2f6a6e', '#d9dcde', '#1f3d40', 3))),
    glassGold: () => mat('glass-cw-gold', { roughness: 0.12, metalness: 0.85 }, tex('cwGold', 256, curtain('#6b5a3a', '#e8d9b0', '#3c3326', 2))),
    glassSilver: () => mat('glass-cw-silver', { roughness: 0.08, metalness: 0.9 }, tex('cwSilver', 256, curtain('#7a8790', '#f0f2f4', '#4d565c', 4))),
    glassDark: () => mat('glass-cw-dark', { roughness: 0.08, metalness: 0.85 }, tex('cwDark', 256, curtain('#1d2630', '#5a6670', '#151a20', 3))),
    concrete: () => mat('concrete', { roughness: 0.85 }, tex('concrete', 128, plaster('#b9b5ad', 0.08))),
    sidingNew: (c: string) => mat('sidingNew' + c, { roughness: 0.75 }, tex('sidingNew' + c, 256, siding(c, 0))),
    brickNew: () => mat('brickNew', { roughness: 0.9 }, tex('brickNew', 256, brick('#9a4a34', '#d4cec4', 0.05))),
    stoneFront: () => mat('stoneFront', { roughness: 0.9 }, tex('stoneFront', 256, stone('#b3a48c'))),
    shingleNew: (c: string) => mat('shingleNew' + c, { roughness: 0.9 }, tex('shingleNew' + c, 256, shingle(c, 0.02))),
    metalRoof: () => mat('metalRoof', { color: '#2b2e33', roughness: 0.45, metalness: 0.6 }),
    garage: () => mat('garageDoor', { roughness: 0.6 }, tex('garageDoor', 128, garageDoor)),
    white: () => mat('whiteTrim', { color: '#f4f3ee', roughness: 0.6 }),
    black: () => mat('blackTrim', { color: '#1c1c1e', roughness: 0.5 }),
    picket: () => mat('picket', { color: '#f2f0ea', roughness: 0.7 }),
    flowers: () => mat('flowers', { color: '#c8507a', roughness: 0.9 }),
    sand: () => mat('sand', { roughness: 1 }, tex('sand', 128, beach)),
    helipad: () => mat('helipad', { roughness: 0.8 }, tex('helipad', 256, helipad)),
    awning: (c: string) => mat('awning' + c, { color: c, roughness: 0.8 }),
    canvasW: () => mat('canvasW', { color: '#f6f3ea', roughness: 0.9, side: THREE.DoubleSide }),
    blueAccent: () => mat('blueAccent', { color: '#2d5fa8', roughness: 0.6 }),
    chrome: () => mat('chrome', { color: '#d8dde2', roughness: 0.15, metalness: 1 }),
    goldLux: () => mat('goldLux', { color: '#c9a35a', roughness: 0.25, metalness: 1 }),
  };
  const lawnNew = (b: B, w: number, d: number) => b.box(w, 0.05, d, 0, 0, 0, M.lawnLux(), 3, true);
  // ================= SUBURBAN HEIGHTS
  const garageWing = (b: B, x: number, z0: number, w: number, d: number, wall: THREE.Material, roof: THREE.Material, doors: number) => { b.box(w, 3.1, d, x, 0.15, z0, wall, 1.6); b.roof(w + 0.6, d + 0.6, 1.5, x, 3.25, z0, roof, false); for (let i = 0; i < doors; i++) { const dw = (w - 0.8 * (doors + 1)) / doors; b.box(dw, 2.3, 0.08, x - w / 2 + 0.8 + dw / 2 + i * (dw + 0.8), 0.15, z0 + d / 2 + 0.03, X.garage(), 2.4); } };
  const picket = (b: B, x0: number, x1: number, z: number, h = 1.0) => { b.box(x1 - x0, 0.08, 0.06, (x0 + x1) / 2, h * 0.75, z, X.picket(), 1, true); b.box(x1 - x0, 0.08, 0.06, (x0 + x1) / 2, h * 0.3, z, X.picket(), 1, true); for (let x = x0; x <= x1; x += 0.35) b.box(0.08, h, 0.03, x, 0, z, X.picket(), 1, true); };
  const privacy = (b: B, x0: number, z0: number, x1: number, z1: number) => { const wood = M.teak(); if (Math.abs(x1 - x0) > 0.1) b.box(Math.abs(x1 - x0), 1.8, 0.08, (x0 + x1) / 2, 0, z0, wood, 1.5, true); else b.box(0.08, 1.8, Math.abs(z1 - z0), x0, 0, (z0 + z1) / 2, wood, 1.5, true); };
  const beds = (b: B, x0: number, x1: number, z: number) => { b.box(x1 - x0, 0.25, 1.1, (x0 + x1) / 2, 0, z, M.woodOld(), 1, true); for (let x = x0 + 0.5; x < x1; x += 1.1) { b.shrub(x, z, 0.42); b.shrub(x + 0.5, z + 0.2, 0.22, 0.2, X.flowers()); } };
  const buildSub = (slug: string): THREE.Group => { const b = new B(); const r = R(slug); const sp = PROC[slug]; const [lw, ld] = sp.lot; const [bw, bd, bz] = sp.body; lawnNew(b, lw, ld); const fz = bz + bd / 2; const G = M.glass(); const dx = sp.drive ?? 0;
    if (slug === 'proc-sb-colonial') { const hw = 12; const hx = -3.5; b.box(hw, 6.2, bd, hx, 0.3, bz, X.sidingNew('#e8e4da'), 1.6); b.box(hw, 6.2, 0.15, hx, 0.3, fz + 0.05, X.brickNew(), 1.1); b.roof(hw + 0.8, bd + 0.8, 3.0, hx, 6.5, bz, X.shingleNew('#3b3f45'), false);
      b.box(1.2, 2.4, 0.1, hx, 0.45, fz + 0.15, M.door('#24384e')); b.box(3.4, 0.25, 1.8, hx, 0.3, fz + 1.0, M.travertine(), 1, true); for (const sx of [-1, 1]) b.cyl(0.14, 0.16, 3.0, hx + sx * 1.4, 0.55, fz + 1.7, X.white(), 10); b.roof(3.8, 2.2, 0.9, hx, 3.55, fz + 1.0, X.shingleNew('#3b3f45'), false);
      b.wins('f', hx, bz, hw, bd, [1.0, 3.9], 4, 1.1, 1.6, G, X.white(), (i, f) => f === 0 && (i === 1 || i === 2)); b.wins('f', hx, bz, hw, bd, [3.9], 1, 1.0, 1.4, G, X.white()); b.wins('l', hx, bz, hw, bd, [1.0, 3.9], 3, 1.0, 1.5, G, X.white()); b.wins('b', hx, bz, hw, bd, [1.0, 3.9], 4, 1.0, 1.5, G, X.white());
      for (const k of [0, 1]) b.box(0.4, 1.6, 0.06, hx - 4.6 + k * 9.2, 3.9, fz + 0.1, M.door('#24384e'), 1, true);
      garageWing(b, 6.5, bz + 0.5, 7, 9, X.sidingNew('#e8e4da'), X.shingleNew('#3b3f45'), 2); beds(b, hx - 5.5, hx - 1.4, fz + 0.9); beds(b, hx + 1.4, hx + 5.5, fz + 0.9); privacy(b, -lw / 2, bz - bd / 2 - 0.5, -lw / 2, -ld / 2); privacy(b, lw / 2, bz - bd / 2 - 0.5, lw / 2, -ld / 2); privacy(b, -lw / 2, -ld / 2 + 0.05, lw / 2, -ld / 2);
      b.box(4.4, 0.05, ld / 2 - fz, dx, 0.02, (ld / 2 + fz) / 2, M.dirtConc(), 2, true); b.box(1.2, 0.05, ld / 2 - fz - 2, hx, 0.03, (ld / 2 + fz + 2) / 2, M.travertine(), 1, true); b.cypress(-lw / 2 + 2, ld / 2 - 2, 3.5); b.shrub(lw / 2 - 2, ld / 2 - 3, 1.2); }
    else if (slug === 'proc-sb-craftsman') { const hw = 11; const hx = 3; b.box(hw, 1.2, bd, hx, 0.2, bz, X.stoneFront(), 1.2); b.box(hw, 5.0, bd, hx, 1.4, bz, X.sidingNew('#7d8a76'), 1.6); b.roof(hw + 1.2, bd + 1.2, 2.6, hx, 6.4, bz, X.shingleNew('#4a3d33'), false); b.roof(6, 4, 2.2, hx + 2, 4.0, fz + 1.4, X.shingleNew('#4a3d33'), false);
      b.box(hw, 0.3, 3.0, hx, 0.2, fz + 1.5, M.travertine(), 1, true); for (const sx of [-4.8, -0.6, 3.6]) { b.box(0.7, 1.1, 0.7, hx + sx, 0.5, fz + 2.6, X.stoneFront(), 1, true); b.box(0.32, 2.0, 0.32, hx + sx, 1.6, fz + 2.6, X.white(), 1, true); } b.box(hw + 0.4, 0.35, 3.4, hx, 3.6, fz + 1.5, X.white(), 1, true);
      b.box(1.1, 2.3, 0.1, hx - 2, 1.4, fz + 0.06, M.door('#7a4a28')); b.wins('f', hx + 1.5, bz, 7, bd, [2.0], 2, 1.4, 1.5, G, X.white()); b.wins('f', hx, bz, hw, bd, [4.6], 3, 1.0, 1.3, G, X.white()); b.wins('r', hx, bz, hw, bd, [2.0, 4.6], 3, 1.0, 1.4, G, X.white()); b.wins('b', hx, bz, hw, bd, [2.0, 4.6], 3, 1.0, 1.4, G, X.white());
      garageWing(b, -6.5, bz + 0.5, 6.5, 9, X.sidingNew('#7d8a76'), X.shingleNew('#4a3d33'), 1); beds(b, hx - 5, hx + 5, fz + 3.6); privacy(b, -lw / 2, bz - bd / 2, -lw / 2, -ld / 2); privacy(b, lw / 2, bz - bd / 2, lw / 2, -ld / 2); privacy(b, -lw / 2, -ld / 2 + 0.05, lw / 2, -ld / 2);
      b.box(4, 0.05, ld / 2 - fz, dx, 0.02, (ld / 2 + fz) / 2, M.dirtConc(), 2, true); picket(b, -lw / 2 + 5, lw / 2, ld / 2 - 0.3); b.shrub(hx + 6, ld / 2 - 3, 1.4); }
    else if (slug === 'proc-sb-farmhouse') { const hw = 13; const hx = -3; b.box(hw, 6.0, bd, hx, 0.3, bz, X.sidingNew('#f2f1ec'), 1.2); b.roof(hw + 0.6, bd + 0.6, 4.4, hx, 6.3, bz, X.metalRoof(), false); b.roof(5, bd * 0.6, 3.6, hx + 3, 6.3, fz - 2, X.metalRoof(), false);
      b.box(hw, 0.25, 2.6, hx, 0.3, fz + 1.3, M.teak(), 1, true); for (let i = 0; i < 5; i++) b.box(0.22, 2.8, 0.22, hx - hw / 2 + 0.5 + i * (hw - 1) / 4, 0.55, fz + 2.4, X.black(), 1, true); b.box(hw + 0.3, 0.12, 2.9, hx, 3.35, fz + 1.35, X.metalRoof(), 1, true).rotation.x = 0.1;
      b.box(1.2, 2.4, 0.1, hx, 0.5, fz + 0.06, M.door('#1c1c1e')); b.wins('f', hx, bz, hw, bd, [1.0, 4.0], 4, 1.0, 1.7, G, X.black(), (i, f) => f === 0 && i === 2); b.wins('l', hx, bz, hw, bd, [1.0, 4.0], 3, 1.0, 1.6, G, X.black()); b.wins('b', hx, bz, hw, bd, [1.0], 5, 1.0, 1.7, G, X.black());
      garageWing(b, 7, bz + 0.5, 7, 9, X.sidingNew('#f2f1ec'), X.metalRoof(), 2); beds(b, hx - 6, hx + 6, fz + 3.2); privacy(b, -lw / 2, -ld / 2 + 0.05, lw / 2, -ld / 2); privacy(b, -lw / 2, bz - bd / 2, -lw / 2, -ld / 2);
      b.box(4.4, 0.05, ld / 2 - fz, dx, 0.02, (ld / 2 + fz) / 2, M.dirtConc(), 2, true); for (const x of [-lw / 2 + 2, -lw / 2 + 5]) b.cypress(x, ld / 2 - 2, 3 + r()); }
    else { // townhomes: 4 attached units, alternating brick / siding, each with a garage + balcony
      const n = 4, uw = bw / n; for (let i = 0; i < n; i++) { const ux = -bw / 2 + uw / 2 + i * uw; const wall = i % 2 ? X.brickNew() : X.sidingNew(['#c9d3d8', '#e3d9c6'][i % 4 === 0 ? 0 : 1]); b.box(uw, 8.2, bd, ux, 0.2, bz, wall, i % 2 ? 1.1 : 1.6); b.box(uw + 0.05, 0.4, bd + 0.3, ux, 8.4, bz, X.white(), 1, true);
        b.box(3.0, 2.3, 0.08, ux - 1.6, 0.2, fz + 0.03, X.garage(), 2.4); b.box(1.0, 2.3, 0.1, ux + 2.3, 0.4, fz + 0.06, M.door(i % 2 ? '#2b3a4a' : '#6b2e2e')); stoop(b, ux + 2.3, fz + 0.1, M.travertine());
        b.box(uw - 1.2, 0.15, 1.2, ux, 3.2, fz + 0.6, X.white(), 1, true); b.box(uw - 1.2, 1.0, 0.04, ux, 3.35, fz + 1.2, M.glassRail(), 1, true); b.wins('f', ux, bz, uw, bd, [3.6, 6.2], 2, 1.1, 1.6, G, X.white()); b.wins('b', ux, bz, uw, bd, [1.0, 3.6, 6.2], 2, 1.1, 1.5, G, X.white()); b.shrub(ux + 0.8, fz + 1.2, 0.5); }
      for (let i = 0; i < n; i++) b.box(3.4, 0.05, ld / 2 - fz, -bw / 2 + uw / 2 + i * uw - 1.6, 0.02, (ld / 2 + fz) / 2, M.dirtConc(), 2, true); }
    return b.g; };
  // ================= DOWNTOWN
  const podium = (b: B, w: number, d: number, h: number, wall: THREE.Material, r: () => number) => { b.box(w, h, d, 0, 0, 0, wall, 2); const G = M.glass(); const cols = ['#9a2a2a', '#1f4a6b', '#2f5a3a', '#6b4a1f', '#3a3a3a'];
    for (const [face, len] of [['f', w], ['b', w], ['l', d], ['r', d]] as const) { const n = Math.max(2, Math.floor(len / 6)); for (let i = 0; i < n; i++) { const a = ((i + 0.5) / n - 0.5) * len * 0.9; const [px, pz, rw, rd] = face === 'f' ? [a, d / 2 + 0.05, 4.6, 0.1] : face === 'b' ? [a, -d / 2 - 0.05, 4.6, 0.1] : face === 'l' ? [-w / 2 - 0.05, a, 0.1, 4.6] : [w / 2 + 0.05, a, 0.1, 4.6];
      const pane = b.box(rw, 3.2, rd, px, 0.3, pz, G, 1, true); pane.userData.pane = face === 'f' ? [0, 1] : face === 'b' ? [0, -1] : face === 'l' ? [-1, 0] : [1, 0];
      const out = face === 'f' ? [0, 1] : face === 'b' ? [0, -1] : face === 'l' ? [-1, 0] : [1, 0]; b.box(rw === 0.1 ? 1.2 : 4.8, 0.12, rw === 0.1 ? 4.8 : 1.2, px + out[0] * 0.6, 3.7, pz + out[1] * 0.6, X.awning(cols[Math.floor(r() * cols.length)]), 1, true); } } };
  const roofMech = (_b: B, _w: number, _d: number, _y: number, _r: () => number) => { /* t986u: fittings are added generically (roofFittings) so they match the colliders */ };
  const buildDowntown = (slug: string): THREE.Group => { const b = new B(); const r = R(slug); const [lw, ld, lh] = PROC[slug].lot;
    if (slug === 'proc-dt-glass' || slug === 'proc-dt-glasstall') { const tall = slug.endsWith('tall'); podium(b, lw, ld, 8, X.stoneFront(), r); const th = lh - 14; const cw = tall ? X.glassTeal() : X.glassBlue(); b.box(lw - 8, th, ld - 8, 0, 8, 0, cw, 3.6);
      for (let y = 8 + 18; y < 8 + th; y += 18) b.box(lw - 7.6, 0.5, ld - 7.6, 0, y, 0, X.white(), 1, true); b.box(lw - 14, 6, ld - 14, 0, 8 + th, 0, cw, 3.6); roofMech(b, lw - 14, ld - 14, 14 + th, r); if (tall) b.cyl(0.3, 0.6, 14, 0, 14 + th, 0, X.chrome()); }
    else if (slug === 'proc-dt-condo') { podium(b, lw, ld, 6, X.concrete(), r); const fl = Math.floor((lh - 8) / 3.2); b.box(lw - 4, fl * 3.2, ld - 4, 0, 6, 0, X.glassDark(), 3.2);
      for (let f = 1; f <= fl; f++) { const y = 6 + f * 3.2 - 0.2; b.box(lw - 2, 0.22, ld - 4, 0, y, 0, X.concrete(), 2, true); b.box(lw - 2, 1.0, 0.04, 0, y + 0.2, (ld - 4) / 2 + 0.95, M.glassRail(), 1, true); b.box(lw - 2, 1.0, 0.04, 0, y + 0.2, -(ld - 4) / 2 - 0.95, M.glassRail(), 1, true); } b.box(lw - 2, 1.4, ld - 2, 0, 6 + fl * 3.2, 0, X.concrete(), 2, true); }
    else { // hotel: stone base, slab tower with vertical fins + crown
      podium(b, lw, ld, 9, X.stoneFront(), r); const th = lh - 16; b.box(lw - 4, th, ld - 6, 0, 9, 0, X.glassGold(), 3.6); for (let i = 0; i <= 12; i++) { const x = -(lw - 4) / 2 + i * (lw - 4) / 12; b.box(0.5, th, 0.9, x, 9, (ld - 6) / 2 + 0.4, M.limestone(), 2, true); b.box(0.5, th, 0.9, x, 9, -(ld - 6) / 2 - 0.4, M.limestone(), 2, true); }
      b.box(lw - 2, 4, ld - 4, 0, 9 + th, 0, X.stoneFront(), 2); b.box(14, 3, 0.4, 0, 9 + th + 4, 0, X.goldLux(), 1, true); b.box(lw + 2, 0.4, 5, 0, 5, ld / 2 + 2.5, X.goldLux(), 1, true); }
    return b.g; };
  // ================= BILLIONAIRE ISLAND
  const cabana = (b: B, x: number, z: number) => { for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) b.cyl(0.08, 0.08, 2.6, x + sx * 1.4, 0.12, z + sz * 1.4, X.white()); b.box(3.2, 0.15, 3.2, x, 2.7, z, X.canvasW(), 1, true); b.box(2.4, 0.4, 2.0, x, 0.12, z, X.canvasW(), 1, true); };
  const buildIsland = (slug: string): THREE.Group => { const b = new B(); const r = R(slug); const sp = PROC[slug]; const [lw, ld] = sp.lot; const dx = sp.drive ?? 0; const G = M.glass();
    if (slug === 'proc-is-compound') { lawnNew(b, lw, ld); b.box(lw, 0.06, 12, 0, 0, -ld / 2 + 6, X.sand(), 3, true); // private beach at the back
      const z0 = -12; b.box(26, 4, 14, -6, 0.15, z0, G); b.box(30, 0.4, 17, -6, 4.15, z0 + 1, M.render(), 2); b.box(22, 3.8, 12, -4, 4.55, z0 - 1, M.render(), 2); b.box(14, 3.0, 0.1, -2, 4.9, z0 + 5.05, G); b.box(26, 0.4, 15, -4, 8.35, z0 - 0.5, M.render(), 2);
      b.box(12, 4, 12, 16, 0.15, z0 - 1, M.render(), 2); b.box(10, 3.4, 0.1, 16, 0.4, z0 + 5.05, G); b.box(14, 0.4, 14, 16, 4.15, z0 - 1, M.teak(), 1.5); for (let i = 0; i < 12; i++) b.box(0.15, 3.6, 0.4, 7 + i * 0.5, 4.55, z0 + 5.2, M.teak(), 1, true);
      { const pw = 26, pd = 7, px = -2, pz = 6; b.box(pw + 6, 0.56, 3, px, 0, pz - pd / 2 - 1.5, M.travertine(), 1.6, true); b.box(pw + 6, 0.56, 3, px, 0, pz + pd / 2 + 1.5, M.travertine(), 1.6, true); b.box(3, 0.56, pd, px - pw / 2 - 1.5, 0, pz, M.travertine(), 1.6, true); b.box(3, 0.56, pd, px + pw / 2 + 1.5, 0, pz, M.travertine(), 1.6, true); b.box(pw, 0.06, pd, px, 0.04, pz, M.poolLiner(), 1, true); b.box(pw, 0.06, pd, px, 0.51, pz, M.pool(), 1, true); b.box(pw, 0.5, 0.3, px, 0, pz + pd / 2 + 0.15, M.pool(), 1, true); for (const rz of [-0.3, 0.3]) b.cyl(0.035, 0.035, 0.9, px - pw / 2 - 0.2, 0.5, pz + rz, M.alu()); } // infinity edge
      cabana(b, -17, 6); cabana(b, 13, 6); for (let i = 0; i < 6; i++) b.box(0.7, 0.35, 1.9, -12 + i * 2.2, 0.5, 11.5, M.render(), 1, true);
      b.box(16, 0.08, 16, 18, 0.02, 15, X.helipad(), 16, true); drive(b, dx, z0 + 7, ld / 2, 5); gate(b, lw, ld, dx, M.render(), X.goldLux());
      for (const [x, z] of [[-26, 4], [-22, -20], [26, -20], [-4, -22], [12, -22]]) b.palm(x, z, 8 + r() * 4); for (let i = 0; i < 4; i++) { const ux = -20 + i * 7; b.cyl(0.04, 0.04, 2.3, ux, 0, -ld / 2 + 5, M.alu()); const pg = new THREE.ConeGeometry(1.2, 0.45, 10); pg.translate(ux, 2.4, -ld / 2 + 5); b.add(pg, X.canvasW(), true); } }
    else if (slug === 'proc-is-resort') { lawnNew(b, lw, ld); const z0 = -9; for (let f = 0; f < 6; f++) { const w = 48 - f * 2.5, d = 18 - f * 1.8, zz = z0 - f * 0.9, y = 0.2 + f * 3.4; b.box(w, 3.4, d, 0, y, zz, f === 0 ? G : X.glassSilver(), 3.4); b.box(w + 1.5, 0.25, d + 2.2, 0, y + 3.3, zz + 0.4, M.render(), 2, true); b.box(w + 1.2, 1.0, 0.04, 0, y + 3.55, zz + d / 2 + 1.45, M.glassRail(), 1, true); }
      b.box(12, 2.4, 0.4, 0, 21, z0 - 5, X.goldLux(), 1, true); b.box(18, 0.4, 6, 0, 4.2, z0 + 12, M.render(), 2, true); for (const sx of [-1, 1]) b.cyl(0.3, 0.3, 4.2, sx * 8, 0, z0 + 14, M.render(), 10);
      { b.box(34, 0.4, 12, 0, 0, 12, M.travertine(), 1.6, true); b.box(26, 0.06, 7, -2, 0.4, 12, M.pool(), 1, true); b.cyl(3, 3, 0.06, 13, 0.4, 12, M.pool(), 16); } for (let i = 0; i < 8; i++) b.box(0.7, 0.35, 1.9, -15 + i * 3.6, 0.4, 17.4, M.render(), 1, true);
      for (const [x, z] of [[-22, 4], [22, 4]]) b.palm(x, z, 8 + r() * 4); }
    else { lawnNew(b, lw, ld); const W = M.render(); const z0 = -8; // cubic white coastal villa stepping in volumes, blue accents
      b.box(18, 3.6, 12, -6, 0.15, z0, W, 2); b.box(12, 3.4, 10, 2, 3.75, z0 - 1, W, 2); b.box(8, 3.4, 8, 10, 0.15, z0 + 2, W, 2); b.box(6, 3.0, 6, -9, 3.75, z0 - 3, W, 2); b.cyl(2.2, 2.2, 1.6, -9, 6.75, z0 - 3, W, 16);
      b.wins('f', -6, z0, 18, 12, [0.9], 3, 2.6, 2.4, G, X.blueAccent()); b.wins('f', 2, z0 - 1, 12, 10, [4.5], 2, 2.4, 2.0, G, X.blueAccent()); b.wins('f', 10, z0 + 2, 8, 8, [0.9], 1, 3.0, 2.4, G, X.blueAccent()); b.wins('l', -6, z0, 18, 12, [0.9], 2, 1.2, 1.6, G, X.blueAccent()); b.wins('r', 10, z0 + 2, 8, 8, [0.9], 2, 1.2, 1.6, G, X.blueAccent());
      b.box(18, 0.9, 0.3, -6, 3.75, z0 + 6.1, W, 1, true); b.box(10, 0.15, 4, 2, 7.1, z0 + 5, X.canvasW(), 1, true); for (const sx of [-2.5, 6.5]) b.cyl(0.08, 0.08, 3.3, sx, 3.75, z0 + 6.8, M.alu()); pool(b, -4, 8, 16, 4.5);
      drive(b, dx, z0 + 7, ld / 2, 4.5); gate(b, lw, ld, dx, W, X.blueAccent()); for (const [x, z] of [[-19, -14], [17, -16]]) b.palm(x, z, 7 + r() * 3); for (let i = 0; i < 6; i++) b.shrub(-14 + i * 4, 15, 0.7, 0, X.flowers()); }
    return b.g; };
  // ================= ELITE INTERNATIONAL
  const plaza = (b: B, w: number, d: number) => b.box(w, 0.1, d, 0, 0, 0, M.travertine(), 2.4, true);
  const buildElite = (slug: string): THREE.Group => { const b = new B(); const r = R(slug); const [lw, ld, lh] = PROC[slug].lot; plaza(b, lw, ld);
    if (slug === 'proc-el-twist') { const n = 38, fh = 3.8; const slabG = X.glassSilver(); for (let f = 0; f < n; f++) { const ry = f * 0.042; const s = 24 - Math.abs(f - n * 0.35) * 0.08; b.box(s, fh - 0.35, s, 0, 0.1 + f * fh, 0, slabG, 3.6, false, ry); b.box(s + 0.8, 0.35, s + 0.8, 0, 0.1 + f * fh + fh - 0.35, 0, X.white(), 1, true, ry); }
      b.cyl(0.4, 1.2, 8, 0, 0.1 + n * fh, 0, X.chrome()); b.box(30, 0.4, 30, 0, 0, 0, X.white(), 2, true); }
    else if (slug === 'proc-el-spire') { const tiers: [number, number][] = [[30, 52], [24, 44], [18, 34], [12, 22]]; let y = 0.1; tiers.forEach(([s, h], i) => { b.box(s, h, s, 0, y, 0, i % 2 ? X.glassGold() : X.glassDark(), 3.6); b.box(s + 1, 0.8, s + 1, 0, y + h - 0.8, 0, X.goldLux(), 1, true); for (const [cx, cz] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) b.box(1.2, h, 1.2, cx * s / 2, y, cz * s / 2, X.goldLux(), 1, true); y += h; });
      b.cyl(0.25, 1.6, 30, 0, y, 0, X.goldLux(), 8); }
    else if (slug === 'proc-el-sail') { const n = 44, fh = 3.8; for (let f = 0; f < n; f++) { const t = f / n; const w = 34 * Math.sin(Math.PI * (0.18 + t * 0.78)) + 4, d = 18 * (1 - t * 0.55); b.box(w, fh - 0.3, d, (1 - t) * 3, 0.1 + f * fh, -t * 4, X.glassTeal(), 3.6); b.box(w + 0.6, 0.3, d + 0.6, (1 - t) * 3, 0.1 + f * fh + fh - 0.3, -t * 4, X.white(), 1, true); }
      b.box(2, n * fh + 6, 2, 17, 0.1, 0, X.white(), 1, true).rotation.z = 0.06; }
    else { // HQ ring: four glass bars around a monumental atrium plaza with a gold sculpture
      const D = 12, H = 26; for (const [w, d, x, z] of [[lw, D, 0, -ld / 2 + D / 2], [lw, D, 0, ld / 2 - D / 2], [D, ld - 2 * D, -lw / 2 + D / 2, 0], [D, ld - 2 * D, lw / 2 - D / 2, 0]] as const) { b.box(w, H, d, x, 0.1, z, X.glassDark(), 3.6); b.box(w + 0.6, 1.2, d + 0.6, x, H + 0.1, z, X.white(), 1, true); }
      b.box(14, 9, 0.6, 0, 0.1, ld / 2 + 0.2, X.white(), 1, true).scale.set(1, 1, 1); b.cyl(6, 6, 0.4, 0, 0.1, 0, M.water(), 24); const tg = new THREE.TorusGeometry(5, 0.7, 10, 32); tg.translate(0, 8, 0); b.add(tg, X.goldLux(), true); b.cyl(0.6, 0.9, 3, 0, 0.1, 0, X.goldLux(), 10); }
    void r; void lh; return b.g; };
  /** perf: drop downward faces that sit on the ground (never visible) */
  const stripGround = (g: THREE.Group) => { g.traverse((o: any) => { if (!o.isMesh) return; const geo = o.geometry as THREE.BufferGeometry; if (geo.index) return; const p = geo.getAttribute('position'), n = geo.getAttribute('normal'); if (!p || !n) return; const keep: number[] = []; const oy = o.position.y;
    for (let t = 0; t < p.count; t += 3) { let down = true; for (let k = 0; k < 3; k++) if (n.getY(t + k) > -0.99 || p.getY(t + k) + oy > 0.05) { down = false; break; } if (!down) keep.push(t); }
    if (keep.length * 3 === p.count || keep.length === 0) return; const ng = new THREE.BufferGeometry(); for (const name of Object.keys(geo.attributes)) { const a = geo.getAttribute(name) as THREE.BufferAttribute; const sz = a.itemSize; const arr = new Float32Array(keep.length * 3 * sz); keep.forEach((t, i) => { for (let k = 0; k < 3 * sz; k++) arr[i * 3 * sz + k] = (a.array as Float32Array)[t * sz + k]; }); ng.setAttribute(name, new THREE.BufferAttribute(arr, sz)); } geo.dispose(); o.geometry = ng; }); };
  return {
    build(slug: string): THREE.Group { const g = slug.startsWith('proc-st-') ? buildStarter(slug) : slug.startsWith('proc-sb-') ? buildSub(slug) : slug.startsWith('proc-dt-') ? buildDowntown(slug) : slug.startsWith('proc-is-') ? buildIsland(slug) : slug.startsWith('proc-el-') ? buildElite(slug) : buildLux(slug); g.name = slug; const rf = roofFittings(PROC[slug]); if (rf) { const sp = PROC[slug]; const add = (cx: number, cz: number, w: number, d: number, h: number, y0: number, m: THREE.Material) => { const gg = new THREE.BoxGeometry(w, h, d); const me = new THREE.Mesh(gg, m); me.position.set(cx, y0 + h / 2, cz); me.castShadow = true; me.receiveShadow = true; g.add(me); };
        for (const [cx, cz, w, d] of rf.parapet) add(cx, cz, w, d, 0.9, sp.roof!, X.white()); for (const [cx, cz, w, d, h] of rf.boxes) add(cx, cz, w, d, h, sp.roof!, X.concrete()); } stripGround(g); return g; },
    dispose() { for (const m of matC.values()) m.dispose(); for (const t of texC.values()) t?.dispose(); matC.clear(); texC.clear(); },
  };
}
