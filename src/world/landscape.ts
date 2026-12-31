/**
 * WORLD REBUILD: the landscape round the playable land. The whole mainland + Billionaire Island now lie inside the terrain
 * chunk grid (INNER, 256 m chunks streamed by cityScene.ts), surrounded by an OCEAN to the horizon: one opaque plane with
 * depth-tinted water (turquoise shallows -> deep blue), shore foam and animated wave normals, all in one cheap shader (no
 * reflection pass, no transparency sorting). The seabed outside INNER is never visible under the opaque ocean, so there is no
 * outer terrain ring any more. Pure procedural geometry: nothing to download.
 */
import * as THREE from 'three';
import { natY, WATER_Y } from './geo/region';
import { sm } from './geo/math';
import { areaAt } from './geo/region';
import { mountainTrailNear, MOUNTAIN_SUMMIT } from './mountainData';

/** the terrain chunk grid (256 m chunks) covering every bit of land */
export const CHUNK = 256;
export const INNER = { x0: -2048, x1: 3328, z0: -2304, z1: 1536 };
/** the ocean plane / depth texture bounds */
export const OUTER = { x0: -6000, x1: 6000, z0: -6200, z1: 5400 };
/** ground height anywhere outside the chunk grid (open sea: natural seabed) */
export function outerY(x: number, z: number): number { return natY(x, z); }

// WORLD POLISH: tuned for the neutral lawn detail map (linear mean 0.55): a maintained lawn green, drier on high ground
const C = { grass: new THREE.Color('#8aa95e'), dry: new THREE.Color('#b0a96a'), rock: new THREE.Color('#867e75'), cliff: new THREE.Color('#6b6660'), snow: new THREE.Color('#edf3f8'), dirt: new THREE.Color('#8b6b49'), mud: new THREE.Color('#5b4633'), gravel: new THREE.Color('#9a9389'), alpineForest: new THREE.Color('#426b38'), sand: new THREE.Color('#dccb9c'), park: new THREE.Color('#7cb257'), forest: new THREE.Color('#5b8a42'), paved: new THREE.Color('#b9b2a6'), port: new THREE.Color('#9a958c'), wetSand: new THREE.Color('#b8a679'), seabed: new THREE.Color('#7d8c7a') };
/** ground colour from height + slope + land use */
export function groundColor(out: THREE.Color, x: number, z: number, y: number, slope: number): THREE.Color {
  out.copy(C.grass).lerp(C.dry, sm(8, 60, y) * 0.5); out.lerp(C.rock, Math.max(sm(0.45, 0.9, slope), sm(85, 110, y) * 0.6));
  out.lerp(C.sand, sm(1.6, 0.2, y) * sm(0.9, 0.2, slope)); out.lerp(C.wetSand, sm(-0.6, -1.6, y)); out.lerp(C.seabed, sm(-2.5, -6, y));
  if (x > 1280 && y > 6) {
    // Mount Price Ridge elevation zones: lush alpine forest -> rocky granite cliffs -> snow-capped peak
    out.lerp(C.alpineForest, sm(14, 48, y) * (1 - sm(182, 256, y)) * 0.72);
    out.lerp(C.cliff, Math.max(sm(0.38, 0.78, slope) * 0.85, sm(190, 268, y) * 0.65));
    out.lerp(C.snow, sm(286, 342, y) * (1 - sm(0.55, 0.92, slope) * 0.65));
    if (Math.hypot(x - MOUNTAIN_SUMMIT.x, z - MOUNTAIN_SUMMIT.z) < MOUNTAIN_SUMMIT.deckRadius + 4) out.lerp(C.paved, 0.85);
    const tr = mountainTrailNear(x, z, 7);
    if (tr && tr.d <= tr.trail.width * 0.62) {
      const tc = tr.trail.surface === 'mud' ? C.mud : tr.trail.surface === 'gravel' ? C.gravel : tr.trail.surface === 'rock' ? C.cliff : C.dirt;
      out.lerp(tc, 0.85);
    }
  }
  if (y > 0.3) { const a = areaAt(x, z); if (a) { const k = a.kind; if (k === 'park' || k === 'golf') out.lerp(C.park, 0.8); else if (k === 'forest') out.lerp(C.forest, 0.7); else if (k === 'beach' || k === 'marina') out.lerp(C.sand, 0.85); else if (k === 'plaza') out.lerp(C.paved, 0.85); else if (k === 'port' || k === 'industrial') out.lerp(C.port, 0.75); } }
  return out;
}

/** ocean: depth-tinted, foamy at the shore, animated normals; one draw, opaque */
export function buildOcean(heightAt: (x: number, z: number) => number): { mesh: THREE.Mesh; tick(t: number): void; setSun(d: THREE.Vector3, c?: THREE.Color): void; setPlanar(tex: THREE.Texture | null, mat: THREE.Matrix4, mix: number): void; dispose(): void } {
  const W = 384, H = 384; const data = new Uint8Array(W * H * 4);
  const bx = INNER.x0 - 300, bz = INNER.z0 - 300, bw = INNER.x1 - INNER.x0 + 600, bh = INNER.z1 - INNER.z0 + 600;
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { const x = bx + ((i + 0.5) / W) * bw, z = bz + ((j + 0.5) / H) * bh; const inner = x > INNER.x0 && x < INNER.x1 && z > INNER.z0 && z < INNER.z1;
    const d = Math.max(0, WATER_Y - heightAt(x, z)); const k = (j * W + i) * 4; data[k] = Math.min(255, Math.round((d / 40) * 255)); data[k + 1] = inner ? 255 : 0; data[k + 3] = 255; }
  const depthT = new THREE.DataTexture(data, W, H, THREE.RGBAFormat); depthT.magFilter = THREE.LinearFilter; depthT.minFilter = THREE.LinearFilter; depthT.needsUpdate = true;
  const g = new THREE.PlaneGeometry(OUTER.x1 - OUTER.x0, OUTER.z1 - OUTER.z0, 1, 1); g.rotateX(-Math.PI / 2); g.translate((OUTER.x0 + OUTER.x1) / 2, WATER_Y, (OUTER.z0 + OUTER.z1) / 2);
  const m = new THREE.MeshStandardMaterial({ color: '#1e6f93', roughness: 0.07, metalness: 0.0, envMapIntensity: 1.6 }); // gfx upgrade: glossier water
  const dummyPlanar = new THREE.DataTexture(new Uint8Array([120, 160, 200, 255]), 1, 1, THREE.RGBAFormat); dummyPlanar.needsUpdate = true;
  const uni = { uTime: { value: 0 }, uDepth: { value: depthT }, uB: { value: new THREE.Vector4(bx, bz, bw, bh) }, uSunDir: { value: new THREE.Vector3(-0.45, 0.55, -0.7).normalize() }, uSunCol: { value: new THREE.Color(1.0, 0.86, 0.66) }, uPlanarTex: { value: dummyPlanar as THREE.Texture }, uPlanarMat: { value: new THREE.Matrix4() }, uPlanarMix: { value: 0.0 } };
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uni);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWPos;').replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = 'vec3 vWNrm;\n' + sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vWPos; uniform float uTime; uniform sampler2D uDepth; uniform vec4 uB; uniform vec3 uSunDir; uniform vec3 uSunCol; uniform sampler2D uPlanarTex; uniform mat4 uPlanarMat; uniform float uPlanarMix;')
      .replace('vec4 diffuseColor = vec4( diffuse, opacity );', `vec2 duv = (vWPos.xz - uB.xy) / uB.zw; vec4 dd = texture2D(uDepth, clamp(duv, 0.0, 1.0)); float dep = (duv.x < 0.0 || duv.x > 1.0 || duv.y < 0.0 || duv.y > 1.0) ? 40.0 : dd.r * 40.0;
        vec3 shallow = vec3(0.24, 0.66, 0.68), mid = vec3(0.09, 0.42, 0.55), deep = vec3(0.03, 0.17, 0.30);
        vec3 wc = mix(shallow, mid, smoothstep(0.3, 4.0, dep)); wc = mix(wc, deep, smoothstep(4.0, 26.0, dep));
        float fo = (1.0 - smoothstep(0.05, 0.9, dep)) * (0.55 + 0.45 * sin(uTime * 1.6 + vWPos.x * 0.35 + vWPos.z * 0.27)); wc = mix(wc, vec3(0.93, 0.96, 0.97), clamp(fo, 0.0, 1.0) * 0.85);
        vec4 diffuseColor = vec4(wc, opacity);`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        { vec2 p = vWPos.xz; float t = uTime; vec2 gr = vec2(0.0);
          gr += vec2(0.13, 0.05) * cos(dot(p, vec2(0.13, 0.05)) * 1.0 + t * 1.3) * 0.9;
          gr += vec2(-0.07, 0.17) * cos(dot(p, vec2(-0.07, 0.17)) + t * 1.7) * 0.7;
          gr += vec2(0.31, -0.23) * cos(dot(p, vec2(0.31, -0.23)) + t * 2.6) * 0.35;
          gr += vec2(-0.52, -0.41) * cos(dot(p, vec2(-0.52, -0.41)) + t * 3.4) * 0.18;
          float fade = 1.0 - smoothstep(150.0, 1400.0, length(vWPos - cameraPosition)); vec3 nw = normalize(vec3(-gr.x * fade, 1.0, -gr.y * fade));
          normal = normalize((viewMatrix * vec4(nw, 0.0)).xyz); vWNrm = nw; }`)
      .replace('#include <opaque_fragment>', `
{
  // gfx upgrade: Fresnel sky reflection (environment map) + warm sun glitter path on the animated ripples
  vec3 Vw = normalize(cameraPosition - vWPos); vec3 Nw = normalize(vWNrm);
  float fres = 0.02 + 0.98 * pow(1.0 - clamp(dot(Vw, Nw), 0.0, 1.0), 5.0);
  vec3 Rw = reflect(-Vw, Nw); Rw.y = abs(Rw.y);
  #if defined( USE_ENVMAP ) && defined( ENVMAP_TYPE_CUBE_UV )
    vec3 Rv = normalize((viewMatrix * vec4(Rw, 0.0)).xyz);
    vec3 skyR = textureCubeUV(envMap, Rv, 0.08).rgb;
  #else
    vec3 skyR = vec3(0.45, 0.62, 0.82);
  #endif
  vec3 reflCol = skyR;
  if (uPlanarMix > 0.01) {
    vec4 rp = uPlanarMat * vec4(vWPos, 1.0);
    if (rp.w > 0.001) {
      vec2 ruv = rp.xy / rp.w + Nw.xz * 0.032;
      if (ruv.x > 0.01 && ruv.x < 0.99 && ruv.y > 0.01 && ruv.y < 0.99) {
        vec3 plC = texture2D(uPlanarTex, ruv).rgb;
        plC = mix(plC / 12.92, pow((plC + 0.055) / 1.055, vec3(2.4)), step(0.04045, plC));
        reflCol = mix(skyR, plC, clamp(uPlanarMix, 0.0, 0.9));
      }
    }
  }
  outgoingLight = mix(outgoingLight, reflCol, clamp(fres * (0.55 + 0.25 * uPlanarMix), 0.0, 0.82));
  vec3 Hw = normalize(Vw + normalize(uSunDir));
  float sp = pow(max(dot(Nw, Hw), 0.0), 220.0) * 2.4 + pow(max(dot(Nw, Hw), 0.0), 36.0) * 0.08;
  outgoingLight += uSunCol * sp * step(0.0, uSunDir.y);
}
#include <opaque_fragment>`);
  };
  const mesh = new THREE.Mesh(g, m); mesh.name = 'ocean'; mesh.receiveShadow = false; mesh.renderOrder = 1; mesh.userData.keep = true;
  return { mesh, tick: (t) => { uni.uTime.value = t; }, setSun: (d: THREE.Vector3, c?: THREE.Color) => { uni.uSunDir.value.copy(d); if (c) uni.uSunCol.value.copy(c); }, setPlanar: (tex, mat, mix) => { uni.uPlanarTex.value = tex ?? dummyPlanar; uni.uPlanarMat.value.copy(mat); uni.uPlanarMix.value = tex ? mix : 0; }, dispose: () => { g.dispose(); m.dispose(); depthT.dispose(); dummyPlanar.dispose(); } };
}
