/**
 * DOWNTOWN STREET (rr-gfx, Dec 12 2026, David t1084u): one high-quality Downtown section built from real CC0 assets
 * (tevy.dev glTF, Poly Haven PBR textures; see /public/road/gfx/*.meta.json and public/road/LICENSES.md). Streamed in
 * 150 m blocks along the road in the world's own flat road space (bent onto the path by world.bendMat), one
 * InstancedMesh per glTF sub-mesh, deterministic per block (same place = same street). Lazy: nothing downloads until
 * a Downtown zone is shown. Classic RR and the other districts are untouched (the group stays hidden).
 *  - both sides: glass towers stacked from lobby / office floors / crown, office towers, apartment towers, pencil
 *    buildings, tenant blocks, corner shops, parking garage, a shop row with a PriceLife-branded storefront
 *  - PBR sidewalks + curbs with a cyan neon edge strip, crosswalks and cross streets every block, traffic signal masts,
 *    street lamps with light pools, plane trees, benches, planters, bollards, hydrants, newsstands, neon blade and
 *    vertical signs, rooftop water towers / sign frames, billboards, an overpass every third block (ground rides only)
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

type Load = (url: string) => Promise<any>;
interface World { setCity?: (hide: boolean) => void; group: THREE.Group; bendMat: <T extends THREE.Material>(m: T, extra?: (sh: any) => void, rigid?: boolean) => T; travel: () => number }
interface Kind { parts: { mesh: THREE.InstancedMesh; m: THREE.Matrix4 }[]; size: THREE.Vector3; min: THREE.Vector3; cap: number; n: number }
interface Put { k: string; x: number; y: number; z: number; ry: number; s: number }

const L = 150, NEAR = opts_near(), AHEAD = 550, AHEAD_MAX = 650, BEHIND = 45, ROAD = 12.5, WALK = 5;
function opts_near() { return 480; }
/** Downtown Lights (road.ts ZONES 'downtown', plate road-city) only, for now */
export const DOWNTOWN_ZONES = new Set(['road-city']);
const fract = (v: number) => v - Math.floor(v);
const rnd = (seed: number) => { let s = seed >>> 0 || 1; return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };

/** asset -> instance capacity (per whole streamed window, ~10 blocks) */
const MODELS: Record<string, number> = {
  'office-tower': 10, 'skyscraper-kit': 10, 'korean-apartment-tower': 8, 'pencil-building': 14, 'mixed-tenant-block': 20, 'corner-shop-block': 12,
  'parking-garage': 6, 'glass-tower-lobby-floor': 14, 'glass-tower-office-floor': 160, 'glass-tower-crown': 14, 'storefront-module': 30,
  'neon-alley-bar-front-tin': 20, 'roof-water-tower': 16, 'rooftop-sign-frame': 12, 'billboard-tower': 8,
  'city-street-lamp': 90, 'traffic-signal-mast': 24, 'park-bench': 40, 'concrete-planter': 40, 'potted-houseplant': 40, 'plane-tree': 90,
  'fire-hydrant': 20, 'vertical-sign-tower-led': 24, 'vertical-sign-tower-tall': 24, 'holo-blade-sign': 30, 'black-steel-street-bollard': 120,
  'apartment-block': 8, 'hospital-building': 4, 'police-station': 4, 'fire-station': 4, 'glass-tower-plant-floor': 24, 'glass-tower-terrace-floor': 24, /* t1102u: more distinct tevy CC0 buildings */
  'neon-alley-bar-front-green-tile': 14, 'neon-alley-bar-front-plaster': 14, 'neon-alley-bar-front-plaster-and-tin': 14, 'izakaya-front': 14, 'noodle-shop': 14, 'general-store': 10, 'karaoke-building': 10,
  'hatchback': 10, 'classic-coupe': 8, 'pickup-truck': 8, 'family-minivan': 8, 'bus-stop': 10,
  'concrete-overpass': 4, 'newsstand-kiosk': 12, 'suv': 16, 'city-taxi': 16, 'police-car': 6, 'delivery-van': 10, 'city-bus': 6,
};
const CARS = ['suv', 'city-taxi', 'delivery-van', 'hatchback', 'classic-coupe', 'pickup-truck', 'family-minivan', 'city-taxi', 'suv', 'police-car', 'city-bus'];

function brandTexture(): THREE.Texture | null {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas'); c.width = 1024; c.height = 256; const g = c.getContext('2d'); if (!g) return null;
  // Image 2 storefront fascia: deep plum-black with rich violet upper accent band
  const bg = g.createLinearGradient(0, 0, 0, 256);
  bg.addColorStop(0, '#3a1848'); bg.addColorStop(0.18, '#160b20'); bg.addColorStop(1, '#0c0714');
  g.fillStyle = bg; g.fillRect(0, 0, 1024, 256);
  // top magenta-purple fascia bar
  g.fillStyle = '#9c42c8'; g.fillRect(0, 0, 1024, 18);
  // glowing gold-lavender crown emblem (matching Image 2 left storefront)
  g.save();
  g.shadowColor = '#d67bff'; g.shadowBlur = 24;
  g.strokeStyle = '#ffd978'; g.lineWidth = 10; g.lineJoin = 'round';
  g.beginPath();
  g.moveTo(68, 178); g.lineTo(54, 86); g.lineTo(106, 134); g.lineTo(144, 64);
  g.lineTo(182, 134); g.lineTo(234, 86); g.lineTo(220, 178); g.closePath();
  g.stroke();
  g.fillStyle = '#ffd978'; g.fillRect(68, 186, 152, 12);
  g.restore();
  // glowing purple-white neon "PriceLife" lettering
  g.save();
  g.font = 'bold 138px Montserrat, Arial, sans-serif'; g.textBaseline = 'middle';
  g.shadowColor = '#c24dff'; g.shadowBlur = 36; g.fillStyle = '#d48cff';
  g.fillText('PriceLife', 270, 136);
  g.shadowColor = '#e8b0ff'; g.shadowBlur = 14; g.fillStyle = '#f8e6ff';
  g.fillText('PriceLife', 270, 136);
  g.restore();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
/** a crisp wet-road reflection streak: narrow bright core + faint halo across, long fade along (bright end = the sign, fading toward the camera), broken up like ripples */
function streakTexture(): THREE.Texture | null {
  if (typeof document === 'undefined') return null;
  const W = 64, H = 256; const c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d'); if (!g) return null;
  const img = g.createImageData(W, H); let seed = 12345; const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
  const drop: number[] = []; for (let y = 0; y < H; y++) drop.push(y % 9 < 2 ? 0.55 + rnd() * 0.3 : 1);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const u = (x + 0.5) / W - 0.5; const core = Math.exp(-(u * u) / (2 * 0.045 * 0.045)); const halo = 0.22 * Math.exp(-(u * u) / (2 * 0.16 * 0.16));
    const along = Math.pow(1 - y / H, 1.5) * Math.min(1, (y + 1) / 6); const wob = 1 + 0.5 * Math.sin(y * 0.33 + u * 9);
    const a = Math.min(1, (core * wob + halo) * along * drop[y]); const i = (y * W + x) * 4; img.data[i] = img.data[i + 1] = img.data[i + 2] = 255; img.data[i + 3] = Math.round(a * 255);
  }
  g.putImageData(img, 0, 0); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
function poolTexture(): THREE.Texture | null {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d'); if (!g) return null;
  const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64); gr.addColorStop(0, 'rgba(255,214,150,0.9)'); gr.addColorStop(0.45, 'rgba(255,190,120,0.35)'); gr.addColorStop(1, 'rgba(255,170,90,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

const HD_M = 160; // blocks starting within this distance use the @hd kinds
const HD_SET = new Set<string>(['apartment-block', 'hospital-building', 'police-station', 'fire-station', 'office-tower','pencil-building','skyscraper-kit','mixed-tenant-block','korean-apartment-tower','parking-garage','corner-shop-block','billboard-tower','glass-tower-crown','glass-tower-lobby-floor','glass-tower-office-floor','storefront-module','neon-alley-bar-front-tin','newsstand-kiosk','concrete-overpass','traffic-signal-mast','roof-water-tower','city-street-lamp']);
export function createDowntown(world: World, load: Load, base: string, texLoader: THREE.TextureLoader, opts: { maxAniso: number; lowTier: boolean; hd?: boolean }) {
  const group = new THREE.Group(); group.name = 'downtown'; group.visible = false; world.group.add(group);
  const kinds: Record<string, Kind> = {};
  let lastT = 0, lastTravel = 0, vEst = 0, lastK1 = -1; let started = false, ready = false, active = false, wantActive = false, ground = true, baseZ = 0, lastK0 = Number.NaN, loadErr: string | null = null;
  const M = new THREE.Matrix4(), TMP_M = new THREE.Matrix4(), P = new THREE.Vector3(), Q = new THREE.Quaternion(), S = new THREE.Vector3(), Y = new THREE.Vector3(0, 1, 0);
  const baseU = { value: 0 }; let laneW = 0; const NEAR_M = opts.lowTier ? 150 : opts.hd ? 200 : 175; const AHEAD_T = opts.hd ? 460 : opts.lowTier ? 340 : 400; // t1102u: Balanced / Performance draw less far city (same models)
  const geos: THREE.BufferGeometry[] = []; const mats: THREE.Material[] = []; const texs: THREE.Texture[] = [];

  // ---- procedural pieces (own code): PBR sidewalk + curb, neon edge strip, crosswalk stripes, light pools, PriceLife sign
  const tex = (f: string, srgb: boolean, rx: number, ry: number) => { const t = texLoader.load(base + 'gfx/tex/' + f); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rx, ry); t.anisotropy = opts.maxAniso; if (srgb) t.colorSpace = THREE.SRGBColorSpace; texs.push(t); return t; };
  const addKind = (name: string, parts: [THREE.BufferGeometry, THREE.Material, THREE.Matrix4?][], cap: number) => {
    const box = new THREE.Box3(); for (const [g, , m] of parts) { g.computeBoundingBox(); box.union(g.boundingBox!.clone().applyMatrix4(m ?? new THREE.Matrix4())); }
    cap = Math.ceil(cap * 2); kinds[name] = { cap, n: 0, size: box.getSize(new THREE.Vector3()), min: box.min.clone(), parts: parts.map(([g, m, mm]) => { const im = new THREE.InstancedMesh(g, m, cap); im.count = 0; im.frustumCulled = false; im.instanceMatrix.setUsage(THREE.DynamicDrawUsage); group.add(im); return { mesh: im, m: mm ?? new THREE.Matrix4() }; }) };
  };
  /** night facades: every window cell of the emissive map gets its own state per building (off / dim / lit, warm or cool) */
  const windowsExtra = (sh: any) => {
    sh.uniforms.dtBase = baseU;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying float vSeed; uniform float dtBase;').replace('#include <begin_vertex>', '#include <begin_vertex>\n#ifdef USE_INSTANCING\nvSeed = fract(sin(dot(vec2(instanceMatrix[3].x, instanceMatrix[3].z - dtBase) * 0.37, vec2(12.9898, 78.233))) * 43758.5453);\n#else\nvSeed = 0.5;\n#endif');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vSeed;').replace('#include <emissivemap_fragment>', '#ifdef USE_EMISSIVEMAP\nvec4 emissiveColor = texture2D( emissiveMap, vEmissiveMapUv );\nvec2 wc = floor(vEmissiveMapUv * vec2(64.0, 128.0));\nfloat wh = fract(sin(dot(wc + vec2(vSeed * 91.7, vSeed * 37.3), vec2(12.9898, 78.233))) * 43758.5453);\nfloat lvl = wh < 0.62 ? 0.0 : (wh < 0.86 ? 0.16 : 0.75); /* t1102u: mostly unlit offices, a few warm lit rooms, rare cool screens */\nvec3 tint = wh > 0.96 ? vec3(0.75, 0.9, 1.15) : vec3(1.15, 0.86, 0.6);\ntotalEmissiveRadiance *= emissiveColor.rgb * lvl * tint;\n#endif');
  };
  function buildProcedural() {
    const walkG = new THREE.BoxGeometry(WALK, 0.2, L, 1, 1, 20).translate(0, 0.1, 0); geos.push(walkG);
    const walkM = world.bendMat(new THREE.MeshStandardMaterial({ map: tex('cp_diff.webp', true, 1.6, 48), normalMap: tex('cp_nor_gl.webp', false, 1.6, 48), roughness: 0.9, color: 0x6a6672, envMapIntensity: 0.35 }), undefined, false); mats.push(walkM);
    const curbG = new THREE.BoxGeometry(0.35, 0.24, L, 1, 1, 20).translate(0, 0.12, 0); geos.push(curbG);
    const curbM = world.bendMat(new THREE.MeshStandardMaterial({ color: 0x6e6a74, roughness: 0.7 }), undefined, false); mats.push(curbM);
    const neonG = new THREE.BoxGeometry(0.07, 0.05, L, 1, 1, 20).translate(0, 0.26, 0); geos.push(neonG);
    const neonM = world.bendMat(new THREE.MeshBasicMaterial({ color: new THREE.Color(0.25, 2.4, 2.8), toneMapped: false, fog: true }), undefined, false); mats.push(neonM);
    addKind('walk', [[walkG, walkM]], 24); addKind('curb', [[curbG, curbM]], 24); addKind('neon', [[neonG, neonM]], 24);
    // cross street asphalt (Poly Haven asphalt_02) beyond the curbs at each intersection
    const xsG = new THREE.PlaneGeometry(60, 16).rotateX(-Math.PI / 2).translate(0, 0.03, 0); geos.push(xsG);
    const xsM = world.bendMat(new THREE.MeshStandardMaterial({ map: tex('as_diff.webp', true, 8, 2), normalMap: tex('as_nor_gl.webp', false, 8, 2), roughness: 0.9, color: 0x55525c })); mats.push(xsM);
    addKind('xstreet', [[xsG, xsM]], 30);
    const zebraG = new THREE.PlaneGeometry(0.7, 4.2).rotateX(-Math.PI / 2).translate(0, 0.07, 0); geos.push(zebraG);
    const zebraM = world.bendMat(new THREE.MeshStandardMaterial({ color: 0xeeeef4, roughness: 0.55, emissive: 0xeeeef4, emissiveIntensity: 0.25, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 })); mats.push(zebraM);
    addKind('zebra', [[zebraG, zebraM]], 22 * 12);
    // the Downtown road: Poly Haven asphalt_02 PBR (albedo, normal, roughness), damp (low roughness, the night HDRI reflects
    // in it), drawn just over world.ts's procedural ribbon; white lane dashes on the runner's lane boundaries, solid edge lines
    const roadG = new THREE.PlaneGeometry(25.2, L, 1, 24).rotateX(-Math.PI / 2).translate(0, 0.045, 0); geos.push(roadG);
    const roadM = world.bendMat(new THREE.MeshStandardMaterial({ map: tex('as_wet_diff.webp', true, 3, 24), normalMap: tex('as_wet_nor.webp', false, 3, 24), normalScale: new THREE.Vector2(0.65, 0.65), roughnessMap: tex('as_wet_rough.webp', false, 3, 24), roughness: 1.0, metalness: 0.0, color: 0x080a0f, envMapIntensity: 0.12, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), (sh) => { sh.fragmentShader = sh.fragmentShader.replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = clamp(roughnessFactor, 0.38, 0.88);'); }, false); mats.push(roadM);
    (roadM as THREE.MeshStandardMaterial).normalScale.set(0.8, 0.8); roadM.name = 'dtRoad';
    addKind('road', [[roadG, roadM]], 24);
    const paint = (c: number, e: number) => { const m = world.bendMat(new THREE.MeshStandardMaterial({ color: c, roughness: 0.5, emissive: c, emissiveIntensity: e, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 })); mats.push(m); return m; };
    const dashG = new THREE.PlaneGeometry(0.16, 3.2).rotateX(-Math.PI / 2).translate(0, 0.06, 0); geos.push(dashG);
    addKind('dash', [[dashG, paint(0xf2f2f6, 0.22)]], 800);
    const edgeG = new THREE.PlaneGeometry(0.2, L, 1, 24).rotateX(-Math.PI / 2).translate(0, 0.06, 0); geos.push(edgeG);
    const edgeM = world.bendMat(new THREE.MeshStandardMaterial({ color: 0xf2f2f6, roughness: 0.5, emissive: 0xf2f2f6, emissiveIntensity: 0.22, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }), undefined, false); mats.push(edgeM);
    addKind('edge', [[edgeG, edgeM]], 24);
    const yelM = world.bendMat(new THREE.MeshStandardMaterial({ color: 0xf2c23a, roughness: 0.5, emissive: 0xf2c23a, emissiveIntensity: 0.2, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }), undefined, false); mats.push(yelM);
    addKind('yellow', [[edgeG, yelM]], 24); // Classic only: the runner never draws a centre line
    const pool = poolTexture(); if (pool) texs.push(pool);
    const poolG = new THREE.PlaneGeometry(9, 9).rotateX(-Math.PI / 2).translate(0, 0.06, 0); geos.push(poolG);
    const poolM = world.bendMat(new THREE.MeshBasicMaterial({ map: pool, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, color: new THREE.Color(0.75, 0.54, 0.30), fog: true })); mats.push(poolM);
    addKind('pool', [[poolG, poolM]], 90);
    { // procedural multi-frond palm (curved ringed trunk + 14 arched drooping fronds, 2 draw calls for all palms)
      const trunkP: THREE.BufferGeometry[] = [];
      let tx = 0;
      for (let i = 0; i < 11; i++) {
        const t0 = i / 11, t1 = (i + 1) / 11;
        const r0 = 0.26 - t0 * 0.11, r1 = 0.26 - t1 * 0.11;
        const lean = 0.08 * t0 + 0.04 * t0 * t0;
        const seg = new THREE.CylinderGeometry(r1, r0, 0.96, 8);
        seg.rotateZ(-lean * 0.45);
        seg.translate(tx + lean * 0.5, 0.48 + i * 0.92, 0);
        tx += lean;
        trunkP.push(seg.toNonIndexed());
      }
      const crownY = 10.1, crownX = tx;
      const fr: THREE.BufferGeometry[] = [];
      const nFronds = 14;
      for (let i = 0; i < nFronds; i++) {
        const ang = (i / nFronds) * Math.PI * 2 + (i % 2) * 0.16;
        const tier = i % 3;
        const lift = tier === 0 ? 0.42 : tier === 1 ? 0.18 : -0.06;
        const len = 3.6 + (i % 3) * 0.55;
        // 3 arched segments per frond so each frond curves gracefully outward and droops at the tip
        let fx = 0, fy = 0;
        for (let s = 0; s < 3; s++) {
          const sl = len / 3;
          const w0 = (0.48 - s * 0.13) * (tier === 2 ? 0.9 : 1.0);
          const pitch = lift - s * 0.48;
          const b = new THREE.BoxGeometry(sl, 0.04, w0);
          b.translate(sl * 0.5, 0, 0);
          b.rotateZ(pitch);
          b.translate(fx, fy, 0);
          b.rotateY(ang);
          b.translate(crownX, crownY, 0);
          fr.push(b.toNonIndexed());
          fx += Math.cos(pitch) * sl;
          fy += Math.sin(pitch) * sl;
        }
      }
      fr.push(new THREE.SphereGeometry(0.36, 8, 6).translate(crownX, crownY - 0.15, 0).toNonIndexed());
      const pg = mergeGeometries(trunkP)!, fg = mergeGeometries(fr)!;
      const tm = world.bendMat(new THREE.MeshStandardMaterial({ color: 0x3b3129, roughness: 0.92 }), undefined, false); mats.push(tm);
      const fm = world.bendMat(new THREE.MeshStandardMaterial({ color: 0x16331c, roughness: 0.62, emissive: 0x040d06, side: THREE.DoubleSide }), undefined, false); mats.push(fm);
      for (const g of [pg, fg]) geos.push(g);
      addKind('palm', [[pg, tm], [fg, fm]], 140);
    }
    { // yellow industrial construction dumpster along right curb (matching Image 2)
      const bodyG = new THREE.BoxGeometry(1.7, 1.35, 3.1).translate(0, 0.72, 0).toNonIndexed();
      const ribs: THREE.BufferGeometry[] = [bodyG];
      for (let rz = -1.2; rz <= 1.21; rz += 0.48) ribs.push(new THREE.BoxGeometry(1.78, 1.22, 0.09).translate(0, 0.72, rz).toNonIndexed());
      const rimG = new THREE.BoxGeometry(1.82, 0.12, 3.22).translate(0, 1.42, 0).toNonIndexed();
      ribs.push(rimG);
      const dg = mergeGeometries(ribs)!; geos.push(dg);
      const dm = world.bendMat(new THREE.MeshStandardMaterial({ color: 0xd89e18, roughness: 0.58, metalness: 0.25 }), undefined, false); mats.push(dm);
      const lidG = new THREE.BoxGeometry(1.64, 0.08, 3.0).translate(0, 1.48, 0); geos.push(lidG);
      const lidM = world.bendMat(new THREE.MeshStandardMaterial({ color: 0x1a1c22, roughness: 0.75 }), undefined, false); mats.push(lidM);
      addKind('dumpster', [[dg, dm], [lidG, lidM]], 30);
    }
    { // clean dark-concrete elevated highway overpass framing the distant skyline (matching Image 2, no center pillar)
      const deckG = new THREE.BoxGeometry(64, 2.2, 8.5).translate(0, 13.5, 0).toNonIndexed();
      const paraF = new THREE.BoxGeometry(64, 1.15, 0.45).translate(0, 15.1, 4.0).toNonIndexed();
      const paraB = new THREE.BoxGeometry(64, 1.15, 0.45).translate(0, 15.1, -4.0).toNonIndexed();
      const pierL = new THREE.BoxGeometry(2.6, 13.5, 5.5).translate(-18.5, 6.75, 0).toNonIndexed();
      const pierR = new THREE.BoxGeometry(2.6, 13.5, 5.5).translate(18.5, 6.75, 0).toNonIndexed();
      const og = mergeGeometries([deckG, paraF, paraB, pierL, pierR])!; geos.push(og);
      const om = world.bendMat(new THREE.MeshStandardMaterial({ color: 0x1c1f29, roughness: 0.88, metalness: 0.08 }), undefined, false); mats.push(om);
      const lampP: THREE.BufferGeometry[] = [];
      for (let lx = -22; lx <= 22; lx += 11) lampP.push(new THREE.BoxGeometry(0.9, 0.25, 0.35).translate(lx, 17.8, 3.8).toNonIndexed());
      const lg = mergeGeometries(lampP)!; geos.push(lg);
      const lm = world.bendMat(new THREE.MeshBasicMaterial({ color: new THREE.Color(2.4, 1.8, 1.0), toneMapped: false })); mats.push(lm);
      addKind('hwyBridge', [[og, om], [lg, lm]], 8);
    }
    // coloured neon spill on the sidewalk and the road edge under the signs (magenta / cyan / purple) and storefront glow
    for (const [nm, c] of [['poolM', new THREE.Color(0.55, 0.09, 0.42)], ['poolC', new THREE.Color(0.06, 0.45, 0.56)], ['poolP', new THREE.Color(0.34, 0.14, 0.56)], ['poolW', new THREE.Color(0.6, 0.43, 0.24)]] as const) {
      const m = world.bendMat(new THREE.MeshBasicMaterial({ map: pool, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, color: c, fog: true })); mats.push(m);
      addKind(nm, [[poolG, m]], 70);
    }
    const stk = streakTexture(); if (stk) texs.push(stk);
    const stkG = new THREE.PlaneGeometry(1.4, 20).rotateX(-Math.PI / 2).translate(0, 0.078, 0); geos.push(stkG);
    for (const [nm, c] of [['strM', new THREE.Color(2.2, 0.2, 1.7)], ['strC', new THREE.Color(0.2, 1.7, 2.3)], ['strP', new THREE.Color(1.3, 0.5, 2.2)], ['strW', new THREE.Color(1.9, 1.3, 0.6)]] as const) {
      const m = world.bendMat(new THREE.MeshBasicMaterial({ map: stk, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, color: c, fog: true, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6 }), undefined, false); mats.push(m);
      addKind(nm, [[stkG, m]], 80);
    }
    const brand = brandTexture(); if (brand) texs.push(brand);
    const signG = new THREE.PlaneGeometry(8, 2).translate(0, 0, 0.02); geos.push(signG);
    const signM = world.bendMat(new THREE.MeshBasicMaterial({ map: brand, color: new THREE.Color(1.65, 1.45, 1.85), toneMapped: false, fog: true })); mats.push(signM);
    const signBackG = new THREE.BoxGeometry(8.4, 2.3, 0.3).translate(0, 0, -0.16); geos.push(signBackG);
    const signBackM = world.bendMat(new THREE.MeshStandardMaterial({ color: 0x111018, metalness: 0.8, roughness: 0.3 })); mats.push(signBackM);
    addKind('brand', [[signG, signM], [signBackG, signBackM]], 32);
  }
  const matKey = (m: THREE.MeshStandardMaterial) => [
    m.name === 'dtwin' ? 'w' : '',
    m.map?.uuid ?? '', m.normalMap?.uuid ?? '', m.roughnessMap?.uuid ?? '', m.emissiveMap?.uuid ?? '',
    m.color?.getHexString() ?? '', m.emissive?.getHexString() ?? '',
    Math.round((m.roughness ?? 0.5) * 20), Math.round((m.metalness ?? 0) * 20),
    Math.round((m.emissiveIntensity ?? 0) * 10), m.toneMapped ? 1 : 0, m.transparent ? 1 : 0,
  ].join('|');
  async function loadModels() {
    const entries = Object.entries(MODELS);
    const idM = new THREE.Matrix4();
    await Promise.all(entries.map(async ([name, cap]) => {
      const g = await load(base + 'gfx/' + name + '.glb'); g.scene.updateMatrixWorld(true);
      const buckets = new Map<string, { mat: THREE.Material; geos: THREE.BufferGeometry[] }>();
      g.scene.traverse((n: any) => { if (!n.isMesh || !n.geometry) return; const m = (n.material as THREE.MeshStandardMaterial).clone(); (m as any).fog = true;
        for (const k of ['map', 'normalMap', 'roughnessMap', 'emissiveMap']) { const t = (m as any)[k]; if (t) t.anisotropy = Math.min(4, opts.maxAniso); } if (name === 'concrete-overpass' && (m as any).color) (m as any).color.multiplyScalar(0.32);
        const big = /tower|building|block|garage|skyscraper|storefront|neon-alley|station|izakaya|noodle|store/.test(name); const mn = String(m.name || '').toLowerCase(); const sm = m as THREE.MeshStandardMaterial;
        if (big) {
          if (!sm.emissiveMap && /skyscraper|glass/.test(mn)) { sm.color.setRGB(0.03, 0.04, 0.07); sm.metalness = 0.9; sm.roughness = 0.12; sm.envMapIntensity = 1.6; }
          else { sm.color.multiplyScalar(0.16); sm.roughness = Math.max(sm.roughness, 0.82); sm.metalness = Math.min(sm.metalness, 0.1); sm.envMapIntensity = 0.45; }
          if (sm.emissiveMap) { sm.emissiveIntensity = 1.3; m.name = 'dtwin'; world.bendMat(m, windowsExtra); }
          else { m.name = ''; world.bendMat(m); }
        } else {
          const neon = /vertical-sign-tower-tall/.test(name) ? new THREE.Color(3.4, 0.3, 2.6) : /vertical-sign-tower-led/.test(name) ? new THREE.Color(0.3, 2.6, 3.6) : /holo-blade/.test(name) ? new THREE.Color(2.2, 0.8, 3.6) : null;
          if (neon && (sm.emissiveMap || sm.emissive?.getHex())) { sm.emissive.copy(neon); sm.emissiveIntensity = 1; sm.toneMapped = false; sm.emissiveMap = null; sm.color.multiplyScalar(0.5); }
          else if (sm.emissiveMap || sm.emissive?.getHex()) { const shop = /storefront|neon-alley/.test(name); sm.emissiveIntensity = Math.max(1, sm.emissiveIntensity ?? 1) * (shop ? 3.3 : 2.1); if (shop) sm.toneMapped = false; }
          if (/traffic|bench|planter|bollard|hydrant|kiosk|fence|lamp|signal/.test(name)) { sm.color.multiplyScalar(0.6); }
          m.name = ''; world.bendMat(m);
        }
        const key = matKey(sm);
        const baked = n.geometry.index ? n.geometry.toNonIndexed() : n.geometry.clone();
        baked.applyMatrix4(n.matrixWorld);
        for (const attr of Object.keys(baked.attributes)) {
          if (attr !== 'position' && attr !== 'normal' && attr !== 'uv') baked.deleteAttribute(attr);
        }
        if (!baked.attributes.normal) baked.computeVertexNormals();
        if (!baked.attributes.uv) baked.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(baked.attributes.position.count * 2), 2));
        const b = buckets.get(key);
        if (b) { b.geos.push(baked); m.dispose(); }
        else { buckets.set(key, { mat: m, geos: [baked] }); }
      });
      const parts: [THREE.BufferGeometry, THREE.Material, THREE.Matrix4][] = [];
      for (const { mat, geos: gs } of buckets.values()) {
        const merged = gs.length === 1 ? gs[0] : mergeGeometries(gs, false);
        if (merged) {
          if (gs.length > 1) for (const gx of gs) gx.dispose();
          geos.push(merged); mats.push(mat); parts.push([merged, mat, idM]);
        } else {
          for (const gx of gs) { geos.push(gx); parts.push([gx, mat, idM]); }
          mats.push(mat);
        }
      }
      addKind(name, parts, cap);
    }));
  }
  let loadP: Promise<void> | null = null;
  function start() {
    if (started) return; started = true; buildProcedural();
    loadP = loadModels(); loadP.then(() => { ready = true; if (wantActive && !active) { active = true; world.setCity?.(true); } lastK0 = Number.NaN; }).catch((e) => { loadErr = String(e?.message ?? e); console.warn('downtown', e); });
  }

  // ---- layout: one deterministic block (pattern z from z0 = -k L down to -(k+1) L)
  function layBlock(k: number, out: Put[], near: boolean) {
    const i0 = out.length;
    const R = rnd(k * 7919 + 17); const z0 = -k * L; const hasAll = (n: string) => !!kinds[n] && (ready || !(n in MODELS)); // models only once ALL are loaded (a half-loaded set read undefined boxes: det 'reading min')
    // LOD by distance: past NEAR only the buildings, road surface and lamps (furniture / trees / cars are too small to read)
    const FAR_OK = /^(road|dash|edge|curb|walk|xstreet|zebra|neon|brand|pool|str)$|tower|building|block|garage|skyscraper|storefront|neon-alley|station|izakaya|noodle|store|overpass|hwyBridge|billboard|sign-frame|water-tower/;
    const has = (n: string) => hasAll(n) && (near || FAR_OK.test(n));
    for (const sd of [-1, 1]) {
      const ry = sd > 0 ? -Math.PI / 2 : Math.PI / 2; // tevy front = +Z: face the road
      const wx = sd * (ROAD + WALK / 2);
      out.push({ k: 'edge', x: sd * (ROAD - 0.45), y: 0, z: z0 - L / 2, ry: 0, s: 1 });
      out.push({ k: 'walk', x: wx, y: 0, z: z0 - L / 2, ry: 0, s: 1 }, { k: 'curb', x: sd * (ROAD + 0.17), y: 0, z: z0 - L / 2, ry: 0, s: 1 }, { k: 'neon', x: sd * (ROAD + 0.02), y: 0, z: z0 - L / 2, ry: 0, s: 1 });
      // intersection: cross street, signal masts on the corners, parked cars waiting at the light
      out.push({ k: 'xstreet', x: sd * (ROAD + 30), y: 0, z: z0 - 9, ry: 0, s: 1 });
      if (has('traffic-signal-mast')) out.push({ k: 'traffic-signal-mast', x: sd * (ROAD + 0.9), y: 0.2, z: z0 - 18.5, ry, s: 1 });
      if (has('suv')) out.push({ k: CARS[Math.floor(R() * CARS.length)], x: sd * (ROAD + 9), y: 0.03, z: z0 - 9 + sd * 2.2, ry: sd > 0 ? -Math.PI / 2 : Math.PI / 2, s: 1 });
      // street furniture along the sidewalk (lamps / trees alternate every 12.5 m)
      for (let z = z0 - 24; z > z0 - L + 4; z -= 30) {
        if (has('city-street-lamp')) out.push({ k: 'city-street-lamp', x: sd * (ROAD + 0.75), y: 0.2, z, ry, s: 1 });
        out.push({ k: 'pool', x: sd * (ROAD - 2.6), y: 0, z, ry: 0, s: 1 });
        out.push({ k: 'palm', x: sd * (ROAD + 3.0), y: 0.2, z: z - 12.5, ry: R() * 6.28, s: 0.85 + R() * 0.25 }); // palm row along both sidewalks
        const f = R(); const fz = z - 6;
        if (f < 0.3 && has('park-bench')) out.push({ k: 'park-bench', x: sd * (ROAD + 3.9), y: 0.2, z: fz, ry: ry + Math.PI, s: 1 });
        else if (f < 0.55 && has('concrete-planter')) out.push({ k: 'concrete-planter', x: sd * (ROAD + 1.9), y: 0.2, z: fz, ry: 0, s: 1 });
        else if (f < 0.72 && has('newsstand-kiosk')) out.push({ k: 'newsstand-kiosk', x: sd * (ROAD + 3.6), y: 0.2, z: fz, ry, s: 1 });
        else if (f < 0.86 && has('fire-hydrant')) out.push({ k: 'fire-hydrant', x: sd * (ROAD + 0.9), y: 0.2, z: fz, ry, s: 1 });
        else if (has('bus-stop')) out.push({ k: 'bus-stop', x: sd * (ROAD + 1.4), y: 0.2, z: fz, ry, s: 1 });
        if (has('black-steel-street-bollard')) for (let b = 0; b < 2; b++) out.push({ k: 'black-steel-street-bollard', x: sd * (ROAD + 0.6), y: 0.2, z: z + 4 + b * 2.0, ry: 0, s: 1 });
      }
      // frontage: buildings from the intersection to the block end, front face on the property line
      let z = z0 - 20; let shopDone = false;
      while (z > z0 - L + 6) {
        const pick = R(); let w = 0; const line = ROAD + WALK + 0.5;
        const place = (n: string, s: number, depthFront = 0) => { const kd = kinds[n]; if (!kd) return 0; const wd = kd.size.x * s, dp = kd.size.z * s; out.push({ k: n, x: sd * (line + depthFront + dp / 2), y: 0.2 - kd.min.y * s, z: z - wd / 2, ry, s }); return wd; };
        if (!shopDone && sd < 0 && has('storefront-module')) {
          // a shop row: storefronts on the street, tenant floors above, the PriceLife-branded front in the middle
          w = place('storefront-module', 1); const cz = z - w / 2;
          out.push({ k: 'brand', x: sd * (line - 0.1), y: 7.2, z: cz, ry, s: 1 }, { k: 'poolW', x: sd * (line - 3.5), y: 0.05, z: cz, ry: 0, s: 1.5 });
          if (has('potted-houseplant')) for (const dz of [-4.8, 4.8]) out.push({ k: 'potted-houseplant', x: sd * (line - 0.9), y: 0.2, z: cz + dz, ry, s: 0.9 });
          if (has('mixed-tenant-block')) { const kd = kinds['mixed-tenant-block']; out.push({ k: 'mixed-tenant-block', x: sd * (line + 3 + kd.size.z / 2), y: 0.2 - kd.min.y, z: cz, ry, s: 1 }); }
          shopDone = true;
        } else if (pick < 0.16 && has('glass-tower-office-floor') && has('glass-tower-lobby-floor') && has('glass-tower-crown')) {
          const lob = kinds['glass-tower-lobby-floor'], fl = kinds['glass-tower-office-floor'], cr = kinds['glass-tower-crown'];
          const floors = opts.lowTier ? 4 + Math.floor(R() * 4) : 5 + Math.floor(R() * 8); const cx = sd * (line + lob.size.z / 2); w = lob.size.x; const cz = z - w / 2;
          out.push({ k: 'glass-tower-lobby-floor', x: cx, y: 0.2 - lob.min.y, z: cz, ry, s: 1 }); let y = 0.2 + lob.size.y;
          for (let i = 0; i < floors; i++) { const fk = i > 1 && R() < 0.12 && has('glass-tower-terrace-floor') ? 'glass-tower-terrace-floor' : i > 1 && R() < 0.1 && has('glass-tower-plant-floor') ? 'glass-tower-plant-floor' : 'glass-tower-office-floor'; const fd = kinds[fk] ?? fl; out.push({ k: fk, x: cx, y: y - fd.min.y, z: cz, ry, s: 1 }); y += fd.size.y; }
          out.push({ k: 'glass-tower-crown', x: cx, y: y - cr.min.y, z: cz, ry, s: 1 });
        } else if (pick < 0.26) w = place('office-tower', 0.62 + R() * 0.2, 4);
        else if (pick < 0.34) w = place('skyscraper-kit', 0.9 + R() * 0.35);
        else if (pick < 0.41) { w = place('pencil-building', 1.2); if (has('vertical-sign-tower-tall')) { const tall = R() < 0.5; out.push({ k: tall ? 'vertical-sign-tower-tall' : 'vertical-sign-tower-led', x: sd * (line - 0.5), y: 3.5, z: z - w / 2, ry, s: 1.3 }); if (near) out.push({ k: tall ? 'poolM' : 'poolC', x: sd * (line - 3.2), y: 0.05, z: z - w / 2, ry: 0, s: 1.2 }); } }
        else if (pick < 0.48) { w = place('mixed-tenant-block', 1); const kd = kinds['mixed-tenant-block']; if (kd && R() < 0.6) out.push({ k: R() < 0.5 ? 'roof-water-tower' : 'rooftop-sign-frame', x: sd * (line + kd.size.z / 2), y: 0.2 + kd.size.y, z: z - w / 2, ry, s: 0.8 }); }
        else if (pick < 0.53) w = place('corner-shop-block', 1);
        else if (pick < 0.58) w = place('korean-apartment-tower', 0.55, 6);
        else if (pick < 0.62) w = place('neon-alley-bar-front-tin', 1.15);
        else if (pick < 0.66) w = place('parking-garage', 0.6, 2);
        else if (pick < 0.71 && has('apartment-block')) w = place('apartment-block', 1);
        else if (pick < 0.75 && has('hospital-building')) w = place('hospital-building', 0.75);
        else if (pick < 0.79 && has('police-station')) w = place('police-station', 0.8);
        else if (pick < 0.82 && has('fire-station')) w = place('fire-station', 0.8);
        else { const SH = ['neon-alley-bar-front-green-tile', 'neon-alley-bar-front-plaster', 'neon-alley-bar-front-plaster-and-tin', 'izakaya-front', 'noodle-shop', 'general-store', 'karaoke-building'].filter(has); const n = 1 + Math.floor(R() * 3); const z1 = z; for (let i = 0; i < n && SH.length; i++) { const ww = place(SH[Math.floor(R() * SH.length)], 1.1); z -= ww; w += ww; } z = z1; } // a row of distinct small shop fronts
        if (w <= 0) w = 10;
        if (has('holo-blade-sign') && R() < 0.45) { out.push({ k: 'holo-blade-sign', x: sd * (line - 0.15), y: 3.2 + R() * 3, z: z - 1.5, ry, s: 1.4 }); if (near) out.push({ k: 'poolP', x: sd * (line - 2.6), y: 0.05, z: z - 1.5, ry: 0, s: 0.9 }); }
        if (near && R() < 0.5) out.push({ k: R() < 0.5 ? 'poolM' : 'poolC', x: sd * (ROAD + 1.2), y: 0.04, z: z - w / 2, ry: 0, s: 0.8 + R() * 0.5 });
        z -= w + 1.5 + R() * 2.5;
      }
      if (k % 2 === 1 && has('billboard-tower')) out.push({ k: 'billboard-tower', x: sd * (ROAD + 52), y: 0, z: z0 - 80, ry, s: 1.4 });
    }
    out.push({ k: 'road', x: 0, y: 0, z: z0 - L / 2, ry: 0, s: 1 });
    if (laneW <= 0) for (const dx of [-0.2, 0.2]) out.push({ k: 'yellow', x: dx, y: 0, z: z0 - L / 2, ry: 0, s: 1 });
    if (near) { const w = laneW > 0 ? laneW : 25 / 6; const n = Math.round(25 / w); for (let i = 1; i < n; i++) { const x = -ROAD + i * w; if (laneW <= 0 && Math.abs(x) < 0.5) continue; for (let z = z0 - 14; z > z0 - L; z -= 12) out.push({ k: 'dash', x, y: 0, z, ry: 0, s: 1 }); } }
    // crosswalk across the full 25 m road at the intersection's near edge
    for (let i = 0; i < 18; i++) out.push({ k: 'zebra', x: -ROAD + 0.9 + i * 1.35, y: 0, z: z0 - 2.4, ry: 0, s: 1 });
    // an overpass every third block (ground rides only: flying would clip it)
    if (ground && k % 2 === 0) out.push({ k: 'hwyBridge', x: 0, y: 0, z: z0 - 138, ry: 0, s: 1.0 });
    // Prominent purple PriceLife neon storefront on left building + warm purple reflection on wet left lane (matching Image 2)
    if (near) {
      for (const bz of [z0 - 24, z0 - 82]) {
        out.push({ k: 'brand', x: -(ROAD + 2.2), y: 3.9, z: bz, ry: Math.PI / 2, s: 1.35 });
        out.push({ k: 'poolP', x: -(ROAD - 2.6), y: 0.05, z: bz, ry: 0, s: 1.8 });
        out.push({ k: 'strP', x: -(ROAD - 3.2), y: 0.06, z: bz + 10, ry: 0, s: 1.3 });
      }
      // Yellow industrial construction dumpster along right curb (matching Image 2)
      out.push({ k: 'dumpster', x: ROAD + 1.05, y: 0.08, z: z0 - 44, ry: 0, s: 1.0 });
      out.push({ k: 'dumpster', x: ROAD + 1.05, y: 0.08, z: z0 - 108, ry: 0, s: 1.0 });
    }
    // neon / storefront / lamp reflections on the wet road: a crisp streak per light, from the light toward the camera
    if (near && ground) { const STR: Record<string, string> = { poolM: 'strM', poolC: 'strC', poolP: 'strP', poolW: 'strW' }; const n1 = out.length;
      for (let i = i0; i < n1; i++) { const p = out[i]; const sk = STR[p.k]; const lamp = p.k === 'city-street-lamp'; if (!sk && !lamp) continue; const sd = p.x < 0 ? -1 : 1; const j = (i * 7 + k) % 5;
        out.push({ k: sk ?? 'strW', x: sd * (ROAD - 1.4 - j * 1.1), y: 0, z: p.z + 8, ry: 0, s: lamp ? 0.75 : 1.0 + (j % 3) * 0.12 });
        if (!lamp) out.push({ k: sk, x: sd * (ROAD - 3.2 - j * 0.9), y: 0, z: p.z + 5, ry: 0, s: 0.7 }); } }
  }
  const puts: Put[] = [];
  function relay(k0: number, k1: number) {
    puts.length = 0; const travel = world.travel(); for (let k = k0; k <= k1; k++) { const n0 = puts.length; layBlock(k, puts, k * L - travel < NEAR_M); if (k * L - travel < HD_M) for (let i = n0; i < puts.length; i++) { const hk = puts[i].k + '@hd'; if (kinds[hk]) puts[i].k = hk; } }
    for (const kd of Object.values(kinds)) kd.n = 0;
    baseU.value = baseZ; for (const p of puts) {
      const kd = kinds[p.k]; if (!kd || kd.n >= kd.cap) continue; // over budget: far blocks drop the extras first (near blocks are laid first)
      P.set(p.x, p.y, p.z + baseZ); Q.setFromAxisAngle(Y, p.ry); S.set(p.s, p.s, p.s); M.compose(P, Q, S);
      for (const part of kd.parts) { TMP_M.multiplyMatrices(M, part.m); part.mesh.setMatrixAt(kd.n, TMP_M); }
      kd.n++;
    }
    for (const kd of Object.values(kinds)) for (const part of kd.parts) { part.mesh.count = kd.n; part.mesh.instanceMatrix.needsUpdate = true; }
  }
  return {
    group,
    /** show Downtown for this zone (lazy-loads the assets the first time) */
    /** loading screen: fetch + parse every Downtown GLB / texture now (meshes stay hidden until the zone is Downtown) */
    preload(): Promise<void> { start(); return loadP ?? Promise.resolve(); },
    /** Entering a zone: Downtown replaces the procedural city only if its assets are already in (they stream in the
     *  background from the run's start). Not ready yet -> this visit keeps the procedural district: no half-built street,
     *  no pop-in mid-zone. QA force shows it as it loads. */
    setZone(name: string, force = false) { const want = force || DOWNTOWN_ZONES.has(name); wantActive = want; if (want) start(); active = want && (force || ready); world.setCity?.(active); if (!active) { group.visible = false; for (const kd of Object.values(kinds)) { kd.n = 0; for (const part of kd.parts) part.mesh.count = 0; } puts.length = 0; } lastK0 = Number.NaN; },
    /** true once every Downtown model is parsed (the background stream finished) */
    isReady: () => ready,
    isActive: () => active,
    /** the runner's lane width (m; 0 = Classic: centre line + default lanes) */
    setLanes(w: number) { if (w !== laneW) { laneW = w; lastK0 = Number.NaN; } },
    setGround(on: boolean) { if (on !== ground) { ground = on; lastK0 = Number.NaN; } },
    update() {
      group.visible = active && started && world.group.visible; if (!group.visible) return;
      const travel = world.travel(); const now = performance.now(); const dtS = Math.max(1e-3, (now - lastT) / 1000); lastT = now;
      vEst += (Math.min(800, Math.abs(travel - lastTravel) / dtS) - vEst) * Math.min(1, dtS * 2); lastTravel = travel;
      // reach ahead with speed (car rides run ~490 m/s): at least ~4 s of road, capped by the instance budget
      const ahead = Math.min(AHEAD_MAX, Math.max(AHEAD_T, vEst * 4));
      const k0 = Math.floor((travel - BEHIND) / L) - 1, k1 = Math.ceil((travel + ahead) / L);
      if (k0 !== lastK0 || k1 > lastK1) { lastK1 = k1; baseZ = Math.round(travel / L) * L; lastK0 = k0; relay(Math.max(-1, k0), k1); }
      group.position.z = travel - baseZ; // instance z = p + baseZ (small), shown at p + travel
    },
    stats() { let tris = 0, calls = 0; for (const kd of Object.values(kinds)) for (const p of kd.parts) { if (!p.mesh.count) continue; calls++; const g = p.mesh.geometry; tris += ((g.index ? g.index.count : g.attributes.position.count) / 3) * p.mesh.count; } return { ready, active, loadErr, kinds: Object.keys(kinds).length, puts: puts.length, drawCalls: calls, tris: Math.round(tris) }; },
    dispose() { group.removeFromParent(); for (const g of geos) g.dispose(); for (const m of mats) m.dispose(); for (const t of texs) t.dispose(); },
  };
}
export type Downtown = ReturnType<typeof createDowntown>;
