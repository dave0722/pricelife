/**
 * Phase 2 Next-Generation Water Shader & Multi-Scale Ocean/River/Marina/Lake System.
 * - Dual procedural seamless tileable normal maps sampled across 4 non-commensurate scrolling layers (zero visible tiling).
 * - Adaptive subdivided inner water grid + horizon skirt (single draw call) with 4-wave Gerstner displacement (High/Ultra).
 * - 512x512 nonlinear depth + river murkiness + pier/piling/bridge-pier foam map.
 * - Physically based Schlick Fresnel, roughness-blurred planar reflection (no mirror look), Beer-Lambert refraction,
 *   shallow seabed caustics, lacy shoreline/pier/hull foam, soft boat contact shadows, raindrop ripple rings,
 *   storm whitecaps, and night moon + city-light reflections.
 * - Scales cleanly across Low / Medium / High / Ultra graphics profiles.
 */
import * as THREE from 'three';
import { WATER_Y, riverK } from './geo/region';
import { getMarinaDocks } from './waterSystem';
import type { ResolvedGfxTier } from './graphicsSettings';

export const MAX_WATER_BOATS = 6;

export interface WaterBoatContact {
  x: number;
  z: number;
  heading: number;
  halfBeam: number;
  halfLength: number;
  speed: number;
}

export interface WaterController {
  mesh: THREE.Mesh;
  tick(t: number): void;
  setSun(d: THREE.Vector3, c?: THREE.Color): void;
  setPlanar(tex: THREE.Texture | null, mat: THREE.Matrix4, mix: number): void;
  setQuality(tier: ResolvedGfxTier): void;
  setWeather(rainK: number, stormK: number, cloudK?: number): void;
  setNight(nightK: number, moonDir?: THREE.Vector3): void;
  setBoats(boats: readonly WaterBoatContact[]): void;
  dispose(): void;
}

/** Generate a seamless tileable tangent-space normal map from periodic multi-octave waves. */
function buildSeamlessWaterNormalTex(size: number, seed: number, fine: boolean): THREE.DataTexture {
  const h = new Float32Array(size * size);
  const TAU = Math.PI * 2;
  const waves: Array<[number, number, number, number]> = fine
    ? [
        [3, 5, 0.22, 0.4 + seed],
        [-6, 4, 0.19, 1.7 + seed],
        [7, -8, 0.16, 2.9 + seed],
        [-11, -5, 0.14, 0.8 + seed],
        [13, 9, 0.11, 4.1 + seed],
        [-9, 14, 0.10, 5.2 + seed],
        [17, -12, 0.08, 1.3 + seed],
        [-19, 15, 0.07, 3.6 + seed],
        [23, 19, 0.055, 2.2 + seed],
        [-27, -21, 0.045, 4.8 + seed],
      ]
    : [
        [1, 2, 0.34, 0.2 + seed],
        [-2, 1, 0.28, 1.5 + seed],
        [3, -2, 0.23, 2.8 + seed],
        [-3, -4, 0.19, 0.9 + seed],
        [5, 3, 0.15, 3.7 + seed],
        [-6, 5, 0.12, 5.0 + seed],
        [7, -6, 0.10, 1.1 + seed],
        [-8, -7, 0.085, 2.4 + seed],
        [11, 6, 0.065, 4.3 + seed],
      ];

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      let val = 0;
      for (let w = 0; w < waves.length; w++) {
        const [fx, fy, amp, ph] = waves[w];
        const ang = (u * fx + v * fy) * TAU + ph;
        const s = Math.sin(ang);
        val += amp * (s + 0.18 * s * s);
      }
      h[y * size + x] = val;
    }
  }

  const data = new Uint8Array(size * size * 4);
  const strength = fine ? 2.15 : 1.75;
  for (let y = 0; y < size; y++) {
    const ym = (y - 1 + size) % size;
    const yp = (y + 1) % size;
    for (let x = 0; x < size; x++) {
      const xm = (x - 1 + size) % size;
      const xp = (x + 1) % size;
      const dx = (h[y * size + xp] - h[y * size + xm]) * strength;
      const dz = (h[yp * size + x] - h[ym * size + x]) * strength;
      const invLen = 1 / Math.hypot(dx, dz, 1);
      const nx = -dx * invLen;
      const nz = -dz * invLen;
      const ny = invLen;
      const k = (y * size + x) * 4;
      data[k] = Math.max(0, Math.min(255, Math.round((nx * 0.5 + 0.5) * 255)));
      data[k + 1] = Math.max(0, Math.min(255, Math.round((nz * 0.5 + 0.5) * 255)));
      data[k + 2] = Math.max(0, Math.min(255, Math.round((ny * 0.5 + 0.5) * 255)));
      data[k + 3] = Math.max(0, Math.min(255, Math.round((h[y * size + x] * 0.35 + 0.5) * 255)));
    }
  }

  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return tex;
}

function buildAdaptiveOceanGeo(
  inner: { x0: number; x1: number; z0: number; z1: number },
  outer: { x0: number; x1: number; z0: number; z1: number },
  waterY: number,
): THREE.BufferGeometry {
  const ix0 = inner.x0 - 160;
  const ix1 = inner.x1 + 160;
  const iz0 = inner.z0 - 160;
  const iz1 = inner.z1 + 160;
  const segX = 136;
  const segZ = 96;
  const vxCount = segX + 1;
  const vzCount = segZ + 1;
  const innerVerts = vxCount * vzCount;
  const totalVerts = innerVerts + 16;

  const pos = new Float32Array(totalVerts * 3);
  const nrm = new Float32Array(totalVerts * 3);
  const uv = new Float32Array(totalVerts * 2);

  let vi = 0;
  for (let j = 0; j < vzCount; j++) {
    const tz = j / segZ;
    const z = iz0 + tz * (iz1 - iz0);
    for (let i = 0; i < vxCount; i++) {
      const tx = i / segX;
      const x = ix0 + tx * (ix1 - ix0);
      pos[vi * 3] = x;
      pos[vi * 3 + 1] = waterY;
      pos[vi * 3 + 2] = z;
      nrm[vi * 3 + 1] = 1;
      uv[vi * 2] = tx;
      uv[vi * 2 + 1] = tz;
      vi++;
    }
  }

  const idx = new Uint32Array(segX * segZ * 6 + 24);
  let ii = 0;
  for (let j = 0; j < segZ; j++) {
    for (let i = 0; i < segX; i++) {
      const a = j * vxCount + i;
      const b = a + 1;
      const c = a + vxCount;
      const d = c + 1;
      idx[ii++] = a; idx[ii++] = c; idx[ii++] = b;
      idx[ii++] = b; idx[ii++] = c; idx[ii++] = d;
    }
  }

  const addQuad = (x0: number, z0: number, x1: number, z1: number) => {
    const base = vi;
    const pts: Array<[number, number]> = [[x0, z0], [x1, z0], [x0, z1], [x1, z1]];
    for (let k = 0; k < 4; k++) {
      pos[vi * 3] = pts[k][0];
      pos[vi * 3 + 1] = waterY;
      pos[vi * 3 + 2] = pts[k][1];
      nrm[vi * 3 + 1] = 1;
      uv[vi * 2] = k & 1;
      uv[vi * 2 + 1] = k >> 1;
      vi++;
    }
    idx[ii++] = base; idx[ii++] = base + 2; idx[ii++] = base + 1;
    idx[ii++] = base + 1; idx[ii++] = base + 2; idx[ii++] = base + 3;
  };
  addQuad(outer.x0, outer.z0, outer.x1, iz0);
  addQuad(outer.x0, iz1, outer.x1, outer.z1);
  addQuad(outer.x0, iz0, ix0, iz1);
  addQuad(ix1, iz0, outer.x1, iz1);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geo.setIndex(new THREE.BufferAttribute(idx, 1));
  geo.computeBoundingSphere();
  return geo;
}

function paintStructureFoam(
  data: Uint8Array,
  W: number,
  H: number,
  bx: number,
  bz: number,
  bw: number,
  bh: number,
): void {
  const docks = getMarinaDocks();
  const stampCircle = (wx: number, wz: number, radius: number, strength = 255) => {
    const px = ((wx - bx) / bw) * W;
    const pz = ((wz - bz) / bh) * H;
    const rx = Math.max(1, Math.ceil((radius / bw) * W));
    const rz = Math.max(1, Math.ceil((radius / bh) * H));
    const i0 = Math.max(0, Math.floor(px - rx));
    const i1 = Math.min(W - 1, Math.ceil(px + rx));
    const j0 = Math.max(0, Math.floor(pz - rz));
    const j1 = Math.min(H - 1, Math.ceil(pz + rz));
    for (let j = j0; j <= j1; j++) {
      const z = bz + ((j + 0.5) / H) * bh;
      for (let i = i0; i <= i1; i++) {
        const x = bx + ((i + 0.5) / W) * bw;
        const d = Math.hypot(x - wx, z - wz);
        if (d >= radius) continue;
        const f = 1 - d / radius;
        const v = Math.round(f * f * strength);
        const k = (j * W + i) * 4 + 2;
        if (v > data[k]) data[k] = v;
      }
    }
  };
  for (const dk of docks) {
    const len = dk.hl * 2;
    const steps = Math.max(3, Math.ceil(len / 5.5));
    for (let s = 0; s <= steps; s++) {
      const f = s / steps;
      const wx = dk.landX + (dk.seaX - dk.landX) * f;
      const wz = dk.landZ + (dk.seaZ - dk.landZ) * f;
      stampCircle(wx, wz, dk.hw * 1.45 + 5.0, 225);
    }
    // Stamp pilings around T-head / seaward tip and moored boat slips
    const tx = -dk.dirZ;
    const tz = dk.dirX;
    for (let s = -2; s <= 2; s++) {
      const off = (s / 2) * (dk.hw * 2.2);
      stampCircle(dk.seaX + tx * off, dk.seaZ + tz * off, 6.0, 240);
    }
    for (const b of dk.boats) {
      stampCircle(b.x, b.z, 5.2, 185);
    }
  }
}

const VERT_COMMON = [
  '#include <common>',
  'varying vec3 vWPos;',
  'varying float vWaveCrest;',
  'uniform float uTime;',
  'uniform float uWaveAmp;',
  'uniform float uStormK;',
  'uniform sampler2D uDepth;',
  'uniform vec4 uB;',
].join('\n');

const VERT_BEGIN = [
  '#include <begin_vertex>',
  'vWaveCrest = 0.0;',
  'if (uWaveAmp > 0.01) {',
  '  vec2 wp0 = (modelMatrix * vec4(transformed, 1.0)).xz;',
  '  vec2 dUvV = (wp0 - uB.xy) / uB.zw;',
  '  vec4 dSamp = texture2D(uDepth, clamp(dUvV, 0.0, 1.0));',
  '  float inB = step(0.0, dUvV.x) * step(dUvV.x, 1.0) * step(0.0, dUvV.y) * step(dUvV.y, 1.0);',
  '  float depV = mix(40.0, dSamp.r * dSamp.r * 40.0, inB);',
  '  float rivV = dSamp.g * inB;',
  '  float distCam = length(wp0 - cameraPosition.xz);',
  '  float waveMask = smoothstep(0.6, 5.5, depV) * (1.0 - rivV * 0.80) * (1.0 - smoothstep(1200.0, 3200.0, distCam));',
  '  float amp = uWaveAmp * (1.0 + uStormK * 1.15) * waveMask;',
  '  if (amp > 0.005) {',
  '    float t = uTime;',
  '    float ph1 = dot(wp0, vec2(0.042, 0.019)) + t * 1.05;',
  '    float ph2 = dot(wp0, vec2(-0.029, 0.051)) + t * 1.32;',
  '    float ph3 = dot(wp0, vec2(0.071, -0.058)) + t * 1.78;',
  '    float ph4 = dot(wp0, vec2(-0.095, -0.043)) + t * 2.15;',
  '    float dy = (sin(ph1) * 0.14 + sin(ph2) * 0.10 + sin(ph3) * 0.055 + sin(ph4) * 0.035) * amp;',
  '    float dx = (cos(ph1) * 0.09 - cos(ph2) * 0.05 + cos(ph3) * 0.03) * amp;',
  '    float dz = (cos(ph1) * 0.04 + cos(ph2) * 0.09 - cos(ph3) * 0.025) * amp;',
  '    transformed.x += dx;',
  '    transformed.y += dy;',
  '    transformed.z += dz;',
  '    vWaveCrest = clamp((dy / max(0.18, amp * 0.30)) * 0.5 + 0.5, 0.0, 1.0);',
  '  }',
  '}',
].join('\n');

const FRAG_COMMON = [
  '#include <common>',
  'varying vec3 vWPos;',
  'varying float vWaveCrest;',
  'uniform float uTime;',
  'uniform sampler2D uDepth;',
  'uniform sampler2D uNormA;',
  'uniform sampler2D uNormB;',
  'uniform vec4 uB;',
  'uniform vec3 uSunDir;',
  'uniform vec3 uSunCol;',
  'uniform vec3 uMoonDir;',
  'uniform sampler2D uPlanarTex;',
  'uniform mat4 uPlanarMat;',
  'uniform float uPlanarMix;',
  'uniform float uWaterTier;',
  'uniform float uRainK;',
  'uniform float uStormK;',
  'uniform float uCloudK;',
  'uniform float uNightK;',
  'uniform vec4 uBoatPos[' + MAX_WATER_BOATS + '];',
  'uniform vec4 uBoatDir[' + MAX_WATER_BOATS + '];',
  'uniform int uBoatCount;',
  'float wHash21(vec2 p) {',
  '  p = fract(p * vec2(123.34, 456.21));',
  '  p += dot(p, p + 45.32);',
  '  return fract(p.x * p.y);',
  '}',
  'vec2 rainRippleGrad(vec2 p, float t) {',
  '  vec2 acc = vec2(0.0);',
  '  for (int layer = 0; layer < 2; layer++) {',
  '    float scale = layer == 0 ? 0.55 : 0.92;',
  '    vec2 g = p * scale + vec2(float(layer) * 13.7, float(layer) * 7.3);',
  '    vec2 id = floor(g);',
  '    vec2 f = fract(g) - 0.5;',
  '    float h = wHash21(id);',
  '    float age = fract(t * (0.95 + h * 0.65) + h * 6.2831);',
  '    vec2 off = vec2(wHash21(id + 3.1) - 0.5, wHash21(id + 9.7) - 0.5) * 0.45;',
  '    vec2 d = f - off;',
  '    float r = length(d);',
  '    float ringR = age * 0.44;',
  '    float wave = sin((r - ringR) * 42.0) * exp(-abs(r - ringR) * 18.0) * (1.0 - age) * smoothstep(0.0, 0.08, age);',
  '    acc += (d / max(r, 0.001)) * wave;',
  '  }',
  '  return acc;',
  '}',
].join('\n');

const FRAG_DIFFUSE = [
  'vec2 duv = (vWPos.xz - uB.xy) / uB.zw;',
  'float inBounds = step(0.0, duv.x) * step(duv.x, 1.0) * step(0.0, duv.y) * step(duv.y, 1.0);',
  'vec4 dd = texture2D(uDepth, clamp(duv, 0.0, 1.0));',
  'float dep = mix(40.0, dd.r * dd.r * 40.0, inBounds);',
  'float riverMask = dd.g * inBounds;',
  'float structMask = dd.b * inBounds;',
  'vWaterDep = dep;',
  'vRiverMask = riverMask;',
  'vec2 flowShift = vec2(0.0, -uTime * 0.42 * riverMask);',
  'vec2 wp = vWPos.xz + flowShift;',
  'float fNoiseA = texture2D(uNormA, wp * 0.017 + vec2(uTime * 0.015, -uTime * 0.011)).a;',
  'float fNoiseB = texture2D(uNormB, wp * 0.068 + vec2(-uTime * 0.028, uTime * 0.021)).a;',
  'float lacy = smoothstep(0.32, 0.78, fNoiseA * 0.55 + fNoiseB * 0.45);',
  'vec3 sandBed = vec3(0.58, 0.54, 0.42) * (1.0 - 0.55 * uNightK);',
  'vec3 oceanShallow = vec3(0.14, 0.68, 0.66);',
  'vec3 oceanMid = vec3(0.04, 0.34, 0.50);',
  'vec3 oceanDeep = vec3(0.015, 0.12, 0.24);',
  'vec3 wc = mix(oceanShallow, oceanMid, smoothstep(0.35, 4.5, dep));',
  'wc = mix(wc, oceanDeep, smoothstep(4.5, 24.0, dep));',
  'vec3 rivShallow = vec3(0.16, 0.42, 0.34);',
  'vec3 rivDeep = vec3(0.05, 0.20, 0.19);',
  'vec3 rivCol = mix(rivShallow, rivDeep, smoothstep(0.4, 4.2, dep));',
  'wc = mix(wc, rivCol, riverMask * 0.82);',
  'wc *= (1.0 - uStormK * 0.36 - uCloudK * 0.12);',
  'if (uWaterTier >= 1.5 && dep < 6.5) {',
  '  vec2 refUv = wp * 0.045 + vec2(fNoiseB - 0.5, fNoiseA - 0.5) * clamp(dep * 0.08, 0.02, 0.22);',
  '  float bedVar = texture2D(uNormA, refUv).a * 0.22 + 0.88;',
  '  vec3 bedCol = mix(sandBed, vec3(0.24, 0.32, 0.26), riverMask) * bedVar;',
  '  vec3 absorb = exp(-dep * mix(vec3(0.48, 0.16, 0.08), vec3(0.68, 0.38, 0.28), riverMask));',
  '  float c1 = texture2D(uNormB, wp * 0.095 + vec2(uTime * 0.045, uTime * 0.031)).a;',
  '  float c2 = texture2D(uNormB, wp * 0.135 - vec2(uTime * 0.038, -uTime * 0.049)).a;',
  '  float caust = pow(clamp(1.0 - abs(c1 - c2) * 3.1, 0.0, 1.0), 3.0);',
  '  float sunVis = clamp(uSunDir.y * 2.2, 0.0, 1.0) * (1.0 - uNightK) * (1.0 - uStormK * 0.75);',
  '  bedCol += vec3(0.78, 0.98, 1.0) * caust * sunVis * smoothstep(5.8, 0.35, dep) * (1.0 - riverMask * 0.60) * 0.85;',
  '  wc = mix(wc, bedCol * absorb + wc * (1.0 - absorb), smoothstep(6.5, 0.15, dep) * 0.72);',
  '} else if (dep < 2.2) {',
  '  wc = mix(sandBed * 0.75, wc, smoothstep(0.08, 1.8, dep));',
  '}',
  'float hullFoam = 0.0;',
  'float boatShad = 0.0;',
  'for (int bi = 0; bi < ' + MAX_WATER_BOATS + '; bi++) {',
  '  if (bi >= uBoatCount) break;',
  '  vec4 bp = uBoatPos[bi];',
  '  vec4 bd = uBoatDir[bi];',
  '  if (bd.w < 0.5) continue;',
  '  vec2 rel = vWPos.xz - bp.xy;',
  '  float along = dot(rel, bd.xy);',
  '  float across = abs(rel.x * (-bd.y) + rel.y * bd.x);',
  '  float nx = across / max(0.6, bp.z);',
  '  float nz = along / max(1.2, bd.z);',
  '  float ell = sqrt(nx * nx + nz * nz);',
  '  boatShad = max(boatShad, (1.0 - smoothstep(0.55, 1.38, ell)) * 0.52);',
  '  float spK = clamp(bp.w / 14.0, 0.0, 1.0);',
  '  float collar = smoothstep(0.82, 1.04, ell) * (1.0 - smoothstep(1.04, 1.32 + spK * 0.52, ell));',
  '  hullFoam = max(hullFoam, collar * (0.06 + 0.88 * spK) * (0.55 + 0.45 * lacy));',
  '}',
  'vBoatShadow = boatShad;',
  'float foam = 0.0;',
  'if (uWaterTier >= 0.5) {',
  '  float shoreWave = sin(dep * 5.5 - uTime * 2.1 + fNoiseA * 4.5) * 0.5 + 0.5;',
  '  float shoreBand = (1.0 - smoothstep(0.06, 1.35, dep)) * (0.45 + 0.55 * shoreWave) * (0.55 + 0.45 * lacy);',
  '  float edgeLine = (1.0 - smoothstep(0.02, 0.32, dep)) * 0.85;',
  '  float pierFoam = smoothstep(0.12, 0.72, structMask) * (0.4 + 0.6 * lacy) * (0.65 + 0.35 * sin(uTime * 1.9 + fNoiseB * 6.0));',
  '  float stormCaps = uStormK * smoothstep(0.66, 0.96, vWaveCrest) * lacy * 0.75;',
  '  foam = clamp(max(max(shoreBand, edgeLine), max(pierFoam * 0.78, max(stormCaps, hullFoam))), 0.0, 1.0);',
  '} else {',
  '  foam = clamp((1.0 - smoothstep(0.04, 0.65, dep)) * 0.55 + hullFoam * 0.5, 0.0, 0.85);',
  '}',
  'vWaterFoam = foam;',
  'vec3 foamCol = mix(vec3(0.92, 0.96, 0.98), vec3(0.42, 0.48, 0.58), uNightK * 0.78) * (1.0 - uStormK * 0.22);',
  'wc = mix(wc, foamCol, foam * 0.88);',
  'wc *= (1.0 - boatShad * 0.65);',
  'vec4 diffuseColor = vec4(wc, opacity);',
].join('\n');

const FRAG_NORMAL = [
  '#include <normal_fragment_maps>',
  '{',
  '  vec2 p = vWPos.xz + vec2(0.0, -uTime * 0.42 * vRiverMask);',
  '  float t = uTime;',
  '  float dist = length(vWPos - cameraPosition);',
  '  float nearFade = 1.0 - smoothstep(140.0, 1300.0, dist);',
  '  float fineFade = 1.0 - smoothstep(45.0, 420.0, dist);',
  '  vec2 n1 = texture2D(uNormA, p * 0.0085 + vec2(t * 0.014, t * 0.009)).rg * 2.0 - 1.0;',
  '  vec2 n2 = texture2D(uNormA, p * 0.0230 + vec2(-t * 0.019, t * 0.024) + n1 * 0.06).rg * 2.0 - 1.0;',
  '  vec2 n3 = texture2D(uNormB, p * 0.0590 + vec2(t * 0.033, -t * 0.027)).rg * 2.0 - 1.0;',
  '  vec2 n4 = texture2D(uNormB, p * 0.1450 + vec2(-t * 0.044, -t * 0.039)).rg * 2.0 - 1.0;',
  '  float chop = (0.38 + uStormK * 0.28 + uRainK * 0.14) * (1.0 - vRiverMask * 0.28);',
  '  vec2 grad = (n1 * 0.42 + n2 * 0.34) * nearFade * chop + (n3 * 0.24 + n4 * 0.16) * fineFade * chop;',
  '  if (uRainK > 0.02 && dist < 180.0) {',
  '    float rFade = (1.0 - smoothstep(35.0, 180.0, dist)) * uRainK;',
  '    grad += rainRippleGrad(vWPos.xz, t) * 0.42 * rFade;',
  '  }',
  '  vec3 nw = normalize(vec3(-grad.x, 1.0, -grad.y));',
  '  normal = normalize((viewMatrix * vec4(nw, 0.0)).xyz);',
  '  vWNrm = nw;',
  '}',
].join('\n');

const FRAG_OPAQUE = [
  '{',
  '  vec3 Vw = normalize(cameraPosition - vWPos);',
  '  vec3 Nw = normalize(vWNrm);',
  '  float NdotV = clamp(dot(Vw, Nw), 0.0, 1.0);',
  '  float fres = 0.02 + 0.98 * pow(1.0 - NdotV, 5.0);',
  '  float rough = clamp(0.10 + uRainK * 0.32 + uStormK * 0.26 + vWaterFoam * 0.65, 0.08, 0.95);',
  '  vec3 Rw = reflect(-Vw, Nw);',
  '  Rw.y = abs(Rw.y);',
  '  #if defined( USE_ENVMAP ) && defined( ENVMAP_TYPE_CUBE_UV )',
  '    vec3 Rv = normalize((viewMatrix * vec4(Rw, 0.0)).xyz);',
  '    vec3 skyR = textureCubeUV(envMap, Rv, mix(0.06, 0.45, rough)).rgb;',
  '  #else',
  '    vec3 skyR = mix(vec3(0.32, 0.50, 0.72), vec3(0.05, 0.08, 0.16), uNightK);',
  '  #endif',
  '  if (uNightK > 0.05) {',
  '    float cityProx = exp(-dot(vWPos.xz - vec2(0.0, -120.0), vWPos.xz - vec2(0.0, -120.0)) / 950000.0);',
  '    float shimmer = pow(max(0.0, Nw.x * 0.6 + Nw.z * 0.8 + 0.35), 4.0);',
  '    vec3 cityCol = mix(vec3(1.0, 0.72, 0.36), vec3(0.35, 0.78, 1.0), fract(vWPos.x * 0.017 + vWPos.z * 0.013));',
  '    skyR += cityCol * cityProx * shimmer * uNightK * 0.55;',
  '  }',
  '  vec3 reflCol = skyR;',
  '  if (uPlanarMix > 0.01 && uWaterTier >= 1.5) {',
  '    vec4 rp = uPlanarMat * vec4(vWPos, 1.0);',
  '    if (rp.w > 0.001) {',
  '      float distort = 0.022 + 0.024 * uStormK + 0.012 * uRainK;',
  '      vec2 ruv = rp.xy / rp.w + Nw.xz * distort;',
  '      float edgeFade = smoothstep(0.01, 0.14, ruv.x) * smoothstep(0.99, 0.86, ruv.x) * smoothstep(0.01, 0.14, ruv.y) * smoothstep(0.99, 0.86, ruv.y);',
  '      if (edgeFade > 0.005) {',
  '        vec3 plC;',
  '        if (uWaterTier >= 2.5 || rough > 0.22) {',
  '          float b = mix(0.0015, 0.0085, rough);',
  '          plC = texture2D(uPlanarTex, ruv).rgb * 0.40',
  '              + texture2D(uPlanarTex, clamp(ruv + vec2(b, b * 0.7), 0.01, 0.99)).rgb * 0.15',
  '              + texture2D(uPlanarTex, clamp(ruv + vec2(-b, b * 0.7), 0.01, 0.99)).rgb * 0.15',
  '              + texture2D(uPlanarTex, clamp(ruv + vec2(b * 0.7, -b), 0.01, 0.99)).rgb * 0.15',
  '              + texture2D(uPlanarTex, clamp(ruv + vec2(-b * 0.7, -b), 0.01, 0.99)).rgb * 0.15;',
  '        } else {',
  '          plC = texture2D(uPlanarTex, ruv).rgb;',
  '        }',
  '        plC = mix(plC / 12.92, pow((plC + 0.055) / 1.055, vec3(2.4)), step(0.04045, plC));',
  '        float plW = clamp(uPlanarMix * edgeFade * (1.0 - rough * 0.55) * (0.35 + 0.65 * fres), 0.0, 0.78);',
  '        reflCol = mix(skyR, plC, plW);',
  '      }',
  '    }',
  '  }',
  '  float reflMix = clamp(fres * (1.0 - vWaterFoam * 0.85) * (1.0 - rough * 0.45) * (1.0 - uRainK * 0.28) * 0.78, 0.02, 0.72);',
  '  outgoingLight = mix(outgoingLight, reflCol, reflMix);',
  '  float specDamp = (1.0 - vWaterFoam * 0.85) * (1.0 - uStormK * 0.65) * (1.0 - uRainK * 0.45);',
  '  vec3 sDir = normalize(uSunDir);',
  '  if (sDir.y > 0.0) {',
  '    vec3 Hw = normalize(Vw + sDir);',
  '    float ndh = max(dot(Nw, Hw), 0.0);',
  '    float expTight = mix(240.0, 48.0, rough);',
  '    float sp = pow(ndh, expTight) * 2.1 + pow(ndh, 32.0) * 0.07;',
  '    outgoingLight += uSunCol * sp * specDamp * (1.0 - uNightK * 0.9);',
  '  }',
  '  if (uNightK > 0.08) {',
  '    vec3 mDir = normalize(uMoonDir);',
  '    vec3 Hm = normalize(Vw + mDir);',
  '    float mndh = max(dot(Nw, Hm), 0.0);',
  '    float msp = pow(mndh, mix(140.0, 36.0, rough)) * 1.15 + pow(mndh, 24.0) * 0.05;',
  '    outgoingLight += vec3(0.68, 0.80, 1.0) * msp * uNightK * specDamp;',
  '  }',
  '}',
  '#include <opaque_fragment>',
].join('\n');

export function buildNextGenOcean(
  heightAt: (x: number, z: number) => number,
  inner: { x0: number; x1: number; z0: number; z1: number },
  outer: { x0: number; x1: number; z0: number; z1: number },
): WaterController {
  const W = 512;
  const H = 512;
  const data = new Uint8Array(W * H * 4);
  const bx = inner.x0 - 300;
  const bz = inner.z0 - 300;
  const bw = inner.x1 - inner.x0 + 600;
  const bh = inner.z1 - inner.z0 + 600;

  for (let j = 0; j < H; j++) {
    const z = bz + ((j + 0.5) / H) * bh;
    for (let i = 0; i < W; i++) {
      const x = bx + ((i + 0.5) / W) * bw;
      const isInner = x > inner.x0 && x < inner.x1 && z > inner.z0 && z < inner.z1;
      const d = Math.max(0, WATER_Y - heightAt(x, z));
      const rk = isInner ? riverK(x, z) : 0;
      const k = (j * W + i) * 4;
      data[k] = Math.min(255, Math.round(Math.sqrt(Math.min(1, d / 40)) * 255));
      data[k + 1] = Math.min(255, Math.round(Math.max(0, Math.min(1, rk)) * 255));
      data[k + 2] = 0;
      data[k + 3] = isInner ? 255 : 0;
    }
  }
  paintStructureFoam(data, W, H, bx, bz, bw, bh);

  const depthT = new THREE.DataTexture(data, W, H, THREE.RGBAFormat);
  depthT.magFilter = THREE.LinearFilter;
  depthT.minFilter = THREE.LinearFilter;
  depthT.needsUpdate = true;

  const normTexA = buildSeamlessWaterNormalTex(256, 0.0, false);
  const normTexB = buildSeamlessWaterNormalTex(256, 2.7, true);
  const g = buildAdaptiveOceanGeo(inner, outer, WATER_Y);

  const m = new THREE.MeshStandardMaterial({
    color: '#1b6d8c',
    roughness: 0.14,
    metalness: 0.0,
    envMapIntensity: 1.0,
  });

  const dummyPlanar = new THREE.DataTexture(new Uint8Array([120, 160, 200, 255]), 1, 1, THREE.RGBAFormat);
  dummyPlanar.needsUpdate = true;

  const boatPosArr: THREE.Vector4[] = [];
  const boatDirArr: THREE.Vector4[] = [];
  for (let i = 0; i < MAX_WATER_BOATS; i++) {
    boatPosArr.push(new THREE.Vector4(0, -99999, 1, 0));
    boatDirArr.push(new THREE.Vector4(0, -1, 2, 0));
  }

  const uni = {
    uTime: { value: 0 },
    uDepth: { value: depthT },
    uNormA: { value: normTexA },
    uNormB: { value: normTexB },
    uB: { value: new THREE.Vector4(bx, bz, bw, bh) },
    uSunDir: { value: new THREE.Vector3(-0.45, 0.55, -0.7).normalize() },
    uSunCol: { value: new THREE.Color(1.0, 0.88, 0.68) },
    uMoonDir: { value: new THREE.Vector3(0.45, 0.42, 0.78).normalize() },
    uPlanarTex: { value: dummyPlanar as THREE.Texture },
    uPlanarMat: { value: new THREE.Matrix4() },
    uPlanarMix: { value: 0.0 },
    uWaterTier: { value: 2.0 },
    uWaveAmp: { value: 1.0 },
    uRainK: { value: 0.0 },
    uStormK: { value: 0.0 },
    uCloudK: { value: 0.0 },
    uNightK: { value: 0.0 },
    uBoatPos: { value: boatPosArr },
    uBoatDir: { value: boatDirArr },
    uBoatCount: { value: 0 },
  };

  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uni);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', VERT_COMMON)
      .replace('#include <begin_vertex>', VERT_BEGIN)
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader =
      'vec3 vWNrm;\nfloat vWaterFoam;\nfloat vWaterDep;\nfloat vRiverMask;\nfloat vBoatShadow;\n' +
      sh.fragmentShader
        .replace('#include <common>', FRAG_COMMON)
        .replace('vec4 diffuseColor = vec4( diffuse, opacity );', FRAG_DIFFUSE)
        .replace('#include <normal_fragment_maps>', FRAG_NORMAL)
        .replace('#include <opaque_fragment>', FRAG_OPAQUE);
  };

  const mesh = new THREE.Mesh(g, m);
  mesh.name = 'ocean';
  mesh.receiveShadow = false;
  mesh.renderOrder = 1;
  mesh.frustumCulled = false;
  mesh.userData.keep = true;

  const ctrl: WaterController = {
    mesh,
    tick: (t) => { uni.uTime.value = t; },
    setSun: (d, c) => { uni.uSunDir.value.copy(d); if (c) uni.uSunCol.value.copy(c); },
    setPlanar: (tex, mat, mix) => { uni.uPlanarTex.value = tex ?? dummyPlanar; uni.uPlanarMat.value.copy(mat); uni.uPlanarMix.value = tex ? mix : 0; },
    setQuality: (tier) => {
      const idx = tier === 'low' ? 0 : tier === 'medium' ? 1 : tier === 'high' ? 2 : 3;
      uni.uWaterTier.value = idx;
      uni.uWaveAmp.value = idx >= 2 ? 1.0 : 0.0;
    },
    setWeather: (rainK, stormK, cloudK = 0) => {
      uni.uRainK.value = rainK;
      uni.uStormK.value = stormK;
      uni.uCloudK.value = cloudK;
    },
    setNight: (nightK, moonDir) => {
      uni.uNightK.value = nightK;
      if (moonDir) uni.uMoonDir.value.copy(moonDir);
    },
    setBoats: (boats) => {
      const n = Math.min(MAX_WATER_BOATS, boats.length);
      uni.uBoatCount.value = n;
      for (let i = 0; i < n; i++) {
        const b = boats[i];
        boatPosArr[i].set(b.x, b.z, b.halfBeam, Math.abs(b.speed));
        boatDirArr[i].set(-Math.sin(b.heading), -Math.cos(b.heading), b.halfLength, 1);
      }
      for (let i = n; i < MAX_WATER_BOATS; i++) {
        boatDirArr[i].w = 0;
      }
    },
    dispose: () => {
      g.dispose();
      m.dispose();
      depthT.dispose();
      normTexA.dispose();
      normTexB.dispose();
      dummyPlanar.dispose();
    },
  };

  mesh.userData.waterCtrl = ctrl;
  return ctrl;
}
