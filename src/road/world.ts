/**
 * THE 3D WORLD BELOW (David, Nov 25 2026 1:27 PM: "build a real 3D ground world per zone under and around the road").
 * A streamed, recycled world you fly over: a big ground plane (zone palette, fields, lots, town lights, sea), the neon
 * road ribbon with moving headlights, and instanced props in chunks that are regenerated as they scroll in ahead:
 * CC0 tevy.dev trees (olive, Scots pine) and boats (speedboat, sailing yacht), plus procedural palms, houses, mansions
 * (lit pools), towers and street lamps, all with lit windows at night. Fog and haze give depth; the painted plate is
 * only the far sky / horizon backdrop. Cost: ~12 draw calls whatever the count (one InstancedMesh per prop part), no
 * per-frame allocation; chunks re-randomise deterministically (same place = same props), and the whole world is
 * moved in small steps from a floating origin so float precision never shakes it, however far you fly.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

type Water = 'none' | 'coast' | 'islands' | 'lakes';
interface ZoneWorld {
  ground: [number, number]; water: Water; town: number; lights: number; poles: boolean; fences: boolean; docks: number;
  olive: number; pine: number; palm: number; houses: number; mansions: number; towers: number; towerH: [number, number]; boats: number; lamps: boolean;
  /** roadside life (David, Nov 25 6:44 PM): what lines the road in this zone */
  life?: Life;
}
type Life = 'farm' | 'town' | 'suburb' | 'beach' | 'city' | 'estate';
/** what grows and stands in each zone (per 150 m chunk, across ±420 m) */
export const WORLD_ZONES: Record<string, ZoneWorld> = {
  backroads: { life: 'farm', poles: true, fences: true, docks: 0, ground: [0x16120e, 0x1d1a10], water: 'none', town: 0.12, lights: 0.35, olive: 8, pine: 16, palm: 0, houses: 3, mansions: 0, towers: 0, towerH: [0, 0], boats: 0, lamps: false },
  'road-town': { life: 'town', poles: true, fences: false, docks: 0, ground: [0x121417, 0x1a1720], water: 'none', town: 0.45, lights: 0.7, olive: 12, pine: 12, palm: 0, houses: 22, mansions: 0, towers: 2, towerH: [14, 30], boats: 0, lamps: true },
  suburbs: { life: 'suburb', poles: true, fences: false, docks: 0, ground: [0x101611, 0x181c18], water: 'none', town: 0.55, lights: 0.8, olive: 18, pine: 6, palm: 2, houses: 34, mansions: 1, towers: 0, towerH: [0, 0], boats: 0, lamps: true },
  coast: { life: 'beach', poles: false, fences: false, docks: 3, ground: [0x1c1714, 0x2a2219], water: 'coast', town: 0.45, lights: 0.8, olive: 4, pine: 0, palm: 20, houses: 18, mansions: 2, towers: 3, towerH: [20, 45], boats: 8, lamps: true },
  uptown: { life: 'city', poles: false, fences: false, docks: 0, ground: [0x15131c, 0x1d1a26], water: 'none', town: 0.7, lights: 1, olive: 6, pine: 0, palm: 12, houses: 14, mansions: 0, towers: 14, towerH: [24, 80], boats: 0, lamps: true },
  'road-city': { life: 'city', poles: false, fences: false, docks: 0, ground: [0x14121c, 0x1c1826], water: 'none', town: 0.9, lights: 1.2, olive: 2, pine: 0, palm: 6, houses: 0, mansions: 0, towers: 30, towerH: [40, 190], boats: 0, lamps: true },
  checkpoint: { life: 'city', poles: false, fences: false, docks: 0, ground: [0x17131c, 0x211a26], water: 'none', town: 0.8, lights: 1.1, olive: 4, pine: 0, palm: 16, houses: 0, mansions: 6, towers: 16, towerH: [40, 150], boats: 0, lamps: true },
  'mansion-menu': { life: 'estate', poles: false, fences: true, docks: 2, ground: [0x0f1710, 0x172116], water: 'lakes', town: 0.3, lights: 0.8, olive: 10, pine: 8, palm: 14, houses: 0, mansions: 10, towers: 0, towerH: [0, 0], boats: 3, lamps: true },
  island: { life: 'estate', poles: false, fences: false, docks: 4, ground: [0x1d1912, 0x26301c], water: 'islands', town: 0.3, lights: 0.9, olive: 0, pine: 0, palm: 30, houses: 10, mansions: 7, towers: 0, towerH: [0, 0], boats: 9, lamps: true },
  riches: { life: 'estate', poles: false, fences: false, docks: 3, ground: [0x1b1710, 0x262012], water: 'lakes', town: 0.4, lights: 1.2, olive: 6, pine: 0, palm: 20, houses: 0, mansions: 12, towers: 2, towerH: [60, 120], boats: 4, lamps: true },
};
const CHUNK = 150, SLOTS = 12, SPREAD = 420, PERIOD = 30000, ROAD_HALF = 15, BEND_MAX = 700;
/** bend offset (m) at world z, the same formula as the GLSL bend() */
export function bendAt(z: number, k: { x: number; y: number }): [number, number] { const a = Math.min(BEND_MAX, Math.max(0, -z)); return [k.x * a * a, k.y * a * a]; }

// ---- the same small-number hash in JS and GLSL (exact enough in float32: no sin of big numbers)
const fract = (v: number) => v - Math.floor(v);
function hash12(x: number, y: number): number { let px = fract(x * 0.1031), py = fract(y * 0.103); const d = px * (py + 33.33) + py * (px + 33.33); px += d; py += d; return fract((px + py) * px); }
const GLSL_COMMON = `
// the curved road (David, Nov 25 4:06 PM): everything ahead of you bends sideways (curves) and up / down (hills) with the
// square of its distance, capped far ahead; you are always at the bend's start so the ride never leaves the road
uniform vec2 bendK;
vec3 bend(vec3 w){ float a = clamp(-w.z, 0.0, ${BEND_MAX}.0); return w + vec3(bendK.x * a * a, bendK.y * a * a, 0.0); }
float hash12(vec2 c){ vec2 p = fract(c * vec2(0.1031, 0.103)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }
// islands: signed distance to the nearest island shore (m, negative on land) and the raised terrain on it
float islandD(vec2 q){
  float cs = 520.0; vec2 cell = floor(q / cs); float dm = 1e5;
  for (int i = -1; i <= 1; i++) for (int j = -1; j <= 1; j++) {
    vec2 c = cell + vec2(float(i), float(j)); float h = hash12(c + 17.0);
    vec2 ctr = (c + 0.5) * cs + (vec2(hash12(c + 3.1), hash12(c + 8.7)) - 0.5) * cs * 0.45;
    if (h < 0.22) continue; float r = 50.0 + h * h * 230.0; vec2 dq = q - ctr; float ang = atan(dq.y, dq.x);
    float wob = r * (0.12 * sin(ang * 3.0 + h * 20.0) + 0.07 * sin(ang * 7.0 + h * 9.0));
    dm = min(dm, length(dq) - r - wob);
  }
  return dm;
}
// water: 0 land, 1 water (pattern coords: x across, z along the road, z already wrapped to the period)
float waterAt(vec2 q, float mode){
  if (mode < 0.5) return 0.0;
  if (abs(q.x) < ${ROAD_HALF + 3}.0) return 0.0; // the road always has land (a causeway over water)
  if (mode < 1.5) return step(110.0 + 60.0 * sin(q.y * 0.0021), q.x); // coast: sea on the right
  if (mode < 2.5) return step(0.0, islandD(q));
  float cs = mode < 2.5 ? 520.0 : 640.0; vec2 cell = floor(q / cs);
  float land = 0.0, lake = 0.0;
  for (int i = -1; i <= 1; i++) for (int j = -1; j <= 1; j++) {
    vec2 c = cell + vec2(float(i), float(j)); float h = hash12(c + 17.0);
    vec2 ctr = (c + 0.5) * cs + (vec2(hash12(c + 3.1), hash12(c + 8.7)) - 0.5) * cs * 0.45;
    float r = mode < 2.5 ? 80.0 + h * 140.0 : 40.0 + h * 90.0;
    float d = length(q - ctr) - r;
    if (mode < 2.5) land = max(land, step(d, 0.0)); else if (h > 0.45) lake = max(lake, step(d, 0.0));
  }
  return mode < 2.5 ? 1.0 - land : lake;
}
float terrainH(vec2 q, float mode){
  if (mode < 1.5 || mode > 2.5) return 0.0;
  float d = islandD(q); if (d > 0.0) return 0.0;
  float hill = smoothstep(0.0, 90.0, -d); float bumps = 0.6 + 0.4 * sin(q.x * 0.021 + 1.3) * sin(q.y * 0.017 + 0.4);
  return (1.2 * smoothstep(0.0, 14.0, -d) + 16.0 * hill * hill * bumps) * smoothstep(${ROAD_HALF + 5}.0, ${ROAD_HALF + 30}.0, abs(q.x));
}`;
function waterAtJS(x: number, z: number, mode: number): number {
  if (mode < 0.5 || Math.abs(x) < ROAD_HALF + 3) return 0;
  if (mode < 1.5) return x >= 110 + 60 * Math.sin(z * 0.0021) ? 1 : 0;
  if (mode < 2.5) return islandDJS(x, z) > 0 ? 1 : 0;
  const cs = mode < 2.5 ? 520 : 640; const cx = Math.floor(x / cs), cz = Math.floor(z / cs); let land = 0, lake = 0;
  for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
    const a = cx + i, b = cz + j; const h = hash12(a + 17, b + 17);
    const ox = (a + 0.5) * cs + (hash12(a + 3.1, b + 3.1) - 0.5) * cs * 0.45, oz = (b + 0.5) * cs + (hash12(a + 8.7, b + 8.7) - 0.5) * cs * 0.45;
    const r = mode < 2.5 ? 80 + h * 140 : 40 + h * 90; const d = Math.hypot(x - ox, z - oz) - r;
    if (mode < 2.5) { if (d <= 0) land = 1; } else if (h > 0.45 && d <= 0) lake = 1;
  }
  return mode < 2.5 ? 1 - land : lake;
}
function islandDJS(x: number, z: number): number {
  const cs = 520; const cx = Math.floor(x / cs), cz = Math.floor(z / cs); let dm = 1e5;
  for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
    const a = cx + i, b = cz + j; const h = hash12(a + 17, b + 17);
    const ox = (a + 0.5) * cs + (hash12(a + 3.1, b + 3.1) - 0.5) * cs * 0.45, oz = (b + 0.5) * cs + (hash12(a + 8.7, b + 8.7) - 0.5) * cs * 0.45;
    if (h < 0.22) continue; const r = 50 + h * h * 230; const ang = Math.atan2(z - oz, x - ox); const wob = r * (0.12 * Math.sin(ang * 3 + h * 20) + 0.07 * Math.sin(ang * 7 + h * 9));
    dm = Math.min(dm, Math.hypot(x - ox, z - oz) - r - wob);
  }
  return dm;
}
const sstep = (a: number, b: number, v: number) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
function terrainHJS(x: number, z: number, mode: number): number {
  if (mode < 1.5 || mode > 2.5) return 0;
  const d = islandDJS(x, z); if (d > 0) return 0;
  const hill = sstep(0, 90, -d); const bumps = 0.6 + 0.4 * Math.sin(x * 0.021 + 1.3) * Math.sin(z * 0.017 + 0.4);
  return (1.2 * sstep(0, 14, -d) + 16 * hill * hill * bumps) * sstep(ROAD_HALF + 5, ROAD_HALF + 30, Math.abs(x));
}
const WATER_MODE: Record<Water, number> = { none: 0, coast: 1, islands: 2, lakes: 3 };
const modP = (v: number) => ((v % PERIOD) + PERIOD) % PERIOD;

const FOG_PARS_V = '#include <fog_pars_vertex>'; const FOG_PARS_F = '#include <fog_pars_fragment>';

export function createWorld(load: (url: string) => Promise<any>, base: string, maxAniso: number) {
  const group = new THREE.Group(); group.visible = false;
  const props = new THREE.Group(); group.add(props);
  const travelU = { value: 0 }; const timeU = { value: 0 };
  /** the curve / hill amount (see bend()), shared by every world material */
  const bendU = { value: new THREE.Vector2() };
  /** the group's offset (ground mode puts your lane under you): pattern coords are world - off */
  const offU = { value: new THREE.Vector3() };
  /** the sky the water reflects (copied from sky.ts per zone) */
  const envU = { sunDir: { value: new THREE.Vector3(0, 0.05, -1) }, sunCol: { value: new THREE.Color(0xffa060) }, skyHaze: { value: new THREE.Color(0x904870) }, skyMid: { value: new THREE.Color(0x3a1c5e) } };
  /** bend a stock (Standard / Basic) material too: patch its vertex projection, give it its own program */
  const bendMat = <T extends THREE.Material>(m: T, extra?: (sh: any) => void): T => {
    m.onBeforeCompile = (sh: any) => {
      sh.uniforms.bendK = bendU;
      sh.vertexShader = `uniform vec2 bendK;\nvec3 bend(vec3 w){ float a = clamp(-w.z, 0.0, ${BEND_MAX}.0); return w + vec3(bendK.x * a * a, bendK.y * a * a, 0.0); }\n` + sh.vertexShader.replace('#include <project_vertex>', `vec4 mvPosition = vec4( transformed, 1.0 );
#ifdef USE_INSTANCING
mvPosition = instanceMatrix * mvPosition;
#endif
vec4 bwp = modelMatrix * mvPosition; bwp.xyz = bend(bwp.xyz); mvPosition = viewMatrix * bwp; gl_Position = projectionMatrix * mvPosition;`);
      extra?.(sh);
    };
    m.customProgramCacheKey = () => 'bend' + (extra ? m.name : ''); return m;
  };
  let zone = WORLD_ZONES['road-town']; let zoneName = 'road-town';
  const zoneU = { ground0: { value: new THREE.Color() }, ground1: { value: new THREE.Color() }, waterMode: { value: 0 }, town: { value: 0.5 }, lights: { value: 1 } };

  // ---- ground: fields / lots / sea, lit blocks in town areas, all in pattern space so it scrolls with the road
  const groundMat = new THREE.ShaderMaterial({
    fog: true, uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {}]),
    vertexShader: `${FOG_PARS_V}\nuniform float travel; uniform float waterMode; uniform vec3 off; varying vec3 vW;\n${GLSL_COMMON}\nvoid main(){ vec4 w = modelMatrix * vec4(position, 1.0); vec2 q = vec2(w.x - off.x, mod(w.z - travel, ${PERIOD}.0)); w.y += terrainH(q, waterMode); vW = w.xyz; w.xyz = bend(w.xyz); vec4 mvPosition = viewMatrix * w; gl_Position = projectionMatrix * mvPosition;\n#include <fog_vertex>\n}`,
    fragmentShader: `${FOG_PARS_F}\nuniform vec3 off; uniform vec3 sunDir; uniform vec3 sunCol; uniform vec3 skyHaze; uniform vec3 skyMid; uniform vec3 ground0; uniform vec3 ground1; uniform float waterMode; uniform float town; uniform float lights; uniform float travel; uniform float time; uniform float bgFade; varying vec3 vW;
${GLSL_COMMON}
float vnoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash12(i), hash12(i + vec2(1.0, 0.0)), f.x), mix(hash12(i + vec2(0.0, 1.0)), hash12(i + vec2(1.0, 1.0)), f.x), f.y); }
void main(){
  vec2 q = vec2(vW.x - off.x, mod(vW.z - travel, ${PERIOD}.0));
  float px = length(fwidth(q));
  vec3 nrm = normalize(cross(dFdx(vW), dFdy(vW))); if (nrm.y < 0.0) nrm = -nrm;
  float wtr = waterAt(q, waterMode);
  // fields and lots: patchwork of plots, darker hedges between them
  vec2 lot = floor(q / 60.0); float lh = hash12(lot + 40.0); vec2 lf = fract(q / 60.0);
  vec3 col = mix(ground0, ground1, lh) * (0.8 + 0.4 * vnoise(q * 0.02));
  float hedge = 1.0 - smoothstep(0.0, 0.02 + px / 60.0, min(min(lf.x, 1.0 - lf.x), min(lf.y, 1.0 - lf.y)));
  col *= 1.0 - 0.35 * hedge;
  // towns: lit windows / porch lights in blocks, street grid glow
  float tn = smoothstep(1.0 - town, 1.0 - town + 0.3, vnoise(q * 0.004 + 9.0)) * (1.0 - wtr);
  vec2 b = fract(q / 30.0) - 0.5; vec2 bc = floor(q / 30.0); float bh = hash12(bc + 2.0);
  float lamp = smoothstep(0.05 + px / 30.0, 0.0, length(b - (vec2(hash12(bc + 5.0), hash12(bc + 7.0)) - 0.5) * 0.6)) * step(0.45, bh);
  float street = 1.0 - smoothstep(0.0, 0.03 + px / 30.0, min(abs(b.x), abs(b.y)) - 0.46);
  float near = 1.0 - smoothstep(4.0, 14.0, px);
  vec3 warm = mix(vec3(1.0, 0.7, 0.4), vec3(0.8, 0.6, 1.0), step(0.8, bh));
  col += tn * lights * mix(vec3(0.9, 0.6, 0.5) * 0.035, warm * lamp * 1.3 + vec3(1.0, 0.6, 0.3) * street * 0.1, near);
  // beaches: a sand band along every shore (islands: from the exact shore distance; coast / lakes: sampled)
  float sand = 0.0; float foam = 0.0;
  if (waterMode > 1.5 && waterMode < 2.5) { float d = islandD(q); sand = (1.0 - smoothstep(10.0, 18.0, -d)) * (1.0 - wtr); foam = (1.0 - smoothstep(0.0, 3.0 + px, abs(d - 1.5 - 1.2 * sin(time * 0.8 + q.x * 0.05)))) * wtr;
    col = mix(col, mix(vec3(0.05, 0.075, 0.035), vec3(0.08, 0.1, 0.045), vnoise(q * 0.05)), smoothstep(14.0, 40.0, -d) * (1.0 - wtr)); }
  else if (waterMode > 0.5) { for (int k = 0; k < 4; k++) { float a = float(k) * 1.5708; sand += waterAt(q + vec2(cos(a), sin(a)) * 12.0, waterMode); } sand = step(0.5, sand) * (1.0 - wtr); }
  col = mix(col, vec3(0.34, 0.27, 0.19) * (0.85 + 0.3 * vnoise(q * 0.3)), sand * 0.85);
  // land lighting from the terrain slope (hills on the islands catch the low sun)
  col *= 0.75 + 0.5 * max(0.0, dot(nrm, normalize(vec3(sunDir.x, 0.6, sunDir.z)))) * (1.0 - wtr);
  col += sunCol * 0.06 * max(0.0, dot(nrm, sunDir)) * (1.0 - wtr);
  // water: wave normals (fading with distance), fresnel sky reflection, a specular sun streak
  if (wtr > 0.0) {
    float dist = length(cameraPosition - vW); float amp = 1.0 - smoothstep(150.0, 2500.0, dist);
    vec2 wq = q * 0.08 + vec2(time * 0.05, time * 0.13);
    float h0 = vnoise(wq), hx = vnoise(wq + vec2(0.05, 0.0)), hz = vnoise(wq + vec2(0.0, 0.05));
    vec2 wq2 = q * 0.31 + vec2(-time * 0.11, time * 0.2); float g0 = vnoise(wq2), gx = vnoise(wq2 + vec2(0.05, 0.0)), gz = vnoise(wq2 + vec2(0.0, 0.05));
    vec3 wn = normalize(vec3(-((hx - h0) + 0.6 * (gx - g0)) * 3.2 * amp, 1.0, -((hz - h0) + 0.6 * (gz - g0)) * 3.2 * amp));
    vec3 v = normalize(cameraPosition - vW); vec3 r = reflect(-v, wn); r.y = abs(r.y);
    float fres = 0.04 + 0.96 * pow(1.0 - max(dot(v, wn), 0.0), 5.0);
    vec3 sky = mix(skyHaze, skyMid, smoothstep(0.0, 0.6, r.y)) * 0.85;
    vec3 deep = vec3(0.01, 0.025, 0.06) + vec3(0.0, 0.04, 0.06) * (1.0 - smoothstep(0.0, 40.0, dist * 0.02));
    vec3 sea = mix(deep, sky, fres * 0.9);
    float sd = max(dot(r, sunDir), 0.0);
    sea += sunCol * (pow(sd, 400.0) * 6.0 + pow(sd, 40.0) * 0.5) * (0.4 + 0.6 * amp);
    // night lights on the water: the town glow reflected
    sea += vec3(1.0, 0.6, 0.35) * 0.05 * town * lights * amp * pow(vnoise(q * vec2(0.3, 0.05)), 4.0);
    sea += vec3(0.8, 0.85, 0.9) * foam * 0.35;
    col = mix(col, sea, wtr);
  }
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  ${'#include <fog_fragment>'}
  // painted-backdrop mode: the far ground dissolves into the HD painting's horizon instead of a fog wall (David 6:50 PM)
  #ifdef USE_FOG
  gl_FragColor.a = 1.0 - bgFade * smoothstep(fogNear + (fogFar - fogNear) * 0.3, fogFar, vFogDepth);
  #endif
}` });
  groundMat.extensions = { derivatives: true } as any;
  const bgFadeU = { value: 0 };
  Object.assign(groundMat.uniforms, zoneU, envU, { travel: travelU, time: timeU, bendK: bendU, off: offU, bgFade: bgFadeU }); groundMat.transparent = true;
  // a geometric grid: ~0.5 m cells under you growing to km-wide cells at the horizon, so terrain and the bend have
  // vertices where they are seen (30 km across, 160 x 160 cells, one draw call)
  const groundGeo = (() => {
    const N = 160, A = 9.42, B = 8.06; const g = new THREE.PlaneGeometry(2, 2, N, N); const pa = g.attributes.position as THREE.BufferAttribute;
    const f = (u: number) => Math.sign(u) * A * (Math.exp(B * Math.abs(u)) - 1);
    for (let i = 0; i < pa.count; i++) pa.setXY(i, f(pa.getX(i)), f(pa.getY(i)));
    return g.rotateX(-Math.PI / 2);
  })();
  const ground = new THREE.Mesh(groundGeo, groundMat); ground.frustumCulled = false; group.add(ground);

  // ---- the neon road ribbon (asphalt, magenta / cyan edge lines, dashes, moving headlights + tail lights)
  const roadMat = new THREE.ShaderMaterial({
    fog: true, uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {}]),
    vertexShader: `${FOG_PARS_V}\nuniform vec2 bendK; varying vec3 vW; vec3 bend(vec3 w){ float a = clamp(-w.z, 0.0, ${BEND_MAX}.0); return w + vec3(bendK.x * a * a, bendK.y * a * a, 0.0); }\nvoid main(){ vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; w.xyz = bend(w.xyz); vec4 mvPosition = viewMatrix * w; gl_Position = projectionMatrix * mvPosition;\n#include <fog_vertex>\n}`,
    fragmentShader: `${FOG_PARS_F}\nuniform float travel; uniform float time; uniform float lampsOn; uniform vec3 off; varying vec3 vW;
float hash11(float n){ return fract(fract(n * 0.1031) * (fract(n * 0.1031) + 33.33) * 1.7); }
void main(){
  float x = vW.x - off.x; float z = mod(vW.z - travel, 3000.0); float px = fwidth(x);
  vec3 col = vec3(0.05, 0.04, 0.08);
  float edge = abs(abs(x) - 12.5); vec3 neon = x < 0.0 ? vec3(1.0, 0.25, 0.8) : vec3(0.15, 0.9, 1.0);
  col += neon * (1.0 - smoothstep(0.0, 0.35 + px, edge)) * 2.2;
  float dash = step(0.5, fract(z / 12.0)) * (1.0 - smoothstep(0.0, 0.18 + px, abs(x)));
  col += vec3(1.0, 0.78, 0.3) * dash * 0.9;
  // white lane dashes between the two lanes each way, asphalt grain and wheel-worn tracks
  float ldash = step(0.62, fract(z / 9.0)) * (1.0 - smoothstep(0.0, 0.1 + px, abs(abs(x) - 6.0)));
  col += vec3(0.75, 0.75, 0.85) * ldash * 0.55;
  // street lamp light pools on the asphalt under every lamp (both sides, every 37.5 m, like the lamp props)
  { float lz = (fract((z - 18.75) / 37.5 + 0.5) - 0.5) * 37.5; float dx = 12.0 - abs(x); col += lampsOn * vec3(1.0, 0.62, 0.32) * 0.22 * exp(-lz * lz / 40.0 - dx * dx / 30.0); }
  col *= 0.93 + 0.1 * smoothstep(0.0, 1.0, fract(sin(dot(vec2(floor(z * 4.0), floor(x * 4.0)), vec2(12.9898, 78.233))) * 43758.5453)) * (1.0 - smoothstep(0.02, 0.2, length(vec2(fwidth(z), px))));
  col *= 1.0 - 0.18 * (1.0 - smoothstep(0.3, 1.2, abs(abs(fract((x + 12.0) / 6.0) - 0.5) * 6.0 - 1.0))); // worn wheel tracks
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  ${'#include <fog_fragment>'}
}` });
  const lampsU = { value: 1 };
  Object.assign(roadMat.uniforms, { travel: travelU, time: timeU, bendK: bendU, lampsOn: lampsU, off: offU });
  const road = new THREE.Mesh(new THREE.PlaneGeometry(28, 12000, 1, 600).rotateX(-Math.PI / 2).translate(0, 0.15, -5900), roadMat); road.frustumCulled = false; group.add(road);

  // ---- instanced props
  interface Kind { meshes: THREE.InstancedMesh[]; per: number; parts: THREE.Matrix4[] }
  const kinds: Record<string, Kind> = {};
  const facade = (roofCol: number, pool = false) => {
    const m = new THREE.ShaderMaterial({
      fog: true, uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { roofCol: { value: new THREE.Color(roofCol) }, lit: { value: 1 } }]),
      vertexShader: `${FOG_PARS_V}\nuniform vec2 bendK; vec3 bend(vec3 w){ float a = clamp(-w.z, 0.0, ${BEND_MAX}.0); return w + vec3(bendK.x * a * a, bendK.y * a * a, 0.0); }\nvarying vec3 vW; varying vec3 vN; varying float vId; void main(){ vec4 w = modelMatrix * instanceMatrix * vec4(position, 1.0); vW = w.xyz; vN = normalize(mat3(modelMatrix * instanceMatrix) * normal); vId = float(gl_InstanceID); w.xyz = bend(w.xyz); vec4 mvPosition = viewMatrix * w; gl_Position = projectionMatrix * mvPosition;\n#include <fog_vertex>\n}`,
      fragmentShader: `${FOG_PARS_F}\nuniform vec3 roofCol; uniform float lit; uniform float travel; varying vec3 vW; varying vec3 vN; varying float vId;
float h2(vec2 c){ vec2 p = fract(c * vec2(0.1031, 0.103)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }
void main(){
  vec3 n = normalize(vN); float up = n.y;
  float shade = 0.55 + 0.45 * max(0.0, dot(n, normalize(vec3(-0.4, 0.8, 0.45))));
  vec3 col = vec3(0.07, 0.06, 0.1) * shade;
  if (up > 0.5) { col = roofCol * shade; ${pool ? 'col += vec3(0.1, 0.8, 1.0) * 0.6 * step(abs(fract(vW.x * 0.02 + vId * 0.37) - 0.5), 0.18) * step(abs(fract((vW.z - travel) * 0.02) - 0.5), 0.12);' : ''} }
  else {
    float u = abs(n.x) > 0.5 ? vW.z - travel : vW.x;
    vec2 cell = vec2(floor(u / 3.2), floor(vW.y / 3.4)); vec2 f = vec2(fract(u / 3.2), fract(vW.y / 3.4));
    float win = step(0.25, f.x) * step(f.x, 0.75) * step(0.3, f.y) * step(f.y, 0.8) * step(1.2, vW.y);
    float on = step(0.42, h2(cell + vId * 1.7));
    vec3 wc = mix(vec3(1.0, 0.75, 0.42), vec3(0.6, 0.75, 1.0), step(0.72, h2(cell * 1.3 + vId)));
    col += win * on * wc * 1.3 * lit + win * (1.0 - on) * vec3(0.05, 0.05, 0.09);
  }
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  ${'#include <fog_fragment>'}
}` });
    m.uniforms.travel = travelU; m.uniforms.bendK = bendU; return m;
  };
  const box = () => new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
  const gable = () => { const g = new THREE.CylinderGeometry(0.72, 0.72, 1, 3, 1).rotateZ(Math.PI / 2).rotateX(Math.PI / 2); g.scale(1.0, 0.55, 1.0); g.translate(0, 1.1, 0); return g; };
  const houseGeo = mergeGeometries([box().toNonIndexed(), gable().toNonIndexed()]);
  const mansionGeo = mergeGeometries([new THREE.BoxGeometry(1, 0.5, 0.6).translate(0, 0.25, 0).toNonIndexed(), new THREE.BoxGeometry(0.45, 0.42, 0.5).translate(-0.18, 0.7, 0).toNonIndexed(), new THREE.BoxGeometry(0.5, 0.02, 0.35).translate(0.2, 0.01, 0.62).toNonIndexed()]);
  const towerGeo = mergeGeometries([box().toNonIndexed(), new THREE.BoxGeometry(0.7, 0.06, 0.7).translate(0, 1.03, 0).toNonIndexed()]);
  const palmGeo = (() => {
    const parts: THREE.BufferGeometry[] = [new THREE.CylinderGeometry(0.16, 0.26, 9, 5).translate(0, 4.5, 0).toNonIndexed()];
    for (let i = 0; i < 7; i++) { const f = new THREE.ConeGeometry(0.55, 4.2, 3, 1).rotateZ(Math.PI / 2 + 0.55).translate(2.0, 8.6, 0).rotateY((i / 7) * Math.PI * 2); f.scale(1, 1, 1); parts.push(f.toNonIndexed()); }
    return mergeGeometries(parts);
  })();
  const palmMat = bendMat(new THREE.MeshStandardMaterial({ color: 0x1f3a1c, roughness: 0.8, emissive: 0x06120a }));
  // utility poles with a cross-arm, split-rail fences and wooden docks (back roads / towns / shores)
  const poleGeo = mergeGeometries([new THREE.CylinderGeometry(0.13, 0.18, 10, 5).translate(0, 5, 0).toNonIndexed(), new THREE.BoxGeometry(2.6, 0.16, 0.16).translate(0, 9.2, 0).toNonIndexed(), new THREE.BoxGeometry(1.6, 0.12, 0.12).translate(0, 8.4, 0).toNonIndexed()]);
  const fenceGeo = mergeGeometries([0, 1, 2, 3].map((i) => new THREE.BoxGeometry(0.14, 1.2, 0.14).translate(0, 0.6, -6 + i * 4).toNonIndexed()).concat([new THREE.BoxGeometry(0.07, 0.1, 12).translate(0, 0.55, 0).toNonIndexed(), new THREE.BoxGeometry(0.07, 0.1, 12).translate(0, 1.0, 0).toNonIndexed()]));
  const dockGeo = mergeGeometries([new THREE.BoxGeometry(34, 0.3, 3.6).translate(15, 0.9, 0).toNonIndexed(), ...[0, 1, 2, 3, 4, 5].flatMap((i) => [new THREE.CylinderGeometry(0.18, 0.18, 2.6, 4).translate(-1 + i * 6.4, 0, 1.6).toNonIndexed(), new THREE.CylinderGeometry(0.18, 0.18, 2.6, 4).translate(-1 + i * 6.4, 0, -1.6).toNonIndexed()]), new THREE.BoxGeometry(6, 0.3, 9).translate(33, 0.9, 0).toNonIndexed()]);
  const woodMat = bendMat(new THREE.MeshStandardMaterial({ color: 0x3a2a1e, roughness: 0.9, emissive: 0x0a0604 }));
  const lampGeo = mergeGeometries([new THREE.CylinderGeometry(0.12, 0.16, 8, 4).translate(0, 4, 0).toNonIndexed(), new THREE.BoxGeometry(1.6, 0.25, 0.4).translate(0.7, 8, 0).toNonIndexed()]);
  const lampHead = new THREE.BoxGeometry(1.1, 0.12, 0.45).translate(1.25, 7.82, 0);
  const add = (name: string, geos: [THREE.BufferGeometry, THREE.Material, THREE.Matrix4?][], per: number) => {
    const cap = per * SLOTS; const meshes = geos.map(([g, m]) => { const im = new THREE.InstancedMesh(g, m, cap); im.frustumCulled = false; im.count = 0; im.instanceMatrix.setUsage(THREE.DynamicDrawUsage); props.add(im); return im; });
    kinds[name] = { meshes, per, parts: geos.map(([, , mm]) => mm ?? new THREE.Matrix4()) };
  };
  add('house', [[houseGeo, facade(0x3a2230)]], 40);
  add('mansion', [[mansionGeo, facade(0x2b2440, true)]], 14);
  add('tower', [[towerGeo, facade(0x161424)]], 32);
  add('palm', [[palmGeo, palmMat]], 30);
  add('lamp', [[lampGeo, bendMat(new THREE.MeshStandardMaterial({ color: 0x202030, roughness: 0.6 }))], [lampHead, bendMat(new THREE.MeshBasicMaterial({ color: 0xffc777, toneMapped: false }))]], 10);
  add('fronthouse', [[houseGeo, facade(0x3a2a34)]], 8); add('fencelot', [[fenceGeo, woodMat]], 8);
  add('pole', [[poleGeo, woodMat]], 8); add('fence', [[fenceGeo, woodMat]], 16); add('dock', [[dockGeo, woodMat]], 2);
  // CC0 glTF props (tevy.dev, LOD2): one InstancedMesh per sub-mesh, its node transform folded in
  const glbKind = async (name: string, file: string, per: number, scale = 1) => {
    const g = await load(`${base}world/${file}`); const geos: [THREE.BufferGeometry, THREE.Material, THREE.Matrix4][] = [];
    g.scene.updateMatrixWorld(true);
    g.scene.traverse((n: any) => { if (!n.isMesh || /furled|_tilt/.test(n.name) || /furled|_tilt/.test(n.parent?.name ?? '')) return; const m = (n.material as THREE.MeshStandardMaterial).clone(); for (const k of ['map', 'normalMap', 'roughnessMap']) { const t = (m as any)[k]; if (t) t.anisotropy = maxAniso; } (m as any).fog = true; bendMat(m); geos.push([n.geometry, m, n.matrixWorld.clone().premultiply(new THREE.Matrix4().makeScale(scale, scale, scale))]); });
    add(name, geos, per);
  };
  // ---- roadside life (David, Nov 25 6:44 PM): grounded, aligned to the road, never in the lane (the road is |x| < 14)
  const concrete = bendMat(new THREE.MeshStandardMaterial({ color: 0x6d6a72, roughness: 0.92, emissive: 0x0b0a10 }));
  add('walk', [[new THREE.BoxGeometry(4, 0.18, CHUNK).translate(0, 0.09, 0), concrete]], 2); // kerb + sidewalk strip, both sides
  add('drive', [[new THREE.BoxGeometry(10, 0.06, 4.2).translate(0, 0.03, 0), concrete]], 8); // driveways, road to garage
  const poolMat = bendMat(new THREE.MeshStandardMaterial({ color: 0x1fb6e8, roughness: 0.08, metalness: 0.1, emissive: 0x0a6a9a, emissiveIntensity: 0.9 }));
  add('pool', [[new THREE.BoxGeometry(5, 0.08, 9).translate(0, 0.05, 0), poolMat], [new THREE.BoxGeometry(6.4, 0.06, 10.4).translate(0, 0.02, 0), concrete]], 6);
  // CC0 tevy.dev LOD2 glTFs (public/road/LICENSES.md): placed per zone below, only in the near chunks
  const LIFE: [string, string, number][] = [
    ['mailbox', 'mailbox.glb', 8], ['busstop', 'bus-stop.glb', 2], ['bench', 'oak-plank-bench.glb', 4], ['shop', 'storefront-module.glb', 24], ['vshop', 'village-shop.glb', 2],
    ['lifeguard', 'lifeguard-tower.glb', 1], ['umbrella', 'beach-umbrella.glb', 8], ['lounger', 'sun-lounger.glb', 10], ['surf', 'surfboard.glb', 4],
    ['barn', 'hay-barn.glb', 1], ['silos', 'grain-silos.glb', 1], ['bale', 'square-straw-bale.glb', 12], ['scarecrow', 'scarecrow.glb', 1], ['windmill', 'windmill.glb', 1], ['tractor', 'farm-tractor.glb', 1],
    ['sedan', 'parked-family-sedan.glb', 4], ['suv', 'parked-suv.glb', 4], ['bike', 'step-through-shopping-bicycle.glb', 4], ['hydrant', 'fire-hydrant.glb', 3],
  ];
  const lifeReady = Promise.all(LIFE.map(([n, f, per]) => glbKind(n, f, per).catch((e) => console.warn('life prop', n, e))));
  // pedestrians: tevy's rigged CC0 walkers, their walk cycle baked into PED_FRAMES static poses (instanced, no skinning
  // cost); each walker steps through the poses as it strolls along the sidewalk
  const PED_FRAMES = 4, PEDS = ['casual-walker', 'hiker', 'dog-walker'];
  const pedKind = async (file: string, pi: number) => {
    const g = await load(`${base}world/${file}.glb`); const clip = (g.animations as THREE.AnimationClip[]).find((c) => /walk/i.test(c.name)); if (!clip) return;
    const mixer = new THREE.AnimationMixer(g.scene); mixer.clipAction(clip).play();
    for (let f = 0; f < PED_FRAMES; f++) {
      mixer.setTime((clip.duration * f) / PED_FRAMES); g.scene.updateMatrixWorld(true); const geos: [THREE.BufferGeometry, THREE.Material, THREE.Matrix4][] = [];
      g.scene.traverse((n: any) => {
        if (!n.isMesh) return; const src = n.geometry as THREE.BufferGeometry; const pos = src.attributes.position; const out = new Float32Array(pos.count * 3); const v = new THREE.Vector3();
        for (let i = 0; i < pos.count; i++) { if (n.isSkinnedMesh) n.getVertexPosition(i, v); else v.fromBufferAttribute(pos, i); v.applyMatrix4(n.matrixWorld); out.set([v.x, v.y, v.z], i * 3); }
        const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(out, 3)); if (src.attributes.uv) geo.setAttribute('uv', src.attributes.uv); if (src.index) geo.setIndex(src.index); geo.computeVertexNormals();
        const m = (n.material as THREE.MeshStandardMaterial).clone(); (m as any).fog = true; bendMat(m); geos.push([geo, m, new THREE.Matrix4()]);
      });
      add(`ped${pi}_${f}`, geos, 6);
    }
  };
  const pedReady = Promise.all(PEDS.map((f, i) => pedKind(f, i).catch((e) => console.warn('pedestrian', f, e))));
  /** walkers per slot: [x, pz0, dir (+1 with the road / -1 toward you), model, phase] */
  const peds: (number[] | null)[] = new Array(SLOTS * 6).fill(null); let pedT = 0;
  function placePeds() {
    for (let k = 0; k < PEDS.length; k++) for (let f = 0; f < PED_FRAMES; f++) { const a = placed[`ped${k}_${f}`]; if (a) a.fill(0); dirty.add(`ped${k}_${f}`); }
    const cnt = new Array(PEDS.length * PED_FRAMES).fill(0);
    for (const p of peds) {
      if (!p) continue; const [x, pz0, dir, mdl, ph] = p; const pz = pz0 - dir * 1.35 * pedT; // ahead is -z
      const f = Math.floor(((pedT / 1.03 + ph) % 1) * PED_FRAMES) % PED_FRAMES; const kd = `ped${mdl}_${f}`; const k = kinds[kd]; if (!k) continue;
      const i = cnt[mdl * PED_FRAMES + f]++; if (i >= k.per * SLOTS) continue; put(kd, i, x, pz, dir > 0 ? Math.PI : 0, 1, 1, 1, 0.18);
    }
  }
  const propsReady = Promise.all([glbKind('olive', 'tree-olive.glb', 18, 1.3), glbKind('pine', 'tree-pine.glb', 18, 1), glbKind('speedboat', 'speedboat.glb', 6, 1.6), glbKind('yacht', 'sailing-yacht.glb', 3, 1.4)])
    .then(() => Promise.all([lifeReady, pedReady])).then(() => { regenAll(); }).catch((e) => console.warn('world props', e));

  // ---- chunk streaming
  const slotK = new Array<number>(SLOTS).fill(Number.NaN); const slotNear = new Array<boolean>(SLOTS).fill(false);
  let LOD_NEAR = 1000; // m ahead: the glTF trees and boats only exist this close (procedural props everywhere; 800 on the ground, under the fog)
  let origin = 0; let travel = 0;
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), S = new THREE.Vector3(), P = new THREE.Vector3(), Y = new THREE.Vector3(0, 1, 0);
  // instance placement cache per slot so a floating-origin shift can rewrite the matrices
  // only placed instances are drawn: each kind's buffer is rebuilt (compacted) when one of its chunks changes
  const placed: Record<string, Float64Array> = {}; // per kind: [x, pz, rotY, sx, sy, sz, y] * cap (sx 0 = empty)
  const dirty = new Set<string>(); const M2 = new THREE.Matrix4();
  function put(kind: string, idx: number, x: number, pz: number, rot: number, sx: number, sy: number, sz: number, y = 0) {
    const k = kinds[kind]; if (!k) return; const a = (placed[kind] ??= new Float64Array(k.per * SLOTS * 7)); a.set([x, pz, rot, sx, sy, sz, y], idx * 7); dirty.add(kind);
  }
  function rebuild(kind: string) {
    const k = kinds[kind]; const a = placed[kind]; if (!k || !a) return; let n = 0;
    for (let i = 0; i < a.length / 7; i++) {
      const o = i * 7; if (a[o + 3] === 0) continue;
      P.set(a[o], a[o + 6], a[o + 1] + origin); Q.setFromAxisAngle(Y, a[o + 2]); S.set(a[o + 3], a[o + 4], a[o + 5]); M.compose(P, Q, S);
      k.meshes.forEach((im, j) => im.setMatrixAt(n, M2.multiplyMatrices(M, k.parts[j]))); n++;
    }
    for (const im of k.meshes) { im.count = n; im.instanceMatrix.needsUpdate = true; }
  }
  const flush = () => { for (const kd of dirty) rebuild(kd); dirty.clear(); };
  function regen(slot: number, kIndex: number, near: boolean) {
    slotK[slot] = kIndex; slotNear[slot] = near; const g = near ? 1 : 0; const wm = WATER_MODE[zone.water];
    const z0 = -(kIndex + 1) * CHUNK; // pattern z range [z0, z0 + CHUNK)
    let seed = 0; const R = () => hash12(kIndex * 1.37 + (seed += 1.618), slot * 0.7 + seed * 0.31 + zoneName.length);
    const land = (x: number, z: number) => waterAtJS(x, modP(z), wm) < 0.5;
    const fill = (kind: string, n: number, f: (i: number) => [number, number, number, number, number, number] | null) => {
      const k = kinds[kind]; if (!k) return; const per = k.per; const m = Math.min(n, per);
      const wet = kind === 'speedboat' || kind === 'yacht';
      for (let i = 0; i < per; i++) { const idx = slot * per + i; const v = i < m ? f(i) : null; if (v) put(kind, idx, ...v, kind === 'dock' ? 0 : wet ? 0 : terrainHJS(v[0], modP(v[1]), wm) - 0.05); else put(kind, idx, 0, 0, 0, 0, 0, 0); }
    };
    const life = zone.life;
    const xs = (near: number) => { const s = R() < 0.5 ? -1 : 1; return s * (near + Math.pow(R(), 0.8) * (SPREAD - near)); };
    fill('tower', zone.towers, () => { const x = xs(30), z = z0 + R() * CHUNK; if (!land(x, z)) return null; const h = zone.towerH[0] + R() * (zone.towerH[1] - zone.towerH[0]); return [x, z, Math.round(R() * 4) * Math.PI / 2, 18 + R() * 24, h, 16 + R() * 20]; });
    fill('house', zone.houses, () => { const x = xs(life === 'suburb' || life === 'town' ? 48 : 24), z = z0 + R() * CHUNK; if (!land(x, z)) return null; const w = 9 + R() * 6; return [x, z, (R() < 0.5 ? 0 : Math.PI / 2), w, 5 + R() * 4, w * 0.8]; });
    fill('mansion', zone.mansions, () => { const x = xs(40), z = z0 + R() * CHUNK; if (!land(x, z)) return null; const w = 34 + R() * 26; return [x, z, R() * Math.PI * 2, w, w * 0.4, w]; });
    fill('palm', zone.palm, () => { const x = xs(16), z = z0 + R() * CHUNK; if (!land(x, z)) return null; const s = 0.8 + R() * 0.6; return [x, z, R() * 6.28, s, s, s]; });
    fill('olive', zone.olive * g, () => { const x = xs(18), z = z0 + R() * CHUNK; if (!land(x, z)) return null; const s = 0.8 + R() * 0.7; return [x, z, R() * 6.28, s, s, s]; });
    fill('pine', zone.pine * g, () => { const x = xs(18), z = z0 + R() * CHUNK; if (!land(x, z)) return null; const s = 0.7 + R() * 0.6; return [x, z, R() * 6.28, s, s, s]; });
    const boat = () => { for (let t = 0; t < 6; t++) { const x = xs(40), z = z0 + R() * CHUNK; if (!land(x, z)) return [x, z, R() * 6.28, 1, 1, 1] as [number, number, number, number, number, number]; } return null; };
    fill('speedboat', wm ? Math.ceil(zone.boats * 0.6) * g : 0, boat); fill('yacht', wm ? Math.floor(zone.boats * 0.3) * g : 0, boat);
    fill('pole', zone.poles ? 6 : 0, (i) => { const x = 18.5, z = z0 + (i + 0.5) * (CHUNK / 6); return land(x, z) ? [x, z, 0, 1, 1, 1] : null; });
    fill('fence', zone.fences ? 16 : 0, (i) => { const side = i % 2 ? 1 : -1; const x = side * (22 + (i % 4 < 2 ? 0 : 26)); const z = z0 + (Math.floor(i / 4) + 0.5) * (CHUNK / 4) + (i % 4 < 2 ? 0 : 6); return land(x, z) && land(x, z - 6) && land(x, z + 6) ? [x, z, 0, 1, 1, 1] : null; });
    fill('dock', zone.docks ? 2 : 0, (i) => { if (!wm || R() * 4 > zone.docks) return null; for (let t = 0; t < 24; t++) { const sx = (i % 2 ? 1 : -1); const x = sx * (40 + R() * (SPREAD - 40)), z = z0 + R() * CHUNK; if (land(x, z) && !land(x + sx * 10, z) && !land(x + sx * 34, z)) return [x - sx * 4, z, sx > 0 ? 0 : Math.PI, 1, 1, 1]; } return null; });
    fill('lamp', zone.lamps ? 8 : 0, (i) => { const side = i % 2 ? 1 : -1; return [side * (life === 'farm' ? 14 : 14.6), z0 + (Math.floor(i / 2) + 0.5) * (CHUNK / 4), side > 0 ? Math.PI : 0, 1, 1, 1]; });
    lifeRegen(slot, z0, g, R, land);
  }
  /**
   * Roadside life per zone. Facing: a glTF faces +Z; rot = -PI/2 turns it to face -x (the road from the right side),
   * +PI/2 from the left. Everything sits outside the road (|x| > 14.6), on the terrain (fill() adds its height).
   */
  function lifeRegen(slot: number, z0: number, g: number, R: () => number, land: (x: number, z: number) => boolean) {
    const life = zone.life; const wm = WATER_MODE[zone.water];
    const one = (kind: string, n: number, f: (i: number) => [number, number, number, number, number, number] | null) => {
      const k = kinds[kind]; if (!k) return; const per = k.per;
      for (let i = 0; i < per; i++) { const idx = slot * per + i; const v = i < Math.min(n, per) ? f(i) : null; if (v && land(v[0], v[1])) put(kind, idx, ...v, terrainHJS(v[0], modP(v[1]), wm) - 0.02); else put(kind, idx, 0, 0, 0, 0, 0, 0); }
    };
    const face = (side: number) => (side > 0 ? -Math.PI / 2 : Math.PI / 2);
    const town = life === 'town' || life === 'city' || life === 'suburb' || life === 'beach';
    const near = g > 0; // the glTF life only exists in the near chunks (triangle budget)
    one('walk', town ? 2 : 0, (i) => [i ? 16.6 : -16.6, z0 + CHUNK / 2, 0, 1, 1, 1]);
    // town / city: a row of shop fronts behind the sidewalk, a hydrant and parked bikes on the kerb, a bus stop with a bench
    const shops = near && (life === 'town' || life === 'city') ? 24 : 0;
    one('shop', shops, (i) => { const side = i % 2 ? 1 : -1; const j = Math.floor(i / 2); if (R() < 0.18) return null; return [side * 20.2, z0 + 6 + j * 12, face(side), 1, 1, 1]; });
    one('vshop', near && life === 'town' && R() < 0.5 ? 1 : 0, () => { const side = R() < 0.5 ? 1 : -1; return [side * 30, z0 + 40 + R() * 60, face(side), 1, 1, 1]; });
    one('hydrant', near && town ? 3 : 0, (i) => { const side = i % 2 ? 1 : -1; return [side * 15.3, z0 + 20 + i * 45 + R() * 10, face(side), 1, 1, 1]; });
    one('bike', near && (life === 'town' || life === 'city' || life === 'beach') ? 4 : 0, (i) => { if (R() < 0.35) return null; const side = i % 2 ? 1 : -1; return [side * 17.9, z0 + 12 + i * 33, side > 0 ? 0.08 : Math.PI - 0.08, 1, 1, 1]; });
    const stop = near && town && R() < 0.55; const stopSide = R() < 0.5 ? 1 : -1; const stopZ = z0 + 30 + R() * 90;
    one('busstop', stop ? 1 : 0, () => [stopSide * 15.4, stopZ, face(stopSide), 1, 1, 1]);
    one('bench', near && town ? (stop ? 2 : 1) : 0, (i) => i === 0 && stop ? [stopSide * 17.6, stopZ + 3, face(stopSide), 1, 1, 1] : [(i % 2 ? 1 : -1) * 17.6, z0 + 75 + R() * 50, face(i % 2 ? 1 : -1), 1, 1, 1]);
    // suburb: front-yard houses with a driveway, a car on it, a mailbox at the kerb, pools out back, fences between lots
    const lots: [number, number][] = [];
    if (life === 'suburb' || (life === 'farm' && near)) for (let i = 0; i < (life === 'suburb' ? 8 : 2); i++) { const side = i % 2 ? 1 : -1; const z = z0 + 10 + Math.floor(i / 2) * (CHUNK / 4) + R() * 8; if (life === 'farm' && R() < 0.4) continue; lots.push([side, z]); }
    one('fronthouse', life === 'suburb' ? lots.length : 0, (i) => { const [side, z] = lots[i]; const w = 10 + R() * 3; return [side * 36, z, (side > 0 ? Math.PI / 2 : -Math.PI / 2) + Math.PI, w, 5 + R() * 2, w * 0.8]; });
    one('drive', lots.length, (i) => { const [side, z] = lots[i]; return [side * (life === 'farm' ? 20 : 24), z + 6.5, 0, life === 'farm' ? 1 : 1.9, 1, 1]; });
    one('mailbox', near ? lots.length : 0, (i) => { const [side, z] = lots[i]; return [side * 15.6, z + 9.4, face(side), 1, 1, 1]; });
    one('sedan', near && life === 'suburb' ? lots.length : 0, (i) => { if (i % 2 || R() < 0.3) return null; const [side, z] = lots[i]; return [side * 25, z + 6.5, face(side) + (R() < 0.5 ? Math.PI : 0), 1, 1, 1]; });
    one('suv', near && life === 'suburb' ? lots.length : 0, (i) => { if (!(i % 2) || R() < 0.3) return null; const [side, z] = lots[i]; return [side * 25, z + 6.5, face(side) + (R() < 0.5 ? Math.PI : 0), 1, 1, 1]; });
    one('pool', near && life === 'suburb' ? 4 : 0, (i) => { const [side, z] = lots[i * 2] ?? lots[0] ?? [1, z0]; return R() < 0.5 ? [side * 52, z + 1, 0, 1, 1, 1] : null; });
    one('fencelot', life === 'suburb' ? lots.length : 0, (i) => { const [side, z] = lots[i]; return [side * 38, z - 8, Math.PI / 2, 1, 1, 1]; });
    // farm (Back Roads): a barn and silos set back in the fields, the tractor parked by the barn, bales, a scarecrow, a windmill on the skyline
    const farmSide = R() < 0.5 ? 1 : -1; const farmZ = z0 + 30 + R() * 80; const farm = near && life === 'farm' && R() < 0.6;
    one('barn', farm ? 1 : 0, () => [farmSide * 62, farmZ, face(farmSide), 1, 1, 1]);
    one('silos', farm && R() < 0.7 ? 1 : 0, () => [farmSide * 66, farmZ + 24, face(farmSide), 1, 1, 1]);
    one('tractor', farm && R() < 0.6 ? 1 : 0, () => [farmSide * 46, farmZ - 12, R() * 6.28, 1, 1, 1]);
    one('bale', near && life === 'farm' ? 12 : 0, (i) => { const side = i < 6 ? -farmSide : farmSide; return [side * (30 + R() * 50), z0 + R() * CHUNK, R() * 6.28, 1, 1, 1]; });
    one('scarecrow', near && life === 'farm' && R() < 0.5 ? 1 : 0, () => [-farmSide * (40 + R() * 30), z0 + R() * CHUNK, R() * 6.28, 1, 1, 1]);
    one('windmill', life === 'farm' && R() < 0.25 ? 1 : 0, () => [farmSide * (150 + R() * 100), z0 + R() * CHUNK, face(farmSide) + 0.6, 1, 1, 1]);
    // beach (Coastal): lifeguard towers, umbrellas with loungers and surfboards on the sand along the shoreline
    const shore = (z: number) => 110 + 60 * Math.sin(modP(z) * 0.0021);
    one('lifeguard', near && life === 'beach' && R() < 0.5 ? 1 : 0, () => { const z = z0 + R() * CHUNK; return [shore(z) - 16, z, Math.PI / 2, 1, 1, 1]; });
    one('umbrella', near && life === 'beach' ? 8 : 0, (i) => { const z = z0 + 8 + i * 17 + R() * 6; return [shore(z) - 10 - R() * 18, z, R() * 6.28, 1, 1, 1]; });
    one('lounger', near && life === 'beach' ? 10 : 0, (i) => { const z = z0 + 10 + i * 14 + R() * 4; return [shore(z) - 9 - R() * 18, z, Math.PI / 2 + (R() - 0.5) * 0.4, 1, 1, 1]; });
    one('surf', near && life === 'beach' ? 4 : 0, (i) => { const z = z0 + 20 + i * 35; return [shore(z) - 6 - R() * 6, z, R() * 6.28, 1, 1, 1]; });
    // pedestrians on the sidewalks (town zones), near chunks only
    for (let i = 0; i < 6; i++) { const idx = slot * 6 + i; peds[idx] = near && town && R() < (life === 'suburb' ? 0.4 : 0.7) ? [(i % 2 ? 1 : -1) * (15.6 + R() * 1.8), z0 + R() * CHUNK + 0 * pedT, R() < 0.5 ? 1 : -1, Math.floor(R() * PEDS.length), R()] : null; if (peds[idx]) peds[idx]![1] += -peds[idx]![2] * -1.35 * pedT; }
  }
  function regenAll() { slotK.fill(Number.NaN); stream(); flush(); }
  function stream() {
    // chunks from just behind the camera to SLOTS * CHUNK ahead (pattern z = world z - travel)
    const k0 = Math.floor((travel - 2 * CHUNK) / CHUNK);
    for (let k = k0; k < k0 + SLOTS; k++) { const s = ((k % SLOTS) + SLOTS) % SLOTS; const near = k * CHUNK - travel < LOD_NEAR; if (slotK[s] !== k || slotNear[s] !== near) regen(s, k, near); }
  }
  function rebase() { // floating origin: keep instance coordinates small
    origin = Math.round(travel / CHUNK) * CHUNK; props.position.z = travel - origin;
    for (const name of Object.keys(kinds)) dirty.add(name);
  }
  function setZone(name: string) {
    const z = WORLD_ZONES[name]; if (!z || name === zoneName) return; zone = z; zoneName = name;
    zoneU.ground0.value.setHex(z.ground[0]); zoneU.ground1.value.setHex(z.ground[1]); zoneU.waterMode.value = WATER_MODE[z.water]; zoneU.town.value = z.town; zoneU.lights.value = z.lights;
    regenAll(); lampsU.value = z.lamps ? 1 : 0;
  }
  zoneU.ground0.value.setHex(zone.ground[0]); zoneU.ground1.value.setHex(zone.ground[1]); zoneU.town.value = zone.town;
  const ready: Promise<unknown> = propsReady;
  return {
    group, ready, setZone, env: envU, bendMat, travel: () => travel,
    /** 1 = the far ground fades out into the painted backdrop behind it */
    setBgFade(v: number) { bgFadeU.value = v; },
    /** curves / hills ahead (m per m^2, see bend()) */
    setBend(x: number, y: number) { bendU.value.set(x, y); },
    /** ground mode: your lane under you (no traffic anywhere: David, Nov 25 4:35 PM "get rid of traffic") */
    setGround(on: boolean) { LOD_NEAR = on ? 800 : 1000; group.position.set(on ? -3 : 0, on ? -0.15 : 0, 0); offU.value.copy(group.position); },
    /** advance the world by `dist` metres along the road (it streams in ahead and recycles behind) */
    update(dt: number, dist: number, t: number) {
      travel += dist; timeU.value = t; travelU.value = modP(travel); pedT += dt; placePeds();
      props.position.z = travel - origin; if (Math.abs(travel - origin) > 1500) rebase();
      stream(); flush();
    },
    stats() { return { travel: Math.round(travel), slots: SLOTS, used: Object.fromEntries(Object.entries(kinds).map(([n, k]) => [n, [k.meshes[0].count, k.meshes.reduce((t, im) => t + (im.geometry.index ? im.geometry.index.count : im.geometry.attributes.position.count) / 3, 0)]])), instances: Object.values(kinds).reduce((n, k) => n + k.per * SLOTS * k.meshes.length, 0), drawCalls: Object.values(kinds).reduce((n, k) => n + k.meshes.length, 0) + 2 }; },
  };
}
export type RoadWorld = ReturnType<typeof createWorld>;
