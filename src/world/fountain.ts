/**
 * PRICELIFE WORLD: Meridian Fountain 3D (David t1042u). A landmark three-tier marble fountain in the centre of Meridian Plaza
 * (Elite International). Procedural only (no files, no downloads: CC0-clean by construction). Layout comes from fountainSpec.ts.
 *
 * Cost (high): 4 draw calls by day, 5 at night (+1 light). stone+apron 1 (one merged, vertex-coloured mesh with one procedural
 * marble texture), water 1 (pools, falling sheets and every jet in ONE ShaderMaterial: jets are tubes whose arc is computed
 * in the vertex shader, so there is no per-frame CPU work except 6 uniforms), spray 1 (Points: droplets ride the same arcs,
 * plus mist), uplight cones 1 (additive, night only). Medium / low thin the jets, spray, mist and mesh density.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { FOUNTAIN, PROFILE, SHEETS, POOLS, jetList, type FountainQuality } from './fountainSpec';

export interface FountainStats { quality: FountainQuality; drawCallsDay: number; drawCallsNight: number; triangles: { stone: number; water: number; cones: number }; points: number; jets: number }
export interface Fountain {
  group: THREE.Group;
  /** per frame: world seconds, night 0..1, sun direction (world, towards the sun), camera, drawing-buffer height px */
  update(time: number, nightK: number, sunDir: THREE.Vector3, camera: THREE.PerspectiveCamera, viewH: number): void;
  setQuality(q: FountainQuality): void;
  stats(): FountainStats;
  dispose(): void;
}

// ---------------------------------------------------------------- shaders
const NOISE = /* glsl */ `
float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float vnoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y); }
float ringLights(vec2 p, float rl, float n, float sigma){ float r = length(p); float a = atan(p.y, p.x); float seg = 6.2831853 / n; float da = mod(a + seg * 0.5, seg) - seg * 0.5; float d2 = r * r + rl * rl - 2.0 * r * rl * cos(da); return exp(-d2 / sigma); }
vec3 lampCol(float time){ return mix(vec3(0.35, 0.82, 1.0), vec3(1.0, 0.84, 0.58), 0.35 + 0.35 * sin(time * 0.12)); }
`;
const WATER_VS = /* glsl */ `
uniform float uTime;
attribute float aK; attribute vec4 aP; attribute vec4 aJ0; attribute vec4 aJ1; attribute vec4 aJ2;
varying vec3 vL; varying vec3 vWorld; varying vec3 vN; varying vec4 vP; varying float vK; varying vec2 vJ;
#include <fog_pars_vertex>
void main() {
  vec3 pos = position; vec3 nrm = vec3(0.0, 1.0, 0.0);
  if (aK > 1.5) {
    float t = aP.x; float pulse = 0.9 + 0.1 * sin(uTime * 2.1 + aJ2.x * 6.2832);
    vec2 dir = aJ0.xy; float rng = aJ0.w * pulse; float rr = aJ0.z + rng * t;
    vec3 c = vec3(dir.x * rr, aJ1.x + aJ1.y * pulse * t + 4.0 * aJ1.z * pulse * t * (1.0 - t), dir.y * rr);
    vec3 T = normalize(vec3(dir.x * rng, aJ1.y * pulse + 4.0 * aJ1.z * pulse * (1.0 - 2.0 * t), dir.y * rng) + vec3(0.0001));
    vec3 side = vec3(-dir.y, 0.0, dir.x); vec3 up = normalize(cross(side, T));
    float w = aJ1.w * (1.0 - 0.45 * t) * (0.9 + 0.22 * sin(t * 24.0 - uTime * 7.0 + aJ2.x * 31.0)) * (0.6 + 0.8 * smoothstep(0.0, 0.08, t));
    vec3 off = cos(aP.y) * side + sin(aP.y) * up; pos = c + off * w; nrm = off;
  }
  vL = pos; vN = nrm; vP = aP; vK = aK; vJ = aJ2.xy;
  vec4 wp = modelMatrix * vec4(pos, 1.0); vWorld = wp.xyz;
  vec4 mvPosition = viewMatrix * wp; gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`;
const WATER_FS = /* glsl */ `
uniform float uTime; uniform float uNight; uniform vec3 uSunDir; uniform vec3 uSunCol;
varying vec3 vL; varying vec3 vWorld; varying vec3 vN; varying vec4 vP; varying float vK; varying vec2 vJ;
#include <fog_pars_fragment>
${NOISE}
void main() {
  vec3 V = normalize(cameraPosition - vWorld);
  float day = clamp(uSunDir.y * 1.7 + 0.25, 0.12, 1.0);
  vec3 sky = mix(fogColor, vec3(0.78, 0.9, 1.0), 0.35) * (0.25 + 0.75 * day);
  vec3 lamp = lampCol(uTime); vec3 col; float alpha;
  if (vK < 0.5) {
    vec2 p = vL.xz; float r = length(p); float a = atan(p.y, p.x); float pool = vP.x;
    vec2 g = vec2(0.0);
    g += vec2(0.9, 0.4) * 0.045 * cos(dot(p, vec2(0.9, 0.4)) * 1.9 + uTime * 1.3);
    g += vec2(-0.5, 0.85) * 0.04 * cos(dot(p, vec2(-0.5, 0.85)) * 2.7 - uTime * 1.7);
    #ifndef LOW
    g += vec2(0.2, -0.95) * 0.03 * cos(dot(p, vec2(0.2, -0.95)) * 4.1 + uTime * 2.3);
    g += (vec2(vnoise(p * 1.7 + uTime * 0.35), vnoise(p * 1.7 - uTime * 0.3 + 9.0)) - 0.5) * 0.12;
    #endif
    float foam = 0.0; float rip = 0.0; float lights;
    if (pool < 0.5) { float f0 = exp(-pow((r - 16.2) / 0.9, 2.0)), f1 = exp(-pow((r - 12.9) / 0.8, 2.0)), f2 = exp(-pow((r - 17.1) / 0.7, 2.0)); foam = f0 + f1 * 0.8 + f2 * 0.7; rip = (f0 + f1) * sin(r * 3.4 - uTime * 3.0) + 0.5 * sin(r * 1.2 - uTime * 1.0) * smoothstep(8.0, 17.0, r) * 0.2; lights = ringLights(p, 15.7, 12.0, 6.0); }
    else if (pool < 1.5) { foam = exp(-pow((r - 9.7) / 0.9, 2.0)) + 0.6 * exp(-pow((r - 6.2) / 1.2, 2.0)); rip = foam * sin(r * 3.4 - uTime * 3.0); lights = ringLights(p, 8.9, 8.0, 4.0); }
    else { foam = exp(-pow((r - 3.9) / 0.9, 2.0)) + 0.5 * exp(-pow((r - 2.2) / 1.0, 2.0)); rip = foam * sin(r * 3.4 - uTime * 3.2); lights = ringLights(p, 3.6, 4.0, 2.4); }
    foam *= 0.6 + 0.4 * vnoise(vec2(a * 7.0, uTime * 2.5 + r));
    vec3 n = normalize(vec3(-g.x - rip * 0.07, 1.0, -g.y - rip * 0.07));
    vec3 base = mix(vec3(0.03, 0.27, 0.40), vec3(0.17, 0.62, 0.72), 0.5 + 0.5 * vnoise(p * 0.55 + uTime * 0.04));
    float fres = pow(1.0 - max(dot(n, V), 0.0), 3.0) * 0.85;
    vec3 sdir = uSunDir; float spec = pow(max(dot(reflect(-sdir, n), V), 0.0), 160.0) * step(0.02, sdir.y);
    col = base * (0.18 + 0.82 * day) + sky * fres + uSunCol * spec * 2.2 + vec3(0.9, 0.97, 1.0) * foam * 0.45 * (0.3 + 0.7 * day);
    col += uNight * (lights * lamp * 1.1 + foam * lamp * 0.35);
    alpha = clamp(mix(0.82, 0.9, uNight) + foam * 0.25 + fres * 0.2, 0.0, 1.0);
  } else if (vK < 1.5) {
    float seg = 6.2831853 / 30.0; float lane = fract(vP.x / seg);
    float spout = smoothstep(0.0, 0.2, lane) * smoothstep(1.0, 0.8, lane);
    float streak = vnoise(vec2(vP.x * 70.0, vP.y * 5.0 - uTime * 2.6));
    float a0 = spout * (0.30 + 0.5 * streak) * smoothstep(0.0, 0.05, vP.y);
    float splash = smoothstep(0.82, 1.0, vP.y);
    col = mix(vec3(0.86, 0.94, 1.0), sky, 0.15) * (0.4 + 0.6 * day) + splash * 0.25;
    col += uNight * lamp * (0.55 + 0.4 * (1.0 - vP.y));
    alpha = clamp(a0 + splash * spout * 0.3, 0.0, 0.9);
  } else {
    float t = vP.x;
    float s1 = vnoise(vec2(t * 26.0 - uTime * 6.5 * (0.6 + vJ.y), vJ.x * 40.0));
    float rim = pow(1.0 - abs(dot(normalize(vN), V)), 1.4);
    float a0 = (0.30 + 0.38 * s1 + 0.32 * rim) * smoothstep(0.0, 0.05, t) * (1.0 - 0.55 * smoothstep(0.9, 1.0, t));
    col = mix(vec3(0.80, 0.92, 1.0), sky, 0.2) * (0.35 + 0.65 * day) + vec3(1.0) * pow(max(dot(reflect(-uSunDir, normalize(vN)), V), 0.0), 40.0) * step(0.02, uSunDir.y) * 0.5;
    float lit = uNight * (1.15 - 0.55 * smoothstep(0.0, 34.0, vL.y));
    col = mix(col * 0.28, lamp * (0.65 + 0.5 * s1), clamp(lit, 0.0, 1.0)) + col * 0.0;
    col = mix(col, col + lamp * 0.25, uNight);
    alpha = clamp(a0, 0.0, 0.85);
  }
  gl_FragColor = vec4(col, alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}`;
const SPRAY_VS = /* glsl */ `
uniform float uTime; uniform float uScale;
attribute vec4 aA; attribute vec4 aB; attribute vec4 aC;
varying float vAlpha; varying float vKind; varying float vY;
#include <fog_pars_vertex>
float h1(float n){ return fract(sin(n * 91.345) * 47453.5453); }
void main() {
  float t = fract(aC.x + uTime * aB.w); float pulse = 0.9 + 0.1 * sin(uTime * 2.1 + aC.w * 6.2832);
  vec3 p; float size = aC.y;
  if (aC.z < 0.5) {
    float rr = aA.z + aA.w * pulse * t;
    p = vec3(aA.x * rr, aB.x + aB.y * pulse * t + 4.0 * aB.z * pulse * t * (1.0 - t), aA.y * rr);
    float j = aC.x * 53.0; vec3 jit = vec3(h1(j) - 0.5, h1(j + 3.0) - 0.5, h1(j + 7.0) - 0.5);
    p += jit * (0.15 + 0.9 * t * t) * (0.6 + aB.z * 0.08);
    vAlpha = 0.6 * smoothstep(0.0, 0.06, t) * (1.0 - smoothstep(0.85, 1.0, t));
  } else {
    p = vec3(aA.x * aA.z, aB.x + aB.y * t, aA.y * aA.z); p.xz += vec2(sin(t * 3.0 + aC.x * 40.0), cos(t * 2.6 + aC.x * 17.0)) * (0.4 + 2.0 * t);
    size *= 0.6 + 1.6 * t; vAlpha = 0.36 * sin(3.14159 * t);
  }
  vKind = aC.z; vY = p.y;
  vec4 mvPosition = modelViewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * mvPosition;
  gl_PointSize = clamp(size * uScale / max(-mvPosition.z, 0.1), 1.5, 64.0);
  #include <fog_vertex>
}`;
const SPRAY_FS = /* glsl */ `
uniform float uNight; uniform vec3 uSunDir; uniform float uTime;
varying float vAlpha; varying float vKind; varying float vY;
#include <fog_pars_fragment>
${NOISE}
void main() {
  vec2 c = gl_PointCoord * 2.0 - 1.0; float d = dot(c, c); if (d > 1.0) discard;
  float soft = vKind > 0.5 ? (1.0 - d) * (1.0 - d) : (1.0 - smoothstep(0.1, 1.0, d));
  float day = clamp(uSunDir.y * 1.7 + 0.25, 0.12, 1.0);
  vec3 col = vec3(0.9, 0.96, 1.0) * (0.3 + 0.7 * day);
  col = mix(col, lampCol(uTime) * (0.6 + 0.5 * (1.0 - smoothstep(0.0, 34.0, vY))) + col * 0.15, uNight * 0.85);
  gl_FragColor = vec4(col, vAlpha * soft);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}`;
const CONE_VS = /* glsl */ `
varying vec2 vUv; varying vec3 vN; varying vec3 vWorld;
void main() { vUv = uv; vN = normalize(mat3(modelMatrix) * normal); vec4 wp = modelMatrix * vec4(position, 1.0); vWorld = wp.xyz; gl_Position = projectionMatrix * viewMatrix * wp; }`;
const CONE_FS = /* glsl */ `
uniform float uNight; uniform float uTime;
varying vec2 vUv; varying vec3 vN; varying vec3 vWorld;
${NOISE}
void main() {
  vec3 V = normalize(cameraPosition - vWorld); float facing = pow(abs(dot(normalize(vN), V)), 1.3);
  float dist = length(cameraPosition - vWorld); float far = 1.0 - smoothstep(220.0, 520.0, dist);
  float a = uNight * 0.20 * pow(1.0 - vUv.y, 1.5) * facing * far;
  gl_FragColor = vec4(lampCol(uTime) * a, a);
}`;

// ---------------------------------------------------------------- geometry builders
const rngLcg = (seed: number) => { let a = seed >>> 0; return () => { a = (Math.imul(a, 1664525) + 1013904223) >>> 0; return a / 4294967296; }; };
function marbleTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d')!; const r = rngLcg(77);
  g.fillStyle = '#eceae4'; g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 700; i++) { const v = 214 + Math.floor(r() * 36); g.fillStyle = `rgba(${v},${v - 6},${v - 18},0.35)`; g.fillRect(r() * 256, r() * 256, 1 + r() * 3, 1 + r() * 3); }
  for (let i = 0; i < 26; i++) { g.strokeStyle = `rgba(${120 + Math.floor(r() * 40)},${110 + Math.floor(r() * 30)},${95 + Math.floor(r() * 30)},${0.07 + r() * 0.13})`; g.lineWidth = 0.6 + r() * 1.6; g.beginPath(); let x = r() * 256, y = r() * 256; g.moveTo(x, y); for (let k = 0; k < 4; k++) { x += (r() - 0.3) * 70; y += (r() - 0.5) * 70; g.quadraticCurveTo(x + (r() - 0.5) * 40, y + (r() - 0.5) * 40, x, y); } g.stroke(); }
  g.strokeStyle = 'rgba(90,84,74,0.28)'; g.lineWidth = 2; g.strokeRect(0, 0, 256, 256); // faint block joint on the tile edge
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
/** revolve PROFILE around Y, with uvs that tile the marble (~3 m per tile) and a white colour attribute */
function lathe(segs: number): THREE.BufferGeometry {
  const g = new THREE.LatheGeometry(PROFILE.map(([r, y]) => new THREE.Vector2(r, y)), segs); const pos = g.attributes.position, uv = g.attributes.uv as THREE.BufferAttribute; const n = PROFILE.length;
  const s: number[] = [0]; for (let j = 1; j < n; j++) s.push(s[j - 1] + Math.hypot(PROFILE[j][0] - PROFILE[j - 1][0], PROFILE[j][1] - PROFILE[j - 1][1]));
  for (let i = 0; i <= segs; i++) for (let j = 0; j < n; j++) { const rr = Math.max(PROFILE[j][0], 0.3); uv.setXY(i * n + j, (i / segs) * Math.max(2, Math.round((Math.PI * 2 * rr) / 3)), s[j] / 3); }
  g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(pos.count * 3).fill(1), 3)); return g;
}
/** paved apron: concentric bands + a sunburst in warm / grey / slate marble, just above the graded ground */
function apronGeo(segs: number, rings: number): THREE.BufferGeometry {
  const r0 = FOUNTAIN.R + 0.05, r1 = FOUNTAIN.apron; const pos: number[] = [], uvs: number[] = [], col: number[] = [], nor: number[] = [], idx: number[] = []; let v = 0;
  const cream = [0.95, 0.9, 0.8], grey = [0.66, 0.64, 0.6], slate = [0.34, 0.36, 0.4], sand = [0.86, 0.78, 0.62];
  for (let i = 0; i < segs; i++) { const a0 = (i / segs) * Math.PI * 2, a1 = ((i + 1) / segs) * Math.PI * 2;
    for (let j = 0; j < rings; j++) { const ra = r0 + ((r1 - r0) * j) / rings, rb = r0 + ((r1 - r0) * (j + 1)) / rings; const rm = (ra + rb) / 2;
      const c = rm < r0 + 1.4 ? slate : rm < 26 ? ((i + Math.floor(rm / 1.9)) % 2 ? cream : grey) : rm < 27.2 ? slate : (i % 2 ? sand : cream);
      for (const [a, rr] of [[a0, ra], [a1, ra], [a0, rb], [a1, rb]] as const) { pos.push(Math.cos(a) * rr, 0.045, Math.sin(a) * rr); uvs.push(Math.cos(a) * rr / 3, Math.sin(a) * rr / 3); col.push(c[0], c[1], c[2]); nor.push(0, 1, 0); }
      idx.push(v, v + 1, v + 2, v + 1, v + 3, v + 2); v += 4; } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx); return g;
}
/** 12 bronze uplight housings sitting on the rim's inner edge */
function fixtures(): THREE.BufferGeometry {
  const gs: THREE.BufferGeometry[] = []; const n = 12;
  for (let i = 0; i < n; i++) { const a = ((i + 0.5) / n) * Math.PI * 2; const b = new THREE.CylinderGeometry(0.28, 0.34, 0.2, 10); b.translate(Math.cos(a) * 17.95, FOUNTAIN.rimH + 0.1, Math.sin(a) * 17.95);
    const nn = b.attributes.position.count; b.setAttribute('color', new THREE.BufferAttribute(new Float32Array(nn * 3).fill(0), 3)); const ca = b.attributes.color as THREE.BufferAttribute; for (let k = 0; k < nn; k++) ca.setXYZ(k, 0.32, 0.22, 0.12); gs.push(b); }
  return mergeGeometries(gs)!;
}
const tri = (g: THREE.BufferGeometry) => (g.index ? g.index.count : g.attributes.position.count) / 3;

function waterGeo(q: FountainQuality): { geo: THREE.BufferGeometry; tris: number; jets: number } {
  const low = q === 'low', med = q === 'medium'; const radial = low ? 3 : 4, lenSeg = low ? 9 : med ? 12 : 14, ang = low ? 40 : med ? 64 : 96;
  const P: number[] = [], K: number[] = [], AP: number[] = [], J0: number[] = [], J1: number[] = [], J2: number[] = [], I: number[] = []; let v = 0;
  const vert = (x: number, y: number, z: number, k: number, ap: number[], j0 = [0, 0, 0, 0], j1 = [0, 0, 0, 0], j2 = [0, 0, 0, 0]) => { P.push(x, y, z); K.push(k); AP.push(...ap); J0.push(...j0); J1.push(...j1); J2.push(...j2); return v++; };
  // pools: annuli at the water height
  const rows = low ? 3 : 5;
  POOLS.forEach(([ri, ro, y], pi) => { const base = v; for (let i = 0; i <= ang; i++) for (let j = 0; j <= rows; j++) { const a = (i / ang) * Math.PI * 2, r = ri + ((ro - ri) * j) / rows; vert(Math.cos(a) * r, y, Math.sin(a) * r, 0, [pi, 0, 0, 0]); }
    for (let i = 0; i < ang; i++) for (let j = 0; j < rows; j++) { const a = base + i * (rows + 1) + j, b = a + rows + 1; I.push(a, a + 1, b, a + 1, b + 1, b); } });
  // falling sheets
  const sa = low ? 48 : 96, sr = low ? 3 : 6;
  for (const [rt, yt, rb, yb] of SHEETS) { const base = v; for (let i = 0; i <= sa; i++) for (let j = 0; j <= sr; j++) { const a = (i / sa) * Math.PI * 2, t = j / sr, r = rt + (rb - rt) * Math.pow(t, 1.3), y = yt + (yb - yt) * t; vert(Math.cos(a) * r, y, Math.sin(a) * r, 1, [a, t, 0, 0]); }
    for (let i = 0; i < sa; i++) for (let j = 0; j < sr; j++) { const a = base + i * (sr + 1) + j, b = a + sr + 1; I.push(a, a + 1, b, a + 1, b + 1, b); } }
  // jets: tubes (positions are rest values, the vertex shader bends them along the arc)
  const jets = jetList(q);
  jets.forEach((j, ji) => { const base = v; const segs = j.group === 0 ? lenSeg + 4 : lenSeg;
    for (let s = 0; s <= segs; s++) { const t = s / segs; for (let k = 0; k <= radial; k++) { const a = (k / radial) * Math.PI * 2 + Math.PI / 4;
      vert(Math.cos(j.phi) * (j.r0 + j.range * t), j.y0 + j.dy * t, Math.sin(j.phi) * (j.r0 + j.range * t), 2, [t, a, ji, j.group], [Math.cos(j.phi), Math.sin(j.phi), j.r0, j.range], [j.y0, j.dy, j.apex, j.w], [j.phase, j.speed, 0, 0]); } }
    for (let s = 0; s < segs; s++) for (let k = 0; k < radial; k++) { const a = base + s * (radial + 1) + k, b = a + radial + 1; I.push(a, a + 1, b, a + 1, b + 1, b); } });
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('aK', new THREE.Float32BufferAttribute(K, 1)); g.setAttribute('aP', new THREE.Float32BufferAttribute(AP, 4));
  g.setAttribute('aJ0', new THREE.Float32BufferAttribute(J0, 4)); g.setAttribute('aJ1', new THREE.Float32BufferAttribute(J1, 4)); g.setAttribute('aJ2', new THREE.Float32BufferAttribute(J2, 4)); g.setIndex(I);
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 14, 0), 42); g.boundingBox = new THREE.Box3(new THREE.Vector3(-24, -1, -24), new THREE.Vector3(24, 36, 24));
  return { geo: g, tris: I.length / 3, jets: jets.length };
}
function sprayGeo(q: FountainQuality): { geo: THREE.BufferGeometry; count: number } {
  const low = q === 'low', med = q === 'medium'; const r = rngLcg(4242); const jets = jetList(q); const F = FOUNTAIN;
  const A: number[] = [], B: number[] = [], C: number[] = [];
  const add = (a: number[], b: number[], c: number[]) => { A.push(...a); B.push(...b); C.push(...c); };
  const per = (g: number) => (low ? (g === 0 ? 40 : 3) : med ? (g === 0 ? 80 : 6) : g === 0 ? 120 : g === 5 ? 12 : 9);
  jets.forEach((j, ji) => { for (let k = 0; k < per(j.group); k++) add([Math.cos(j.phi), Math.sin(j.phi), j.r0, j.range], [j.y0, j.dy, j.apex, j.speed * (0.9 + r() * 0.2)], [r(), (j.group === 0 ? 0.26 : 0.17) + r() * 0.15, 0, j.phase]); void ji; });
  // crown: drops thrown off the top of the main jet, raining into the top basin
  const crown = low ? 60 : med ? 150 : 260; for (let k = 0; k < crown; k++) { const phi = r() * Math.PI * 2; add([Math.cos(phi), Math.sin(phi), 0.3 + r() * 0.6, 0.8 + r() * 3.9], [F.nozzleY + F.jetH * (0.9 + r() * 0.1), -(F.nozzleY + F.jetH - F.w3) * (0.96 + r() * 0.04), 2 + r() * 3, 0.42 + r() * 0.2], [r(), 0.22 + r() * 0.2, 0, 0]); }
  // mist: soft clouds rising off the landing rings
  if (!low) { const rings: [number, number, number, number][] = [[16.2, F.w1, 3.2, med ? 24 : 44], [12.9, F.w1, 3.0, med ? 14 : 26], [9.7, F.w2, 3.0, med ? 18 : 34], [3.9, F.w3, 2.6, med ? 12 : 22]];
    for (const [rr, y, rise, n] of rings) for (let k = 0; k < n; k++) { const phi = (k / n) * Math.PI * 2 + r() * 0.3; add([Math.cos(phi), Math.sin(phi), rr + (r() - 0.5) * 1.5, 0], [y, rise * (0.7 + r() * 0.6), 0, 0.1 + r() * 0.12], [r(), 5 + r() * 5, 1, 0]); } }
  const n = A.length / 4; const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3)); g.setAttribute('aA', new THREE.Float32BufferAttribute(A, 4)); g.setAttribute('aB', new THREE.Float32BufferAttribute(B, 4)); g.setAttribute('aC', new THREE.Float32BufferAttribute(C, 4));
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 14, 0), 44); g.boundingBox = new THREE.Box3(new THREE.Vector3(-26, -1, -26), new THREE.Vector3(26, 40, 26));
  return { geo: g, count: n };
}
function coneGeo(q: FountainQuality): THREE.BufferGeometry {
  const gs: THREE.BufferGeometry[] = []; const low = q === 'low';
  const cone = (r: number, y: number, tiltIn: number, len: number, rTip: number, a: number) => { const g = new THREE.CylinderGeometry(rTip, 0.3, len, 8, 1, true); g.translate(0, len / 2, 0); // base at the origin, widening upward
    const dirx = -Math.cos(a) * Math.sin(tiltIn), dirz = -Math.sin(a) * Math.sin(tiltIn), diry = Math.cos(tiltIn); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(dirx, diry, dirz))); g.translate(Math.cos(a) * r, y, Math.sin(a) * r); gs.push(g); };
  for (let i = 0; i < 12; i++) cone(17.95, FOUNTAIN.rimH + 0.2, 0.42, 22, 3.4, ((i + 0.5) / 12) * Math.PI * 2);
  if (!low) for (let i = 0; i < 8; i++) cone(9.9, FOUNTAIN.w2 + 0.1, 0.12, 14, 2.4, ((i + 0.25) / 8) * Math.PI * 2);
  return mergeGeometries(gs)!;
}

// ---------------------------------------------------------------- the fountain
export function buildFountain(opts: { quality: FountainQuality; lights?: boolean }): Fountain {
  const group = new THREE.Group(); group.name = 'meridian-fountain'; group.position.set(FOUNTAIN.x, FOUNTAIN.level, FOUNTAIN.z);
  let q = opts.quality; const disposables: { dispose(): void }[] = []; let meshes: THREE.Object3D[] = []; let st: FountainStats | null = null;
  const tex = marbleTexture(); disposables.push(tex);
  const stoneMat = new THREE.MeshStandardMaterial({ map: tex, vertexColors: true, roughness: 0.42, metalness: 0.02, emissive: new THREE.Color(0x2c2b2a), emissiveIntensity: 0.5, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }); disposables.push(stoneMat);
  const fogU = () => THREE.UniformsUtils.clone(THREE.UniformsLib.fog);
  const common = () => ({ uTime: { value: 0 }, uNight: { value: 0 }, uSunDir: { value: new THREE.Vector3(0, 1, 0) }, uSunCol: { value: new THREE.Color(1, 0.95, 0.85) }, uScale: { value: 600 } });
  const waterU = { ...fogU(), ...common() }; const sprayU = { ...fogU(), ...common() }; const coneU = { uNight: { value: 0 }, uTime: { value: 0 } };
  let light: THREE.PointLight | null = null; if (opts.lights !== false) { light = new THREE.PointLight(0x9fdcff, 0, 46, 2); light.position.set(0, 6.5, 0); group.add(light); }
  let sprayMesh: THREE.Points | null = null, coneMesh: THREE.Mesh | null = null;

  function build() {
    for (const m of meshes) { group.remove(m); (m as any).geometry?.dispose(); (m as any).material !== stoneMat && (m as any).material?.dispose(); } meshes = [];
    const low = q === 'low';
    const stone = mergeGeometries([lathe(low ? 40 : q === 'medium' ? 64 : 96), apronGeo(low ? 48 : 96, low ? 6 : 12), fixtures()].map((g) => (g.index ? g.toNonIndexed() : g)))!;
    const stoneMesh = new THREE.Mesh(stone, stoneMat); stoneMesh.castShadow = false; stoneMesh.receiveShadow = q !== 'low'; stoneMesh.name = 'fountain-stone'; stoneMesh.matrixAutoUpdate = true;
    const w = waterGeo(q); const defs = low ? { LOW: '' } : {};
    const waterMat = new THREE.ShaderMaterial({ vertexShader: WATER_VS, fragmentShader: WATER_FS, uniforms: waterU, transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: true, defines: defs });
    const waterMesh = new THREE.Mesh(w.geo, waterMat); waterMesh.renderOrder = 4; waterMesh.name = 'fountain-water';
    const sp = sprayGeo(q); const sprayMat = new THREE.ShaderMaterial({ vertexShader: SPRAY_VS, fragmentShader: SPRAY_FS, uniforms: sprayU, transparent: true, depthWrite: false, fog: true });
    sprayMesh = new THREE.Points(sp.geo, sprayMat); sprayMesh.renderOrder = 5; sprayMesh.name = 'fountain-spray';
    const cg = coneGeo(q); const coneMat = new THREE.ShaderMaterial({ vertexShader: CONE_VS, fragmentShader: CONE_FS, uniforms: coneU, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false });
    coneMesh = new THREE.Mesh(cg, coneMat); coneMesh.renderOrder = 6; coneMesh.name = 'fountain-uplights'; coneMesh.visible = false; coneMesh.frustumCulled = true; cg.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 10, 0), 30);
    meshes = [stoneMesh, waterMesh, sprayMesh, coneMesh]; for (const m of meshes) group.add(m);
    st = { quality: q, drawCallsDay: 3, drawCallsNight: 4, triangles: { stone: tri(stone), water: w.tris, cones: tri(cg) }, points: sp.count, jets: w.jets };
  }
  build();

  return {
    group,
    update(time, nightK, sunDir, camera, viewH) {
      const dx = camera.position.x - FOUNTAIN.x, dz = camera.position.z - FOUNTAIN.z; const d2 = dx * dx + dz * dz;
      for (const U of [waterU, sprayU]) { U.uTime.value = time; U.uNight.value = nightK; U.uSunDir.value.copy(sunDir); U.uScale.value = viewH / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2)); const up = Math.max(0, sunDir.y); U.uSunCol.value.setRGB(1, 0.78 + 0.2 * Math.min(1, up * 3), 0.55 + 0.4 * Math.min(1, up * 3)); }
      coneU.uNight.value = nightK; coneU.uTime.value = time; stoneMat.emissiveIntensity = 0.1 + 0.4 * (1 - nightK);
      if (sprayMesh) sprayMesh.visible = d2 < 380 * 380; // the droplets are specks from afar; the jets, sheets and pools stay
      if (coneMesh) coneMesh.visible = nightK > 0.03 && d2 < 650 * 650;
      if (light) light.intensity = d2 < 140 * 140 ? 190 * nightK : 0;
    },
    setQuality(nq) { if (nq === q) return; q = nq; build(); },
    stats: () => st!,
    dispose() { for (const m of meshes) { (m as any).geometry?.dispose(); if ((m as any).material !== stoneMat) (m as any).material?.dispose(); } for (const d of disposables) d.dispose(); group.removeFromParent(); if (light) light.dispose(); },
  };
}
