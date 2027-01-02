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
import { detailTextures } from '../gfx/procSurface';
import { AntiRepeatPicker, SHOP_ARCHETYPES, buildVariedShopGeometries, type ShopArchetype } from './sceneryVariety';
import { BEND_GLSL, PATH_BEHIND, PATH_N } from './path';

type Water = 'none' | 'coast' | 'islands' | 'lakes';
interface ZoneWorld {
  ground: [number, number]; water: Water; town: number; lights: number; poles: boolean; fences: boolean; docks: number;
  olive: number; pine: number; palm: number; houses: number; mansions: number; towers: number; towerH: [number, number]; boats: number; lamps: boolean;
  /** roadside life (David, Nov 25 6:44 PM): what lines the road in this zone */
  life?: Life;
  /** 3D upgrade: a meandering river (crosses under the road on bridges) and a parallel highway with traffic */
  river?: boolean; highway?: boolean;
}
type Life = 'farm' | 'town' | 'suburb' | 'beach' | 'city' | 'estate';
/** what grows and stands in each zone (per 150 m chunk, across ±420 m) */
export const WORLD_ZONES: Record<string, ZoneWorld> = {
  // Every district receives the same upgraded material, facade, lighting and world-detail pipeline, while retaining
  // its own architectural language and landscape. Density is deliberately tiered rather than cloning Downtown.
  backroads: { river: true, highway: true, life: 'farm', poles: true, fences: true, docks: 0, ground: [0x13110e, 0x191810], water: 'none', town: 0.28, lights: 0.85, olive: 22, pine: 34, palm: 0, houses: 16, mansions: 0, towers: 0, towerH: [0, 0], boats: 0, lamps: true },
  'road-town': { river: true, highway: true, life: 'town', poles: true, fences: false, docks: 0, ground: [0x121417, 0x1a1720], water: 'none', town: 0.62, lights: 0.95, olive: 17, pine: 13, palm: 0, houses: 36, mansions: 0, towers: 6, towerH: [18, 38], boats: 0, lamps: true },
  suburbs: { river: true, highway: true, life: 'suburb', poles: true, fences: false, docks: 0, ground: [0x101611, 0x181c18], water: 'none', town: 0.68, lights: 1.0, olive: 24, pine: 11, palm: 8, houses: 46, mansions: 5, towers: 2, towerH: [18, 34], boats: 0, lamps: true },
  coast: { highway: false, life: 'beach', poles: false, fences: false, docks: 6, ground: [0x3b2f24, 0x524030], water: 'coast', town: 0.12, lights: 0.85, olive: 4, pine: 0, palm: 48, houses: 6, mansions: 4, towers: 0, towerH: [0, 0], boats: 16, lamps: true },
  uptown: { highway: true, life: 'city', poles: false, fences: false, docks: 0, ground: [0x15131c, 0x1d1a26], water: 'none', town: 0.9, lights: 1.35, olive: 7, pine: 0, palm: 22, houses: 22, mansions: 0, towers: 34, towerH: [42, 140], boats: 0, lamps: true },
  'road-city': { highway: true, life: 'city', poles: false, fences: false, docks: 0, ground: [0x14121c, 0x1c1826], water: 'none', town: 1.0, lights: 1.55, olive: 3, pine: 0, palm: 20, houses: 0, mansions: 0, towers: 60, towerH: [70, 280], boats: 0, lamps: true },
  checkpoint: { highway: true, life: 'city', poles: false, fences: false, docks: 0, ground: [0x17131c, 0x211a26], water: 'none', town: 0.92, lights: 1.45, olive: 5, pine: 0, palm: 22, houses: 0, mansions: 12, towers: 29, towerH: [48, 180], boats: 0, lamps: true },
  'mansion-menu': { life: 'estate', poles: false, fences: true, docks: 4, ground: [0x0f1710, 0x172116], water: 'lakes', town: 0.42, lights: 1.15, olive: 17, pine: 13, palm: 24, houses: 0, mansions: 18, towers: 0, towerH: [0, 0], boats: 5, lamps: true },
  island: { life: 'estate', poles: false, fences: false, docks: 6, ground: [0x1d1912, 0x26301c], water: 'islands', town: 0.42, lights: 1.2, olive: 2, pine: 0, palm: 42, houses: 15, mansions: 13, towers: 0, towerH: [0, 0], boats: 12, lamps: true },
  riches: { life: 'estate', poles: false, fences: false, docks: 5, ground: [0x1b1710, 0x262012], water: 'lakes', town: 0.5, lights: 1.5, olive: 8, pine: 0, palm: 29, houses: 0, mansions: 20, towers: 7, towerH: [70, 150], boats: 7, lamps: true },
};
const CHUNK = 150, SLOTS = 14, /* t1093u: 2.1 km of scenery ahead covers the ~270 m/s rides (6.5 s of lookahead ~1.75 km) */ SPREAD = 420, PERIOD = 30000, ROAD_HALF = 15;
/** river: x = RIV_A sin(2 pi z / RIV_L), RIV_W m wide (crosses the road every RIV_L / 2 m, on a bridge); highway centre x */
const RIV_A = 230, RIV_L = 2500, RIV_W = 24, HWY_X = -78, HWY_HALF = 9;

// ---- the same small-number hash in JS and GLSL (exact enough in float32: no sin of big numbers)
const fract = (v: number) => v - Math.floor(v);
function hash12(x: number, y: number): number { let px = fract(x * 0.1031), py = fract(y * 0.103); const d = px * (py + 33.33) + py * (px + 33.33); px += d; py += d; return fract((px + py) * px); }
const GLSL_COMMON = `
// the road is a fixed world-space path (path.ts, Nov 28): bend() maps flat road space onto it around the ride
${BEND_GLSL}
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
float riverD(vec2 q){ return abs(q.x - ${RIV_A}.0 * sin(q.y * 6.2831853 / ${RIV_L}.0)) - ${RIV_W / 2}.0; }
// water: 0 land, 1 water (pattern coords: x across, z along the road, z already wrapped to the period)
float waterAt(vec2 q, float mode){
  if (mode < -0.5) return abs(q.x) < ${ROAD_HALF + 0.5} ? 0.0 : step(riverD(q), 0.0); // river zones (waterMode -1): runs right up to the bridge fascia
  if (abs(q.x) < ${ROAD_HALF + 3}.0) return 0.0; // the road always has land (a causeway over water)
  if (mode < 0.5) return 0.0;
  if (mode < 1.5) return step(16.5 + 3.5 * sin(q.y * 0.008), q.x); // coast: ocean & surf right beside the guardrail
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
uniform float hillAmp;
// rolling hills away from the road in the country (round 2, Dec 1): flat under the road, the highway and the river
float hillsH(vec2 q, float mode){
  if (hillAmp <= 0.0 || mode > 0.5) return 0.0;
  float k = smoothstep(42.0, 160.0, abs(q.x)) * smoothstep(${HWY_HALF + 8}.0, ${HWY_HALF + 40}.0, abs(q.x - (${HWY_X}.0)));
  if (mode < -0.5) k *= smoothstep(8.0, 60.0, riverD(q));
  return hillAmp * k * (0.55 + 0.45 * sin(q.x * 0.011 + 1.3) * sin(q.y * 0.0083 + 0.4)) * (0.6 + 0.4 * sin(q.x * 0.027 + q.y * 0.019));
}
float terrainH(vec2 q, float mode){
  if (mode < 0.5) return hillsH(q, mode);
  if (mode < 1.5) { // coast: dramatic cliffs rising on the left (-X), flat beach & ocean on the right (+X)
    float cliffK = smoothstep(-16.0, -44.0, q.x);
    float strata = 0.65 + 0.35 * sin(q.y * 0.017 + 0.7) * cos(q.x * 0.045);
    float ridge = 0.7 + 0.3 * sin(q.y * 0.0065 + q.x * 0.02);
    return cliffK * (22.0 + 18.0 * strata) * ridge;
  }
  if (mode > 2.5) return 0.0;
  float d = islandD(q); if (d > 0.0) return 0.0;
  float hill = smoothstep(0.0, 90.0, -d); float bumps = 0.6 + 0.4 * sin(q.x * 0.021 + 1.3) * sin(q.y * 0.017 + 0.4);
  return (1.2 * smoothstep(0.0, 14.0, -d) + 16.0 * hill * hill * bumps) * smoothstep(${ROAD_HALF + 5}.0, ${ROAD_HALF + 30}.0, abs(q.x));
}`;
function waterAtJS(x: number, z: number, mode: number): number {
  if (mode < -0.5) return Math.abs(x) < ROAD_HALF + 0.5 ? 0 : Math.abs(x - RIV_A * Math.sin((z * 2 * Math.PI) / RIV_L)) - RIV_W / 2 <= 0 ? 1 : 0;
  if (Math.abs(x) < ROAD_HALF + 3) return 0;
  if (mode < 0.5) return 0;
  if (mode < 1.5) return x >= 16.5 + 3.5 * Math.sin(z * 0.008) ? 1 : 0;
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
let HILL = 0; // hill height (m) of the current zone (round 2): set with setZone, mirrors the hillAmp uniform
function hillsHJS(x: number, z: number, mode: number): number {
  if (HILL <= 0 || mode > 0.5) return 0;
  let k = sstep(42, 160, Math.abs(x)) * sstep(HWY_HALF + 8, HWY_HALF + 40, Math.abs(x - HWY_X));
  if (mode < -0.5) k *= sstep(8, 60, Math.abs(x - RIV_A * Math.sin((z * 2 * Math.PI) / RIV_L)) - RIV_W / 2);
  return HILL * k * (0.55 + 0.45 * Math.sin(x * 0.011 + 1.3) * Math.sin(z * 0.0083 + 0.4)) * (0.6 + 0.4 * Math.sin(x * 0.027 + z * 0.019));
}
function terrainHJS(x: number, z: number, mode: number): number {
  if (mode < 0.5) return hillsHJS(x, z, mode);
  if (mode < 1.5) { const t = Math.max(0, Math.min(1, (-x - 16) / 28)); const cliffK = t * t * (3 - 2 * t); const strata = 0.65 + 0.35 * Math.sin(z * 0.017 + 0.7) * Math.cos(x * 0.045); const ridge = 0.7 + 0.3 * Math.sin(z * 0.0065 + x * 0.02); return cliffK * (22 + 18 * strata) * ridge; }
  if (mode > 2.5) return 0;
  const d = islandDJS(x, z); if (d > 0) return 0;
  const hill = sstep(0, 90, -d); const bumps = 0.6 + 0.4 * Math.sin(x * 0.021 + 1.3) * Math.sin(z * 0.017 + 0.4);
  return (1.2 * sstep(0, 14, -d) + 16 * hill * hill * bumps) * sstep(ROAD_HALF + 5, ROAD_HALF + 30, Math.abs(x));
}
const HILLS: Record<string, number> = { farm: 34, town: 16, suburb: 12, beach: 8, city: 0, estate: 22 };
const WATER_MODE: Record<Water, number> = { none: 0, coast: 1, islands: 2, lakes: 3 };
const modP = (v: number) => ((v % PERIOD) + PERIOD) % PERIOD;

const FOG_PARS_V = '#include <fog_pars_vertex>'; const FOG_PARS_F = '#include <fog_pars_fragment>';

/** `lite` (Low tier, or the frame-rate governor's last notch): no highway traffic, one mountain ring instead of two */
export function createWorld(load: (url: string) => Promise<any>, base: string, maxAniso: number, detail = 1000, lite = false) {
  // the CC0 glTF props download only once the scene asks (loadProps: after the first frame with the ride on screen),
  // so on a slow link they never compete with the ride, the light map and the backdrop (load-time fix, Nov 29 2026)
  let openProps: () => void = () => {}; const propsGate = new Promise<void>((r) => { openProps = r; });
  // runner load time: the beach set (boats, loungers...) can wait behind a second gate while the start district loads;
  // Classic never defers it (lateGate opens with the props unless deferLate() was called first)
  let openLate: () => void = () => {}; const lateGate = new Promise<void>((r) => { openLate = r; }); let lateDeferred = false;
  const LATE = /speedboat|sailing-yacht|lifeguard|beach-umbrella|sun-lounger|surfboard|mailbox|bus-stop|oak-plank-bench|storefront-module|village-shop|parked-|fire-hydrant|step-through|casual-walker|hiker|dog-walker/; // not in the farm start district
  const loadProp = (u: string) => propsGate.then(() => (LATE.test(u) ? lateGate : null)).then(() => load(u));
  const group = new THREE.Group(); group.visible = false;
  const props = new THREE.Group(); group.add(props);
  const travelU = { value: 0 }; const timeU = { value: 0 };
  /** the curve / hill amount (see bend()), shared by every world material */
  const pathTab = new Float32Array(PATH_N * 4); for (let i = 0; i < PATH_N; i++) pathTab[i * 4 + 2] = -(i - PATH_BEHIND) * 10; // straight until the first setPath
  const pathTex = new THREE.DataTexture(pathTab, PATH_N, 1, THREE.RGBAFormat, THREE.FloatType); pathTex.minFilter = pathTex.magFilter = THREE.NearestFilter; pathTex.needsUpdate = true;
  const bendTexU = { value: pathTex }; const bendDU = { value: 10 };
  /** the group's offset (ground mode puts your lane under you): pattern coords are world - off */
  const offU = { value: new THREE.Vector3() };
  /** the sky the water reflects (copied from sky.ts per zone) */
  const envU = { sunDir: { value: new THREE.Vector3(0, 0.05, -1) }, sunCol: { value: new THREE.Color(0xffa060) }, skyHaze: { value: new THREE.Color(0x904870) }, skyMid: { value: new THREE.Color(0x3a1c5e) } };
  /** bend a stock (Standard / Basic) material too: patch its vertex projection, give it its own program */
  const bendMat = <T extends THREE.Material>(m: T, extra?: (sh: any) => void, rigid = true): T => {
    m.onBeforeCompile = (sh: any) => {
      sh.uniforms.bendTex = bendTexU; sh.uniforms.bendD = bendDU;
      sh.vertexShader = BEND_GLSL + sh.vertexShader.replace('#include <project_vertex>', `vec4 mvPosition = vec4( transformed, 1.0 );
#ifdef USE_INSTANCING
mvPosition = instanceMatrix * mvPosition;
#endif
vec4 bwp = modelMatrix * mvPosition;
${rigid ? `#ifdef USE_INSTANCING
vec3 bctr = (modelMatrix * vec4(instanceMatrix[3].xyz, 1.0)).xyz;
#else
vec3 bctr = modelMatrix[3].xyz;
#endif
bwp.xyz = bendRigid(bwp.xyz, bctr);` : 'bwp.xyz = bend(bwp.xyz);'}
mvPosition = viewMatrix * bwp; gl_Position = projectionMatrix * mvPosition;`);
      extra?.(sh);
    };
    m.customProgramCacheKey = () => 'bend' + (rigid ? 'R' : 'V') + (extra ? m.name : ''); return m;
  };
  let zone = WORLD_ZONES['road-town']; let zoneName = 'road-town';
  const zoneU = { hillAmp: { value: 0 }, hwy: { value: 0 }, ground0: { value: new THREE.Color() }, ground1: { value: new THREE.Color() }, waterMode: { value: 0 }, town: { value: 0.5 }, lights: { value: 1 } };

  // ---- ground: fields / lots / sea, lit blocks in town areas, all in pattern space so it scrolls with the road
  const groundMat = new THREE.ShaderMaterial({
    fog: true, uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {}]),
    vertexShader: `${FOG_PARS_V}\nuniform float travel; uniform float waterMode; uniform vec3 off; varying vec3 vW;\n${GLSL_COMMON}\nvoid main(){ vec4 w = modelMatrix * vec4(position, 1.0); vec2 q = vec2(w.x - off.x, mod(w.z - travel, ${PERIOD}.0)); w.y += terrainH(q, waterMode); vW = w.xyz; w.xyz = bend(w.xyz); vec4 mvPosition = viewMatrix * w; gl_Position = projectionMatrix * mvPosition;\n#include <fog_vertex>\n}`,
    fragmentShader: `${FOG_PARS_F}\nuniform vec3 off; uniform vec3 sunDir; uniform vec3 sunCol; uniform vec3 skyHaze; uniform vec3 skyMid; uniform vec3 ground0; uniform vec3 ground1; uniform float waterMode; uniform float town; uniform float lights; uniform float travel; uniform float time; uniform float bgFade; uniform float hwy; varying vec3 vW;
${GLSL_COMMON}
float vnoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash12(i), hash12(i + vec2(1.0, 0.0)), f.x), mix(hash12(i + vec2(0.0, 1.0)), hash12(i + vec2(1.0, 1.0)), f.x), f.y); }
void main(){
  vec2 q = vec2(vW.x - off.x, mod(vW.z - travel, ${PERIOD}.0));
  float px = length(fwidth(q));
  vec3 nrm = normalize(cross(dFdx(vW), dFdy(vW))); if (nrm.y < 0.0) nrm = -nrm;
  float wtr = waterAt(q, waterMode);
  // fields and lots: patchwork of plots, darker hedges between them
  vec2 lot = floor(q / 60.0); float lh = hash12(lot + 40.0); vec2 lf = fract(q / 60.0);
  // premium ground (Dec 1): grass and fields in the country, city blocks (streets, sidewalks, parks, plazas, parking) in
  // town, instead of the old flat brown lots; all analytic, one pass, no textures
  float gn = vnoise(q * 0.045), gn2 = vnoise(q * 0.37 + 3.0), fineK = 1.0 - smoothstep(0.5, 3.0, px);
  vec3 grass = mix(vec3(0.03, 0.058, 0.022), vec3(0.058, 0.085, 0.03), gn) * (0.82 + 0.36 * mix(0.5, gn2, fineK));
  vec3 col = grass;
  // gfx upgrade: terrain micro-variation (grass clumps, dry patches, soil speckle)
  { float clump = vnoise(q * 0.9), fine = vnoise(q * 3.1 + 5.0); col *= 0.9 + 0.2 * mix(0.5, fine, fineK);
    col = mix(col, col * vec3(1.25, 1.12, 0.75), smoothstep(0.58, 0.82, vnoise(q * 0.018 + 21.0)) * 0.45 * (1.0 - wtr));
    col *= 0.94 + 0.12 * clump; }
  { float crop = step(0.6, lh) * (1.0 - town); vec3 rows = mix(vec3(0.07, 0.07, 0.03), vec3(0.045, 0.07, 0.025), mix(0.5, step(0.5, fract(q.x * 0.6 + lh * 7.0)), fineK));
    col = mix(col, rows, crop); col = mix(col, vec3(0.07, 0.055, 0.035) * (0.8 + 0.4 * gn2), step(0.93, lh) * (1.0 - town)); }
  float hedge = 1.0 - smoothstep(0.0, 0.02 + px / 60.0, min(min(lf.x, 1.0 - lf.x), min(lf.y, 1.0 - lf.y)));
  col = mix(col, vec3(0.015, 0.03, 0.012), 0.6 * hedge * (1.0 - town));
  float cityK = smoothstep(0.38, 0.6, town);
  if (cityK > 0.0) {
    float BW = 72.0; vec2 bcl = floor(q / BW); vec2 bm = fract(q / BW) * BW; float e = min(min(bm.x, BW - bm.x), min(bm.y, BW - bm.y));
    float bh2 = hash12(bcl + 11.0), parkP = mix(0.6, 0.22, smoothstep(0.5, 0.9, town));
    vec3 asph = vec3(0.04, 0.04, 0.046) * (0.85 + 0.3 * gn2);
    float ex = min(bm.x, BW - bm.x), ez = min(bm.y, BW - bm.y);
    float xing = step(ex, 5.0) * step(ez, 5.0) * fineK; // intersection: zebra crossings
    asph = mix(asph, vec3(0.32, 0.32, 0.3), xing * step(0.5, fract((ex < ez ? bm.y : bm.x) * 0.9)) * 0.0 + step(ex, 5.0) * step(4.0, ez) * step(ez, 6.5) * step(0.5, fract(bm.x * 0.8)) * fineK * 0.6 + step(ez, 5.0) * step(4.0, ex) * step(ex, 6.5) * step(0.5, fract(bm.y * 0.8)) * fineK * 0.6);
    asph += vec3(0.5, 0.42, 0.2) * (1.0 - smoothstep(0.08, 0.16 + px, abs(ex - 0.0))) * step(6.5, ez) * step(0.5, fract(bm.y / 6.0)) * fineK * 0.4;
    vec2 tq = fract(bm / 1.6) - 0.5; float joint = (1.0 - smoothstep(0.42, 0.5, max(abs(tq.x), abs(tq.y)))) ;
    vec3 walk = vec3(0.15, 0.145, 0.135) * (0.88 + 0.16 * gn2) * mix(1.0, 0.82 + 0.18 * joint, fineK);
    vec3 inner;
    if (bh2 < parkP) { // park: lawn, a path loop, tree clumps
      vec2 pc = bm - BW * 0.5; float path = 1.0 - smoothstep(1.0, 1.4 + px, abs(length(pc) - 18.0 - 3.0 * sin(atan(pc.y, pc.x) * 3.0 + bh2 * 9.0)));
      inner = mix(vec3(0.04, 0.085, 0.03), vec3(0.07, 0.11, 0.04), vnoise(q * 0.12)) * (0.85 + 0.3 * gn2);
      inner *= 1.0 - 0.45 * smoothstep(0.62, 0.8, vnoise(q * 0.09 + 17.0));
      inner = mix(inner, vec3(0.13, 0.11, 0.085), path);
    } else if (bh2 < parkP + 0.18) { inner = vec3(0.17, 0.155, 0.13) * (0.85 + 0.2 * gn2) * mix(1.0, 0.85 + 0.15 * smoothstep(0.4, 0.5, max(abs(fract(bm.x / 4.0) - 0.5), abs(fract(bm.y / 4.0) - 0.5)) ), fineK); } // plaza paving
    else { inner = vec3(0.07, 0.068, 0.07) * (0.85 + 0.3 * gn2); inner += vec3(0.4) * step(0.9, fract(bm.y / 2.8)) * step(14.0, e) * step(fract(bm.x / 18.0), 0.3) * fineK * 0.5; } // parking / building lots
    vec3 cc = e < 5.0 ? asph : e < 8.5 ? walk : inner;
    cc = mix(cc, vec3(0.2, 0.19, 0.18), (1.0 - smoothstep(0.0, 0.12 + px, abs(e - 5.0))) * 0.6); // kerb edge
    col = mix(col, cc, cityK);
    col += vec3(1.0, 0.62, 0.32) * 0.05 * lights * cityK * exp(-pow(ex - 6.0, 2.0) / 30.0 - pow(fract(bm.y / 24.0) * 24.0 - 12.0, 2.0) / 40.0) * step(e, 9.0); // streetlight pools
  }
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
  else if (waterMode > 0.5 && waterMode < 1.5) {
    float shoreX = 16.5 + 3.5 * sin(q.y * 0.008);
    float dShore = q.x - shoreX;
    sand = (1.0 - smoothstep(0.0, 12.0, -dShore)) * (1.0 - wtr) * step(13.5, q.x);
    float wave1 = 1.0 - smoothstep(0.0, 2.2 + px * 0.5, abs(dShore - 1.8 - 1.4 * sin(time * 1.3 + q.y * 0.04)));
    float wave2 = 0.7 * (1.0 - smoothstep(0.0, 1.8 + px * 0.5, abs(dShore - 6.5 - 1.2 * sin(time * 1.1 + q.y * 0.03 + 2.0))));
    foam = clamp((wave1 + wave2) * wtr, 0.0, 1.0);
    // Layered coastal sandstone cliff strata on the left (-X)
    float cliffMask = smoothstep(-16.0, -28.0, q.x) * (1.0 - wtr);
    float band = 0.5 + 0.5 * sin(vW.y * 0.75 + vnoise(q * 0.08) * 3.0);
    vec3 cliffCol = mix(vec3(0.24, 0.17, 0.13), vec3(0.46, 0.33, 0.23), band) * (0.85 + 0.3 * vnoise(q * 0.18));
    col = mix(col, cliffCol, cliffMask * 0.9);
  }
  else if (waterMode > 0.5) { for (int k = 0; k < 4; k++) { float a = float(k) * 1.5708; sand += waterAt(q + vec2(cos(a), sin(a)) * 12.0, waterMode); } sand = step(0.5, sand) * (1.0 - wtr); }
  col = mix(col, vec3(0.56, 0.44, 0.30) * (0.88 + 0.24 * vnoise(q * 0.3)), sand * 0.92);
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
    vec3 deep = (waterMode > 0.5 && waterMode < 1.5) ? mix(vec3(0.03, 0.16, 0.24), vec3(0.02, 0.06, 0.14), smoothstep(20.0, 140.0, q.x)) : (vec3(0.01, 0.025, 0.06) + vec3(0.0, 0.04, 0.06) * (1.0 - smoothstep(0.0, 40.0, dist * 0.02)));
    vec3 sea = mix(deep, sky, fres * 0.9) + sky * fres * 0.12; // gfx upgrade: crisper sky reflection at grazing angles
    float sd = max(dot(r, sunDir), 0.0);
    sea += sunCol * (pow(sd, 400.0) * 6.0 + pow(sd, 40.0) * 0.5) * (0.4 + 0.6 * amp);
    // night lights on the water: the town glow reflected
    sea += vec3(1.0, 0.6, 0.35) * 0.05 * town * lights * amp * pow(vnoise(q * vec2(0.3, 0.05)), 4.0);
    sea += vec3(0.95, 0.96, 0.98) * foam * 0.68;
    col = mix(col, sea, wtr);
  }
  // 3D upgrade: the parallel highway (traffic runs on it): asphalt, shoulders, white dashes, warm sodium glow
  if (hwy > 0.5) { float hx = abs(q.x - (${HWY_X}.0)); float on = 1.0 - smoothstep(${HWY_HALF}.0, ${HWY_HALF}.0 + 0.6 + px, hx);
    vec3 asph = vec3(0.045, 0.045, 0.055) * (0.9 + 0.2 * vnoise(q * 0.7));
    float dsh = step(0.55, fract(q.y / 12.0)) * (1.0 - smoothstep(0.0, 0.15 + px, abs(hx - 4.5))) * (1.0 - smoothstep(2.0, 8.0, px));
    float shl = (1.0 - smoothstep(0.0, 0.15 + px, abs(hx - ${HWY_HALF - 0.6}))) * (1.0 - smoothstep(2.0, 8.0, px));
    float med = 1.0 - smoothstep(0.0, 0.25 + px, hx - 0.4);
    asph += vec3(0.7, 0.7, 0.72) * (dsh * 0.35 + shl * 0.45) + vec3(0.5, 0.42, 0.3) * med * 0.25;
    asph += vec3(1.0, 0.6, 0.3) * 0.05 * exp(-pow((fract(q.y / 45.0) - 0.5) * 45.0, 2.0) / 60.0) * (1.0 - smoothstep(4.0, 14.0, px));
    col = mix(col, asph, on); }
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
  Object.assign(groundMat.uniforms, zoneU, envU, { travel: travelU, time: timeU, bendTex: bendTexU, bendD: bendDU, off: offU, bgFade: bgFadeU }); groundMat.transparent = true;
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
  const runLaneWU = { value: 0 };
  const roadTexL = new THREE.TextureLoader(); const roadTex = (f: string, srgb: boolean, rx = 1, ry = 1) => { const t = roadTexL.load(base + 'gfx/tex/' + f); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rx, ry); t.anisotropy = Math.min(4, maxAniso); if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t; };
  const procDet = typeof document !== 'undefined' ? detailTextures() : null;
  const roadMat = new THREE.ShaderMaterial({
    fog: true, uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {}]),
    vertexShader: `${FOG_PARS_V}\n${BEND_GLSL}varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; w.xyz = bend(w.xyz); vec4 mvPosition = viewMatrix * w; gl_Position = projectionMatrix * mvPosition;\n#include <fog_vertex>\n}`,
    fragmentShader: `${FOG_PARS_F}\nuniform float travel; uniform float time; uniform float lampsOn; uniform float wetness; uniform float wetFloorU; uniform vec3 off; uniform vec3 skyHaze; uniform float runLaneW; uniform sampler2D asDiff; uniform sampler2D asNor; uniform sampler2D asRough; varying vec3 vW;
float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); float a = fract(sin(dot(i, vec2(127.1, 311.7))) * 43758.5453), b = fract(sin(dot(i + vec2(1.0, 0.0), vec2(127.1, 311.7))) * 43758.5453), c = fract(sin(dot(i + vec2(0.0, 1.0), vec2(127.1, 311.7))) * 43758.5453), d = fract(sin(dot(i + vec2(1.0, 1.0), vec2(127.1, 311.7))) * 43758.5453); return mix(mix(a, b, f.x), mix(c, d, f.x), f.y); }
float hash11(float n){ return fract(fract(n * 0.1031) * (fract(n * 0.1031) + 33.33) * 1.7); }
void main(){
  float x = vW.x - off.x; float z = mod(vW.z - travel, 3000.0); float px = fwidth(x);
  // premium asphalt (Dec 1): aggregate grain, repair patches, hairline cracks, a lighter shoulder with rumble strips
  vec3 col = vec3(0.036, 0.039, 0.046) * (0.88 + 0.24 * vn(vec2(x * 1.7, z * 1.7)));
  { float far = 1.0 - smoothstep(0.02, 0.25, length(vec2(fwidth(z), px)));
    col *= 1.0 - 0.18 * smoothstep(0.55, 0.62, vn(vec2(x * 0.09, z * 0.03) + 4.0));
    col = mix(col, col * 1.25, smoothstep(0.7, 0.75, vn(vec2(x * 0.05, z * 0.011) + 9.0)) * step(abs(x), 11.5));
    float ck = 1.0 - smoothstep(0.0, 0.012, abs(vn(vec2(x * 2.4, z * 0.9)) - 0.5)); col *= 1.0 - 0.12 * ck * far * step(0.6, vn(vec2(x * 0.2, z * 0.05) + 2.0));
    // Subtle longitudinal tire-polish and aggregate variation: keeps the near road from reading as a flat shader
    // while avoiding a high-frequency shimmer at distance. All detail is analytic and costs no texture memory.
    float wheelWear = exp(-pow((abs(x) - 3.15) * 1.35, 2.0)) + exp(-pow((abs(x) - 8.85) * 1.25, 2.0));
    float aggregate = vn(vec2(x * 8.0, z * 7.0));
    col *= 0.94 + aggregate * 0.09;
    col = mix(col, col * 0.78, wheelWear * (0.10 + 0.06 * vn(vec2(x * 0.7, z * 0.13))) * far);
    float seam = 1.0 - smoothstep(0.0, 0.018 + px * 0.3, abs(fract(z / 23.0) - 0.5));
    col *= 1.0 - seam * 0.055 * far;
    float sh = smoothstep(12.75, 12.85, abs(x)); col = mix(col, vec3(0.085, 0.082, 0.08) * (0.9 + 0.2 * vn(vec2(x, z) * 2.0)), sh);
    col *= 1.0 - 0.25 * sh * step(0.5, fract(z / 0.7)) * step(abs(x), 13.6) * far; }
  // HD PBR asphalt (Poly Haven asphalt_02 + normal-mapped wet sheen matching Downtown Lights across all stages)
  { vec2 tuv = vec2(x, z) * 0.22;
    vec3 td = texture2D(asDiff, tuv).rgb;
    vec3 tn = texture2D(asNor, tuv).rgb * 2.0 - 1.0;
    float rg = clamp(texture2D(asRough, tuv).g, 0.28, 0.92);
    float lum = dot(td, vec3(0.333));
    col = mix(col, td * vec3(0.24, 0.27, 0.34), 0.52) * (0.78 + 0.48 * lum);
    vec3 N = normalize(vec3(tn.x * 0.42, 1.0, tn.y * 0.42));
    vec3 V = normalize(cameraPosition - vW);
    float ndv = clamp(dot(N, V), 0.0, 1.0);
    float fres = pow(1.0 - ndv, 3.5);
    vec3 Rdir = reflect(-V, N);
    float spec = pow(clamp(Rdir.y * 0.5 + 0.5, 0.0, 1.0), mix(18.0, 4.0, rg));
    vec3 envRefl = mix(skyHaze * 0.65 + vec3(0.08, 0.11, 0.18), vec3(0.38, 0.46, 0.62), fres);
    col += envRefl * (0.14 + 0.42 * fres) * (1.15 - rg * 0.65) + vec3(0.26, 0.32, 0.44) * spec * (1.0 - rg) * 0.22;
    // Subtle warm/cool street-edge sheen reflections along curbs
    float edgeGlow = exp(-pow((abs(x) - 10.6) * 0.38, 2.0)) * lampsOn;
    col += mix(vec3(0.95, 0.62, 0.32), vec3(0.42, 0.72, 1.0), step(0.0, x) * 0.35) * edgeGlow * (0.08 + 0.16 * fres) * (1.0 - rg * 0.5); }
  float edge = abs(abs(x) - 12.5); vec3 neon = x < 0.0 ? vec3(1.0, 0.9, 0.78) : vec3(0.88, 0.92, 1.0); // 3D upgrade: painted white edge lines, not neon tubes
  col += neon * (1.0 - smoothstep(0.0, 0.22 + px, edge)) * 0.75;
  float dash = (1.0 - smoothstep(0.0, 0.07 + px, abs(abs(x) - 0.2))); // double solid yellow centre line
  col += vec3(1.0, 0.72, 0.18) * dash * 0.75 * (runLaneW > 0.0 ? 0.0 : 1.0); // the runner hides the double yellow (its 7 lanes cross the centre)
  // white lane dashes between the two lanes each way, asphalt grain and wheel-worn tracks
  float ldash = step(0.62, fract(z / 9.0)) * (1.0 - smoothstep(0.0, 0.1 + px, abs(abs(x) - 6.0)));
  if (runLaneW > 0.0) { ldash = step(0.55, fract(z / 9.0)) * step(abs(x), 12.3) * (1.0 - smoothstep(0.0, 0.1 + px, abs(fract(x / runLaneW) - 0.5) * runLaneW)); } // runner: lane dashes on the runner's own lane boundaries (7 x 3.57 m / 5 x 5 m)
  col += vec3(0.88, 0.90, 0.96) * ldash * 0.72;
  // street lamp light pools on the asphalt under every lamp (both sides, every 37.5 m, like the lamp props)
  { float lz = (fract((z - 18.75) / 37.5 + 0.5) - 0.5) * 37.5; float dx = 12.0 - abs(x); col += lampsOn * vec3(1.0, 0.62, 0.32) * 0.22 * exp(-lz * lz / 40.0 - dx * dx / 30.0); }
  col *= 0.93 + 0.1 * smoothstep(0.0, 1.0, fract(sin(dot(vec2(floor(z * 4.0), floor(x * 4.0)), vec2(12.9898, 78.233))) * 43758.5453)) * (1.0 - smoothstep(0.02, 0.2, length(vec2(fwidth(z), px))));
  col *= 1.0 - 0.18 * (1.0 - smoothstep(0.3, 1.2, abs(abs(fract((x + 12.0) / 6.0) - 0.5) * 6.0 - 1.0))); // worn wheel tracks
  // gfx upgrade: procedural asphalt micro-grain, patchy lane wear and faint polished tire tracks (faded with distance, no shimmer)
  { float nearK = 1.0 - smoothstep(0.03, 0.3, length(vec2(fwidth(z), px)));
    float micro = vn(vec2(x * 5.3, z * 5.1)) * 0.6 + vn(vec2(x * 11.0, z * 10.3)) * 0.4;
    col *= 1.0 + (micro - 0.5) * 0.16 * (0.25 + 0.75 * nearK);
    float laneW = vn(vec2(x * 0.21, z * 0.035) + 13.0); col *= 1.0 + (laneW - 0.5) * 0.14;
    float tracks = exp(-pow((abs(x) - 3.1) / 0.38, 2.0)) + exp(-pow((abs(x) - 8.9) / 0.38, 2.0)) + (runLaneW > 0.0 ? 0.6 * exp(-pow((abs(x) - 1.6) / 0.35, 2.0)) : 0.0);
    col *= 1.0 - clamp(tracks, 0.0, 1.0) * 0.07 * (0.6 + 0.4 * vn(vec2(x * 0.5, z * 0.08)));
    // dry-road sheen: a faint warm sky reflection at grazing angles (wet roads already reflect below)
    vec3 Vg = normalize(cameraPosition - vW); float frG = pow(1.0 - clamp(abs(Vg.y), 0.0, 1.0), 5.0);
    col += skyHaze * frG * 0.05 * (1.0 - smoothstep(60.0, 400.0, length(cameraPosition - vW)) * 0.5); }
  // WEATHER-RESPONSIVE ASPHALT: the road retains a faint polished-night sheen when dry, then progressively
  // darkens and reflects the sky, puddles and lamp streaks as the existing rain cycle intensifies.
  { float spill = exp(-edge * 0.7) * (0.012 + wetness * 0.018); col += neon * spill;
    vec2 pq = vec2(x * 0.16, z * 0.045); float wet = max(wetness, wetFloorU); float pud = smoothstep(0.6, 0.72, vn(pq) * 0.7 + vn(pq * 2.7 + 5.3)) * (1.0 - smoothstep(10.5, 12.0, abs(x)));
    vec3 V = normalize(cameraPosition - vW); float fres = pow(1.0 - clamp(abs(V.y), 0.0, 1.0), 4.0);
    float shim = 0.88 + 0.12 * sin(z * 0.9 + time * (1.4 + wet * 1.5) + vn(vec2(x, z) * 0.5) * 6.0);
    vec3 refl = vec3(0.85, 0.52, 0.36) * 0.018 + skyHaze * 0.035 + vec3(0.10, 0.04, 0.16) * 0.02;
    col = mix(col, col * 0.58, pud * wet * 0.55);
    col += refl * shim * wet * (pud * (0.18 + 0.42 * fres) + fres * 0.05);
    float sz = (fract((z - 18.75) / 37.5 + 0.5) - 0.5) * 37.5;
    float along = sz > 0.0 ? exp(-sz / 9.0) : exp(-sz * sz / 2.0);
    float sx = abs(x) - 11.3; float across = exp(-sx * sx / (0.18 + 0.02 * abs(sz)));
    float rip = 0.55 + 0.45 * vn(vec2(x * 2.5, z * 0.9 + time * (0.25 + wet * 0.6)));
    col += lampsOn * vec3(1.0, 0.62, 0.34) * along * across * rip * wet * (0.28 + 0.45 * fres) * (0.55 + 0.65 * pud) * 0.62; }
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  ${'#include <fog_fragment>'}
}` });
  const lampsU = { value: 1 };
  const wetnessU = { value: 0 }; const wetFloorU = { value: 0 };
  Object.assign(roadMat.uniforms, { runLaneW: runLaneWU, travel: travelU, time: timeU, bendTex: bendTexU, bendD: bendDU, lampsOn: lampsU, wetness: wetnessU, wetFloorU, asDiff: { value: roadTex('as_wet_diff.webp', true) }, asNor: { value: roadTex('as_wet_nor.webp', false) }, asRough: { value: roadTex('as_wet_rough.webp', false) }, off: offU, skyHaze: envU.skyHaze });
  const roadGeo = (() => { // rows 1.5 m apart for the first 150 m, growing to ~150 m at the horizon: a curve is smooth where you see it, and fewer rows overall (~330) than the old uniform 600
    const zs: number[] = []; let z = 100; while (z > -12000) { zs.push(z); const a = Math.max(0, -z); z -= Math.max(1.5, Math.min(150, 1.5 + a * 0.045)); } zs.push(-12000);
    const pos: number[] = [], uv: number[] = [], idx: number[] = []; zs.forEach((zz, i) => { pos.push(-14, 0.15, zz, 14, 0.15, zz); uv.push(0, i, 1, i); if (i) { const a = (i - 1) * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } });
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('normal', new THREE.Float32BufferAttribute(zs.flatMap(() => [0, 1, 0, 0, 1, 0]), 3)); g.setIndex(idx); return g; })();
  const road = new THREE.Mesh(roadGeo, roadMat); road.frustumCulled = false; group.add(road);

  // ---- instanced props
  interface Kind { meshes: THREE.InstancedMesh[]; per: number; parts: THREE.Matrix4[] }
  const kinds: Record<string, Kind> = {};
  const facade = (roofCol: number, pool = false, neon = false) => {
    const m = new THREE.ShaderMaterial({
      fog: true, uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { roofCol: { value: new THREE.Color(roofCol) }, lit: { value: 1 } }]),
      vertexShader: `${FOG_PARS_V}\n${BEND_GLSL}varying vec3 vW; varying vec3 vN; varying float vId; varying vec3 vL; varying vec3 vS; varying vec2 vC; void main(){ vec4 w = modelMatrix * instanceMatrix * vec4(position, 1.0); vW = w.xyz; vL = position; vC = instanceMatrix[3].xz; vS = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz)); vN = normalize(mat3(modelMatrix * instanceMatrix) * normal); vId = float(gl_InstanceID); w.xyz = bendRigid(w.xyz, (modelMatrix * vec4(instanceMatrix[3].xyz, 1.0)).xyz); vec4 mvPosition = viewMatrix * w; gl_Position = projectionMatrix * mvPosition;\n#include <fog_vertex>\n}`,
      fragmentShader: `${FOG_PARS_F}\nuniform vec3 roofCol; uniform float lit; uniform float travel; uniform float time; varying vec3 vW; varying vec3 vN; varying float vId; varying vec3 vL; varying vec3 vS; varying vec2 vC;
float h2(vec2 c){ vec2 p = fract(c * vec2(0.1031, 0.103)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }
void main(){
  vec3 n = normalize(vN); float up = n.y;
  float shade = 0.55 + 0.45 * max(0.0, dot(n, normalize(vec3(-0.4, 0.8, 0.45))));
  // premium facades (Dec 1): each building picks a style from its position (glass / concrete / brick / stone, tinted),
  // its own window grid in metres (local, so it never swims), lit interiors with warm / cool / neutral rooms, floor slabs,
  // corner piers, a lit shop / lobby floor at street level and an aviation light on the tall ones
  float sH = h2(vC * 0.173 + 3.1), sH2 = h2(vC * 0.291 + 7.7), sH3 = h2(vC * 0.07 + 1.9);
  float yM = vL.y * vS.y; // metres above the building's base
  // round 2 (Dec 1): six brighter styles (teal / bronze glass, white concrete, sandstone, red brick, slate) and a warm
  // street-light wash up the lower floors so the city reads rich at night
  vec3 base = sH < 0.17 ? vec3(0.05, 0.1, 0.13) : sH < 0.3 ? vec3(0.13, 0.09, 0.05) : sH < 0.5 ? vec3(0.24, 0.235, 0.225) : sH < 0.66 ? vec3(0.27, 0.21, 0.14) : sH < 0.84 ? vec3(0.22, 0.09, 0.06) : vec3(0.11, 0.12, 0.14);
  base *= 0.8 + 0.45 * sH2; bool glass = sH < 0.3;
  vec3 col = base * shade + vec3(1.0, 0.66, 0.36) * (glass ? 0.05 : 0.16) * exp(-yM / 14.0);
  if (up > 0.5) { col = mix(vec3(0.06, 0.06, 0.065), roofCol, 0.35) * shade; float ru = step(0.82, h2(floor(vL.xz * vS.xz / 3.0) + vC)); col += ru * vec3(0.05); ${pool ? 'col += vec3(0.1, 0.8, 1.0) * 0.6 * step(abs(fract(vW.x * 0.02 + vId * 0.37) - 0.5), 0.18) * step(abs(fract((vW.z - travel) * 0.02) - 0.5), 0.12);' : ''}
    col += vec3(1.0, 0.1, 0.08) * (1.0 - smoothstep(0.4, 0.9, length(vL.xz * vS.xz))) * step(55.0, vS.y) * step(0.99, vL.y) * step(0.5, fract(time * 0.8 + sH)) * 3.0; }
  else if (up > -0.5) {
    float u = abs(n.x) > 0.5 ? vL.z * vS.z : vL.x * vS.x; float wdt = abs(n.x) > 0.5 ? vS.z : vS.x;
    float cw = glass ? mix(1.8, 2.6, sH2) : mix(2.8, 4.2, sH2), fh = mix(3.2, 3.9, sH3);
    vec2 cell = vec2(floor(u / cw), floor(yM / fh)); vec2 f = vec2(fract(u / cw), fract(yM / fh));
    float wx = glass ? 0.04 : 0.24, wy0 = glass ? 0.12 : 0.3, wy1 = glass ? 0.95 : 0.82;
    float win = step(wx, f.x) * step(f.x, 1.0 - wx) * step(wy0, f.y) * step(f.y, wy1) * step(4.2, yM);
    float edge = min(u + wdt * 0.5, wdt * 0.5 - u); float pier = 1.0 - step(0.9, edge); win *= 1.0 - pier;
    float litF = mix(0.4, 0.78, h2(vC * 0.53)) * lit;
    float on = step(1.0 - litF, h2(cell + vC * 0.37));
    float hue = h2(cell * 1.3 + vC);
    vec3 wc = hue < 0.55 ? vec3(1.0, 0.72, 0.42) : hue < 0.8 ? vec3(1.0, 0.9, 0.75) : vec3(0.62, 0.78, 1.0);
    vec3 room = wc * (0.55 + 0.7 * h2(cell * 2.1 + vC)) * (0.7 + 0.5 * f.y); // ceiling-lit rooms
    vec3 dark = glass ? mix(vec3(0.03, 0.05, 0.08), vec3(0.1, 0.14, 0.2), f.y) + base * 0.4 : vec3(0.035, 0.04, 0.055);
    col = mix(col, mix(dark, room * 1.6, on), win);
    // Fine mullions, recessed window reveals and subtle vertical glass reflections add real facade depth
    // without adding draw calls or texture memory. The reflections are strongest on the glass tower variants.
    float mullion = max(1.0 - smoothstep(0.018, 0.045, min(f.x, 1.0 - f.x)), 1.0 - smoothstep(0.018, 0.05, min(f.y, 1.0 - f.y)));
    col = mix(col, base * 0.42, win * mullion * (glass ? 0.72 : 0.42));
    float reveal = (1.0 - smoothstep(0.0, 0.055, abs(f.x - 0.035))) + (1.0 - smoothstep(0.0, 0.055, abs(f.x - 0.965)));
    col += vec3(0.12, 0.2, 0.28) * reveal * win * (glass ? 0.38 : 0.12);
    float glassStreak = glass ? pow(max(0.0, sin(u * 0.17 + vC.x * 0.11)), 18.0) * (0.35 + 0.65 * f.y) : 0.0;
    col += vec3(0.12, 0.24, 0.32) * glassStreak * 0.22;
    col *= 1.0 - (glass ? 0.0 : 0.3 * (1.0 - smoothstep(0.0, 0.08, abs(f.y - 0.04)))) * step(4.2, yM); // floor slabs
    // Added facade micro-architecture: recessed spandrel bands, subtle weathering and varied floor lighting.
    // These are stable in building-local coordinates and analytic, so they add no texture fetches or draw calls.
    float floorLine = 1.0 - smoothstep(0.012, 0.045, abs(f.y - 0.018));
    float spandrel = step(0.12, f.y) * (1.0 - smoothstep(0.12, 0.2, f.y));
    col *= 1.0 - floorLine * (glass ? 0.12 : 0.22);
    col = mix(col, base * (glass ? 0.62 : 0.76) * shade, spandrel * (glass ? 0.25 : 0.48));
    float weather = smoothstep(0.62, 0.94, h2(vec2(floor(u * 0.22), floor(yM * 0.13)) + vC * 0.19));
    float streak = pow(max(0.0, sin(u * 0.31 + vC.x * 1.7)), 14.0) * (1.0 - smoothstep(0.0, 0.8, f.y));
    col *= 1.0 - weather * streak * (glass ? 0.035 : 0.075);
    // Occasional balcony / ledge silhouettes on concrete and residential facades.
    float balconyRow = 1.0 - smoothstep(0.015, 0.055, abs(f.y - 0.84));
    float balcony = balconyRow * (1.0 - step(0.78, h2(vC * 0.41 + floor(cell.y)))) * (glass ? 0.0 : 1.0);
    col = mix(col, base * 0.52, balcony * 0.38);
    col = mix(col, base * 1.4 * shade, pier * 0.6);
    // street level: a lit shop front / lobby with a coloured awning band on buildings with room for one
    float shop = step(yM, 4.0) * step(0.8, yM) * step(1.2, edge) * step(6.0, vS.y);
    vec3 sc = h2(vC * 0.9) < 0.5 ? vec3(1.0, 0.82, 0.55) : vec3(0.85, 0.92, 1.0);
    col = mix(col, sc * (0.7 + 0.3 * step(0.5, fract(u / 2.2))) * 0.9, shop);
    float aw = step(4.0, yM) * step(yM, 4.6) * step(6.0, vS.y); vec3 awc = sH3 < 0.33 ? vec3(0.35, 0.05, 0.04) : sH3 < 0.66 ? vec3(0.04, 0.16, 0.1) : vec3(0.05, 0.07, 0.2);
    col = mix(col, awc * (0.8 + 0.4 * step(0.5, fract(u / 1.2))), aw);
    // a lit crown band under the roof on about half the mid / high rises (warm or cool white)
    float topM = vS.y - yM; float crown = step(0.5, sH3) * step(24.0, vS.y) * (1.0 - smoothstep(0.5, 1.4, abs(topM - 1.6)));
    col += (sH2 < 0.5 ? vec3(1.0, 0.8, 0.55) : vec3(0.7, 0.85, 1.0)) * crown * 0.75;
  }
  ${neon ? `// futuristic neon city: glowing corner strips, a lit crown, floor bands, a scrolling LED ticker and a blinking
  // aviation light, per tower colour (magenta / cyan / violet / gold); all analytic, no textures, no extra draw calls
  float hI = h2(vec2(vId * 0.73, 5.1)), hJ = h2(vec2(vId * 1.31, 2.7));
  vec3 nc = hI < 0.34 ? vec3(1.0, 0.22, 0.85) : hI < 0.68 ? vec3(0.15, 0.88, 1.0) : hI < 0.88 ? vec3(0.62, 0.32, 1.0) : vec3(1.0, 0.74, 0.25);
  float pulse = 0.85 + 0.15 * sin(time * 1.7 + vId * 2.3);
  float mainB = step(vL.y, 1.0);
  if (up < 0.5 && up > -0.5) {
    float ac = abs(n.x) > 0.5 ? (0.5 - abs(vL.z)) * vS.z : (0.5 - abs(vL.x)) * vS.x;
    float corner = (1.0 - smoothstep(0.12, 0.5, ac)) * mainB;
    float topD = (1.0 - vL.y) * vS.y;
    float crown = (1.0 - smoothstep(0.15, 0.6, abs(topD - 1.4))) * mainB;
    float dB = abs(fract(vW.y / 21.0 + 0.5) - 0.5) * 21.0;
    float band = step(0.55, hJ) * (1.0 - smoothstep(0.06, 0.28, dB)) * step(8.0, vW.y) * step(1.8, topD) * mainB;
    float u = abs(n.x) > 0.5 ? vW.z - travel : vW.x;
    float tk = step(0.7, hJ) * mainB * (1.0 - smoothstep(0.9, 1.3, abs(vL.y * vS.y - vS.y * 0.62)));
    float led = tk * step(0.45, fract(u * 0.35 - time * 1.6)) * (0.6 + 0.4 * step(0.5, fract(u * 0.07 + time * 0.2)));
    col = mix(col, col * 0.4, tk * 0.8);
    // SHUTO PBR neon city overhaul (AYE-139): vibrant cyan/magenta/amber architectural trims & LED bands
      nc = mix(nc, vec3(0.28, 0.92, 1.0), 0.32); col += nc * (corner * 0.82 + crown * 1.15 + band * 0.62) * pulse + vec3(1.0, 0.72, 0.96) * led * 0.78; // 3D upgrade: lit trims, not neon
  } else if (up > 0.5) {
    float re = min((0.5 - abs(vL.x)) * vS.x, (0.5 - abs(vL.z)) * vS.z);
    col += nc * (1.0 - smoothstep(0.2, 0.7, re)) * 0.4 * mainB * pulse;
    col += vec3(1.0, 0.1, 0.08) * (1.0 - smoothstep(0.5, 1.0, length(vL.xz * vS.xz))) * step(1.0, vL.y) * step(60.0, vS.y) * step(0.5, fract(time * 0.8 + hI)) * 3.0;
  }` : ''}
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  ${neon ? `#ifdef USE_FOG
  // towers: a lighter, darker haze so the far skyline keeps its neon instead of washing out pink
  float fogF = smoothstep(fogNear, fogFar, vFogDepth) * 0.62; gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor * 0.7, fogF);
  #endif` : '#include <fog_fragment>'}
}` });
    m.uniforms.travel = travelU; m.uniforms.bendTex = bendTexU; m.uniforms.bendD = bendDU; m.uniforms.time = timeU; return m;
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
  // far trees (3D upgrade, Nov 30): past the detail distance the CC0 glTF pine / olive (1-2k triangles each) give way
  // to procedural stand-ins of the same size and colour (~30 triangles, vertex-coloured, one draw call each), so the
  // forests reach the fog instead of stopping at the detail line, for ~1/50 of the triangles
  const vcol = (g: THREE.BufferGeometry, hex: number) => { const c = new THREE.Color(hex); const n = g.attributes.position.count; const a = new Float32Array(n * 3); for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; } g.setAttribute('color', new THREE.BufferAttribute(a, 3)); g.deleteAttribute('uv'); return g; };
  const pineLoGeo = mergeGeometries([vcol(new THREE.CylinderGeometry(0.28, 0.42, 11, 4, 1, true).translate(0, 5.5, 0).toNonIndexed(), 0x3a2a1e),
    vcol(new THREE.ConeGeometry(5.0, 8.5, 6, 1).translate(0, 13.2, 0).toNonIndexed(), 0x1b2e1c), vcol(new THREE.ConeGeometry(3.6, 7.5, 6, 1).translate(0, 18.0, 0).toNonIndexed(), 0x203722)]);
  const oliveLoGeo = mergeGeometries([vcol(new THREE.CylinderGeometry(0.2, 0.3, 2.4, 4, 1, true).translate(0, 1.2, 0).toNonIndexed(), 0x3a2e24),
    vcol(new THREE.IcosahedronGeometry(1, 0).scale(3.2, 2.4, 3.2).translate(0, 3.6, 0).toNonIndexed(), 0x2c3a24)]);
  const loTreeMat = bendMat(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.88, metalness: 0.02, normalMap: procDet?.nor ?? null, normalScale: new THREE.Vector2(0.5, 0.5), envMapIntensity: 0.45 }));
  const palmMat = bendMat(new THREE.MeshStandardMaterial({ color: 0x1f3a1c, roughness: 0.8, emissive: 0x06120a }));
  // utility poles with a cross-arm, split-rail fences and wooden docks (back roads / towns / shores)
  const poleGeo = mergeGeometries([new THREE.CylinderGeometry(0.13, 0.18, 10, 5).translate(0, 5, 0).toNonIndexed(), new THREE.BoxGeometry(2.6, 0.16, 0.16).translate(0, 9.2, 0).toNonIndexed(), new THREE.BoxGeometry(1.6, 0.12, 0.12).translate(0, 8.4, 0).toNonIndexed()]);
  const fenceGeo = mergeGeometries([0, 1, 2, 3].map((i) => new THREE.BoxGeometry(0.14, 1.2, 0.14).translate(0, 0.6, -6 + i * 4).toNonIndexed()).concat([new THREE.BoxGeometry(0.07, 0.1, 12).translate(0, 0.55, 0).toNonIndexed(), new THREE.BoxGeometry(0.07, 0.1, 12).translate(0, 1.0, 0).toNonIndexed()]));
  const dockGeo = mergeGeometries([new THREE.BoxGeometry(34, 0.3, 3.6).translate(15, 0.9, 0).toNonIndexed(), ...[0, 1, 2, 3, 4, 5].flatMap((i) => [new THREE.CylinderGeometry(0.18, 0.18, 2.6, 4).translate(-1 + i * 6.4, 0, 1.6).toNonIndexed(), new THREE.CylinderGeometry(0.18, 0.18, 2.6, 4).translate(-1 + i * 6.4, 0, -1.6).toNonIndexed()]), new THREE.BoxGeometry(6, 0.3, 9).translate(33, 0.9, 0).toNonIndexed()]);
  const woodMat = bendMat(new THREE.MeshStandardMaterial({ color: 0x4b3728, roughness: 0.86, normalMap: procDet?.nor ?? null, normalScale: new THREE.Vector2(0.45, 0.45), roughnessMap: procDet?.rgh ?? null, emissive: 0x0c0805 }));
  const lampGeo = mergeGeometries([new THREE.CylinderGeometry(0.12, 0.16, 8, 4).translate(0, 4, 0).toNonIndexed(), new THREE.BoxGeometry(1.6, 0.25, 0.4).translate(0.7, 8, 0).toNonIndexed()]);
  const lampHead = new THREE.BoxGeometry(1.1, 0.12, 0.45).translate(1.25, 7.82, 0);
  const add = (name: string, geos: [THREE.BufferGeometry, THREE.Material, THREE.Matrix4?][], per: number) => {
    const cap = per * SLOTS; const meshes = geos.map(([g, m]) => { const im = new THREE.InstancedMesh(g, m, cap); im.frustumCulled = false; im.count = 0; im.instanceMatrix.setUsage(THREE.DynamicDrawUsage); props.add(im); return im; });
    kinds[name] = { meshes, per, parts: geos.map(([, , mm]) => mm ?? new THREE.Matrix4()) };
  };
  add('house', [[houseGeo, facade(0x3a2230)]], 40);
  add('mansion', [[mansionGeo, facade(0x2b2440, true)]], 18);
  add('tower', [[towerGeo, facade(0x161424)]], 32);
  // premium city (Dec 1): more building shapes so no two blocks look cloned — setback skyscrapers, slim towers with a
  // crown, mid-rise apartments with balconies and rooftop plant, low shop strips; all share the facade program
  const bx = (w: number, h: number, d: number, y: number, x = 0, z = 0) => new THREE.BoxGeometry(w, h, d).translate(x, y + h / 2, z).toNonIndexed();
  const towerTGeo = mergeGeometries([bx(1, 0.5, 1, 0), bx(0.8, 0.3, 0.8, 0.5), bx(0.56, 0.17, 0.56, 0.8), bx(0.3, 0.03, 0.3, 0.97), new THREE.CylinderGeometry(0.012, 0.02, 0.1, 4).translate(0, 1.05, 0).toNonIndexed()]);
  const towerSGeo = mergeGeometries([bx(1, 0.9, 1, 0), bx(0.86, 0.05, 0.86, 0.9), new THREE.ConeGeometry(0.5, 0.12, 4, 1).rotateY(Math.PI / 4).translate(0, 1.01, 0).toNonIndexed()]);
  const midGeo = (floors: number) => { const H = floors * 3.4 + 1.2, W = 20, D = 14; const parts = [bx(W, H, D, 0), bx(5, 3, 4, H, -4, 1), new THREE.CylinderGeometry(1.4, 1.4, 2.6, 8).translate(5, H + 1.3, -2).toNonIndexed()];
    for (let f = 1; f < floors; f++) for (let c = 0; c < 5; c++) for (const sd of [-1, 1]) if ((f + c) % 2 === 0 || c === 2) parts.push(bx(2.6, 0.18, 1.3, f * 3.4 + 1.0, -8 + c * 4, sd * (D / 2 + 0.65)));
    return mergeGeometries(parts); };
  const stripGeo = mergeGeometries([bx(1, 1, 1, 0), bx(1.02, 0.08, 1.02, 1.0)]);
  add('towerT', [[towerTGeo, facade(0x1c1a22, false, true)]], 18); add('towerS', [[towerSGeo, facade(0x22202a, false, true)]], 16);
  // City identity landmark: a compact illuminated gateway/sculpture placed in selected urban blocks.
  // One instanced draw keeps it inexpensive while giving the skyline a recognizable focal point.
  const beaconGeo = mergeGeometries([
    bx(1, 0.09, 0.72, 0),
    bx(0.09, 0.9, 0.09, 0.09, -0.42, -0.28), bx(0.09, 0.9, 0.09, 0.09, 0.42, -0.28),
    bx(0.09, 0.9, 0.09, 0.09, -0.42, 0.28), bx(0.09, 0.9, 0.09, 0.09, 0.42, 0.28),
    bx(0.96, 0.08, 0.08, 0.91), bx(0.08, 0.08, 0.64, 0.91),
    new THREE.TorusGeometry(0.25, 0.025, 6, 20).translate(0, 0.73, 0).toNonIndexed(),
    new THREE.SphereGeometry(0.075, 10, 8).translate(0, 0.73, 0).toNonIndexed(),
  ]);
  const beaconMat = bendMat(new THREE.MeshStandardMaterial({ color: 0x25354b, metalness: 0.72, roughness: 0.28, emissive: 0x087bba, emissiveIntensity: 1.8 }));
  add('cityBeacon', [[beaconGeo, beaconMat]], 2);
  add('mid6', [[midGeo(6), facade(0x24222a)]], 14); add('mid10', [[midGeo(10), facade(0x24222a)]], 10);
  add('strip', [[stripGeo, facade(0x2a262c)]], 20);
  add('palm', [[palmGeo, palmMat]], 36);
  add('pineLo', [[pineLoGeo, loTreeMat]], 24); add('oliveLo', [[oliveLoGeo, loTreeMat]], 24);
  add('stree', [[oliveLoGeo, loTreeMat]], 24);
  // t1157u: 6 distinct architectural storefront/building archetypes (shared PBR vertex-color mat, anti-repetition pooled)
  const variedShopMat = bendMat(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.72, metalness: 0.12, normalMap: procDet?.nor ?? null, normalScale: new THREE.Vector2(0.35, 0.35), roughnessMap: procDet?.rgh ?? null, envMapIntensity: 0.85 })); // rigid bend: town shop rows stay locked to the road edges through curves (were left in flat road space and slid sideways)
  const variedShopGeos = buildVariedShopGeometries();
  for (const sk of SHOP_ARCHETYPES) add(sk, [[variedShopGeos[sk], variedShopMat]], 8);
  const shopPicker = new AntiRepeatPicker<ShopArchetype>(SHOP_ARCHETYPES, 3); // street / park trees in town (Dec 1)
  // two more street-tree types / shades (David, Dec 1 12:20 AM "trees are all in a row"): a tall oval lime / plane tree
  // and a dark columnar cypress, mixed at random with the round one
  const streeBGeo = mergeGeometries([vcol(new THREE.CylinderGeometry(0.18, 0.28, 3.2, 4, 1, true).translate(0, 1.6, 0).toNonIndexed(), 0x40342a),
    vcol(new THREE.IcosahedronGeometry(1, 1).scale(2.5, 3.1, 2.5).translate(0, 5.2, 0).toNonIndexed(), 0x263b1c), vcol(new THREE.IcosahedronGeometry(1, 1).scale(1.9, 2.1, 1.9).translate(0.6, 7.4, 0.3).toNonIndexed(), 0x2e4622), vcol(new THREE.IcosahedronGeometry(1, 1).scale(1.6, 1.8, 1.6).translate(-0.7, 6.4, -0.4).toNonIndexed(), 0x223518)]);
  const streeCGeo = mergeGeometries([vcol(new THREE.CylinderGeometry(0.14, 0.2, 1.4, 4, 1, true).translate(0, 0.7, 0).toNonIndexed(), 0x3a2e24),
    vcol(new THREE.ConeGeometry(1.25, 7.5, 6, 1).translate(0, 4.9, 0).toNonIndexed(), 0x1f3420)]);
  add('streeB', [[streeBGeo, loTreeMat]], 20); add('streeC', [[streeCGeo, loTreeMat]], 14);
  // Low roadside verge clumps add a soft transition from pavement to the wider landscape.
  // Each clump is one compact merged mesh and all placements share a single instanced draw.
  const vergeGeo = mergeGeometries([
    new THREE.ConeGeometry(0.34, 0.72, 5, 1).translate(-0.22, 0.36, 0).toNonIndexed(),
    new THREE.ConeGeometry(0.28, 0.56, 5, 1).translate(0.18, 0.28, 0.16).rotateY(0.8).toNonIndexed(),
    new THREE.ConeGeometry(0.22, 0.48, 5, 1).translate(0.02, 0.24, -0.2).rotateY(1.7).toNonIndexed(),
  ]);
  const vergeMat = bendMat(new THREE.MeshStandardMaterial({ color: 0x526b38, roughness: 0.96, vertexColors: false, emissive: 0x080e05, flatShading: true }));
  add('verge', [[vergeGeo, vergeMat]], 100);
  // Roadside delineator posts: reflective markers add readable road edges at night and in rain.
  // Two instanced parts share the same placements: a dark polymer post and a bright reflective band.
  const delineatorPostGeo = mergeGeometries([
    new THREE.CylinderGeometry(0.075, 0.11, 0.72, 6).translate(0, 0.36, 0).toNonIndexed(),
    new THREE.CylinderGeometry(0.12, 0.12, 0.08, 6).translate(0, 0.08, 0).toNonIndexed(),
  ]);
  const delineatorBandGeo = new THREE.CylinderGeometry(0.083, 0.083, 0.14, 6).translate(0, 0.51, 0).toNonIndexed();
  const delineatorPostMat = bendMat(new THREE.MeshStandardMaterial({ color: 0x20252a, roughness: 0.72, metalness: 0.12 }));
  const delineatorBandMat = bendMat(new THREE.MeshBasicMaterial({ color: new THREE.Color(2.1, 1.85, 1.25), toneMapped: false, fog: true }));
  add('delineator', [[delineatorPostGeo, delineatorPostMat], [delineatorBandGeo, delineatorBandMat]], 20);
  add('lamp', [[lampGeo, bendMat(new THREE.MeshStandardMaterial({ color: 0x202030, roughness: 0.6 }))], [lampHead, bendMat(new THREE.MeshBasicMaterial({ color: 0xffc777, toneMapped: false }))]], 10);
  // Warm emissive glass at the lamp head makes each fixture read as an actual light source.
  const lampGlowGeo = new THREE.SphereGeometry(0.22, 8, 6).scale(1.7, 0.42, 0.72).translate(1.25, 7.72, 0);
  const lampGlowMat = bendMat(new THREE.MeshBasicMaterial({ color: new THREE.Color(3.4, 1.95, 0.8), toneMapped: false, fog: true }));
  add('lampGlow', [[lampGlowGeo, lampGlowMat]], 10);
  // Procedural illuminated fascia panels give existing storefronts a stronger street-level identity.
  const shopSignGeo = mergeGeometries([new THREE.BoxGeometry(5.2, 0.92, 0.22).translate(0, 4.25, 0).toNonIndexed(), new THREE.BoxGeometry(5.45, 0.09, 0.3).translate(0, 4.78, 0).toNonIndexed(), new THREE.BoxGeometry(0.12, 1.08, 0.28).translate(-2.58, 4.28, 0).toNonIndexed(), new THREE.BoxGeometry(0.12, 1.08, 0.28).translate(2.58, 4.28, 0).toNonIndexed()]);
  const shopSignMat = bendMat(new THREE.MeshStandardMaterial({ color: 0x162038, roughness: 0.32, metalness: 0.35, emissive: 0x22d3ee, emissiveIntensity: 1.55 }));
  add('shopSign', [[shopSignGeo, shopSignMat]], 24);
  add('fronthouse', [[houseGeo, facade(0x3a2a34)]], 8); add('fencelot', [[fenceGeo, woodMat]], 8);
  add('pole', [[poleGeo, woodMat]], 8); add('fence', [[fenceGeo, woodMat]], 16); add('dock', [[dockGeo, woodMat]], 6);
  // CC0 glTF props (tevy.dev, LOD2): one InstancedMesh per sub-mesh, its node transform folded in
  const glbKind = async (name: string, file: string, per: number, scale = 1) => {
    const g = await loadProp(`${base}world/${file}`); const geos: [THREE.BufferGeometry, THREE.Material, THREE.Matrix4][] = [];
    g.scene.updateMatrixWorld(true);
    g.scene.traverse((n: any) => { if (!n.isMesh || /furled|_tilt/.test(n.name) || /furled|_tilt/.test(n.parent?.name ?? '')) return; const m = (n.material as THREE.MeshStandardMaterial).clone(); for (const k of ['map', 'normalMap', 'roughnessMap']) { const t = (m as any)[k]; if (t) t.anisotropy = maxAniso; } (m as any).fog = true; bendMat(m); geos.push([n.geometry, m, n.matrixWorld.clone().premultiply(new THREE.Matrix4().makeScale(scale, scale, scale))]); });
    add(name, geos, per);
  };
  // ---- roadside life (David, Nov 25 6:44 PM): grounded, aligned to the road, never in the lane (the road is |x| < 14)
  const cpDiff = roadTex('cp_diff.webp', true, 1.5, 42); const cpNor = roadTex('cp_nor_gl.webp', false, 1.5, 42);
  const concrete = bendMat(new THREE.MeshStandardMaterial({ map: cpDiff, normalMap: cpNor, normalScale: new THREE.Vector2(0.6, 0.6), color: 0x7b7884, roughness: 0.85, envMapIntensity: 0.5 }));
  const concreteV = bendMat(new THREE.MeshStandardMaterial({ map: cpDiff, normalMap: cpNor, normalScale: new THREE.Vector2(0.6, 0.6), color: 0x7b7884, roughness: 0.85, envMapIntensity: 0.5 }), undefined, false); // kerbs run a whole chunk: bent vertex by vertex
  add('walk', [[new THREE.BoxGeometry(4, 0.18, CHUNK, 1, 1, 30).translate(0, 0.09, 0), concreteV]], 2); // sidewalk strip, both sides
  // Raised curb lips separate the sidewalk from the carriageway. Subdivided along Z so they
  // follow the same curved road deformation as the sidewalk instead of cutting through it.
  const curbMat = bendMat(new THREE.MeshStandardMaterial({ map: cpDiff, normalMap: cpNor, normalScale: new THREE.Vector2(0.5, 0.5), color: 0x9c98a2, roughness: 0.78, metalness: 0.05, envMapIntensity: 0.45 }));
  const curbGeo = new THREE.BoxGeometry(0.24, 0.24, CHUNK, 1, 1, 30).translate(0, 0.12, 0);
  add('curb', [[curbGeo, concreteV]], 2);
  // High-contrast zebra crossings at both streamed town/city intersections. A single instanced
  // stripe mesh keeps the markings crisp without creating dozens of independent scene objects.
  const crosswalkMat = bendMat(new THREE.MeshStandardMaterial({ color: 0xe8e6df, roughness: 0.78, metalness: 0.0, emissive: 0x111116 }));
  const crosswalkGeo = new THREE.BoxGeometry(1.28, 0.035, 0.82).translate(0, 0.035, 0);
  add('crosswalk', [[crosswalkGeo, crosswalkMat]], 64);
  // Tactile warning pads at the curb ramps help visually communicate pedestrian crossing points.
  const tactileMat = bendMat(new THREE.MeshStandardMaterial({ color: 0xd4ad68, roughness: 0.9, metalness: 0.0, emissive: 0x100b04 }));
  const tactileGeo = mergeGeometries([
    new THREE.BoxGeometry(1.55, 0.045, 0.92).translate(0, 0.045, 0).toNonIndexed(),
    ...Array.from({ length: 7 }, (_, i) => new THREE.CylinderGeometry(0.055, 0.055, 0.035, 6).translate(-0.62 + i * 0.207, 0.085, 0).toNonIndexed()),
  ]);
  add('tactile', [[tactileGeo, tactileMat]], 8);
  // City intersections: compact three-aspect traffic signals. The lenses are separate instanced parts so
  // their colors stay crisp without per-signal lights or extra scene objects.
  const signalPost = mergeGeometries([
    new THREE.CylinderGeometry(0.09, 0.13, 5.8, 6).translate(0, 2.9, 0).toNonIndexed(),
    // Mast arm and deep backplate keep the signal readable against bright city facades.
    new THREE.BoxGeometry(0.22, 0.18, 1.1).translate(0, 5.55, 0.42).toNonIndexed(),
    new THREE.BoxGeometry(0.68, 1.72, 0.48).translate(0, 5.05, 0.98).toNonIndexed(),
    // Individual rain/sun visors above each aspect: real hardware silhouette, not just three glowing dots.
    ...[5.55, 5.05, 4.55].map((y) => new THREE.BoxGeometry(0.42, 0.10, 0.34).translate(0, y + 0.19, 1.22).toNonIndexed()),
    // Compact pedestrian signal housing mounted beside the vehicle head.
    new THREE.BoxGeometry(0.36, 0.52, 0.28).translate(0.72, 4.85, 0.88).toNonIndexed(),
    new THREE.BoxGeometry(0.44, 0.08, 0.34).translate(0.72, 5.15, 0.88).toNonIndexed(),
  ]);
  const signalDark = bendMat(new THREE.MeshStandardMaterial({ color: 0x171b20, roughness: 0.58, metalness: 0.45 }));
  const signalLens = (y: number) => new THREE.SphereGeometry(0.17, 8, 6).scale(1, 1, 0.38).translate(0, y, 1.205);
  const signalRed = bendMat(new THREE.MeshBasicMaterial({ color: new THREE.Color(2.8, 0.12, 0.08), toneMapped: false, fog: true }));
  const signalAmber = bendMat(new THREE.MeshBasicMaterial({ color: new THREE.Color(2.6, 1.0, 0.08), toneMapped: false, fog: true }));
  const signalGreen = bendMat(new THREE.MeshBasicMaterial({ color: new THREE.Color(0.08, 2.2, 0.42), toneMapped: false, fog: true }));
  add('signal', [[signalPost, signalDark], [signalLens(5.55), signalRed], [signalLens(5.05), signalAmber], [signalLens(4.55), signalGreen]], 4);
  add('drive', [[new THREE.BoxGeometry(10, 0.06, 4.2).translate(0, 0.03, 0), concrete]], 8); // driveways, road to garage
  const poolMat = bendMat(new THREE.MeshStandardMaterial({ color: 0x1fb6e8, roughness: 0.08, metalness: 0.1, emissive: 0x0a6a9a, emissiveIntensity: 0.9 }));
  add('pool', [[new THREE.BoxGeometry(5, 0.08, 9).translate(0, 0.05, 0), poolMat], [new THREE.BoxGeometry(6.4, 0.06, 10.4).translate(0, 0.02, 0), concrete]], 6);
  // ---- river bridge (3D upgrade, Nov 30): deck fascia down to the water, stone parapets and end piers on both sides
  // (46 m: the river is 24 m wide and crosses the road at ~30 deg), bent vertex by vertex with the road
  const bridgeGeo = mergeGeometries([-1, 1].flatMap((sd) => [
    new THREE.BoxGeometry(1.2, 2.2, 46, 1, 1, 12).translate(sd * 15.1, -0.75, 0).toNonIndexed(),
    new THREE.BoxGeometry(0.55, 1.0, 46, 1, 1, 12).translate(sd * 14.95, 0.85, 0).toNonIndexed(),
    new THREE.BoxGeometry(0.75, 0.12, 46, 1, 1, 12).translate(sd * 14.95, 1.4, 0).toNonIndexed(),
    ...[-23, 23].map((z) => new THREE.BoxGeometry(1.1, 1.9, 1.1).translate(sd * 14.95, 0.8, z).toNonIndexed()),
    ...[-8, 8].map((z) => new THREE.BoxGeometry(1.6, 4.5, 3.2).translate(sd * 15.1, -2.6, z).toNonIndexed()),
  ]));
  add('bridge', [[bridgeGeo, bendMat(new THREE.MeshStandardMaterial({ color: 0x353944, roughness: 0.86, metalness: 0.12, envMapIntensity: 0.4 }), undefined, false)]], 1);
  // ---- round 2 (Dec 1): overpasses (a cross-street bridge over the road on pillars, 7.8 m clear, ground rides only: the
  // flying rides would clip it) and country rocks (deformed low-poly boulders, vertex-coloured, the far trees' program)
  const glowMatEarly = (c: THREE.Color) => bendMat(new THREE.MeshBasicMaterial({ color: c, toneMapped: false, fog: true }));
  const OVP_W = 100;
  const ovpGeo = mergeGeometries([
    new THREE.BoxGeometry(OVP_W, 1.4, 13).translate(0, 8.5, 0).toNonIndexed(),
    ...[-6.3, 6.3].map((z) => new THREE.BoxGeometry(OVP_W, 1.1, 0.35).translate(0, 9.75, z).toNonIndexed()),
    ...[-18, 18, -44, 44].flatMap((x) => [-3.5, 3.5].map((z) => new THREE.BoxGeometry(1.6, 7.9, 1.6).translate(x, 3.9, z).toNonIndexed())),
    ...[-18, 18, -44, 44].map((x) => new THREE.BoxGeometry(2.2, 0.8, 9.5).translate(x, 7.5, 0).toNonIndexed()),
  ]);
  const ovpLight = mergeGeometries([-6.56, 6.56].map((z) => new THREE.BoxGeometry(OVP_W, 0.14, 0.08).translate(0, 8.05, z).toNonIndexed()));
  add('overpass', [[ovpGeo, bendMat(new THREE.MeshStandardMaterial({ color: 0x232732, roughness: 0.88, metalness: 0.12, envMapIntensity: 0.4 }))], [ovpLight, glowMatEarly(new THREE.Color(2.4, 1.7, 0.9))]], 1);
  const rockGeo = (() => { const g = new THREE.IcosahedronGeometry(1, 1).toNonIndexed(); const p = g.attributes.position as THREE.BufferAttribute; const key = (x: number, y: number, z: number) => `${x.toFixed(3)},${y.toFixed(3)},${z.toFixed(3)}`; const j = new Map<string, number>();
    for (let i = 0; i < p.count; i++) { const k = key(p.getX(i), p.getY(i), p.getZ(i)); if (!j.has(k)) j.set(k, 0.72 + hash12(i * 0.91, 4.4) * 0.5); const f = j.get(k)!; p.setXYZ(i, p.getX(i) * f, p.getY(i) * f * (p.getY(i) < 0 ? 0.6 : 1), p.getZ(i) * f); }
    g.computeVertexNormals(); return vcol(g, 0x6b665e); })();
  add('rock', [[rockGeo, loTreeMat]], 22);
  // ---- highway traffic (3D upgrade): low-poly cars on the parallel highway (never on your road: David, Nov 25 4:35 PM),
  // two lanes each way, head / tail lights that bloom at night; three paint kinds, one draw call per part each
  const carGeo = (paint: number) => mergeGeometries([
    // Lower chassis, painted body and cabin are separate forms so traffic reads as cars rather than moving boxes.
    vcol(new THREE.BoxGeometry(1.95, 0.32, 3.7).translate(0, 0.26, 0).toNonIndexed(), 0x101114),
    vcol(new THREE.BoxGeometry(1.9, 0.62, 4.4).translate(0, 0.68, 0).toNonIndexed(), paint),
    vcol(new THREE.BoxGeometry(1.58, 0.52, 2.28).translate(0, 1.22, 0.22).toNonIndexed(), 0x17232d),
    // Four rubber tires and metallic hubs; all geometry remains in the shared instanced vehicle mesh.
    ...[-1, 1].flatMap((x) => [-1, 1].map((z) => vcol(
      new THREE.CylinderGeometry(0.34, 0.34, 0.22, 10).rotateZ(Math.PI / 2).translate(x * 0.96, 0.34, z * 1.36).toNonIndexed(), 0x111216))),
    ...[-1, 1].flatMap((x) => [-1, 1].map((z) => vcol(
      new THREE.CylinderGeometry(0.16, 0.16, 0.235, 8).rotateZ(Math.PI / 2).translate(x * 1.075, 0.34, z * 1.36).toNonIndexed(), 0x8b929a))),
    // Front/rear bumpers, hood and trunk planes, glazing, mirrors and trim break up the box silhouette.
    vcol(new THREE.BoxGeometry(1.72, 0.13, 0.16).translate(0, 0.48, -2.22).toNonIndexed(), 0x34383e),
    vcol(new THREE.BoxGeometry(1.72, 0.13, 0.16).translate(0, 0.48, 2.22).toNonIndexed(), 0x34383e),
    vcol(new THREE.BoxGeometry(1.46, 0.055, 0.72).translate(0, 0.91, -1.55).toNonIndexed(), paint),
    vcol(new THREE.BoxGeometry(1.46, 0.055, 0.62).translate(0, 0.91, 1.77).toNonIndexed(), paint),
    // Windshields are dark inset planes; the side glazing is split by a narrow B-pillar.
    vcol(new THREE.BoxGeometry(1.42, 0.36, 0.075).rotateX(-0.28).translate(0, 1.25, -0.91).toNonIndexed(), 0x243b4a),
    vcol(new THREE.BoxGeometry(1.38, 0.32, 0.07).rotateX(0.24).translate(0, 1.24, 1.33).toNonIndexed(), 0x203544),
    ...[-1, 1].flatMap((x) => [
      vcol(new THREE.BoxGeometry(0.055, 0.29, 1.42).translate(x * 0.79, 1.24, 0.23).toNonIndexed(), 0x1b2933),
      vcol(new THREE.BoxGeometry(0.055, 0.34, 0.055).translate(x * 0.79, 1.22, 0.22).toNonIndexed(), 0x101820),
      // Side mirrors on short stalks, plus a subtle lower door sill.
      vcol(new THREE.BoxGeometry(0.22, 0.13, 0.19).translate(x * 0.99, 1.18, -0.73).toNonIndexed(), 0x252a31),
      vcol(new THREE.BoxGeometry(0.07, 0.06, 0.16).translate(x * 0.89, 1.09, 0.35).toNonIndexed(), 0x4b5159),
      vcol(new THREE.BoxGeometry(0.045, 0.1, 2.55).translate(x * 0.956, 0.56, 0.0).toNonIndexed(), 0x202329),
    ]),
    vcol(new THREE.BoxGeometry(1.34, 0.045, 1.9).translate(0, 1.49, 0.2).toNonIndexed(), 0x252a31),
  ]);
  const carLights = (() => { const g = mergeGeometries([
    ...[-0.62, 0.62].map((x) => vcol(new THREE.BoxGeometry(0.42, 0.16, 0.06).translate(x, 0.78, -2.22).toNonIndexed(), 0xffffff)),
    ...[-0.66, 0.66].map((x) => vcol(new THREE.BoxGeometry(0.4, 0.14, 0.06).translate(x, 0.8, 2.22).toNonIndexed(), 0xff0000))]);
    const c = g.attributes.color as THREE.BufferAttribute; for (let i = 0; i < c.count; i++) { const head = c.getY(i) > 0.5; c.setXYZ(i, head ? 3.2 : 2.6, head ? 2.8 : 0.12, head ? 2.2 : 0.08); } return g; })();
  const carLightMat = bendMat(new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false, fog: true }));
  const CAR_KINDS = ['carA', 'carB', 'carC'];
  if (!lite) [0x8a1c1c, 0xb9babf, 0x1d2f52].forEach((c, i) => add(CAR_KINDS[i], [[carGeo(c), loTreeMat], [carLights, carLightMat]], 3)); // Low never builds them (load perf, Nov 30): cars share the far trees' program
  // ---- futuristic neon city dressing (procedural, own art): neon gantries arching over the road, glowing guard rails
  // and holographic billboards. Each is one InstancedMesh per part (a handful of draw calls in all), emissive only
  // (no lights), so phones pay almost nothing for them
  const glowMat = (c: THREE.Color, rigid = true) => bendMat(new THREE.MeshBasicMaterial({ color: c, toneMapped: false, fog: true }), undefined, rigid);
  const steelMat = () => new THREE.MeshStandardMaterial({ color: 0x1c1a26, roughness: 0.35, metalness: 0.85, emissive: 0x05040a });
  const steel = bendMat(steelMat()); const steelV = bendMat(steelMat(), undefined, false);
  const GW = 15.3, GH = 10.5;
  const gantryFrame = mergeGeometries([new THREE.BoxGeometry(0.7, GH, 0.7).translate(-GW, GH / 2, 0).toNonIndexed(), new THREE.BoxGeometry(0.7, GH, 0.7).translate(GW, GH / 2, 0).toNonIndexed(), new THREE.BoxGeometry(GW * 2 + 0.7, 0.9, 0.8).translate(0, GH + 0.45, 0).toNonIndexed()]);
  const gantryCyan = mergeGeometries([new THREE.BoxGeometry(GW * 2 - 0.6, 0.12, 0.12).translate(0, GH - 0.02, 0.3).toNonIndexed(), new THREE.BoxGeometry(0.12, GH - 0.4, 0.12).translate(GW - 0.36, GH / 2, 0.3).toNonIndexed()]);
  const gantryPink = mergeGeometries([new THREE.BoxGeometry(GW * 2 - 0.6, 0.12, 0.12).translate(0, GH - 0.02, -0.3).toNonIndexed(), new THREE.BoxGeometry(0.12, GH - 0.4, 0.12).translate(-GW + 0.36, GH / 2, 0.3).toNonIndexed(), new THREE.BoxGeometry(GW * 2 + 0.5, 0.1, 0.1).translate(0, GH + 0.95, 0.42).toNonIndexed()]);
  add('gantry', [[gantryFrame, steel], [gantryCyan, glowMat(new THREE.Color(0.35, 2.2, 2.6))], [gantryPink, glowMat(new THREE.Color(2.5, 0.35, 2.0))]], 1);
  // guard rails: posts + a rail along each road edge (30 segments along the chunk so the rail bends with the road's curves), with a neon strip on the road side (one chunk long)
  const railPosts = mergeGeometries(Array.from({ length: 10 }, (_, i) => new THREE.BoxGeometry(0.14, 0.75, 0.14).translate(0, 0.375, -CHUNK / 2 + (i + 0.5) * (CHUNK / 10)).toNonIndexed()).concat([new THREE.BoxGeometry(0.1, 0.22, CHUNK, 1, 1, 30).translate(0, 0.72, 0).toNonIndexed()]));
  const railStrip = new THREE.BoxGeometry(0.04, 0.06, CHUNK, 1, 1, 30).translate(0.07, 0.72, 0); // on the road side (+x for the left rail; the right rail is turned round)
  add('railL', [[railPosts, steelV], [railStrip, glowMat(new THREE.Color(2.4, 0.3, 1.9), false)]], 1);
  add('railR', [[railPosts, steelV], [railStrip, glowMat(new THREE.Color(0.3, 2.1, 2.6), false)]], 1);
  // concrete Jersey barrier along the road edge with a steel W-beam on top (premium road, Dec 1), bent with the road
  const jerseyGeo = (() => { const sh = new THREE.Shape(); sh.moveTo(-0.32, 0); sh.lineTo(0.32, 0); sh.lineTo(0.2, 0.25); sh.lineTo(0.1, 0.85); sh.lineTo(-0.1, 0.85); sh.lineTo(-0.2, 0.25); sh.lineTo(-0.32, 0);
    const g = new THREE.ExtrudeGeometry(sh, { depth: CHUNK, steps: 30, bevelEnabled: false }).translate(0, 0, -CHUNK / 2); g.deleteAttribute('uv'); return g.toNonIndexed(); })();
  const jerseyMat = bendMat(new THREE.MeshStandardMaterial({ map: procDet?.alb ?? null, normalMap: procDet?.nor ?? null, normalScale: new THREE.Vector2(0.45, 0.45), color: 0x5c606a, roughness: 0.84, metalness: 0.08 }), undefined, false);
  add('jersey', [[jerseyGeo, jerseyMat]], 2);
  // Coastal Highway signature props: galvanized W-beam guardrail, sandstone cliff rocks, striped coastal lighthouse with glowing beacon
  const coastRailGeo = (() => {
    const parts: THREE.BufferGeometry[] = [
      new THREE.BoxGeometry(0.14, 0.34, CHUNK, 1, 1, 20).translate(0, 0.68, 0).toNonIndexed(),
      new THREE.BoxGeometry(0.08, 0.12, CHUNK, 1, 1, 20).translate(0.06, 0.68, 0).toNonIndexed(),
    ];
    for (let z = -CHUNK / 2 + 2.5; z < CHUNK / 2; z += 5) {
      parts.push(new THREE.BoxGeometry(0.12, 0.92, 0.12).translate(-0.08, 0.46, z).toNonIndexed());
    }
    return mergeGeometries(parts)!;
  })();
  const coastRailMat = bendMat(new THREE.MeshStandardMaterial({ color: 0xbac0c8, roughness: 0.42, metalness: 0.78, envMapIntensity: 1.1 }), undefined, false);
  const coastReflGeo = (() => {
    const parts: THREE.BufferGeometry[] = [];
    for (let z = -CHUNK / 2 + 2.5; z < CHUNK / 2; z += 10) parts.push(new THREE.BoxGeometry(0.06, 0.14, 0.22).translate(-0.12, 0.88, z).toNonIndexed());
    return mergeGeometries(parts)!;
  })();
  const coastReflMat = bendMat(new THREE.MeshBasicMaterial({ color: new THREE.Color(2.6, 1.8, 0.45), toneMapped: false, fog: true }), undefined, false);
  add('coastRail', [[coastRailGeo, coastRailMat], [coastReflGeo, coastReflMat]], 1);
  const cliffRockGeo = mergeGeometries([
    vcol(new THREE.DodecahedronGeometry(1, 0).scale(8.5, 12.0, 9.0).translate(0, 7.5, 0).toNonIndexed(), 0x4b3b30),
    vcol(new THREE.DodecahedronGeometry(1, 0).scale(6.5, 17.0, 6.5).translate(-3.5, 13.0, 3.0).toNonIndexed(), 0x3b2f27),
    vcol(new THREE.DodecahedronGeometry(1, 0).scale(7.0, 8.0, 7.5).translate(3.0, 4.5, -3.5).toNonIndexed(), 0x5c4839),
  ])!;
  const cliffRockMat = bendMat(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0.03, flatShading: true, envMapIntensity: 0.3 }));
  add('cliffRock', [[cliffRockGeo, cliffRockMat]], 8);
  const lhBodyGeo = mergeGeometries([
    vcol(new THREE.CylinderGeometry(3.8, 4.6, 3.0, 12).translate(0, 1.5, 0).toNonIndexed(), 0x4b4642),
    vcol(new THREE.CylinderGeometry(2.0, 2.6, 6.0, 12).translate(0, 6.0, 0).toNonIndexed(), 0xeceae4),
    vcol(new THREE.CylinderGeometry(1.75, 2.0, 5.5, 12).translate(0, 11.75, 0).toNonIndexed(), 0xc42828),
    vcol(new THREE.CylinderGeometry(1.5, 1.75, 5.5, 12).translate(0, 17.25, 0).toNonIndexed(), 0xeceae4),
    vcol(new THREE.CylinderGeometry(1.3, 1.5, 4.0, 12).translate(0, 22.0, 0).toNonIndexed(), 0xc42828),
    vcol(new THREE.CylinderGeometry(1.85, 1.55, 0.7, 12).translate(0, 24.35, 0).toNonIndexed(), 0x22262e),
    vcol(new THREE.ConeGeometry(1.75, 2.6, 12).translate(0, 28.4, 0).toNonIndexed(), 0xb82222),
  ])!;
  const lhBodyMat = bendMat(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.65, metalness: 0.12, envMapIntensity: 0.6 }));
  const lhLampGeo = new THREE.CylinderGeometry(1.2, 1.2, 2.4, 12).translate(0, 25.9, 0);
  const lhLampMat = bendMat(new THREE.MeshBasicMaterial({ color: new THREE.Color(3.6, 2.6, 1.1), toneMapped: false, fog: true }));
  add('lighthouse', [[lhBodyGeo, lhBodyMat], [lhLampGeo, lhLampMat]], 1);
  // holographic billboards: a pylon and frame with a live neon screen (brand + money glyphs: no words to translate)
  const boardTex = (() => {
    if (typeof document === 'undefined') return null;
    const c = document.createElement('canvas'); c.width = 512; c.height = 256; const g = c.getContext('2d'); if (!g) return null;
    g.fillStyle = '#000'; g.fillRect(0, 0, 512, 256);
    const cells: [string, string, string, number][] = [['PRICELIFE', '#ff3fd0', '#22e6ff', 46], ['$ $ $', '#ffd24a', '#ff8a1f', 78], ['$1,000,000', '#22e6ff', '#7b5cff', 44], ['★ $ ★', '#ffd24a', '#ff3fd0', 74]];
    cells.forEach(([txt, a, b, size], i) => {
      const x = (i % 2) * 256, y = Math.floor(i / 2) * 128; g.save(); g.beginPath(); g.rect(x, y, 256, 128); g.clip();
      const gr = g.createLinearGradient(x, y, x + 256, y + 128); gr.addColorStop(0, '#12051f'); gr.addColorStop(1, '#05121f'); g.fillStyle = gr; g.fillRect(x, y, 256, 128);
      g.strokeStyle = a; g.lineWidth = 5; g.shadowColor = a; g.shadowBlur = 14; g.strokeRect(x + 7, y + 7, 242, 114);
      g.font = `900 ${size}px "Lilita One", "Arial Black", Impact, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
      const tg = g.createLinearGradient(x, y + 30, x, y + 100); tg.addColorStop(0, '#ffffff'); tg.addColorStop(0.45, a); tg.addColorStop(1, b);
      g.shadowColor = a; g.shadowBlur = 18; g.fillStyle = tg; g.fillText(txt, x + 128, y + 66); g.shadowBlur = 0; g.fillText(txt, x + 128, y + 66); g.restore();
    });
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = Math.min(4, maxAniso); return t;
  })();
  const screenMat = new THREE.ShaderMaterial({
    fog: true, side: THREE.DoubleSide, uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {}]),
    vertexShader: `${FOG_PARS_V}\n${BEND_GLSL}varying vec2 vUv; varying float vId; void main(){ vUv = uv; vId = float(gl_InstanceID); vec4 w = modelMatrix * instanceMatrix * vec4(position, 1.0); w.xyz = bendRigid(w.xyz, (modelMatrix * vec4(instanceMatrix[3].xyz, 1.0)).xyz); vec4 mvPosition = viewMatrix * w; gl_Position = projectionMatrix * mvPosition;\n#include <fog_vertex>\n}`,
    fragmentShader: `${FOG_PARS_F}\nuniform sampler2D map; uniform float time; uniform float hasMap; varying vec2 vUv; varying float vId;
void main(){
  float slot = mod(floor(vId * 1.7 + floor(time / 6.0 + vId * 0.37)), 4.0);
  vec2 cell = vec2(mod(slot, 2.0), 1.0 - floor(slot / 2.0)) * 0.5;
  vec3 c = hasMap > 0.5 ? texture2D(map, cell + vUv * 0.5).rgb : vec3(0.6, 0.2, 0.8) * (0.5 + 0.5 * sin(vUv.x * 20.0 + time));
  float scan = 0.88 + 0.12 * sin(vUv.y * 140.0 - time * 6.0);
  float sweep = smoothstep(0.08, 0.0, abs(fract(time * 0.25 + vId * 0.21) * 1.6 - 0.3 - vUv.x - vUv.y * 0.3)) * 0.35;
  float flick = 0.92 + 0.08 * step(0.97, fract(sin(floor(time * 12.0) + vId) * 43758.5));
  gl_FragColor = vec4((c * 1.5 * scan + vec3(0.6, 0.9, 1.0) * sweep) * flick, 1.0);
  #include <colorspace_fragment>
  ${'#include <fog_fragment>'}
}`,
  });
  Object.assign(screenMat.uniforms, { bendTex: bendTexU, bendD: bendDU, time: timeU, map: { value: boardTex }, hasMap: { value: boardTex ? 1 : 0 } }); screenMat.toneMapped = false;
  const boardFrame = mergeGeometries([new THREE.CylinderGeometry(0.35, 0.45, 11, 6).translate(0, 5.5, -0.4).toNonIndexed(), new THREE.BoxGeometry(10.6, 5.6, 0.4).translate(0, 13.6, -0.3).toNonIndexed()]);
  const boardScreen = new THREE.PlaneGeometry(10, 5).translate(0, 13.6, -0.08);
  const boardTrim = mergeGeometries([new THREE.BoxGeometry(10.6, 0.12, 0.12).translate(0, 16.45, -0.05).toNonIndexed(), new THREE.BoxGeometry(10.6, 0.12, 0.12).translate(0, 10.75, -0.05).toNonIndexed()]);
  add('billboard', [[boardFrame, steel], [boardScreen, screenMat], [boardTrim, glowMat(new THREE.Color(0.4, 2.0, 2.6))]], 2);
  // CC0 tevy.dev LOD2 glTFs (public/road/LICENSES.md): placed per zone below, only in the near chunks
  const LIFE: [string, string, number][] = [
    ['mailbox', 'mailbox.glb', 8], ['busstop', 'bus-stop.glb', 2], ['bench', 'oak-plank-bench.glb', 4], ['shop', 'storefront-module.glb', 24], ['vshop', 'village-shop.glb', 2],
    ['lifeguard', 'lifeguard-tower.glb', 1], ['umbrella', 'beach-umbrella.glb', 8], ['lounger', 'sun-lounger.glb', 10], ['surf', 'surfboard.glb', 4],
    ['barn', 'hay-barn.glb', 1], ['silos', 'grain-silos.glb', 1], ['bale', 'square-straw-bale.glb', 12], ['scarecrow', 'scarecrow.glb', 1], ['windmill', 'windmill.glb', 1], ['tractor', 'farm-tractor.glb', 1],
    ['sedan', 'parked-family-sedan.glb', 4], ['suv', 'parked-suv.glb', 4], ['bike', 'step-through-shopping-bicycle.glb', 4], ['hydrant', 'fire-hydrant.glb', 3],
  ];
  const lifeReady = Promise.all(LIFE.filter(([, f]) => !LATE.test(f)).map(([n, f, per]) => glbKind(n, f, per).catch((e) => console.warn('life prop', n, e))));
  const lifeLate = Promise.all(LIFE.filter(([, f]) => LATE.test(f)).map(([n, f, per]) => glbKind(n, f, per).catch((e) => console.warn('life prop', n, e))));
  // pedestrians: tevy's rigged CC0 walkers, their walk cycle baked into PED_FRAMES static poses (instanced, no skinning
  // cost); each walker steps through the poses as it strolls along the sidewalk
  const PED_FRAMES = 4, PEDS = ['casual-walker', 'hiker', 'dog-walker'];
  const pedKind = async (file: string, pi: number) => {
    const g = await loadProp(`${base}world/${file}.glb`); const clip = (g.animations as THREE.AnimationClip[]).find((c) => /walk/i.test(c.name)); if (!clip) return;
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
  // per-frame walkers: the kind names are built once and the counters reused (this ran every frame with 12 template
  // strings, a fresh array and a full rebuild of all 12 ped buffers even with nobody on the sidewalks: perf audit)
  const PED_KD: string[] = []; for (let k = 0; k < PEDS.length; k++) for (let f = 0; f < PED_FRAMES; f++) PED_KD.push(`ped${k}_${f}`);
  const pedCnt = new Int32Array(PEDS.length * PED_FRAMES); let pedsShown = true;
  function placePeds() {
    let any = false; for (const p of peds) if (p) { any = true; break; }
    if (!any && !pedsShown) return; // nobody walking and the buffers are already empty: nothing to rewrite
    pedsShown = any;
    for (const kd of PED_KD) { const a = placed[kd]; if (a) a.fill(0); dirty.add(kd); }
    const cnt = pedCnt; cnt.fill(0);
    for (const p of peds) {
      if (!p) continue; const x = p[0], pz0 = p[1], dir = p[2], mdl = p[3], ph = p[4]; const pz = pz0 - dir * 1.35 * pedT; // ahead is -z
      const f = Math.floor(((pedT / 1.03 + ph) % 1) * PED_FRAMES) % PED_FRAMES; const kd = PED_KD[mdl * PED_FRAMES + f]; const k = kinds[kd]; if (!k) continue;
      const i = cnt[mdl * PED_FRAMES + f]++; if (i >= k.per * SLOTS) continue; put(kd, i, x, pz, dir > 0 ? Math.PI : 0, 1, 1, 1, 0.18);
    }
  }
  /** traffic: N cars wrapped through the streamed window (behind the camera to the fog), 4 lanes, own speeds */
  const CARS = 60, WIN0 = -1750, WIN = 1850; let carT = 0; let carsShown = false;
  // Stagger cars evenly within each lane, with restrained deterministic jitter. Purely random
  // spawn positions can bunch several cars together while leaving long empty stretches; this
  // creates more believable following distances without runtime collision checks or extra meshes.
  const CARS_PER_LANE = CARS / 4;
  const carDef = Array.from({ length: CARS }, (_, i) => { const lane = i % 4; const laneSlot = Math.floor(i / 4); const dir = lane < 2 ? 1 : -1; const slot = (laneSlot + 0.16 + hash12(i * 0.37, 9.1) * 0.68) / CARS_PER_LANE; return { x: HWY_X + (lane < 2 ? 2.4 + lane * 3.6 : -2.4 - (lane - 2) * 3.6), dir, v: (dir > 0 ? 24 : 27) + hash12(i * 1.7, 3.3) * 9 - lane % 2 * 4, z0: slot * WIN, kind: i % 3, pace: 0.45 + hash12(i * 2.17, 7.1) * 0.9, phase: hash12(i * 0.91, 2.7) * Math.PI * 2, size: 0.96 + hash12(i * 1.31, 6.2) * 0.08 }; });
  const carCnt = new Int32Array(3);
  // round 2 (Dec 1): light side-street traffic in the city blocks: cars along the cross streets (never onto your road:
  // they stop short of it) and up the parallel avenues one block out, slow city speeds
  const SIDE = 30; const sideDef = Array.from({ length: SIDE }, (_, i) => ({ cross: i % 3 !== 2, k: 1 + (i * 7) % 11, side: i % 2 ? 1 : -1, lane: (i >> 1) % 2 ? 1 : -1, v: 8 + hash12(i * 2.3, 1.1) * 6, x0: hash12(i * 0.71, 5.5) * 360, kind: i % 3, ave: 1 + (i % 4 < 2 ? 0 : 1), z0: hash12(i * 0.53, 8.2) * 1000, pace: 0.2 + hash12(i * 1.91, 4.3) * 0.55, phase: hash12(i * 0.61, 9.7) * Math.PI * 2, size: 0.96 + hash12(i * 1.13, 3.9) * 0.08 }));
  // A low-amplitude integrated speed wave prevents the traffic from moving like a set of identical metronomes.
  // The integral keeps position continuous even when the render frame rate changes.
  const flowDistance = (t: number, speed: number, pace: number, phase: number) => { const w = 0.22; return speed * t + (pace / w) * (Math.cos(phase) - Math.cos(w * t + phase)); };
  function placeCars(dt: number) {
    carT += dt; const city = sstep(0.38, 0.6, zone.town) > 0.3; const on = (!!zone.highway || city) && group.visible && extrasOn && !liteNow;
    if (!on && !carsShown) return; carsShown = on;
    for (const kd of CAR_KINDS) { const a = placed[kd]; if (a) a.fill(0); dirty.add(kd); }
    if (!on) return; carCnt.fill(0);
    for (const c of carDef) {
      const rel = c.z0 - c.dir * flowDistance(carT, c.v, c.pace, c.phase) + travel; const rw = WIN0 + (((rel - WIN0) % WIN) + WIN) % WIN; // wrap at the far fog / behind the camera (both unseen)
      const k = kinds[CAR_KINDS[c.kind]]; if (!k) continue; const i = carCnt[c.kind]++; if (i >= k.per * SLOTS) continue;
      put(CAR_KINDS[c.kind], i, c.x, rw - travel, c.dir > 0 ? 0 : Math.PI, c.size, c.size, c.size, 0.05);
    }
    if (!city) return; const wm = zone.river ? -1 : WATER_MODE[zone.water]; const BW = 72;
    const m = modP(-travel); const zs0 = -travel - (m % BW); // the cross street at / just behind the camera (pattern z ≡ 0 mod 72)
    for (const c of sideDef) {
      const k = kinds[CAR_KINDS[c.kind]]; if (!k) continue; let x: number, pz: number, rot: number;
      if (c.cross) { const d = (c.x0 + flowDistance(carT, c.v, c.pace, c.phase)) % 360; x = c.side * (24 + (c.lane > 0 ? d : 360 - d)); pz = zs0 - BW * c.k + c.lane * 2.3; rot = (c.side * c.lane > 0) ? -Math.PI / 2 : Math.PI / 2; }
      else { const rel = c.z0 - c.lane * flowDistance(carT, c.v, c.pace, c.phase); const rw = -900 + (((rel + 900) % 1000) + 1000) % 1000; x = c.side * BW * c.ave + c.lane * 2.3; pz = rw - travel; rot = c.lane > 0 ? 0 : Math.PI; }
      if (waterAtJS(x, modP(pz), wm) >= 0.5) continue; const i = carCnt[c.kind]++; if (i >= k.per * SLOTS) continue;
      put(CAR_KINDS[c.kind], i, x, pz, rot, c.size, c.size, c.size, terrainHJS(x, modP(pz), wm) + 0.05);
    }
  }
  // ---- mountain silhouettes (3D upgrade): two jagged ridge rings around the camera (2.6 km and 3.8 km), hazed toward
  // the fog colour with distance so they read as far ranges in front of the painted sky; one draw call, no textures
  const ridgeGeo = (() => {
    const pos: number[] = [], at: number[] = [], idx: number[] = []; const N = 160;
    [[2600, 340, 0], [3800, 560, 1]].forEach(([R, H, L]) => {
      const b = pos.length / 3;
      for (let i = 0; i <= N; i++) {
        const a = (i / N) * Math.PI * 2; let h = 0; for (let o = 1; o <= 5; o++) h += Math.pow(Math.abs(Math.sin(a * (2 + o * 2.3 + L) + o * 1.7 + L * 4.1)), 1.6) / o;
        h = H * (0.18 + 0.5 * h * (0.55 + 0.45 * Math.sin(a * 3 + L)));
        pos.push(Math.cos(a) * R, -60, Math.sin(a) * R, Math.cos(a) * R, h, Math.sin(a) * R); at.push(0, L, 1, L);
        if (i) { const v = b + (i - 1) * 2; idx.push(v, v + 2, v + 1, v + 1, v + 2, v + 3); }
      }
    });
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('aT', new THREE.Float32BufferAttribute(at, 2)); g.setIndex(idx); return g;
  })();
  const ridgeU = { hScale: { value: 1 } };
  const ridgeMat = new THREE.ShaderMaterial({
    fog: true, side: THREE.DoubleSide, uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {}]),
    vertexShader: `attribute vec2 aT; uniform float hScale; varying vec2 vT; void main(){ vT = aT; vec3 p = position; if (p.y > 0.0) p.y *= hScale; p.xz += cameraPosition.xz; gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0); }`,
    fragmentShader: `uniform vec3 fogColor; uniform vec3 skyMid; varying vec2 vT; void main(){
  // round 2: dark night ranges (near ring darkest), a warm city-glow haze at their feet
  vec3 dark = fogColor * (0.08 + 0.07 * vT.y) + skyMid * 0.04 + vec3(0.008, 0.008, 0.016);
  vec3 glow = fogColor * 0.55 + vec3(0.06, 0.015, 0.05);
  gl_FragColor = vec4(mix(glow, dark, smoothstep(0.0, 0.45, vT.x)), 1.0);
  #include <colorspace_fragment>
}` });
  Object.assign(ridgeMat.uniforms, ridgeU, { skyMid: envU.skyMid });
  const ridge = new THREE.Mesh(ridgeGeo, ridgeMat); ridge.frustumCulled = false; ridge.renderOrder = -1; group.add(ridge);
  const RIDGE_H: Record<Life, number> = { city: 0, town: 0.45, beach: 0.65, suburb: 0.38, estate: 0.55, farm: 0.72 };
  // ---- distant 3D skyline (round 2, Dec 1): ~260 far towers on two rings (1.5-2.4 km) around the camera with lit window
  // speckle and red aviation lights, hazed into the fog; in front of the ridges, so the 3D world (not the painting's
  // scenery) fills the horizon in the city / town zones. One draw call, no textures; height per zone
  const skyGeo = (() => {
    const pos: number[] = [], uv: number[] = [], sd: number[] = []; const N = 260;
    const quad = (a: number[], b: number[], c: number[], d: number[], u0: number, u1: number, h: number, seed: number, L: number, top = 0) => {
      pos.push(...a, ...b, ...c, ...a, ...c, ...d); uv.push(u0, 0, u1, 0, u1, h, u0, 0, u1, h, u0, h); for (let i = 0; i < 6; i++) sd.push(seed, L, top);
    };
    for (let i = 0; i < N; i++) {
      const L = i % 2; const a = (i / N) * Math.PI * 2 + hash12(i * 0.3, 1.7) * 0.02; const R = (L ? 2250 : 1600) + hash12(i * 0.9, 2.2) * 260;
      const cl = Math.pow(Math.max(0, Math.sin(a * 2 + 0.6) * Math.sin(a * 3 + 1.9)), 0.7); // downtown clusters
      const h = 30 + hash12(i * 1.1, 3.4) * 70 + cl * (90 + hash12(i * 0.4, 6.1) * 170); const w = 28 + hash12(i * 2.7, 0.3) * 50, d = w * (0.7 + hash12(i, 9) * 0.5);
      const cx = Math.cos(a) * R, cz = Math.sin(a) * R; const tx = -Math.sin(a), tz = Math.cos(a); const rx = Math.cos(a), rz = Math.sin(a);
      const P = (sx: number, sz: number, y: number) => [cx + tx * sx * w / 2 + rx * sz * d / 2, y, cz + tz * sx * w / 2 + rz * sz * d / 2];
      const seed = hash12(i * 0.77, 4.2);
      quad(P(-1, -1, -40), P(1, -1, -40), P(1, -1, h), P(-1, -1, h), 0, w, h, seed, L); // the face toward the camera
      quad(P(1, -1, -40), P(1, 1, -40), P(1, 1, h), P(1, -1, h), w, w + d, h, seed, L);
      quad(P(-1, 1, -40), P(-1, -1, -40), P(-1, -1, h), P(-1, 1, h), -d, 0, h, seed, L);
      quad(P(-1, -1, h), P(1, -1, h), P(1, 1, h), P(-1, 1, h), 0, w, h, seed, L, 1);
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('aUv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('aSd', new THREE.Float32BufferAttribute(sd, 3)); return g;
  })();
  const skyU = { sScale: { value: 1 }, sTime: timeU };
  const skyMat = new THREE.ShaderMaterial({
    fog: true, side: THREE.DoubleSide, uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {}]),
    vertexShader: `attribute vec2 aUv; attribute vec3 aSd; uniform float sScale; varying vec2 vUv; varying vec3 vSd; void main(){ vSd = aSd; vec3 p = position;
  if (p.y > 0.0) p.y *= sScale; vUv = vec2(aUv.x, aUv.y * sScale); p.xz += cameraPosition.xz; gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0); }`,
    fragmentShader: `uniform vec3 fogColor; uniform vec3 skyMid; uniform float sTime; uniform float sScale; varying vec2 vUv; varying vec3 vSd;
float h2(vec2 c){ vec2 p = fract(c * vec2(0.1031, 0.103)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }
void main(){
  vec3 dark = fogColor * 0.1 + skyMid * 0.05 + vec3(0.01, 0.012, 0.02);
  vec3 col = dark;
  if (vSd.z < 0.5) {
    vec2 cell = floor(vec2(vUv.x / 6.0, vUv.y / 5.0)); vec2 f = fract(vec2(vUv.x / 6.0, vUv.y / 5.0));
    float lit = step(1.0 - mix(0.22, 0.5, vSd.x), h2(cell + vSd.x * 91.0)) * step(0.2, f.x) * step(f.x, 0.8) * step(0.25, f.y) * step(f.y, 0.8) * step(4.0, vUv.y);
    float hue = h2(cell * 1.7 + vSd.x * 13.0); vec3 wc = hue < 0.6 ? vec3(1.0, 0.74, 0.45) : hue < 0.85 ? vec3(1.0, 0.92, 0.8) : vec3(0.65, 0.8, 1.0);
    col += wc * lit * (0.55 + 0.45 * h2(cell * 3.1));
  }
  col = mix(col, fogColor * 0.6, 0.1 + 0.15 * vSd.y);
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}` });
  Object.assign(skyMat.uniforms, skyU, { skyMid: envU.skyMid });
  const skyline = new THREE.Mesh(skyGeo, skyMat); skyline.frustumCulled = false; skyline.renderOrder = -1; group.add(skyline);
  const SKY_H: Record<Life, number> = { city: 1.15, town: 0.18, beach: 0, suburb: 0.22, estate: 0, farm: 0 };
  // the extras (traffic, mountains) wait for loadProps (after the first frame with the ride: no startup cost); lite drops the far ring
  let extrasOn = false, liteNow = lite; const ridgeNearIdx = ridgeGeo.index!.count / 2;
  let bgOnNow = false; const ridgeVis = () => { const h = RIDGE_H[zone.life ?? 'town'] ?? 0.6; ridgeU.hScale.value = h; ridge.visible = extrasOn && h > 0; const sh = SKY_H[zone.life ?? 'town'] ?? 0.3; skyU.sScale.value = sh; skyline.visible = extrasOn && sh > 0; ridgeGeo.setDrawRange(0, liteNow ? ridgeNearIdx : Infinity); };
  ridgeVis();
  const lateReady = Promise.all([glbKind('speedboat', 'speedboat.glb', 6, 1.6), glbKind('yacht', 'sailing-yacht.glb', 3, 1.4), lifeLate]);
  const propsReady = Promise.all([glbKind('olive', 'tree-olive.glb', 18, 1.3), glbKind('pine', 'tree-pine.glb', 18, 1)])
    .then((): Promise<unknown> => (lateDeferred ? lifeReady : Promise.all([lifeReady, pedReady, lateReady]))).then(() => { regenAll(); }).catch((e) => console.warn('world props', e));
  // the beach set lands later (runner: in the background during the first seconds of the run, well before a beach zone)
  void Promise.all([propsReady, lateReady, pedReady]).then(() => { if (lateDeferred) regenAll(); }).catch(() => {});

  // ---- chunk streaming
  const slotK = new Array<number>(SLOTS).fill(Number.NaN); const slotNear = new Array<boolean>(SLOTS).fill(false);
  let LOD_NEAR = detail; // m ahead: the glTF trees and boats only exist this close (procedural props everywhere; 800 on the ground, under the fog)
  let origin = 0; let travel = 0;
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), S = new THREE.Vector3(), P = new THREE.Vector3(), Y = new THREE.Vector3(0, 1, 0);
  // instance placement cache per slot so a floating-origin shift can rewrite the matrices
  // only placed instances are drawn: each kind's buffer is rebuilt (compacted) when one of its chunks changes
  const placed: Record<string, Float64Array> = {}; // per kind: [x, pz, rotY, sx, sy, sz, y] * cap (sx 0 = empty)
  const dirty = new Set<string>(); const M2 = new THREE.Matrix4(); const CULL_BEHIND = 60;
  function put(kind: string, idx: number, x: number, pz: number, rot: number, sx: number, sy: number, sz: number, y = 0) {
    const k = kinds[kind]; if (!k) return; const a = (placed[kind] ??= new Float64Array(k.per * SLOTS * 7)); const o = idx * 7; a[o] = x; a[o + 1] = pz; a[o + 2] = rot; a[o + 3] = sx; a[o + 4] = sy; a[o + 5] = sz; a[o + 6] = y; dirty.add(kind); // no temp array per write
  }
  function rebuild(kind: string) {
    const k = kinds[kind]; const a = placed[kind]; if (!k || !a) return; let n = 0;
    for (let i = 0; i < a.length / 7; i++) {
      const o = i * 7; if (a[o + 3] === 0) continue;
      if (a[o + 1] + travel > CULL_BEHIND) continue; // already behind the camera: never on screen, skip its vertices (perf audit: ~1 of 12 chunks)
      P.set(a[o], a[o + 6], a[o + 1] + origin); Q.setFromAxisAngle(Y, a[o + 2]); S.set(a[o + 3], a[o + 4], a[o + 5]); M.compose(P, Q, S);
      for (let j = 0; j < k.meshes.length; j++) k.meshes[j].setMatrixAt(n, M2.multiplyMatrices(M, k.parts[j])); n++;
    }
    for (const im of k.meshes) { im.count = n; im.instanceMatrix.needsUpdate = true; }
  }
  const flush = () => { for (const kd of dirty) rebuild(kd); dirty.clear(); };
  /** t1080u: runner-only roadside density (0 = Classic RR, untouched: same counts, same random sequence). Estate / beach zones pull
   *  mansions, palms and houses in close to the road and add more of them (within each kind's instance pool) */
  let roadside = 0;
  function regen(slot: number, kIndex: number, near: boolean) {
    slotK[slot] = kIndex; slotNear[slot] = near; const g = near ? 1 : 0; const wm = zone.river ? -1 : WATER_MODE[zone.water];
    const z0 = -(kIndex + 1) * CHUNK; // pattern z range [z0, z0 + CHUNK)
    let seed = 0; const R = () => hash12(kIndex * 1.37 + (seed += 1.618), slot * 0.7 + seed * 0.31 + zoneName.length);
    const hw = !!zone.highway; const land = (x: number, z: number) => waterAtJS(x, modP(z), wm) < 0.5 && !(hw && Math.abs(x - HWY_X) < HWY_HALF + 4);
    const fill = (kind: string, n: number, f: (i: number) => [number, number, number, number, number, number] | null) => {
      const k = kinds[kind]; if (!k) return; const per = k.per; const m = Math.min(n, per);
      const wet = kind === 'speedboat' || kind === 'yacht';
      for (let i = 0; i < per; i++) { const idx = slot * per + i; const v = i < m ? f(i) : null; if (v) put(kind, idx, ...v, kind === 'dock' ? 0 : wet ? 0 : terrainHJS(v[0], modP(v[1]), wm) - 0.05); else put(kind, idx, 0, 0, 0, 0, 0, 0); }
    };
    const life = zone.life;
    const xs = (near: number) => { const s = R() < 0.5 ? -1 : 1; return s * (near + Math.pow(R(), 0.8) * (SPREAD - near)); };
    // premium city (Dec 1): buildings sit inside the ground's 72 m street blocks (never on a street, sidewalk or park)
    const cityK = sstep(0.38, 0.6, zone.town), BW = 72, parkP = 0.6 + (0.22 - 0.6) * sstep(0.5, 0.9, zone.town);
    const isPark = (x: number, z: number) => hash12(Math.floor(x / BW) + 11, Math.floor(modP(z) / BW) + 11) < parkP;
    const cityAt = (x: number, z: number, hw: number): [number, number] | null => {
      if (cityK < 0.3) return land(x, z) ? [x, z] : null;
      hw = Math.min(hw, 26); const zm = modP(z); const bxm = ((x % BW) + BW) % BW, bzm = zm % BW;
      const cx = x - bxm + Math.min(Math.max(bxm, 9 + hw), BW - 9 - hw), cz = z - bzm + Math.min(Math.max(bzm, 9 + hw), BW - 9 - hw);
      if (Math.abs(cx) - hw < 19 || isPark(cx, cz) || !land(cx, cz)) return null; return [cx, cz]; };
    const bld = (kind: string, n: number, near: number, size: () => [number, number, number]) => fill(kind, n, () => { const [w, h, d] = size(); const p = cityAt(xs(near), z0 + R() * CHUNK, Math.max(w, d) / 2); return p ? [p[0], p[1], Math.round(R() * 4) * Math.PI / 2, w, h, d] : null; });
    const tH = () => zone.towerH[0] + R() * (zone.towerH[1] - zone.towerH[0]);
    bld('towerT', Math.round(zone.towers * 0.35), 34, () => { const w = 22 + R() * 18; return [w, tH() * 1.1, w * (0.8 + R() * 0.3)]; });
    bld('towerS', Math.round(zone.towers * 0.3), 34, () => { const w = 14 + R() * 10; return [w, tH() * 1.15, w]; });
    bld('mid6', Math.round(cityK * 14), 26, () => [1, 1, 1]); bld('mid10', Math.round(cityK * (zone.town > 0.65 ? 11 : 3)), 30, () => [1, 1, 1]);
    bld('strip', Math.round(cityK * 20), 22, () => { const w = 10 + R() * 10; return [w, 4.8 + R() * 3.5, 12 + R() * 6]; });
    // A single signature gateway appears in selected dense-city chunks, away from roads and park plots.
    fill('cityBeacon', cityK > 0.78 && life === 'city' ? 1 : 0, () => { const p = cityAt(xs(38), z0 + R() * CHUNK, 10); return p ? [p[0], p[1], R() * Math.PI * 2, 18, 24, 14] : null; });
    // street + park trees (David, Dec 1 12:20 AM "trees are all in a row"): kerb trees at random spots with random gaps
    // (a third of the spots skipped, never on a cross street), park trees in loose clusters plus a few loners; every tree
    // gets its own scale (0.7-1.4), turn and one of three types / shades. Still three instanced draws in all
    const trees: [number, number, number, number, number][] = []; // x, z, rot, scale, type
    const tType = () => { const r = R(); return r < 0.45 ? 0 : r < 0.8 ? 1 : 2; };
    if (zone.town > 0.3) {
      const offStreet = (z: number) => cityK < 0.3 || Math.min(modP(z) % BW, BW - modP(z) % BW) > 10;
      for (let t = 0; t < 12; t++) { if (R() < 0.33) continue; const side = R() < 0.5 ? -1 : 1; const x = side * ((life === 'city' ? 17.7 : 18.4) + R() * 1.5), z = z0 + R() * CHUNK;
        if (land(x, z) && offStreet(z)) trees.push([x, z, R() * 6.28, 0.7 + R() * 0.7, tType()]); }
      if (cityK > 0.3) for (let c = 0; c < 4; c++) { const cx = xs(30), cz = z0 + R() * CHUNK; if (!isPark(cx, cz)) continue; const n = 2 + Math.floor(R() * 6), rad = 5 + R() * 12;
        for (let t = 0; t < n; t++) { const a = R() * 6.28, r = rad * Math.sqrt(R()); const x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r; if (isPark(x, z) && land(x, z) && Math.abs(x) > 24) trees.push([x, z, R() * 6.28, 0.7 + R() * 0.7, tType()]); } }
    }
    (['stree', 'streeB', 'streeC'] as const).forEach((kd, ty) => { const mine = trees.filter((q) => q[4] === ty); fill(kd, mine.length, (i) => { const q = mine[i]; return [q[0], q[1], q[2], q[3], q[3] * (0.85 + R() * 0.3), q[3]]; }); });
    // Irregular verge planting: concentrated beyond the sidewalk in settled zones, looser on country roads.
    // Keep the inner edge outside the walk strip (|x| <= 18.6) and reject water / highway footprints.
    const vergeN = life === 'city' ? 72 : life === 'town' || life === 'suburb' || life === 'beach' ? 56 : 34;
    // Reflective roadside posts reinforce the road edge without entering the sidewalk or driving lane.
    // Town/city spacing is tighter; rural/coastal roads receive fewer markers for a less urban feel.
    const delineatorN = life === 'city' ? 20 : life === 'town' || life === 'suburb' ? 14 : life === 'beach' ? 10 : 6;
    fill('delineator', delineatorN, (i) => {
      const side = i % 2 === 0 ? -1 : 1;
      const row = Math.floor(i / 2);
      const spacing = CHUNK / Math.max(1, Math.ceil(delineatorN / 2));
      const z = z0 + 9 + row * spacing + (R() - 0.5) * 3.2;
      // Leave the intersection approaches visually clear so signal heads and zebra crossings stay unobstructed.
      const localZ = modP(z) % 72;
      if ((life === 'city' || life === 'town') && (localZ > 27 && localZ < 45)) return null;
      const x = side * (19.0 + R() * 0.45);
      if (!land(x, z)) return null;
      return [x, z, 0, 1, 1, 1];
    });
    fill('verge', vergeN, () => {
      const side = R() < 0.5 ? -1 : 1;
      const x = side * (19.2 + Math.pow(R(), 1.25) * (life === 'city' ? 9 : 15));
      const z = z0 + R() * CHUNK;
      if (!land(x, z)) return null;
      const scale = 0.55 + R() * 0.8;
      return [x, z, R() * Math.PI * 2, scale, scale * (0.7 + R() * 0.55), scale];
    });
    fill('tower', Math.round(zone.towers * (cityK > 0.3 ? 0.45 : 1)), () => { const w = 18 + R() * 24; const p = cityAt(xs(30), z0 + R() * CHUNK, w / 2 + 4); if (!p) return null; const x = p[0], z = p[1]; const h = zone.towerH[0] + R() * (zone.towerH[1] - zone.towerH[0]); return [x, z, Math.round(R() * 4) * Math.PI / 2, w, h, 16 + R() * 20]; });
    const rsK = roadside > 0 && (life === 'estate' || life === 'beach') ? roadside : 0; const xsN = (near: number, far: number) => { const sd = R() < 0.5 ? -1 : 1; return sd * (near + Math.pow(R(), 1.4) * (far - near)); };
    fill('house', zone.houses + Math.round(rsK * zone.houses * 0.6), () => { const w = 9 + R() * 6; const p = cityAt(rsK ? xsN(24, 110) : xs(life === 'suburb' || life === 'town' ? 48 : 24), z0 + R() * CHUNK, w / 2); if (!p) return null; return [p[0], p[1], (R() < 0.5 ? 0 : Math.PI / 2), w, 5 + R() * 4, w * 0.8]; });
    fill('mansion', zone.mansions + Math.round(rsK * 5), () => { if (rsK) { const w = 30 + R() * 22; const x = xsN(20 + w * 0.72, 150), z = z0 + R() * CHUNK; if (!land(x, z)) return null; return [x, z, (x < 0 ? 1 : -1) * Math.PI / 2 + (R() - 0.5) * 0.3, w, w * 0.4, w]; }
      const x = xs(40), z = z0 + R() * CHUNK; if (!land(x, z)) return null; const w = 34 + R() * 26; return [x, z, R() * Math.PI * 2, w, w * 0.4, w]; });
    fill('palm', zone.palm + Math.round(rsK * 12), () => { const x = rsK ? xsN(16.5, 70) : xs(16), z = z0 + R() * CHUNK; if (!land(x, z)) return null; const s = 0.8 + R() * 0.6; return [x, z, R() * 6.28, s, s, s]; });
    // countryside trees in loose natural clumps (2-6 around a centre) plus a quarter scattered loners, never a grid
    let cc: [number, number] | null = null, left = 0;
    const cl = (near: number): [number, number] => {
      if (R() < 0.25) return [xs(near), z0 + R() * CHUNK];
      if (left-- <= 0 || !cc) { cc = [xs(near + 6), z0 + R() * CHUNK]; left = 1 + Math.floor(R() * 6); }
      const a = R() * 6.28, r = 3 + R() * 15; let x = cc[0] + Math.cos(a) * r; if (Math.abs(x) < near) x = (x < 0 ? -1 : 1) * (near + R() * 5); return [x, cc[1] + Math.sin(a) * r * 1.3];
    };
    fill('olive', zone.olive * g, () => { const [x, z] = cl(18); if (!land(x, z)) return null; const s = 0.7 + R() * 0.7; return [x, z, R() * 6.28, s, s * (0.85 + R() * 0.3), s]; });
    fill('oliveLo', Math.round(zone.olive * 1.3) * (1 - g), () => { const [x, z] = cl(18); if (!land(x, z)) return null; const s = (0.8 + R() * 0.7) * 1.3; return [x, z, R() * 6.28, s, s, s]; });
    fill('pineLo', Math.round(zone.pine * 1.4) * (1 - g), () => { const [x, z] = cl(18); if (!land(x, z)) return null; const s = 0.7 + R() * 0.7; return [x, z, R() * 6.28, s, s * (0.85 + R() * 0.3), s]; });
    fill('pine', zone.pine * g, () => { const [x, z] = cl(18); if (!land(x, z)) return null; const s = 0.7 + R() * 0.7; return [x, z, R() * 6.28, s, s * (0.85 + R() * 0.3), s]; });
    const boat = () => { for (let t = 0; t < 6; t++) { const x = xs(40), z = z0 + R() * CHUNK; if (!land(x, z)) return [x, z, R() * 6.28, 1, 1, 1] as [number, number, number, number, number, number]; } return null; };
    fill('speedboat', wm ? Math.ceil(zone.boats * 0.6) * g : 0, boat); fill('yacht', wm ? Math.floor(zone.boats * 0.3) * g : 0, boat);
    fill('pole', zone.poles ? 6 : 0, (i) => { const x = 18.5, z = z0 + (i + 0.5) * (CHUNK / 6); return land(x, z) ? [x, z, 0, 1, 1, 1] : null; });
    fill('fence', zone.fences ? 16 : 0, (i) => { const side = i % 2 ? 1 : -1; const x = side * (22 + (i % 4 < 2 ? 0 : 26)); const z = z0 + (Math.floor(i / 4) + 0.5) * (CHUNK / 4) + (i % 4 < 2 ? 0 : 6); return land(x, z) && land(x, z - 6) && land(x, z + 6) ? [x, z, 0, 1, 1, 1] : null; });
    fill('dock', zone.docks ? 2 : 0, (i) => { if (!wm || R() * 4 > zone.docks) return null; for (let t = 0; t < 24; t++) { const sx = (i % 2 ? 1 : -1); const x = sx * (40 + R() * (SPREAD - 40)), z = z0 + R() * CHUNK; if (land(x, z) && !land(x + sx * 10, z) && !land(x + sx * 34, z)) return [x - sx * 4, z, sx > 0 ? 0 : Math.PI, 1, 1, 1]; } return null; });
    fill('lamp', zone.lamps ? 8 : 0, (i) => { const side = i % 2 ? 1 : -1; return [side * (life === 'farm' ? 14 : 16.0), z0 + (Math.floor(i / 2) + 0.5) * (CHUNK / 4), side > 0 ? Math.PI : 0, 1, 1, 1]; });
    fill('lampGlow', zone.lamps ? 8 : 0, (i) => { const side = i % 2 ? 1 : -1; return [side * (life === 'farm' ? 14 : 16.0) - side * 1.25, z0 + (Math.floor(i / 2) + 0.5) * (CHUNK / 4), 0, 1, 1, 1]; }); /* 16 m: jet wingtips at full steer (x≈12.4) clear the inward lamp head (~1.8 m) */
    // river crossings: a stone bridge with parapets carries the road over (every RIV_L / 2 m, where the river meets x = 0)
    fill('bridge', zone.river ? 1 : 0, () => { const zc = Math.ceil(modP(z0) / (RIV_L / 2)) * (RIV_L / 2); const dz = zc - modP(z0); return dz < CHUNK ? [0, z0 + dz, 0, 1, 1, 1] : null; });
    // round 2: boulders in the country, an overpass over the road on a cross-street line (clear of the lamps / gantry)
    fill('rock', ({ farm: 18, estate: 12, town: 6, suburb: 5, beach: 4, city: 0 } as Record<string, number>)[life ?? 'town'] ?? 0, () => { const x = xs(22), z = z0 + R() * CHUNK; if (!land(x, z) || (cityK > 0.3 && !isPark(x, z))) return null; const s2 = 0.9 + Math.pow(R(), 2) * 3.8; return [x, z, R() * 6.28, s2 * (0.8 + R() * 0.5), s2 * (0.55 + R() * 0.4), s2]; });
    fill('overpass', life !== 'beach' && (zone.town > 0.3 || zone.highway) ? 1 : 0, () => {
      if (R() > (cityK > 0.3 ? 0.6 : 0.3)) return null; const m0 = modP(z0);
      for (let k = Math.ceil(m0 / BW); k * BW < m0 + CHUNK; k++) { const dz = k * BW - m0; if (Math.abs(dz - CHUNK / 2) < 14 || [0, 1, 2, 3].some((j) => Math.abs(dz - (j + 0.5) * (CHUNK / 4)) < 7) || dz < 8 || dz > CHUNK - 8) continue; return [0, z0 + dz, 0, 1, 1, 1]; }
      return null; });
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
    one('curb', town ? 2 : 0, (i) => [i ? 14.62 : -14.62, z0 + CHUNK / 2, 0, 1, 1, 1]);
    // Each of the two intersections receives a pair of zebra crossings, one on either side
    // of the cross street. 16 stripes span the road; the pattern is repeated at both crossings.
    one('crosswalk', life === 'city' || life === 'town' ? 64 : 0, (i) => {
      const intersection = Math.floor(i / 32);
      const within = i % 32;
      const sideOfStreet = within < 16 ? -1 : 1;
      const stripe = within % 16;
      const x = -11.25 + stripe * 1.5;
      const crossingZ = z0 + 36 + intersection * 72;
      return [x, crossingZ + sideOfStreet * 6.4, 0, 1, 1, 1];
    });
    one('tactile', life === 'city' || life === 'town' ? 8 : 0, (i) => {
      const intersection = Math.floor(i / 4);
      const corner = i % 4;
      const side = corner % 2 ? 1 : -1;
      const crossingZ = z0 + 36 + intersection * 72;
      return [side * 12.85, crossingZ + (corner < 2 ? -6.4 : 6.4), side > 0 ? Math.PI / 2 : -Math.PI / 2, 1, 1, 1];
    });
    // Four signal heads at the two city cross-streets per streamed chunk; kept on the sidewalk edge.
    one('signal', life === 'city' || life === 'town' ? 4 : 0, (i) => {
      const side = i % 2 ? 1 : -1;
      const crossing = i < 2 ? 0 : 1;
      const z = z0 + 36 + crossing * 72;
      return [side * 16.9, z, (side > 0 ? Math.PI : 0), 1, 1, 1];
    });
    // neon city dressing: gantries over the road in the city zones, guard rails along the city / estate roads, and
    // holographic billboards wherever there are shops or towers (near chunks only for the billboards)
    const neonCity = life === 'city';
    one('gantry', neonCity ? 1 : 0, () => [0, z0 + CHUNK / 2, 0, 1, 1, 1]);
    one('jersey', neonCity || life === 'estate' ? 2 : 0, (i) => [i ? 14.45 : -14.45, z0 + CHUNK / 2, 0, 1, 1, 1]);
    one('coastRail', life === 'beach' ? 1 : 0, () => [13.75, z0 + CHUNK / 2, 0, 1, 1, 1]);
    one('cliffRock', life === 'beach' ? 7 : 0, (i) => [-(22 + R() * 16), z0 + (i + 0.5) * (CHUNK / 7) + (R() - 0.5) * 8, R() * 6.28, 0.8 + R() * 0.65, 0.75 + R() * 0.8, 0.8 + R() * 0.65]);
    { const lk = kinds['lighthouse']; if (lk) { const showLh = life === 'beach' && g % 2 === 0; const lhz = z0 + 75; const lhx = 22 + 3.5 * Math.sin(modP(lhz) * 0.008); if (showLh) put('lighthouse', slot, lhx, lhz, 0, 1, 1, 1, -0.4); else put('lighthouse', slot, 0, 0, 0, 0, 0, 0); } } // premium road: concrete barriers, not neon rails
    one('billboard', near && (neonCity || life === 'town' || life === 'beach') ? 2 : 0, (i) => { const side = i % 2 ? 1 : -1; if (life !== 'city' && R() < 0.5) return null; return [side * (26 + R() * 6), z0 + 25 + i * 70 + R() * 20, face(side), 1, 1, 1]; });
    // town / city: a row of shop fronts behind the sidewalk, a hydrant and parked bikes on the kerb, a bus stop with a bench
    // t1157u: anti-repetition district storefront placement — varied archetypes, setbacks, heights & occasional alley/park gaps
    const doVariedShops = near && (life === 'town' || life === 'city' || life === 'suburb');
    one('shop', 0, () => null);
    one('shopSign', 0, () => null);
    const shopBuckets: Record<ShopArchetype, [number, number, number, number, number, number][]> = {
      vshop_brick: [], vshop_sandstone: [], vshop_stucco: [], vshop_glass: [], vshop_loft: [], vshop_timber: [],
    };
    if (doVariedShops) {
      const slotsPerSide = life === 'city' ? 10 : life === 'town' ? 9 : 5;
      const stepZ = CHUNK / slotsPerSide;
      for (const side of [-1, 1] as const) {
        for (let j = 0; j < slotsPerSide; j++) {
          if (R() < (life === 'suburb' ? 0.42 : 0.22)) continue; // natural alley / pocket park / yard gap
          const arch = shopPicker.pick(side, R);
          const setback = 21.8 + R() * 2.8; // strictly clear of sidewalk (|x| <= 18.6)
          const sz = z0 + 7 + j * stepZ + (R() - 0.5) * 2.4;
          const sx = 0.88 + R() * 0.26;
          const sy = (life === 'city' ? 1.05 : 0.85) + R() * 0.35;
          shopBuckets[arch].push([side * setback, sz, face(side), sx, sy, 0.9 + R() * 0.22]);
        }
      }
    }
    for (const sk of SHOP_ARCHETYPES) {
      const arr = shopBuckets[sk];
      one(sk, arr.length, (i) => arr[i] ?? null);
    }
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
  // staged: a zone switch re-lays at most REGEN_PER_FRAME chunks a frame (nearest first), so no single frame pays for all 12 chunks
  let staging = false; const REGEN_PER_FRAME = 3;
  function regenAll(staged = false) { slotK.fill(Number.NaN); if (staged) { staging = true; return; } staging = false; stream(Infinity); flush(); }
  function stream(budget = Infinity) {
    // chunks from just behind the camera to SLOTS * CHUNK ahead (pattern z = world z - travel)
    const k0 = Math.floor((travel - 2 * CHUNK) / CHUNK);
    for (let k = k0; k < k0 + SLOTS; k++) { const s = ((k % SLOTS) + SLOTS) % SLOTS; const near = k * CHUNK - travel < LOD_NEAR; if (slotK[s] !== k || slotNear[s] !== near) { if (budget-- <= 0) return; regen(s, k, near); } }
  }
  function rebase() { // floating origin: keep instance coordinates small
    origin = Math.round(travel / CHUNK) * CHUNK; props.position.z = travel - origin;
    for (const name of Object.keys(kinds)) dirty.add(name);
  }
  function setZone(name: string, staged = false) {
    const z = WORLD_ZONES[name]; if (!z || name === zoneName) return; zone = z; zoneName = name;
    HILL = zoneU.hillAmp.value = HILLS[z.life ?? 'town'] ?? 0;
    zoneU.ground0.value.setHex(z.ground[0]); zoneU.ground1.value.setHex(z.ground[1]); zoneU.waterMode.value = z.river ? -1 : WATER_MODE[z.water]; zoneU.hwy.value = z.highway ? 1 : 0; zoneU.town.value = z.town; zoneU.lights.value = z.lights;
    regenAll(staged); lampsU.value = z.lamps ? 1 : 0; ridgeVis();
  }
  HILL = zoneU.hillAmp.value = HILLS[zone.life ?? 'town'] ?? 0;
  zoneU.ground0.value.setHex(zone.ground[0]); zoneU.ground1.value.setHex(zone.ground[1]); zoneU.town.value = zone.town; zoneU.waterMode.value = zone.river ? -1 : WATER_MODE[zone.water]; zoneU.hwy.value = zone.highway ? 1 : 0;
  const ready: Promise<unknown> = propsReady;
  const weatherProfiles: Record<string, { rain: number; wind: number; tint: number }> = {
    backroads: { rain: 1.08, wind: 1.22, tint: 0x9bb9d6 },
    'road-town': { rain: 1.0, wind: 0.92, tint: 0xa9c8e4 },
    suburbs: { rain: 0.92, wind: 0.82, tint: 0xb5d2e8 },
    coast: { rain: 0.72, wind: 1.48, tint: 0x8ccbdc },
    uptown: { rain: 1.12, wind: 0.76, tint: 0xb0bce8 },
    'road-city': { rain: 1.18, wind: 0.68, tint: 0xa8b9e8 },
    checkpoint: { rain: 0.96, wind: 0.74, tint: 0xc2b9e8 },
    'mansion-menu': { rain: 0.42, wind: 0.52, tint: 0xc2d7e8 },
    island: { rain: 0.58, wind: 1.12, tint: 0x9dd9d0 },
    riches: { rain: 0.5, wind: 0.62, tint: 0xc8c5ed },
  };
  const weatherProfile = () => weatherProfiles[zoneName] ?? weatherProfiles.suburbs;
  return {
    group, ready, setZone, weatherProfile, /** runner district crossfade (t1089u): switch the zone with no re-lay; chunks already laid keep their props and
     *  every chunk streamed in from now on is laid in the new zone, so the buildings change continuously along the road; hills, water and
     *  highway stay as they are (they reshape the whole terrain at once: a snap) */
    setZoneSoft(name: string) { const z = WORLD_ZONES[name]; if (!z || name === zoneName) return; const prev = zone; zone = z; zoneName = name; HILL = HILLS[z.life ?? 'town'] ?? 0; zoneU.hillAmp.value = HILL; zoneU.hwy.value = z.highway ? 1 : 0; zoneU.waterMode.value = WATER_MODE[z.water]; zoneU.ground0.value.setHex(z.ground[0]); zoneU.ground1.value.setHex(z.ground[1]); zoneU.town.value = z.town; zoneU.lights.value = z.lights; lampsU.value = z.lamps ? 1 : 0; ridgeVis(); if (prev.water !== z.water || (prev.towers > 20 && z.towers === 0) || prev.life !== z.life) regenAll(); },
    setWetFloor(v: number) { wetFloorU.value = v; }, zoneU, /** rr-gfx Downtown: hide the procedural city blocks the real buildings replace */ setCity(hide: boolean) { for (const n of ['house', 'tower', 'towerT', 'towerS', 'mid6', 'mid10', 'strip', 'lamp', 'lampGlow', 'walk', 'verge', 'delineator', 'curb', 'crosswalk', 'tactile', 'signal', 'shopSign', 'fronthouse', 'gantry', 'stree', 'streeB', 'streeC', 'palm', 'pine', 'olive', 'pineLo', 'oliveLo', 'bridge', 'overpass', 'mansion', 'dock', 'boat', 'fence', 'pole', 'coastRail', 'cliffRock', 'lighthouse']) { const kd = kinds[n]; if (kd) for (const m of kd.meshes) m.visible = !hide; } road.visible = !hide; /* the ribbon drifted above Downtown's PBR road at range (pale band) */ }, setRoadside(k: number) { if (k === roadside) return; roadside = k; regenAll(); }, setRunLanes(w: number) { runLaneWU.value = w; }, env: envU, bendMat, travel: () => travel,
    /** start the props' downloads (once; later calls do nothing) */
    /** runner preload: hold the beach set until loadLate() (call before loadProps) */ deferLate() { lateDeferred = true; },
    loadLate() { openLate(); },
    loadProps() { openProps(); if (!lateDeferred) openLate(); if (!extrasOn) { extrasOn = true; ridgeVis(); } },
    /** the governor's last notch (or Low): no traffic, one mountain ring; no recompiles */
    setLite(on: boolean) { liteNow = on || lite; ridgeVis(); },
    /** 1 = the far ground fades out into the painted backdrop behind it */
    setBgFade(v: number) { bgFadeU.value = v; bgOnNow = v > 0.5; ridgeVis(); },
    /** low flight (Nov 28 7:08 PM): the terrain height (m) under a flat road-space point (x lateral, z ahead negative) — the
     *  same analytic height the ground shader draws, no raycasts */
    groundAt(x: number, z: number) { return terrainHJS(x - offU.value.x, modP(z - travel), zoneU.waterMode.value); },
    /** low flight: 1 under a neon gantry over the road at road-space z, easing to 0 by `w` m away (0 where there are none) */
    gantryK(z: number, w: number, plateau = 0) {
      const a = placed.gantry; if (!a) return 0; let k = 0;
      // a run of gantries closer than `plateau` m is one level stretch: whatever must hop them holds the clearance between
      // them instead of rising and sinking at each arch (the aircraft "bob" at speed: David 11:38 PM)
      if (plateau > 0) { let ahead = Infinity, behind = Infinity; for (let o = 0; o < a.length; o += 7) { if (a[o + 3] === 0) continue; const d = (a[o + 1] + travel) - z; if (d <= 0) ahead = Math.min(ahead, -d); else behind = Math.min(behind, d); } if (ahead + behind <= plateau) return 1; }
      for (let o = 0; o < a.length; o += 7) { if (a[o + 3] === 0) continue; const d = Math.abs(z - (a[o + 1] + travel)); if (d < w) k = Math.max(k, d < 5 ? 1 : 1 - sstep(5, w, d)); }
      return k;
    },
    /** the gantry's clear height under its beam and the top of its beam (m) */
    GANTRY: { under: GH, top: GH + 0.95 },
    /** the road / sky path around the ride (path.ts fillPath fills `path.tab` in place; call after with its spacing) */
    path: { tab: pathTab, d: () => bendDU.value },
    setPath(d: number) { bendDU.value = d; pathTex.needsUpdate = true; },
    /** ground mode: your lane under you (no traffic on your road: David, Nov 25 4:35 PM "get rid of traffic"; highway traffic runs on its own road off to the side) */
    farOn() { return extrasOn && group.visible; },
    setGround(on: boolean) { const ov = kinds.overpass; if (ov) for (const m of ov.meshes) m.visible = on; LOD_NEAR = on ? detail * 0.8 : detail; group.position.set(on ? -3 : 0, on ? -0.15 : 0, 0); offU.value.copy(group.position); },
    /** advance the world by `dist` metres along the road (it streams in ahead and recycles behind) */
    update(dt: number, dist: number, t: number) {
      travel += dist; timeU.value = t; travelU.value = modP(travel);
      // Match RoadScene's deterministic rain envelope; smooth the surface response to avoid a visible wet/dry pop.
      const weatherWindow = (Math.sin(t * 0.018 - 1.15) + 1) * 0.5;
      const rainTarget = Math.min(1, Math.max(0, (weatherWindow - 0.56) / 0.34) * weatherProfile().rain);
      wetnessU.value += (rainTarget - wetnessU.value) * (1 - Math.exp(-dt * 0.7));
      pedT += dt; placePeds(); placeCars(dt);
      props.position.z = travel - origin; if (Math.abs(travel - origin) > 12000) rebase(); /* the all-kinds rebuild (a one-frame spike): every 12 km (~3.5 min at the 4x4 pace) instead of every 3 km; float32 instance coords stay ~1 mm precise */
      stream(staging ? REGEN_PER_FRAME : Math.abs(dist) > CHUNK * 0.4 ? Infinity : 1); /* at the 4x4 pace a chunk turns over every ~2.7 s (twice: far lay, near lay): at most one re-lay per frame so none lands with another */ if (staging && slotK.every((k) => !Number.isNaN(k))) staging = false; flush();
    },
    /** true while a staged zone switch is still re-laying chunks */
    staging: () => staging,
    stats() { return { travel: Math.round(travel), slots: SLOTS, used: Object.fromEntries(Object.entries(kinds).map(([n, k]) => [n, [k.meshes[0].count, k.meshes.reduce((t, im) => t + (im.geometry.index ? im.geometry.index.count : im.geometry.attributes.position.count) / 3, 0)]])), instances: Object.values(kinds).reduce((n, k) => n + k.per * SLOTS * k.meshes.length, 0), drawCalls: Object.values(kinds).reduce((n, k) => n + k.meshes.length, 0) + 3 }; },
  };
}
export type RoadWorld = ReturnType<typeof createWorld>;