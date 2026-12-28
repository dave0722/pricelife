/**
 * Graphics upgrade pass (Open World + Road to Riches): procedural canvas noise textures (albedo micro-variation,
 * normal/bump, roughness) applied on top of the existing PBR maps, plus a pooled soft billboard dust system.
 * Textures are 256x256, tileable, generated once and shared; anisotropy capped at 4 for mobile.
 */
import * as THREE from 'three';

type Kind = 'asphalt' | 'ground' | 'wall' | 'foliage';

let cache: { alb: THREE.CanvasTexture; nor: THREE.CanvasTexture; rgh: THREE.CanvasTexture } | null = null;

/** tileable value noise on a periodic lattice */
function lattice(n: number, seed: number): Float32Array {
  const a = new Float32Array(n * n); let s = seed >>> 0 || 1;
  for (let i = 0; i < a.length; i++) { s = (s * 1664525 + 1013904223) >>> 0; a[i] = s / 4294967296; }
  return a;
}
function noiseAt(lat: Float32Array, n: number, x: number, y: number, size: number): number {
  const fx = (x / size) * n, fy = (y / size) * n; const x0 = Math.floor(fx), y0 = Math.floor(fy);
  let tx = fx - x0, ty = fy - y0; tx = tx * tx * (3 - 2 * tx); ty = ty * ty * (3 - 2 * ty);
  const ix0 = ((x0 % n) + n) % n, iy0 = ((y0 % n) + n) % n, ix1 = (ix0 + 1) % n, iy1 = (iy0 + 1) % n;
  const a = lat[iy0 * n + ix0], b = lat[iy0 * n + ix1], c = lat[iy1 * n + ix0], d = lat[iy1 * n + ix1];
  return (a + (b - a) * tx) * (1 - ty) + (c + (d - c) * tx) * ty;
}
function fbm(x: number, y: number, size: number, base: number, oct: number, seed: number): number {
  let v = 0, amp = 0.5, sum = 0, n = base;
  for (let o = 0; o < oct; o++) { v += amp * noiseAt(latticeCache(n, seed + o * 17), n, x, y, size); sum += amp; amp *= 0.5; n *= 2; }
  return v / sum;
}
const latC = new Map<string, Float32Array>();
function latticeCache(n: number, seed: number) { const k = n + ':' + seed; let l = latC.get(k); if (!l) { l = lattice(n, seed); latC.set(k, l); } return l; }

function canvasTex(data: Uint8ClampedArray, size: number, srgb: boolean): THREE.CanvasTexture {
  const c = document.createElement('canvas'); c.width = c.height = size;
  const g = c.getContext('2d')!; const img = g.createImageData(size, size); img.data.set(data); g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true; return t;
}

/** shared procedural detail set: albedo (around 0.5 grey), tangent normal from the height field, roughness variation */
export function detailTextures() {
  if (cache) return cache;
  const S = 256; const h = new Float32Array(S * S); const alb = new Uint8ClampedArray(S * S * 4); const rgh = new Uint8ClampedArray(S * S * 4);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const i = y * S + x;
    const macro = fbm(x, y, S, 4, 3, 11);
    const mid = fbm(x, y, S, 16, 3, 29);
    const grain = fbm(x, y, S, 64, 2, 47);
    // sparse aggregate stones
    const stone = Math.max(0, fbm(x, y, S, 48, 2, 71) - 0.62) * 2.2;
    h[i] = mid * 0.45 + grain * 0.35 + stone * 0.4;
    const a = 0.5 + (macro - 0.5) * 0.34 + (mid - 0.5) * 0.26 + (grain - 0.5) * 0.22 + stone * 0.18;
    const av = Math.round(THREE.MathUtils.clamp(a, 0, 1) * 255);
    alb[i * 4] = av; alb[i * 4 + 1] = av; alb[i * 4 + 2] = av; alb[i * 4 + 3] = 255;
    const rv = Math.round(THREE.MathUtils.clamp(0.55 + (macro - 0.5) * 0.5 + (grain - 0.5) * 0.3 - stone * 0.15, 0, 1) * 255);
    rgh[i * 4] = rgh[i * 4 + 1] = rgh[i * 4 + 2] = rv; rgh[i * 4 + 3] = 255;
  }
  const nor = new Uint8ClampedArray(S * S * 4); const str = 2.2;
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const hl = h[y * S + ((x - 1 + S) % S)], hr = h[y * S + ((x + 1) % S)], hd = h[((y - 1 + S) % S) * S + x], hu = h[((y + 1) % S) * S + x];
    let nx = (hl - hr) * str, ny = (hd - hu) * str, nz = 1; const l = Math.hypot(nx, ny, nz); nx /= l; ny /= l; nz /= l;
    const i = (y * S + x) * 4; nor[i] = Math.round((nx * 0.5 + 0.5) * 255); nor[i + 1] = Math.round((ny * 0.5 + 0.5) * 255); nor[i + 2] = Math.round((nz * 0.5 + 0.5) * 255); nor[i + 3] = 255;
  }
  cache = { alb: canvasTex(alb, S, false), nor: canvasTex(nor, S, false), rgh: canvasTex(rgh, S, false) };
  latC.clear();
  return cache;
}

const VERT_PARS = 'varying vec3 vPlW;\nvarying vec3 vPlN;\n';
const VERT_BODY = `{
  vec4 plP = vec4(transformed, 1.0); vec3 plN = objectNormal;
  #ifdef USE_INSTANCING
    plP = instanceMatrix * plP; plN = mat3(instanceMatrix) * plN;
  #endif
  vPlW = (modelMatrix * plP).xyz; vPlN = normalize(mat3(modelMatrix) * plN);
}\n`;

const FRAG_PARS = `varying vec3 vPlW; varying vec3 vPlN;
uniform sampler2D plAlb; uniform sampler2D plNor; uniform sampler2D plRgh;
vec3 plTri(sampler2D t, vec3 p, vec3 w) { return texture2D(t, p.zy).rgb * w.x + texture2D(t, p.xz).rgb * w.y + texture2D(t, p.xy).rgb * w.z; }
`;

/**
 * Layer procedural detail onto a lit material. Chains any existing onBeforeCompile (e.g. the anti-tiling patch).
 * scale = detail tiles per metre. Road-aligned UVs (vMapUv.x = lateral / 6 m) drive subtle tire tracks on asphalt.
 */
export function applyDetail<T extends THREE.Material>(m: T, kind: Kind, scale = 0.5, amount = 1): T {
  if (typeof document === 'undefined') return m;
  const T3 = detailTextures();
  const prev = m.onBeforeCompile; const prevKey = m.customProgramCacheKey;
  const uni = { plAlb: { value: T3.alb }, plNor: { value: T3.nor }, plRgh: { value: T3.rgh } };
  const k = scale.toFixed(3), amt = amount.toFixed(3);
  m.onBeforeCompile = (sh, r) => {
    prev?.call(m, sh, r);
    Object.assign(sh.uniforms, uni);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\n' + VERT_PARS)
      .replace('#include <project_vertex>', VERT_BODY + '#include <project_vertex>');
    let fs = sh.fragmentShader.replace('#include <common>', '#include <common>\n' + FRAG_PARS);
    let body = '';
    if (kind === 'asphalt') {
      body = `{ vec3 plW = abs(normalize(vPlN)); plW /= (plW.x + plW.y + plW.z);
        float dF = 1.0 - smoothstep(25.0, 140.0, length(vPlW - cameraPosition));
        float dn = plTri(plAlb, vPlW * ${k}, plW).r;
        float wear = texture2D(plAlb, vPlW.xz * ${(scale * 0.06).toFixed(4)} + 0.37).r;
        float mod0 = 1.0 + (dn - 0.5) * ${(0.42 * amount).toFixed(3)} * (0.35 + 0.65 * dF) + (wear - 0.5) * ${(0.3 * amount).toFixed(3)};
        #ifdef USE_MAP
        { // road-aligned UVs: u = lateral metres / 6, v = along-road metres / 6 -> wheel-track polish in each lane
          float lat = vMapUv.x * 6.0; float along = vMapUv.y;
          float tr = exp(-pow((abs(lat) - 1.55) / 0.42, 2.0)) + exp(-pow((abs(lat) - 5.05) / 0.42, 2.0));
          float wob = 0.7 + 0.3 * texture2D(plAlb, vec2(lat * 0.05, along * 0.012)).r;
          mod0 *= 1.0 - clamp(tr, 0.0, 1.0) * 0.13 * wob * ${amt};
          float laneWear = exp(-pow(lat / 2.6, 2.0)); mod0 *= 1.0 - laneWear * 0.035 * ${amt};
        }
        #endif
        diffuseColor.rgb *= mod0; }`;
    } else if (kind === 'ground') {
      body = `{ float dF = 1.0 - smoothstep(30.0, 220.0, length(vPlW - cameraPosition));
        float dn = texture2D(plAlb, vPlW.xz * ${k}).r;
        float patchN = texture2D(plAlb, vPlW.xz * ${(scale * 0.07).toFixed(4)} + 0.21).r;
        float dry = smoothstep(0.55, 0.8, texture2D(plAlb, vPlW.xz * ${(scale * 0.025).toFixed(4)} + 0.63).r);
        diffuseColor.rgb *= 1.0 + (dn - 0.5) * ${(0.5 * amount).toFixed(3)} * (0.3 + 0.7 * dF) + (patchN - 0.5) * ${(0.36 * amount).toFixed(3)};
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.12, 1.04, 0.78), dry * ${(0.35 * amount).toFixed(3)}); }`;
    } else if (kind === 'wall') {
      body = `{ vec3 plW = abs(normalize(vPlN)); plW /= (plW.x + plW.y + plW.z);
        float dF = 1.0 - smoothstep(40.0, 260.0, length(vPlW - cameraPosition));
        float dn = plTri(plAlb, vPlW * ${k}, plW).r;
        float stain = plTri(plAlb, vPlW * ${(scale * 0.12).toFixed(4)} + 0.41, plW).r;
        float streak = plTri(plAlb, vPlW * vec3(${(scale * 0.9).toFixed(3)}, ${(scale * 0.08).toFixed(3)}, ${(scale * 0.9).toFixed(3)}), plW).r;
        diffuseColor.rgb *= 1.0 + (dn - 0.5) * ${(0.26 * amount).toFixed(3)} * (0.3 + 0.7 * dF) + (stain - 0.5) * ${(0.22 * amount).toFixed(3)};
        float low = 1.0 - smoothstep(0.0, 3.0, vPlW.y); // grime near the ground line
        diffuseColor.rgb *= 1.0 - (low * 0.06 + smoothstep(0.58, 0.8, streak) * 0.05) * ${amt}; }`;
    } else {
      body = `{ vec3 plW = abs(normalize(vPlN)); plW /= (plW.x + plW.y + plW.z);
        float dn = plTri(plAlb, vPlW * ${k}, plW).r;
        float clump = plTri(plAlb, vPlW * ${(scale * 0.3).toFixed(4)}, plW).r;
        diffuseColor.rgb *= 1.0 + (dn - 0.5) * ${(0.55 * amount).toFixed(3)} + (clump - 0.5) * ${(0.4 * amount).toFixed(3)};
        // layered canopy shading: undersides / inner leaves darker, sun-facing tops lighter
        float up = clamp(vPlN.y, -1.0, 1.0); diffuseColor.rgb *= 1.0 + up * 0.12 * ${amt} - (1.0 - smoothstep(0.35, 0.7, clump)) * 0.12 * ${amt}; }`;
    }
    fs = fs.replace('#include <map_fragment>', '#include <map_fragment>\n' + body);
    if (kind !== 'foliage') {
      fs = fs.replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        { float pr = texture2D(plRgh, vPlW.xz * ${k}).r; roughnessFactor = clamp(roughnessFactor * (0.86 + 0.28 * pr), 0.06, 1.0); }`);
    }
    fs = fs.replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
      { float nF = 1.0 - smoothstep(20.0, 120.0, length(vPlW - cameraPosition));
        vec3 pn = texture2D(plNor, vPlW.xz * ${k}).xyz * 2.0 - 1.0;
        normal = normalize(normal + vec3(pn.x, pn.y, 0.0) * ${(kind === 'wall' ? 0.18 : kind === 'asphalt' ? 0.22 : 0.3).toFixed(2)} * nF * ${amt}); }`);
    sh.fragmentShader = fs;
  };
  m.customProgramCacheKey = () => (prevKey ? prevKey.call(m) : '') + '|pldetail-' + kind + k + amt;
  m.needsUpdate = true;
  return m;
}

/** soft radial dust sprite texture with a little noise breakup (sun-lit billboards) */
export function softDustTexture(): THREE.CanvasTexture {
  const S = 64; const c = document.createElement('canvas'); c.width = c.height = S; const g = c.getContext('2d')!;
  const img = g.createImageData(S, S);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const dx = (x + 0.5) / S - 0.5, dy = (y + 0.5) / S - 0.5; const r = Math.hypot(dx, dy) * 2;
    let a = Math.max(0, 1 - r); a = a * a * (3 - 2 * a);
    const n = 0.75 + 0.25 * fbm(x, y, S, 4, 3, 5);
    const i = (y * S + x) * 4; img.data[i] = img.data[i + 1] = img.data[i + 2] = 255; img.data[i + 3] = Math.round(a * n * 255);
  }
  g.putImageData(img, 0, 0); latC.clear();
  const t = new THREE.CanvasTexture(c); t.needsUpdate = true; return t;
}

export interface DustPool {
  points: THREE.Points;
  /** emit one puff */ emit(x: number, y: number, z: number, vx: number, vy: number, vz: number, size: number, life: number, r: number, g: number, b: number): void;
  tick(dt: number, driftZ?: number): void;
  dispose(): void;
}
/** pooled soft billboard dust (Points, one draw call, no per-frame allocation) */
export function createDustPool(scene: THREE.Scene, n = 96, name = 'dust'): DustPool {
  const pos = new Float32Array(n * 3), vel = new Float32Array(n * 3), col = new Float32Array(n * 3), life = new Float32Array(n), age = new Float32Array(n), size = new Float32Array(n), alpha = new Float32Array(n);
  for (let i = 0; i < n; i++) pos[i * 3 + 1] = -1e4;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3).setUsage(THREE.DynamicDrawUsage));
  g.setAttribute('aSize', new THREE.BufferAttribute(size, 1).setUsage(THREE.DynamicDrawUsage));
  g.setAttribute('aAlpha', new THREE.BufferAttribute(alpha, 1).setUsage(THREE.DynamicDrawUsage));
  const tex = softDustTexture();
  const m = new THREE.ShaderMaterial({
    uniforms: { map: { value: tex }, uScale: { value: 400 } },
    vertexShader: `attribute float aSize; attribute float aAlpha; attribute vec3 color; uniform float uScale; varying vec3 vC; varying float vA;
      void main(){ vC = color; vA = aAlpha; vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_PointSize = aSize * uScale / max(0.5, -mv.z); gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `uniform sampler2D map; varying vec3 vC; varying float vA;
      void main(){ float a = texture2D(map, gl_PointCoord).a * vA; if (a < 0.01) discard; gl_FragColor = vec4(vC, a);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      }`,
    transparent: true, depthWrite: false,
  });
  const pts = new THREE.Points(g, m); pts.frustumCulled = false; pts.name = name; pts.renderOrder = 4; pts.visible = false; scene.add(pts);
  let head = 0;
  const syncV = new THREE.Vector2();
  const sync = (renderer?: THREE.WebGLRenderer) => { const h = renderer ? renderer.getDrawingBufferSize(syncV).y : (typeof window !== 'undefined' ? window.innerHeight : 800); m.uniforms.uScale.value = h * 0.5; };
  pts.onBeforeRender = (renderer, _s, cam) => { sync(renderer); void cam; };
  return {
    points: pts,
    emit(x, y, z, vx, vy, vz, s, lf, r, gg, b) {
      const i = head; head = (head + 1) % n; const k = i * 3;
      pos[k] = x; pos[k + 1] = y; pos[k + 2] = z; vel[k] = vx; vel[k + 1] = vy; vel[k + 2] = vz;
      col[k] = r; col[k + 1] = gg; col[k + 2] = b; life[i] = lf; age[i] = 0; size[i] = s;
    },
    tick(dt, driftZ = 0) {
      let live = 0;
      for (let i = 0; i < n; i++) {
        if (life[i] <= 0) { alpha[i] = 0; continue; }
        age[i] += dt; const u = age[i] / life[i]; const k = i * 3;
        if (u >= 1) { life[i] = 0; alpha[i] = 0; pos[k + 1] = -1e4; continue; }
        live++;
        pos[k] += vel[k] * dt; pos[k + 1] += vel[k + 1] * dt; pos[k + 2] += (vel[k + 2] + driftZ) * dt;
        vel[k] *= 1 - 1.2 * dt; vel[k + 2] *= 1 - 1.2 * dt;
        size[i] += dt * 1.1;
        alpha[i] = 0.26 * Math.sin(Math.PI * Math.min(1, u * 1.15)) * (1 - u * 0.4);
      }
      pts.visible = live > 0;
      (g.attributes.position as THREE.BufferAttribute).needsUpdate = true; (g.attributes.color as THREE.BufferAttribute).needsUpdate = true;
      (g.attributes.aSize as THREE.BufferAttribute).needsUpdate = true; (g.attributes.aAlpha as THREE.BufferAttribute).needsUpdate = true;
    },
    dispose() { scene.remove(pts); g.dispose(); m.dispose(); tex.dispose(); },
  };
}
