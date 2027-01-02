/**
 * PRICELIFE WORLD city builder (WORLD REBUILD): streamed terrain chunks (256 m, three LODs with skirts) over the whole mainland
 * and Billionaire Island, the road network as curved ribbons (lined asphalt, kerbed pavements, junction discs, cul-de-sac and
 * estate turning circles) bucketed per 512 m tile, bridges + the elevated expressway (deck slab, parapets, pillars), the Ridge
 * tunnel (lining, lights, portals), the Crown suspension bridge, two airport runways + apron, the park pond, the summit tower,
 * dealership aprons and the district gates (arch, boom barriers, sign, neon force field along the real border, fence).
 * Pure geometry: models are instanced by scene.ts through `put`.
 */
import { assetUrl } from './netProfile';
import { INNER, CHUNK, buildOcean, outerY, groundColor } from './landscape';
import { getMarinaDocks } from './waterSystem';
import { applyDetail } from '../gfx/procSurface';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {
  ROADS, JUNCTIONS, GATES, DECK_NONE, DECK_BRIDGE, DECK_ELEVATED, DECK_TUNNEL, WALK, CURB, WATER_Y, CROWN_BRIDGE, RUNWAYS, APRON, AREAS, SUMMIT, SUMMIT_Y, DEALERS, RIVER_PTS, RIVER, riverNear, coastDist, roadClear,
  terrainY, onGroundRoad, onOtherGroundRoad, roadPoint, gateColliders, wallColliders, wallSegments, expresswayPillars, rng, type Place, type Road,
} from './layout';
import { DISTRICT_BY_ID, type DistrictId } from './districts';
import { JGEO, ROAD_CUTS, inJunctionFan } from './geo/junctionGeo';
import { sm } from './geo/math';
import { TUNNEL_SPANS, tunnelChunk, tunnelHit, tunnelVisualY, splitTerrainAtPortals, carveTunnelMaterial } from './tunnelTerrain';
import { FOOT } from './layout';
import type { Collider } from './physics';

type V3 = [number, number, number];
class GB {
  p: number[] = []; n: number[] = []; u: number[] = []; i: number[] = []; c: number[] = []; soft = false;
  /** `col`: one rgb for the quad, or a per-corner function (WORLD POLISH vertex tones / marking colours) */
  quad(a: V3, b: V3, c: V3, d: V3, out: V3, uv: [number, number][], col?: [number, number, number] | ((q: V3) => [number, number, number])) {
    const e1 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], e2 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    let nx = e1[1] * e2[2] - e1[2] * e2[1], ny = e1[2] * e2[0] - e1[0] * e2[2], nz = e1[0] * e2[1] - e1[1] * e2[0];
    const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
    let P = [a, b, c, d], U = uv; const fan = d === a; let flip = false;
    if (nx * out[0] + ny * out[1] + nz * out[2] < 0) { flip = true; P = [a, d, c, b]; U = [uv[0], uv[3], uv[2], uv[1]]; nx = -nx; ny = -ny; nz = -nz; }
    if (this.soft) { nx = nx * 0.3 + out[0] * 0.7; ny = ny * 0.3 + out[1] * 0.7; nz = nz * 0.3 + out[2] * 0.7; const l2 = Math.hypot(nx, ny, nz) || 1; nx /= l2; ny /= l2; nz /= l2; if (nx * out[0] + ny * out[1] + nz * out[2] < 0) { nx = -nx; ny = -ny; nz = -nz; } }
    const base = this.p.length / 3;
    for (let k = 0; k < 4; k++) { this.p.push(P[k][0], P[k][1], P[k][2]); this.n.push(nx, ny, nz); this.u.push(U[k][0], U[k][1]); if (col) { const cc = typeof col === 'function' ? col(P[k]) : col; this.c.push(cc[0], cc[1], cc[2]); } }
    if (fan) this.i.push(...(flip ? [base, base + 2, base + 3] : [base, base + 1, base + 2])); else this.i.push(base, base + 1, base + 2, base, base + 2, base + 3); // fan (d === a): one triangle
  }
  get empty() { return this.p.length === 0; }
  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(this.u, 2));
    if (this.c.length === this.p.length) g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    g.setIndex(this.p.length / 3 > 65535 ? new THREE.Uint32BufferAttribute(this.i, 1) : new THREE.Uint16BufferAttribute(this.i, 1)); g.computeBoundingSphere(); g.computeBoundingBox(); return g;
  }
}
const UP: V3 = [0, 1, 0];

export interface CityEnv {
  scene: THREE.Scene; statics: THREE.Group; base: string; put: (p: Place) => void; disposables: { dispose(): void }[];
  loadModel: (slug: string) => Promise<THREE.Group>; quality: () => { shadow: number; far?: number }; colliders: Collider[];
  /** Low quality (phones): leaner road detail (no pavement skirts off-deck, coarser kerb returns) */
  lite?: boolean;
}
export interface City {
  setNight(k: number, wetK?: number): void;
  colliders: Collider[];
  /** frame update (force-field time, boom animation, gate celebration); `cam` streams terrain detail around the camera */
  update(dt: number, t: number, cam?: { x: number; z: number }): void;
  setDistrictOpen(id: DistrictId, open: boolean, animate: boolean): void;
  isOpen(id: DistrictId): boolean;
  lamps: { x: number; y: number; z: number }[];
  attachModels(): Promise<void>;
  tickWater(t: number): void;
  /** gfx upgrade: sun direction for the ocean glitter path */
  setWaterSun?(d: THREE.Vector3, c?: THREE.Color): void;
  /** Phase 1: High/Ultra planar mirror reflection on water */
  oceanMesh?: THREE.Mesh | null;
  setWaterPlanar?(tex: THREE.Texture | null, mat: THREE.Matrix4, mix: number): void;
  celebrate(id: DistrictId): void;
  dealerDisplay: { x: number; y: number; z: number; r: number; id: string }[];
  lampGlow: THREE.Mesh | null;
  /** WORLD POLISH: the pavement concrete maps (driveways reuse them) */
  walkMaps: { map: THREE.Texture | null; normalMap: THREE.Texture | null };
  /** terrain streaming stats (QA) */
  terrainStats(): { chunks: number; lod: [number, number, number]; built: number; ms: number };
  /** prefer coarser terrain (phones / Low quality) */
  setTerrainDetail(near: number): void;
  setRoadWetness(wet: number): void;
}

const LOD_CELL = [4, 8, 16];
export function buildCity(env: CityEnv, openIds: ReadonlySet<string>): City {
  let tickWater: (t: number) => void = () => {}; let oceanSetSun: (d: THREE.Vector3, c?: THREE.Color) => void = () => {}; let oceanSetPlanar: (tex: THREE.Texture | null, mat: THREE.Matrix4, mix: number) => void = () => {}; let oceanMeshRef: THREE.Mesh | null = null;
  const { statics, disposables, scene, base } = env;
  const colliders: Collider[] = env.colliders;
  const track = <T extends { dispose(): void }>(o: T): T => { disposables.push(o); return o; };
  const texL = new THREE.TextureLoader();
  const tex = (f: string, srgb: boolean, rep = 1) => { const t = texL.load(assetUrl(`${base}tex/${f}`)); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rep, rep); t.anisotropy = 8; if (srgb) t.colorSpace = THREE.SRGBColorSpace; track(t); return t; };
  // WORLD POLISH: CC0 Poly Haven sources baked by scripts/prep-world-tex.py (512 px). The lawn map is a neutral detail map, so
  // the terrain's vertex colour (landscape.ts groundColor) decides lawn / dry / park / forest instead of a brown dirt photo.
  /** anti-tiling: a second, rotated sample at another scale + a low-frequency brightness drift (no extra textures, 3 fetches) */
  const antiTile = (m: THREE.MeshStandardMaterial, k1: number, k2: number, avg: number, amt: number) => { m.onBeforeCompile = (sh) => { sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>', `#ifdef USE_MAP
      vec4 tA = texture2D( map, vMapUv ); vec2 ruv = mat2(0.8, -0.6, 0.6, 0.8) * vMapUv; vec4 tB = texture2D( map, ruv * ${k1.toFixed(3)} + vec2(0.31, 0.57) );
      vec3 tC = texture2D( map, vMapUv * ${k2.toFixed(4)} + vec2(0.71, 0.13) ).rgb; float macro = clamp(dot(tC, vec3(0.3333)) / ${avg.toFixed(3)}, 0.6, 1.4);
      diffuseColor.rgb *= mix(tA.rgb, tB.rgb, 0.4) * mix(1.0, macro, ${amt.toFixed(2)});
    #endif`); }; m.customProgramCacheKey = () => 'antitile' + k1 + k2; return m; };
  const grassM = track(antiTile(new THREE.MeshStandardMaterial({ map: tex('lawn_detail_diff.jpg', true), normalMap: tex('lawn_detail_nor_gl.jpg', false), normalScale: new THREE.Vector2(0.7, 0.7), roughness: 0.97, vertexColors: true }), 0.37, 0.045, 0.55, 0.55));
  applyDetail(grassM, 'ground', 0.55, 1); // gfx upgrade: procedural surface detail
  let tunnelGrassM = grassM; let portalClosureM: THREE.Material | null = null;
  if (TUNNEL_SPANS.length) {
    tunnelGrassM = track(grassM.clone());
    tunnelGrassM.onBeforeCompile = grassM.onBeforeCompile;
    tunnelGrassM.customProgramCacheKey = grassM.customProgramCacheKey;
    carveTunnelMaterial(tunnelGrassM);
  }
  const walkM = track(new THREE.MeshStandardMaterial({ map: (() => { const t = texL.load(assetUrl('/textures/pbr/sidewalk_albedo.png')); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; track(t); return t; })(), normalMap: (() => { const t = texL.load(assetUrl('/textures/pbr/sidewalk_normal.png')); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; track(t); return t; })(), normalScale: new THREE.Vector2(0.5, 0.5), roughness: 0.9, color: '#ece8e2', polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
  applyDetail(walkM, 'wall', 0.7, 0.8); // gfx upgrade: procedural surface detail
  /** kerb faces, pavement skirts, driveways' edges: same concrete, no depth offset (vertical faces) */
  const curbM = track(new THREE.MeshStandardMaterial({ map: walkM.map, normalMap: walkM.normalMap, color: '#dcd8d2', roughness: 0.85 }));
  applyDetail(curbM, 'wall', 0.7, 0.7); // gfx upgrade: procedural surface detail
  const vergeM = track(new THREE.MeshStandardMaterial({ map: grassM.map, normalMap: grassM.normalMap, normalScale: new THREE.Vector2(0.55, 0.55), vertexColors: true, roughness: 0.96, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }));
  applyDetail(vergeM, 'ground', 0.55, 0.9); // gfx upgrade: procedural surface detail
  const pbrTex = (p: string, srgb: boolean) => { const t = texL.load(assetUrl('/textures/pbr/' + p)); t.wrapS = t.wrapT = THREE.RepeatWrapping; if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; track(t); return t; };
  const wetRoughTex = pbrTex('asphalt_roughness.png', false);
  const dryRoughTex = wetRoughTex;
  const asphaltM = track(antiTile(new THREE.MeshStandardMaterial({ map: pbrTex('asphalt_albedo.png', true), normalMap: pbrTex('asphalt_normal.png', false), roughnessMap: dryRoughTex, normalScale: new THREE.Vector2(0.95, 0.95), roughness: 0.82, metalness: 0.04, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }), 0.29, 0.02, 0.18, 0.45));
  applyDetail(asphaltM, 'asphalt', 0.9, 1); // gfx upgrade: procedural surface detail
  /** street asphalt: same maps + a per-vertex tone (wear / resurfacing patches), world-scaled UVs so junctions and roads match */
  const streetM = track(antiTile(new THREE.MeshStandardMaterial({ map: asphaltM.map, normalMap: asphaltM.normalMap, roughnessMap: asphaltM.roughnessMap, normalScale: new THREE.Vector2(0.85, 0.85), roughness: 0.78, metalness: 0.04, vertexColors: true, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }), 0.29, 0.02, 0.18, 0.45));
  applyDetail(streetM, 'asphalt', 0.9, 1); // gfx upgrade: procedural surface detail
  /** painted markings (white / yellow per vertex), thermoplastic: a bit smoother than the asphalt */
  const markM = track(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6 }));
  const stoneM = track(new THREE.MeshStandardMaterial({ map: walkM.map, normalMap: walkM.normalMap, color: '#b8aea4', roughness: 0.8 }));
  applyDetail(stoneM, 'wall', 0.7, 0.8); // gfx upgrade: procedural surface detail
  const concreteM = track(new THREE.MeshStandardMaterial({ map: walkM.map, normalMap: walkM.normalMap, normalScale: new THREE.Vector2(0.75, 0.75), color: '#a5a39e', roughness: 0.84 }));
  const bridgeTrimM = track(new THREE.MeshStandardMaterial({ color: '#3b444e', roughness: 0.48, metalness: 0.55 }));
  applyDetail(concreteM, 'wall', 0.6, 0.9); // gfx upgrade: procedural surface detail
  const goldM = track(new THREE.MeshStandardMaterial({ color: '#ffcf4a', metalness: 1, roughness: 0.25, emissive: new THREE.Color('#5a3a00'), emissiveIntensity: 0.6 }));
  const paintM = track(new THREE.MeshStandardMaterial({ color: '#f2efe6', roughness: 0.6, polygonOffset: true, polygonOffsetFactor: -5, polygonOffsetUnits: -5 }));
  const steelM = track(new THREE.MeshStandardMaterial({ color: '#d1432b', metalness: 0.45, roughness: 0.42 }));

  // lined asphalt: a canvas tile (9 m x 9 m): grey asphalt speckle, white edge lines, yellow centre dash 3 m / gap 6 m
  const lineC = document.createElement('canvas'); lineC.width = lineC.height = 512;
  const drawLines = (img?: HTMLImageElement) => {
    const x = lineC.getContext('2d')!; x.fillStyle = '#5b5962'; x.fillRect(0, 0, 512, 512);
    if (img) { x.globalAlpha = 0.85; x.drawImage(img, 0, 0, 512, 512); x.globalAlpha = 1; }
    else { const r = rng(11); for (let k = 0; k < 7000; k++) { x.fillStyle = `rgba(${r() < 0.5 ? 30 : 140},${r() < 0.5 ? 30 : 140},${r() < 0.5 ? 34 : 146},0.18)`; x.fillRect(r() * 512, r() * 512, 2, 2); } }
    x.fillStyle = 'rgba(0,0,0,0.18)'; x.fillRect(0, 0, 512, 512);
    x.fillStyle = '#efece2'; x.fillRect(14, 0, 9, 512); x.fillRect(512 - 23, 0, 9, 512);
    x.fillStyle = '#f2c230'; x.fillRect(256 - 5, 0, 10, 170);
  };
  drawLines();
  const lineT = new THREE.CanvasTexture(lineC); lineT.colorSpace = THREE.SRGBColorSpace; lineT.wrapS = lineT.wrapT = THREE.RepeatWrapping; lineT.anisotropy = 8; track(lineT);
  { const img = new Image(); img.onload = () => { drawLines(img); lineT.needsUpdate = true; }; img.src = `${base}tex/asphalt_02_diff.jpg`; }
  const roadM = track(new THREE.MeshStandardMaterial({ map: lineT, roughness: 0.86, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }));

  const addMesh = (g: THREE.BufferGeometry, m: THREE.Material, shadow = true, parent: THREE.Object3D = statics) => { const me = new THREE.Mesh(g, m); me.receiveShadow = shadow; parent.add(me); track(g); return me; };
  const worldUV = (g: THREE.BufferGeometry, m: number) => { const p = g.attributes.position as THREE.BufferAttribute; const uv = new Float32Array(p.count * 2); for (let i = 0; i < p.count; i++) { uv[i * 2] = p.getX(i) / m; uv[i * 2 + 1] = p.getZ(i) / m; } g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); return g; };

  // ================================================================= terrain: streamed chunks with three LODs (+ skirts)
  const terrainGroup = new THREE.Group(); terrainGroup.name = 'terrain'; scene.add(terrainGroup);
  const NCX = (INNER.x1 - INNER.x0) / CHUNK, NCZ = (INNER.z1 - INNER.z0) / CHUNK;
  interface Chunk { i: number; j: number; x0: number; z0: number; lod: number; mesh: THREE.Mesh | null; wet: boolean; want: number }
  const chunks: Chunk[] = []; const cColor = new THREE.Color();
  const buildChunkGeo = (c: Chunk, lod: number): THREE.BufferGeometry => {
    const cell = LOD_CELL[lod], n = CHUNK / cell + 1; const nv = n * n + 4 * n; const pos = new Float32Array(nv * 3), col = new Float32Array(nv * 3), uv = new Float32Array(nv * 2), ys = new Float32Array(n * n);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) ys[j * n + i] = terrainY(c.x0 + i * cell, c.z0 + j * cell);
    /* WORLD POLISH t1031u: vertices under asphalt (road carriageways and junction surfaces) sink 0.16 m in the MESH only (physics keeps terrainY), so a 4-16 m terrain triangle
     * can never poke through the road beside a crease / slope (grass islands and ragged asphalt edges at hubs). */
    const sunk = new Float32Array(n * n); for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const x = c.x0 + i * cell, z = c.z0 + j * cell; if (ys[j * n + i] > WATER_Y - 0.5 && (inJunctionFan(x, z) || onGroundRoad(x, z, 1.8))) sunk[j * n + i] = 0.32; }
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const k = j * n + i, x = c.x0 + i * cell, z = c.z0 + j * cell, y = ys[k];
      pos[k * 3] = x; pos[k * 3 + 1] = y - sunk[k]; pos[k * 3 + 2] = z; uv[k * 2] = x / 7; uv[k * 2 + 1] = z / 7;
      const yl = ys[j * n + Math.max(0, i - 1)], yr = ys[j * n + Math.min(n - 1, i + 1)], yu = ys[Math.max(0, j - 1) * n + i], yd = ys[Math.min(n - 1, j + 1) * n + i];
      groundColor(cColor, x, z, y, Math.hypot(yr - yl, yd - yu) / (2 * cell)); col[k * 3] = cColor.r; col[k * 3 + 1] = cColor.g; col[k * 3 + 2] = cColor.b; }
    let cut: Float32Array | null = null;
    if (tunnelChunk(c.x0, c.z0, CHUNK)) {
      for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
        const k = j * n + i, x = c.x0 + i * cell, z = c.z0 + j * cell;
        const h = tunnelHit(x, z); if (!h) continue;
        const y0 = pos[k * 3 + 1];
        const y1 = tunnelVisualY(x, z, y0, h);
        if (Math.abs(y1 - y0) > 0.001) { pos[k * 3 + 1] = y1; groundColor(cColor, x, z, y1, 0.35); col[k * 3] = cColor.r; col[k * 3 + 1] = cColor.g; col[k * 3 + 2] = cColor.b; }
      }
    }
    const idx: number[] = [];
    for (let j = 0; j < n - 1; j++) for (let i = 0; i < n - 1; i++) { const a = j * n + i, b = a + 1, d = a + n, e = d + 1; idx.push(a, d, b, b, d, e); }
    // skirts: a 4 m curtain under each edge hides cracks between chunks of different LOD
    let v = n * n; const edge = (ks: number[]) => { const s0 = v; for (const k of ks) { pos[v * 3] = pos[k * 3]; pos[v * 3 + 1] = pos[k * 3 + 1] - 4; pos[v * 3 + 2] = pos[k * 3 + 2]; col[v * 3] = col[k * 3]; col[v * 3 + 1] = col[k * 3 + 1]; col[v * 3 + 2] = col[k * 3 + 2]; uv[v * 2] = uv[k * 2]; uv[v * 2 + 1] = uv[k * 2 + 1]; v++; }
      for (let q = 0; q < ks.length - 1; q++) { const a = ks[q], b = ks[q + 1], c2 = s0 + q, d = s0 + q + 1; idx.push(a, b, c2, b, d, c2, a, c2, b, b, c2, d); } };
    const row = (j: number) => Array.from({ length: n }, (_, i) => j * n + i), colm = (i: number) => Array.from({ length: n }, (_, j) => j * n + i);
    edge(row(0)); edge(row(n - 1)); edge(colm(0)); edge(colm(n - 1));
    if (tunnelChunk(c.x0, c.z0, CHUNK)) {
      cut = new Float32Array(nv * 4);
      for (let k = 0; k < nv; k++) {
        const h = tunnelHit(pos[k * 3], pos[k * 3 + 2]);
        if (h) { cut[k * 4] = h.lat; cut[k * 4 + 1] = h.floor; cut[k * 4 + 2] = h.inside; cut[k * 4 + 3] = h.t.W; }
        else { cut[k * 4] = 1000; cut[k * 4 + 2] = -1000; }
      }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.setIndex(idx);
    if (cut) { g.setAttribute('tunnelCut', new THREE.BufferAttribute(cut, 4)); splitTerrainAtPortals(g, n * n); }
    g.computeVertexNormals(); g.computeBoundingSphere();
    return g;
  };
  let tStats = { built: 0, ms: 0 }; let nearDetail = 0;
  const setLod = (c: Chunk, lod: number) => { const t0 = performance.now(); const g = buildChunkGeo(c, lod); if (c.mesh) {
      c.mesh.geometry.dispose(); (c.mesh.geometry.userData.tunnelClosure as THREE.BufferGeometry | undefined)?.dispose(); c.mesh.clear(); c.mesh.geometry = g;
    } else {
      c.mesh = new THREE.Mesh(g, g.getAttribute('tunnelCut') ? tunnelGrassM : grassM); c.mesh.receiveShadow = true; c.mesh.name = 'terrain-chunk'; c.mesh.userData.keep = true; terrainGroup.add(c.mesh);
    }
    const closure = g.userData.tunnelClosure as THREE.BufferGeometry | undefined;
    if (closure) {
      if (!portalClosureM) portalClosureM = track(carveTunnelMaterial(new THREE.MeshStandardMaterial({ color: '#a69e90', emissive: '#302c26', roughness: 0.94, side: THREE.DoubleSide })));
      const wall = new THREE.Mesh(closure, portalClosureM); wall.name = 'tunnel-portal-retaining'; wall.receiveShadow = true; wall.userData.keep = true; c.mesh.add(wall);
    } c.lod = lod; tStats.built++; tStats.ms += performance.now() - t0; };
  for (let j = 0; j < NCZ; j++) for (let i = 0; i < NCX; i++) { const c: Chunk = { i, j, x0: INNER.x0 + i * CHUNK, z0: INNER.z0 + j * CHUNK, lod: -1, mesh: null, wet: false, want: 2 };
    let mx = -1e9; for (let b = 0; b <= 8; b++) for (let a = 0; a <= 8; a++) mx = Math.max(mx, terrainY(c.x0 + a * 32, c.z0 + b * 32)); c.wet = mx < WATER_Y - 0.6; chunks.push(c); }
  // stage 1: the whole land at the coarsest LOD (cheap), so the first frame already shows every district
  for (const c of chunks) if (!c.wet) setLod(c, 2);
  disposables.push({ dispose: () => { for (const c of chunks) { c.mesh?.geometry.dispose(); (c.mesh?.geometry.userData.tunnelClosure as THREE.BufferGeometry | undefined)?.dispose(); } } });
  const streamTerrain = (cx: number, cz: number) => { // one chunk per frame, nearest first
    let best: Chunk | null = null, bd = 1e18;
    for (const c of chunks) { if (c.wet) continue; const dx = Math.max(c.x0 - cx, 0, cx - (c.x0 + CHUNK)), dz = Math.max(c.z0 - cz, 0, cz - (c.z0 + CHUNK)); const d = Math.hypot(dx, dz);
      const want = Math.min(2, (d < 300 ? 0 : d < 800 ? 1 : 2) + nearDetail); c.want = want; if (want !== c.lod && d < bd) { bd = d; best = c; } }
    if (best) setLod(best, best.want);
  };
  { const ocean = buildOcean((x, z) => (x > INNER.x0 && x < INNER.x1 && z > INNER.z0 && z < INNER.z1 ? terrainY(x, z) : outerY(x, z))); scene.add(ocean.mesh); disposables.push(ocean); tickWater = ocean.tick; oceanSetSun = ocean.setSun; oceanSetPlanar = ocean.setPlanar; oceanMeshRef = ocean.mesh; }

  // ================================================================= roads (WORLD POLISH): asphalt ribbons, painted markings, kerbed
  // pavements with outer skirts, and real junctions (geo/junctionGeo.ts: road ends + curb returns + corner pavements), per 1024 m tile
  const TILE = 1024; interface Tile { road: GB; walk: GB; curb: GB; mark: GB; under: GB; rail: GB; verge: GB }
  const tiles = new Map<string, Tile>(); const tileOf = (x: number, z: number): Tile => { const k = `${Math.floor(x / TILE)}:${Math.floor(z / TILE)}`; let t = tiles.get(k); if (!t) { t = { road: new GB(), walk: new GB(), curb: new GB(), mark: new GB(), under: new GB(), rail: new GB(), verge: new GB() }; tiles.set(k, t); } return t; };
  const LIFT = 0.07, MARK = 0.018, SKIRT = 0.45;
  // asphalt tone per vertex: broad wear drift + resurfacing patches + a per-road tone (older starter streets a little paler)
  const hsh = (i: number, j: number) => { let h = (i * 374761393 + j * 668265263) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
  const vn = (x: number, z: number) => { const i = Math.floor(x), j = Math.floor(z), fx = x - i, fz = z - j; const u = fx * fx * (3 - 2 * fx), v = fz * fz * (3 - 2 * fz); return (hsh(i, j) * (1 - u) + hsh(i + 1, j) * u) * (1 - v) + (hsh(i, j + 1) * (1 - u) + hsh(i + 1, j + 1) * u) * v; };
  const roadTone = (base: number, halfW = 0) => (q: V3, lat = 0): [number, number, number] => {
    let k = base * (0.91 + 0.18 * vn(q[0] * 0.013, q[2] * 0.013)) * (0.95 + 0.09 * sm(0.55, 0.75, vn(q[0] * 0.07 + 9.1, q[2] * 0.07 - 3.3)));
    if (halfW > 3) {
      const a = Math.abs(lat) / halfW;
      const wear = Math.exp(-Math.pow((a - 0.44) / 0.16, 2));
      const gutter = sm(0.84, 1.0, a);
      k *= (1 - 0.065 * wear) * (1 - 0.12 * gutter);
    }
    return [k, k, k * 1.01];
  };
  const WHITE: [number, number, number] = [0.86, 0.86, 0.83], YELLOW: [number, number, number] = [0.85, 0.6, 0.08];
  const toneOf = (r: Road) => (r.district === 'starter' ? 1.04 : r.district === 'downtown' ? 0.94 : 1) * (0.96 + 0.08 * hsh(r.id, 7));
  /** ribbon frame of a road at arc length s (interpolated averaged normals, so cut ends match the neighbouring quads) */
  const frames = new Map<Road, [number, number][]>();
  const frameAt = (r: Road, s: number) => { let N = frames.get(r); const P = r.pts, n = P.length;
    if (!N) { N = P.map((_, i) => { const a = P[Math.max(0, i - 1)], b = P[Math.min(n - 1, i + 1)]; const L = Math.hypot(b.x - a.x, b.z - a.z) || 1; return [-(b.z - a.z) / L, (b.x - a.x) / L] as [number, number]; }); frames.set(r, N); }
    s = r.loop ? ((s % r.length) + r.length) % r.length : Math.max(0, Math.min(r.length, s)); let lo = 0, hi = n - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (r.cum[m] <= s) lo = m; else hi = m; }
    const t = Math.max(0, Math.min(1, (s - r.cum[lo]) / ((r.cum[hi] - r.cum[lo]) || 1))); let nx = N[lo][0] + (N[hi][0] - N[lo][0]) * t, nz = N[lo][1] + (N[hi][1] - N[lo][1]) * t; const l = Math.hypot(nx, nz) || 1; nx /= l; nz /= l;
    return { x: P[lo].x + (P[hi].x - P[lo].x) * t, z: P[lo].z + (P[hi].z - P[lo].z) * t, y: r.ys[lo] + (r.ys[hi] - r.ys[lo]) * t, nx, nz, deck: Math.max(r.deck[lo], r.deck[hi]) }; };
  const ptAt = (f: { x: number; z: number; y: number; nx: number; nz: number }, lat: number, dy: number): V3 => [f.x + f.nx * lat, f.y + dy, f.z + f.nz * lat];
  /** s samples over [a, b]: the road's own vertices inside plus both ends */
  /* perf: drop road vertices that lie on the chord between their neighbours (≤4 cm plan, ≤8 mm height, ≤1.2° heading, ≤30 m chord), so straight runs get 30 m quads instead of 5 m ones */
  const ess = new Map<Road, number[]>();
  const essOf = (r: Road) => { let e = ess.get(r); if (e) return e; const P = r.pts, n = P.length; e = [r.cum[0]]; let k = 0;
    const ok = (k: number, j: number) => { if (r.cum[j] - r.cum[k] > 30) return false; const ax = P[k].x, az = P[k].z, dx = P[j].x - ax, dz = P[j].z - az, L = Math.hypot(dx, dz) || 1; const h0 = Math.atan2(P[k + 1].z - az, P[k + 1].x - ax);
      for (let i = k + 1; i < j; i++) { if (r.deck[i] !== r.deck[k]) return false; const t = ((P[i].x - ax) * dx + (P[i].z - az) * dz) / (L * L); if (Math.abs(((P[i].x - ax) * dz - (P[i].z - az) * dx) / L) > 0.04) return false; if (Math.abs(r.ys[k] + (r.ys[j] - r.ys[k]) * t - r.ys[i]) > 0.008) return false; let dh = Math.atan2(P[i + 1].z - P[i].z, P[i + 1].x - P[i].x) - h0; dh = Math.atan2(Math.sin(dh), Math.cos(dh)); if (Math.abs(dh) > 0.021) return false; } return true; };
    while (k < n - 1) { let j = k + 1; while (j + 1 < n && ok(k, j + 1)) j++; e.push(r.cum[j]); k = j; }
    ess.set(r, e); return e; };
  const samples = (r: Road, a: number, b: number) => { const o = [a]; for (const c of essOf(r)) if (c > a + 0.05 && c < b - 0.05) o.push(c); o.push(b); return o; };
  /** a strip between two lateral offsets over [s0, s1] (marking or surface) */
  const strip = (g: (x: number, z: number) => GB, r: Road, s0: number, s1: number, l0: number, l1: number, dy: number, uv: (s: number, lat: number) => [number, number], col?: [number, number, number] | ((q: V3, lat?: number) => [number, number, number])) => {
    if (s1 - s0 < 0.02) return; const ss = samples(r, s0, s1);
    const lMid = (l0 + l1) * 0.5;
    const cFn = typeof col === 'function' ? (q: V3) => col(q, lMid) : col;
    for (let k = 0; k < ss.length - 1; k++) { const fa = frameAt(r, ss[k]), fb = frameAt(r, ss[k + 1]); g((fa.x + fb.x) / 2, (fa.z + fb.z) / 2).quad(ptAt(fa, l0, dy), ptAt(fa, l1, dy), ptAt(fb, l1, dy), ptAt(fb, l0, dy), UP, [uv(ss[k], l0), uv(ss[k], l1), uv(ss[k + 1], l1), uv(ss[k + 1], l0)], cFn); } };
  /** check that a sidewalk/curb point does not intrude into another road's asphalt or any junction fan */
  const walkPtClear = (rId: number, x: number, z: number) => !onOtherGroundRoad(x, z, rId, 0.35) && !inJunctionFan(x, z);
  /** emit sidewalk + beveled curb + skirt only over sub-spans clear of other roads and junctions */
  const safeWalk = (r: Road, s0: number, s1: number, half: number, sd: number) => {
    if (s1 - s0 < 3.2) return;
    const a0 = sd * half, a1 = sd * (half + r.walk), aMid = sd * (half + r.walk * 0.55);
    const step = 2.5;
    const nSteps = Math.max(1, Math.ceil((s1 - s0) / step));
    let runStart = -1;
    const emitRun = (ra: number, rb: number) => {
      if (rb - ra < 2.2) return;
      const b0 = sd * (half + 0.12);
      const g0 = sd * Math.max(0.5, half - 0.36);
      strip(WK, r, ra, rb, b0, a1, LIFT + CURB, walkUV);
      strip(CB, r, ra, rb, a0, b0, LIFT + CURB - 0.012, walkUV);
      strip(CB, r, ra, rb, g0, a0, LIFT + 0.008, walkUV);
      wall(CB, r, ra, rb, a0, LIFT - 0.02, LIFT + CURB - 0.012, -sd);
      skirt(r, ra, rb, a1, sd);
      if (!env.lite) {
        const ss = samples(r, ra, rb);
        const vIn: [number, number, number] = [0.64, 0.61, 0.54], vOut: [number, number, number] = [0.46, 0.56, 0.34];
        for (let k = 0; k < ss.length - 1; k++) {
          const fa = frameAt(r, ss[k]), fb = frameAt(r, ss[k + 1]);
          if (fa.deck !== DECK_NONE || fb.deck !== DECK_NONE) continue;
          const p0 = ptAt(fa, a1, LIFT + CURB - 0.015), p3 = ptAt(fb, a1, LIFT + CURB - 0.015);
          const q1 = ptAt(fa, a1 + sd * 0.95, 0), q2 = ptAt(fb, a1 + sd * 0.95, 0);
          const p1: V3 = [q1[0], Math.min(p0[1] - 0.04, terrainY(q1[0], q1[2]) + 0.015), q1[2]];
          const p2: V3 = [q2[0], Math.min(p3[1] - 0.04, terrainY(q2[0], q2[2]) + 0.015), q2[2]];
          VG((fa.x + fb.x) / 2, (fa.z + fb.z) / 2).quad(p0, p1, p2, p3, UP, [[ss[k] / 3, 0], [ss[k] / 3, 0.35], [ss[k + 1] / 3, 0.35], [ss[k + 1] / 3, 0]], (q) => Math.hypot(q[0] - p0[0], q[2] - p0[2]) < 0.2 || Math.hypot(q[0] - p3[0], q[2] - p3[2]) < 0.2 ? vIn : vOut);
        }
      }
    };
    for (let k = 0; k < nSteps; k++) {
      const sa = s0 + ((s1 - s0) * k) / nSteps, sb = s0 + ((s1 - s0) * (k + 1)) / nSteps;
      const fm = frameAt(r, (sa + sb) * 0.5);
      if (fm.deck !== DECK_NONE) { if (runStart < 0) runStart = sa; continue; }
      const pIn = ptAt(fm, a0, 0), pMid = ptAt(fm, aMid, 0), pOut = ptAt(fm, a1, 0);
      const ok = walkPtClear(r.id, pIn[0], pIn[2]) && walkPtClear(r.id, pMid[0], pMid[2]) && walkPtClear(r.id, pOut[0], pOut[2]);
      if (ok) { if (runStart < 0) runStart = sa; }
      else if (runStart >= 0) { emitRun(runStart, sa); runStart = -1; }
    }
    if (runStart >= 0) emitRun(runStart, s1);
  };
  /** vertical face along a lateral offset (kerb face / pavement skirt) */
  const wall = (g: (x: number, z: number) => GB, r: Road, s0: number, s1: number, lat: number, y0: number, y1: number, outSign: number) => { if (s1 - s0 < 0.02) return; const ss = samples(r, s0, s1);
    for (let k = 0; k < ss.length - 1; k++) { const fa = frameAt(r, ss[k]), fb = frameAt(r, ss[k + 1]); g((fa.x + fb.x) / 2, (fa.z + fb.z) / 2).quad(ptAt(fa, lat, y0), ptAt(fa, lat, y1), ptAt(fb, lat, y1), ptAt(fb, lat, y0), [fa.nx * outSign, 0, fa.nz * outSign], [[ss[k] / 3, y0 / 3], [ss[k] / 3, y1 / 3], [ss[k + 1] / 3, y1 / 3], [ss[k + 1] / 3, y0 / 3]]); } };
  /** pavement outer skirt only where the ground actually falls away from the pavement top (perf: flush edges need none) */
  const skirt = (r: Road, s0: number, s1: number, lat: number, sd: number) => { if (s1 - s0 < 0.02) return; const ss = samples(r, s0, s1); let k0 = -1;
    const need = (s: number) => { const f = frameAt(r, s); if (f.deck !== DECK_NONE) return true; if (env.lite) return false; const q = ptAt(f, lat + sd * 0.3, 0); return terrainY(q[0], q[2]) < f.y + LIFT + CURB - 0.1; };
    const nd = ss.map(need); for (let k = 0; k <= ss.length - 1; k++) { const on = k < ss.length - 1 && (nd[k] || nd[k + 1]); if (on && k0 < 0) k0 = k; if (!on && k0 >= 0) { wall(CB, r, ss[k0], ss[k], lat, LIFT - SKIRT, LIFT + CURB, sd); k0 = -1; } } };
  const RD = (x: number, z: number) => tileOf(x, z).road, WK = (x: number, z: number) => tileOf(x, z).walk, CB = (x: number, z: number) => tileOf(x, z).curb, MK = (x: number, z: number) => tileOf(x, z).mark, VG = (x: number, z: number) => tileOf(x, z).verge;
  const roadUV = (s: number, lat: number): [number, number] => [lat / 6, s / 6], walkUV = (s: number, lat: number): [number, number] => [s / 3, lat / 3];
  /** the parts of [0, L] not covered by `cuts` (loop roads: cuts may wrap) */
  const keep = (r: Road, cuts: [number, number][]) => { const L = r.length; const cs: [number, number][] = [];
    for (const [a, b] of cuts) { if (r.loop && a < 0) { cs.push([a + L, L], [0, b]); } else if (r.loop && b > L) { cs.push([a, L], [0, b - L]); } else cs.push([Math.max(0, a), Math.min(L, b)]); }
    cs.sort((p, q) => p[0] - q[0]); const out: [number, number][] = []; let x = 0; for (const [a, b] of cs) { if (a > x + 0.01) out.push([x, a]); x = Math.max(x, b); } if (x < L - 0.01) out.push([x, L]); return out; };
  const sigJ = new Set(JGEO.filter((g) => g.ok && g.j.signal).map((g) => g.j.id));
  for (const r of ROADS) {
    const half = r.w / 2; const tone = roadTone(toneOf(r), half); const cuts = [...(ROAD_CUTS.get(r.id) ?? [])];
    const bulbR = r.bulb ? Math.max(9, r.w * 1.25) : 0; if (r.bulb) cuts.push([r.length - Math.sqrt(Math.max(0, bulbR * bulbR - half * half)) + 0.05, r.length + 1]);
    // markings stop short of junction surfaces (+ room for the crosswalk / stop bar)
    /* WORLD POLISH: roads that simply stop (no junction, cul-de-sac, gate or deck within reach) get a kerbed end cap instead of asphalt running off into the lawn */
    const openEnds: (0 | 1)[] = []; if (!r.loop && r.kind !== 'drive' && r.walk > 0) for (const e of [0, 1] as const) { const i = e ? r.pts.length - 1 : 0, p = r.pts[i], sE = e ? r.length : 0; if (r.deck[i] !== DECK_NONE || (e && r.bulb)) continue;
      if (JUNCTIONS.some((j) => Math.hypot(j.x - p.x, j.z - p.z) < Math.max(14, r.w + r.walk + 6)) || GATES.some((g) => g.road === r && Math.abs(g.s - sE) < 30)) continue; openEnds.push(e); }
    const mcuts: [number, number][] = []; for (const e of openEnds) mcuts.push(e ? [r.length - 1.4, r.length + 1] : [-1, 1.4]); for (const g of JGEO) for (const a of g.app) { if (a.road !== r.id) continue; const ext = g.ok ? (sigJ.has(g.j.id) ? 4.9 : g.prim.length >= 3 ? 1.5 : 0.3) : 0.5; const c = (g.ok ? a.cut : 0) + ext; mcuts.push(a.dir > 0 ? [a.s, a.s + c] : [a.s - c, a.s]); }
    if (r.bulb) mcuts.push([r.length - bulbR - 1, r.length + 1]);
    for (const [s0, s1] of keep(r, cuts)) {
      strip(RD, r, s0, s1, -half, -half * 0.5, LIFT, roadUV, tone);
      strip(RD, r, s0, s1, -half * 0.5, half * 0.5, LIFT, roadUV, tone);
      strip(RD, r, s0, s1, half * 0.5, half, LIFT, roadUV, tone);
      if (r.walk > 0) for (const sd of [-1, 1]) safeWalk(r, s0, s1, half, sd);
      else if (!env.lite && r.kind !== 'drive') {
        for (const sd of [-1, 1]) {
          const ss = samples(r, s0, s1);
          const vIn: [number, number, number] = [0.58, 0.55, 0.49], vOut: [number, number, number] = [0.46, 0.55, 0.34];
          for (let k = 0; k < ss.length - 1; k++) {
            const fa = frameAt(r, ss[k]), fb = frameAt(r, ss[k + 1]);
            if (fa.deck !== DECK_NONE || fb.deck !== DECK_NONE) continue;
            const p0 = ptAt(fa, sd * half, LIFT - 0.005), p3 = ptAt(fb, sd * half, LIFT - 0.005);
            const q1 = ptAt(fa, sd * (half + 1.1), 0), q2 = ptAt(fb, sd * (half + 1.1), 0);
            const p1: V3 = [q1[0], Math.min(p0[1] - 0.03, terrainY(q1[0], q1[2]) + 0.015), q1[2]];
            const p2: V3 = [q2[0], Math.min(p3[1] - 0.03, terrainY(q2[0], q2[2]) + 0.015), q2[2]];
            VG((fa.x + fb.x) / 2, (fa.z + fb.z) / 2).quad(p0, p1, p2, p3, UP, [[ss[k] / 3, 0], [ss[k] / 3, 0.38], [ss[k + 1] / 3, 0.38], [ss[k + 1] / 3, 0]], (q) => Math.hypot(q[0] - p0[0], q[2] - p0[2]) < 0.25 || Math.hypot(q[0] - p3[0], q[2] - p3[2]) < 0.25 ? vIn : vOut);
          }
        }
      }
    }
    for (const e of openEnds) { const sE = e ? r.length : 0, f = frameAt(r, sE), sg = e ? 1 : -1, ux = f.nz * sg, uz = -f.nx * sg, W = half + r.walk, DEP = 1.8, top = LIFT + CURB, bot = env.lite ? LIFT - 0.1 : LIFT - SKIRT;
      if (!walkPtClear(r.id, f.x + ux * 0.9, f.z + uz * 0.9)) continue;
      const q = (lat: number, dep: number, dy: number): V3 => [f.x + f.nx * lat + ux * dep, f.y + dy, f.z + f.nz * lat + uz * dep];
      WK(f.x, f.z).quad(q(-W, 0, top), q(W, 0, top), q(W, DEP, top), q(-W, DEP, top), UP, [[-W / 3, 0], [W / 3, 0], [W / 3, DEP / 3], [-W / 3, DEP / 3]]);
      CB(f.x, f.z).quad(q(-half, 0, LIFT - 0.02), q(half, 0, LIFT - 0.02), q(half, 0, top), q(-half, 0, top), [-ux, 0, -uz], [[0, 0], [2 * half / 3, 0], [2 * half / 3, 0.2], [0, 0.2]]); // kerb face toward the asphalt
      CB(f.x, f.z).quad(q(-W, DEP, bot), q(W, DEP, bot), q(W, DEP, top), q(-W, DEP, top), [ux, 0, uz], [[0, 0], [2 * W / 3, 0], [2 * W / 3, 0.2], [0, 0.2]]);
      for (const sd of [-1, 1]) CB(f.x, f.z).quad(q(sd * W, 0, bot), q(sd * W, DEP, bot), q(sd * W, DEP, top), q(sd * W, 0, top), [f.nx * sd, 0, f.nz * sd], [[0, 0], [DEP / 3, 0], [DEP / 3, 0.2], [0, 0.2]]); }
    // painted lines (ground roads; bridges / elevated decks keep them too)
    if (r.kind !== 'drive') for (const [s0, s1] of keep(r, [...cuts, ...mcuts])) {
      const line = (lat: number, w: number, col: [number, number, number]) => strip(MK, r, s0, s1, lat - w / 2, lat + w / 2, LIFT + MARK, roadUV, col);
      const dash = (lat: number, w: number, on: number, per: number, col: [number, number, number]) => { for (let d = Math.ceil(s0 / per) * per; d < s1; d += per) strip(MK, r, d, Math.min(s1, d + on), lat - w / 2, lat + w / 2, LIFT + MARK, roadUV, col); };
      if (r.kind === 'highway' || r.kind === 'avenue') { line(-0.14, 0.11, YELLOW); line(0.14, 0.11, YELLOW); for (const sd of [-1, 1]) { line(sd * (half - 0.4), 0.15, WHITE); dash(sd * half / 2, 0.13, 3, 12, WHITE); } }
      else if (r.kind === 'street') dash(0, 0.11, 3, 9, YELLOW); // residential streets: centre dash only, no edge lines (as on most US residential streets)
      else dash(0, 0.1, 3, 12, YELLOW); }
    // cul-de-sac / estate court turning circle: asphalt disc (world UVs), kerb + pavement ring that leaves the road's mouth open
    if (r.bulb) { const n = r.pts.length; const e = r.pts[n - 1]; const y = r.ys[n - 1]; const t = tileOf(e.x, e.z); const K = 36; const back = Math.atan2(r.pts[n - 2].z - e.z, r.pts[n - 2].x - e.x); const mouth = Math.asin(Math.min(0.99, (half + 0.2) / bulbR));
      const P = (a: number, rr: number, dy: number): V3 => [e.x + Math.cos(a) * rr, y + dy, e.z + Math.sin(a) * rr]; const wuv = (q: V3): [number, number] => [q[0] / 6, q[2] / 6];
      const estatePaver = r.district === 'island' || r.district === 'hills';
      for (let k = 0; k < K; k++) { const a0 = (k / K) * Math.PI * 2, a1 = ((k + 1) / K) * Math.PI * 2; const c: V3 = [e.x, y + LIFT, e.z], p0 = P(a0, bulbR, LIFT), p1 = P(a1, bulbR, LIFT); t.road.quad(c, p0, p1, c, UP, [wuv(c), wuv(p0), wuv(p1), wuv(c)], tone);
        if (estatePaver) {
          const rMed = 2.6; const m0 = P(a0, rMed, LIFT + 0.012), m1 = P(a1, rMed, LIFT + 0.012);
          t.walk.quad([e.x, y + LIFT + 0.012, e.z], m0, m1, [e.x, y + LIFT + 0.012, e.z], UP, [wuv(c), wuv(m0), wuv(m1), wuv(c)]);
          const rIn = bulbR - 1.5;
          t.walk.quad(P(a0, rIn, LIFT + 0.01), P(a0, bulbR, LIFT + 0.01), P(a1, bulbR, LIFT + 0.01), P(a1, rIn, LIFT + 0.01), UP, [wuv(P(a0, rIn, 0)), wuv(p0), wuv(p1), wuv(P(a1, rIn, 0))]);
        }
        const am = (a0 + a1) / 2; if (Math.abs(Math.atan2(Math.sin(am - back), Math.cos(am - back))) < mouth || r.walk <= 0) continue; const R1 = bulbR + r.walk;
        t.walk.quad(P(a0, bulbR, LIFT + CURB), P(a0, R1, LIFT + CURB), P(a1, R1, LIFT + CURB), P(a1, bulbR, LIFT + CURB), UP, [wuv(P(a0, bulbR, 0)).map((v) => v * 2) as [number, number], wuv(P(a0, R1, 0)).map((v) => v * 2) as [number, number], wuv(P(a1, R1, 0)).map((v) => v * 2) as [number, number], wuv(P(a1, bulbR, 0)).map((v) => v * 2) as [number, number]]);
        t.curb.quad(P(a0, bulbR, LIFT - 0.02), P(a0, bulbR, LIFT + CURB), P(a1, bulbR, LIFT + CURB), P(a1, bulbR, LIFT - 0.02), [-Math.cos(am), 0, -Math.sin(am)], [[0, 0], [0, 0.05], [1, 0.05], [1, 0]]);
        if (!env.lite) t.curb.quad(P(a0, R1, LIFT - SKIRT), P(a0, R1, LIFT + CURB), P(a1, R1, LIFT + CURB), P(a1, R1, LIFT - SKIRT), [Math.cos(am), 0, Math.sin(am)], [[0, 0], [0, 0.2], [1, 0.2], [1, 0]]); } }
  }
  // junction surfaces + corner pavements
  (JGEO as any).__placedCW = [];
  for (const g of JGEO) { const j = g.j; const t = tileOf(j.x, j.z); const wuv = (q: V3): [number, number] => [q[0] / 6, q[2] / 6]; const tone = roadTone(1);
    if (!g.ok) { // bridges / odd geometry: the old flat disc
      let R = 0; for (const e of j.roads) { const r = ROADS[e.road]; if (r) R = Math.max(R, r.w / 2 + r.walk); } R = R * 1.2 + 1; const N = 28;
      for (let k = 0; k < N; k++) { const a0 = (k / N) * Math.PI * 2, a1 = ((k + 1) / N) * Math.PI * 2; const c: V3 = [j.x, j.y + LIFT + 0.006, j.z]; const p = (a: number): V3 => [j.x + Math.cos(a) * R, j.y + LIFT + 0.006, j.z + Math.sin(a) * R]; t.road.quad(c, p(a0), p(a1), c, UP, [wuv(c), wuv(p(a0)), wuv(p(a1)), wuv(c)], tone); } continue; }
    const n = g.prim.length; const ends = g.prim.map((a) => { const r = ROADS[a.road]; const f = frameAt(r, a.s + a.dir * a.cut); const sig = Math.sign((-a.uz) * f.nx + a.ux * f.nz) || 1; // lateral sign of this approach's "+" side (facing the next approach)
      return { a, r, f, sig, h: r.w / 2, w: r.walk }; });
    // boundary of the junction surface (counter-clockwise by approach angle), each point with its kerb-side pavement width + outward normal
    interface BP { p: V3; w: number; ox: number; oz: number }
    const ring: BP[] = [];
    for (let k = 0; k < n; k++) { const E = ends[k], F = ends[(k + 1) % n], c = g.corners[k];
      const eA = ptAt(E.f, E.sig * E.h, LIFT), eAo = ptAt(E.f, E.sig * (E.h + 1), LIFT); const eB = ptAt(F.f, -F.sig * F.h, LIFT), eBo = ptAt(F.f, -F.sig * (F.h + 1), LIFT);
      const eA0 = ptAt(E.f, -E.sig * E.h, LIFT); ring.push({ p: eA0, w: -1, ox: 0, oz: 0 }); // road mouth (no pavement across it)
      ring.push({ p: eA, w: E.w, ox: eAo[0] - eA[0], oz: eAo[2] - eA[2] });
      if (c && c.fillet) { const yA = eA[1], yB = eB[1]; let d = c.tb - c.ta; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2; const S = Math.max(3, Math.ceil(Math.abs(d) / (env.lite ? 0.45 : 0.26)));
        for (let q = 0; q <= S; q++) { const tt = q / S, ang = c.ta + d * tt; const p: V3 = [c.cx + Math.cos(ang) * c.rf, yA + (yB - yA) * tt, c.cz + Math.sin(ang) * c.rf]; ring.push({ p, w: Math.min(c.rf - 0.6, E.w + (F.w - E.w) * tt), ox: -Math.cos(ang), oz: -Math.sin(ang) }); } } // pavement lies between the kerb and the fillet centre
      ring.push({ p: eB, w: F.w, ox: eBo[0] - eB[0], oz: eBo[2] - eB[2] }); }
    // surface: fan from the centre (y follows each road end)
    const ctr: V3 = [j.x, g.cy + LIFT, j.z];
    /* WORLD POLISH t1031u: the fan is tessellated and every inner vertex takes the ground height at its own x,z (the same function the terrain mesh samples), so (1) the asphalt never sinks
     * under a sloped ground and (2) neighbouring junctions whose fans overlap are coplanar (they used to be stacked slabs at different heights = jagged edges, grass islands, z-fighting). */
    const jy = (q: V3): V3 => [q[0], terrainY(q[0], q[2]) + LIFT, q[2]];
    for (let k = 0; k < ring.length; k++) { const a = ring[k].p, b = ring[(k + 1) % ring.length].p; const el = Math.max(Math.hypot(a[0] - ctr[0], a[2] - ctr[2]), Math.hypot(b[0] - ctr[0], b[2] - ctr[2]));
      /* subdivide only where the ground really departs from the flat triangle (adaptive: flat junctions stay one triangle per corner) */
      let dev = 0; for (const [u, v] of [[0.34, 0.34], [0.5, 0.1], [0.1, 0.5], [0.5, 0.5], [0.8, 0.1], [0.1, 0.8], [0.25, 0.25]] as [number, number][]) { const x = ctr[0] + (a[0] - ctr[0]) * u + (b[0] - ctr[0]) * v, z = ctr[2] + (a[2] - ctr[2]) * u + (b[2] - ctr[2]) * v; const pl = ctr[1] + (a[1] - ctr[1]) * u + (b[1] - ctr[1]) * v; dev = Math.max(dev, Math.abs(terrainY(x, z) + LIFT - pl)); }
      const N = dev < (env.lite ? 0.45 : 0.06) ? 1 : Math.max(2, Math.min(env.lite ? 2 : 5, Math.ceil(el / (env.lite ? 14 : 8))));
      const P = (u: number, v: number): V3 => { const x = ctr[0] + (a[0] - ctr[0]) * u + (b[0] - ctr[0]) * v, z = ctr[2] + (a[2] - ctr[2]) * u + (b[2] - ctr[2]) * v; if (u + v > 0.999) { const w = u / (u + v); return [x, a[1] + (b[1] - a[1]) * (1 - w), z]; } if (u + v < 0.001) return ctr; return jy([x, 0, z]); };
      const T = (p0: V3, p1: V3, p2: V3) => { t.road.soft = true; t.road.quad(p0, p1, p2, p0, UP, [wuv(p0), wuv(p1), wuv(p2), wuv(p0)], tone); t.road.soft = false; };
      for (let i = 0; i < N; i++) for (let j = 0; i + j < N; j++) { const u0 = i / N, v0 = j / N, e = 1 / N; T(P(u0, v0), P(u0 + e, v0), P(u0, v0 + e)); if (i + j < N - 1) T(P(u0 + e, v0), P(u0 + e, v0 + e), P(u0, v0 + e)); } }
    // corner pavements: between consecutive kerb points that both carry a pavement (fillet arcs point AWAY from the centre: outward = towards C)
    for (let k = 0; k < ring.length; k++) { const A = ring[k], B = ring[(k + 1) % ring.length]; if (A.w <= 0 || B.w <= 0) continue;
      const out = (q: BP): V3 => { const l = Math.hypot(q.ox, q.oz) || 1; return [(q.ox / l) * q.w, 0, (q.oz / l) * q.w]; };
      const oa = out(A), ob = out(B); const a0: V3 = [A.p[0], A.p[1] + CURB, A.p[2]], b0: V3 = [B.p[0], B.p[1] + CURB, B.p[2]]; const a1: V3 = [A.p[0] + oa[0], A.p[1] + CURB, A.p[2] + oa[2]], b1: V3 = [B.p[0] + ob[0], B.p[1] + CURB, B.p[2] + ob[2]];
      const mx = (a0[0] + b0[0] + a1[0] + b1[0]) * 0.25, mz = (a0[2] + b0[2] + a1[2] + b1[2]) * 0.25;
      if (inJunctionFan((a0[0] + b0[0]) * 0.5, (a0[2] + b0[2]) * 0.5, g) || inJunctionFan(mx, mz, g) || inJunctionFan(a1[0], a1[2], g) || inJunctionFan(b1[0], b1[2], g) || onGroundRoad(mx, mz, 0.12) || onGroundRoad(a1[0], a1[2], 0.08) || onGroundRoad(b1[0], b1[2], 0.08)) continue;
      const u3 = (q: V3): [number, number] => [q[0] / 3, q[2] / 3]; t.walk.quad(a0, a1, b1, b0, UP, [u3(a0), u3(a1), u3(b1), u3(b0)]);
      const dx = b0[0] - a0[0], dz = b0[2] - a0[2]; const L = Math.hypot(dx, dz) || 1; const inN: V3 = [-(oa[0] + ob[0]), 0, -(oa[2] + ob[2])];
      t.curb.quad([A.p[0], A.p[1] - 0.02, A.p[2]], a0, b0, [B.p[0], B.p[1] - 0.02, B.p[2]], inN, [[0, 0], [0, 0.05], [L / 3, 0.05], [L / 3, 0]]);
      if (!env.lite) t.curb.quad([a1[0], A.p[1] - SKIRT, a1[2]], a1, b1, [b1[0], B.p[1] - SKIRT, b1[2]], [-inN[0], 0, -inN[2]], [[0, 0], [0, 0.2], [L / 3, 0.2], [L / 3, 0]]); }
    // crosswalks + stop bars (deduplicated & pulled cleanly outside intersection polygon so Y-junctions never stack/overlap)
    const placedCW: { x: number; z: number; r: number }[] = (JGEO as any).__placedCW ?? ((JGEO as any).__placedCW = []);
    for (const E of ends) { const r = E.r, a = E.a; if (r.kind === 'highway' || r.kind === 'drive') continue; const sE = a.s + a.dir * a.cut; const at = (d: number) => sE + a.dir * d; const half = r.w / 2;
      const inSide = a.dir > 0 ? -1 : 1;
      const span = (d0: number, d1: number, l0: number, l1: number, col: [number, number, number]) => { const s0 = Math.max(0, Math.min(at(d0), at(d1))), s1 = Math.min(r.length, Math.max(at(d0), at(d1))); if (s1 - s0 < 0.25) return; strip(MK, r, s0, s1, Math.min(l0, l1), Math.max(l0, l1), LIFT + MARK, roadUV, col); };
      const cwClear = (dMid: number, rad: number) => {
        const sm = at(dMid); if (sm < 1.5 || sm > r.length - 1.5) return null;
        const fm = frameAt(r, sm);
        // Must not land inside ANY other junction's polygon fan
        if (inJunctionFan(fm.x, fm.z, g)) return null;
        for (const sd of [-0.75, 0.75]) { const px = fm.x + fm.nx * half * sd, pz = fm.z + fm.nz * half * sd; if (inJunctionFan(px, pz, g)) return null; }
        // Must not overlap any previously placed crosswalk (prevents Y-junction / close-junction stacking)
        for (const prev of placedCW) { if (Math.hypot(fm.x - prev.x, fm.z - prev.z) < rad + prev.r + 1.2) return null; }
        return fm;
      };
      if (sigJ.has(g.j.id)) {
        const cwR = Math.max(2.6, half * 0.82);
        const fm = cwClear(2.5, cwR);
        if (fm) {
          placedCW.push({ x: fm.x, z: fm.z, r: cwR });
          for (let l = -half + 0.55; l < half - 0.45; l += 1.2) span(1.1, 3.9, l, l + 0.56, WHITE);
          const sf = at(4.75); if (sf > 0.5 && sf < r.length - 0.5) { const fS = frameAt(r, sf); if (!inJunctionFan(fS.x, fS.z, g)) span(4.5, 4.95, 0, inSide * (half - 0.25), WHITE); }
        }
      } else if (n >= 3) {
        const sf = at(1.0); if (sf > 0.5 && sf < r.length - 0.5) { const fS = frameAt(r, sf); if (!inJunctionFan(fS.x, fS.z, g)) span(0.7, 1.15, 0, inSide * (half - 0.25), WHITE); }
      } }
  }
  const roadMeshes: THREE.Mesh[] = [];
  for (const t of tiles.values()) { const mk = (g: GB, m: THREE.Material, name?: string) => { if (g.empty) return; const me = addMesh(g.build(), m); me.userData.keep = true; if (name) me.name = name; roadMeshes.push(me); return me; };
    mk(t.road, streetM, roadMeshes.some((m) => m.name === 'roads') ? 'road-tile' : 'roads'); mk(t.mark, markM, 'road-marks'); mk(t.walk, walkM, 'pavement'); mk(t.curb, curbM, 'kerb'); mk(t.under, concreteM, 'deck-under'); mk(t.rail, concreteM, 'deck-rail'); mk(t.verge, vergeM, 'verges'); }
  // bridges / elevated decks: underside, side fascias and parapets (unchanged)
  for (const r of ROADS) { if (!r.deck.some((d) => d === DECK_BRIDGE || d === DECK_ELEVATED)) continue; const P = r.pts, n = P.length; const half = r.w / 2;
    for (let i = 0; i < n - 1; i++) { const deck = Math.max(r.deck[i], r.deck[i + 1]); if (deck !== DECK_BRIDGE && deck !== DECK_ELEVATED) continue; const fa = frameAt(r, r.cum[i]), fb = frameAt(r, r.cum[i + 1]); const t = tileOf((fa.x + fb.x) / 2, (fa.z + fb.z) / 2);
      const at = (f: typeof fa, lat: number, dy: number) => ptAt(f, lat, dy); const W = half + r.walk + 0.4, T = deck === DECK_ELEVATED ? 1.3 : 1.0;
      t.under.quad(at(fa, -W, LIFT - T), at(fa, W, LIFT - T), at(fb, W, LIFT - T), at(fb, -W, LIFT - T), [0, -1, 0], [[0, 0], [1, 0], [1, 1], [0, 1]]);
      for (const sd of [-1, 1]) { const w = sd * W; t.under.quad(at(fa, w, LIFT - T), at(fa, w, LIFT + CURB), at(fb, w, LIFT + CURB), at(fb, w, LIFT - T), [fa.nx * sd, 0, fa.nz * sd], [[0, 0], [0, 1], [1, 1], [1, 0]]);
        const w2 = sd * (W + 0.4); t.rail.quad(at(fa, w, LIFT), at(fa, w, LIFT + 1.05), at(fb, w, LIFT + 1.05), at(fb, w, LIFT), [-fa.nx * sd, 0, -fa.nz * sd], [[0, 0], [0, 1], [1, 1], [1, 0]]);
        t.rail.quad(at(fa, w, LIFT + 1.05), at(fa, w2, LIFT + 1.05), at(fb, w2, LIFT + 1.05), at(fb, w, LIFT + 1.05), UP, [[0, 0], [1, 0], [1, 1], [0, 1]]);
        t.rail.quad(at(fa, w2, LIFT - T), at(fa, w2, LIFT + 1.05), at(fb, w2, LIFT + 1.05), at(fb, w2, LIFT - T), [fa.nx * sd, 0, fa.nz * sd], [[0, 0], [0, 1], [1, 1], [1, 0]]); } } }
  for (const t of tiles.values()) { for (const [g, m] of [[t.under, concreteM], [t.rail, concreteM]] as const) { if (g.empty) continue; const me = addMesh(g.build(), m); me.userData.keep = true; roadMeshes.push(me); g.p = []; g.n = []; g.u = []; g.i = []; } }
  // Bridge architectural finish: steel coping rails along parapets + concrete piers into water on every DECK_BRIDGE span
  {
    const pierParts: THREE.BufferGeometry[] = [];
    const railParts: THREE.BufferGeometry[] = [];
    for (const r of ROADS) {
      if (!r.deck.some((d) => d === DECK_BRIDGE)) continue;
      if (r.name === 'Fort Price Causeway' || r.smallBridge) continue; // Fort Price & small bridges already have custom piers
      const half = r.w / 2, W = half + r.walk + 0.4;
      let nextPierS = 18;
      for (let i = 0; i < r.pts.length - 1; i++) {
        if (Math.max(r.deck[i], r.deck[i + 1]) !== DECK_BRIDGE) continue;
        const sa = r.cum[i], sb = r.cum[i + 1], len = sb - sa;
        if (len < 0.5) continue;
        const fm = frameAt(r, (sa + sb) * 0.5);
        const hSeg = Math.atan2(r.pts[i + 1].x - r.pts[i].x, r.pts[i + 1].z - r.pts[i].z);
        for (const sd of [-1, 1]) {
          const rx = fm.x + fm.nx * sd * (W + 0.2), rz = fm.z + fm.nz * sd * (W + 0.2);
          const rg = new THREE.BoxGeometry(0.18, 0.14, len + 0.1);
          rg.rotateY(hSeg); rg.translate(rx, fm.y + LIFT + 1.14, rz); railParts.push(rg);
        }
        if (sa >= nextPierS) {
          const ty = terrainY(fm.x, fm.z);
          const inCenterChannel = riverNear(fm.x, fm.z).d < 15;
          if (ty < fm.y - 2.0 && !inCenterChannel) {
            const botY = Math.min(ty, WATER_Y) - 6;
            const topY = fm.y + LIFT - 0.9;
            const h = topY - botY;
            if (h > 1.5) {
              for (const sd of [-1, 1]) {
                const px = fm.x + fm.nx * sd * (half * 0.72), pz = fm.z + fm.nz * sd * (half * 0.72);
                const pg = new THREE.CylinderGeometry(0.75, 0.95, h, 8);
                pg.translate(px, botY + h * 0.5, pz); pierParts.push(pg);
              }
              const cap = new THREE.BoxGeometry(half * 1.85, 0.85, 1.9);
              cap.rotateY(hSeg); cap.translate(fm.x, topY - 0.35, fm.z); pierParts.push(cap);
            }
            nextPierS = sa + 32;
          }
        }
      }
    }
    const emitB = (list: THREE.BufferGeometry[], m: THREE.Material, sh: boolean, nm: string) => { if (!list.length) return; const g = mergeGeometries(list.map((x) => x.index ? x.toNonIndexed() : x), false); for (const x of list) x.dispose(); if (g) { const me = addMesh(g, m, sh); me.name = nm; me.userData.keep = true; } };
    emitB(pierParts, concreteM, true, 'bridge-piers');
    emitB(railParts, bridgeTrimM, false, 'bridge-coping-rails');
  }

  // ---- Small scenic river bridges (stone-arch, timber, steel-truss): architectural piers/arches/trusses/lanterns + side-rail colliders
  {
    const timberM = track(new THREE.MeshStandardMaterial({ color: '#6b4b32', roughness: 0.88, metalness: 0.04 }));
    const trussM = track(new THREE.MeshStandardMaterial({ color: '#334652', roughness: 0.45, metalness: 0.65 }));
    const lanternGlowM = track(new THREE.MeshBasicMaterial({ color: new THREE.Color(2.0, 1.55, 0.85), toneMapped: false }));
    const stoneParts: THREE.BufferGeometry[] = [];
    const timberParts: THREE.BufferGeometry[] = [];
    const trussParts: THREE.BufferGeometry[] = [];
    const glowParts: THREE.BufferGeometry[] = [];
    const addBox = (list: THREE.BufferGeometry[], w: number, h: number, d: number, x: number, y: number, z: number, ry = 0, rx = 0, rz = 0) => {
      const g = new THREE.BoxGeometry(w, h, d);
      if (rx || ry || rz) { const e = new THREE.Euler(rx, ry, rz, 'YXZ'); g.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(e)); }
      g.translate(x, y, z); list.push(g);
    };
    for (const r of ROADS) {
      if (!r.smallBridge) continue;
      const style = r.smallBridge;
      const n = r.pts.length;
      const half = r.w / 2;
      const W = half + r.walk + 0.4;
      let i0 = -1, i1 = -1;
      for (let i = 0; i < n; i++) if (r.deck[i] === DECK_BRIDGE) { if (i0 < 0) i0 = i; i1 = i; }
      if (i0 < 0 || i1 <= i0) continue;
      const sStart = r.cum[Math.max(0, i0 - 1)], sEnd = r.cum[Math.min(n - 1, i1 + 1)];
      const spanLen = Math.max(10, sEnd - sStart);
      const segN = Math.max(2, Math.ceil(spanLen / 10));
      for (let k = 0; k < segN; k++) {
        const sa = sStart + (spanLen * k) / segN, sb = sStart + (spanLen * (k + 1)) / segN;
        const fm = frameAt(r, (sa + sb) * 0.5);
        const hSeg = Math.atan2(fm.nz, -fm.nx);
        for (const sd of [-1, 1]) {
          const rx = fm.x + fm.nx * sd * (W + 0.35), rz = fm.z + fm.nz * sd * (W + 0.35);
          colliders.push({ kind: 'obb', x: rx, z: rz, hx: 0.45, hz: (sb - sa) * 0.52, h: hSeg, id: 'bridge-rail-' + r.id, layer: 'ground', minY: fm.y - 1.2, maxY: fm.y + 1.5 });
        }
      }
      for (const sAb of [sStart + 0.5, sEnd - 0.5]) {
        const f = frameAt(r, sAb);
        const yaw = Math.atan2(f.nx, f.nz);
        const list = style === 'timber' ? timberParts : stoneParts;
        addBox(list, W * 2 + 1.6, 5.4, 3.2, f.x, f.y - 2.6, f.z, yaw);
        for (const sd of [-1, 1]) {
          const px = f.x + f.nx * sd * (W + 0.25), pz = f.z + f.nz * sd * (W + 0.25);
          addBox(list, 0.72, 2.35, 0.72, px, f.y + 1.15, pz, yaw);
          addBox(glowParts, 0.42, 0.45, 0.42, px, f.y + 2.48, pz, yaw);
        }
      }
      const bays = Math.max(4, Math.round(spanLen / 5.5));
      for (let b = 0; b <= bays; b++) {
        const t = b / bays;
        const f = frameAt(r, sStart + spanLen * t);
        const yaw = Math.atan2(f.nx, f.nz);
        if (style === 'stone-arch') {
          const archDrop = Math.sin(t * Math.PI) * 2.1;
          for (const sd of [-1, 1]) {
            const px = f.x + f.nx * sd * (W + 0.2), pz = f.z + f.nz * sd * (W + 0.2);
            addBox(stoneParts, 0.52, 1.35, 0.52, px, f.y + 0.65, pz, yaw);
            if (b > 0 && b < bays) {
              const ribH = Math.max(0.8, 3.2 - archDrop);
              addBox(stoneParts, 0.9, ribH, 1.1, px, f.y - 0.8 - ribH * 0.5, pz, yaw);
            }
          }
          // Side piers near the banks only, leaving the central ~50% of the span wide open for boats & swimmers
          if ((b === Math.max(1, Math.floor(bays * 0.22)) || b === Math.min(bays - 1, Math.ceil(bays * 0.78))) && bays >= 4) {
            const botY = Math.min(terrainY(f.x, f.z), WATER_Y) - 4;
            const pierH = Math.max(4, (f.y - 0.8) - botY);
            for (const lat of [-W * 0.72, W * 0.72]) {
              addBox(stoneParts, 1.4, pierH, 1.6, f.x + f.nx * lat, botY + pierH * 0.5, f.z + f.nz * lat, yaw);
            }
            addBox(stoneParts, W * 2 + 0.6, 0.9, 1.8, f.x, f.y - 1.1, f.z, yaw);
          }
        } else if (style === 'timber') {
          // Bankside timber bents only (wide open central navigable channel)
          if ((b === Math.max(1, Math.floor(bays * 0.22)) || b === Math.min(bays - 1, Math.ceil(bays * 0.78))) && bays >= 4) {
            const botY = Math.min(terrainY(f.x, f.z), WATER_Y) - 4;
            const pierH = Math.max(4, (f.y - 0.8) - botY);
            for (const lat of [-W * 0.74, W * 0.74]) {
              addBox(timberParts, 0.52, pierH, 0.52, f.x + f.nx * lat, botY + pierH * 0.5, f.z + f.nz * lat, yaw);
            }
            addBox(timberParts, W * 2 + 0.4, 0.55, 0.65, f.x, f.y - 0.95, f.z, yaw);
          }
          for (const sd of [-1, 1]) {
            const px = f.x + f.nx * sd * (W + 0.18), pz = f.z + f.nz * sd * (W + 0.18);
            addBox(timberParts, 0.24, 1.38, 0.24, px, f.y + 0.68, pz, yaw);
          }
        } else {
          for (const sd of [-1, 1]) {
            const px = f.x + f.nx * sd * (W + 0.22), pz = f.z + f.nz * sd * (W + 0.22);
            addBox(trussParts, 0.26, 3.2, 0.26, px, f.y + 1.55, pz, yaw);
          }
          if (b < bays) {
            const fNext = frameAt(r, sStart + spanLen * ((b + 1) / bays));
            const mx = (f.x + fNext.x) * 0.5, my = (f.y + fNext.y) * 0.5, mz = (f.z + fNext.z) * 0.5;
            const segL = Math.hypot(fNext.x - f.x, fNext.z - f.z);
            for (const sd of [-1, 1]) {
              const rx = mx + f.nx * sd * (W + 0.22), rz = mz + f.nz * sd * (W + 0.22);
              addBox(trussParts, 0.28, 0.26, segL + 0.15, rx, my + 3.1, rz, yaw);
              addBox(trussParts, 0.18, 0.2, Math.hypot(segL, 2.8), rx, my + 1.65, rz, yaw, (b % 2 === 0 ? 1 : -1) * Math.atan2(2.8, segL));
            }
          }
        }
      }
    }
    const emitMerged = (parts: THREE.BufferGeometry[], mat: THREE.Material, cast: boolean, name: string) => {
      if (!parts.length) return;
      const merged = mergeGeometries(parts, false);
      parts.forEach((g) => g.dispose());
      if (!merged) return;
      const m = addMesh(merged, mat); m.castShadow = cast; m.receiveShadow = true; m.name = name; m.userData.keep = true;
    };
    emitMerged(stoneParts, stoneM, true, 'small-bridges-stone');
    emitMerged(timberParts, timberM, true, 'small-bridges-timber');
    emitMerged(trussParts, trussM, true, 'small-bridges-truss');
    emitMerged(glowParts, lanternGlowM, false, 'small-bridges-lanterns');
  }

  // ---- Meadow River natural bank scenery (instanced reeds, river boulders, and bankside trees — 4 draw calls total)
  {
    const rbRng = rng(15401);
    const docks = getMarinaDocks();
    const nearDock = (x: number, z: number, pad: number) => docks.some((d) => Math.hypot(x - d.landX, z - d.landZ) < pad || Math.hypot(x - d.x, z - d.z) < pad);
    const rockMat = track(new THREE.MeshStandardMaterial({ color: '#7a776f', roughness: 0.92, metalness: 0.04 }));
    const reedMat = track(new THREE.MeshStandardMaterial({ color: '#4f7a3a', roughness: 0.86, metalness: 0.02 }));
    const trunkMat = track(new THREE.MeshStandardMaterial({ color: '#5c4632', roughness: 0.9, metalness: 0.02 }));
    const leafMat = track(new THREE.MeshStandardMaterial({ color: '#4c803b', roughness: 0.82, metalness: 0.02 }));

    const rockGeo = track(new THREE.DodecahedronGeometry(1, 0));
    const reedGeo = track(new THREE.ConeGeometry(0.18, 1.55, 5));
    reedGeo.translate(0, 0.72, 0);
    const trunkGeo = track(new THREE.CylinderGeometry(0.18, 0.34, 3.6, 6));
    trunkGeo.translate(0, 1.8, 0);
    const leafGeo = track(new THREE.DodecahedronGeometry(2.3, 1));
    leafGeo.translate(0, 4.4, 0);

    const rocks: { x: number; y: number; z: number; sx: number; sy: number; sz: number; ry: number }[] = [];
    const reeds: { x: number; y: number; z: number; sx: number; sy: number; sz: number; ry: number }[] = [];
    const trees: { x: number; y: number; z: number; sc: number; ry: number }[] = [];

    const nPts = RIVER_PTS.length;
    for (let i = 3; i < nPts - 3; i += 2) {
      const a = RIVER_PTS[i - 1], b = RIVER_PTS[i + 1], p = RIVER_PTS[i];
      if (coastDist(p.x, p.z) < 8) continue;
      const dx = b.x - a.x, dz = b.z - a.z, L = Math.hypot(dx, dz) || 1;
      const nx = -dz / L, nz = dx / L;
      const s = i / (nPts - 1);
      const h = RIVER.half(s);
      for (const sd of [-1, 1]) {
        // Reeds cluster right along the wet bank edge
        if (rbRng() < 0.78) {
          const dist = h + 1.5 + rbRng() * 5.5;
          const bx = p.x + nx * sd * dist, bz = p.z + nz * sd * dist;
          const by = terrainY(bx, bz);
          if (by >= WATER_Y - 0.25 && by <= WATER_Y + 0.95 && roadClear(bx, bz) > 6 && !nearDock(bx, bz, 22)) {
            const clump = 2 + Math.floor(rbRng() * 3);
            for (let c = 0; c < clump; c++) {
              const rx = bx + (rbRng() - 0.5) * 2.4, rz = bz + (rbRng() - 0.5) * 2.4;
              const ry0 = terrainY(rx, rz);
              if (ry0 < WATER_Y - 0.35 || ry0 > WATER_Y + 1.1) continue;
              reeds.push({ x: rx, y: ry0 - 0.05, z: rz, sx: 0.8 + rbRng() * 0.7, sy: 0.75 + rbRng() * 0.75, sz: 0.8 + rbRng() * 0.7, ry: rbRng() * Math.PI * 2 });
            }
          }
        }
        // River boulders along bank
        if (rbRng() < 0.52) {
          const dist = h + 2.5 + rbRng() * 8.5;
          const bx = p.x + nx * sd * dist, bz = p.z + nz * sd * dist;
          const by = terrainY(bx, bz);
          if (by >= WATER_Y - 0.15 && by <= WATER_Y + 2.6 && roadClear(bx, bz) > 7 && !nearDock(bx, bz, 24)) {
            const sc = 0.55 + rbRng() * 1.15;
            rocks.push({ x: bx, y: by + sc * 0.25, z: bz, sx: sc * (0.9 + rbRng() * 0.5), sy: sc * (0.55 + rbRng() * 0.35), sz: sc * (0.9 + rbRng() * 0.5), ry: rbRng() * Math.PI * 2 });
          }
        }
        // Riverbank willow/alder trees set back on dry sloped banks
        if (i % 4 === 1 && rbRng() < 0.62) {
          const dist = h + 11 + rbRng() * 10;
          const bx = p.x + nx * sd * dist, bz = p.z + nz * sd * dist;
          const by = terrainY(bx, bz);
          if (by >= WATER_Y + 0.7 && by <= WATER_Y + 6.5 && roadClear(bx, bz) > 13 && !nearDock(bx, bz, 28)) {
            trees.push({ x: bx, y: by - 0.15, z: bz, sc: 0.85 + rbRng() * 0.55, ry: rbRng() * Math.PI * 2 });
          }
        }
      }
    }

    const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), P = new THREE.Vector3(), S = new THREE.Vector3(), AY = new THREE.Vector3(0, 1, 0);
    const emitInst = (geo: THREE.BufferGeometry, mat: THREE.Material, items: { x: number; y: number; z: number; sx: number; sy: number; sz: number; ry: number }[], cast: boolean, name: string) => {
      if (!items.length) return;
      const im = new THREE.InstancedMesh(geo, mat, items.length);
      items.forEach((it, idx) => { M.compose(P.set(it.x, it.y, it.z), Q.setFromAxisAngle(AY, it.ry), S.set(it.sx, it.sy, it.sz)); im.setMatrixAt(idx, M); });
      im.count = items.length; im.castShadow = cast; im.receiveShadow = true; im.name = name; im.userData.keep = true; statics.add(im);
    };
    emitInst(rockGeo, rockMat, rocks, false, 'river-bank-rocks');
    emitInst(reedGeo, reedMat, reeds, false, 'river-bank-reeds');
    emitInst(trunkGeo, trunkMat, trees.map((t) => ({ x: t.x, y: t.y, z: t.z, sx: t.sc, sy: t.sc, sz: t.sc, ry: t.ry })), true, 'river-bank-trunks');
    emitInst(leafGeo, leafMat, trees.map((t) => ({ x: t.x, y: t.y, z: t.z, sx: t.sc, sy: t.sc * 0.88, sz: t.sc, ry: t.ry })), true, 'river-bank-canopy');
  }

  // ---- pillars under the expressway + viaducts
  { const pil = expresswayPillars(); const cg = new THREE.CylinderGeometry(1.0, 1.15, 1, 10); const bg = new THREE.BoxGeometry(12, 1.1, 2.4); track(cg); track(bg);
    const ic = new THREE.InstancedMesh(cg, concreteM, Math.max(1, pil.length)), ib = new THREE.InstancedMesh(bg, concreteM, Math.max(1, pil.length)); const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), AY = new THREE.Vector3(0, 1, 0);
    pil.forEach((p, i) => { const g = p.ground; const deck = g + p.lift; const h = deck - 1.3 - g + 0.6; M.compose(new THREE.Vector3(p.x, g - 0.3 + h / 2, p.z), Q.identity(), new THREE.Vector3(1, h, 1)); ic.setMatrixAt(i, M); M.compose(new THREE.Vector3(p.x, deck - 1.2, p.z), Q.setFromAxisAngle(AY, p.heading + Math.PI / 2), new THREE.Vector3(1, 1, 1)); ib.setMatrixAt(i, M); });
    ic.count = ib.count = pil.length; ic.castShadow = ib.castShadow = true; statics.add(ic, ib); }


  // AYE-157: retaining walls + guardrails where the ground drops away beside a ground-level road
  { const wallM = track(new THREE.MeshStandardMaterial({ color: '#9a948a', roughness: 0.92 })); const railM = track(new THREE.MeshStandardMaterial({ color: '#c5c8cc', roughness: 0.45, metalness: 0.55 }));
    const wg = new GB(); const rg = new GB();
    for (const r of ROADS) {
      const edge = r.w / 2 + r.walk;
      for (let i = 0; i < r.pts.length - 1; i++) {
        if (r.deck[i] !== DECK_NONE || r.deck[i + 1] !== DECK_NONE) continue;
        const a = r.pts[i], b = r.pts[i + 1]; const L = Math.hypot(b.x - a.x, b.z - a.z) || 1; const nx = -(b.z - a.z) / L, nz = (b.x - a.x) / L;
        for (const sd of [-1, 1]) {
          let drop = 0;
          for (const t of [0, 0.5, 1]) {
            const x = a.x + (b.x - a.x) * t, z = a.z + (b.z - a.z) * t; const y = r.ys[i] + (r.ys[i + 1] - r.ys[i]) * t;
            for (let d = 1.5; d <= 6; d += 1.5) { const ty = terrainY(x + nx * sd * (edge + d), z + nz * sd * (edge + d)); drop = Math.max(drop, y - ty); }
          }
          if (drop < 2.5) continue;
          const y0 = r.ys[i], y1 = r.ys[i + 1]; const lat = sd * (edge + 0.15);
          const p = (pt: { x: number; z: number }, y: number): V3 => [pt.x + nx * lat, y, pt.z + nz * lat];
          const bot0 = y0 - Math.min(drop + 0.4, 8), bot1 = y1 - Math.min(drop + 0.4, 8);
          wg.quad(p(a, bot0), p(a, y0 + 0.15), p(b, y1 + 0.15), p(b, bot1), [nx * sd, 0, nz * sd], [[0, 0], [0, 1], [1, 1], [1, 0]]);
          rg.quad(p(a, y0 + 0.85), p(a, y0 + 1.05), p(b, y1 + 1.05), p(b, y1 + 0.85), [nx * sd, 0, nz * sd], [[0, 0], [0, 1], [1, 1], [1, 0]]);
        }
      }
    }
    if (!wg.empty) { const m = addMesh(wg.build(), wallM); m.castShadow = true; m.receiveShadow = true; }
    if (!rg.empty) addMesh(rg.build(), railM);
  }

  // ---- tunnel lining, lights, portals (every tunnel span of every road)
  { const tileC = document.createElement('canvas'); tileC.width = 256; tileC.height = 256; const tx = tileC.getContext('2d')!;
    tx.fillStyle = '#b7b1a6'; tx.fillRect(0, 0, 256, 256);
    for (let yy = 0; yy < 256; yy += 32) for (let xx = 0; xx < 256; xx += 64) { const ox = (yy / 32) % 2 ? 32 : 0; tx.fillStyle = ((xx + yy) % 96 === 0) ? '#c4beb3' : '#aea89d'; tx.fillRect(xx + ox + 2, yy + 2, 60, 28); tx.strokeStyle = '#8d877c'; tx.strokeRect(xx + ox + 2, yy + 2, 60, 28); }
    const tileT = new THREE.CanvasTexture(tileC); tileT.colorSpace = THREE.SRGBColorSpace; tileT.wrapS = tileT.wrapT = THREE.RepeatWrapping; track(tileT);
    const mat = track(new THREE.MeshStandardMaterial({ map: tileT, color: '#e6dfd3', vertexColors: true, emissive: '#b9ad98', emissiveMap: tileT, emissiveIntensity: 0.85, roughness: 0.82, side: THREE.DoubleSide })); const g = new GB(); const H = 6.4; const lampPos: THREE.Vector3[] = []; const lampYaw: number[] = [];
    const shell = new GB(); const facade = new GB(); const trim = new GB();
    for (const t of TUNNEL_SPANS) {
      const r = t.r, P = r.pts, n = P.length, W = t.W;
      const N = P.map((_, i) => { const a = P[Math.max(0, i - 1)], b = P[Math.min(n - 1, i + 1)]; const L = Math.hypot(b.x - a.x, b.z - a.z) || 1; return [-(b.z - a.z) / L, (b.x - a.x) / L] as [number, number]; });
      const at = (i: number, lat: number, dy: number): V3 => [P[i].x + N[i][0] * lat, r.ys[i] + dy, P[i].z + N[i][1] * lat];
      for (let i = t.a; i < t.b; i++) {
        const tone = (q: V3): [number, number, number] => {
          const h = tunnelHit(q[0], q[2]);
          const d = h ? Math.max(0, h.inside) : 0;
          // bright near each mouth, fading toward the deep bore
          const v = 0.08 + 0.92 * Math.exp(-d / 48);
          return [v, v * 0.98, v * 0.94];
        };
        const u0 = r.cum[i] / 4, u1 = r.cum[i + 1] / 4;
        for (const sd of [-1, 1]) {
          g.quad(at(i, sd * W, -1.6), at(i, sd * W, H), at(i + 1, sd * W, H), at(i + 1, sd * W, -1.6), [-N[i][0] * sd, 0, -N[i][1] * sd], [[u0, -0.4], [u0, H / 4], [u1, H / 4], [u1, -0.4]], tone);
          shell.quad(at(i, sd * (W + 0.8), -3), at(i, sd * (W + 0.8), H + 0.8), at(i + 1, sd * (W + 0.8), H + 0.8), at(i + 1, sd * (W + 0.8), -3), [N[i][0] * sd, 0, N[i][1] * sd], [[0, 0], [0, 1], [1, 1], [1, 0]]);
        }
        g.quad(at(i, -W, H), at(i, W, H), at(i + 1, W, H), at(i + 1, -W, H), [0, -1, 0], [[u0, 0], [u0, W / 2], [u1, W / 2], [u1, 0]], tone);
        shell.quad(at(i, -W - 0.8, H + 0.8), at(i, W + 0.8, H + 0.8), at(i + 1, W + 0.8, H + 0.8), at(i + 1, -W - 0.8, H + 0.8), UP, [[0, 0], [1, 0], [1, 1], [0, 1]]);
        // structural ribs keep the interior readable as a deep lined bore
        if ((i - t.a) % 3 === 0) {
          const a = roadPoint(r, r.cum[i]);
          for (const sd of [-1, 1]) {
            const rib = (k: number, dy: number) => at(k, sd * (W - 0.12), dy);
            g.quad(rib(i, 0), rib(i, H), [rib(i, H)[0] + a.tx * 0.45, rib(i, H)[1], rib(i, H)[2] + a.tz * 0.45], [rib(i, 0)[0] + a.tx * 0.45, rib(i, 0)[1], rib(i, 0)[2] + a.tz * 0.45], [-N[i][0] * sd, 0, -N[i][1] * sd], [[0, 0], [0, 1.6], [0.12, 1.6], [0.12, 0]], (q) => { const c = tone(q); return [c[0] * 0.72, c[1] * 0.72, c[2] * 0.72]; });
          }
        }
        if (i % 2 === 0) for (const sx of [-3.2, 3.2]) {
          const pnt = at(i, sx, H - 0.08); const a = roadPoint(r, r.cum[i]);
          lampPos.push(new THREE.Vector3(pnt[0], pnt[1] - 0.06, pnt[2]));
          lampYaw.push(Math.atan2(a.tx, a.tz));
        }
      }

      for (const end of [0, 1]) {
        const k = end === 0 ? t.a : t.b;
        const q = roadPoint(r, r.cum[k]);
        const dir = end === 0 ? 1 : -1;
        const pi = end === 0 ? t.a : t.b - 1;
        const pa = P[pi], pb = P[pi + 1], pl = Math.hypot(pb.x - pa.x, pb.z - pa.z) || 1;
        const tx = (pb.x - pa.x) / pl, tz = (pb.z - pa.z) / pl;
        const ix = tx * dir, iz = tz * dir;
        const nx = -tz, nz = tx;
        const pt = (lat: number, inward: number, dy: number): V3 => [q.x + nx * lat + ix * inward, q.y + dy, q.z + nz * lat + iz * inward];
        // a thick wall between two plan points, each with its own bottom and top
        const wall = (b: GB, l0: number, d0: number, l1: number, d1: number, bot0: number, top0: number, bot1: number, top1: number, thick: number) => {
          const A = pt(l0, d0, 0), B = pt(l1, d1, 0);
          const dx = B[0] - A[0], dz = B[2] - A[2], L = Math.hypot(dx, dz) || 1;
          const ox = -dz / L, oz = dx / L;
          const v = (C: V3, side: number, y: number): V3 => [C[0] + ox * side * thick / 2, q.y + y, C[2] + oz * side * thick / 2];
          for (const side of [-1, 1]) {
            b.quad(v(A, side, bot0), v(A, side, top0), v(B, side, top1), v(B, side, bot1), [ox * side, 0, oz * side],
              [[0, bot0 / 3], [0, top0 / 3], [L / 3, top1 / 3], [L / 3, bot1 / 3]]);
          }
          b.quad(v(A, -1, top0), v(A, 1, top0), v(B, 1, top1), v(B, -1, top1), UP, [[0, 0], [0, thick / 3], [L / 3, thick / 3], [L / 3, 0]]);
          b.quad(v(A, -1, bot0), v(A, 1, bot0), v(A, 1, top0), v(A, -1, top0), [-dx / L, 0, -dz / L], [[0, bot0 / 3], [thick / 3, bot0 / 3], [thick / 3, top0 / 3], [0, top0 / 3]]);
          b.quad(v(B, -1, bot1), v(B, 1, bot1), v(B, 1, top1), v(B, -1, top1), [dx / L, 0, dz / L], [[0, bot1 / 3], [thick / 3, bot1 / 3], [thick / 3, top1 / 3], [0, top1 / 3]]);
        };
        const bottomAt = (lat: number) => { const c = pt(lat, -1, 0); return Math.min(-2.5, terrainY(c[0], c[2]) - q.y - 1.5); };
        // headwall across the top
        wall(facade, -W, 0, W, 0, H, 8.9, H, 8.9, 2.4);
        wall(trim, -W - 2, 0, W + 2, 0, 8.9, 9.35, 8.9, 9.35, 2.9);
        for (const sd of [-1, 1]) {
          // main piers
          wall(trim, sd * W, 0, sd * (W + 2), 0, bottomAt(sd * W), 8.9, bottomAt(sd * (W + 2)), 8.9, 2.8);
          // broad retaining headwalls stepping down into the hillside
          const lats = [W + 2, W + 5, W + 8, W + 11];
          const tops = [8.9, 7.2, 5.0, 2.8];
          for (let j = 0; j < lats.length - 1; j++) {
            const a = sd * lats[j], b = sd * lats[j + 1];
            wall(facade, a, 0.2, b, 0.2, bottomAt(a), tops[j], bottomAt(b), tops[j + 1], 2.0);
            wall(trim, a, 0.2, b, 0.2, tops[j], tops[j] + 0.3, tops[j + 1], tops[j + 1] + 0.3, 2.3);
          }
          // splayed wing walls along the approach
          const wing: [number, number, number][] = [[W, -0.6, 6.8], [W + 1.2, -5, 4.6], [W + 3.2, -9, 2.6], [W + 5.8, -12, 0.8]];
          for (let j = 0; j < wing.length - 1; j++) {
            const [l0, d0, h0] = wing[j], [l1, d1, h1] = wing[j + 1];
            const ra = roadPoint(r, r.cum[k] + dir * d0), rb = roadPoint(r, r.cum[k] + dir * d1);
            const ya = ra.y - q.y, yb = rb.y - q.y;
            // walls are centred; shift their centre outward by half the thickness so the carriageway stays clear
            wall(facade, sd * (l0 + 0.45), d0, sd * (l1 + 0.45), d1, ya - 2.5, ya + h0, yb - 2.5, yb + h1, 0.9);
            wall(trim, sd * (l0 + 0.45), d0, sd * (l1 + 0.45), d1, ya + h0, ya + h0 + 0.25, ya + h1, ya + h1 + 0.25, 1.15);
          }
        }
      }
    }
    // the lining carries its own warm light, strongest near the entrances, so the tiled bore reads from the approach
    mat.onBeforeCompile = (sh) => {
      sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n#if defined( USE_COLOR ) || defined( USE_COLOR_ALPHA )\ntotalEmissiveRadiance *= vColor.rgb;\n#endif');
    };
    mat.customProgramCacheKey = () => 'tunnel-lining-1';
    if (!g.empty) { const m = addMesh(g.build(), mat); m.name = 'tunnel-lining'; }
    const shellM = track(new THREE.MeshStandardMaterial({ color: '#8e8980', roughness: 0.92, side: THREE.DoubleSide }));
    if (!shell.empty) { const m = addMesh(shell.build(), shellM); m.name = 'tunnel-shell'; m.castShadow = true; }
    const panelC = document.createElement('canvas'); panelC.width = 256; panelC.height = 256;
    const pc = panelC.getContext('2d')!;
    pc.fillStyle = '#d2cbbf'; pc.fillRect(0, 0, 256, 256);
    for (let y = 0; y < 256; y += 4) for (let x = 0; x < 256; x += 4) {
      const noise = ((x * 73 + y * 151 + x * y * 7) % 17) / 17;
      pc.fillStyle = noise > 0.5 ? 'rgba(255,255,255,0.08)' : 'rgba(60,52,42,0.06)'; pc.fillRect(x, y, 4, 4);
    }
    pc.fillStyle = 'rgba(85,78,68,0.32)'; pc.fillRect(0, 0, 256, 3); pc.fillRect(0, 128, 256, 2); pc.fillRect(0, 0, 3, 256);
    const panelT = new THREE.CanvasTexture(panelC); panelT.colorSpace = THREE.SRGBColorSpace; panelT.wrapS = panelT.wrapT = THREE.RepeatWrapping; track(panelT);
    const facadeM = track(new THREE.MeshStandardMaterial({ map: panelT, color: '#e4ddd1', emissive: '#6f675b', emissiveMap: panelT, emissiveIntensity: 0.65, roughness: 0.86, side: THREE.DoubleSide }));
    const trimM = track(new THREE.MeshStandardMaterial({ color: '#e0d8ca', emissive: '#514b42', roughness: 0.78, side: THREE.DoubleSide }));
    if (!facade.empty) { const m = addMesh(facade.build(), facadeM); m.name = 'tunnel-portals'; m.castShadow = true; }
    if (!trim.empty) { const m = addMesh(trim.build(), trimM); m.name = 'tunnel-portal-trim'; m.castShadow = true; }
    const lampM = track(new THREE.MeshBasicMaterial({ color: new THREE.Color(2.2, 1.9, 1.3), toneMapped: false })); const lg = new THREE.BoxGeometry(0.65, 0.14, 2.2); track(lg);
    const lim = new THREE.InstancedMesh(lg, lampM, Math.max(1, lampPos.length)); const M = new THREE.Matrix4(); const LQ = new THREE.Quaternion(), LS = new THREE.Vector3(1, 1, 1), AY2 = new THREE.Vector3(0, 1, 0);
    lampPos.forEach((p, i) => { LQ.setFromAxisAngle(AY2, lampYaw[i] ?? 0); M.compose(p, LQ, LS); lim.setMatrixAt(i, M); }); lim.count = lampPos.length; lim.name = 'tunnel-lights'; statics.add(lim);
  }

  // ---- Crown suspension bridge (Billionaire Island strait): towers, main cables, suspenders, anchorages
  { const B = CROWN_BRIDGE; const deckAt = (z: number) => { const r = ROADS.find((q) => q.name === 'Crown Bridge'); if (!r) return WATER_Y + B.deck; const s = Math.abs(z - r.pts[0].z); return roadPoint(r, s).y; };
    const deck = deckAt((B.z0 + B.z1) / 2) + 0.07; const th = B.towerH; const half = 7 + 0.4 + 1.4;
    const mk = (g: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number) => { g.translate(x, y, z); const me = addMesh(g, m); me.castShadow = true; return me; };
    for (const tz of B.towers) { for (const sx of [-1, 1]) mk(new THREE.BoxGeometry(1.9, th + 18, 2.4), steelM, B.x + sx * half, deck - 15 + (th + 18) / 2, tz);
      for (const f of [0.55, 0.92]) mk(new THREE.BoxGeometry(half * 2, 1.6, 1.8), steelM, B.x, deck + th * f, tz);
      for (const sx of [-1, 1]) mk(new THREE.BoxGeometry(3, 1.2, 3), goldM, B.x + sx * half, deck + th + 3.5, tz); }
    for (const z of [B.z0 + 2, B.z1 - 2]) mk(new THREE.BoxGeometry(18, 8, 8), concreteM, B.x, deckAt(z) - 2, z);
    const ct = deck + th + 3; const t0 = B.towers[0], t1 = B.towers[1];
    for (const sx of [-1, 1]) { const pts: THREE.Vector3[] = [];
      for (let k = 0; k <= 12; k++) { const z = B.z0 - 4 + (t0 - (B.z0 - 4)) * (k / 12); pts.push(new THREE.Vector3(B.x + sx * half, deck + 1 + (ct - deck - 1) * Math.pow(k / 12, 1.6), z)); }
      for (let k = 1; k <= 24; k++) { const f = k / 24; const z = t0 + (t1 - t0) * f; pts.push(new THREE.Vector3(B.x + sx * half, deck + 4 + (ct - deck - 4) * Math.pow(Math.abs(f * 2 - 1), 2), z)); }
      for (let k = 1; k <= 12; k++) { const z = t1 + (B.z1 + 4 - t1) * (k / 12); pts.push(new THREE.Vector3(B.x + sx * half, deck + 1 + (ct - deck - 1) * Math.pow(1 - k / 12, 1.6), z)); }
      const curve = new THREE.CatmullRomCurve3(pts); const tube = new THREE.TubeGeometry(curve, 160, 0.38, 6, false); const tm = new THREE.Mesh(tube, steelM); tm.castShadow = true; statics.add(tm); track(tube);
      const hg = new THREE.CylinderGeometry(0.08, 0.08, 1, 5); track(hg); const sus: { y0: number; y1: number; z: number }[] = []; const cp = curve.getSpacedPoints(400);
      for (let z = B.z0 - 6; z > B.z1 + 6; z -= 8) { if (B.towers.some((tz) => Math.abs(tz - z) < 2.5)) continue; let best = cp[0], bd = 1e9; for (const p of cp) { const d = Math.abs(p.z - z); if (d < bd) { bd = d; best = p; } } const y0 = deckAt(z) + 1; if (best.y - y0 > 0.5) sus.push({ y0, y1: best.y, z }); }
      const im = new THREE.InstancedMesh(hg, steelM, Math.max(1, sus.length)); const M = new THREE.Matrix4(); sus.forEach((s, i) => { M.compose(new THREE.Vector3(B.x + sx * half, (s.y0 + s.y1) / 2, s.z), new THREE.Quaternion(), new THREE.Vector3(1, s.y1 - s.y0, 1)); im.setMatrixAt(i, M); }); im.count = sus.length; statics.add(im); } }

  // ---- parks: pond + ring path in every park area
  { const pm = track(new THREE.MeshStandardMaterial({ color: '#2f86a8', roughness: 0.05, metalness: 0.1, transparent: true, opacity: 0.9 }));
    for (const a of AREAS) { if (a.kind !== 'park') continue; let cx = 0, cz = 0; for (const p of a.poly) { cx += p.x; cz += p.z; } cx /= a.poly.length; cz /= a.poly.length; const R = 16;
      const pg = new THREE.CircleGeometry(R, 40); pg.rotateX(-Math.PI / 2); pg.translate(cx, terrainY(cx, cz) - 0.3, cz); addMesh(pg, pm, false);
      const g = new GB(); for (let k = 0; k < 48; k++) { const t0 = (k / 48) * Math.PI * 2, t1 = ((k + 1) / 48) * Math.PI * 2; const p = (t: number, r: number): V3 => [cx + Math.cos(t) * r, terrainY(cx + Math.cos(t) * r, cz + Math.sin(t) * r) + 0.1, cz + Math.sin(t) * r]; g.quad(p(t0, R + 5), p(t0, R + 8), p(t1, R + 8), p(t1, R + 5), UP, [[0, 0], [1, 0], [1, 1], [0, 1]]); }
      addMesh(g.build(), walkM); } }

  // ---- airport: two runways (centre-line dashes, threshold bars) + apron
  { const g = new GB(); const dashes: THREE.Vector3[] = [];
    for (const rw of RUNWAYS) { const x0 = rw.x - rw.w / 2, x1 = rw.x + rw.w / 2; for (let z = rw.z0; z > rw.z1; z -= 10) { const z1 = Math.max(rw.z1, z - 10); const y0 = terrainY(rw.x, z) + 0.12, y1 = terrainY(rw.x, z1) + 0.12; g.quad([x0, y0, z], [x1, y0, z], [x1, y1, z1], [x0, y1, z1], UP, [[0, z / 9], [1, z / 9], [1, z1 / 9], [0, z1 / 9]]); }
      for (let z = rw.z0 - 20; z > rw.z1 + 20; z -= 28) dashes.push(new THREE.Vector3(rw.x, terrainY(rw.x, z) + 0.17, z)); }
    addMesh(g.build(), roadM); const ap = new THREE.PlaneGeometry(APRON.w, APRON.d).rotateX(-Math.PI / 2).translate(APRON.x, terrainY(APRON.x, APRON.z) + 0.13, APRON.z); worldUV(ap, 6); addMesh(ap, asphaltM);
    const dg = new THREE.BoxGeometry(0.8, 0.02, 12); track(dg); const im = new THREE.InstancedMesh(dg, paintM, Math.max(1, dashes.length)); const M = new THREE.Matrix4(); dashes.forEach((p, i) => { M.makeTranslation(p.x, p.y, p.z); im.setMatrixAt(i, M); }); im.count = dashes.length; statics.add(im); }

  // ---- summit: plaza + observation tower
  { const sy = SUMMIT_Y(); const pg = new THREE.CircleGeometry(15, 40); pg.rotateX(-Math.PI / 2); pg.translate(SUMMIT.x, sy + 0.12, SUMMIT.z); worldUV(pg, 3); addMesh(pg, walkM);
    const tw = new THREE.Group(); tw.position.set(SUMMIT.x, sy, SUMMIT.z); statics.add(tw);
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 3.4, 62, 16), concreteM); shaft.position.y = 31; shaft.castShadow = true; tw.add(shaft);
    const glassM = track(new THREE.MeshStandardMaterial({ color: '#7fd7ff', metalness: 0.3, roughness: 0.08, transparent: true, opacity: 0.55, emissive: '#1b5f8c', emissiveIntensity: 0.4 }));
    const deckM = new THREE.Mesh(new THREE.CylinderGeometry(9.5, 7, 3.5, 24), concreteM); deckM.position.y = 62; deckM.castShadow = true; tw.add(deckM);
    const ring = new THREE.Mesh(new THREE.CylinderGeometry(9.1, 9.1, 3.4, 24, 1, true), glassM); ring.position.y = 65.6; tw.add(ring);
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(7.6, 9.6, 1, 24), goldM); cap.position.y = 67.6; tw.add(cap);
    const spire = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.8, 28, 8), steelM); spire.position.y = 82; tw.add(spire);
    const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.7, 12, 8), track(new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 0.4, 0.4), toneMapped: false }))); beacon.position.y = 96.5; tw.add(beacon);
    for (const m of [shaft, deckM, ring, cap, spire, beacon]) track(m.geometry);
    colliders.push({ kind: 'circle', x: SUMMIT.x, z: SUMMIT.z, r: 3.8, id: 'tower', minY: sy - 2, maxY: sy + 98 }); }

  // ---- dealership aprons: pad, gold ring, neon sign
  const dealerDisplay: City['dealerDisplay'] = [];
  for (const d of DEALERS) {
    const [, fd] = FOOT['corner-shop-block'] ?? [20, 20]; const out = (fd * d.scale) / 2 + 9; const dx = Math.sin(d.rotY) * out, dz = Math.cos(d.rotY) * out; const cx = d.x + dx, cz = d.z + dz;
    const y = terrainY(cx, cz); const pad = new THREE.PlaneGeometry(24, 12, 8, 6); pad.rotateX(-Math.PI / 2); pad.rotateY(d.rotY); pad.translate(cx, 0, cz);
    { const pa = pad.attributes.position as THREE.BufferAttribute; for (let vi = 0; vi < pa.count; vi++) pa.setY(vi, terrainY(pa.getX(vi), pa.getZ(vi)) + 0.07); pa.needsUpdate = true; pad.computeVertexNormals(); } /* t1201u: forecourt pad conforms to the sloped terrain (never floats waist-high) */
    worldUV(pad, 4); addMesh(pad, asphaltM);
    const rg = new THREE.RingGeometry(5.6, 6.2, 48); rg.rotateX(-Math.PI / 2); rg.translate(cx, 0, cz); { const ra = rg.attributes.position as THREE.BufferAttribute; for (let vi = 0; vi < ra.count; vi++) ra.setY(vi, terrainY(ra.getX(vi), ra.getZ(vi)) + 0.1); ra.needsUpdate = true; } const rm = track(new THREE.MeshBasicMaterial({ color: new THREE.Color(2.4, 1.7, 0.4), toneMapped: false, transparent: true, opacity: 0.85 })); const rme = new THREE.Mesh(rg, rm); rme.renderOrder = 3; statics.add(rme); track(rg);
    const c = document.createElement('canvas'); c.width = 768; c.height = 120; const x = c.getContext('2d')!; x.fillStyle = '#120a24'; x.fillRect(0, 0, 768, 120); x.strokeStyle = '#B07BFF'; x.lineWidth = 6; x.strokeRect(6, 6, 756, 108); x.fillStyle = '#FFD23F'; x.font = '900 54px Arial, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(d.name.toUpperCase(), 384, 48); x.fillStyle = '#E6DCFF'; x.font = '700 26px Arial, sans-serif'; x.fillText('DEALERSHIP', 384, 96);
    const tt = new THREE.CanvasTexture(c); tt.colorSpace = THREE.SRGBColorSpace; tt.anisotropy = 4; track(tt); const sm2 = track(new THREE.MeshStandardMaterial({ map: tt, emissiveMap: tt, emissive: '#ffffff', emissiveIntensity: 0.95 }));
    const sgm = new THREE.PlaneGeometry(14, 14 * 120 / 768); const me = new THREE.Mesh(sgm, sm2); const sx = d.x + Math.sin(d.rotY) * ((fd * d.scale) / 2 + 0.2), sz = d.z + Math.cos(d.rotY) * ((fd * d.scale) / 2 + 0.2); me.position.set(sx, terrainY(d.x, d.z) + 7.5, sz); me.rotation.y = d.rotY; statics.add(me); track(sgm);
    dealerDisplay.push({ x: cx, y, z: cz, r: 9, id: d.id });
  }

  // ================================================================= gates: an arch on every road where it enters a district
  const gateGroup = new THREE.Group(); scene.add(gateGroup);
  const IDS = [...new Set(GATES.map((g) => g.district))] as DistrictId[];
  const ffU: Record<string, { t: { value: number }; a: { value: number }; c: { value: THREE.Color } }> = {};
  const signTex: Record<string, { c: HTMLCanvasElement; t: THREE.CanvasTexture; draw: (open: boolean) => void }> = {};
  const open: Record<string, boolean> = {}; const boomK: Record<string, number> = {}; const booms: Record<string, THREE.Object3D[]> = {}; const fences: Record<string, THREE.Group> = {};
  const colliderSets: Record<string, Collider[]> = {}; const ffMeshes: Record<string, THREE.Mesh> = {};
  for (const id of ['suburban', 'downtown', 'hills', 'island', 'elite'] as DistrictId[]) {
    const d = DISTRICT_BY_ID[id]; open[id] = true; boomK[id] = 1; booms[id] = []; /* t1159u: Open World unlocked to all wealths */
    const col = new THREE.Color(d.color); ffU[id] = { t: { value: 0 }, a: { value: open[id] ? 0 : 1 }, c: { value: col } };
    const c = document.createElement('canvas'); c.width = 1024; c.height = 160; const texS = new THREE.CanvasTexture(c); texS.colorSpace = THREE.SRGBColorSpace; texS.anisotropy = 4; track(texS);
    const draw = (o: boolean) => { const x = c.getContext('2d')!; x.fillStyle = '#120a24'; x.fillRect(0, 0, 1024, 160); x.strokeStyle = o ? '#4CD07D' : d.color; x.lineWidth = 8; x.strokeRect(8, 8, 1008, 144);
      x.fillStyle = '#FFD23F'; x.font = '900 60px Montserrat, Arial, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(d.name.toUpperCase(), 512, 58);
      x.fillStyle = '#7CF0A6'; x.font = '700 32px Inter, Arial, sans-serif'; x.fillText('WELCOME  \u2022  OPEN WORLD', 512, 120); texS.needsUpdate = true; };
    draw(open[id]); signTex[id] = { c, t: texS, draw };
    const signM = track(new THREE.MeshStandardMaterial({ map: texS, emissiveMap: texS, emissive: '#ffffff', emissiveIntensity: 0.9, roughness: 0.5, side: THREE.DoubleSide }));
    const archGroups: THREE.Group[] = [];
    const allDG = GATES.filter((q) => q.district === id); const primaryDG: typeof allDG = []; /* t1183u: zero district welcome arches or district signs */
    for (const g of primaryDG) { const grp = new THREE.Group(); /* t1159u: ONLY 1 clean district-name welcome gate per district */ archGroups.push(grp); grp.position.set(g.x, g.y + 0.07, g.z); grp.rotation.y = g.heading; gateGroup.add(grp); const half = g.half;
      for (const sx of [-1, 1]) { const px = sx * (half + 1.2);
        const pil = new THREE.Mesh(new THREE.BoxGeometry(1.6, 7.5, 1.6).translate(px, 3.75, 0), stoneM); pil.castShadow = pil.receiveShadow = true; grp.add(pil); track(pil.geometry);
        const cap = new THREE.Mesh(new THREE.BoxGeometry(2, 0.4, 2).translate(px, 7.7, 0), goldM); cap.castShadow = true; grp.add(cap); track(cap.geometry);
        const wx = g.x + Math.cos(g.heading) * px, wz = g.z - Math.sin(g.heading) * px; colliders.push({ kind: 'circle', x: wx, z: wz, r: 0.95, id: 'pillar', layer: 'all', maxY: g.y + 9.8 }); }
      const beam = new THREE.Mesh(new THREE.BoxGeometry(half * 2 + 4, 1.6, 0.5).translate(0, 8.6, 0), stoneM); beam.castShadow = true; grp.add(beam); track(beam.geometry);
      for (const side of [1, -1]) { const sg = new THREE.PlaneGeometry(half * 2 + 3, (half * 2 + 3) * 160 / 1024); const sme = new THREE.Mesh(sg, signM); sme.position.set(0, 8.6, side * 0.27); if (side < 0) sme.rotation.y = Math.PI; grp.add(sme); track(sg); }
      (grp as any).userData.gate = g; }
    // draw-call cut: every arch of this district becomes one mesh per material (stone, gold, sign)
    { gateGroup.updateMatrixWorld(true); const by = new Map<THREE.Material, { geos: THREE.BufferGeometry[]; cast: boolean }>();
      for (const grp of archGroups) { for (const m of grp.children as THREE.Mesh[]) { const g2 = m.geometry.clone().applyMatrix4(m.matrixWorld); const e = by.get(m.material as THREE.Material) ?? { geos: [], cast: m.castShadow }; e.geos.push(g2); by.set(m.material as THREE.Material, e); } gateGroup.remove(grp); }
      for (const [mat, e] of by) { const mg = mergeGeometries(e.geos, false); e.geos.forEach((q) => q.dispose()); if (!mg) continue; track(mg); const me = new THREE.Mesh(mg, mat); me.castShadow = e.cast; me.receiveShadow = true; me.name = `gate-arches:${id}`; gateGroup.add(me); } }
    // neon force field along the whole border (land and sea): a ribbon over every wall + gate segment
    const segs = wallSegments(id); const gts = GATES.filter((q) => q.district === id);
    const fg = new THREE.BufferGeometry(); const pos: number[] = [], uv: number[] = [], idx: number[] = []; const H = 26; let acc = 0;
    const strip = (ax: number, az: number, bx: number, bz: number) => { const ya = Math.max(WATER_Y, terrainY(ax, az)) - 4, yb = Math.max(WATER_Y, terrainY(bx, bz)) - 4; const L = Math.hypot(bx - ax, bz - az); const v = pos.length / 3;
      pos.push(ax, ya, az, bx, yb, bz, bx, yb + H, bz, ax, ya + H, az); uv.push(acc / 400, 0, (acc + L) / 400, 0, (acc + L) / 400, 1, acc / 400, 1); idx.push(v, v + 1, v + 2, v, v + 2, v + 3); acc += L; };
    for (const s of segs) strip(s.a.x, s.a.z, s.b.x, s.b.z);
    for (const g of gts) { const cx = Math.cos(g.heading), cz = -Math.sin(g.heading); strip(g.x - cx * (g.half + 2), g.z - cz * (g.half + 2), g.x + cx * (g.half + 2), g.z + cz * (g.half + 2)); }
    fg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); fg.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); fg.setIndex(idx); fg.computeBoundingSphere(); track(fg);
    const U = ffU[id]; const ffM = new THREE.ShaderMaterial({ uniforms: { t: U.t, a: U.a, col: U.c }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false,
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: 'uniform float t; uniform float a; uniform vec3 col; varying vec2 vUv; void main(){ float x = vUv.x * 400.0; float y = vUv.y; float scan = 0.55 + 0.45 * sin((y * 18.0 - t * 2.4) * 3.14159); float hex = smoothstep(0.97, 1.0, abs(sin(x * 1.7))) * 0.6; float fade = pow(smoothstep(1.0, 0.0, y), 2.0) * smoothstep(0.0, 0.05, y); vec3 c = mix(col, vec3(0.13, 0.9, 1.0), y * 0.4); gl_FragColor = vec4(c * (scan * 0.35 + hex), (0.10 + 0.22 * scan + hex * 0.3) * fade * a); }' });
    track(ffM); const ff = new THREE.Mesh(fg, ffM); ff.renderOrder = 5; ff.visible = !open[id]; ff.frustumCulled = true; scene.add(ff); ffMeshes[id] = ff;
    colliderSets[id] = [...gateColliders(id), ...wallColliders(id)];
    if (!open[id]) colliders.push(...colliderSets[id]);
  }
  void IDS;
  // celebration ring + light
  const ringM = track(new THREE.MeshBasicMaterial({ color: new THREE.Color(2.2, 1.6, 0.4), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }));
  const ringG = new THREE.RingGeometry(0.85, 1, 64); ringG.rotateX(-Math.PI / 2); track(ringG); const ring = new THREE.Mesh(ringG, ringM); scene.add(ring);
  const pulse = new THREE.PointLight(new THREE.Color('#ffd27a'), 0, 80, 1.6); scene.add(pulse); let celebrate = -1;
  const boomHolders: THREE.Group[] = []; let boomT = 0;
  const lamps: City['lamps'] = []; let lastCam: { x: number; z: number } | null = null;

  const api: City = {
    colliders, lamps, dealerDisplay, lampGlow: null, walkMaps: { map: walkM.map, normalMap: walkM.normalMap },
    setNight(k: number, wetK = 0) { const w = Math.max(wetK, k * 0.85); const rm = w > 0.06 ? wetRoughTex : dryRoughTex; for (const m of [asphaltM, streetM, roadM]) { if (m.roughnessMap !== rm) m.roughnessMap = rm; m.roughness = Math.max(0.34, 0.94 - 0.5 * w); m.metalness = 0.12 * w; m.envMapIntensity = 0.04 + 0.7 * w; m.normalScale?.set(0.3 + 0.18 * w, 0.3 + 0.18 * w); /* t1201u: smooth dark-satin wet sheen, no white sparkle */ m.color.setRGB(0.90 - 0.44 * w - 0.08 * k, 0.91 - 0.42 * w - 0.07 * k, 0.94 - 0.34 * w - 0.05 * k); } },
    update(dt, t, cam) {
      if (cam) { lastCam = { x: cam.x, z: cam.z }; streamTerrain(cam.x, cam.z); boomT -= dt; if (boomT <= 0) { boomT = 0.4; for (const h of boomHolders) { const a = h.userData.at; h.visible = Math.hypot(a.x - cam.x, a.z - cam.z) < 260; } } }
      for (const id of Object.keys(ffU)) { const U = ffU[id]; U.t.value = t; if (open[id] && U.a.value > 0) U.a.value = Math.max(0, U.a.value - dt * 0.7); ffMeshes[id].visible = U.a.value > 0.001;
        const target = open[id] ? 1 : 0; if (boomK[id] !== target) { boomK[id] += Math.sign(target - boomK[id]) * Math.min(Math.abs(target - boomK[id]), dt * 0.8); const k = THREE.MathUtils.smootherstep(boomK[id], 0, 1); for (const a of booms[id]) a.rotation.z = k * Math.PI * 0.47; } }
      if (celebrate >= 0) { celebrate += dt; const c = celebrate / 2.4; ring.scale.setScalar(1 + c * 60); ringM.opacity = Math.max(0, 1 - c) * 0.9; pulse.intensity = Math.max(0, 1 - c) * 400; if (c >= 1) { celebrate = -1; ringM.opacity = 0; pulse.intensity = 0; } }
    },
    isOpen: (id) => id === 'starter' || !!open[id],
    setDistrictOpen(id, o, animate) {
      if (!(id in open) || open[id] === o) return; open[id] = o; signTex[id].draw(o);
      for (let i = colliders.length - 1; i >= 0; i--) if (colliders[i].id === `gate:${id}`) colliders.splice(i, 1);
      if (!o) colliders.push(...colliderSets[id]);
      if (fences[id]) fences[id].visible = !o;
      if (!animate) { boomK[id] = o ? 1 : 0; for (const a of booms[id]) a.rotation.z = (o ? 1 : 0) * Math.PI * 0.47; ffU[id].a.value = o ? 0 : 1; ffMeshes[id].visible = !o; }
    },
    celebrate(id) { const gs = GATES.filter((g) => g.district === id); if (!gs.length) return; const ref = lastCam ?? { x: gs[0].x, z: gs[0].z }; let g = gs[0], bd = 1e18; for (const q of gs) { const d = Math.hypot(q.x - ref.x, q.z - ref.z); if (d < bd) { bd = d; g = q; } }
      ring.position.set(g.x, g.y + 0.3, g.z); pulse.position.set(g.x, g.y + 6, g.z); celebrate = 0; },
    tickWater: (t: number) => tickWater(t), setWaterSun: (d, c) => oceanSetSun(d, c), oceanMesh: oceanMeshRef, setWaterPlanar: (tex, mat, mix) => oceanSetPlanar(tex, mat, mix),
    terrainStats() { const lod: [number, number, number] = [0, 0, 0]; let n = 0; for (const c of chunks) if (c.mesh) { n++; lod[c.lod]++; } return { chunks: n, lod, built: tStats.built, ms: Math.round(tStats.ms) }; },
    setTerrainDetail(near) { nearDetail = Math.max(0, Math.min(2, near)); },
    setRoadWetness(wet) {
      const w = Math.max(0, Math.min(1, wet));
      // t1201u: keep wet roads/pads >= 0.24 roughness with softer reflections (smooth dark satin, not noisy white glare)
      asphaltM.roughness = Math.max(0.34, 0.82 - w * 0.44);
      streetM.roughness = Math.max(0.34, 0.78 - w * 0.4);
      roadM.roughness = Math.max(0.34, 0.86 - w * 0.46);
      asphaltM.envMapIntensity = 1.0 + w * 0.4;
      streetM.envMapIntensity = 1.0 + w * 0.4;
      roadM.envMapIntensity = 1.0 + w * 0.35;
      for (const m of [asphaltM, streetM, roadM]) m.normalScale?.set(0.3 + 0.18 * w, 0.3 + 0.18 * w);
      asphaltM.roughnessMap = w > 0.35 ? wetRoughTex : dryRoughTex;
      streetM.roughnessMap = w > 0.35 ? wetRoughTex : dryRoughTex;
    },
    async attachModels() {
      const gate = await env.loadModel('level-crossing-gate'); const fence = await env.loadModel('roundpole-fence');
      for (const id of [] as DistrictId[]) for (const g of GATES.filter((q) => q.district === id)) { /* t1159u: no blocking boom barriers */ const holder = new THREE.Group(); holder.userData.at = { x: g.x, z: g.z }; holder.visible = false; gateGroup.add(holder); boomHolders.push(holder); for (const sx of [-1, 1]) { const m = gate.clone(true); const cx = Math.cos(g.heading), cz = -Math.sin(g.heading); const off = g.half + 0.2;
        m.position.set(g.x + cx * sx * off, g.y + 0.07 + CURB, g.z + cz * sx * off); m.rotation.y = g.heading + (sx < 0 ? 0 : Math.PI); m.traverse((q: any) => { if (q.isMesh) { q.castShadow = true; q.receiveShadow = true; } }); holder.add(m);
        const arm = m.getObjectByName('barrier_arm'); if (arm) { booms[id].push(arm); arm.rotation.z = boomK[id] * Math.PI * 0.47; } } }
      fence.updateMatrixWorld(true); const parts: { mesh: THREE.Mesh; local: THREE.Matrix4 }[] = []; fence.traverse((x: any) => { if (x.isMesh) parts.push({ mesh: x, local: x.matrixWorld.clone() }); });
      for (const id of Object.keys(open) as DistrictId[]) { const grp = new THREE.Group(); fences[id] = grp; grp.visible = !open[id]; scene.add(grp);
        const pos: [number, number, number][] = [];
        for (const s of wallSegments(id)) { const L = Math.hypot(s.b.x - s.a.x, s.b.z - s.a.z); const h = Math.atan2(s.b.x - s.a.x, s.b.z - s.a.z) + Math.PI / 2; for (let u = 2; u < L; u += 4.07) { const x = s.a.x + ((s.b.x - s.a.x) * u) / L, z = s.a.z + ((s.b.z - s.a.z) * u) / L; if (terrainY(x, z) < WATER_Y + 0.2) continue; pos.push([x, z, h]); } }
        const M = new THREE.Matrix4(), M2 = new THREE.Matrix4(), Q = new THREE.Quaternion(), P = new THREE.Vector3(), S = new THREE.Vector3(1, 1, 1), AY = new THREE.Vector3(0, 1, 0);
        for (const part of parts) { const im = new THREE.InstancedMesh(part.mesh.geometry, part.mesh.material as THREE.Material, Math.max(1, pos.length)); pos.forEach(([x, z, h], i) => { M.compose(P.set(x, terrainY(x, z), z), Q.setFromAxisAngle(AY, h), S); M2.multiplyMatrices(M, part.local); im.setMatrixAt(i, M2); }); im.count = pos.length; im.computeBoundingSphere(); im.castShadow = false; grp.add(im); } }
    },
  };
  return api;
}
const money = (n: number) => n >= 1e12 ? `$${n / 1e12}T` : n >= 1e9 ? `$${n / 1e9}B` : n >= 1e6 ? `$${n / 1e6}M` : n >= 1e3 ? `$${n / 1e3}K` : `$${n}`;
void DECK_NONE; void WALK;