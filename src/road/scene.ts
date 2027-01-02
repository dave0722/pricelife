/**
 * Road to Riches renderer (web, three.js). The approved v2 look: a painted night plate per scenery zone (project-owned
 * art, public/road/plates) with a live PBR ride on top (free CC0 tevy.dev models, HDRI light from a CC0 Poly Haven
 * panorama), contact shadow, light glows on the wet road and neon speed streaks.
 *
 * Alive pass (David, Nov 25 9:43 AM): the plate is shaded live, in plate space so effects stay glued to the painting
 * while it moves: drifting clouds, twinkling windows / stars / neon, flowing waterfalls, rippling water and shimmering
 * wet-road reflections, and depth-weighted parallax (the road edges rush past faster than the skyline).
 * On top, 3D ambient life (no traffic since Nov 25 4:35 PM),
 * passing street lamps, and clouds streaming past aircraft.
 *
 * Animation: wheels roll at exactly speed / radius; two-wheelers lean, cars roll and steer; rotors / fans spin; aircraft
 * fly HIGH in the sky (plane highest, helicopter lower, nose-down attitude) with retracted gear, banking and contrails.
 * On foot: a procedural run cycle on the rigged CC0 walker whose stance foot is solved against the ground: the cycle
 * rate is set from the measured foot sweep so the planted foot moves at exactly the ground speed (no sliding) and the
 * body height keeps the planted foot on the road (no floating), with a real flight phase between steps.
 *
 * No post-processing pass (glow is additive sprites) so it holds 30+ fps on phones; frame rate is capped and the
 * resolution adapts down when a device can't keep up.
 */
import { buildChinook } from './chinook';
import { createPerfMon, modelStats, type PerfMon } from './perfmon';
import { IS_PREVIEW } from '../config/preview';
import * as THREE from 'three';
import { chaseCameraOffsets, chaseBaseFov } from '../gfx/chaseCamera';
import { createDustPool, applyDetail } from '../gfx/procSurface';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { KTX2Loader } from './vendor/KTX2Loader.js';
import { setObstacleLoader } from './gfx/obstacles';
import { setAirLoader } from '../runner/airObstacles';
import { validateSceneLights, attachVehicleLightRig, type VehicleLightRig } from '../world/lightValidation';
import { HDRLoader } from 'three/examples/jsm/loaders/HDRLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { createWorld } from './world';
import { createDowntown } from './downtown/downtown';
import { mergeStatic, type MergeResult } from './merge';
import { HANDLING, AIR_HANDLING, createBody, gust, type Body } from './handling';
import { createPost } from './post';
import { TIER_CONFIG, type RoadTier } from './quality';
import { canvasDpr, isMobileGpu, MOBILE_DPR_CAP } from '../ui/iosWeb';
import { PATH_MIN_L, PATH_N, PATH_BEHIND, fillPath, pathPoint, pathHeading, headingRate, gradeAt, elevAt, type PathShape } from './path';
import { createMarkers, markerLayout, type MarkerStop } from './markers';
import { createSky } from './sky';
import { goldPlan, GOLD_TRIM_RE, boostSpeedMul, type GoldPlan } from './upgrades';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { AIR_STREAM, SPACE_STREAM, cruiseMps, animRate, type RideId } from './road';
import { newDriveWall, tickDriveWall, driveWallDue, DRIVE_GRACE_MS, AIR_STEER_K, AIR_STEER_RATE_MPS, STEER_RATE_MPS, GROUND_STEER_K, BOOST_SPEED_MUL, COIN_POOL, DRIVE_PHASE_MS, DRIVE_RUSH, driveMps, createPhase, stepPhase, coinsPassed, coinsTaken, coinLayoutKey, steerToX, AIR_AGL, AIR_BANDS, climbStep, climbToAgl, coinDrawScale, type CoinPhaseState, type CoinSpot } from './coins';
import { VEHICLES, VehicleDef, rideModelFiles } from './vehicles';
import { prefetchSettled } from './preload';
import { makeRig, gripAnchors, rimAnchors, type Rig } from './rig';

/** models whose nose isn't on +Z: extra garage turn so the front faces the viewer */
const GARAGE_TURN: Partial<Record<string, number>> = { heli: 0.95, fighter: 0.95, jet: 0.95, spaceplane: 0.95, skate: -0.77, longboard: -0.77 }; // boards: turn so the deck shows at three-quarters, not edge-on
/** head / tail / brake lamp materials in the CC0 ride models: lit so the lamps read at night */
const LIGHT_RE = /(head|tail|brake|fog|rear)[ _.-]?(light|lamp)|headlamp|taillamp/i;
const UP_Y = new THREE.Vector3(0, 1, 0);
/** the finish pass (finishVehicle): the material names the tevy.dev CC0 models use (checked in every glb, Nov 28) */
const LAMP_NAV_RE = /nav_|strobe|beacon/i;
const LAMP_TAIL_RE = /light_rear|lamp_red|lens_red|backlight|^red(\.\d+)?$|tail|brake/i;
const LAMP_HEAD_RE = /light_front|light_drl|projector|^lamp(\.\d+)?$|landing_light|head/i;
const GLASS_RE = /^(glass|glass_clear|cockpit_glass|canopy_glass|cabin_glass|cabin_window|glass_canopy|tint)$/i;
const TIRE_RE = /^(tire|tyre|rubber|tire_rubber)(\.\d+)?$/i;
const METAL_RE = /^(chrome(\.\d+)?(_body)?|rim_machined|brushed_metal|oleo_chrome(_2s)?|alloy(\.\d+)?|disc(\.\d+)?|brake_disc|disc_edge|hub|wheel_hub|exhaust(_metal|_steel)?|bolt|probe_metal|fan_titanium)$/i;
export type RoadView = 'menu' | 'chase' | 'question' | 'garage' | 'finale';
/**
 * hd: load the 2x Real-ESRGAN plates (1800x3200 WebP, public/road/plates-hd/) instead of the 900x1600 JPEG fallback
 * (low quality setting, low-memory devices or Save-Data). maxDpr: render up to this device pixel ratio (2-3x).
 */
export interface RoadSceneOpts { canvas: HTMLCanvasElement; base?: string; fpsCap?: number; maxDpr?: number; still?: boolean; hd?: boolean; /** graphics tier (quality.ts); default 'high' */ tier?: RoadTier; /** camera rumble on boost / coin pickups (Settings > Camera shake) */ shake?: boolean; /** debug: keep the procedural sky dome instead of the painted backdrop */ noPlateBg?: boolean; /** the ride the screen opens with: its files start downloading alongside the light map */ ride?: RideId; /** still cutouts of the ride alone (transparent canvas; no plate, world, dim or bob) */ thumb?: boolean }
export interface RoadStats { fps: number; frameMs: number; dpr: number; frames: number; drawCalls: number; triangles: number; dim?: { w: number; h: number; len: number }; alt?: number; runHz?: number; slip?: number; foot?: number[] }

const PLATE_HORIZON = 0.54; // vanishing point of every plate (fraction of height from the top)

/** Live-effect regions per plate, in plate uv with y measured from the TOP: [x0, y0, x1, y1]. */
type Rect = [number, number, number, number];
interface PlateFx { clouds: number; water?: Rect[]; falls?: Rect[]; lamps: boolean }
const PLATE_FX: Record<string, PlateFx> = {
  backroads: { clouds: 0.5, lamps: false },
  'road-town': { clouds: 0.42, lamps: true },
  suburbs: { clouds: 0.42, lamps: true },
  coast: { clouds: 0.46, water: [[0, 0.5, 0.56, 0.63]], lamps: true },
  uptown: { clouds: 0.4, lamps: true },
  'road-city': { clouds: 0.3, lamps: true },
  checkpoint: { clouds: 0, lamps: true },
  'mansion-menu': { clouds: 0.42, falls: [[0.55, 0.48, 0.655, 0.62]], water: [[0.42, 0.6, 0.72, 0.665]], lamps: false },
  island: { clouds: 0.46, water: [[0, 0.5, 0.47, 0.66], [0.6, 0.5, 1, 0.64]], lamps: false },
  riches: { clouds: 0, falls: [[0.615, 0.37, 0.665, 0.5], [0.725, 0.355, 0.8, 0.5]], water: [[0.36, 0.665, 0.64, 0.775]], lamps: false },
};

function glowTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d')!;
  const r = g.createRadialGradient(64, 64, 0, 64, 64, 64); r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.2, 'rgba(255,255,255,0.85)'); r.addColorStop(0.5, 'rgba(255,255,255,0.2)'); r.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = r; g.fillRect(0, 0, 128, 128); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
function streakTexture() {
  const c = document.createElement('canvas'); c.width = 16; c.height = 256; const g = c.getContext('2d')!;
  const gr = g.createLinearGradient(0, 0, 0, 256); gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(0.5, 'rgba(255,255,255,1)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 16, 256); return new THREE.CanvasTexture(c);
}
function softShadowTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d')!;
  const r = g.createRadialGradient(64, 64, 8, 64, 64, 64); r.addColorStop(0, 'rgba(0,0,0,0.9)'); r.addColorStop(0.55, 'rgba(0,0,0,0.55)'); r.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = r; g.fillRect(0, 0, 128, 128); return new THREE.CanvasTexture(c);
}
/** the coin's minted face (own art): gold dish, a beaded inner ring and a raised $; used as colour, bump and glow map */
function coinFaceTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d')!;
  const r = g.createRadialGradient(100, 90, 10, 128, 128, 130); r.addColorStop(0, '#fff1b8'); r.addColorStop(0.45, '#ffc93a'); r.addColorStop(0.85, '#c98a12'); r.addColorStop(1, '#8a5a06');
  g.fillStyle = r; g.fillRect(0, 0, 256, 256);
  g.strokeStyle = '#7a4c04'; g.lineWidth = 7; g.beginPath(); g.arc(128, 128, 112, 0, Math.PI * 2); g.stroke();
  g.strokeStyle = '#ffe48a'; g.lineWidth = 3; g.beginPath(); g.arc(128, 128, 106, 0, Math.PI * 2); g.stroke();
  g.fillStyle = '#ffe9a0'; for (let i = 0; i < 36; i++) { const a = (i / 36) * Math.PI * 2; g.beginPath(); g.arc(128 + Math.cos(a) * 96, 128 + Math.sin(a) * 96, 3, 0, Math.PI * 2); g.fill(); }
  g.font = '900 150px "Lilita One", "Arial Black", Impact, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillStyle = '#6e4200'; g.fillText('$', 133, 140); // shadow side of the emboss
  const tg = g.createLinearGradient(0, 50, 0, 210); tg.addColorStop(0, '#fffbe6'); tg.addColorStop(0.5, '#ffd24a'); tg.addColorStop(1, '#e09a10');
  g.fillStyle = tg; g.fillText('$', 128, 134);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
/** four-point star glint */
function starTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d')!;
  const r = g.createRadialGradient(32, 32, 0, 32, 32, 32); r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.15, 'rgba(255,255,255,0.6)'); r.addColorStop(0.4, 'rgba(255,255,255,0)');
  g.fillStyle = r; g.fillRect(0, 0, 64, 64); g.fillStyle = 'rgba(255,255,255,0.9)';
  g.beginPath(); g.moveTo(32, 0); g.lineTo(35, 29); g.lineTo(64, 32); g.lineTo(35, 35); g.lineTo(32, 64); g.lineTo(29, 35); g.lineTo(0, 32); g.lineTo(29, 29); g.closePath(); g.fill();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
/** nitro exhaust flame: hot at the top (the tail pipe end, v = 1), a soft long tail below */
function flameTexture() {
  const c = document.createElement('canvas'); c.width = 32; c.height = 128; const g = c.getContext('2d')!;
  const gr = g.createLinearGradient(0, 0, 0, 128); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.25, 'rgba(255,255,255,0.8)'); gr.addColorStop(0.7, 'rgba(255,255,255,0.2)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 32, 128);
  const sx = g.createLinearGradient(0, 0, 32, 0); sx.addColorStop(0, 'rgba(0,0,0,1)'); sx.addColorStop(0.5, 'rgba(0,0,0,0)'); sx.addColorStop(1, 'rgba(0,0,0,1)'); g.globalCompositeOperation = 'destination-out'; g.fillStyle = sx; g.fillRect(0, 0, 32, 128);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
/** soft ring for the collect shockwave */
function ringTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d')!;
  const r = g.createRadialGradient(64, 64, 34, 64, 64, 62); r.addColorStop(0, 'rgba(255,255,255,0)'); r.addColorStop(0.55, 'rgba(255,255,255,1)'); r.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = r; g.fillRect(0, 0, 128, 128); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
function cloudTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d')!;
  for (let i = 0; i < 14; i++) { const x = 30 + Math.random() * 68, y = 44 + Math.random() * 40, r = 18 + Math.random() * 22; const gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, 'rgba(255,255,255,0.5)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, 128, 128); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

const PLATE_VS = `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;
const PLATE_FS = `uniform sampler2D map; uniform vec2 cover; uniform float zoom; uniform float opacity; uniform vec2 anchor; uniform float dim;
uniform float time; uniform float cloudY;
uniform float bgMode; uniform float panX; uniform vec3 bgFog; uniform float flyK; uniform float hzU; uniform float scaleU; uniform float ph; uniform float spaceU; uniform float hgtU; uniform float cloudU; uniform float scrollU; uniform float aspU; uniform float runGlow; uniform float w3d; uniform vec4 water[2]; uniform vec4 falls[2]; uniform float live; varying vec2 vUv;
float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y); }
float fbm(vec2 p){ float v = 0.0, a = 0.5; for (int i = 0; i < 4; i++) { v += a * noise(p); p *= 2.03; a *= 0.5; } return v; }
float inRect(vec2 p, vec4 r, float s){ vec2 a = smoothstep(r.xy, r.xy + s, p) * (1.0 - smoothstep(r.zw - s, r.zw, p)); return a.x * a.y; }
float luma(vec3 c){ return dot(c, vec3(0.299, 0.587, 0.114)); }
float n2(vec2 p){ return noise(p) * 0.65 + noise(p * 2.07 + 13.1) * 0.35; }
// FLYING (David, Nov 25 1:11 PM): the world far below a third-person chase camera. Sky above the horizon the camera
// pitch gives (stars; near space a black sky and a curved, glowing limb), and a night landscape below it seen in true
// perspective from the ride's height: blocks of city lights, dark fields and sea, haze and passing cloud layers. The
// higher you fly, the more ground fits in the same view, so everything below shrinks and recedes.
vec3 world(vec2 sc){
  float hz = hzU + spaceU * 0.55 * (sc.x - 0.5) * (sc.x - 0.5);
  if (sc.y < hz) {
    float k = clamp((hz - sc.y) / max(hz, 0.05), 0.0, 1.0);
    vec3 col = mix(mix(vec3(0.40, 0.15, 0.50), vec3(0.06, 0.16, 0.45), spaceU), mix(vec3(0.035, 0.02, 0.11), vec3(0.0, 0.0, 0.012), spaceU), pow(k, mix(0.45, 0.22, spaceU)));
    col += mix(vec3(0.65, 0.28, 0.75), vec3(0.35, 0.7, 1.0), spaceU) * exp(-(hz - sc.y) * mix(12.0, 70.0, spaceU)) * mix(0.35, 1.1, spaceU);
    float hs = hash(floor(vec2(sc.x * aspU, sc.y) * 300.0));
    col += vec3(0.9, 0.9, 1.0) * step(0.997 - spaceU * 0.004, hs) * (0.6 + 0.4 * sin(time * 1.7 + hs * 60.0)) * smoothstep(0.05, 0.4, k) * (0.5 + 0.5 * spaceU);
    return pow(col, vec3(2.2));
  }
  if (w3d > 0.5) return pow(vec3(0.4, 0.19, 0.5), vec3(2.2)); // the real 3D world covers the ground; this is its fog
  float d = max(sc.y - hz, 0.0015);
  float z = hgtU / (d * 0.93);
  vec2 w = vec2((sc.x - 0.5) * aspU * 0.93 * z, z + scrollU);
  float sea = smoothstep(0.40, 0.33, n2(w * 0.0009 + 7.0));
  vec3 col = mix(vec3(0.03, 0.02, 0.06), vec3(0.08, 0.05, 0.12), n2(w * 0.03));
  col = mix(col, vec3(0.03, 0.05, 0.12) + vec3(0.03, 0.05, 0.1) * noise(w * 0.2 + time * 0.1), sea);
  // towns: clusters of lit blocks; open dark country between them
  float town = smoothstep(0.55, 0.8, n2(w * 0.01 + 3.0)) * (1.0 - sea);
  vec2 f = fract(w) - 0.5; vec2 cell = floor(w); float hsh = hash(cell);
  float px = length(fwidth(w)); // city blocks per pixel
  vec2 lp = (vec2(hash(cell + 1.7), hash(cell + 9.1)) - 0.5) * 0.6;
  float pt = smoothstep(0.1 + px * 0.6, 0.02, length(f - lp)) * step(0.3, hsh);
  vec3 lc = mix(vec3(1.0, 0.72, 0.38), vec3(0.85, 0.6, 1.0), step(0.78, hsh));
  float street = 1.0 - smoothstep(0.0, 0.025 + px * 0.5, min(abs(f.x), abs(f.y)));
  float near = 1.0 - smoothstep(0.3, 1.2, px);
  col += town * mix(vec3(1.0, 0.68, 0.42) * 0.22, lc * pt * 1.5 + vec3(1.0, 0.62, 0.32) * street * 0.3, near);
  // highways: glowing lines running ahead to the horizon (and the odd crossing road), the strongest cue of speed
  float hwp = 40.0; float hx = abs(fract(w.x / hwp + 0.5) - 0.5) * hwp; float hy = abs(fract(w.y / (hwp * 3.0)) - 0.5) * hwp * 3.0;
  float lw = 0.18 + px * 0.9;
  float hw = (1.0 - smoothstep(0.0, lw, hx)) * step(0.35, hash(vec2(floor(w.x / hwp + 0.5), 3.0))) + (1.0 - smoothstep(0.0, lw, hy)) * 0.6 * step(0.5, hash(vec2(floor(w.y / (hwp * 3.0)), 5.0)));
  col += (1.0 - sea) * min(1.0, hw) * mix(vec3(1.0, 0.55, 0.25), vec3(0.3, 0.9, 1.0), step(0.5, hash(vec2(floor(w.x / hwp + 0.5), 1.0)))) * (0.35 + 0.25 * near) * min(1.0, 2.0 / (px + 0.5));
  if (cloudU > 0.0) { // a cloud deck between you and the ground, drifting past faster than the ground
    vec2 cw = vec2((sc.x - 0.5) * aspU * 0.93 / d, 1.0 / d + scrollU * 1.8 / hgtU) * 0.9;
    float cl = smoothstep(0.5, 0.85, n2(cw + vec2(time * 0.02, 0.0))) * cloudU * smoothstep(0.0, 0.05, d);
    col = mix(col, vec3(0.3, 0.22, 0.4), cl * 0.6);
  }
  col = mix(col, mix(vec3(0.42, 0.2, 0.52), vec3(0.2, 0.36, 0.7), spaceU), exp(-d * mix(9.0, 40.0, spaceU)) * 0.85);
  return pow(col, vec3(2.2)); // authored in sRGB; the output stage converts back
}
void main(){
  vec2 sc = vec2(vUv.x, 1.0 - vUv.y); // screen, y from the top
  // plate placement: its horizon (ph) sits at hzU, scaled by scaleU about it (ground rides: zoomed in so the road meets
  // the ride; flying: shrunk far below / ahead)
  vec2 pp = vec2(0.5 + (sc.x - 0.5) / scaleU + panX, ph + (sc.y - hzU) / scaleU);
  vec2 uv = (vec2(pp.x, 1.0 - pp.y) - 0.5) * cover + 0.5;
  // depth-weighted dolly: the road edges and foreground rush outward faster than the skyline at the vanishing point
  vec2 d = uv - anchor; float r = clamp(length(d * vec2(0.5625, 1.0)) * 2.0, 0.0, 1.0);
  if (bgMode < 0.5) uv = anchor + d / (1.0 + (zoom - 1.0) * (0.45 + 1.1 * r));
  vec2 p = vec2(uv.x, 1.0 - uv.y); // plate space, y from the top
  vec2 off = vec2(0.0);
  float wm = 0.0;
  if (live > 0.5) {
    wm = max(inRect(p, water[0], 0.02), inRect(p, water[1], 0.02));
    if (wm > 0.0) off += wm * vec2(sin(p.y * 260.0 + time * 2.2) * 0.0011 + (noise(vec2(p.x * 30.0, p.y * 260.0 - time * 1.4)) - 0.5) * 0.0024, (noise(vec2(p.x * 50.0 + time, p.y * 90.0)) - 0.5) * 0.0012);
    // wet road: reflections shimmer more the closer they are
    float road = smoothstep(0.6, 0.75, p.y) * (1.0 - wm);
    off.x += road * sin(p.y * 520.0 - time * 3.1 + noise(vec2(p.x * 8.0, time * 0.5)) * 3.0) * 0.0007 * (p.y - 0.55);
  }
  vec3 c = texture2D(map, uv + off).rgb;
  if (live > 0.5) {
    float L = luma(c);
    // twinkling windows, neon, street lights, stars (a few lights blink off now and then)
    if (L > 0.5) {
      vec2 cell = floor(vec2(p.x * 230.0, p.y * 410.0)); float h = hash(cell);
      float f = 1.0 + 0.16 * sin(time * (1.3 + h * 4.0) + h * 40.0);
      if (h > 0.965) f *= mix(0.35, 1.0, step(0.25, fract(time * (0.18 + h * 0.2) + h * 9.0)));
      c *= mix(1.0, f, smoothstep(0.5, 0.85, L));
    }
    // waterfalls: white water flowing down, mist at the foot
    float fm = max(inRect(p, falls[0], 0.006), inRect(p, falls[1], 0.006));
    if (fm > 0.0) {
      float bright = smoothstep(0.28, 0.7, L);
      float flow = noise(vec2(p.x * 140.0, p.y * 22.0 - time * 2.8)) * 0.6 + noise(vec2(p.x * 300.0, p.y * 45.0 - time * 4.2)) * 0.4;
      c += vec3(0.62, 0.8, 1.0) * fm * bright * (pow(flow, 2.2) * 0.85 - 0.12);
      float mist = fm * smoothstep(0.75, 1.0, (p.y - falls[0].y) / max(0.01, falls[0].w - falls[0].y)) * noise(vec2(p.x * 40.0 - time * 0.6, p.y * 40.0 + time * 0.8));
      c += vec3(0.5, 0.6, 0.85) * mist * 0.25;
    }
    // water sparkle
    if (wm > 0.0) c += c * wm * 0.9 * pow(noise(vec2(p.x * 120.0 + time * 0.7, p.y * 700.0 - time * 0.3)), 7.0);
    // drifting clouds in the sky band
    if (cloudY > 0.0 && p.y < cloudY + 0.04) {
      float cm = fbm(vec2(p.x * 2.6 + time * 0.011, p.y * 6.5 - time * 0.002) + vec2(fbm(vec2(p.y * 4.0, time * 0.02)), 0.0));
      float band = 1.0 - smoothstep(cloudY - 0.1, cloudY + 0.04, p.y);
      float cl = smoothstep(0.52, 0.86, cm) * band * (1.0 - smoothstep(0.35, 0.7, L));
      c = mix(c, c * 0.8 + vec3(0.78, 0.5, 0.95) * 0.22, cl * 0.42);
    }
  }
  // t1076u RR runner only (runGlow 0 in Classic RR / menu): the painted district's lit windows, street lamps and neon get a warm emissive lift (a few ALU ops in the plate pass, no extra draw)
  if (runGlow > 0.0) { float Lg = luma(c); float lit = smoothstep(0.38, 0.8, Lg) * (1.0 - smoothstep(0.8, 0.98, p.y)); c += mix(vec3(1.0, 0.74, 0.36), c, 0.35) * lit * 0.34 * runGlow + c * lit * 0.18 * runGlow; }
  if (bgMode > 0.5) {
    // HD painted backdrop behind the real 3D world (David 6:50 PM): the painting's sky, skyline and horizon lights are
    // the far layer; near space the procedural sky takes over
    // below the painting's horizon only the haze shows (the 3D ground fades into it): never the painted road
    c = mix(c, bgFog, smoothstep(ph - (flyK > 0.5 ? 0.05 : 0.004), ph + 0.012, pp.y));
    if (spaceU > 0.01) c = mix(c, world(sc), smoothstep(0.0, 0.6, spaceU));
  } else if (flyK > 0.001) {
    // the zone's painting far ahead: its lit scenery glows over the dark ground (lighten blend, soft edges, no sky box);
    // near space it is too small to see
    float m = smoothstep(0.0, 0.22, pp.x) * smoothstep(1.0, 0.78, pp.x) * smoothstep(1.0, 0.8, pp.y) * smoothstep(0.32, 0.5, pp.y) * smoothstep(0.1, 0.18, scaleU) * mix(1.0, smoothstep(ph + 0.004, ph - 0.012, pp.y), w3d);
    vec3 wc = world(sc);
    c = mix(c, mix(wc, max(wc, c), m), flyK);
  }
  gl_FragColor = vec4(c * dim, opacity);
#include <colorspace_fragment>
}`;

type V3 = [number, number, number];
/** smooth (cosine) interpolation through [phase, value] keys, phase 0..1 looping */
function curve(keys: [number, number][], ph: number): number {
  ph = ((ph % 1) + 1) % 1;
  for (let i = 0; i < keys.length - 1; i++) { const [a, va] = keys[i], [b, vb] = keys[i + 1]; if (ph >= a && ph <= b) { const u = (ph - a) / (b - a || 1); return va + (vb - va) * (0.5 - 0.5 * Math.cos(Math.PI * u)); } }
  return keys[0][1];
}
/** Running gait, phase 0 = left foot strike, 0.5 = right foot strike (bone-local X, checked on the rig: +thigh = hip flexion / leg forward, -calf = knee bend, +foot = toes up). */
const RUN = {
  thigh: [[0, 0.5], [0.3, -0.38], [0.42, -0.3], [0.62, 0.55], [0.82, 0.95], [1, 0.5]] as [number, number][],
  calf: [[0, -0.25], [0.1, -0.5], [0.3, -0.3], [0.52, -1.95], [0.74, -1.45], [0.92, -0.35], [1, -0.25]] as [number, number][],
  foot: [[0, 0.12], [0.12, -0.08], [0.3, -0.45], [0.5, -0.3], [0.8, 0.1], [1, 0.12]] as [number, number][],
};
const STANCE = 0.3; // fraction of the cycle a foot is planted (running: ~30%, the rest is swing + flight)

/** load-time marks (performance.mark, read by qa/road-load.mjs): road:create, road:env, road:ready = first frame drawn
 *  with the ride and the backdrop in place (the screen is playable). Cheap, no tracking: they never leave the page. */
const loadMark = (n: string) => { try { performance.mark('road:' + n); } catch { /* old browsers */ } };

export async function createRoadScene(o: RoadSceneOpts) {
  loadMark('create');
  const base = o.base ?? '/road/';
  const canvas = o.canvas;
  const thumb = !!o.thumb;
  // the post tiers draw into their own MSAA target and only blit the finished frame to the canvas: a multisampled canvas
  // there was a second full-size MSAA buffer resolved every frame for nothing (3D upgrade perf, Nov 30)
  const aaCanvas = thumb || !!o.still || !TIER_CONFIG[o.tier ?? 'high'].post;
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: aaCanvas, alpha: thumb, powerPreference: 'high-performance', preserveDrawingBuffer: !!o.still || thumb });
  if (thumb) renderer.setClearColor(0x000000, 0);
  renderer.localClippingEnabled = true;
  // older phones: cap at 1.5x regardless of tier (fill rate grows with DPR squared); the governor can go lower
  const mobileGpu = isMobileGpu() && !thumb;
  const maxDpr = mobileGpu ? Math.min(canvasDpr(o.maxDpr ?? 2), MOBILE_DPR_CAP) : canvasDpr(o.maxDpr ?? 2);
  const maxAniso = renderer.capabilities.getMaxAnisotropy();
  // Ultra honours the selected maximum-quality pixel-ratio cap immediately; High retains its conservative 1.75x
  // startup and runtime governor. Ultra remains subject to the existing governor so sustained frame drops can recover.
  let dpr = (o.tier ?? 'high') === 'ultra' ? Math.min(maxDpr, 1.85) : (o.tier ?? 'high') === 'high' ? Math.min(maxDpr, 1.6) : Math.min(maxDpr, (o.tier ?? 'high') === 'medium' ? 1.35 : 1.05); /* t1146u: crisp clarity on phones */
  // effects tier: low-memory / few-core / Save-Data devices (or the low quality setting: no HD plates) start with
  // reduced particles and no warp lines; anyone whose frame rate can't hold at 1x resolution drops to it too
  const nav: any = typeof navigator !== 'undefined' ? navigator : {};
  const tier: RoadTier = o.tier ?? 'high'; const tcfg = TIER_CONFIG[tier];
  const lowTier = o.tier ? tier === 'low' : (!o.hd || (nav.deviceMemory && nav.deviceMemory <= 3) || (nav.hardwareConcurrency && nav.hardwareConcurrency <= 4) || !!nav.connection?.saveData);
  if (!thumb && typeof window !== 'undefined') (window as any).__roadTier = tier + (lowTier ? '/lite' : ''); // QA (load checks): the tier Auto picked
  let shakeOn = o.shake !== false;
  let shadowOn = !thumb && tcfg.shadow > 0 && !lowTier; let shadowReal = false;
  if (shadowOn) { renderer.shadowMap.enabled = true; renderer.shadowMap.type = tier === 'ultra' ? THREE.PCFSoftShadowMap : THREE.PCFShadowMap; renderer.shadowMap.autoUpdate = false; }
  renderer.setPixelRatio(dpr);
  // ACES filmic (3D upgrade): a filmic toe and shoulder for the PBR rides and the world; the painted plates are drawn by
  // their own shader without the tone-mapping chunk, so the art keeps its colours. Exposure lifts the mids ACES darkens.
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = tier === 'ultra' ? 1.08 : 1.12;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.autoClear = false;
  let post: ReturnType<typeof createPost> | null = null; let postFailed = false;

  // ---- plate layers (two, for crossfades and the endless dolly loop)
  const plateScene = new THREE.Scene(); const plateCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const quad = new THREE.PlaneGeometry(2, 2);
  const timeU = { value: 0 };
  const mkLayer = () => { const m = new THREE.ShaderMaterial({ vertexShader: PLATE_VS, fragmentShader: PLATE_FS, transparent: true, depthTest: false, depthWrite: false,
    uniforms: { map: { value: null }, cover: { value: new THREE.Vector2(1, 1) }, zoom: { value: 1 }, opacity: { value: 0 }, anchor: { value: new THREE.Vector2(0.5, 1 - PLATE_HORIZON) }, dim: { value: 1 },
      time: timeU, cloudY: { value: 0 }, water: { value: [new THREE.Vector4(-1, -1, -1, -1), new THREE.Vector4(-1, -1, -1, -1)] }, falls: { value: [new THREE.Vector4(-1, -1, -1, -1), new THREE.Vector4(-1, -1, -1, -1)] },
      live: { value: 1 }, runGlow: { value: 0 },
      bgMode: { value: 0 }, panX: { value: 0 }, bgFog: { value: new THREE.Color() }, flyK: { value: 0 }, hzU: { value: PLATE_HORIZON }, scaleU: { value: 1 }, ph: { value: PLATE_HORIZON }, spaceU: { value: 0 }, hgtU: { value: 3 }, cloudU: { value: 0 }, scrollU: { value: 0 }, w3d: { value: 0 }, aspU: { value: 0.46 } } });
    const mesh = new THREE.Mesh(quad, m); mesh.frustumCulled = false; plateScene.add(mesh); return m; };
  const layers = [mkLayer(), mkLayer()];
  const setFx = (m: THREE.ShaderMaterial, name: string) => {
    const fx = PLATE_FX[name] ?? { clouds: 0.4, lamps: true }; const u = m.uniforms; const R = (r?: Rect) => (r ? new THREE.Vector4(r[0], r[1], r[2], r[3]) : new THREE.Vector4(-1, -1, -1, -1));
    u.cloudY.value = fx.clouds; u.water.value = [R(fx.water?.[0]), R(fx.water?.[1])]; u.falls.value = [R(fx.falls?.[0]), R(fx.falls?.[1])];
  };
  const texLoader = new THREE.TextureLoader();
  const plates = new Map<string, Promise<THREE.Texture>>();
  // HD plates (2x, WebP) with mipmaps + anisotropic filtering; the 900x1600 JPEG is the low-end fallback (and the
  // fallback if a WebP fails to load). At most PLATE_KEEP plates stay in GPU memory (an HD plate is ~30 MB with mips).
  const PLATE_KEEP = 3; const plateUse: string[] = [];
  const prep = (t: THREE.Texture, hd: boolean) => {
    t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = maxAniso;
    if (hd) { t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; } else { t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; }
    t.magFilter = THREE.LinearFilter; return t;
  };
  const loadPlate = (name: string) => {
    if (!plates.has(name)) {
      const lo = () => prefetchSettled(`${base}plates/${name}.jpg`).then(() => texLoader.loadAsync(`${base}plates/${name}.jpg`)).then((t) => prep(t, false));
      plates.set(name, o.hd ? prefetchSettled(`${base}plates-hd/${name}.webp`).then(() => texLoader.loadAsync(`${base}plates-hd/${name}.webp`)).then((t) => prep(t, true)).catch(lo) : lo());
    }
    const i = plateUse.indexOf(name); if (i >= 0) plateUse.splice(i, 1); plateUse.push(name);
    while (plateUse.length > PLATE_KEEP) {
      const old = plateUse.shift()!; const pr = plates.get(old); plates.delete(old);
      void pr?.then((t) => { if (!layers.some((L) => L.uniforms.map.value === t)) t.dispose(); }).catch(() => {});
    }
    return plates.get(name)!;
  };
  let plateName = ''; let fade = 1; let fadeFrom: THREE.ShaderMaterial | null = null; let dimTarget = 1;
  let zoneFx: PlateFx = PLATE_FX['road-town'];

  // ---- 3D scene
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(44, 1, 0.1, 1500); camera.rotation.order = 'YXZ';
  const ktx2 = new KTX2Loader().setTranscoderPath(`${base}libs/`).detectSupport(renderer);
  const gltfLoader = new GLTFLoader().setKTX2Loader(ktx2 as any).setMeshoptDecoder(MeshoptDecoder);
  if (!thumb) { setObstacleLoader((u) => gltfLoader.loadAsync(u), base); setAirLoader((u) => gltfLoader.loadAsync(u), base); } /* rr-gfx: runner obstacle GLBs share this KTX2 loader */
  const models = new Map<string, Promise<any>>();
  // a file the Map's idle prefetch (preload.ts) is still downloading is awaited, not fetched a second time
  const loadModel = (file: string) => { if (!models.has(file)) { const u = `${base}models/${file}`; models.set(file, Promise.all([prefetchSettled(file.startsWith('runner/') ? `${base}models/runner/` : u), prefetchSettled(`${base}libs/`)]).then(() => gltfLoader.loadAsync(u))); } return models.get(file)!; };
  // load order (older phones on a slow link): the light map, the ride you will see and its backdrop come first; the
  // world's props wait for the first frame (world.loadProps below), the next zone's plate too (preload)
  if (o.ride) for (const f of rideModelFiles(o.ride)) if (/\.(gltf|glb)$/.test(f)) loadModel(f).catch(() => {});
  const pmrem = new THREE.PMREMGenerator(renderer);
  const hdrUrl = `${base}env-night-city.hdr`;
  // load perf (Dec 1): the drive no longer waits for the 408 KB light map. It starts on a tiny procedural night gradient
  // of the same size (512 x 256, so the PMREM output and every shader stay identical: no recompile on the swap) and the
  // real HDR streams in after the first frame with the ride (stills / thumbnails still wait for it)
  let envRT: THREE.WebGLRenderTarget | null = null;
  const setEnv = (t: THREE.Texture) => { t.mapping = THREE.EquirectangularReflectionMapping; const rt = pmrem.fromEquirectangular(t); t.dispose(); scene.environment = rt.texture; envRT?.dispose(); envRT = rt; };
  let hdrStarted = false; let disposed = false;
  const loadHdr = () => { if (hdrStarted) return Promise.resolve(); hdrStarted = true; return prefetchSettled(hdrUrl).then(() => new HDRLoader().loadAsync(hdrUrl)).then((h) => { if (!disposed) setEnv(h); pmrem.dispose(); loadMark('env'); }).catch((e) => console.warn('road env', e)); };
  if (o.still || thumb) await loadHdr();
  else {
    const W = 512, H = 256, d = new Uint16Array(W * H * 4); const hf = THREE.DataUtils.toHalfFloat;
    for (let y = 0; y < H; y++) {
      const v = 1 - y / (H - 1); const up = v * 2 - 1; // +1 zenith, -1 nadir (row 0 is the top: HDR -Y order, flipY off)
      const g = Math.exp(-Math.abs(up) * 9); const sky = Math.max(0, up);
      const r = 0.012 + 0.03 * sky + 0.34 * g, gg = 0.01 + 0.02 * sky + 0.16 * g, b = 0.03 + 0.07 * sky + 0.26 * g;
      const hr = hf(up < 0 ? r * 0.35 : r), hg = hf(up < 0 ? gg * 0.35 : gg), hb = hf(up < 0 ? b * 0.35 : b), one = hf(1);
      for (let x = 0; x < W; x++) { const o4 = (y * W + x) * 4; d[o4] = hr; d[o4 + 1] = hg; d[o4 + 2] = hb; d[o4 + 3] = one; }
    }
    const ph = new THREE.DataTexture(d, W, H, THREE.RGBAFormat, THREE.HalfFloatType); ph.colorSpace = THREE.LinearSRGBColorSpace; ph.minFilter = ph.magFilter = THREE.LinearFilter; ph.generateMipmaps = false; ph.flipY = true; ph.needsUpdate = true;
    setEnv(ph); setTimeout(() => void loadHdr(), 15000); // fallback if the ride never reports ready
  }
  scene.environmentIntensity = tier === 'ultra' ? 1.05 : 0.8; scene.environmentRotation = new THREE.Euler(0, 1.2, 0);
  // Hybrid cinematic lighting: cool skylight, warm key, restrained magenta/cyan accents. Ultra increases
  // material readability without washing out the dark night palette.
  scene.add(new THREE.HemisphereLight(0x9bb8ff, 0x17101d, tier === 'ultra' ? 0.82 : 0.7));
  const key = new THREE.DirectionalLight(0xffd2a6, thumb ? 0.95 : (tier === 'ultra' ? 0.95 : 0.74)); key.position.set(-6, 3.4, 4.5); scene.add(key); // gfx upgrade: low-angle warm sun with rim-lit edges
  const fill = new THREE.DirectionalLight(0x5e9dff, tier === 'ultra' && !thumb ? 0.28 : 0.12); fill.position.set(5, 3, -5); scene.add(fill);
  const magenta = new THREE.PointLight(0xff3fd0, thumb ? 14 : 10, 14); const cyan = new THREE.PointLight(0x22e6ff, thumb ? 14 : 10, 14); scene.add(magenta, cyan);
  // neon rim light from behind and above the ride: a cool edge on the silhouette so it separates from the dark city
  const rim = new THREE.DirectionalLight(0x8fdcff, thumb ? 1.35 : 0.9); rim.position.set(0, 5, -7); scene.add(rim);
  if (thumb) scene.environmentIntensity = 1.05;


  const glowTex = glowTexture(); const streakTex = streakTexture(); const shadowTex = softShadowTexture(); const cloudTex = cloudTexture();
  // Camera-relative weather uses a fixed line-segment pool: no per-frame scene-object allocation.
  const rainCount = lowTier ? 54 : 132;
  const rainPositions = new Float32Array(rainCount * 6);
  const rainVelocity = new Float32Array(rainCount);
  const rainGeometry = new THREE.BufferGeometry();
  rainGeometry.setAttribute('position', new THREE.BufferAttribute(rainPositions, 3));
  const rainMaterial = new THREE.LineBasicMaterial({ color: 0x9dc9e8, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending });
  const rainGroup = new THREE.Group(); rainGroup.name = 'procedural-weather-rain';
  const rainLines = new THREE.LineSegments(rainGeometry, rainMaterial); rainLines.frustumCulled = false; rainGroup.add(rainLines); camera.add(rainGroup);
  for (let i = 0; i < rainCount; i++) {
    const x = (Math.random() - 0.5) * 34, y = Math.random() * 22 - 4, z = -4 - Math.random() * 54, o = i * 6;
    rainPositions[o] = x; rainPositions[o + 1] = y; rainPositions[o + 2] = z;
    rainPositions[o + 3] = x - 0.1; rainPositions[o + 4] = y - 0.72; rainPositions[o + 5] = z + 0.06;
    rainVelocity[i] = 18 + Math.random() * 12;
  }
  rainGeometry.attributes.position.needsUpdate = true;
  // Small camera-relative puddle ripples: a fixed pool of horizontal ring segments, reused in place.
  // Keeping this as one LineSegments draw avoids spawning meshes while the weather is active.
  const splashCount = lowTier ? 8 : 18, splashSides = 8;
  const splashPositions = new Float32Array(splashCount * splashSides * 2 * 3);
  const splashGeometry = new THREE.BufferGeometry();
  splashGeometry.setAttribute('position', new THREE.BufferAttribute(splashPositions, 3));
  const splashMaterial = new THREE.LineBasicMaterial({ color: 0x9bcde8, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending });
  const splashGroup = new THREE.Group(); splashGroup.name = 'procedural-puddle-ripples';
  const splashLines = new THREE.LineSegments(splashGeometry, splashMaterial); splashLines.frustumCulled = false; splashGroup.add(splashLines); camera.add(splashGroup);
  const splashLife = new Float32Array(splashCount), splashX = new Float32Array(splashCount), splashZ = new Float32Array(splashCount);
  for (let i = 0; i < splashCount; i++) { splashLife[i] = Math.random(); splashX[i] = (Math.random() - 0.5) * 20; splashZ[i] = -5 - Math.random() * 28; }
  const additive = (color: THREE.Color, map = glowTex, opacity = 1) => new THREE.SpriteMaterial({ map, color, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, transparent: true, opacity });
  // the real 3D world you fly over (streamed chunks, instanced CC0 + procedural props, the neon road, fog)
  const world = createWorld((u) => gltfLoader.loadAsync(u), base, renderer.capabilities.getMaxAnisotropy(), tcfg.detail, !!lowTier); scene.add(world.group);
  // rr-gfx: the Downtown street (real CC0 assets, lazy, only in Downtown zones; ?dt=1 forces it on for QA)
  const dtForce = (typeof location !== 'undefined' && /[?&]dt=1/.test(location.search)) || !!(globalThis as any).__dtForce;
  const downtown = ((typeof location !== 'undefined' && /[?&]gfx=0/.test(location.search)) || (globalThis as any).__gfxOff) ? null : createDowntown(world, (u) => gltfLoader.loadAsync(u), base, new THREE.TextureLoader(), { maxAniso: renderer.capabilities.getMaxAnisotropy(), lowTier: !!lowTier, hd: tier === 'high' || tier === 'ultra' });
  if (!thumb) (globalThis as any).__downtown = downtown; if (!thumb) (globalThis as any).__roadDbg = () => ({ renderer, scene, runRim, runFill, snapCam: () => { camEaseT = 1; camBaseP.copy(camToP); camBaseR.copy(camToR); airCamActive = false; airBlend = 1; }, camera: () => camera }); /* QA: lighting hot-swap (qa/_rr-asphalt.mjs) */
  // 3D mile markers (David, Nov 25 6:43 PM): roadside posts on the ground, floating signs for aircraft
  const markers = createMarkers(world.bendMat); world.group.add(markers.group);
  let trip: { end: number; k: number; acc: number; done: () => void; stops: MarkerStop[]; dTo?: number; pass?: boolean } | null = null;
  let boardFeet: { F: THREE.Vector3; R: THREE.Vector3; box: THREE.Box3; space: THREE.Object3D; b: THREE.Object3D } | null = null; let tripReq: { fromMi: number; toMi: number; k: number; secs: number; fmt: (mi: number) => string; done: () => void } | null = null;
  // the sky dome (sky.ts) replaces the painted plate wherever the 3D world is drawn; the plate stays for the garage
  // and for the spaceplane / rocket (the whole Earth from space)
  const sky = createSky(); scene.add(sky.mesh); sky.mesh.visible = false;
  // the painting's own colours (horizon haze, mid sky): the 3D world's fog and water reflections are graded to match it
  const plateTone = new Map<string, { hz: THREE.Color; mid: THREE.Color }>();
  const sampleTone = (name: string, tex: THREE.Texture) => {
    if (plateTone.has(name) || typeof document === 'undefined') return; const img: any = tex.image; if (!img) return;
    try {
      const cv = document.createElement('canvas'); cv.width = 32; cv.height = 64; const x = cv.getContext('2d', { willReadFrequently: true } as any) as CanvasRenderingContext2D | null; if (!x) return;
      x.drawImage(img, 0, 0, 32, 64); const row = (f: number) => { const d = x.getImageData(4, Math.round(f * 63), 24, 1).data; let r = 0, g = 0, b = 0; for (let i = 0; i < d.length; i += 4) { r += d[i]; g += d[i + 1]; b += d[i + 2]; } const n = d.length / 4; return new THREE.Color().setRGB(r / n / 255, g / n / 255, b / n / 255, THREE.SRGBColorSpace); };
      plateTone.set(name, { hz: row(PLATE_HORIZON - 0.02).lerp(row(PLATE_HORIZON - 0.05), 0.5), mid: row(PLATE_HORIZON * 0.5) });
    } catch { /* tainted / not decodable: keep the sky.ts palette */ }
  };
  let bgOn = false;
  const syncEnv = () => { world.env.sunDir.value.copy(sky.sunDir); world.env.sunCol.value.copy(sky.sunColor); world.env.skyHaze.value.copy(sky.hazeColor); world.env.skyMid.value.copy((sky.mesh.material as THREE.ShaderMaterial).uniforms.mid.value); fog.color.copy(sky.hazeColor);
    const pt = bgOn ? plateTone.get(plateName) : undefined; if (pt) { fog.color.copy(pt.hz); world.env.skyHaze.value.copy(pt.hz); world.env.skyMid.value.copy(pt.mid); } };
  // the ride is drawn in a second pass (layer 1) over the world, so the question-screen dim darkens only the world
  const RIDE_LAYER = 1; [key, fill, magenta, cyan].forEach((l) => l.layers.enableAll()); scene.children.forEach((c) => { if ((c as any).isLight) c.layers.enableAll(); });
  const dimScene = new THREE.Scene(); const dimMat = new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0, depthTest: false, depthWrite: false });
  { const q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), dimMat); q.frustumCulled = false; dimScene.add(q); }
  let dimC = 1; let zonePending: string | null = null; let dimFast = 0;
  if (o.still) { world.loadProps(); await world.ready; }
  else setTimeout(() => world.loadProps(), 12000); // fallback: the props never wait on a ride that failed to load
  const root = new THREE.Group(); scene.add(root);
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false, toneMapped: false }));
  shadow.rotation.x = -Math.PI / 2; shadow.position.y = 0.01; shadow.renderOrder = 1; scene.add(shadow);
  // High / Ultra: a real ride-only shadow (one directional shadow map around the ride; the ride casts, a transparent catcher
  // plane under it receives; nothing else in the scene casts or receives). Intensity 0: it adds a shadow, not light.
  const shadowLight = new THREE.DirectionalLight(0xffffff, 0); shadowLight.layers.enableAll(); shadowLight.castShadow = shadowOn;
  const catcher = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.ShadowMaterial({ color: 0x05020c, opacity: 0.72, transparent: true, depthWrite: false }));
  catcher.receiveShadow = true; catcher.layers.set(RIDE_LAYER); catcher.visible = false; catcher.renderOrder = 2; catcher.scale.set(16, 1, 16);
  if (shadowOn) {
    const sc = shadowLight.shadow; const sms = mobileGpu ? Math.min(tcfg.shadow, 1024) : tcfg.shadow; sc.mapSize.set(sms, sms); sc.camera.near = 1; sc.camera.far = 80; /* aircraft cast from up to ~60 m above the ground */ sc.bias = -0.0004; sc.normalBias = 0.02; sc.radius = 3;
    scene.add(shadowLight, shadowLight.target, catcher);
  }
  if ((globalThis as any).__roadQA) (globalThis as any).__roadShadowDbg = () => ({ enabled: renderer.shadowMap.enabled, shadowOn, lightCast: shadowLight.castShadow, catcherVis: catcher.visible, catcherPos: catcher.position.toArray(), lightPos: shadowLight.position.toArray(), casters: (() => { let n = 0; vehicle?.traverse((o: any) => { if (o.castShadow) n++; }); return n; })(), mapSize: shadowLight.shadow.mapSize.toArray(), hasMap: !!shadowLight.shadow.map, catcher, shadowLight });
  const setShadowExtent = (len: number) => { const e = Math.max(4, len * 0.9); const c = shadowLight.shadow.camera as THREE.OrthographicCamera; c.left = -e; c.right = e; c.top = e; c.bottom = -e; c.updateProjectionMatrix(); };

  // speed streaks: thin neon dashes on the road surface; they move at exactly the ground speed (the feet / wheels match them)
  const streaks: THREE.Mesh[] = [];
  const streakGroup = new THREE.Group(); scene.add(streakGroup);
  for (let i = 0; i < 18; i++) {
    const col = i % 3 === 0 ? new THREE.Color(0.5, 2.2, 2.6) : i % 3 === 1 ? new THREE.Color(2.4, 0.4, 2.0) : new THREE.Color(2.2, 1.6, 0.5);
    const m = new THREE.Mesh(new THREE.PlaneGeometry(0.07, 5), new THREE.MeshBasicMaterial({ map: streakTex, color: col, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
    m.rotation.x = -Math.PI / 2; m.userData.lane = (i % 6) - 2.5; m.userData.z = -Math.random() * 90; streakGroup.add(m); streaks.push(m);
  }
  // (no coins in any animation: David, Nov 25 6:26 PM)
  // BOOST / RUSH warp lines: thin neon streaks rushing past around the ride (one instanced draw call, crossed quads so
  // they read from any angle), and a pulsing light pool under the ride while boosting
  const WARP = 56; const warpGeo = mergeGeometries([new THREE.PlaneGeometry(0.09, 1), new THREE.PlaneGeometry(0.09, 1).rotateY(Math.PI / 2)]); warpGeo.rotateX(-Math.PI / 2);
  const warp = new THREE.InstancedMesh(warpGeo, new THREE.MeshBasicMaterial({ map: streakTex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, side: THREE.DoubleSide, opacity: 0 }), WARP);
  warp.frustumCulled = false; warp.instanceMatrix.setUsage(THREE.DynamicDrawUsage); scene.add(warp); warp.visible = false;
  const warpD: { x: number; y: number; z: number; l: number }[] = [];
  { const wc = new THREE.Color(); for (let i = 0; i < WARP; i++) { const side = i % 2 ? 1 : -1; warpD.push({ x: side * (2.4 + Math.random() * 6.5), y: 0.4 + Math.random() * 3.6, z: -8 - Math.random() * 70, l: 0.6 + Math.random() * 0.8 });
    warp.setColorAt(i, i % 3 === 0 ? wc.setRGB(0.5, 2.0, 2.6) : i % 3 === 1 ? wc.setRGB(2.4, 0.5, 2.0) : wc.setRGB(2.4, 2.2, 1.8)); } }
  const warpM = new THREE.Matrix4(), warpP = new THREE.Vector3(), warpS = new THREE.Vector3(), warpQ = new THREE.Quaternion();
  const boostPool = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: glowTex, color: new THREE.Color(0.4, 1.6, 2.4), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
  boostPool.visible = false; scene.add(boostPool); let boostVis = 0; let sparkAcc = 0;
  // visual-only boost (David: effects only, no pickups / economy): a Rare+ answer's speed burst scaled by Cash Boost (turbo),
  // eased in and out; it never touches the ride's speed, the coin phase or its line-up. cashGlow: Cash Boost level glow.
  let fxB = 0; let fxBK = 0; let fxBAge = 0; let fxBMs = 0; let cashGlow = 0; let multVis = 0;
  const NITRO_OFF = new Set<string>(['walk', 'skate', 'kick', 'longboard', 'bike', 'roadbike']); // no engine, no exhaust
  const flameTex = flameTexture();
  // nitro exhaust: two tail-pipe flames (outer blue-pink, inner white-hot), crossed quads, ONE instanced draw call
  const flameGeo = mergeGeometries([new THREE.PlaneGeometry(1, 1), new THREE.PlaneGeometry(1, 1).rotateY(Math.PI / 2)]); flameGeo.rotateX(-Math.PI / 2); flameGeo.translate(0, 0, 0.5);
  const nitro = new THREE.InstancedMesh(flameGeo, new THREE.MeshBasicMaterial({ map: flameTex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, side: THREE.DoubleSide }), 4);
  nitro.frustumCulled = false; nitro.instanceMatrix.setUsage(THREE.DynamicDrawUsage); nitro.visible = false; scene.add(nitro);
  { const nc = new THREE.Color(); [[0.6, 1.5, 3.2], [0.6, 1.5, 3.2], [3.0, 2.8, 2.6], [3.0, 2.8, 2.6]].forEach(([r, g, b], i) => nitro.setColorAt(i, nc.setRGB(r, g, b))); }
  const nitroM = new THREE.Matrix4(), nitroP = new THREE.Vector3(), nitroS = new THREE.Vector3(), nitroQ = new THREE.Quaternion();
  // gold glow while any multiplier (Boost burst, Rush, Cash Boost) is on: a gold halo around the ride and a gold pool on the road
  const multAura = new THREE.Sprite(additive(new THREE.Color(2.4, 1.6, 0.35), glowTex, 0)); multAura.visible = false; scene.add(multAura);
  const multPool = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: glowTex, color: new THREE.Color(2.2, 1.4, 0.3), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
  multPool.visible = false; scene.add(multPool);
  // headlights you can see: a warm beam pool on the road ahead of every wheeled ground ride (one additive quad)
  const headPool = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: glowTex, color: new THREE.Color(1.5, 1.3, 1.0), transparent: true, opacity: 0.3, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
  headPool.visible = false; scene.add(headPool);

  // ---- ambient life: street lamps, sky clouds (no traffic: David, Nov 25 4:35 PM "get rid of traffic")
  const ambient = new THREE.Group(); scene.add(ambient);
  const lamps: THREE.Group[] = [];
  for (let i = 0; i < 10; i++) {
    const g = new THREE.Group(); const side = i % 2 ? 1 : -1;
    const head = new THREE.Sprite(additive(new THREE.Color(2.4, 1.6, 0.9))); head.position.set(side * 6.2, 5.2, 0); head.scale.set(1.3, 1.3, 1); g.add(head);
    const pool = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 6), new THREE.MeshBasicMaterial({ map: glowTex, color: new THREE.Color(0.55, 0.38, 0.22), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
    pool.rotation.x = -Math.PI / 2; pool.position.set(side * 4.6, 0.015, 0); g.add(pool);
    g.userData.z = -i * 13; ambient.add(g); lamps.push(g);
  }
  const skyClouds: THREE.Sprite[] = [];
  const skyGroup = new THREE.Group(); scene.add(skyGroup);
  for (let i = 0; i < 7; i++) { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: cloudTex, color: new THREE.Color(0.75, 0.55, 0.95), transparent: true, depthWrite: false, opacity: 0, fog: false })); s.userData.z = -i * 25; s.userData.x = (i % 2 ? -1 : 1) * (14 + Math.random() * 40); s.userData.y = (Math.random() - 0.5) * 16; s.userData.s = 18 + Math.random() * 18; skyGroup.add(s); skyClouds.push(s); }
  skyGroup.visible = false;
  // contrails / exhaust trails for aircraft and rockets.
  // Unit quad in XY, origin on the y=0 edge, extending down local -Y. A +X quarter-turn maps that onto model -Z (aft of the nozzles). +Z is the nose in the files.
  const trailGeo = new THREE.PlaneGeometry(1, 1).translate(0, -0.5, 0);
  const trails: THREE.Mesh[] = [];

  // ---- vehicle state
  let def: VehicleDef = VEHICLES.walk; let mode: RideId = 'walk'; let vehicle: THREE.Object3D | null = null; let mixer: THREE.AnimationMixer | null = null;
  let spinners: { o: THREE.Object3D; axis: 'x' | 'y' | 'z'; rate: number; wheel: boolean }[] = [];
  // flying polish (3D upgrade): rotor / propeller blur discs that fade in with the spin rate, and a rotor speed that
  // follows the load (climb, lane-change bank, boost) with inertia instead of a fixed rate
  let rotorRpm = 1, rotorRate = 0; const rotorDiscs: THREE.Mesh[] = [];
  const discGeo = new THREE.CircleGeometry(1, 48);
  const discMat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { k: { value: 0 } },
    vertexShader: 'varying vec2 vP; void main(){ vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'uniform float k; varying vec2 vP; void main(){ float r = length(vP); float a = (0.1 + 0.24 * smoothstep(0.55, 0.97, r) + 0.05 * sin(r * 38.0)) * (1.0 - smoothstep(0.95, 1.0, r)) * smoothstep(0.06, 0.18, r); gl_FragColor = vec4(0.06, 0.065, 0.075, a * k); }' });
  function rotorDisc(o: THREE.Object3D, axis: 'x' | 'y' | 'z') {
    o.updateWorldMatrix(true, true); const inv = o.matrixWorld.clone().invert(); const bb = new THREE.Box3(), tb = new THREE.Box3(), M = new THREE.Matrix4();
    o.traverse((n: any) => { if (!n.isMesh) return; if (!n.geometry.boundingBox) n.geometry.computeBoundingBox(); tb.copy(n.geometry.boundingBox).applyMatrix4(M.multiplyMatrices(inv, n.matrixWorld)); bb.union(tb); });
    if (bb.isEmpty()) return null;
    const ax = axis === 'x' ? 0 : axis === 'y' ? 1 : 2; const lim = (i: number) => Math.max(Math.abs(bb.min.getComponent(i)), Math.abs(bb.max.getComponent(i)));
    const r = Math.max(...[0, 1, 2].filter((i) => i !== ax).map(lim)); if (!(r > 0.05)) return null;
    const d = new THREE.Mesh(discGeo, discMat); d.name = 'rotor_blur'; d.scale.setScalar(r * 1.02); d.renderOrder = 3; d.castShadow = false;
    if (axis === 'y') d.rotation.x = -Math.PI / 2; else if (axis === 'x') d.rotation.y = Math.PI / 2;
    d.position.setComponent(ax, (bb.min.getComponent(ax) + bb.max.getComponent(ax)) / 2); o.add(d); return d;
  }
  let steerNodes: THREE.Object3D[] = []; let steeringWheel: THREE.Object3D | null = null; let pedals: THREE.Object3D[] = []; let cranks: THREE.Object3D | null = null;
  let hidden: THREE.Object3D[] = []; let tilt: THREE.Group | null = null; let body: THREE.Object3D | null = null;
  // t1076u RR RUNNER: the road as a 3-lane endless runner. The runner module (src/runner/rrRunner.ts) owns the round; the scene
  // only draws the ride at the runner's lane / jump height / slide crouch, freezes for the price question, and calls the
  // runner's per-frame tick (after travel, before the draw) so its road-space items sit on this frame's path.
  // v2 polish (City Run look): on an obstacle hit the runner flashes dark red and the chase camera shakes briefly; decayed per frame
  let runHitT = 0, runShake = 0, runShakeOff = 0; const runHitMats = new Map<THREE.MeshStandardMaterial, [number, number]>();
  const RUN_HIT_S = 0.34, RUN_SHAKE_S = 0.3;
  const runHitMatsRestore = () => { for (const [m, [h, i]] of runHitMats) { m.emissive.setHex(h); m.emissiveIntensity = i; } runHitMats.clear(); };
  let runOn = false, runX = 0, runY = 0, runCrouch = 0, runSlide = 0, runLean = 0, runPitch = 0, runFrozen = false, runManual = false, runStepping = false, runExpo = 1.12; const runRim = new THREE.DirectionalLight('#dfe9ff', 0); const runFill = new THREE.HemisphereLight('#b9c6e6', '#2b2622', 0) /* stage 3: neutral fill, no purple cast */; let runTick: ((dt: number) => void) | null = null; const runLayer = new THREE.Group(); runLayer.name = 'runner';
  const glows: THREE.Sprite[] = []; const flames: THREE.Sprite[] = [];
  let paintColor = new THREE.Color(0x5b16c9); let gold = false; let goldLevel = 0;
  let view: RoadView = 'chase'; let power = 0; let cruiseRef = 0; let speed = 0; let targetSpeed = 0; let boost = 0; let t = 0; let rushT = 1, rush = 1; let dbMul = 1; /* boost coin: the drive's extra speed (eased) */
  let zoom = 1; let carYaw = 0; let alt = 0; let camH = 0;
  let vehicleToken = 0;
  let dim = { w: 1, h: 1, len: 1 };
  // rider / runner
  let carClipL: THREE.Plane | null = null; const carClipW = new THREE.Plane(); /* enclosed cars: the driver is cut off below the car's floor (no shoes under the body) */
  let rider: THREE.Object3D | null = null; let rig: Rig | null = null; let riderKind: 'walk' | 'stand' | 'sit' | null = null;
  const bones: Record<string, THREE.Object3D> = {};
  let crankArm: THREE.Object3D | null = null;
  const LEG_SLOW = 0.2; /* leg cycle rate on foot, bike and road bike: one-fifth of before */
  let runPhase = 0; let runCycleM = 2.6; let runLift: number[] = []; const GAITS = [0.55, 1]; let gaitCycle = [1.4, 2.6]; let gaitLift: number[][] = [[], []]; let gaitK = 1; let gaitWarp: number[][] = [[], []]; let runDist = 0; let runWarp: number[] = []; let crank = 0; let slip = 0;
  const QA_ON = !!(globalThis as any).__roadQA || !!(globalThis as any).__roadDebugRig;
  const tmpQ = new THREE.Quaternion(); const tmpE = new THREE.Euler(); const tmpV = new THREE.Vector3();

  /** Gold finish, one clear step per level: 1 gold wheels/trim (or a light gold tint on rides without wheels), then the
   * body turns more gold each level, and level 5 is solid gold with a warm glow. */
  const GOLD_C = new THREE.Color(0xffc23a); const MAX_GOLD = 5;
  let gp: GoldPlan = goldPlan(0, false); const rimGoldU = { value: 0 };
  const hasTrim = (obj: THREE.Object3D) => { let f = false; obj.traverse((n: any) => { if (n.isMesh) for (const m of (Array.isArray(n.material) ? n.material : [n.material])) if (GOLD_TRIM_RE.test(m?.name ?? '')) f = true; }); return f; };
  // the visible gold glow (any ride, the runner too): a pulsing gold aura behind the ride, a gold light pool on the road
  // under it, a warm gold light on it, and orbiting sparkles from level 3; all scaled to the ride's size
  const goldG = new THREE.Group(); goldG.visible = false;
  const goldAura = new THREE.Sprite(additive(new THREE.Color(1.6, 1.05, 0.25), glowTex, 0.5)); goldG.add(goldAura);
  const goldPool = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: glowTex, color: new THREE.Color(1.3, 0.85, 0.2), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false })); goldG.add(goldPool);
  const sparkles: THREE.Sprite[] = []; for (let i = 0; i < 14; i++) { const sp = new THREE.Sprite(additive(new THREE.Color(2.2, 1.7, 0.7))); sp.userData.a = (i / 14) * Math.PI * 2; sp.userData.h = (i * 0.618) % 1; goldG.add(sp); sparkles.push(sp); }
  const goldLight = new THREE.PointLight(0xffc04a, 0, 8, 1.6); goldLight.layers.enableAll(); goldG.add(goldLight);

  // collectible gold coins for the post-answer driving phase (procedural / own art): a minted coin with a raised,
  // reeded-look rim and an embossed $ face (bump-mapped, metal reflecting the night-city HDRI), a soft glow, a light
  // pool on the road under it and a star glint. Bodies are instanced (2 draw calls for every coin + the flyers).
  const coinGroup = new THREE.Group(); scene.add(coinGroup);
  const COIN_FLY = 8, COIN_INST = COIN_POOL + COIN_FLY;
  const coinRimGeo = (() => {
    const pts = [[0.39, -0.052], [0.415, -0.08], [0.515, -0.08], [0.552, -0.05], [0.558, 0], [0.552, 0.05], [0.515, 0.08], [0.415, 0.08], [0.39, 0.052]].map(([x, y]) => new THREE.Vector2(x, y));
    const g = new THREE.LatheGeometry(pts, 40); g.rotateX(Math.PI / 2); return g;
  })();
  const coinFaceGeo = mergeGeometries([new THREE.CircleGeometry(0.405, 40).translate(0, 0, 0.053), new THREE.CircleGeometry(0.405, 40).rotateY(Math.PI).translate(0, 0, -0.053)]);
  const coinTex = coinFaceTexture();
  const coinRimMat = new THREE.MeshStandardMaterial({ color: 0xffd552, metalness: 1, roughness: 0.2, emissive: new THREE.Color(0xffa812), emissiveIntensity: 1.35, envMapIntensity: 1.9 });
  const coinFaceMat = new THREE.MeshStandardMaterial({ color: 0xffffff, map: coinTex, bumpMap: coinTex, bumpScale: 3, metalness: 1, roughness: 0.32, emissive: new THREE.Color(0xffffff), emissiveMap: coinTex, emissiveIntensity: 0.6, envMapIntensity: 1.5 });
  const coinRims = new THREE.InstancedMesh(coinRimGeo, coinRimMat, COIN_INST), coinFaces = new THREE.InstancedMesh(coinFaceGeo, coinFaceMat, COIN_INST);
  const coinPools = new THREE.InstancedMesh(new THREE.PlaneGeometry(1.9, 1.9).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: glowTex, color: new THREE.Color(1.25, 0.82, 0.18), transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }), COIN_POOL);
  // fake contact shadow under each coin (blob, one draw call), drawn before the additive light pool
  const coinShadows = new THREE.InstancedMesh(new THREE.PlaneGeometry(1.1, 1.1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, opacity: 0.5, depthWrite: false, toneMapped: false }), COIN_POOL);
  coinShadows.renderOrder = 1; coinPools.renderOrder = 2;
  const ZERO_M = new THREE.Matrix4().makeScale(0, 0, 0);
  for (const im of [coinRims, coinFaces, coinPools, coinShadows]) { im.frustumCulled = false; im.instanceMatrix.setUsage(THREE.DynamicDrawUsage); for (let i = 0; i < im.count; i++) im.setMatrixAt(i, ZERO_M); coinGroup.add(im); }
  const starTex = starTexture();
  type CoinVis = { root: THREE.Group; idx: number; glow: THREE.Sprite; glint: THREE.Sprite; spot: CoinSpot | null; mark?: boolean };
  const coinPool: CoinVis[] = [];
  for (let i = 0; i < COIN_POOL; i++) {
    const root = new THREE.Group(); root.visible = false;
    const glow = new THREE.Sprite(additive(new THREE.Color(2.5, 1.75, 0.4), glowTex, 0.7)); glow.scale.set(1.8, 1.8, 1); root.add(glow);
    const glint = new THREE.Sprite(additive(new THREE.Color(2.6, 2.3, 1.6), starTex, 0)); glint.position.set(0.32, 0.3, 0.12); root.add(glint);
    coinGroup.add(root); coinPool.push({ root, idx: i, glow, glint, spot: null });
  }
  // the BOOST coin (David, Nov 28 8:52 PM): one special coin in about 1 drive in 10: bigger, pulsing electric blue with a cycling rainbow rim
  // and a lightning bolt. Procedural (no art, no fireworks): a disc, a hue-cycling rim, a bolt, a blue glow and (ground) a blue road light.
  const boostCoin = new THREE.Group(); boostCoin.visible = false; coinGroup.add(boostCoin);
  const bcDisc = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 0.1, 40).rotateX(Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x1b6bff, metalness: 0.7, roughness: 0.22, emissive: new THREE.Color(0x1d7bff), emissiveIntensity: 1.5, envMapIntensity: 1.4 }));
  const bcRim = new THREE.Mesh(new THREE.TorusGeometry(0.53, 0.07, 12, 48), new THREE.MeshBasicMaterial({ color: 0x66e6ff, toneMapped: false }));
  const bcBolt = (() => { const sh = new THREE.Shape(); [[0.1, 0.46], [-0.24, -0.02], [-0.04, -0.02], [-0.14, -0.46], [0.26, 0.06], [0.05, 0.06], [0.22, 0.46]].forEach(([x, y], i) => (i ? sh.lineTo(x, y) : sh.moveTo(x, y))); sh.closePath();
    const g = new THREE.ExtrudeGeometry(sh, { depth: 0.07, bevelEnabled: false }); g.translate(0, 0, -0.035); return new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: new THREE.Color(2.4, 2.3, 1.5), toneMapped: false })); })();
  bcBolt.position.z = 0.07; const bcBolt2 = bcBolt.clone(); bcBolt2.position.z = -0.07; bcBolt2.scale.x = -1;
  const bcGlow = new THREE.Sprite(additive(new THREE.Color(0.5, 1.2, 3.0), glowTex, 0.85)); bcGlow.scale.set(3.4, 3.4, 1);
  boostCoin.add(bcDisc, bcRim, bcBolt, bcBolt2, bcGlow);
  const bcPool = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 3.4).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: glowTex, color: new THREE.Color(0.3, 0.8, 2.2), transparent: true, opacity: 0.6, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false })); bcPool.visible = false; coinGroup.add(bcPool);
  // collect FX: the coin flies into the ride (arc, spin-up, shrink), a gold flash + expanding ring where it was taken,
  // and a shower of gold sparks (one Points draw call shared with the boost sparks)
  const flyers: { on: boolean; k: number; from: THREE.Vector3; spin: number }[] = Array.from({ length: COIN_FLY }, () => ({ on: false, k: 0, from: new THREE.Vector3(), spin: 0 }));
  const ringTex = ringTexture();
  // kind 0 flash, 1 ring (shockwave), 2 small gold glint — no expanding 4-point star (reads as a firework)
  const BURST_MAX = [0.3, 0.5, 0.28];
  const burstPool: { s: THREE.Sprite; life: number; kind: number }[] = [];
  for (let i = 0; i < 24; i++) {
    const kind = i % 3;
    const s = new THREE.Sprite(additive(kind === 1 ? new THREE.Color(3.0, 2.2, 0.7) : kind === 2 ? new THREE.Color(2.8, 2.2, 1.0) : new THREE.Color(3.0, 2.2, 0.5), kind === 1 ? ringTex : glowTex, 0)); s.visible = false; coinGroup.add(s); burstPool.push({ s, life: 0, kind });
  }
  const SPARKS = 260; const sparkPos = new Float32Array(SPARKS * 3), sparkCol = new Float32Array(SPARKS * 3), sparkVel = new Float32Array(SPARKS * 3), sparkLife = new Float32Array(SPARKS), sparkMax = new Float32Array(SPARKS), sparkTint = new Float32Array(SPARKS * 3);
  const sparkGeo = new THREE.BufferGeometry(); sparkGeo.setAttribute('position', new THREE.BufferAttribute(sparkPos, 3).setUsage(THREE.DynamicDrawUsage)); sparkGeo.setAttribute('color', new THREE.BufferAttribute(sparkCol, 3).setUsage(THREE.DynamicDrawUsage));
  const sparks = new THREE.Points(sparkGeo, new THREE.PointsMaterial({ size: 0.22, map: glowTex, vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, sizeAttenuation: true }));
  sparks.frustumCulled = false; scene.add(sparks); let sparkNext = 0; let sparkLive = 0;
  function spark(x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number, r: number, g: number, b: number) {
    const i = sparkNext; sparkNext = (sparkNext + 1) % SPARKS;
    sparkPos.set([x, y, z], i * 3); sparkVel.set([vx, vy, vz], i * 3); sparkTint.set([r, g, b], i * 3); sparkLife[i] = life; sparkMax[i] = life; sparkLive = 1.5;
  }
  let fxQ = lowTier ? 0.5 : 1; let fxQ0 = fxQ; // 1 full effects, 0.5 reduced (low-end tier or the frame rate can't hold even at 1x resolution)
  let coinPunch = 0; let lastDist = 0;
  // LOW-ALTITUDE FLIGHT (David, Nov 28 7:08 PM): aircraft hold a height above the ground under them (flyAgl, eased by the
  // shared altitude hold in coins.ts), follow the terrain / fly over the neon gantries, and climb / skim with the controls
  const RUN_AIR_LAT = 1; /* t1171u: camera stays cleanly with flying vehicles */
  let aglSm = -1, climbC = 0, flyAgl: number = AIR_AGL.def, flyV = 0, floorSm = 0, aglNow: number = AIR_AGL.def, flyY: number = AIR_AGL.def, camAlt = -1, flyBase: number = AIR_AGL.def, gantryW = 30;
  const lowAir = () => !!def.air && view !== 'garage' && worldOn && !groundWorld;
  /** the floor (m) an aircraft holding `h` m AGL must clear at road-space (x, z): the terrain, or a gantry's beam unless it fits under */
  const floorFor = (x: number, z: number, h: number) => {
    const g = world.groundAt(x, z); if (h + dim.h <= world.GANTRY.under - 0.5) return g;
    const k = world.gantryK(z, gantryW, 230); return k > 0 ? Math.max(g, k * (world.GANTRY.top + 0.9)) : g;
  };
  // rotor wash / jet wake: a small pool of soft dust puffs on the ground under a low aircraft (off on the Low tier)
  const DUST = 28; const dust: { s: THREE.Sprite; on: boolean; life: number; age: number; vx: number; vz: number; g: number }[] = [];
  let dustAcc = 0;
  for (let i = 0; i < DUST; i++) { const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: cloudTex, color: new THREE.Color(0.62, 0.55, 0.62), transparent: true, depthWrite: false, opacity: 0 })); sp.visible = false; scene.add(sp); dust.push({ s: sp, on: false, life: 1, age: 0, vx: 0, vz: 0, g: 0 }); }
  const footDust = createDustPool(scene, 64, 'foot-dust'); let footDustAcc = 0;
  function updateDust(dt: number) {
    const live = lowAir() && !!vehicle && !lowTier && fxQ > 0.5 && !coinReduced && view !== 'menu' && dt > 0;
    const heli = mode === 'heli', reach = heli ? 14 : 9; // rotor wash reaches ~45 ft; a jet / rocket wake ~30 ft
    if (live && aglNow < reach && routeV > 1) {
      const sx = root.position.x + (coinPhase || runOn ? coinSteerX : 0), k = 1 - aglNow / reach;
      dustAcc += dt * (heli ? 34 : 20) * k;
      while (dustAcc >= 1) { dustAcc -= 1; const d = dust.find((q) => !q.on); if (!d) { dustAcc = 0; break; }
        const a = Math.random() * Math.PI * 2, r = heli ? Math.max(1.2, dim.w * 0.35) : Math.max(0.6, dim.w * 0.18), out = heli ? 5 + Math.random() * 6 : 1.5 + Math.random() * 2;
        const z0 = heli ? Math.sin(a) * r : dim.len * (0.3 + Math.random() * 0.4); const x0 = sx + (heli ? Math.cos(a) * r : (Math.random() - 0.5) * dim.w * 0.4);
        d.on = true; d.age = 0; d.life = 0.55 + Math.random() * 0.4; d.vx = Math.cos(a) * out; d.vz = routeV * 0.92 + (heli ? Math.sin(a) * out : 0); /* left on the ground: streams back at the real ground speed */
        d.g = world.groundAt(x0, z0) + 0.4; d.s.position.set(x0, d.g, z0); d.s.visible = true; (d.s.material as THREE.SpriteMaterial).opacity = 0; d.s.userData.k = k * (heli ? 0.42 : 0.26); }
    } else dustAcc = 0;
    for (const d of dust) { if (!d.on) continue; d.age += dt; const u = d.age / d.life; if (u >= 1 || !live) { d.on = false; d.s.visible = false; continue; }
      d.s.position.x += d.vx * dt; d.s.position.z += d.vz * dt; d.s.position.y = d.g + u * 1.2; const sc = (mode === 'heli' ? 2.2 : 1.4) + u * (mode === 'heli' ? 5 : 3);
      d.s.scale.set(sc * 1.6, sc, 1); (d.s.material as THREE.SpriteMaterial).opacity = d.s.userData.k * Math.sin(Math.PI * u); }
  }
  let coinPhase: CoinPhaseState | null = null; let coinSteer = 0; let coinSteerX = 0; let coinPaused = false; let coinReduced = false; let steerVis = 0;
  let onCoinCollect: ((cash: number, n: number) => void) | null = null; let onCoinEnd: ((passed: number, got: number) => void) | null = null; let coinRand: (() => number) | null = null;
  const coinM = new THREE.Matrix4(), coinQ = new THREE.Quaternion(), coinS = new THREE.Vector3(), coinP = new THREE.Vector3(), coinE = new THREE.Euler();
  function setCoinBody(i: number, p: THREE.Vector3, rotY: number, s: number) {
    if (s <= 0) { coinRims.setMatrixAt(i, ZERO_M); coinFaces.setMatrixAt(i, ZERO_M); }
    else { coinQ.setFromEuler(coinE.set(0, rotY, 0)); coinM.compose(p, coinQ, coinS.setScalar(s)); coinRims.setMatrixAt(i, coinM); coinFaces.setMatrixAt(i, coinM); }
    coinRims.instanceMatrix.needsUpdate = true; coinFaces.instanceMatrix.needsUpdate = true;
  }
  function hideCoin(c: CoinVis) { if (c.spot?.boost) { boostCoin.visible = false; bcPool.visible = false; } c.root.visible = false; c.spot = null; setCoinBody(c.idx, coinP, 0, 0); coinPools.setMatrixAt(c.idx, ZERO_M); coinShadows.setMatrixAt(c.idx, ZERO_M); coinPools.instanceMatrix.needsUpdate = true; coinShadows.instanceMatrix.needsUpdate = true; }
  function hideCoins() { boostCoin.visible = false; bcPool.visible = false; for (const c of coinPool) hideCoin(c); for (let i = 0; i < COIN_FLY; i++) { flyers[i].on = false; setCoinBody(COIN_POOL + i, coinP, 0, 0); } }
  function placeSpot(spot: CoinSpot, travel: number) {
    let vis: CoinVis | undefined, free: CoinVis | undefined, free2: CoinVis | undefined;
    for (let i = 0; i < coinPool.length; i++) { const c = coinPool[i]; if (c.spot) { if (c.spot.id === spot.id) { vis = c; break; } } else if (!free && !c.root.visible) free = c; else if (!free2) free2 = c; }
    if (!vis) vis = free ?? free2;
    if (!vis) return;
    vis.spot = spot; vis.mark = true;
    const z = -(spot.travel - travel);
    // in the air the coin sits exactly on the ride's flight plane (its centre line, no bob); on the ground at a reachable height for this ride
    const hover = groundWorld ? Math.min(0.85, Math.max(0.55, dim.h * 0.55)) + (coinReduced ? 0 : 0.08 * Math.sin(t * 3.2 + spot.id)) : dim.h * 0.5;
    // low flight: the coin floats at its band above the floor under it (terrain / gantry), not at the ride's height
    const cy = !groundWorld && spot.y != null && worldOn ? floorFor(spot.x, z, spot.y) + spot.y : groundWorld ? 0.2 : alt;
    onPath(-z, spot.x, cy + hover); vis.root.position.set(pp.x, pp.y, pp.z); const by = pp.y - cy - hover;
    const rotY = coinReduced ? 0.4 : t * 3.2 + spot.id;
    // coins grow in from the horizon (coinDrawScale): at speed they start earlier and stay large enough to read ~1.2 s out
    const s = coinDrawScale(-z, Math.max(0, simV), !groundWorld);
    setCoinBody(vis.idx, vis.root.position, rotY, s);
    vis.glow.scale.setScalar((coinReduced ? 1.3 : 1.55 + 0.2 * Math.sin(t * 5 + spot.id)) * s);
    const gl = coinReduced ? 0 : Math.pow(Math.max(0, Math.sin(t * 2.1 + spot.id * 1.7)), 30); (vis.glint.material as THREE.SpriteMaterial).opacity = gl; vis.glint.scale.setScalar(0.25 + 0.75 * gl); vis.glint.visible = gl > 0.01;
    if (groundWorld) { coinQ.setFromAxisAngle(UP_Y, -pathHeading(world.path.tab, pathD, -z)); coinM.compose(coinP.set(vis.root.position.x, 0.04 + by, vis.root.position.z), coinQ, coinS.set(s, 1, s)); coinShadows.setMatrixAt(vis.idx, coinM); coinM.compose(coinP.set(vis.root.position.x, 0.05 + by, vis.root.position.z), coinQ.identity(), coinS.set(s, 1, s)); coinPools.setMatrixAt(vis.idx, coinM); coinQ.identity(); } else { coinPools.setMatrixAt(vis.idx, ZERO_M); coinShadows.setMatrixAt(vis.idx, ZERO_M); }
    coinPools.instanceMatrix.needsUpdate = true; coinShadows.instanceMatrix.needsUpdate = true;
    vis.glow.visible = true; vis.root.visible = true;
    if (spot.boost) { // the boost coin replaces this slot's gold body: bigger, pulsing, blue with a rainbow rim
      setCoinBody(vis.idx, coinP, 0, 0); coinPools.setMatrixAt(vis.idx, ZERO_M); coinShadows.setMatrixAt(vis.idx, ZERO_M); vis.glow.visible = false; vis.glint.visible = false;
      const pulse = coinReduced ? 1 : 1 + 0.12 * Math.sin(t * 6.5), k = s * 1.9 * pulse; boostCoin.visible = true; boostCoin.position.copy(vis.root.position); boostCoin.rotation.y = coinReduced ? 0.4 : Math.sin(t * 2.2) * 0.75; // swings toward the camera so the bolt always reads (a spinning disc goes edge-on) boostCoin.scale.setScalar(k);
      (bcRim.material as THREE.MeshBasicMaterial).color.setHSL(coinReduced ? 0.56 : (t * 0.45) % 1, 1, 0.58); (bcDisc.material as THREE.MeshStandardMaterial).emissiveIntensity = coinReduced ? 1.5 : 1.2 + 0.7 * (0.5 + 0.5 * Math.sin(t * 6.5));
      bcGlow.scale.setScalar(3.4 * (coinReduced ? 1 : 0.92 + 0.12 * Math.sin(t * 6.5 + 1)));
      bcPool.visible = groundWorld; if (groundWorld) { bcPool.position.set(vis.root.position.x, 0.06 + by, vis.root.position.z); bcPool.scale.setScalar(s * 1.6); }
    }
  }
  function burstAt(x: number, y: number, z: number) {
    if (coinReduced) return;
    const got = [false, false, false];
    for (const b of burstPool) {
      if (b.life > 0 || got[b.kind]) continue;
      got[b.kind] = true; b.life = BURST_MAX[b.kind]; b.s.visible = true; b.s.position.set(x, y, z);
      b.s.scale.setScalar(b.kind === 1 ? 0.5 : b.kind === 2 ? 0.45 : 0.9); (b.s.material as THREE.SpriteMaterial).opacity = 1; (b.s.material as THREE.SpriteMaterial).rotation = 0;
      if (got[0] && got[1] && got[2]) break;
    }
    // pooled sparks (none on the low tier): a tight gold glint and a flat ring of embers — not an upward firework fan
    if (fxQ > 0.5) {
      for (let i = 0; i < 8; i++) { const a = Math.random() * Math.PI * 2, u = Math.random(); spark(x, y, z, Math.cos(a) * (0.6 + u * 1.8), 0.4 + Math.random() * 1.4, Math.sin(a) * (0.6 + u * 1.8), 0.35 + Math.random() * 0.25, 3.0, 2.0 + Math.random() * 0.5, 0.4 + Math.random() * 0.4); }
      for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2; spark(x, y, z, Math.cos(a) * 3.2, 0.2 + Math.random() * 0.5, Math.sin(a) * 3.2, 0.35 + Math.random() * 0.15, 3.0, 1.7, 0.3); }
    }
  }
  function launchFlyer(from: THREE.Vector3, spin: number) {
    if (coinReduced) return; const f = flyers.find((q) => !q.on); if (!f) return;
    f.on = true; f.k = 0; f.from.copy(from); f.spin = spin;
  }
  // coin draw distance / size: coinDrawScale in placeSpot (appear 2.4 s out at speed, readable by 1.2 s)
  function syncCoinVisuals(travel: number) {
    // allocation-free: placeSpot marks the slots it fills this frame, the rest are hidden
    for (let i = 0; i < coinPool.length; i++) coinPool[i].mark = false;
    if (coinPhase) for (const spot of coinPhase.coins) placeSpot(spot, travel);
    for (let i = 0; i < coinPool.length; i++) { const c = coinPool[i]; if (c.spot && !c.mark) hideCoin(c); }
  }
  function updateBursts(dt: number) {
    for (const b of burstPool) {
      if (b.life <= 0) { b.s.visible = false; continue; }
      b.life -= dt; const max = BURST_MAX[b.kind]; const k = Math.max(0, b.life / max);
      b.s.position.z += lastDist; // taken coins stay where they were on the road
      b.s.scale.setScalar(b.kind === 1 ? 0.5 + (1 - k) * 4.2 : b.kind === 2 ? 0.45 + k * 0.15 : 0.9 + (1 - k) * 1.8); (b.s.material as THREE.SpriteMaterial).opacity = (b.kind === 1 ? k * k : b.kind === 2 ? Math.min(1, k * 1.8) : k)
        // fade out once the taken coin's spot slides behind the ride toward the camera (no screen-filling star), and
        // a little softer under the bloom so the burst glows instead of washing the frame out
        * Math.max(0, Math.min(1, 1 - (b.s.position.z - 1) / 3)) * (post && postWanted() ? 0.65 : 1);
      if (b.life <= 0) b.s.visible = false;
    }
    // flyers: arc up and into the ride, spinning faster, shrinking as they are absorbed
    const tx = root.position.x + (coinPhase || runOn ? coinSteerX : 0), ty = groundWorld ? Math.max(0.8, dim.h * 0.7) : alt + dim.h * 0.5, tz = 0;
    flyers.forEach((f, i) => {
      if (!f.on) return; f.k += dt / 0.42; f.from.z += lastDist;
      if (f.k >= 1) { f.on = false; setCoinBody(COIN_POOL + i, coinP, 0, 0); const n = fxQ > 0.5 ? 10 : 0; for (let j = 0; j < n; j++) { const a = Math.random() * Math.PI * 2; spark(tx, ty, tz, Math.cos(a) * 2.2, 1 + Math.random() * 2, Math.sin(a) * 2.2, 0.35, 2.8, 2.2, 0.8); } return; }
      const e = f.k * f.k; coinP.set(f.from.x + (tx - f.from.x) * e, f.from.y + (ty - f.from.y) * e + Math.sin(Math.PI * f.k) * 0.9, f.from.z + (tz - f.from.z) * e);
      setCoinBody(COIN_POOL + i, coinP, f.spin + f.k * 22, (1 + 0.3 * Math.sin(Math.PI * f.k)) * (1 - 0.75 * f.k));
    });
    // sparks: ballistic with drag + gravity, carried back with the road, fading
    if (sparkLive > 0) {
      sparkLive -= dt; const drag = Math.exp(-dt * 1.8);
      for (let i = 0; i < SPARKS; i++) {
        const o = i * 3; if (sparkLife[i] <= 0) { if (sparkCol[o] !== 0) { sparkCol[o] = sparkCol[o + 1] = sparkCol[o + 2] = 0; } continue; }
        sparkLife[i] -= dt; if (sparkPos[o + 2] > 2.5) sparkLife[i] = 0; /* gone just behind the ride, before they reach the camera */ const k = Math.max(0, sparkLife[i] / sparkMax[i]);
        sparkVel[o] *= drag; sparkVel[o + 2] *= drag; sparkVel[o + 1] = sparkVel[o + 1] * drag - 9 * dt;
        sparkPos[o] += sparkVel[o] * dt; sparkPos[o + 1] = Math.max((groundWorld ? 0.05 : -1e4), sparkPos[o + 1] + sparkVel[o + 1] * dt); sparkPos[o + 2] += sparkVel[o + 2] * dt + lastDist;
        sparkCol[o] = sparkTint[o] * k; sparkCol[o + 1] = sparkTint[o + 1] * k; sparkCol[o + 2] = sparkTint[o + 2] * k;
      }
      sparkGeo.attributes.position.needsUpdate = true; sparkGeo.attributes.color.needsUpdate = true; sparks.visible = true;
    } else sparks.visible = false;
  }

  /** (Nov 28) a finish pass on the CC0 ride models before paint: glass becomes cheap tinted reflective glass (no
   * transmission: three.js would otherwise render the whole scene a second time every frame for it), lenses go clear,
   * tyres matte rubber, chrome / machined rims / discs mirror-bright under the night HDRI, and every head / tail / indicator
   * / nav lamp is lit (warm white heads matching the headlight beam pool, red tails, amber indicators, blinking strobes). */
  let blinkers: { m: any; k: number; ph: number }[] = [];
  function finishVehicle(obj: THREE.Object3D) {
    const done = new Map<THREE.Material, THREE.Material>(); blinkers = [];
    const fix = (m0: any): any => {
      if (!m0 || m0.userData?.fin) return m0; const hit = done.get(m0); if (hit) return hit;
      const nm: string = m0.name ?? ''; const c = m0.clone(); ownedMats.add(c); c.userData = { ...m0.userData, fin: true };
      const lamp = !m0.emissive || /screen|display|instrument/i.test(nm) ? null : LAMP_NAV_RE.test(nm) ? 'nav' : /thruster_glow/.test(nm) ? 'glow' : LAMP_TAIL_RE.test(nm) ? 'tail' : /amber/i.test(nm) ? 'amber' : LAMP_HEAD_RE.test(nm) ? 'head' : null;
      if (c.transmission) { c.transmission = 0; c.thickness = 0; c.transparent = true; c.depthWrite = false; c.opacity = Math.min(c.opacity ?? 1, 0.45); }
      if (lamp) {
        c.userData.lit = true; c.userData.lamp = lamp; c.toneMapped = false;
        if (lamp === 'tail') { c.emissive.set(0xff1a2c); c.emissiveIntensity = Math.max(c.emissiveIntensity ?? 1, 2.6); }
        else if (lamp === 'head') { c.emissive.set(0xfff1d6); c.emissiveIntensity = Math.max(c.emissiveIntensity ?? 1, 3); }
        else if (lamp === 'amber') { c.emissive.set(0xff9a1a); c.emissiveIntensity = Math.max(c.emissiveIntensity ?? 1, 1.2); }
        else { if (c.emissive.getHex() === 0) c.emissive.set(/red/i.test(nm) ? 0xff2020 : /green/i.test(nm) ? 0x20ff60 : 0xffffff); c.emissiveIntensity = Math.max(c.emissiveIntensity ?? 1, lamp === 'glow' ? 2.5 : 4);
          if (/strobe|beacon/i.test(nm)) blinkers.push({ m: c, k: c.emissiveIntensity, ph: /beacon/i.test(nm) ? 0.5 : 0 }); }
        if (c.transparent && c.opacity < 0.6) c.opacity = 0.85;
      } else if (GLASS_RE.test(nm) || /canopy|cockpit_glass|windshield|visor/i.test(nm)) {
        const gMat = new THREE.MeshPhysicalMaterial({ color: 0x070d18, transparent: true, depthWrite: false, opacity: 0.56, roughness: 0.03, metalness: 0.05, clearcoat: 1.0, clearcoatRoughness: 0.02, envMapIntensity: 1.9, side: c.side });
        gMat.name = nm; gMat.userData = { ...c.userData, fin: true }; ownedMats.add(gMat); done.set(m0, gMat); return gMat;
      } else if (/^lens/i.test(nm)) { c.transparent = true; c.depthWrite = false; c.opacity = 0.28; c.roughness = 0.02; c.envMapIntensity = 1.7; }
      else if (/mirror_glass|^mirror$/i.test(nm)) { c.color.set(0xe4ebf5); c.metalness = 1; c.roughness = 0.02; c.envMapIntensity = 1.75; }
      else if (TIRE_RE.test(nm)) { c.metalness = 0.02; c.roughness = Math.max(c.roughness ?? 0.9, 0.88); c.envMapIntensity = 0.28; }
      else if (METAL_RE.test(nm) || /rim|alloy|hub|exhaust|muffler|pipe|intake|rotor/i.test(nm)) { c.metalness = Math.max(c.metalness ?? 0, 0.94); c.roughness = Math.min(c.roughness ?? 0.28, 0.16); c.envMapIntensity = 1.65; }
      else if (/trim_gloss|carbon|grille|spoiler|diffuser|vent/i.test(nm)) { c.metalness = Math.max(c.metalness ?? 0, 0.35); c.roughness = Math.min(c.roughness ?? 0.38, 0.22); c.envMapIntensity = 1.3; }
      else if (!m0.transmission) { done.set(m0, m0); return m0; } // untouched: keep the shared material
      done.set(m0, c); return c;
    };
    obj.traverse((n: any) => { if (!n.isMesh) return; n.material = Array.isArray(n.material) ? n.material.map(fix) : fix(n.material); });
  }
  /** head lamp glows (model space of the ride): one soft sprite per side over the lit head lamp meshes, wheeled rides only */
  function headGlowSpots(b: THREE.Object3D): THREE.Vector3[] {
    const sides: THREE.Box3[] = [new THREE.Box3(), new THREE.Box3()];
    b.traverse((n: any) => { if (!n.isMesh) return; const mats = Array.isArray(n.material) ? n.material : [n.material]; if (!mats.some((m: any) => m?.userData?.lamp === 'head')) return;
      const bb = rideBox(n, b); const cx = bb.getCenter(tmpV).x; sides[cx < 0 ? 0 : 1].union(bb); });
    return sides.filter((x) => !x.isEmpty()).map((x) => { const c = x.getCenter(new THREE.Vector3()); c.z = x.max.z + 0.03; return c; });
  }

  function paintVehicle(obj: THREE.Object3D) {
    obj.traverse((n: any) => {
      if (n.isMesh) for (const m of (Array.isArray(n.material) ? n.material : [n.material])) for (const k of ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'emissiveMap', 'aoMap']) { const t = m?.[k]; if (t && t.anisotropy !== maxAniso) { t.anisotropy = maxAniso; t.needsUpdate = true; } }
      if (!n.isMesh) return; const mats = Array.isArray(n.material) ? n.material : [n.material];
      mats.forEach((m: any, i: number) => {
        if (def.paint.includes(m.name)) {
          const isPhys = (m as any).isMeshPhysicalMaterial;
          const c: any = (m.userData.cloned && isPhys) ? m : new THREE.MeshPhysicalMaterial({
            name: m.name, color: paintColor.clone().lerp(GOLD_C, gp.body), map: m.map ?? null, normalMap: m.normalMap ?? null,
            roughnessMap: m.roughnessMap ?? null, metalnessMap: m.metalnessMap ?? null, aoMap: m.aoMap ?? null,
            vertexColors: !!m.vertexColors, side: m.side,
            clearcoat: 1.0, clearcoatRoughness: 0.055,
            metalness: gp.solid ? 1 : Math.max(m.metalness ?? 0, 0.62 + 0.35 * gp.body),
            roughness: Math.min(m.roughness ?? 0.35, 0.24 - 0.1 * gp.body),
            envMapIntensity: 1.45,
          });
          c.userData = { ...m.userData, cloned: true, fin: true };
          c.color = paintColor.clone().lerp(GOLD_C, gp.body);
          c.emissive = GOLD_C.clone().multiplyScalar(0.05 * gp.glow + (gp.solid ? 0.12 : 0) + 0.1 * gp.body * gp.glow);
          if (gp.solid) c.metalness = 1;
          ownedMats.add(c);
          if (Array.isArray(n.material)) n.material[i] = c; else n.material = c;
        }
        else if (gp.body > 0 && def.goldOnly?.includes(m.name)) { const c = m.clone(); c.color = (m.color as THREE.Color).clone().lerp(GOLD_C, gp.body); c.metalness = Math.max(c.metalness, 0.4 + 0.5 * gp.body); c.roughness = Math.min(c.roughness, 0.4 - 0.15 * gp.body);
          if (c.emissive) c.emissive = GOLD_C.clone().multiplyScalar(0.05 * gp.glow + 0.1 * gp.body * gp.glow); if (Array.isArray(n.material)) n.material[i] = c; else n.material = c; }
        else if (LIGHT_RE.test(m.name ?? '') && m.emissive && !m.userData.lit) { const c = m.clone(); c.userData.lit = true; if (c.emissive.getHex() === 0) c.emissive.set(/tail|brake|rear/i.test(m.name) ? 0xff2030 : 0xfff1d6); c.emissiveIntensity = Math.max(c.emissiveIntensity ?? 1, 2.2); c.toneMapped = false; if (Array.isArray(n.material)) n.material[i] = c; else n.material = c; }
        else if (gp.trim && GOLD_TRIM_RE.test(m.name)) { const c = m.clone(); c.color = new THREE.Color(0xffc23a); c.metalness = 1; c.roughness = 0.2; if (c.emissive) c.emissive = GOLD_C.clone().multiplyScalar(0.25 * gp.glow); if (Array.isArray(n.material)) n.material[i] = c; else n.material = c; }
      });
    });
  }

  // ---- rider poses (radian deltas, bone-local XYZ, layered on the walker's idle clip)
  const POSES: Partial<Record<RideId, Record<string, V3>>> = {
    skate: { thigh_L: [0.3, 0, 0], thigh_R: [0.3, 0, 0], calf_L: [-0.55, 0, 0], calf_R: [-0.55, 0, 0], spine: [0.12, 0, 0], upperarm_L: [0.1, 0, 0.4], upperarm_R: [0.1, 0, -0.4] },
    longboard: { thigh_L: [0.25, 0, 0], thigh_R: [0.25, 0, 0], calf_L: [-0.45, 0, 0], calf_R: [-0.45, 0, 0], spine: [0.08, 0, 0], upperarm_L: [0.1, 0, 0.35], upperarm_R: [0.1, 0, -0.35] },
    kick: { thigh_L: [0.12, 0, 0], thigh_R: [-0.1, 0, 0], calf_L: [-0.18, 0, 0], calf_R: [-0.25, 0, 0], spine: [0.15, 0, 0], upperarm_L: [0.45, 0, 0], upperarm_R: [0.45, 0, 0], forearm_L: [0.6, 0, 0], forearm_R: [0.6, 0, 0] },
    bike: { thigh_L: [1.35, 0, 0], thigh_R: [1.35, 0, 0], calf_L: [-1.4, 0, 0], calf_R: [-1.4, 0, 0], upperarm_L: [1.0, 0, 0], upperarm_R: [1.0, 0, 0], forearm_L: [0.45, 0, 0], forearm_R: [0.45, 0, 0], spine: [0.35, 0, 0] },
    roadbike: { thigh_L: [1.25, 0, 0], thigh_R: [1.25, 0, 0], calf_L: [-1.3, 0, 0], calf_R: [-1.3, 0, 0], upperarm_L: [1.25, 0, 0], upperarm_R: [1.25, 0, 0], forearm_L: [0.25, 0, 0], forearm_R: [0.25, 0, 0], spine: [0.55, 0, 0], neck: [-0.35, 0, 0] },
    moped: { thigh_L: [1.35, 0, 0], thigh_R: [1.35, 0, 0], calf_L: [-1.4, 0, 0], calf_R: [-1.4, 0, 0], upperarm_L: [1.0, 0, 0], upperarm_R: [1.0, 0, 0], forearm_L: [0.45, 0, 0], forearm_R: [0.45, 0, 0], spine: [0.2, 0, 0] },
    sportbike: { thigh_L: [1.2, 0, 0.12], thigh_R: [1.2, 0, -0.12], calf_L: [-1.95, 0, 0], calf_R: [-1.95, 0, 0], upperarm_L: [1.3, 0, 0], upperarm_R: [1.3, 0, 0], forearm_L: [0.35, 0, 0], forearm_R: [0.35, 0, 0], spine: [0.7, 0, 0], neck: [-0.55, 0, 0] },
  };
  /** where the rider stands / sits on each ride (model space, +Z forward in the file) */
  const SEAT: Partial<Record<RideId, { y: number; z: number; yaw?: number }>> = {
    skate: { y: 0.12, z: 0, yaw: -0.77 }, longboard: { y: 0.11, z: 0, yaw: -0.77 }, // body ~45 deg off the nose so the feet fit the deck (David 10:33 PM) kick: { y: 0.13, z: -0.08 },
    bike: { y: 0.18, z: -0.15 }, roadbike: { y: 0.2, z: -0.2 }, moped: { y: 0.18, z: -0.25 }, sportbike: { y: 0.22, z: -0.4 },
  };
  /** saddle height (m above the road) for the seated riders */
  const SADDLE: Partial<Record<RideId, number>> = { bike: 1.0, roadbike: 1.02, moped: 0.78, sportbike: 0.86 };
  /** who sits in the rides that have no rider: a driver behind the wheel, a pilot under the canopy (part names in the glb) */
  const CREW: Partial<Record<RideId, { glass?: string[]; seatX?: number }>> = {
    suv: {}, sports: {}, limo: {}, muscle: {}, egt: {}, gwagon: {},
    /* heli (CH-47 Chinook): enclosed cockpit with dark glass, no pilot body (no feet / legs to poke out) */ propplane: { glass: ['glass_cockpit', 'cabin'], seatX: 0.2 }, jet: { glass: ['cockpit'] }, fighter: { glass: ['canopy', 'cockpit'] },
  };
  const rideBox = (o: THREE.Object3D, space: THREE.Object3D) => { o.updateMatrixWorld(true); const bb = new THREE.Box3().setFromObject(o); const inv = space.matrixWorld.clone().invert(); return bb.applyMatrix4(inv); };
  /** pelvis position (ride space) for the driver / pilot, and the roof height the head has to clear */
  function crewSeat(m: RideId, b: THREE.Object3D, space: THREE.Object3D): { x: number; y: number; z: number; roof?: number; hands?: boolean } {
    const c = CREW[m]!; const all = rideBox(b, space);
    if (!c.glass) { const w = b.getObjectByName('steering_wheel'); const wb = w ? rideBox(w, space) : null; const wc = wb ? wb.getCenter(new THREE.Vector3()) : new THREE.Vector3(0.35, 0.9, 0.3);
      return { x: wc.x, y: wc.y - 0.34, z: wc.z - 0.5, roof: all.max.y - 0.04 }; }
    const g = c.glass.map((n) => b.getObjectByName(n)).find(Boolean); if (!g) return { x: 0, y: all.max.y * 0.6, z: all.max.z * 0.5 };
    const gb = rideBox(g, space); const gc = gb.getCenter(new THREE.Vector3()); const gs = gb.getSize(new THREE.Vector3());
    return { x: gc.x + (c.seatX ? c.seatX * Math.min(gs.x, 1.6) : 0), y: Math.max(gb.min.y - 0.4, gb.max.y - 1.02), z: gc.z - 0.12 * Math.min(gs.z, 3), roof: gb.max.y };
  }
  const ray = new THREE.Raycaster();
  /** top of the ride's surface under (x, z) in ride space (deck, floorboard), below `from` */
  function surfaceY(b: THREE.Object3D, space: THREE.Object3D, x: number, z: number, from: number, dflt: number) {
    b.updateMatrixWorld(true); const o = space.localToWorld(new THREE.Vector3(x, from, z)); ray.set(o, new THREE.Vector3(0, -1, 0).transformDirection(space.matrixWorld)); ray.far = from;
    const meshes: THREE.Object3D[] = []; b.traverse((n: any) => { if (n.isMesh && !/wheel|tire|truck/i.test(n.name)) meshes.push(n); });
    const h = ray.intersectObjects(meshes, false)[0]; return h ? space.worldToLocal(h.point.clone()).y : dflt;
  }
  /** the deck (board meshes without wheels / trucks), in ride space */
  function deckBox(b: THREE.Object3D, space: THREE.Object3D): THREE.Box3 {
    b.updateMatrixWorld(true); const box = new THREE.Box3(); const inv = space.matrixWorld.clone().invert(); const v = new THREE.Vector3();
    b.traverse((n: any) => { if (!n.isMesh || /wheel|tire|truck|bearing/i.test(n.name)) return; const p = n.geometry.attributes.position; const m = inv.clone().multiply(n.matrixWorld);
      for (let i = 0; i < p.count; i += Math.max(1, Math.floor(p.count / 3000))) box.expandByPoint(v.fromBufferAttribute(p, i).applyMatrix4(m)); });
    return box;
  }
  /** soles vs the deck (David 10:33 PM): for each foot, the lowest shoe vertex above the deck top (m) and whether the
   *  whole shoe is inside the deck outline; the skinned vertices are read as drawn this frame */
  function soleCheck(): { foot: string; gap: number; inside: boolean; out: number }[] | null {
    if (!rider || !boardFeet) return null; rider.updateMatrixWorld(true); const inv = boardFeet.space.matrixWorld.clone().invert(); const v = new THREE.Vector3(); const res: { foot: string; gap: number; inside: boolean; out: number }[] = [];
    for (const side of ['l', 'r']) {
      const names = new Set([`foot_${side}`, `ball_${side}`]); let minY = Infinity, out = 0, ox = 0; let cx = 0, cz = 0, n = 0;
      rider.traverse((o: any) => { if (!o.isSkinnedMesh) return; const sk = o.skeleton as THREE.Skeleton; const idx = sk.bones.map((bn, i) => (names.has(bn.name) ? i : -1)).filter((i) => i >= 0); if (!idx.length) return;
        const si = o.geometry.attributes.skinIndex, sw = o.geometry.attributes.skinWeight, cnt = o.geometry.attributes.position.count;
        for (let i = 0; i < cnt; i++) { let w = 0; for (let k = 0; k < 4; k++) if (idx.includes(si.getComponent(i, k))) w += sw.getComponent(i, k); if (w < 0.5) continue;
          o.getVertexPosition(i, v); v.applyMatrix4(o.matrixWorld).applyMatrix4(inv); minY = Math.min(minY, v.y); cx += v.x; cz += v.z; n++;
          const bx = boardFeet!.box; out = Math.max(out, bx.min.x - v.x, v.x - bx.max.x, bx.min.z - v.z, v.z - bx.max.z); ox = Math.max(ox, bx.min.x - v.x, v.x - bx.max.x); } });
      if (!n) continue; const top = surfaceY(boardFeet.b, boardFeet.space, cx / n, cz / n, 0.6, boardFeet.box.max.y);
      const fb = rider.getObjectByName(`foot_${side}`), bb = rider.getObjectByName(`ball_${side}`); const yOf = (o?: THREE.Object3D) => (o ? +o.getWorldPosition(new THREE.Vector3()).applyMatrix4(inv).y.toFixed(3) : null);
      res.push({ foot: side, gap: +(minY - top).toFixed(3), inside: out <= 0.005, out: +Math.max(0, out).toFixed(3), outX: +Math.max(0, ox).toFixed(3), top: +top.toFixed(3), ankleY: yOf(fb), ballY: yOf(bb), deck: boardFeet.box.min.toArray().concat(boardFeet.box.max.toArray()).map((x) => +x.toFixed(2)) } as any);
    }
    return res;
  }
  /** move each board foot's target by its measured sole gap (soles flush on the grip tape); false if nothing to fix */
  let soleCal = 0;
  function fixSoles(): boolean {
    const sc = soleCheck(); if (!sc || !rig) return false; let moved = false;
    for (const f of sc) { const lim = rig.limbs.find((l) => l.e.name === `foot_${f.foot}`); const tg = lim?.t; const p = tg?.kind === 'fixed' ? tg.p : tg?.kind === 'push' ? tg.deck : null;
      if (p && Math.abs(f.gap) > 0.002) { p.y -= f.gap; moved = true; } }
    return moved;
  }
  /** the saddle: the highest point of the frame within 30 cm of the tuned seat spot (racks / top boxes / tails are further back) */
  function saddleOf(b: THREE.Object3D, space: THREE.Object3D, z0: number): { y: number; z: number } | null {
    let best: { y: number; z: number } | null = null;
    for (let i = 0; i <= 20; i++) { const z = z0 - 0.3 + 0.6 * (i / 20); const y = surfaceY(b, space, 0, z, 1.4, -1); if (y > 0.45 && y < 1.2 && (!best || y > best.y + 0.005)) best = { y, z }; }
    return best;
  }
  /** underside of the ride's roof above (x, y, z) in ride space, or null if open */
  function ceilingY(b: THREE.Object3D, space: THREE.Object3D, x: number, y: number, z: number): number | null {
    b.updateMatrixWorld(true); const o = space.localToWorld(new THREE.Vector3(x, y, z)); ray.set(o, new THREE.Vector3(0, 1, 0).transformDirection(space.matrixWorld)); ray.far = 1.5;
    const meshes: THREE.Object3D[] = []; b.traverse((n: any) => { if (n.isMesh) meshes.push(n); });
    const h = ray.intersectObjects(meshes, false)[0]; return h ? space.worldToLocal(h.point.clone()).y : null;
  }
  /** hands, feet and board push for each ride */
  function riderRig(m: RideId, r: THREE.Object3D, b: THREE.Object3D, space: THREE.Object3D): Rig {
    const rig = makeRig(r, space); const wp = (o: THREE.Object3D) => o.getWorldPosition(new THREE.Vector3());
    const ELBOW = new THREE.Vector3(0.9, -0.7, -0.5), KNEE = new THREE.Vector3(0.2, 0.1, 1);
    const hands = (objs: THREE.Object3D[], elbow = ELBOW) => { if (objs.length < 2) return; const [L, R] = rig.pick('upperarm_l', objs[0], objs[1], wp); rig.add('l', true, { kind: 'anchor', o: L }, elbow); rig.add('r', true, { kind: 'anchor', o: R }, elbow); };
    const part = (...names: string[]) => names.map((n) => b.getObjectByName(n)).find(Boolean) as THREE.Object3D | undefined;
    r.updateMatrixWorld(true); const pel = space.worldToLocal(wp(r.getObjectByName('pelvis')!));
    const ankle = 0.075; // ankle bone above the sole
    if (m === 'bike' || m === 'roadbike') {
      const hb = part('handlebar'); if (hb) hands(gripAnchors(hb, space, (globalThis as any).__gripBand ?? (m === 'roadbike' ? 0.08 : 0.35), (globalThis as any).__gripInset ?? 0.05)) /* road bike: hands on the tops, not down in the drops */;
      const pd = ['pedal_L', 'pedal_R'].map((n) => b.getObjectByName(n)).filter(Boolean) as THREE.Object3D[];
      if (pd.length === 2) { const [L, R] = rig.pick('thigh_l', pd[0], pd[1], wp); const off = new THREE.Vector3(0, ankle, -0.07);
        rig.add('l', false, { kind: 'anchor', o: L, off }, KNEE); rig.add('r', false, { kind: 'anchor', o: R, off }, KNEE); }
    } else if (m === 'moped' || m === 'sportbike') {
      const fk = part('handlebar', 'fork'); if (fk) hands(gripAnchors(fk, space, 0.05, 0.04));
      const sport = m === 'sportbike'; const fx = sport ? 0.2 : 0.13, fz = pel.z + (sport ? -0.02 : 0.38);
      const fy = sport ? 0.36 : surfaceY(b, space, fx, fz, pel.y - 0.1, 0.3);
      const KN = sport ? new THREE.Vector3(0.6, 0.3, 1) : KNEE;
      const [L, R] = rig.pick('thigh_l', new THREE.Vector3(fx, fy + ankle, fz), new THREE.Vector3(-fx, fy + ankle, fz), (v) => space.localToWorld(v.clone()));
      rig.add('l', false, { kind: 'fixed', p: L }, KN); rig.add('r', false, { kind: 'fixed', p: R }, KN);
    } else if (m === 'kick') {
      const st = part('steering', 'stem'); if (st) hands(gripAnchors(st, space, 0.06, 0.05), new THREE.Vector3(0.8, -0.8, -0.3));
      const dz = pel.z, dy = surfaceY(b, space, 0, dz, 0.6, 0.12) + ankle; const fx = 0.07;
      const [L, R] = rig.pick('thigh_l', new THREE.Vector3(fx, dy, dz + 0.1), new THREE.Vector3(-fx, dy, dz - 0.12), (v) => space.localToWorld(v.clone()));
      // front foot rides, back foot pushes off the road beside the deck
      rig.add('l', false, { kind: 'fixed', p: L }, KNEE);
      rig.add('r', false, { kind: 'push', deck: R, side: Math.sign(R.x) || -1, period: 1.3, rest: 1.2 }, KNEE);
    } else if (m === 'skate' || m === 'longboard') {
      // a real stance (David 10:33 PM): about shoulder width, front foot over the front trucks, back foot near the tail,
      // both feet inside the deck; the ankle sits a touch to the heel side so the shoe is centred across the deck
      const db = deckBox(b, space); const dc = (db.min.z + db.max.z) / 2, dl = db.max.z - db.min.z; const pz = pel.z;
      const half = Math.max(0.15, Math.min(0.21, dl / 2 - 0.13));
      const fwd = new THREE.Vector3(0, 0, 1).applyQuaternion(r.quaternion); const toe = Math.sign(fwd.x) || 1;
      const xc = (db.min.x + db.max.x) / 2 - toe * 0.02;
      const zF = dc + half, zR = dc - half;
      const yF = surfaceY(b, space, xc, zF, 0.6, 0.12) + ankle, yR = surfaceY(b, space, xc, zR, 0.6, 0.12) + ankle;
      const F = new THREE.Vector3(xc, yF, zF), R = new THREE.Vector3(xc, yR, zR); void pz;
      const [L] = rig.pick('thigh_l', F, R, (v) => space.localToWorld(v.clone()));
      // the rider faces sideways (toe side = the way the rider looks): push with the rear foot on the toe side
      const back = L === R ? 'l' : 'r', front = back === 'l' ? 'r' : 'l';
      const toeDir = (a: number) => new THREE.Vector3(toe * Math.sin(a), 0, Math.cos(a)); // toes toward the nose, angled a from the deck line
      rig.add(front, false, { kind: 'fixed', p: F }, KNEE, toeDir(0.5)); rig.add(back, false, { kind: 'push', deck: R, side: toe, period: 1.4, rest: 1.6 }, KNEE, toeDir(0.42));
      boardFeet = { F, R, box: db, space, b };
      // arms a little out from the body, elbows soft, for balance
      const rq = r.getWorldQuaternion(new THREE.Quaternion());
      for (const sd of ['l', 'r'] as const) { const ua = r.getObjectByName(`upperarm_${sd}`); if (!ua) continue; const sx = r.worldToLocal(wp(ua)).x >= 0 ? 1 : -1;
        const tw = wp(ua).add(new THREE.Vector3(sx * 0.3, -0.34, 0.1).applyQuaternion(rq)); rig.add(sd, true, { kind: 'fixed', p: space.worldToLocal(tw) }, new THREE.Vector3(1, -0.2, -0.8)); }
    } else if (CREW[m]) {
      const c = CREW[m]!;
      if (!c.glass) { const w = part('steering_wheel'); if (w) hands(rimAnchors(w, space), new THREE.Vector3(0.7, -1, -0.2)); }
      else { const s = space.worldToLocal(wp(r.getObjectByName('pelvis')!));
        const P = (dx: number) => new THREE.Vector3(s.x + dx, s.y + 0.24, s.z + 0.36);
        const [L, R] = rig.pick('upperarm_l', P(0.17), P(-0.17), (v) => space.localToWorld(v.clone()));
        rig.add('l', true, { kind: 'fixed', p: L }, new THREE.Vector3(0.6, -1, -0.3)); rig.add('r', true, { kind: 'fixed', p: R }, new THREE.Vector3(0.6, -1, -0.3)); }
    }
    return rig;
  }
  let pose: Record<string, V3> = {};
  const resetBones = () => { for (const n in bones) bones[n].quaternion.copy(bones[n].userData.q0); };
  /** t1080u stage 3: the runner's procedural jump tuck, landing knee-bend and a real baseball slide (body leans back from the hips,
   *  lead leg out straight in front, trail leg folded under) layered on the jog clip; the slide hitbox in rrRunner is 1.0 m */
  const _pq = new THREE.Quaternion(), _pqInv = new THREE.Quaternion(), _rq = new THREE.Quaternion(), _ax = new THREE.Vector3(); let pb: Record<string, THREE.Object3D> = {}; let pbOf: THREE.Object3D | null = null;
  function boneRot(b: THREE.Object3D | undefined, ang: number) { if (!b || !b.parent || !ang) return; b.parent.getWorldQuaternion(_pq); _rq.setFromAxisAngle(_ax, ang); _pqInv.copy(_pq).invert().multiply(_rq).multiply(_pq); b.quaternion.premultiply(_pqInv); b.updateMatrixWorld(true); }
  function runnerPose() {
    if (!rider || !tilt || !vehicle) return;
    placeBackPatch();
    if (pbOf !== rider) { pbOf = rider; pb = {}; rider.traverse((n) => { if (/^(pelvis|spine_0[123]|neck_01|thigh_[lr]|calf_[lr]|foot_[lr]|upperarm_[lr]|lowerarm_[lr])$/.test(n.name) && !(n as any).isMesh) pb[n.name] = n; }); }
    const B = pb; const g = (globalThis as any).__pose ?? {}; const sl = runSlide * runSlide * (3 - 2 * runSlide); const land = Math.max(0, runCrouch - runSlide); const tuck = runSlide > 0 ? 0 : Math.min(1, Math.max(0, (runY - 0.08) / 0.5));
    const hp = g.hp ?? 0.98, th = (g.th ?? 1.05) * sl; // lean back about the hips; the hips drop to 0.3 m
    tilt.rotation.x = -th * (g.sx ?? 1); tilt.position.set(0, (0.3 - hp * Math.cos(th)) * sl - 0.16 * land, hp * Math.sin(th) * (g.sx ?? 1));
    tilt.updateMatrixWorld(true); _ax.set(1, 0, 0).applyQuaternion(tilt.getWorldQuaternion(_rq)).normalize(); if (g.ax) _ax.multiplyScalar(-1);
    // legs: a negative angle swings the foot forward
    boneRot(B.thigh_r, -(0.3 * sl + 0.85 * tuck + 0.35 * land)); boneRot(B.calf_r, 0.05 * sl + 1.35 * tuck + 0.7 * land);
    boneRot(B.thigh_l, -(-0.35 * sl + 0.55 * tuck + 0.35 * land)); boneRot(B.calf_l, 1.6 * sl + 1.1 * tuck + 0.7 * land); boneRot(B.foot_l, -0.4 * sl);
    // torso curls forward a little so he looks ahead; arms back for balance (slide) / up (jump)
    boneRot(B.spine_02, 0.28 * sl + 0.12 * tuck + 0.1 * land); boneRot(B.neck_01, 0.45 * sl);
    boneRot(B.upperarm_l, 0.5 * sl - 0.4 * tuck); boneRot(B.upperarm_r, 0.5 * sl - 0.4 * tuck);
  }
  const applyDeltas = (extra?: Record<string, V3>) => {
    const over = (globalThis as any).__poseOverride as Record<string, V3> | undefined;
    const all = { ...pose, ...(extra || {}), ...(over || {}) };
    for (const n in all) { const b = bones[n]; if (!b) continue; const [x, y, z] = all[n]; tmpQ.setFromEuler(tmpE.set(x, y, z)); b.quaternion.multiply(tmpQ); }
  };
  /** k = gait amplitude: 1 = full run (~4.6 m/s), 0.55 = easy jog; strides shorten at lower speed like a real runner */
  const runDeltas = (ph: number, k = 1): Record<string, V3> => {
    const L = ph, R = ph + 0.5; const sw = Math.sin(2 * Math.PI * ph);
    return {
      thigh_L: [curve(RUN.thigh, L) * k, 0, 0], thigh_R: [curve(RUN.thigh, R) * k, 0, 0],
      calf_L: [curve(RUN.calf, L) * k, 0, 0], calf_R: [curve(RUN.calf, R) * k, 0, 0],
      foot_L: [curve(RUN.foot, L) * k, 0, 0], foot_R: [curve(RUN.foot, R) * k, 0, 0],
      upperarm_L: [0.05 - 0.72 * k * Math.cos(2 * Math.PI * ph), 0, 0], upperarm_R: [0.05 + 0.72 * k * Math.cos(2 * Math.PI * ph), 0, 0],
      forearm_L: [1.35 + 0.2 * Math.cos(2 * Math.PI * ph), 0, 0], forearm_R: [1.35 - 0.2 * Math.cos(2 * Math.PI * ph), 0, 0],
      spine: [0.2, 0.1 * sw, 0], chest: [0.05, -0.16 * sw, 0], neck: [-0.15, 0.05 * sw, 0], hips: [0, 0.12 * sw, 0],
    };
  };
  /**
   * Measure the run cycle on the real skeleton: where each foot is through the cycle. The cycle length (metres per
   * stride pair) comes from how far the planted foot sweeps back during stance, and the lift table keeps the planted
   * foot exactly on the ground (with a short flight arc between steps).
   */
  function measureRun(r: THREE.Object3D) { gaitCycle = []; gaitLift = []; gaitWarp = []; slip = 0; for (const k of GAITS) { measureGait(r, k); gaitCycle.push(runCycleM); gaitLift.push(runLift); gaitWarp.push(runWarp); } }
  function measureGait(r: THREE.Object3D, k: number) {
    const N = 48; const fl = bones.foot_L, fr = bones.foot_R, tl = bones.toe_L ?? fl, tr = bones.toe_R ?? fr; if (!fl || !fr) return;
    const yL: number[] = [], yR: number[] = [], zL: number[] = [], zR: number[] = [];
    const inv = new THREE.Matrix4();
    for (let i = 0; i < N; i++) {
      resetBones(); mixer?.setTime(0); applyDeltas(runDeltas(i / N, k)); r.updateMatrixWorld(true); inv.copy(r.matrixWorld).invert();
      const p = (b: THREE.Object3D) => tmpV.setFromMatrixPosition(b.matrixWorld).applyMatrix4(inv).clone();
      const a = p(fl), at = p(tl), b = p(fr), bt = p(tr);
      yL.push(Math.min(a.y - 0.04, at.y - 0.02)); yR.push(Math.min(b.y - 0.04, bt.y - 0.02)); zL.push(a.z); zR.push(b.z); // sole is ~4 cm under the ankle joint
    }
    const sN = Math.round(STANCE * N);
    // distance warp: the body travels exactly as far as the planted foot sweeps back, sample by sample, so the cycle
    // phase is driven by distance (not time) and the planted foot is locked to the road; flight samples share the average
    const step: number[] = new Array(N).fill(NaN);
    for (let i = 0; i < sN; i++) { step[i] = Math.abs(zL[i + 1] - zL[i]); const j = (i + N / 2) % N; step[j] = Math.abs(zR[(j + 1) % N] - zR[j]); }
    const known = step.filter((x) => !isNaN(x)); const avg = known.reduce((a, x) => a + x, 0) / Math.max(1, known.length);
    for (let i = 0; i < N; i++) if (isNaN(step[i])) step[i] = avg;
    const total = step.reduce((a, x) => a + x, 0);
    runWarp = [0]; for (let i = 0; i < N; i++) runWarp.push(runWarp[i] + step[i] / total);
    runCycleM = Math.max(1.2, Math.min(3.6, total));
    const lift: number[] = new Array(N).fill(NaN);
    for (let i = 0; i <= sN; i++) { lift[i] = -yL[i]; lift[(i + N / 2) % N] = -yR[(i + N / 2) % N]; }
    for (let i = 0; i < N; i++) if (isNaN(lift[i])) { // flight: arc between the end of one stance and the next strike
      let a = i; while (isNaN(lift[(a + N - 1) % N])) a = (a + N - 1) % N; const s = (a + N - 1) % N;
      let b = i; while (isNaN(lift[b % N])) b++; const e = b % N; const span = ((b - (a - 1)) + N) % N || 1; const u = ((i - s + N) % N) / span;
      lift[i] = lift[s] + (lift[e] - lift[s]) * u + 0.045 * Math.sin(Math.PI * u);
    }
    runLift = lift;
    // slip check (reported in stats, metres): how far the planted foot strays from moving at exactly the ground speed
    let worst = 0; for (let i = 0; i <= sN; i++) { const ideal = zL[0] + (zL[sN] - zL[0]) * (i / sN); worst = Math.max(worst, Math.abs(zL[i] - ideal)); }
    slip = Math.max(slip, Math.round(worst * 1000) / 1000);
  }

  /**
   * THE RUNNER (David, 4:05 / 4:33 PM: "make the character the best resolution possible", matching the app's default
   * character, char1: the blond guy): Quaternius' Universal Base Characters male (CC0; 12.6k-tri sculpted body with
   * real hands and fingers, a detailed face, eye and skin textures with normal / roughness maps, 65-bone UE rig), the
   * pack's "Simple Parted" hairstyle tinted blond like char1, blue eyes, and Quaternius' Universal Animation Library
   * (CC0) clips on the same rig: a relaxed Idle_Loop, Jog_Fwd_Loop and Sprint_Loop (the run's rate is locked to the
   * ground speed by its measured stride). The base body has no clothes, so the PriceLife outfit is tailored in the
   * shader from the rig's own skin weights: an indigo jacket (cyan zip, magenta piping), dark denim and white / magenta
   * sneakers, each puffed slightly off the body with its own fabric shading, plus the road's magenta / cyan rim light.
   */
  const RUNNER = { dir: 'runner/', height: 1.8 };
  let qRun: { idle: THREE.AnimationAction; run: THREE.AnimationAction; sprint: THREE.AnimationAction | null; dur: number; sdur: number; cycle: number; scycle: number; w: number; sk?: number } | null = null;
  const outfitU = { goldBody: { value: 0 }, goldShoe: { value: 0 }, goldGlow: { value: 0 } };
  /** t1080u stage 3: the runner wears natural materials (no magenta / cyan rim outline, no neon piping); Classic RR keeps its look (0) */
  const natU = { value: 0 };
  const rimify = (m: THREE.MeshStandardMaterial, k = 1) => {
    m.onBeforeCompile = (sh) => { sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
{ float rimF = pow(1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0), 3.0); totalEmissiveRadiance += mix(mix(vec3(1.0, 0.2, 0.75), vec3(0.12, 0.85, 1.0), step(0.0, normal.x)), vec3(1.6, 1.05, 0.25), rimGold) * rimF * ${(0.85 * k).toFixed(2)} * (1.0 + rimGold) * (1.0 - natural * (1.0 - step(0.01, rimGold))); }`).replace('#include <common>', '#include <common>\nuniform float rimGold; uniform float natural;'); sh.uniforms.rimGold = rimGoldU; sh.uniforms.natural = natU; };
    m.customProgramCacheKey = () => 'rim' + k; return m;
  };
  /** which part of the outfit each vertex wears, from the bones that move it: x jacket, y jeans, z sneakers, w skin */
  function outfitWeights(m: THREE.SkinnedMesh) {
    const g = m.geometry; const si = g.attributes.skinIndex, sw = g.attributes.skinWeight, pos = g.attributes.position; const names = m.skeleton.bones.map((b) => b.name);
    const part = names.map((n) => /^(spine|clavicle|upperarm|lowerarm)/.test(n) ? 0 : /^(pelvis|thigh|calf)/.test(n) ? 1 : /^(foot|ball)/.test(n) ? 2 : /^neck/.test(n) ? 4 : 3);
    const out = new Float32Array(pos.count * 4);
    for (let i = 0; i < pos.count; i++) {
      const w = [0, 0, 0, 0, 0]; for (let c = 0; c < 4; c++) w[part[si.getComponent(i, c)] ?? 3] += sw.getComponent(i, c);
      const y = pos.getY(i);
      if (y > 0.9 && w[1] > 0) { w[0] += w[1]; w[1] = 0; } // the jacket hangs past the waist (a relaxed bomber length)
      if (w[4] > 0) { if (y < 1.5) w[0] += w[4]; else w[3] += w[4]; } // a collar round the base of the neck
      if (y < 0.13 && w[1] > 0) { w[2] += w[1]; w[1] = 0; } // sneaker collar over the ankle
      let best = 0; for (let k = 1; k < 4; k++) if (w[k] > w[best]) best = k;
      out[i * 4 + best] = 1;
    }
    g.setAttribute('aCloth', new THREE.BufferAttribute(out, 4));
  }
  // High-res white crown + "PriceLife" screen-print texture sampled directly in bind-space on the hoodie back
  const hoodieLogoTex = (() => {
    if (typeof document === 'undefined') return null;
    const c = document.createElement('canvas'); c.width = 512; c.height = 512; const g = c.getContext('2d'); if (!g) return null;
    g.clearRect(0, 0, 512, 512);
    // Crisp white-gold outlined crown (matching Image 2 hoodie back)
    g.strokeStyle = '#ffffff'; g.fillStyle = '#ffffff'; g.lineWidth = 14; g.lineJoin = 'round';
    g.beginPath();
    g.moveTo(156, 215); g.lineTo(136, 118); g.lineTo(206, 170); g.lineTo(256, 94);
    g.lineTo(306, 170); g.lineTo(376, 118); g.lineTo(356, 215); g.closePath();
    g.stroke();
    g.fillRect(156, 224, 200, 14);
    // Bold crisp "PriceLife" lettering underneath
    g.font = 'bold 88px Montserrat, Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText('PriceLife', 256, 318);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; t.flipY = true;
    return t;
  })();
  const tailor = (m: THREE.MeshStandardMaterial) => {
    m.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, outfitU, { rimGold: rimGoldU, natural: natU, uLogo: { value: hoodieLogoTex }, uHasLogo: { value: hoodieLogoTex ? 1.0 : 0.0 } });
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aCloth; varying vec4 vCloth; varying vec3 vBind;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvCloth = aCloth; vBind = position; transformed += normal * (aCloth.x * (0.026 + 0.016 * smoothstep(0.95, 1.32, position.y) * (1.0 - smoothstep(0.16, 0.28, abs(position.x))) + 0.006 * sin(position.y * 34.0 + position.x * 19.0)) + aCloth.y * (0.020 + 0.010 * smoothstep(0.25, 0.7, position.y)) + aCloth.z * 0.020); // a relaxed fit (David 6:50 PM: less skin-tight): a roomy jacket with soft folds, straight-leg jeans');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec4 vCloth; varying vec3 vBind; uniform float goldBody; uniform float goldShoe; uniform float goldGlow; uniform float rimGold; uniform float natural; uniform sampler2D uLogo; uniform float uHasLogo;')
        .replace('#include <map_fragment>', `#include <map_fragment>
float jk = smoothstep(0.3, 0.7, vCloth.x), dk = smoothstep(0.3, 0.7, vCloth.y), sk = smoothstep(0.3, 0.7, vCloth.z); float cl = clamp(jk + dk + sk, 0.0, 1.0);
vec3 gold = vec3(1.0, 0.66, 0.16);
vec3 jacket = mix(mix(vec3(0.05, 0.035, 0.16), vec3(0.009, 0.009, 0.011), natural), gold, goldBody) * (0.92 + 0.08 * sin(vBind.y * 420.0)) * mix(1.0, 0.62 + 0.38 * smoothstep(-0.7, 0.7, sin(vBind.y * 75.0)), goldBody); // gold: a quilted lame bomber, so it reads as cloth
float twill = 0.88 + 0.12 * sin((vBind.x + vBind.y) * 520.0) * sin(vBind.y * 90.0 + vBind.x * 40.0);
vec3 denim = mix(vec3(0.035, 0.05, 0.1), vec3(0.011, 0.011, 0.013), natural) * twill * (0.9 + 0.25 * smoothstep(0.35, 0.6, vBind.y) * step(0.0, vBind.z));
float sole = 1.0 - smoothstep(0.022, 0.03, vBind.y);
float heelTab = step(vBind.z, -0.02) * step(0.032, vBind.y) * (1.0 - smoothstep(0.075, 0.095, vBind.y)) * (1.0 - smoothstep(0.035, 0.055, abs(abs(vBind.x) - 0.11)));
vec3 shoeBase = mix(vec3(0.91, 0.91, 0.94), vec3(0.22, 0.14, 0.34), heelTab * step(0.5, natural));
vec3 shoe = mix(mix(shoeBase, vec3(0.97, 0.97, 0.99), sole), gold, goldShoe);
float fold = 0.86 + 0.14 * smoothstep(-0.6, 0.9, sin(vBind.y * 46.0 + sin(vBind.x * 30.0) * 1.6)); // soft fabric folds
diffuseColor.rgb = mix(diffuseColor.rgb * vec3(1.12, 1.06, 1.0), (jacket * jk + denim * dk) * fold + shoe * sk, cl);
{ float sl = dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114)); vec3 skinDk = mix(vec3(0.06, 0.03, 0.018), vec3(0.32, 0.17, 0.10), smoothstep(0.05, 0.6, sl)); diffuseColor.rgb = mix(diffuseColor.rgb, skinDk, (1.0 - cl) * step(0.5, natural)); }
if (uHasLogo > 0.5 && natural > 0.5 && goldBody < 0.5 && jk > 0.5 && vBind.z < -0.02) {
  vec2 luv = vec2((vBind.x + 0.15) / 0.30, (vBind.y - 1.15) / 0.30);
  if (luv.x > 0.02 && luv.x < 0.98 && luv.y > 0.02 && luv.y < 0.98) {
    vec4 lg = texture2D(uLogo, vec2(1.0 - luv.x, luv.y));
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.96, 0.96, 0.98), lg.a * 0.95);
  }
}`)
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, jk * mix(0.93, 0.25, goldBody) + dk * 0.91 + sk * mix(0.48, 0.25, goldShoe), cl);')
        .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor = mix(metalnessFactor, jk * goldBody * 0.9 + sk * goldShoe * 0.9, cl);')
        .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = normalize(mix(normal, nonPerturbedNormal, cl));')
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
{ float zip = (1.0 - smoothstep(0.004, 0.007, abs(vBind.x))) * step(0.02, vBind.z) * step(0.98, vBind.y) * step(vBind.y, 1.47) * jk;
  float pipe = (1.0 - smoothstep(0.004, 0.008, abs(abs(vBind.x) - 0.2) - 0.0)) * step(1.3, vBind.y) * jk + (1.0 - smoothstep(0.004, 0.008, abs(vBind.y - 0.985))) * jk;
  float neonK = 1.0 - natural * (1.0 - goldBody); totalEmissiveRadiance += neonK * mix(vec3(0.1, 0.8, 1.0), gold, goldBody) * zip * 1.6 + mix(vec3(1.0, 0.15, 0.7), gold, goldBody) * pipe * 1.2 * neonK + vec3(1.0, 0.15, 0.65) * sole * sk * (1.0 - goldShoe) * 0.8 * neonK + gold * goldGlow * 0.12 * cl;
  float rimF = pow(1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0), 3.0);
  totalEmissiveRadiance += mix(mix(vec3(1.0, 0.2, 0.75), vec3(0.12, 0.85, 1.0), step(0.0, normal.x)), vec3(1.6, 1.05, 0.25), rimGold) * rimF * 0.45 * (1.0 + rimGold) * (1.0 - natural * (1.0 - step(0.01, rimGold))); }`);
    };
    m.customProgramCacheKey = () => 'tailor'; return m;
  };
  /** char1's blond hair (and brows) from the pack's brown hair texture: its shading, re-coloured; blue eyes */
  const blond = (m: THREE.MeshStandardMaterial) => { m.alphaTest = 0.4; m.transparent = false; m.side = THREE.DoubleSide; m.color.setRGB(0.035, 0.03, 0.03); /* short black hair even if the tint shader is not applied */
    m.onBeforeCompile = (sh) => { sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
{ float lum = dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114)); diffuseColor.rgb = mix(vec3(0.012, 0.01, 0.01), vec3(0.09, 0.08, 0.075), smoothstep(0.01, 0.32, lum)); }`); };
    m.customProgramCacheKey = () => 'blond'; return m; };
  const blueEyes = (m: THREE.MeshStandardMaterial) => {
    m.onBeforeCompile = (sh) => { sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
{ vec3 c = diffuseColor.rgb; float sat = max(c.r, max(c.g, c.b)) - min(c.r, min(c.g, c.b)); float lum = dot(c, vec3(0.299, 0.587, 0.114)); diffuseColor.rgb = mix(c, vec3(0.2, 0.45, 0.85) * (0.6 + lum * 2.0), smoothstep(0.06, 0.16, sat)); }`); };
    m.customProgramCacheKey = () => 'blueEyes'; return m; };
  async function buildRunner(): Promise<THREE.Object3D> {
    const [a, hair, anims] = await Promise.all([loadModel(RUNNER.dir + 'body.gltf'), loadModel(RUNNER.dir + 'hair.gltf'), loadModel(RUNNER.dir + 'anims.glb')]);
    const r = SkeletonUtils.clone(a.scene) as THREE.Object3D; r.animations = anims.animations;
    const byName: Record<string, THREE.Bone> = {}; r.traverse((n: any) => { if (n.isBone) byName[n.name] = n; });
    let host: THREE.Object3D | null = null;
    r.traverse((n: any) => {
      if (!n.isMesh) return; n.frustumCulled = false; host ??= n.parent;
      const m0 = n.material as THREE.MeshStandardMaterial; const m = m0.clone(); ownedMats.add(m);
      for (const k of ['map', 'normalMap', 'roughnessMap', 'metalnessMap'] as const) { const t = (m as any)[k]; if (t) t.anisotropy = maxAniso; }
      if (/Superhero/.test(m0.name)) { outfitWeights(n); n.material = tailor(m); }
      else if (/Hair/.test(m0.name)) n.material = blond(m);
      else if (/Eyes/.test(m0.name)) n.material = blueEyes(m);
    });
    // the hairstyle is rigged to the head bone: rebind it to this rig by bone name
    hair.scene.traverse((n: any) => {
      if (!n.isSkinnedMesh || !host) return; const sm = new THREE.SkinnedMesh(n.geometry, blond(ownedClone(n.material as THREE.MeshStandardMaterial))); sm.frustumCulled = false;
      n.updateMatrix(); sm.matrix.copy(n.matrix); sm.matrix.decompose(sm.position, sm.quaternion, sm.scale); (host as THREE.Object3D).add(sm);
      sm.bind(new THREE.Skeleton(n.skeleton.bones.map((b: THREE.Bone) => byName[b.name] ?? b), n.skeleton.boneInverses.map((x: THREE.Matrix4) => x.clone())), n.bindMatrix.clone());
    });
    r.scale.multiplyScalar(RUNNER.height / 1.81);
    addHoodAndLocs(r, byName['spine_03'] ?? null, byName['head'] ?? null);
    return r;
  }
  /** v2 polish (City Run): a small PriceLife crown patch on the runner's back. It hangs from the runner root (not a bone: the
   *  rig's bones carry their own axes) and is re-placed every frame on the upper spine, facing straight back, so it follows the
   *  run, jump and slide. Two textured triangles, no lights. */
  let backPatch: THREE.Mesh | null = null;
  function addHoodAndLocs(r: THREE.Object3D, spine: THREE.Bone | null, head: THREE.Bone | null) {
    // 1. Sculpted folded matte-black hoodie hood resting at the upper back/neck
    if (spine) {
      const hoodMat = new THREE.MeshStandardMaterial({ color: 0x0b0b0e, roughness: 0.93, metalness: 0.0 }); ownedMats.add(hoodMat);
      const hood = new THREE.Group(); hood.name = 'hoodie-hood';
      const cowl = new THREE.Mesh(new THREE.TorusGeometry(0.115, 0.048, 10, 18, Math.PI * 1.45), hoodMat);
      cowl.rotation.set(Math.PI / 2 + 0.35, 0, Math.PI * 0.78); cowl.position.set(0, 0.14, -0.05);
      const drape = new THREE.Mesh(new THREE.SphereGeometry(0.12, 12, 10), hoodMat);
      drape.scale.set(1.18, 0.65, 0.72); drape.position.set(0, 0.10, -0.11);
      hood.add(cowl, drape);
      spine.add(hood);
    }
    // 2. Sculpted short Black male locs/braids on the head bone (matching Image 2)
    if (head) {
      const locMat = new THREE.MeshStandardMaterial({ color: 0x0a090b, roughness: 0.88, metalness: 0.04 }); ownedMats.add(locMat);
      const locs = new THREE.Group(); locs.name = 'runner-locs';
      const locGeo = new THREE.CapsuleGeometry(0.015, 0.068, 4, 6);
      for (let i = 0; i < 24; i++) {
        const row = Math.floor(i / 8); // 0=top, 1=mid-crown, 2=back-nape
        const a = (i % 8) / 8 * Math.PI * 2 + row * 0.4;
        const rad = row === 0 ? 0.055 : row === 1 ? 0.095 : 0.105;
        const y = row === 0 ? 0.155 : row === 1 ? 0.125 : 0.085;
        const m = new THREE.Mesh(locGeo, locMat);
        m.position.set(Math.cos(a) * rad, y, Math.sin(a) * rad - 0.01);
        m.rotation.set(Math.sin(a) * 0.55 - 0.25, 0, -Math.cos(a) * 0.55);
        locs.add(m);
      }
      head.add(locs);
    }
  }
  function placeBackPatch() { /* logo is now skin-weighted in tailor fragment shader */ }

  /** metres the body travels per run cycle: two strides, each the planted foot's front-to-back sweep in the clip */
  function measureStride(r: THREE.Object3D, clip: THREE.AnimationClip): number {
    const mx = new THREE.AnimationMixer(r); const act = mx.clipAction(clip); act.play(); let foot: THREE.Object3D | null = null;
    r.traverse((n: any) => { if (!foot && n.isBone && /^Foot\.L|^foot\.L|Foot_L|LeftFoot/i.test(n.name)) foot = n; });
    if (!foot) { mx.stopAllAction(); return 2.4; }
    let zmin = 1e9, zmax = -1e9; const inv = new THREE.Matrix4(); const v = new THREE.Vector3();
    for (let i = 0; i < 40; i++) { mx.setTime((i / 40) * clip.duration); r.updateMatrixWorld(true); inv.copy(r.matrixWorld).invert(); v.setFromMatrixPosition((foot as THREE.Object3D).matrixWorld).applyMatrix4(inv); zmin = Math.min(zmin, v.z); zmax = Math.max(zmax, v.z); }
    mx.stopAllAction(); mx.uncacheRoot(r);
    return Math.max(1.6, Math.min(3.6, 2 * (zmax - zmin) * r.scale.z * 0.92));
  }

  // ---- shader / texture warm-up (perf audit: first appearances compiled shaders mid-frame, e.g. the first ride after a
  // switch, the first boost coin or spark burst of a drive). compileAsync runs the program set-up synchronously, so the
  // fog / layer / visibility state is flipped only around each call and restored at once.
  async function warmUp(obj: THREE.Object3D, all: boolean) {
    const R: any = renderer; if (typeof R.compileAsync !== 'function') return;
    const hidden: THREE.Object3D[] = []; const mask = camera.layers.mask; const f0 = scene.fog; const jobs: Promise<unknown>[] = [];
    try {
      if (all) obj.traverse((n) => { if (!n.visible) { hidden.push(n); n.visible = true; } });
      obj.traverse((n: any) => { if (!n.material) return; for (const m of Array.isArray(n.material) ? n.material : [n.material]) for (const k of ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'emissiveMap', 'aoMap', 'bumpMap', 'alphaMap']) { const tx = m?.[k]; if (tx?.isTexture && tx.image) { try { renderer.initTexture(tx); } catch { /* not decodable yet: uploads on first use */ } } } });
      for (const lay of all ? [0, RIDE_LAYER] : [RIDE_LAYER]) for (const f of [fog, null]) { camera.layers.set(lay); scene.fog = f; jobs.push(R.compileAsync(obj, camera, obj === scene ? null : scene)); }
    } catch (e) { console.warn('warm-up', e); }
    finally { camera.layers.mask = mask; scene.fog = f0; for (const n of hidden) n.visible = false; }
    await Promise.all(jobs).catch(() => {});
  }
  /** the whole-scene warm-up in small slices (load perf, Nov 30): one mesh per material / mesh kind, every layer and fog
   *  state, yielding to the page every ~30 ms, so the shader compiles never land as one 1-2 s main-thread block */
  /** runner preload: every distinct material/mesh kind compiled once, with the run's fog only (the no-fog variants
   *  doubled the compile), through compileAsync so KHR_parallel_shader_compile can build them side by side */
  async function warmUpRun(obj: THREE.Object3D) {
    const R: any = renderer; if (typeof R.compileAsync !== 'function') return warmUpSliced(obj);
    const reps = new Map<string, any>();
    obj.traverse((n: any) => { if (!n.material) return; const ms = Array.isArray(n.material) ? n.material : [n.material]; const k = ms.map((m: any) => m?.uuid).join() + (n.isInstancedMesh ? 'i' : '') + (n.isSkinnedMesh ? 's' : '') + (n.isPoints ? 'p' : '') + (n.isLine ? 'l' : '') + (n.isSprite ? 'S' : ''); if (!reps.has(k)) reps.set(k, n); });
    const mask = camera.layers.mask; const jobs: Promise<unknown>[] = []; const shown: any[] = [];
    try {
      for (const n of reps.values()) { if (!n.visible) { n.visible = true; shown.push(n); } for (const m of Array.isArray(n.material) ? n.material : [n.material]) for (const k of ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'emissiveMap', 'aoMap']) { const tx = m?.[k]; if (tx?.isTexture && tx.image) { try { renderer.initTexture(tx); } catch { /* first use */ } } } }
      for (const lay of [0, RIDE_LAYER]) { camera.layers.set(lay); jobs.push(R.compileAsync(obj, camera, scene)); }
    } catch (e) { console.warn('warm-up', e); }
    finally { camera.layers.mask = mask; for (const n of shown) n.visible = false; }
    await Promise.all(jobs).catch(() => {});
  }
  async function warmUpSliced(obj: THREE.Object3D, fogs: (THREE.Fog | THREE.FogExp2 | null)[] = [fog, null]) {
    const R: any = renderer; if (typeof R.compile !== 'function') return;
    const reps = new Map<string, any>();
    obj.traverse((n: any) => { if (!n.material) return; const ms = Array.isArray(n.material) ? n.material : [n.material]; const k = ms.map((m: any) => m?.uuid).join() + (n.isInstancedMesh ? 'i' : '') + (n.isSkinnedMesh ? 's' : '') + (n.isPoints ? 'p' : '') + (n.isLine ? 'l' : '') + (n.isSprite ? 'S' : ''); if (!reps.has(k)) reps.set(k, n); });
    let t0 = performance.now();
    for (const n of reps.values()) {
      const mask = camera.layers.mask, f0 = scene.fog, vis = n.visible;
      try {
        for (const m of Array.isArray(n.material) ? n.material : [n.material]) for (const k of ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'emissiveMap', 'aoMap', 'bumpMap', 'alphaMap']) { const tx = m?.[k]; if (tx?.isTexture && tx.image) { try { renderer.initTexture(tx); } catch { /* uploads on first use */ } } }
        n.visible = true;
        for (const lay of [0, RIDE_LAYER]) for (const f of fogs) { camera.layers.set(lay); scene.fog = f; R.compile(n, camera, scene); }
      } catch (e) { /* a mesh that cannot compile yet compiles on first use */ }
      finally { n.visible = vis; camera.layers.mask = mask; scene.fog = f0; }
      if (performance.now() - t0 > 30) { await new Promise((r) => setTimeout(r, 0)); t0 = performance.now(); }
    }
  }
  let warmedFx = false;
  let rideBody: Body | null = null;
  let shadowDirty = true; // a new ride / view redraws its shadow on the very next frame
  let lastMerge: (MergeResult & { ride: string }) | null = null;
  /** t1080u: a replaced ride is dropped from the graph; free what only it owned, or every switch leaks GPU memory.
   *  - merged static geometry (made per build by mergeStatic)
   *  - skeleton bone textures of its skinned meshes
   *  - materials cloned per build for this ride (glass tint, runner outfit / hair / eyes); their textures are shared with the cached model and stay
   *  Shared source geometry and the shared gold-glow group (goldG, moved to the new ride) are kept. Classic RR switches rides rarely; the runner switches every ride token. */
  const ownedMats = new WeakSet<THREE.Material>(); const ownedClone = <T extends THREE.Material>(m: T): T => { const c = m.clone() as T; ownedMats.add(c); return c; };
  function releaseRide(old: THREE.Object3D) {
    old.traverse((n: any) => {
      if (n === goldG || n.parent === goldG) return;
      if (!n.isMesh) return;
      if (typeof n.name === 'string' && n.name.startsWith('merged:')) n.geometry?.dispose();
      if (n.isSkinnedMesh && n.skeleton) n.skeleton.dispose();
      const ms = Array.isArray(n.material) ? n.material : [n.material]; for (const m of ms) if (m && ownedMats.has(m)) m.dispose();
    });
  }
  // t1080u: the procedural helicopter is built once and cloned per ride (clones share its geometry); rebuilding it on every switch leaked its geometries
  let chinookSrc: THREE.Object3D | null = null;
  const chinookClone = () => { chinookSrc ??= buildChinook(); return chinookSrc.clone(true); };
  async function setVehicle(m: RideId, look: { paint?: number; gold?: boolean; goldLevel?: number } = {}) {
    const token = ++vehicleToken; const d = VEHICLES[m] ?? VEHICLES.walk;
    if (look.paint != null) paintColor = new THREE.Color(look.paint); gold = !!look.gold; goldLevel = look.goldLevel ?? (gold ? 3 : 0);
    { // the character's outfit follows the gold level on foot and on every rider (boards, bikes, scooters) alike
      const op = goldPlan(goldLevel, true); rimGoldU.value = op.glow; outfitU.goldBody.value = op.body; outfitU.goldShoe.value = op.trim ? 1 : 0; outfitU.goldGlow.value = op.glow; }
    if (m !== 'walk' && !d.file.startsWith('proc:')) loadModel(d.file).catch(() => {}); // in parallel with the character, not after it
    const runner = m === 'walk' ? await buildRunner().catch((e) => { console.warn('runner', e); return null; }) : null; if (token !== vehicleToken) return;
    // riders on boards / bikes / scooters are the same detailed character (seated: UAL Driving_Loop, standing: Idle_Loop)
    const riderBody = (d.rider || CREW[m]) && m !== 'walk' ? await buildRunner().catch((e) => { console.warn('rider', e); return null; }) : null; if (token !== vehicleToken) return;
    const g = runner ? { scene: runner } : d.file === 'proc:chinook' ? { scene: chinookClone() } : await loadModel(d.file); if (token !== vehicleToken) return;
    const w = d.rider && !runner && !riderBody ? await loadModel(VEHICLES.walk.file) : null; if (token !== vehicleToken) return;
    def = d; mode = m; rideBody = HANDLING[m] ? createBody(HANDLING[m]!) : AIR_HANDLING[m] ? createBody(AIR_HANDLING[m]!) : null;
    const group = new THREE.Group(); const tiltG = new THREE.Group(); group.add(tiltG);
    const b = runner ?? (SkeletonUtils.clone(g.scene) as THREE.Object3D); tiltG.add(b);
    if (!runner) { const ks: THREE.Object3D[] = []; b.traverse((n) => { if (/^kickstand/i.test(n.name) && !/^kickstand/i.test(n.parent?.name ?? '')) ks.push(n); }); for (const n of ks) n.removeFromParent(); } // David: no kickstand on the bikes (every view; counts toward neither bbox nor shadows)
    if (def.stretch) { // limo: stretch the body, push the axles apart
      b.traverse((n: any) => { if (n.isMesh && !/wheel|caliper|brake|tire|rim/i.test(n.name) && !/wheel_/i.test(n.parent?.name || '')) { n.scale.z *= def.stretch!; n.position.z *= def.stretch!; } });
      ['wheel_FL', 'wheel_FR', 'caliper_FL', 'caliper_FR', 'steer_FL', 'steer_FR', 'wheel_RL', 'wheel_RR', 'caliper_RL', 'caliper_RR'].forEach((nm) => { const x = b.getObjectByName(nm); if (x) x.position.z *= def.stretch!; });
    }
    if (def.rot) b.rotation.set(def.rot[0], def.rot[1], def.rot[2]);
    if (def.scale) b.scale.multiplyScalar(def.scale);
    { b.updateMatrixWorld(true); const bb = new THREE.Box3().setFromObject(b); const c = bb.getCenter(new THREE.Vector3());
      b.position.x -= c.x; b.position.z -= c.z; b.position.y -= bb.min.y; const sz = bb.getSize(new THREE.Vector3());
      dim = { w: m === 'walk' ? 0.62 : Math.max(sz.x, 0.3), h: def.rider && m !== 'walk' ? Math.max(sz.y, 1.75) : sz.y, len: Math.max(sz.z, 0.3) }; }
    gp = goldPlan(goldLevel, m === 'walk' || (!d.air && d.wheelR != null && hasTrim(b))); if (m === 'walk') { rimGoldU.value = gp.glow; outfitU.goldBody.value = gp.body; outfitU.goldShoe.value = gp.trim ? 1 : 0; outfitU.goldGlow.value = gp.glow; }
    finishVehicle(b); paintVehicle(b);
    if (CREW[m]) b.traverse((n: any) => { // tinted (cars too, so the SUV / limo driver shows): see-through canopy / cockpit glass so the pilot shows
      if (!n.isMesh || !/canopy|glass/i.test(n.name + ' ' + (n.parent?.name || ''))) return;
      const tint = (m0: THREE.Material) => { const c = m0.clone() as THREE.MeshStandardMaterial; ownedMats.add(c); c.transparent = true; c.opacity = 0.32; c.depthWrite = false; if (c.color) c.color.lerp(new THREE.Color(0x9ab8ff), 0.5); c.metalness = Math.min(c.metalness ?? 0, 0.3); return c; };
      n.material = Array.isArray(n.material) ? n.material.map(tint) : tint(n.material); });
    spinners = (def.spin ?? []).map((s) => ({ o: b.getObjectByName(s.name)!, axis: s.axis, rate: s.rate, wheel: /wheel|crank/.test(s.name) })).filter((s) => s.o);
    crankArm = m === 'bike' || m === 'roadbike' ? b.getObjectByName('cranks') ?? null : null; if (crankArm) { crankArm.userData.rx0 = crankArm.rotation.x; spinners = spinners.filter((s) => s.o !== crankArm); } // bikes: the crank arms turn with the legs (crank), not the wheels
    steerNodes = ['steer_FL', 'steer_FR', 'fork', 'handlebar', 'steering'].map((n) => b.getObjectByName(n)).filter(Boolean) as THREE.Object3D[];
    steeringWheel = b.getObjectByName('steering_wheel') ?? null;
    pedals = ['pedal_L', 'pedal_R'].map((n) => b.getObjectByName(n)).filter(Boolean) as THREE.Object3D[]; cranks = b.getObjectByName('cranks') ?? null;
    hidden = []; if (def.hide) b.traverse((n) => { if (def.hide!.test(n.name)) hidden.push(n); });
    for (const n of steerNodes) n.userData.q0 = n.quaternion.clone(); if (steeringWheel) steeringWheel.userData.q0 = steeringWheel.quaternion.clone();
    for (const p of pedals) p.userData.q0 = p.quaternion.clone();
    carClipL = null; mixer = null; rider = null; rig = null; qRun = null; boardFeet = null; riderKind = def.rider ?? null; for (const k in bones) delete bones[k];
    if (runner) {
      const clips = runner.animations; const find = (n: string) => THREE.AnimationClip.findByName(clips, n);
      const idleC = find('Idle_Loop') ?? clips[0], runC = find('Jog_Fwd_Loop') ?? clips[0], sprC = find('Sprint_Loop');
      const cycle = measureStride(runner, runC); const scycle = sprC ? measureStride(runner, sprC) : cycle * 1.3;
      mixer = new THREE.AnimationMixer(runner); const idle = mixer.clipAction(idleC); const run = mixer.clipAction(runC); const sprint = sprC ? mixer.clipAction(sprC) : null;
      idle.play(); run.play(); sprint?.play(); idle.setEffectiveWeight(1); run.setEffectiveWeight(0); sprint?.setEffectiveWeight(0);
      qRun = { idle, run, sprint, dur: runC.duration, sdur: sprC?.duration ?? 1, cycle, scycle, w: 0 }; runCycleM = cycle; rider = runner; pose = {};
    } else if (riderBody) {
      const r = riderBody; const crew = CREW[m]; const sit = def.rider === 'sit' || !!crew; const s0 = SEAT[m] ?? { y: 0.15, z: 0 };
      const clip = THREE.AnimationClip.findByName(r.animations, sit ? 'Driving_Loop' : 'Idle_Loop') ?? r.animations[0];
      mixer = new THREE.AnimationMixer(r); mixer.clipAction(clip).play(); mixer.setTime(0.2);
      if (s0.yaw && !crew) r.rotation.y = s0.yaw; tiltG.add(r); tiltG.updateMatrixWorld(true);
      const pelvisZ = () => { r.updateMatrixWorld(true); const pel = r.getObjectByName('pelvis'); return pel ? tiltG.worldToLocal(new THREE.Vector3().setFromMatrixPosition(pel.matrixWorld)).z - r.position.z : 0; };
      const pelvisY = () => { r.updateMatrixWorld(true); const pel = r.getObjectByName('pelvis'); return pel ? new THREE.Vector3().setFromMatrixPosition(pel.matrixWorld).y - new THREE.Vector3().setFromMatrixPosition(r.matrixWorld).y : 0.5; };
      if (crew) { // driver behind the wheel / pilot in the cockpit
        r.position.set(0, 0, 0); const py = pelvisY(); const seat = crewSeat(m, b, tiltG); r.position.set(seat.x, seat.y - py, seat.z);
        { // clear the roof: the head (top of the hair ~22 cm above the head bone) must stay under the real roof lining just above it
          r.updateMatrixWorld(true); const hb = r.getObjectByName('Head'); const hp = hb ? tiltG.worldToLocal(hb.getWorldPosition(new THREE.Vector3())) : null;
          const roof = hp ? ceilingY(b, tiltG, hp.x, hp.y - 0.25, hp.z) ?? seat.roof : seat.roof;
          if (hp && roof != null) { const over = hp.y + 0.22 - (roof - 0.02);
            if (over > 0) { const drop = Math.min(over, 0.12); r.position.y -= drop; if (over > drop) r.rotation.x = -Math.min(0.45, Math.asin(Math.min(1, (over - drop) / 0.75))); } } }
      } else if (sit) { r.position.set(0, 0, 0); const py = pelvisY(); const z0 = s0.z - 0.05, y0 = SADDLE[m] ?? 0.9; const sd = saddleOf(b, tiltG, z0);
        // the saddle top found near the tuned seat spot (pelvis bone ~9 cm above it); the tuned table if the probe disagrees
        const ok = sd && Math.abs(sd.y + 0.09 - y0) < 0.14; const pz = pelvisZ(); const pedal = m === 'bike' || m === 'roadbike' ? 0.05 : 0; r.position.set(0, (ok ? sd!.y + 0.09 : y0) - py - pedal, (ok ? sd!.z - 0.03 : z0) - pz); }
      else r.position.set(0, s0.y - (m === 'kick' ? 0.02 : 0.05), s0.z); // knees a touch bent on the deck
      pose = {}; rider = r; rig = null;
      try { rig = riderRig(m, r, b, tiltG);
        if (crew && !CREW[m]!.glass) { // slide the driver's seat up until the hands reach the rim comfortably, then lean if still short
          for (let i = 0; i < 24 && rig.armShort() > 0; i++) { r.position.z += 0.04; r.updateMatrixWorld(true); } }
        if (def.rider === 'sit') { const z1 = r.position.z; for (let i = 0; i < ((globalThis as any).__rigSlide ?? 7) && rig.armShort() > 0.03; i++) { r.position.z += 0.03; r.updateMatrixWorld(true); } }
        rig.fitLean((globalThis as any).__rigLeanMax ?? (crew ? 0.35 : m === 'sportbike' ? 0.95 : m === 'moped' ? 0.4 : m === 'roadbike' ? 1.2 : 0.6), (globalThis as any).__rigReach ?? (def.rider === 'sit' ? 0.5 : 0)); // relaxed cruising caps: torso more upright, head level (rig.ts applyLean); David, Nov 26 12:45 AM
        if (boardFeet) { for (let it = 0; it < 3; it++) { rig.solve(0, false); if (!fixSoles()) break; } soleCal = 6; }
      } catch (e) { console.warn('rig', e); rig = null; }
      carClipL = null; // enclosed car (no glass part): clip the legs / shoes below the car's floor, whatever the seat height
      if (crew) { try { // every enclosed ride with a driver / pilot (cars, limo, heli, planes, jets)
        let floorY = Infinity; b.updateMatrixWorld(true); tiltG.updateMatrixWorld(true);
        b.traverse((n: any) => { if (!n.isMesh || /wheel|tire|tyre|rim|brake|caliper|steering|seat|interior|glass|window|canopy|cockpit|skid|gear|strut|rotor|blade|prop|ski|pylon|antenna/i.test(n.name + ' ' + (n.parent?.name || ''))) return; const bb = rideBox(n, tiltG); if (bb.max.y - bb.min.y > 0.06 && bb.getSize(new THREE.Vector3()).x > 0.5) floorY = Math.min(floorY, bb.min.y); });
        if (Number.isFinite(floorY)) { const clipY = floorY + 0.08; carClipL = new THREE.Plane(new THREE.Vector3(0, 1, 0), -clipY);
          r.traverse((n: any) => { if (!n.isMesh) return; const ms = (Array.isArray(n.material) ? n.material : [n.material]).map((m: THREE.Material) => { const c = m.clone(); c.clippingPlanes = [carClipW]; return c; }); n.material = Array.isArray(n.material) ? ms : ms[0]; }); }
      } catch (e) { console.warn('car clip', e); } }
    } else if (def.rider && w) {
      const r = m === 'walk' ? b : (SkeletonUtils.clone(w.scene) as THREE.Object3D);
      if (r !== b) { const s = SEAT[m] ?? { y: 0.15, z: 0 }; r.position.set(0, s.y, s.z); if (s.yaw) r.rotation.y = s.yaw; tiltG.add(r); }
      r.traverse((n) => { if (/^(thigh|calf|foot|toe|upperarm|forearm|hand|spine|chest|neck|head|hips)/.test(n.name) && !(n as any).isMesh) { bones[n.name] = n; n.userData.q0 = n.quaternion.clone(); } });
      mixer = new THREE.AnimationMixer(r);
      const clip = THREE.AnimationClip.findByName(w.animations, 'idle'); if (clip) mixer.clipAction(clip).play();
      pose = m === 'walk' ? {} : (POSES[m] ?? POSES.bike ?? {});
      rider = r;
      if (m === 'walk') measureRun(r);
    }
    body = b; tilt = tiltG;
    try { tiltG.updateMatrixWorld(true); const bx = rideBox(b, tiltG); modelBox = Number.isFinite(bx.min.x) ? bx : null; } catch { modelBox = null; }
    group.rotation.y = Math.PI; // face away from the camera
    // light glows / engine flames / contrails
    glows.length = 0; flames.length = 0; trails.length = 0;
    const isCar = !def.rider && !def.air;
    const rocketish = m === 'rocket' || m === 'spaceplane';
    for (const p of def.tail ?? []) {
      // low chase camera looks almost down the rocket's tail: keep the exhaust dim and compact so it does not bloom over the body
      const s = new THREE.Sprite(additive(m === 'rocket' ? new THREE.Color(1.05, 0.7, 0.35) : rocketish || m === 'jet' ? new THREE.Color(2.6, 1.6, 0.6) : new THREE.Color(2.8, 0.12, 0.25)));
      s.position.set(p[0], p[1], p[2]); if (m === 'rocket') { s.position.set(0, dim.h * 0.5, -dim.len * 0.5 - 0.5); group.add(s); } else b.add(s);
      s.scale.set(isCar ? 0.55 : m === 'rocket' ? 0.95 : rocketish ? 1.1 : 0.4, isCar ? 0.3 : m === 'rocket' ? 1.15 : rocketish ? 1.1 : 0.3, 1); glows.push(s);
      const f = new THREE.Sprite(additive(m === 'rocket' ? new THREE.Color(0.55, 0.85, 1.25) : new THREE.Color(0.6, 1.4, 3.2), glowTex, 0));
      f.position.set(p[0], p[1] - 0.2 * (isCar ? 1 : 0), p[2] - 0.35); f.scale.set(0.5, 0.5, 1);
      if (m === 'rocket') { f.position.set(0, dim.h * 0.5, -dim.len * 0.5 - 1.5); f.scale.set(1.15, 1.35, 1); group.add(f); } else if (m === 'spaceplane') { f.position.set(p[0], p[1], p[2] - 1.2); f.scale.set(2, 3, 1); b.add(f); } else b.add(f);
      flames.push(f);
    }
    if ((m === 'sportbike' || m === 'moped') && def.tail?.length) { // t1171u: bikes keep compact tail lamp; cars use flush-inset housing LEDs in enhanceRunVehicleDetail (zero fender protrusion)
      const tailBarMat = new THREE.MeshBasicMaterial({ color: 0xff1c32, toneMapped: false }); ownedMats.add(tailBarMat);
      for (const p of def.tail) {
        const bar = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.055, 0.04), tailBarMat);
        bar.position.set(p[0], p[1], p[2] + 0.02); b.add(bar);
      }
    }
    if (def.air) { // t1171u: removed floating red/green wingtip sprites; keep clean jet afterburner cones on jets/rockets only
      if (m === 'jet' || m === 'fighter' || m === 'spaceplane' || m === 'rocket') {
        const abMat = new THREE.MeshBasicMaterial({ color: 0x38b6ff, transparent: true, opacity: 0.72, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }); ownedMats.add(abMat);
        const coneG = new THREE.ConeGeometry(m === 'rocket' ? 0.55 : 0.32, m === 'rocket' ? 2.4 : 1.5, 12, 1, true); coneG.rotateX(-Math.PI / 2);
        for (const p of def.tail ?? []) {
          const cone = new THREE.Mesh(coneG, abMat);
          if (m === 'rocket') { cone.position.set(0, dim.h * 0.5, -dim.len * 0.5 - 1.2); group.add(cone); }
          else { cone.position.set(p[0], p[1], p[2] - 0.75); b.add(cone); }
        }
      }
    }
    if (def.wheelR && !def.air && m !== 'walk') for (const p of headGlowSpots(b)) { // lit head lamps glow (seen in the garage / menu orbit)
      const s = new THREE.Sprite(additive(new THREE.Color(2.2, 2.0, 1.7), glowTex, 0.85)); s.position.copy(p); s.scale.set(isCar ? 0.6 : 0.4, isCar ? 0.36 : 0.4, 1); b.add(s); glows.push(s); }
    for (const p of def.contrail ?? (m === 'rocket' ? [[0, 0, 0] as V3] : [])) {
      const tr = new THREE.Mesh(trailGeo, new THREE.MeshBasicMaterial({ map: streakTex, color: m === 'rocket' ? new THREE.Color(0.85, 0.75, 0.7) : new THREE.Color(1.3, 1.25, 1.5), transparent: true, opacity: m === 'rocket' ? 0.16 : 0.32, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, side: THREE.DoubleSide }));
      // +X rotation: trail extends along model -Z, behind the engines. The previous -X rotation streamed the ribbons out the nose (David, Nov 29).
      // Rocket: attach at the tail (the old z-20 offset only made sense when the ribbon grew forward toward the body).
      if (m === 'rocket') { tr.position.set(0, dim.h * 0.5, -dim.len * 0.5); tr.rotation.x = Math.PI / 2; tr.scale.set(0.7, 28, 1); group.add(tr); } else { tr.position.set(p[0], p[1], p[2]); tr.rotation.x = Math.PI / 2; tr.scale.set(0.9, 28, 1); b.add(tr); }
      trails.push(tr);
    }
    // fewer draw calls (3D upgrade perf): bake the parts that never move on their own into one mesh per material
    if (m !== 'walk' && !(globalThis as any).__roadNoMerge) { try { const mr = mergeStatic(b, [...spinners.map((s) => s.o), crankArm, ...steerNodes, steeringWheel, ...pedals, cranks, ...hidden, rider, ...glows, ...flames, ...trails], new Set(blinkers.map((x) => x.m)));
      lastMerge = { ride: m, ...mr }; } catch (e) { console.warn('ride merge', e); } }
    rotorDiscs.length = 0; rotorRate = 0; rotorRpm = 1;
    if (def.air && !worldLite) for (const s of spinners) { /* Low: no blur discs (one transparent fill per rotor) */ if (s.wheel || !/rotor|propeller/i.test(s.o.name)) continue; const d = rotorDisc(s.o, s.axis); if (d) { rotorDiscs.push(d); rotorRate = Math.max(rotorRate, Math.abs(s.rate)); } }
    group.add(goldG); group.traverse((n) => n.layers.set(RIDE_LAYER)); goldLight.layers.enableAll();
    if (tcfg.shadow > 0) group.traverse((n: any) => { if (n.isMesh && !n.isSprite) { const ms = Array.isArray(n.material) ? n.material : [n.material]; n.castShadow = ms.every((m: any) => m && !m.transparent && m.blending !== THREE.AdditiveBlending); } });
    // warm-up (perf audit): the new ride's shaders compile (in parallel where the GPU driver allows) and its textures upload
    // BEFORE it is shown, in every fog / light state it will be drawn in, so a first appearance or the first drive after a
    // switch never compiles mid-frame; the old ride stays on screen meanwhile
    const _swT0 = performance.now();
    if (!warmedRideModes.has(m)) {
      await warmUp(group, false);
      if (token !== vehicleToken) return;
      warmedRideModes.add(m);
    }
    const _swMs = +(performance.now() - _swT0).toFixed(1);
    switchLatencies.push(_swMs);
    if (switchLatencies.length > 20) switchLatencies.shift();
    if (swapOld) swapEnd();
    const old = vehicle, oldMode = vehicleMode;
    if (old && runOn && camInit) { /* t1094u: no hard swap: the old ride stays and animates out while the new one animates in (swapTick) */ swapOld = old; swapOldMode = oldMode; swapOldS = old.scale.x; swapNewS = group.scale.x; swapT = 0; }
    else if (old) { root.remove(old); releaseRide(old); }
    vehicle = group; vehicleMode = m; root.add(group); shadowDirty = true;
    if (vehicle) { try { enhanceRunVehicleDetail(vehicle, def); } catch {} }
    if (vehicle && !def.rider && mode !== 'walk' && !def.air) { try { vehicle.userData._lightRig = attachVehicleLightRig(vehicle, -1); } catch {} }
    frameCamera(!(runOn && camInit)); if (shadowOn) setShadowExtent(dim.len);
    validateSceneLights(scene, () => 0, 'road-to-riches'); /* after frameCamera: the extent of the NEW ride (the car's extent left a dark square under the runner) */ frame(0);
    // once, after the first ride is up: every effect that only appears mid-drive (coins, the boost coin, bursts, flyers,
    // sparks, nitro, warp lines, glows) gets its shaders compiled now, on the menu / first question, not on first use
    if (!warmedFx) {
      warmedFx = true;
      setTimeout(() => {
        void warmUpSliced(scene);
        // t1155u: background-preload common Road to Riches vehicles so switching is instant & non-blocking
        for (const rm of ['sports', 'heli', 'muscle', 'suv', 'egt', 'propplane', 'gwagon', 'limo', 'jet', 'sportbike'] as RideId[]) {
          const rd = VEHICLES[rm] as any;
          const fn = rd?.file ?? rd?.glb;
          if (fn) void fetch(base + 'models/' + fn).catch(() => null);
        }
      }, 400);
    }
  }


  /** t1165u: Cached close-up visual detail upgrade for Road to Riches cars, helicopter & flying vehicles */
  function enhanceRunVehicleDetail(group: THREE.Object3D, def: VehicleDef) {
    if (group.userData._detailEnhanced) return;
    group.userData._detailEnhanced = true;
    const isAir = !!def.air;
    const isCar = !isAir && !def.rider && def.mode !== 'walk';

    group.traverse((o: any) => {
      if (!o.isMesh || !o.material) return;
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      const next = mats.map((mat: any) => {
        if (!mat || !mat.isMeshStandardMaterial) return mat;
        const nm = ((mat.name || '') + ' ' + (o.name || '')).toLowerCase();
        if (isAir && /(beacon|nav_orb|light_orb|halo|glow_sphere|floating_light)/.test(nm)) {
          o.visible = false;
          return mat;
        }
        if (/glass|window|windshield|canopy/.test(nm)) {
          mat.color?.setHex(0x0d1522);
          mat.roughness = 0.08;
          mat.metalness = 0.25;
          mat.envMapIntensity = 1.8;
          return mat;
        }
        if (/rim|wheel|alloy|chrome|exhaust/.test(nm) && !/tire|tyre|rubber/.test(nm)) {
          mat.metalness = Math.max(mat.metalness ?? 0, 0.88);
          mat.roughness = Math.min(mat.roughness ?? 1, 0.22);
          return mat;
        }
        if (def.paint.some((p) => (mat.name || '').includes(p)) || /paint|body|fuselage/.test(nm)) {
          const phys = new THREE.MeshPhysicalMaterial({
            color: mat.color ? mat.color.clone() : new THREE.Color(0xd8e0ea),
            map: mat.map ?? null,
            normalMap: mat.normalMap ?? null,
            roughnessMap: mat.roughnessMap ?? null,
            metalnessMap: mat.metalnessMap ?? null,
            metalness: isAir ? 0.58 : 0.42,
            roughness: isAir ? 0.26 : 0.20,
            clearcoat: isAir ? 0.72 : 0.96,
            clearcoatRoughness: 0.09,
            envMapIntensity: 1.55,
          });
          phys.name = mat.name;
          return phys;
        }
        return mat;
      });
      o.material = Array.isArray(o.material) ? next : next[0];
    });

    const bb = new THREE.Box3().setFromObject(group);
    const sz = bb.getSize(new THREE.Vector3());
    if (!Number.isFinite(sz.x) || sz.x < 0.3) return;

    if (isCar) {
      const rearZ = bb.max.z - 0.03;
      const rearG = new THREE.Group();
      rearG.name = 'rr_rear_detail';
      const diffuserM = new THREE.MeshStandardMaterial({ color: 0x15171c, roughness: 0.65, metalness: 0.25 });
      const chromeM = new THREE.MeshStandardMaterial({ color: 0xe6ecf5, roughness: 0.14, metalness: 0.96 });
      const tailLedM = new THREE.MeshStandardMaterial({ color: 0xff1e24, emissive: 0xff1218, emissiveIntensity: 2.2, roughness: 0.2 });
      const plateM = new THREE.MeshStandardMaterial({ color: 0xf4f6fa, roughness: 0.45, metalness: 0.1 });

      const diffW = Math.min(sz.x * 0.72, 1.55);
      const diff = new THREE.Mesh(new THREE.BoxGeometry(diffW, 0.18, 0.12), diffuserM);
      diff.position.set(0, bb.min.y + 0.24, rearZ);
      rearG.add(diff);
      for (const fx of [-0.36, -0.12, 0.12, 0.36]) {
        const fin = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.16, 0.15), diffuserM);
        fin.position.set(fx * diffW, bb.min.y + 0.23, rearZ + 0.02);
        rearG.add(fin);
      }
      const exGeo = new THREE.CylinderGeometry(0.055, 0.055, 0.18, 12);
      exGeo.rotateX(Math.PI / 2);
      for (const sx of [-1, 1]) {
        for (const ox of [0, 0.12]) {
          const tip = new THREE.Mesh(exGeo, chromeM);
          tip.position.set(sx * (diffW * 0.36 + ox), bb.min.y + 0.25, rearZ + 0.05);
          rearG.add(tip);
        }
      }
      for (const sx of [-1, 1]) {
        // t1171u: inset flush inside rear body width so taillights NEVER protrude past curved fenders
        const led = new THREE.Mesh(new THREE.BoxGeometry(sz.x * 0.16, 0.075, 0.04), tailLedM);
        led.position.set(sx * sz.x * 0.25, bb.min.y + sz.y * 0.54, rearZ - 0.03);
        rearG.add(led);
      }
      const plate = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.14, 0.025), plateM);
      plate.position.set(0, bb.min.y + sz.y * 0.40, rearZ + 0.01);
      rearG.add(plate);
      group.add(rearG);
    } else if (def.mode === 'heli') {
      const blurM = new THREE.MeshBasicMaterial({ color: 0xcfd8e6, transparent: true, opacity: 0.16, depthWrite: false, side: THREE.DoubleSide });
      for (const rName of ['front_rotor', 'rear_rotor', 'rotor_front', 'rotor_rear']) {
        const rNode = group.getObjectByName(rName);
        if (rNode) {
          const disc = new THREE.Mesh(new THREE.RingGeometry(0.5, 3.8, 28), blurM);
          disc.rotation.x = -Math.PI / 2;
          rNode.add(disc);
        }
      }
    }
  }

  // ---- camera framing per view
  /**
   * Every ride is centred in the clear band of the screen the UI leaves free (setBand: top/bottom as fractions of the
   * height, measured from the real layout per screen state), so no card, keypad, banner or gauge covers it
   * (David, Nov 25 1:11 PM).
   * FLYING: a third-person chase camera behind and a little above the aircraft; the world below is drawn by the plate
   * shader from the ride's height (FLY.hgt, in city blocks) under the horizon this camera pitch gives, with the zone's
   * painting shrunk to FLY.s far ahead. Helicopter lowest, then the personal plane, jets, the spaceplane at the edge
   * of space, and the rocket highest of all (black sky, curved glowing limb).
   */
  // alt / v: the real 3D world below (world.ts) — flight height in metres and how fast it streams past (m/s); the
  // spaceplane and rocket are above it all: there the shader's whole Earth (limb, cloud deck, city lights) takes over
  const FLY: Partial<Record<RideId, { s: number; hgt: number; cloud: number; space: number; e: number; wf: number; hzMin?: number; alt?: number; v?: number }>> = {
    heli: { s: 0.62, hgt: 3, cloud: 0.12, space: 0, e: 0.13, wf: 0.92, alt: AIR_STREAM.heli!.alt, v: AIR_STREAM.heli!.v },
    propplane: { s: 0.46, hgt: 10, cloud: 0.3, space: 0, e: 0.14, wf: 0.8, alt: AIR_STREAM.propplane!.alt, v: AIR_STREAM.propplane!.v },
    jet: { s: 0.62, hgt: 3, cloud: 0.12, space: 0, e: 0.13, wf: 0.74, alt: AIR_STREAM.jet!.alt, v: AIR_STREAM.jet!.v }, // heli height + pace (David, Nov 28 1:41 PM)
    fighter: { s: 0.2, hgt: 75, cloud: 0.45, space: 0, e: 0.15, wf: 0.68, alt: AIR_STREAM.fighter!.alt, v: AIR_STREAM.fighter!.v },
    spaceplane: { s: 0.62, hgt: 3, cloud: 0.12, space: 0, e: 0.13, wf: 0.8, alt: AIR_STREAM.spaceplane!.alt, v: AIR_STREAM.spaceplane!.v },
    rocket: { s: 0.62, hgt: 3, cloud: 0.12, space: 0, e: 0.13, wf: 0.7, alt: AIR_STREAM.rocket!.alt, v: AIR_STREAM.rocket!.v },
  };
  const FLY_ALT = 80; // m: where aircraft sit in the 3D scene (road-level objects are hidden while flying)
  let bandT = 0.3, bandB = 0.84;
  const flyT = { k: 0, hz: PLATE_HORIZON, sc: 1, hgt: 3, cloud: 0, space: 0 }; const flyC = { ...flyT }; let scroll = 0;
  let worldOn = false; const fog = new THREE.Fog(new THREE.Color().setRGB(0.4, 0.19, 0.5, THREE.SRGBColorSpace), 100, 2000);
  const camBaseP = new THREE.Vector3(), camBaseR = new THREE.Euler(0, 0, 0, 'YXZ'); let groundWorld = false;
  // idle / menu / garage / question framing: centre the ride's projected silhouette (its bounding box on screen, tail and rotors included)
  // on the screen, not its model origin: a heli with a long tail, a stretch limo, a rocket all sit in the middle of the phone
  let modelBox: THREE.Box3 | null = null; const cbV = new THREE.Vector3();
  function centerRide() {
    root.position.x = 0; if (!vehicle || !modelBox || view === 'chase') return;
    for (let it = 0; it < 3; it++) {
      vehicle.rotation.y = Math.PI + carYaw; vehicle.position.set(0, 0, 0); root.updateMatrixWorld(true); camera.updateMatrixWorld(true);
      let lo = 9, hi = -9, depth = 0;
      for (let i = 0; i < 8; i++) { cbV.set(i & 1 ? modelBox.max.x : modelBox.min.x, i & 2 ? modelBox.max.y : modelBox.min.y, i & 4 ? modelBox.max.z : modelBox.min.z); vehicle.localToWorld(cbV); depth += camera.position.distanceTo(cbV) / 8; cbV.project(camera); lo = Math.min(lo, cbV.x); hi = Math.max(hi, cbV.x); }
      const ndc = (lo + hi) / 2; if (Math.abs(ndc) < 0.004) break;
      root.position.x -= ndc * Math.tan((camera.fov * Math.PI) / 360) * camera.aspect * depth;
    }
  }
  // Smooth hand-offs (question <-> chase, menu <-> question, garage): the framing the layout asks for is a TARGET; the base camera, the
  // ride's yaw and its centring offset ease to it over ~0.65 s (smoothstep, driven by dt: frame-rate independent, no allocations per frame)
  // runner chase on a full-width multi-lane road (7 x 3.57 m foot / car, 5 x 5 m heli): the camera follows the runner only part of the
  // way across and stands far enough back that the whole carriageway (+-12.5 m) fits a portrait phone a short way ahead of the ride
  const RUN_CAM = { follow: 0.92, edge: 12.5, aheadAir: 22, thH: 0.42, foot: { dd: 5.6, h: 2.52, pitch: 0.09, fov: 58 } as { dd: number; h: number; pitch: number; fov?: number }, car: { dd: 9.2, h: 4.15, pitch: 0.175, fov: 62 } as { dd: number; h: number; pitch: number; fov?: number } /* v5 cinematic: modern close third-person chase camera — player vehicle prominently framed in lower-middle with clear road & lane sightlines */, ...((globalThis as any).__runCam || {}) };
  // portrait phones: widen the runner's vertical FOV so the horizontal half-angle reaches tan = RUN_CAM.thH (the 25 m road fits near the ride)
  const runFov = () => { if ((def as any)?.rider || mode === 'walk') return RUN_CAM.foot.fov ?? 58; if ((def as any)?.air) return chaseBaseFov(camera.aspect); if (RUN_CAM.car.fov) return RUN_CAM.car.fov; return Math.min(72, Math.max(50, (2 * Math.atan(RUN_CAM.thH / Math.max(0.35, camera.aspect)) * 180) / Math.PI)); };
  // t1094u ride swap: one ease-in-out over SWAP_S. walk -> ride: the ride rolls in under the runner from behind while the runner
  // shrinks into it; ride -> walk: the runner grows out of it while a car accelerates away ahead / a heli lifts off and away;
  // ride -> ride: the old one peels off ahead and up, the new one rolls in. Pure transforms: no material or shader change mid-blend.
  let swapT = 1, swapOld: THREE.Object3D | null = null, swapOldMode: RideId | null = null, swapOldS = 1, swapNewS = 1, vehicleMode: RideId | null = null; const SWAP_S = 0.20; /* t1155u: crisp ~200ms non-blocking in-place vehicle swap */
  const warmedRideModes = new Set<RideId>();
  const switchLatencies: number[] = [];
  (globalThis as any).__rrSwitchLatencyMs = switchLatencies;
  const isWalkM = (mm: RideId | null) => mm === 'walk' || !!(mm && (VEHICLES as any)[mm]?.rider);
  function swapEnd() { if (swapOld) { root.remove(swapOld); releaseRide(swapOld); } swapOld = null; swapT = 1; if (vehicle) vehicle.scale.setScalar(swapNewS); }
  function swapTick(dt: number) { if (swapT >= 1 || !vehicle) return; swapT = Math.min(1, swapT + dt / SWAP_S); const k = swapT * swapT * (3 - 2 * swapT); const inWalk = isWalkM(vehicleMode), outWalk = isWalkM(swapOldMode);
    if (inWalk) { vehicle.scale.setScalar(swapNewS * Math.max(0.02, Math.min(1, k * 1.25))); } else { const airIn = !!(VEHICLES as any)[vehicleMode as any]?.air; if (airIn) { vehicle.scale.setScalar(swapNewS * (0.3 + 0.7 * k)); /* t1095u: the heli grows out of the runner's spot while the camera pulls back (a full-size heli 3 m in front of the foot camera filled the screen) */ } else { vehicle.position.z += 3.5 * (1 - k) * (1 - k); /* rolls in from just behind the runner (never through the camera) */ vehicle.scale.setScalar(swapNewS); } }
    if (swapOld) { const air = !!swapOldMode && !!(VEHICLES as any)[swapOldMode]?.air; swapOld.position.set(vehicle.position.x, outWalk ? vehicle.position.y + 0.6 * k : (air ? runY + 22 * k * k : vehicle.position.y), outWalk ? 0 : -70 * k * k); if (outWalk) swapOld.scale.setScalar(swapOldS * Math.max(0.02, 1 - k * 1.3)); }
    if (swapT >= 1) swapEnd(); }
  const CAM_EASE_S = 0.65; let camEaseT = 1, camInit = false, rootXT = 0, carYawV = Number.NaN;
  const camFromP = new THREE.Vector3(), camToP = new THREE.Vector3(), camFromR = new THREE.Euler(0, 0, 0, 'YXZ'), camToR = new THREE.Euler(0, 0, 0, 'YXZ');
  const airFollow = new THREE.Vector3(), airLook = new THREE.Vector3(), airCamP = new THREE.Vector3(), airCamL = new THREE.Vector3();
  const airTmpP = new THREE.Vector3(), airTmpL = new THREE.Vector3(), airFromP = new THREE.Vector3();
  const airFromQ = new THREE.Quaternion(), airToQ = new THREE.Quaternion();
  let airCamActive = false, airBlend = 1;
  function runnerAirOffsets() {
    const w = Math.max(1, dim.w), len = Math.max(1, dim.len), h = Math.max(1, dim.h);
    // Match Open World's steady low-speed framing; the runner's constant high speed must not pull the camera away.
    return chaseCameraOffsets(w, len, h, Math.max(0.5, Math.min(w, len) * 0.5, 1.4), 0);
  }
  function frameCamera(hard = false) {
    const wasAir = airCamActive;
    const previousP = camera.position.clone(), previousQ = camera.quaternion.clone();
    const rx = root.position.x; frameCamera0();
    const nowAir = runOn && view === 'chase' && !!def.air && !!FLY[mode];
    if (wasAir && !nowAir) {
      airCamActive = false;
      camBaseP.copy(previousP); camBaseR.setFromQuaternion(previousQ, 'YXZ');
    }
    if (nowAir && (!wasAir || hard)) {
      airBlend = hard || !camInit ? 1 : 0;
      airFromP.copy(previousP); airFromQ.copy(previousQ);
      if (hard) airCamActive = false;
    }
    centerRide(); rootXT = root.position.x;
    if (hard || !camInit) { camInit = true; camEaseT = 1; camBaseP.copy(camera.position); camBaseR.copy(camera.rotation); carYawV = carYaw; return; }
    camFromP.copy(camBaseP); camFromR.copy(camBaseR); camToP.copy(camera.position); camToR.copy(camera.rotation); camEaseT = 0;
    camera.position.copy(camBaseP); camera.rotation.copy(camBaseR); root.position.x = rx;
  }
  const easeCamera = (dt: number) => {
    if (dt <= 0) { if (camEaseT >= 1) { root.position.x = rootXT; carYawV = carYaw; } return; }
    const kx = 1 - Math.exp(-dt * 6); root.position.x += (rootXT - root.position.x) * kx;
    if (Number.isNaN(carYawV)) carYawV = carYaw; { let d = carYaw - carYawV; d = ((d + Math.PI) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI) - Math.PI; carYawV += d * (1 - Math.exp(-dt * 5)); }
    if (camEaseT < 1) { camEaseT = Math.min(1, camEaseT + dt / (runOn ? SWAP_S : CAM_EASE_S)); const k = camEaseT * camEaseT * (3 - 2 * camEaseT); camBaseP.lerpVectors(camFromP, camToP, k); camBaseR.set(camFromR.x + (camToR.x - camFromR.x) * k, camFromR.y + (camToR.y - camFromR.y) * k, camFromR.z + (camToR.z - camFromR.z) * k, 'YXZ'); }
  };
  function frameCamera0() {
    if (worldOn || camera.near !== 0.1) { worldOn = false; camera.near = 0.1; camera.far = 1500; camera.updateProjectionMatrix(); }
    groundWorld = false;
    if (runOn && view === 'chase') { camera.fov = runFov(); camera.updateProjectionMatrix(); }
    const aspect = camera.aspect, fovV = (camera.fov * Math.PI) / 180, th = Math.tan(fovV / 2), thH = th * aspect;
    if (view === 'garage') {
      const hy = 0.24, pitch = Math.atan((0.5 - hy) * 2 * th);
      const stance0 = def.rider && !CREW[mode] ? SEAT[mode]?.yaw ?? 0 : 0; const turn0 = (globalThis as any).__garageYaw?.[mode] ?? GARAGE_TURN[mode] ?? 0; const yaw0 = (stance0 ? -0.35 - stance0 : -0.6) + turn0 - Math.PI;
      // the width the ride really covers on screen once turned (a long thin rocket / limo is wider than its box): never wider than ~90% of the screen
      const turnedW = dim.w * Math.abs(Math.cos(yaw0)) + dim.len * Math.abs(Math.sin(yaw0));
      const size = Math.max(dim.w / (2 * thH * (def.air ? 0.8 : 0.4)), dim.h / (2 * th * (def.air ? 0.22 : 0.2)), dim.len * (def.air ? 0.5 : 0.6), turnedW / (2 * thH * 0.9 * 0.95));
      const dd = size * 0.95, contact = def.air ? 0.36 : 0.4;
      // facing the viewer (David 9:41 PM): a front three-quarter view of the ride; board riders stand sideways on the deck,
      // so the deck turns until the rider's chest faces the camera
      const stance = def.rider && !CREW[mode] ? SEAT[mode]?.yaw ?? 0 : 0; const turn = (globalThis as any).__garageYaw?.[mode] ?? GARAGE_TURN[mode] ?? 0; carYaw = (stance ? -0.35 - stance : -0.6) + turn - Math.PI;
      const h = Math.max(0.3, (contact - hy) * 2 * th * dd); alt = 0; camH = h;
      camera.position.set(0, h, dd); camera.rotation.set(-pitch, 0, 0); root.position.set(0, 0, 0);
      Object.assign(flyT, { k: 0, hz: PLATE_HORIZON, sc: 1, cloud: 0, space: 0 });
      return;
    }
    const t0 = Math.min(0.86, Math.max(0.04, bandT)), b0 = Math.min(0.98, Math.max(t0 + 0.12, bandB));
    const cy = (t0 + b0) / 2;
    carYaw = view === 'menu' ? Math.PI + 0.5 : view === 'finale' ? 0.25 : 0.02;
    const side = Math.abs(Math.sin(carYaw));
    const fc = def.air ? FLY[mode] : undefined;
    if (fc) {
      // idle / start screens (menu, finale): the aircraft sits in the upper part of the clear band, smaller, so it stays clear above the bottom
      // HUD (zone label, RESUME / PLAY) and the side cards, the way cars stand clear above it. Low flight only matters during the drive.
      const idleAir = view === 'menu' || view === 'finale';
      const hf = idleAir ? Math.min(0.27, (b0 - t0) * 0.6) : Math.min(0.38, (b0 - t0) * 0.82), e = runOn ? Math.max(fc.e, 0.24) : fc.e; const cyA = idleAir ? t0 + (b0 - t0) * 0.42 : cy + 0.04;
      const wProj = dim.w * (1 - side) + dim.len * side;
      const hProj = dim.h * Math.cos(e) + dim.len * Math.sin(e) * (1 - side);
      const wf = view === 'question' ? fc.wf * 0.8 : idleAir ? fc.wf * 0.82 : runOn ? Math.min(fc.wf, 0.68) : fc.wf;
      alt = fc.alt ?? FLY_ALT; flyBase = alt; root.position.set(0, alt, 0); worldOn = !!fc.alt;
      // low flight: a ground-like view distance (the camera rides ~10-20 m up, not 560 m)
      camera.near = 0.3; camera.far = worldOn ? 12000 : 1500; camera.updateProjectionMatrix();
      if (worldOn) { fog.near = 60; fog.far = 1500; }
      let pitch: number;
      if (runOn && view === 'chase') {
        // Same steady chase framing as Open World. The per-frame camera below anchors this to the rendered aircraft.
        const c = runnerAirOffsets();
        pitch = Math.atan2(c.height - c.lookHeight, c.back + c.lookAhead);
        camera.position.set(root.position.x + runX, root.position.y + runY + c.height, c.back);
        camera.rotation.set(-pitch, 0, 0, 'YXZ');
        camH = camera.position.y;
      } else {
        const rawD = Math.max(wProj / (2 * thH * wf), hProj / (2 * th * hf), 2, mode === 'rocket' ? dim.len * 1.6 : 0);
        const D = rawD;
        pitch = e - Math.atan((cyA - 0.5) * 2 * th);
        const yc = alt + dim.h / 2;
        camera.position.set(0, yc + D * Math.sin(e), D * Math.cos(e)); camera.rotation.set(-pitch, 0, 0); camH = camera.position.y;
      }
      Object.assign(flyT, { k: 1, hz: Math.max(fc.hzMin ?? 0, 0.5 - Math.tan(pitch) / (2 * th)), sc: fc.s, hgt: fc.hgt, cloud: fc.cloud, space: fc.space });
      return;
    }
    // on the ground: the ride stands on the bottom of the band; the plate zooms in about its bottom edge only when the
    // band is high (question keypad), so its road still meets the wheels in perspective
    const contact = b0 - 0.025; // a clear margin above whatever sits below the band (keypad, panel, speedo)
    const H = Math.max(0.2, Math.min(PLATE_HORIZON, contact - 0.2));
    const hf = Math.min(view === 'menu' ? 0.26 : 0.22, (b0 - t0) * 0.7);
    const wProj = dim.w * (1 - side) + dim.len * side;
    const wf = def.rider || mode === 'walk' ? 0.3 : view === 'menu' ? 0.62 : 0.46;
    const hProj = dim.h + dim.len * (1 - side) * 0.22; // its height plus the roof / length seen from just above
    const dd = Math.max(Math.max(wProj / (2 * thH * wf), hProj / (2 * th * hf), dim.len * 0.6) * (view === 'menu' ? 1 : def.chaseFit ?? 1)); // chaseFit: drive / chase only (garage + idle keep their fit)
    const pitch = Math.atan((0.5 - H) * 2 * th);
    const h = Math.max(0.3, (contact - H) * 2 * th * dd);
    alt = 0; camH = h;
    if (runOn && view === 'chase') { const rc = def.rider || mode === 'walk' ? RUN_CAM.foot : RUN_CAM.car; camera.position.set(0, rc.h, rc.dd); camera.rotation.set(-rc.pitch, 0, 0); camH = rc.h; } // runner: a fixed high chase, road filling the portrait frame
    else { camera.position.set(0, h, dd); camera.rotation.set(-pitch, 0, 0); }
    root.position.set(0, 0, 0);
    Object.assign(flyT, { k: 0, hz: H, sc: (1 - H) / (1 - PLATE_HORIZON), cloud: 0, space: 0 });
    if (runOn && view === 'chase') { const rc = def.rider || mode === 'walk' ? RUN_CAM.foot : RUN_CAM.car; const hz = 0.5 - Math.tan(rc.pitch) / (2 * th); Object.assign(flyT, { hz, sc: (1 - hz) / (1 - PLATE_HORIZON) }); } // backdrop horizon follows the runner camera's pitch
    // the ride travels down the real 3D road (world.ts) instead of in front of the painting: your lane is under you
    worldOn = true; groundWorld = true; camera.near = 0.1; camera.far = 12000; camera.updateProjectionMatrix(); fog.near = 70; fog.far = 1300;
  }
  /** ease the plate / world toward the framing (a climb when a flight begins, a descent when you land) */
  function updateFly(dt: number, moving: boolean) {
    const ez = dt > 0 ? Math.min(1, dt * 2.2) : 1;
    flyC.k += (flyT.k - flyC.k) * ez; flyC.hz += (flyT.hz - flyC.hz) * ez; flyC.sc *= Math.pow(flyT.sc / flyC.sc, ez);
    flyC.hgt *= Math.pow(flyT.hgt / flyC.hgt, ez); flyC.cloud += (flyT.cloud - flyC.cloud) * ez; flyC.space += (flyT.space - flyC.space) * ez;
    scroll += dt * flyC.hgt * (moving ? 0.09 * (SPACE_STREAM[mode] ?? 1) * (speed / Math.max(0.1, cruiseMps(mode, 0))) * rush * boostSpeedMul(boost) : 0);
    for (const L of layers) { const u = L.uniforms; u.flyK.value = flyC.k; u.hzU.value = flyC.hz; u.scaleU.value = flyC.sc; u.spaceU.value = flyC.space; u.hgtU.value = flyC.hgt; u.cloudU.value = flyC.cloud; u.scrollU.value = scroll; u.aspU.value = camera.aspect; u.w3d.value = worldOn && flyC.k > 0.5 ? 1 : 0; }
  }

  let sizeW = 0, sizeH = 0, sizeDpr = 0;
  function resize() {
    const w = canvas.clientWidth || 390, h = canvas.clientHeight || 844;
    // a view change (question <-> drive <-> garage) only re-frames the camera: re-assigning the canvas size reallocates the
    // drawing buffer and the post targets and forced an extra synchronous frame, a hitch at every transition (perf audit)
    if (w === sizeW && h === sizeH && dpr === sizeDpr) { frameCamera(); return; }
    sizeW = w; sizeH = h; sizeDpr = dpr;
    renderer.setPixelRatio(dpr); renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); post?.setSize(w, h, dpr);
    for (const L of layers) { const tex = L.uniforms.map.value as THREE.Texture | null; const img: any = tex?.image; if (!img) continue; const ia = img.width / img.height, sa = w / h;
      L.uniforms.cover.value.set(sa < ia ? sa / ia : 1, sa < ia ? 1 : ia / sa); }
    frameCamera();
    if (vehicle) frame(0); // setSize clears the canvas: draw now so a resolution step never shows a black frame
  }

  // ---- runner district crossfade (t1089u)
  type ZbSnap = [any, any][]; const ZB_SKY = ['zenith', 'mid', 'haze', 'sunCol', 'mtnCol', 'sunDir', 'clouds', 'mountains', 'islands', 'city', 'stars'], ZB_WORLD = ['ground0', 'ground1', 'town', 'lights']; let ZB_S = 1.6;
  let zb: null | { t: number; fromS: ZbSnap; toS: ZbSnap; fromW: ZbSnap; toW: ZbSnap; fromE: any[]; toE: any[] } = null;
  const skyU = () => (sky.mesh.material as THREE.ShaderMaterial).uniforms as any;
  const zbSnap = (U: any, keys: string[]): ZbSnap => keys.filter((k) => U[k]).map((k) => { const v = U[k].value; return [U[k], v && v.clone ? v.clone() : v]; });
  const zbEnv = () => [fog.color.clone(), world.env.skyHaze.value.clone(), world.env.skyMid.value.clone(), world.env.sunCol.value.clone(), world.env.sunDir.value.clone()];
  const zbLerp = (A: ZbSnap, B: ZbSnap, k: number) => A.forEach(([uu, a], i) => { const b = B[i][1]; if (a && a.isColor) uu.value.copy(a).lerp(b, k); else if (a && a.isVector3) { uu.value.copy(a).lerp(b, k); if (uu.value.lengthSq() > 1e-6) uu.value.normalize(); } else if (typeof a === 'number') uu.value = a + (b - a) * k; });
  function zbApply(k: number) { if (!zb) return; zbLerp(zb.fromS, zb.toS, k); zbLerp(zb.fromW, zb.toW, k); sky.hazeColor.copy(skyU().haze.value); syncEnv();
    const tgt = [fog.color, world.env.skyHaze.value, world.env.skyMid.value, world.env.sunCol.value, world.env.sunDir.value]; tgt.forEach((c: any, i) => { c.copy(zb!.fromE[i]).lerp(zb!.toE[i], k); }); }
  async function setZone(name: string, instant = false) {
    if (name === plateName) return; const tex = await loadPlate(name); plateName = name; sampleTone(name, tex);
    const [a, b] = layers; // a = current, b = incoming
    b.uniforms.map.value = tex; b.uniforms.zoom.value = 1; b.uniforms.opacity.value = instant ? 1 : 0; setFx(b, name);
    zoneFx = PLATE_FX[name] ?? zoneFx;
    // a zone switch dips the 3D world to black (the ride stays lit), swaps the zone under the dip and lays the new chunks
    // a few per frame, then fades back: no popping props, no terrain snap, no single-frame hitch (David 12:40 PM)
    if (!instant && runOn && world.group.visible) { /* t1089u: the runner crossfades districts (no dip to black): sky, fog, light and ground tint blend over ZB_S while the new zone's scenery streams in ahead */
      const t0 = performance.now(); const fromS = zbSnap(skyU(), ZB_SKY), fromW = zbSnap(world.zoneU as any, ZB_WORLD), fromE = zbEnv(); zonePending = null; dimFast = 0;
      world.setZoneSoft(name); const t1 = performance.now(); downtown?.setZone(name, dtForce); const t2 = performance.now(); sky.setZone(name); syncEnv(); (globalThis as any).__rrZoneMs = { world: +(t1 - t0).toFixed(2), downtown: +(t2 - t1).toFixed(2), sky: +(performance.now() - t2).toFixed(2) }; /* QA: sync cost of the switch frame */
      zb = { t: 0, fromS, toS: zbSnap(skyU(), ZB_SKY), fromW, toW: zbSnap(world.zoneU as any, ZB_WORLD), fromE, toE: zbEnv() }; zbApply(0); }
    else if (!instant && world.group.visible && !coinReduced) zonePending = name; else { zonePending = null; world.setZone(name); downtown?.setZone(name, dtForce); sky.setZone(name); syncEnv(); }
    if (instant) a.uniforms.opacity.value = 0;
    fadeFrom = instant ? null : a; fade = instant ? 1 : 0; layers.reverse(); zoom = 1; resize();
  }

  // ---- loop with an fps cap + adaptive resolution
  const cap = o.fpsCap ?? 60; let minInterval = 1000 / cap - Math.min(4, 250 / cap); // vsync-aligned: a frame 1-4 ms early still counts, so a 30 fps cap on a 60/90/120 Hz screen steps evenly (33 ms) instead of alternating 33 / 50 ms
  let rawDtS = 0; let coinWall = newDriveWall(); // rawDtS: the real frame time (s); coinWall: the drive's wall clock (failsafe)
  let dtSm = 0; // smoothed frame step: the sim and the camera advance by an even dt (jitter averaged out, a real hitch still passes through, clamped to 66 ms)
  // dev / QA frame-time monitor (perfmon.ts): ?perf=1 on a preview build shows the HUD; the e2e harness gets the numbers only
  const perfQS = typeof location !== 'undefined' && /[?&]perf=1/.test(location.search);
  // dev HUD extras (sampled once a second, preview ?perf=1 only): what is drawn, roughly how much texture is resident, load time
  function hudObjects() { let n = 0; scene.traverseVisible((o: any) => { if (o.isInstancedMesh) n += o.count; else if (o.isMesh || o.isPoints || o.isSprite) n++; }); return n; }
  function hudTexMB() { const seen = new Set<any>(); let b = 0; const add = (t: any) => { if (!t || seen.has(t)) return; seen.add(t); if (t.isCompressedTexture && t.mipmaps) { for (const m of t.mipmaps) b += m.data?.byteLength ?? 0; return; } const im = t.image; const w = im?.width ?? 0, h = im?.height ?? 0; b += w * h * (t.type === THREE.HalfFloatType ? 8 : 4) * (t.generateMipmaps !== false ? 1.33 : 1); };
    for (const sc of [scene, plateScene]) sc.traverse((o: any) => { const ms = o.material ? (Array.isArray(o.material) ? o.material : [o.material]) : []; for (const m of ms) for (const k in m) { const v = m[k]; if (v && v.isTexture) add(v); else if (k === 'uniforms') for (const u in v) { const uv = v[u]?.value; if (uv && uv.isTexture) add(uv); } } });
    add(scene.environment); return b / 1048576; }
  function hudLoadMs() { try { const a = performance.getEntriesByName('road:create')[0], z = performance.getEntriesByName('road:ready')[0]; return a && z ? z.startTime - a.startTime : null; } catch { return null; } }
  const perf: PerfMon | null = (IS_PREVIEW && perfQS) || (globalThis as any).__roadQA ? createPerfMon(renderer, { ride: () => mode, phase: () => (coinPhase ? 'drive' : view), tier: () => tier, dpr: () => dpr, objects: hudObjects, texMB: hudTexMB, loadMs: hudLoadMs }, { hud: IS_PREVIEW && perfQS }) : null;
  let perfSimEnd = 0, perfRenMs = 0;
  if (perf) (globalThis as any).__roadPerf = { summary: perf.summary, longFrames: perf.longFrames, reset: perf.reset, model: () => (vehicle ? modelStats(vehicle) : null), renderer, scene, breakdown: () => { const rows: [string, number, number][] = []; scene.traverseVisible((o: any) => { if (!o.isMesh && !o.isPoints) return; const g = o.geometry; const c = g.index ? g.index.count : g.attributes.position?.count ?? 0; const n = o.isInstancedMesh ? o.count : 1; rows.push([(o.name || o.parent?.name || o.type) + (o.isInstancedMesh ? '[i]' : ''), Math.round(c / 3), Math.round((c / 3) * n)]); }); return rows.sort((a, b) => b[2] - a[2]).slice(0, 30); }, info: () => ({ calls: renderer.info.render.calls, tris: renderer.info.render.triangles, geometries: renderer.info.memory.geometries, textures: renderer.info.memory.textures, programs: renderer.info.programs?.length ?? 0 }) };
  let deferBg = false; /* runner preload: next-zone plates wait for backgroundLoad */
  let readyRes: () => void = () => {}; const readyP = new Promise<void>((r) => { readyRes = r; });
  let readyMarked = false; const platesLater: string[] = [];
  let raf = 0, last = 0, frames = 0, statFrames = 0, statT0 = 0, frameMsAvg = 16, lastFps = 0, slowWindows = 0, fastWindows = 0;
  let roadDist = 0, lagV = 0, camSx = 0, camSxV = 0, camBank = 0;
  // the fixed road / sky path (path.ts): u = distance / L, L = one 10 s drive at this ride's drive speed
  let pathU = 0, pathKey = '', pathD = 10, pathGrade = 0, pathTurn = 0, pathLook = 0, routeV = 0, pathAmp = 0, pathHead0 = 0, pathGrade0 = 0;
  const pathS: PathShape = { L: 200, head: 0.38, grade: 0.07, fly: false }; const pp = { x: 0, y: 0, z: 0 };
  /** a flat road-space point (x lateral, y up, `a` m ahead) on the path, into `pp`; aircraft: plus the route's climb */
  const onPath = (a: number, x: number, y: number) => { pathPoint(world.path.tab, pathD, a, x, y, pp); if (pathS.fly) pp.y += elevAt(pathU + a / pathS.L, pathS.grade, pathS.L) - elevAt(pathU, pathS.grade, pathS.L); return pp; }; const hzV = new THREE.Vector3();
  renderer.info.autoReset = false;
  // ---- fixed-step gameplay (see the accumulator in frame): one 1/60 s step of climb, steer and the coin drive
  const SIM_H = 1 / 60; let simAcc = 0, simAlpha = 0, simV = 0, simSteer = 0, simSteerP = 0, simAgl: number = AIR_AGL.def, simAglP: number = AIR_AGL.def, simPhase: CoinPhaseState | null = null, flyLift = 0; // flyLift: how far the terrain / gantry hold lifts the ride above its chosen height (last frame)
  function simStep() {
    const h = SIM_H;
    if (lowAir()) { simAglP = simAgl; const r = climbStep(simAgl, flyV, coinPhase ? climbToAgl(climbC) : AIR_AGL.def, h); simAgl = r[0]; flyV = r[1]; } else { simAglP = simAgl; }
    if (!coinPhase) { simPhase = null; simSteerP = simSteer = coinSteerX; return; }
    if (simPhase !== coinPhase) { simPhase = coinPhase; simSteer = simSteerP = coinSteerX; }
    if (coinPhase.ended) return;
    // the finger target is filtered (exp damping) and slew-limited, so a fast swipe glides at 1.35x the planning rate instead of teleporting or overshooting
    simSteerP = simSteer;
    { const want = (steerToX(coinSteer, !!def.air) - simSteer) * (1 - Math.exp(-h * (def.air ? AIR_STEER_K : GROUND_STEER_K))), cap = (def.air ? AIR_STEER_RATE_MPS : STEER_RATE_MPS) * 1.35 * h; simSteer += want > cap ? cap : want < -cap ? -cap : want; } // aircraft: wider and quicker (coins.ts AIR_STEER_K)
    // height for the pickup: this step's own climb (simAgl) plus the terrain lift, so every step of a long frame sweeps the real climb (was
    // the last frame's height for all of a frame's steps: on a slow frame at speed the ride's pickup sat metres off the drawn ride)
    const step = stepPhase(coinPhase, h * 1000, simV, simSteer, { rand: coinRand ?? undefined, paused: coinPaused, y: lowAir() ? simAgl + flyLift : undefined });
    if (step.collected.length) {
      for (const c of step.collected) {
        const vis = coinPool.find((v) => v.spot && v.spot.id === c.id);
        if (c.boost) { // the boost coin: flies into the ride and kicks the existing Boost visuals (flame, speed lines, FOV, glow); no spark burst
          if (vis) { launchFlyer(vis.root.position, t * 3.2 + c.id); hideCoin(vis); } fxBK = 1; fxBMs = 4200; fxBAge = 0;
        } else
        if (vis) { burstAt(vis.root.position.x, vis.root.position.y, vis.root.position.z); launchFlyer(vis.root.position, t * 3.2 + c.id); hideCoin(vis); }
        else burstAt(c.x, groundWorld ? 1 : alt + dim.h * 0.5, 0);
        if (!coinReduced) coinPunch = Math.min(1, coinPunch + 0.45);
      }
      if (step.cash && onCoinCollect) onCoinCollect(step.cash, step.collected.length);
    }
  }
  function frame(dt: number) {
    if (runFrozen || (runManual && !runStepping)) dt = 0; // manual = QA fixed-step clock (runner.step) only // runner price question: the whole road holds exactly where it is
    if (runOn && !coinPhase) coinSteerX = runX;
    t += dt; timeU.value = t; renderer.info.reset();
    easeCamera(dt);
    speed += (targetSpeed - speed) * (1 - Math.exp(-dt * (targetSpeed > speed ? 2 : 1.6))); // stall <-> resume eases both ways
    rush += (rushT - rush) * Math.min(1, dt * (rushT > rush ? 4 : 1.4)); // burst: quick acceleration, smooth slow-down back to cruise
    dbMul += ((coinPhase?.boosted ? BOOST_SPEED_MUL : 1) - dbMul) * Math.min(1, dt * 1.8); const bdK = Math.max(0, Math.min(1, (dbMul - 1) / (BOOST_SPEED_MUL - 1))); // boost coin taken: eases to the extra speed over ~0.6 s
    const rushK = Math.min(1, (rush - 1) / 3); // 0..1 how hard the reward rush is right now
    // Boost burst envelope: quick rise, hold, soft fade over the last 40%
    if (fxBMs > 0) { fxBAge += dt * 1000; const lf = fxBAge / fxBMs; fxB = lf >= 1 ? 0 : fxBK * Math.min(1, fxBAge / 220) * (lf > 0.6 ? (1 - lf) / 0.4 : 1); if (lf >= 1) { fxBMs = 0; fxBK = 0; } } else fxB = 0;
    if (coinReduced) fxB = 0;
    const moving = speed > 0.3;
    // cadence-type motion (pedals, board push, rotors, props, exhaust) runs at the Power level's shared rate (road.ts animRate),
    // times the rush after a right answer (clamped so a big rush never looks broken); stopped = still
    const aRate = animRate(mode, power), cadence = aRate * Math.min(2.2, rush * boostSpeedMul(boost));
    updateFly(dt, moving);
    // plate dolly loop: push in toward the vanishing point; when deep, crossfade to a fresh copy
    const cur = layers[0], other = layers[1];
    if (fade < 1) { fade = Math.min(1, fade + dt * 1.6); cur.uniforms.opacity.value = fade; if (fadeFrom) fadeFrom.uniforms.opacity.value = 1 - fade; }
    else if (other.uniforms.opacity.value > 0 && fadeFrom) { other.uniforms.opacity.value = 0; fadeFrom = null; }
    const flow = Math.min(speed, 34); // the painted road can't show 17,500 mph: plate motion tops out at highway pace
    if (speed > 0.5 && fade >= 1) {
      zoom += dt * flow * 0.0022; cur.uniforms.zoom.value = zoom;
      if (zoom > 1.16) { other.uniforms.map.value = cur.uniforms.map.value; other.uniforms.cover.value.copy(cur.uniforms.cover.value); setFx(other, plateName); other.uniforms.zoom.value = 1; other.uniforms.opacity.value = 0; fadeFrom = cur; fade = 0; layers.reverse(); zoom = 1; }
    } else if (speed <= 0.5) { zoom += (1 - zoom) * Math.min(1, dt); cur.uniforms.zoom.value = zoom; }
    for (const L of layers) L.uniforms.dim.value += (dimTarget - L.uniforms.dim.value) * Math.min(1, dt * 4);
    const ground = def.air ? flow : speed; // what the road surface does under / below you (m/s)
    // vehicle motion
    if (vehicle && tilt && body) {
      const chase = view === 'chase' || view === 'question' || view === 'finale';
      const calmAir = !!def.air && !coinPhase; /* aircraft in the question / idle cruise hold perfectly steady: no sway, bank or bob */ const sway = chase && moving && !calmAir ? Math.sin(t * 0.7) : 0; const swayV = chase && moving && !calmAir ? Math.cos(t * 0.7) * 0.7 : 0;
      vehicle.rotation.y = Math.PI + carYawV + sway * (def.air ? 0.03 : 0.02) + ((globalThis as any).__roadYaw ?? 0);
      vehicle.position.set(coinPhase || runOn ? coinSteerX : 0, runOn ? runY : 0, 0); tilt.rotation.set(0, 0, 0); tilt.position.set(0, 0, 0); tilt.scale.set(1, runOn && !qRun ? 1 - 0.42 * runCrouch : 1, 1); if (runOn) { tilt.rotation.z = runLean; tilt.rotation.x = runPitch; swapTick(dt); }
      const inFlight = !!def.air && view !== 'garage';
      const hover = view === 'garage'; // the garage: character + ride float with a gentle bob, nothing else moves (David 9:41 PM)
      for (const n of hidden) n.visible = !inFlight && !thumb;
      if (inFlight) {
        // aircraft: heli flies nose-down; planes bank into the gentle turns; slight altitude bob in the air
        tilt.rotation.x = (def.pitch ?? 0) * (moving ? 1 : 0.4); tilt.rotation.z = -(def.bank ?? 0.05) * swayV;
        vehicle.position.y = runOn ? runY : 0; // level on the flight plane: no hover bob (question, idle or drive); t1100u: the runner's heli really climbs / dives (this line pinned it to the road while the camera rose)
      } else if (hover && !thumb) {
        const amp = Math.max(0.035, dim.h * 0.03); vehicle.position.y = amp * (1.2 + Math.sin(t * 1.5)); tilt.rotation.z = 0.025 * Math.sin(t * 0.9); tilt.rotation.x = 0.015 * Math.sin(t * 1.5 + 0.8);
      } else if (def.lean) {
        tilt.rotation.z = -0.14 * swayV * Math.min(1, speed / 8); // two-wheelers lean into the sway (rider leans with the bike)
      } else if (!def.rider) {
        tilt.rotation.z = 0.012 * swayV * Math.min(1, speed / 10); tilt.rotation.x = -0.004 * Math.min(1, Math.max(boost, fxB) * 3); // body roll + squat
        vehicle.position.y = (runOn ? runY : 0) + Math.sin(t * 11) * 0.004 * Math.min(1, speed / 10); /* t1098u: the car's road bob wiped the runner pose height, so a ramp jump never lifted the car on screen */
      }
      // coin-phase steering you can feel: the ride leans and noses into the lane change (eased, after the pose above)
      { const dv = ((coinPhase && !hover ? coinSteer : 0) - steerVis) * (1 - Math.exp(-dt * 6)), cv = 3.2 * dt; steerVis += dv > cv ? cv : dv < -cv ? -cv : dv; } // lean / bank follow the steer, rate-capped (3.2 units/s)
      if (Math.abs(steerVis) > 1e-3) { tilt.rotation.z += -steerVis * (def.lean ? 0.2 : inFlight ? 0.25 : 0.05); vehicle.rotation.y -= steerVis * 0.14; }
      // the road's curve: two-wheelers lean into it, cars roll gently out of it (the camera / yaw follow it below)
      if (!hover && moving && view !== 'menu') {
        // the path under you: two-wheelers lean into the turn, cars roll a touch out of it, every ground ride pitches with
        // the grade (nose up a climb, down over a crest); aircraft bank into the turn and pitch with the route's climb
        const tr = Math.max(-2.2, Math.min(2.2, pathTurn)); const sp = Math.min(1, speed / 8);
        if (groundWorld && !inFlight) { tilt.rotation.z += def.lean ? -tr * 0.17 * sp : !def.rider ? tr * 0.018 : 0; tilt.rotation.x -= Math.atan(pathGrade); }
        else if (inFlight) { tilt.rotation.z += -tr * 0.16; tilt.rotation.x -= Math.atan(pathGrade) * 1.4; tilt.rotation.x += Math.max(-0.22, Math.min(0.22, flyV * 0.016)); /* nose up in a climb, down in a dive */ }
      }
      // handling feel (handling.ts, visual only): the sprung body squats / dives with the real travel speed, rolls out of
      // lane changes and curves with a little overshoot, and sporty rides step the tail out in a quick lane change
      if (rideBody && groundWorld && !inFlight && !hover && view !== 'menu' && !thumb) {
        rideBody.step(dt, dt > 0 ? lastDist / dt : 0, coinPhase || runOn ? coinSteerX : 0, moving ? pathTurn * 0.1 : 0);
        const bs = rideBody.s; tilt.rotation.z += bs.roll; tilt.rotation.x -= bs.pitch; vehicle.position.y += bs.heave; vehicle.rotation.y -= bs.slip;
      } else if (rideBody && inFlight && !hover && view !== 'menu' && !thumb && AIR_HANDLING[mode]) {
        // flight feel: bank into the sideways move with momentum (overshoot, settle), the heli's nose dips as it speeds up,
        // lift lags speed changes; gusts sway it during a drive only (the question cruise holds steady: David)
        rideBody.step(dt, dt > 0 ? lastDist / dt : 0, coinPhase || runOn ? coinSteerX : 0, moving ? pathTurn * 0.1 : 0);
        const bs = rideBody.s, wa = coinPhase ? AIR_HANDLING[mode]!.wind : 0;
        tilt.rotation.z -= bs.roll + wa * gust(t, 1.3); tilt.rotation.x += (mode === 'heli' ? bs.pitch : -bs.pitch * 0.5) + wa * 0.5 * gust(t * 0.8, 4.1);
        vehicle.position.y += Math.max(-0.4, Math.min(0.4, bs.heave + wa * 6 * gust(t * 0.6, 2.7))); vehicle.rotation.y -= bs.slip + wa * 0.4 * gust(t * 0.7, 5.9);
      } else rideBody?.reset();
      // steering follows the sway
      const steer = -0.18 * swayV * (moving ? 1 : 0) - steerVis * 0.35;
      for (const n of steerNodes) { n.quaternion.copy(n.userData.q0); n.rotateY(steer * (/steer_/.test(n.name) ? 1 : 0.5)); }
      if (steeringWheel) { steeringWheel.quaternion.copy(steeringWheel.userData.q0); steeringWheel.rotateZ(steer * 3); }
      // wheels roll at speed / radius; rotors / fans spin at their own rate
      const wheelRate = (def.wheelR ? speed * boostSpeedMul(boost) * rush * dbMul / def.wheelR : speed * 1.6);
      if (def.air) { // rotor / prop speed follows lift and load with inertia: spools up in a climb, a hard bank or a boost, settles in the cruise
        const lift = inFlight && moving ? Math.max(0, Math.min(1, flyV / 8)) : 0, load = inFlight && moving ? Math.min(1, Math.abs(steerVis) * 0.8) : 0;
        const rpmT = !inFlight ? 1 : !moving ? 0.8 : 0.9 + 0.1 * Math.min(1, speed / (def.air || 30)) + 0.3 * lift + 0.15 * load + 0.2 * Math.min(1, Math.max(boost, fxB) * 2);
        rotorRpm += (rpmT - rotorRpm) * (1 - Math.exp(-dt * 1.6));
        const omega = rotorRate * 6 * rotorRpm * (view === 'garage' ? 1 : cadence); discMat.uniforms.k.value = rotorDiscs.length ? Math.min(1, Math.max(0, (omega - 12) / 30)) : 0;
      }
      for (const s of spinners) (s.o.rotation as any)[s.axis] += (s.wheel ? wheelRate * s.rate : s.rate * (def.air ? 6 * rotorRpm : 1) * (view === 'garage' ? 1 : cadence)) * dt;
      if (mode === 'bike' || mode === 'roadbike') { // David 11:46 PM: one pedal revolution = one Lamborfeeties stride cycle (same formula: ground speed / 2.6 m, capped at 4.5, x LEG_SLOW = max 0.9 rev/s, 1.11 s a turn), in every view; the crank arms follow the same angle (they used to spin with the wheels at ~130 rad/s)
        const v = Math.max(0, speed) * boostSpeedMul(boost) * rush * dbMul; crank += (v > 0.4 ? Math.min(v / 2.6, 4.5) * LEG_SLOW : 0) * Math.PI * 2 * dt;
        if (crankArm) crankArm.rotation.x = (crankArm.userData.rx0 ?? 0) + crank;
      } else crank += Math.min(wheelRate * 0.36 * aRate, 20) * dt;
      for (const p of pedals) { p.quaternion.copy(p.userData.q0); p.rotateX(-crank); }
      // rider / runner
      if (mixer && rider) {
        resetBones();
        if (qRun) {
          // idle <-> jog crossfade by speed, jog -> sprint while boosting; each clip's rate = its cycles per second at this ground speed
          const v = Math.max(0, speed) * boostSpeedMul(boost) * rush * dbMul; qRun.w += ((v > 0.4 ? 1 : 0) - qRun.w) * Math.min(1, dt * 3.5); // eased crossfades (David 8:58 PM: no pops)
          const skT = qRun.sprint ? Math.min(1, Math.max(boost * 1.5, rushK * 1.5)) : 0; qRun.sk = (qRun.sk ?? skT) + (skT - (qRun.sk ?? skT)) * Math.min(1, dt * 3); const sk = qRun.sk;
          const rw = qRun.w * (runOn ? 1 - 0.85 * runSlide : 1); qRun.run.setEffectiveWeight(rw * (1 - sk)); qRun.sprint?.setEffectiveWeight(rw * sk); qRun.idle.setEffectiveWeight(1 - rw);
          qRun.run.timeScale = v > 0.4 ? Math.min(v / qRun.cycle, 4.5) * LEG_SLOW * qRun.dur : 1; if (qRun.sprint) qRun.sprint.timeScale = v > 0.4 ? Math.min(v / qRun.scycle, 4.5) * LEG_SLOW * qRun.sdur : 1; /* on foot (Lamborfeeties) the legs cycle at 1/5 the old rate (cap 4.5 -> 0.9 strides/s) */ mixer.update(dt); if (runOn && dt > 0) runnerPose();
        } else mixer.update(dt);
        if (qRun) { /* clip-driven */ } else if (mode === 'walk') {
          // stride: cycles per second = ground speed / metres per cycle (measured from the planted foot's sweep)
          const v = Math.max(0, speed);
          gaitK = Math.max(GAITS[0], Math.min(GAITS[1], v / 4.6)); const gu = (gaitK - GAITS[0]) / (GAITS[1] - GAITS[0]);
          const cyc = gaitCycle[0] + (gaitCycle[1] - gaitCycle[0]) * gu; runCycleM = cyc;
          const hz = v > 0.3 ? Math.min(v / cyc, 4.5) * LEG_SLOW : 0; // 4x4 pace: legs top out at a sprint cadence
          runDist = (runDist + hz * dt) % 1; // fraction of a stride pair travelled
          { const A = gaitWarp[0], B = gaitWarp[1], N = B?.length ?? 0;
            if (N > 1) { let i = 0; const w = (k: number) => A[k] + (B[k] - A[k]) * gu; while (i < N - 2 && w(i + 1) < runDist) i++; const a = w(i), b2 = w(i + 1); runPhase = (i + (runDist - a) / Math.max(1e-6, b2 - a)) / (N - 1); }
            else runPhase = runDist; }
          if (hz > 0) {
            applyDeltas(runDeltas(runPhase, gaitK));
            const A = gaitLift[0], B = gaitLift[1], N = B.length;
            if (N) { const fi = runPhase * N, i0 = Math.floor(fi) % N, i1 = (i0 + 1) % N, u = fi - Math.floor(fi); const a = A[i0] * (1 - u) + A[i1] * u, b = B[i0] * (1 - u) + B[i1] * u; rider.position.y = a + (b - a) * gu; }
          } else { applyDeltas(); rider.position.y = 0; }
        } else {
          const ex: Record<string, V3> = {};
          if ((mode === 'bike' || mode === 'roadbike') && pose.thigh_L) { // legs follow the cranks
            const base = pose; const a = crank;
            ex.thigh_L = [base.thigh_L[0] + 0.32 * Math.sin(a), 0, 0]; ex.thigh_R = [base.thigh_R[0] + 0.32 * Math.sin(a + Math.PI), 0, 0];
            ex.calf_L = [base.calf_L[0] + 0.38 * Math.sin(a + 0.9), 0, 0]; ex.calf_R = [base.calf_R[0] + 0.38 * Math.sin(a + 0.9 + Math.PI), 0, 0];
          }
          if (riderKind === 'stand' && moving) ex.spine = [(pose.spine?.[0] ?? 0) + 0.02 * Math.sin(t * 2.2), 0, 0];
          applyDeltas(ex);
        }
      }
      if (rig && rider) { try { vehicle?.updateMatrixWorld(true); rig.solve(dt, moving && !def.air, cadence); if (soleCal > 0 && boardFeet && !moving) { soleCal--; if (fixSoles()) rig.solve(0, false); } if (QA_ON) (globalThis as any).__roadRig = { mode, lean: rig.lean(), reach: rig.reach(), z: rider.position.z, probe: rig.probe(), limbs: rig.limbs.map((l) => `${l.e.name}:${l.err.toFixed(3)}`) }; } catch (e) { console.warn('rig', e); rig = null; } }
      for (const bl of blinkers) bl.m.emissiveIntensity = ((t * 1.1 + bl.ph) % 1) < 0.07 ? bl.k : bl.k * 0.04; // strobes / beacons flash
      const fl = Math.max(boost, fxB); for (const f of flames) { const always = mode === 'rocket' ? 0.4 : mode === 'spaceplane' ? 0.75 : 0; const k = Math.max(fl, always); (f.material as THREE.SpriteMaterial).opacity = k * (0.7 + 0.3 * (0.5 + 0.5 * Math.sin(t * 38 * cadence + f.id))); /* exhaust flicker speeds up with Power */ if (mode !== 'rocket' && mode !== 'spaceplane') { const s = 0.4 + fl * 0.8 * (0.8 + Math.random() * 0.4); f.scale.set(s, s, 1); } }
      for (const tr of trails) (tr.material as THREE.MeshBasicMaterial).opacity = inFlight && coinPhase ? 0.13 + 0.04 * Math.sin(t * 7) : 0;
    }
    magenta.position.set(-3, 1.4 + alt, 0); cyan.position.set(3, 1.4 + alt, 0);
    // gold glow (in the ride's own space, so it follows lean, bank and altitude)
    goldG.visible = gp.glow > 0 && !!vehicle;
    if (goldG.visible) {
      const size = Math.max(dim.h, dim.w, dim.len * 0.6); const pulse = 0.85 + 0.15 * Math.sin(t * 3.1);
      const sc = 1 / Math.max(1e-6, vehicle!.scale.x);
      goldAura.position.set(0, dim.h * 0.5, dim.len * 0.35); goldAura.scale.set(size * 2.3 * sc, size * 2.0 * sc, 1); (goldAura.material as THREE.SpriteMaterial).opacity = (0.16 + 0.34 * gp.glow) * pulse;
      const onGround = !thumb && (!def.air || view === 'garage'); goldPool.visible = onGround; goldPool.position.set(0, 0.03, 0); goldPool.scale.set(Math.max(dim.w, 0.8) * 3.2, 1, Math.max(dim.len, 0.8) * 1.9); (goldPool.material as THREE.MeshBasicMaterial).opacity = (0.25 + 0.5 * gp.glow) * pulse;
      goldLight.intensity = 6 * gp.glow * pulse * Math.max(1, size * size * 0.5); goldLight.distance = Math.max(6, size * 4); goldLight.position.set(0, dim.h + 0.6, -(dim.len * 0.5 + 1.2));
      sparkles.forEach((sp, i) => { sp.visible = i < gp.sparkles; if (!sp.visible) return; const a = sp.userData.a + t * (0.9 + (i % 3) * 0.2); const r = Math.max(dim.w, dim.len * 0.7) * 0.65 + 0.15;
        sp.position.set(Math.cos(a) * r, dim.h * (0.15 + 0.85 * ((sp.userData.h + t * 0.15) % 1)), Math.sin(a) * r); const k = size * 0.07 * (0.6 + 0.4 * Math.sin(t * 7 + i)); sp.scale.set(k, k, 1); });
    }
    // BOOST you can see: a field-of-view kick and speed lines while it lasts (plus the ride's own flames / squat)
    coinPunch = Math.max(0, coinPunch - dt * 3.5);
    { const fov = runOn && view === 'chase' && def.air ? runFov() : (runOn && view === 'chase' ? runFov() : 44) + 9 * Math.max(boost, fxB * 0.8) + 8 * rushK + 4 * bdK + 2.2 * coinPunch + (coinPhase && !coinReduced ? 4 : 0); /* a subtle speed push while you drive */ if (Math.abs(camera.fov - fov) > 0.01) { camera.fov += (fov - camera.fov) * (dt > 0 ? 1 - Math.exp(-dt * (coinPunch > 0.01 ? 9 : 4)) : 1); camera.updateProjectionMatrix(); } }
    // warp lines + boost light pool + boost sparks off the back of the ride (ground and air, never in the garage / menu)
    { const want = view !== 'garage' && view !== 'menu' && !coinReduced ? Math.max(boost, fxB, rushK * 0.8, bdK * 0.75) : 0; boostVis += (want - boostVis) * Math.min(1, dt * 5);
      const wOn = boostVis > 0.02 && fxQ > 0.5; warp.visible = wOn;
      if (wOn) {
        const v = Math.max(20, ground * boostSpeedMul(boost) * rush * dbMul) * 1.6, by = def.air && view !== 'garage' ? alt : 0; (warp.material as THREE.MeshBasicMaterial).opacity = Math.min(1, boostVis * (0.95 + 0.25 * fxB));
        const wN = Math.round(WARP * Math.min(1, 0.55 + 0.45 * (fxB * 1.2 + rushK * 0.4))), vv = v * (1 + 0.45 * fxB); // a Boost burst: more, faster, longer lines
        for (let i = 0; i < WARP; i++) { const d = warpD[i]; if (i >= wN) { warp.setMatrixAt(i, ZERO_M); continue; } d.z += vv * dt; if (d.z > -1) { d.z = -60 - Math.random() * 25; }
          const len = Math.min(7 + 3 * fxB, d.l * (2 + vv * 0.06)) * boostVis * Math.min(1, -d.z / 6); /* never longer than 7 m; they shrink before reaching the camera */ warpM.compose(warpP.set(d.x * Math.max(1, dim.w * 0.6), by + d.y * Math.max(1, dim.h * 0.5), d.z), warpQ, warpS.set(1, 1, len)); warp.setMatrixAt(i, warpM); }
        warp.instanceMatrix.needsUpdate = true;
      }
      const onRoad = groundWorld && !def.air; boostPool.visible = onRoad && boostVis > 0.02;
      if (boostPool.visible) { const pulse = 0.8 + 0.2 * Math.sin(t * 18); boostPool.position.set(root.position.x + (coinPhase || runOn ? coinSteerX : 0), 0.04, -dim.len * 0.1); boostPool.scale.set(Math.max(dim.w, 0.8) * 3.4, 1, Math.max(dim.len, 0.8) * 2.6); (boostPool.material as THREE.MeshBasicMaterial).opacity = boostVis * 0.7 * pulse; }
      if (boostVis > 0.15 && fxQ > 0.5 && !coinReduced && view !== 'garage' && view !== 'menu') {
        sparkAcc += dt * 70 * boostVis * fxQ; const bx = root.position.x + (coinPhase || runOn ? coinSteerX : 0), by = (def.air ? alt : 0.12) + (def.air ? dim.h * 0.4 : 0), bz = dim.len * 0.5;
        while (sparkAcc >= 1) { sparkAcc -= 1; const side = Math.random() < 0.5 ? -1 : 1; spark(bx + side * Math.max(0.25, dim.w * 0.35) * Math.random(), by + Math.random() * 0.2, bz, (Math.random() - 0.5) * 1.5, onRoad ? 0.5 + Math.random() * 1.5 : (Math.random() - 0.5), 1 + Math.random() * 2, 0.16 + Math.random() * 0.12, Math.random() < 0.5 ? 0.6 : 2.2, 1.8, 2.6); }
      } else sparkAcc = 0;
    }
    // nitro flame (Boost burst only; engine rides with no flames of their own) + gold multiplier glow (Boost / Rush / Cash Boost)
    { const live = view !== 'garage' && view !== 'menu' && !coinReduced && !!vehicle;
      const nOn = live && fxB > 0.03 && !NITRO_OFF.has(mode) && flames.length === 0 && mode !== 'rocket' && mode !== 'spaceplane'; nitro.visible = nOn;
      if (nOn) {
        const nx = root.position.x + (coinPhase || runOn ? coinSteerX : 0), ny = def.air ? alt + dim.h * 0.35 : Math.max(0.26, dim.h * 0.2), nz = dim.len * 0.5 + 0.05, off = Math.max(0.3, dim.w * 0.28);
        for (let i = 0; i < 4; i++) { const inner = i >= 2, side = i % 2 ? 1 : -1; const fl = 0.8 + 0.2 * Math.sin(t * 55 + i * 2.1) + 0.12 * Math.random();
          const L = (inner ? 0.55 : 1) * (1.6 + 2.2 * fxB) * fl * Math.max(0.8, dim.len * 0.3), Wd = (inner ? 0.14 : 0.3) * (0.7 + 0.5 * fxB) * Math.max(0.8, dim.w * 0.6);
          nitroM.compose(nitroP.set(nx + side * off, ny, nz), nitroQ, nitroS.set(Wd, 1, L)); nitro.setMatrixAt(i, nitroM); }
        nitro.instanceMatrix.needsUpdate = true;
      }
      const wantM = live ? Math.max(cashGlow * (coinPhase ? 1 : 0), rushK * 0.85, fxB * 0.7) : 0; multVis += (wantM - multVis) * Math.min(1, dt * 4);
      const mOn = multVis > 0.02; multAura.visible = mOn;
      if (mOn) {
        const size = Math.max(dim.h, dim.w, dim.len * 0.6), pulse = 0.85 + 0.15 * Math.sin(t * 6.5), mx = root.position.x + (coinPhase || runOn ? coinSteerX : 0), my = (def.air ? alt : 0) + dim.h * 0.5;
        multAura.position.set(mx, my, dim.len * 0.2); multAura.scale.set(size * 3, size * 2.4, 1); (multAura.material as THREE.SpriteMaterial).opacity = Math.min(0.55, multVis * 0.55) * pulse;
        const mp = groundWorld && !def.air; multPool.visible = mp;
        if (mp) { multPool.position.set(mx, 0.045, 0); multPool.scale.set(Math.max(dim.w, 0.8) * 3.6, 1, Math.max(dim.len, 0.8) * 2.4); (multPool.material as THREE.MeshBasicMaterial).opacity = Math.min(0.6, multVis * 0.6) * pulse; }
      } else multPool.visible = false;
    }
    // contact shadow stays on the road (under an aircraft it's a faint far shadow that shows how high it flies)
    const sw = Math.max(dim.w, 0.8) * (def.air ? 0.7 : 1.5), sl = Math.max(dim.len, 0.8) * (def.air ? 0.7 : 1.25);
    shadow.scale.set(sw, sl, 1); (shadow.material as THREE.MeshBasicMaterial).opacity = def.air && view !== 'garage' ? 0.22 : 0.85;
    const flying = !!def.air && view !== 'garage';
    // low flight: a ground shadow under the aircraft that tightens and darkens as it skims (fades out by ~130 ft)
    const lowShadow = flying && lowAir() && aglNow < 40; const gy = lowShadow ? world.groundAt(root.position.x + (coinPhase || runOn ? coinSteerX : 0), 0) : 0;
    shadow.position.set(root.position.x + (coinPhase || runOn ? coinSteerX : 0), gy + 0.01, 0); shadow.visible = !thumb && (!flying || lowShadow);
    if (lowShadow) { const k = 1 - aglNow / 40; shadow.scale.set(sw * (1.9 - k * 0.5), sl * (1.9 - k * 0.5), 1); (shadow.material as THREE.MeshBasicMaterial).opacity = 0.62 * k; }
    { const real = shadowOn && (!flying || lowShadow) && !!vehicle; catcher.visible = real; shadowReal = real; /* castShadow stays constant: toggling it recompiles every lit material */
      if (real) { const sx = root.position.x + (coinPhase || runOn ? coinSteerX : 0);
        if (flying) shadowLight.position.set(sx - 2.5, alt + 16, -1.2); else shadowLight.position.set(sx - 8, 7, -1.5);
        shadowLight.target.position.set(sx, gy, 0); shadowLight.target.updateMatrixWorld(); catcher.position.set(sx, gy + 0.02, 0);
        (shadow.material as THREE.MeshBasicMaterial).opacity = flying ? 0.3 * (1 - aglNow / 40) : 0.4; } } // the soft blob stays as contact darkening under the real shadow
    updateDust(dt);
    { // gfx upgrade: soft sun-lit dust puffs kicked up behind the runner's feet (+ light tire dust on ground rides)
      const runnerFeet = runOn && mode === 'walk' && !flying && runY < 0.15 && runSlide < 0.5 && !runFrozen && view !== 'menu';
      const tireDust = !runOn && groundWorld && !flying && !!def.wheelR && routeV > 18 && view !== 'menu' && view !== 'garage';
      if ((runnerFeet || tireDust) && dt > 0) {
        footDustAcc += dt * (runnerFeet ? 16 : 9) * (fxQ > 0.5 ? 1 : 0.45) * (worldLite ? 0.6 : 1);
        const sx = root.position.x + (coinPhase || runOn ? coinSteerX : 0);
        while (footDustAcc >= 1) { footDustAcc -= 1; const side = Math.random() < 0.5 ? -0.18 : 0.18;
          footDust.emit(sx + side + (Math.random() - 0.5) * 0.2, 0.08, 0.35 + Math.random() * 0.3, (Math.random() - 0.5) * 0.5, 0.35 + Math.random() * 0.4, 0, runnerFeet ? 0.16 : 0.4, runnerFeet ? 0.5 : 0.8, 0.78, 0.66, 0.56); }
      } else footDustAcc = 0;
      footDust.tick(dt, Math.max(0, routeV) * 0.9);
    }
    headPool.visible = !flying && !!def.wheelR && mode !== 'walk' && view !== 'garage' && view !== 'menu';
    if (headPool.visible) { const hl = Math.max(dim.len, 0.8); onPath(hl * 0.5 + 3.2, root.position.x + (coinPhase || runOn ? coinSteerX : 0), 0.035); headPool.position.set(pp.x, pp.y, pp.z); headPool.rotation.y = -pathHeading(world.path.tab, pathD, hl * 0.5 + 3.2); headPool.scale.set(Math.max(dim.w, 0.7) * 2.4, 1, 6.5); (headPool.material as THREE.MeshBasicMaterial).opacity = 0.26 + 0.04 * Math.sin(t * 0.9); }
    // streaks: lane dashes on the road surface at exactly the ground speed
    streakGroup.visible = !flying && ground > 3 && view !== 'garage' && view !== 'menu';
    if (streakGroup.visible) for (const m of streaks) { m.userData.z += dt * ground * (1 + boost + 0.5 * fxB) * rush; if (m.userData.z > camera.position.z + 2) m.userData.z = -90 - Math.random() * 20; m.position.set(m.userData.lane * 1.6, 0.02, m.userData.z); (m.material as THREE.MeshBasicMaterial).opacity = Math.min(1, ground / 25) * 0.8; }
    // Deterministic dry-to-shower cycle. Rain is restricted to ground travel and hidden in menus/garages.
    const weatherWindow = (Math.sin(t * 0.018 - 1.15) + 1) * 0.5;
    const weatherProfile = world.weatherProfile();
    const rainK = Math.min(1, Math.max(0, (weatherWindow - 0.56) / 0.34) * weatherProfile.rain) * (groundWorld ? 1 : 0);
    rainGroup.visible = rainK > 0.015 && view !== 'garage' && view !== 'menu' && !thumb;
    rainMaterial.color.setHex(weatherProfile.tint);
    rainMaterial.opacity = rainK * (lowTier ? 0.16 : 0.22);
    if (rainGroup.visible) {
      for (let i = 0; i < rainCount; i++) {
        const o = i * 6; rainPositions[o + 1] -= rainVelocity[i] * dt * weatherProfile.wind;
        rainPositions[o] -= rainVelocity[i] * dt * (0.035 + weatherProfile.wind * 0.012);
        rainPositions[o + 4] = rainPositions[o + 1] - (0.45 + rainK * 0.42);
        rainPositions[o + 3] = rainPositions[o] - (0.06 + rainK * 0.08);
        if (rainPositions[o + 1] < -7) {
          rainPositions[o] = (Math.random() - 0.5) * 34; rainPositions[o + 1] = 12 + Math.random() * 10; rainPositions[o + 2] = -4 - Math.random() * 54;
          rainPositions[o + 3] = rainPositions[o] - 0.1; rainPositions[o + 4] = rainPositions[o + 1] - 0.8; rainPositions[o + 5] = rainPositions[o + 2] + 0.06;
        }
      }
      rainGeometry.attributes.position.needsUpdate = true;
    }
    splashGroup.visible = rainGroup.visible && ground > 2;
    splashMaterial.color.setHex(weatherProfile.tint);
    splashMaterial.opacity = rainK * (lowTier ? 0.075 : 0.11);
    if (splashGroup.visible) {
      const attr = splashGeometry.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < splashCount; i++) {
        splashLife[i] += dt * (0.7 + rainK * 1.2);
        if (splashLife[i] >= 1) { splashLife[i] = 0; splashX[i] = (Math.random() - 0.5) * 20; splashZ[i] = -5 - Math.random() * 28; }
        const age = splashLife[i], radius = 0.035 + age * (0.18 + rainK * 0.16), fade = 1 - age;
        const cx = splashX[i], cz = splashZ[i] + dt * ground * 0.16;
        for (let j = 0; j < splashSides; j++) {
          const a0 = (j / splashSides) * Math.PI * 2, a1 = ((j + 1) / splashSides) * Math.PI * 2;
          const o = (i * splashSides * 2 + j * 2) * 3;
          splashPositions[o] = cx + Math.cos(a0) * radius; splashPositions[o + 1] = -3.65 + fade * 0.006; splashPositions[o + 2] = cz + Math.sin(a0) * radius;
          splashPositions[o + 3] = cx + Math.cos(a1) * radius; splashPositions[o + 4] = -3.65 + fade * 0.006; splashPositions[o + 5] = cz + Math.sin(a1) * radius;
        }
      }
      attr.needsUpdate = true;
    }
    // street lamps (painted-plate views only)
    ambient.visible = view !== 'garage' && !flying;
    if (ambient.visible) {
      const camZ = camera.position.z;
      lamps.forEach((l) => { l.visible = zoneFx.lamps; if (!l.visible) return; l.userData.z += ground * dt; if (l.userData.z > camZ + 6) l.userData.z -= 130; l.position.z = l.userData.z; });
    }
    // clouds stream past aircraft
    skyGroup.visible = flying && !worldOn; // no cloud wisps at 25 ft
    if (skyGroup.visible) skyClouds.forEach((s) => {
      // wisps at flight level only, streaming past on either side; they fade in from the distance so no haze wall forms
      s.userData.z += dt * Math.min(80, 20 + speed * 1.5);
      if (s.userData.z > camera.position.z + 10) { s.userData.z = -140 - Math.random() * 40; s.userData.x = (Math.random() < 0.5 ? -1 : 1) * (14 + Math.random() * 40); }
      const sc = Math.max(6, dim.w * 0.6) * (s.userData.s / 27);
      s.position.set(s.userData.x, alt + s.userData.y * 0.8, s.userData.z); s.scale.set(sc * 2, sc * 0.8, 1);
      const near = Math.min(1, (s.userData.z + 140) / 60) * Math.min(1, (camera.position.z + 10 - s.userData.z) / 20);
      (s.material as THREE.SpriteMaterial).opacity = 0.28 * Math.max(0, near);
    });
    const dbg = (globalThis as any).__roadCam as number[] | undefined; // dev harness only: inspect a ride from any angle
    // the sprite lamps / road streaks are only for the painted-plate views now (the world has its own lamps)
    if (worldOn) { ambient.visible = false; streakGroup.visible = groundWorld && (boost > 0.05 || fxB > 0.05 || rushK > 0.05 || !!coinPhase || (runOn && routeV > 14)) && view !== 'menu' && !coinReduced; } // gfx upgrade: subtle speed streaks for the runner at speed
    if (dbg) { camera.position.set(dbg[0], dbg[1] + alt, dbg[2]); camera.lookAt(0, dbg[3] + alt, 0); }
    // the 3D world: on the ground you travel down it at your real speed; in the air it streams below at flight speed
    world.group.visible = !thumb && worldOn && (groundWorld || flyC.k > 0.5); scene.fog = world.group.visible ? fog : null;
    // the HD painting is the far layer behind the 3D world in every zone, ground and air (David 6:50 PM); the procedural
    // sky dome only stands in if the painting is not loaded yet
    const bgNow = world.group.visible && !!layers[0].uniforms.map.value && !o.noPlateBg;
    if (bgNow !== bgOn) { bgOn = bgNow; syncEnv(); }
    sky.mesh.visible = !thumb && world.group.visible && !bgOn; world.setBgFade(bgOn ? 1 : 0);
    if (world.group.visible) {
      world.setGround(groundWorld); downtown?.setGround(groundWorld);
      // flight: the ride's cruise speed (Power upgrades raise it) scales how fast the world streams below
      // flight: the ladder's stream speed (road.ts AIR_STREAM) times Power (speed / stock cruise); stalled = hanging still
      const baseV = (groundWorld ? ground : speed) * boostSpeedMul(boost); // aircraft: speed is already how fast the world streams below (RoadScreen sets streamMps / driveMps)
      // a right answer's trip: lay the markers out ahead (the goal ~ k x cruise for the reward time), burst toward the
      // goal and ease off so you sail past it a touch above cruise, then settle back (setRush easing) — David 6:42 / 6:43 PM
      if (tripReq && baseV > 0.05) {
        const r = tripReq; tripReq = null; const ahead = Math.max(groundWorld ? 30 : 120, baseV * r.k * r.secs * 0.7);
        const stops = markerLayout(roadDist, ahead, r.fromMi, r.toMi, r.fmt); markers.set(stops);
        trip = { end: roadDist + ahead, k: r.k, acc: (baseV * r.k) / 1.1, done: r.done, stops };
      }
      if (trip) {
        const rem = trip.end - roadDist;
        if (rem <= 0) { const d = trip.done; trip = null; rushT = 1; d(); }
        else rushT = Math.max(1.3, Math.min(trip.k, (baseV + Math.sqrt(2 * trip.acc * rem)) / Math.max(0.1, baseV)));
      }
      const dist = baseV * rush * dbMul * dt; lastDist = dist;
      roadDist += dist; world.update(dt, dist, t); downtown?.update(); if (runOn && runRim.parent) { const dtOn = !!downtown?.isActive(); const tgt = dtOn ? 0.16 : 0.55; runRim.intensity = runManual || Math.abs(tgt - runRim.intensity) < 0.02 ? tgt : runRim.intensity + (tgt - runRim.intensity) * (1 - Math.exp(-dt * 4)); rim.intensity = dtOn ? 0.18 : (thumb ? 1.35 : 0.45); } /* the runner's white rim lit the whole Downtown asphalt pale grey (3x its luminance): keep it for the character only off-Downtown */
      markers.update(world.travel(), !groundWorld, groundWorld ? 0 : alt, 11.6, Math.max(dim.w, dim.h, dim.len));
      // the road is a fixed path along the distance travelled (path.ts): real turns and hills you drive through, one
      // drive's worth (L) per path unit so every ride sweeps a turn and a hill in its 8 s; aircraft: banked turns and a
      // climbing / diving route over a flat world. Rockets / spaceplanes fly straight (space).
      { const space = false; const fly = !groundWorld;
        const key = `${mode}:${power}:${fly}`;
        if (key !== pathKey) { pathKey = key; const v = driveMps(mode, power) * DRIVE_RUSH;
          // David 12:41 PM: slow rides were squeezed into a tiny radius. Every ride gets highway curves: the path's wavelength is
          // never under PATH_MIN_L (peak curvature 1 / 154 m on the ground, 1 / 195 m in the air) and the grade never over
          // ~5.5 % (vertical radius > 900 m), so a walker sees a gentle part of a curve in 10 s, a fast ride a whole turn.
          pathS.L = Math.max(PATH_MIN_L, v * (DRIVE_PHASE_MS / 1000)); pathS.fly = fly; pathHead0 = fly ? 0.3 : 0.38; pathGrade0 = fly ? 0 : 0.055; /* level flight: coins and the ride share one height */ }
        // idle / home / garage: the road is straight and natural; it eases into its curves once you drive
        pathAmp += ((view === 'menu' || view === 'garage' || !moving ? 0 : 1) - pathAmp) * (dt > 0 ? Math.min(1, dt * 1.7) : 1); if (pathAmp < 1e-3) pathAmp = 0;
        pathS.head = pathHead0 * pathAmp; pathS.grade = pathGrade0 * pathAmp;
        pathU += dist / pathS.L; pathD = fillPath(world.path.tab, pathU, pathS);
        if (fly) { const y0 = -elevAt(pathU, pathS.grade, pathS.L); for (let k = 1; k < world.path.tab.length; k += 4) world.path.tab[k] = y0; } // the world drops away as the route climbs
        world.setPath(pathD);
        pathGrade = gradeAt(pathU, pathS.grade); routeV = dt > 0 ? dist / dt : 0; pathTurn = headingRate(pathU, pathS.head) * Math.min(1, (routeV * DRIVE_PHASE_MS / 1000) / pathS.L); /* yaw per 10 s: lean follows how fast you turn, not the path's wavelength */
        pathLook = pathHeading(world.path.tab, pathD, Math.max(18, Math.min(90, routeV * 1.3))); }
      // ---- fixed-timestep gameplay sim (60 Hz, accumulator): climb, steer, coin pickup / spawns and the drive clock advance
      // in identical steps whatever the frame rate (30 / 60 / 90 / 120 Hz or a hitch), and the visuals interpolate between
      // the last two steps. Same speeds, coins, pickup radius and drive lengths as before; only the stepping is fixed.
      simV = dt > 0 ? dist / dt : 0; simAcc += dt;
      while (simAcc >= SIM_H) { simAcc -= SIM_H; simStep(); }
      simAlpha = simAcc / SIM_H; coinSteerX = simSteerP + (simSteer - simSteerP) * simAlpha;
      if (runOn && !coinPhase) coinSteerX = runX;
      if (vehicle && coinPhase) vehicle.position.x = coinSteerX; // the ride is drawn at this frame's steer (it was placed above with last frame's: a frame behind the coins)
      if (lowAir()) {
        // terrain following: hold the chosen height above the floor (looking a quarter / half second ahead so a gantry is
        // cleared before it arrives), never below the hard clearance; smooth, no raycasts (analytic ground + gantry list)
        const sx = root.position.x + (coinPhase || runOn ? coinSteerX : 0), look = Math.max(6, routeV * 0.5); gantryW = 12 + routeV * 0.7; // look ahead 0.5 s / 1 s at any speed, so arches are eased over early, never snapped
        flyAgl = simAglP + (simAgl - simAglP) * simAlpha; // fixed-step climb (simStep), interpolated to this frame // question / idle cruise: the default height (~25 ft), whatever the last drive's climb input was
        const raw = floorFor(sx, 0, flyAgl), fl = Math.max(raw, floorFor(sx, -look, flyAgl), floorFor(sx, -look * 2, flyAgl));
        floorSm += (fl - floorSm) * (dt > 0 ? 1 - Math.exp(-dt * (fl > floorSm ? 5 : 1.6)) : 1); // frame-rate independent, gentler rise over arches / hills
        alt = Math.max(floorSm + flyAgl, raw + AIR_AGL.min); root.position.y = alt;
        flyY = alt - raw; flyLift = flyY - flyAgl; aglNow = alt - world.groundAt(sx, 0); aglSm = aglSm < 0 || dt <= 0 ? aglNow : aglSm + (aglNow - aglSm) * (1 - Math.exp(-dt * 2.5)); // the AGL readout shows a smoothed height
      }
      if (coinPhase) {
        // gameplay runs in the fixed 60 Hz steps above (simStep: steer filter, swept coin pickup, spawns, drive clock); the
        // visuals follow the interpolated steer, and the coins are drawn at the travel the world shows this frame
        // failsafe: on a slow device the capped sim step runs slower than real time; the drive still ends on the wall clock (drive + grace + 2.5 s) so the next question always comes
        // (wall time from the first frame of the drive, minus pauses / stalls; due only after drive length incl. boost + grace + 2.5 s)
        tickDriveWall(coinWall, performance.now(), coinPaused); if (!coinPhase.ended && driveWallDue(coinWall, coinPhase.phaseMs)) { coinPhase.ended = true; coinPhase.spawning = false; }
        if (coinPhase.ended) { const done = onCoinEnd; const passed = coinsPassed(coinPhase, coinRand ?? undefined), got = coinsTaken(coinPhase); coinPhase = null; coinRand = null; hideCoins(); onCoinEnd = null; onCoinCollect = null; done?.(passed, got); }
        else syncCoinVisuals(coinPhase.travel - (coinPaused ? 0 : simV * (SIM_H - simAcc))); // the travel the interpolated steer shows (one step behind the sim, like the ride), so a coin is drawn where the pickup sees it (was a step ahead: 3.6 m at 215 m/s)
      } else if (coinGroup.children.length) { /* keep bursts decaying after the phase */ }
      updateBursts(dt);
    } else { lastDist = 0; updateBursts(dt); }

    // chase camera: lags behind speed changes, sways, rolls and looks into the curve ahead; the menu drifts slowly
    // 3D upgrade: the camera follows the steer on a critically damped spring (it used to be bolted to the ride), so a lane
    // change reads as the ride moving across the frame and the camera catching up; it banks a touch with the sideways
    // speed and the lag is tighter the faster you go. The ride never leaves its spot by more than ~40% of its width.
    if (!dbg) {
      { const tx = runOn ? coinSteerX * (def.air ? RUN_AIR_LAT : RUN_CAM.follow) : coinPhase ? coinSteerX : 0; /* t1171u: camera stays cleanly centered on flying vehicles as you steer */ if (!(dt > 0) || view === 'menu' || view === 'garage') { camSx = tx; camSxV = 0; }
        else { const wv = 5.5 + Math.min(4, (dt > 0 ? lastDist / dt : 0) / 25); // rad/s: snappier at speed
          let left = Math.min(dt, 0.1); while (left > 1e-6) { const d = Math.min(left, 1 / 120); left -= d; camSxV += (wv * wv * (tx - camSx) - 2 * wv * camSxV) * d; camSx += camSxV * d; }
          const lim = Math.max(0.25, dim.w * 0.4); if (camSx < tx - lim) camSx = tx - lim; else if (camSx > tx + lim) camSx = tx + lim; }
        camBank += ((Math.max(-1, Math.min(1, camSxV / 8)) * 0.022) - camBank) * (dt > 0 ? 1 - Math.exp(-dt * 6) : 1); }
      camera.position.copy(camBaseP); camera.rotation.copy(camBaseR);
      if (!groundWorld && worldOn && def.air && vehicle && view !== 'menu' && view !== 'garage') {
        // aircraft: the same steady chase as the ground rides (no pitch lag, no bounce): the camera follows the ride sideways, looks a
        // little into the turn, and swings so the ride stays dead centre and the coins ahead come straight at it
        const look = Math.tan(Math.max(-0.5, Math.min(0.5, pathLook))) * 0.55; const yaw = -Math.atan(look) * 0.55; const D = camBaseP.z;
        camera.rotation.y = yaw; camera.rotation.z = -look * 0.35;
        // low flight: the chase camera follows the climb / descent smoothly (a touch behind, so a climb reads as one)
        if (camAlt < 0 || dt <= 0) camAlt = alt; else camAlt += (alt - camAlt) * (1 - Math.exp(-dt * 4.5));
        if (!runOn) { camera.position.y += camAlt - flyBase; camera.rotation.x += Math.max(-0.08, Math.min(0.08, (camAlt - alt) * 0.02)); }
        camera.position.x += camSx + Math.tan(yaw) * D; camera.rotation.z -= camBank; // the line of sight passes through the ride (spring-followed)

        if (vehicle) { if (runOn && view === 'chase') vehicle.rotation.y = Math.PI; else vehicle.rotation.y -= Math.atan(look) * 0.12; }
        // no clipping into a hill behind you in low flight: the camera keeps 2 m over the analytic ground under it
        if (lowAir()) { const gc = world.groundAt(camera.position.x, camera.position.z) + 2; if (camera.position.y < gc) camera.position.y = gc; }
      }
      // v5 cinematic: update player vehicle wheel spin, headlight road beams & brake lights, plus anti-clipping floor clamp
      if (vehicle && vehicle.userData._lightRig) {
        (vehicle.userData._lightRig as VehicleLightRig).update({ dt, speedMps: moving ? speed : 0, braking: !moving || runHitT > 0.05, nightK: 0.45, t });
      }
      if (runOn && !def.air && camera.position.y < 1.15) camera.position.y = 1.15;
      if (runOn && (runShake > 0 || runHitT > 0)) { // v2 polish: City Run hit shake (fades over 0.3 s) + damage tint decay, on the finished chase camera
        if (runShake > 0) { runShake = Math.max(0, runShake - (dt > 0 ? dt : 0)); const k = runShake / RUN_SHAKE_S; runShakeOff = (Math.random() - 0.5) * 0.22 * k; camera.position.x += runShakeOff; camera.position.y += (Math.random() - 0.5) * 0.12 * k; }
        if (runHitT > 0) { runHitT = Math.max(0, runHitT - (dt > 0 ? dt : 0)); if (runHitT === 0) runHitMatsRestore(); } }
      if (groundWorld && vehicle) {
        lagV += (ground - lagV) * (dt > 0 ? 1 - Math.exp(-dt * 1.6) : 1); const lag = Math.max(-0.6, Math.min(1.2, (ground - lagV) * 0.12));
        const look = Math.tan(Math.max(-0.5, Math.min(0.5, pathLook))) * 0.55; // the road's heading a second or so ahead: the camera looks into the turn
        if (view === 'menu') { const a = Math.sin(t * 0.11) * 0.32; const r0 = Math.hypot(camBaseP.x, camBaseP.z); camera.position.x = Math.sin(a) * r0; camera.position.z = Math.cos(a) * r0; camera.rotation.y = a; camera.position.y += Math.sin(t * 0.17) * 0.05 * r0; }
        else {
          camera.position.z += lag * (dim.len + 1); camera.position.x += camSx + Math.sin(t * 0.7) * 0.06 * camBaseP.z * (moving ? 1 : 0.2) - look * 1.5;
          camera.position.y += (mode === 'walk' && moving ? Math.abs(Math.sin(t * Math.PI * 2 * (speed / Math.max(1, runCycleM)))) * 0.03 : 0);
          camera.rotation.y = -Math.atan(look) * 0.55; camera.rotation.z = -look * 0.6 - camBank; camera.position.y -= camera.position.z * pathGrade; camera.rotation.x += Math.atan(pathGrade) * 0.9; // the chase camera rides the grade behind you
          // boost: the camera eases back and low, with a fine high-frequency rumble; a coin pickup gives a tiny kick
          if (!coinReduced) { const bk = boostVis; camera.position.z += bk * 0.3 * (dim.len + 1); camera.position.y -= bk * 0.06 * (dim.h + 1);
            const sh = shakeOn ? (bk * 0.012 + coinPunch * 0.01) * (camBaseP.z * 0.15 + 0.3) : 0; camera.position.x += sh * Math.sin(t * 61.7); camera.position.y += sh * Math.sin(t * 47.3 + 1.1); camera.rotation.z += sh * 0.04 * Math.sin(t * 39.1); }
          if (vehicle) vehicle.rotation.y -= Math.atan(look) * 0.12;
        }
      }
    }
    if (!dbg && runOn && view === 'chase' && def.air && vehicle && FLY[mode]) {
      // Anchor every frame to the actual aircraft, never to a fixed reference altitude above the road.
      const c = runnerAirOffsets();
      vehicle.updateWorldMatrix(true, false);
      vehicle.getWorldPosition(airFollow);
      airTmpP.set(airFollow.x, airFollow.y + c.height, airFollow.z + c.back);
      airTmpL.set(airFollow.x, airFollow.y + c.lookHeight, airFollow.z - c.lookAhead);
      if (!airCamActive) {
        airCamP.copy(airTmpP); airCamL.copy(airTmpL); airCamActive = true;
      } else if (dt > 0) {
        // Open World's driving camera damping: position 5/s, look target 8/s.
        airCamP.lerp(airTmpP, 1 - Math.exp(-dt * 5));
        airCamL.lerp(airTmpL, 1 - Math.exp(-dt * 8));
      }
      camera.position.copy(airCamP);
      if (lowAir()) camera.position.y = Math.max(camera.position.y, world.groundAt(camera.position.x, camera.position.z) + 1.35);
      camera.position.y = Math.max(camera.position.y, airFollow.y + c.height * 0.75);
      airLook.copy(airCamL);
      const pitch = Math.atan2(camera.position.y - airLook.y, Math.hypot(camera.position.x - airLook.x, camera.position.z - airLook.z));
      const yaw = Math.atan2(camera.position.x - airLook.x, camera.position.z - airLook.z);
      camera.rotation.set(-pitch, yaw, 0, 'YXZ');
      if (airBlend < 1) {
        if (dt > 0) airBlend = Math.min(1, airBlend + dt / SWAP_S);
        const k = airBlend * airBlend * (3 - 2 * airBlend);
        airToQ.copy(camera.quaternion);
        camera.position.lerpVectors(airFromP, camera.position, k);
        camera.quaternion.slerpQuaternions(airFromQ, airToQ, k);
      }
      if (runOn && runShake > 0 && dt > 0) {
        runShakeOff = (Math.random() - 0.5) * 0.22 * runShake;
        camera.position.x += runShakeOff;
      }
      camera.position.y = Math.max(camera.position.y, airFollow.y + c.height * 0.75);
      camera.updateMatrixWorld(true);
    } else if (!(runOn && view === 'chase' && def.air && vehicle)) {
      airCamActive = false;
    }
    sky.update(camera, t, flyC.k > 0.5 ? Math.min(0.04, alt / 20000) : 0);
    dimC += ((zonePending ? 0 : dimTarget) - dimC) * Math.min(1, dt > 0 ? dt * (zonePending || dimFast > 0 ? 8 : 4) : 1); dimFast = Math.max(0, dimFast - dt);
    if (zb) { zb.t += dt; const k0 = Math.min(1, zb.t / ZB_S); zbApply(k0 * k0 * (3 - 2 * k0)); if (k0 >= 1) zb = null; }
    if (zonePending && dimC < 0.1) { const zn = zonePending; zonePending = null; world.setZone(zn, true); downtown?.setZone(zn, dtForce); sky.setZone(zn); syncEnv(); dimFast = 0.9; }
    dimMat.opacity = world.group.visible ? 1 - dimC : 0;
    if (bgOn) {
      // line the painting's horizon up with the 3D horizon on screen, pan it as the road curves / the camera yaws
      hzV.set(camera.position.x, camera.position.y, camera.position.z - 1e5).project(camera);
      // flying: only the painting's sky band (its top third: stars, clouds, sunset glow) sits above the real horizon; the
      // painted scenery below it would be the wrong scale from the air
      const air = !groundWorld || world.farOn(); const ph = air ? 0.3 : PLATE_HORIZON; // round 2: once the 3D skyline / ridges are up, the ground uses the sky band too (3D horizon, not painted scenery)
      const hz = Math.max(0.05, Math.min(0.95, (1 - hzV.y) / 2)); const sc = Math.max(1, hz / ph) * 1.14;
      const hfov = 2 * Math.atan(Math.tan((camera.fov * Math.PI) / 360) * camera.aspect);
      const pan = Math.max(-0.06, Math.min(0.06, (-camera.rotation.y / Math.max(0.2, hfov)) * 0.5));
      for (const L of layers) { const u = L.uniforms; u.bgMode.value = 1; (u.bgFog.value as THREE.Color).copy(fog.color); u.ph.value = ph; u.hzU.value = hz; u.scaleU.value = sc; u.panX.value = pan; u.dim.value = 1; u.flyK.value = air ? 1 : 0; }
    } else for (const L of layers) { L.uniforms.bgMode.value = 0; L.uniforms.ph.value = PLATE_HORIZON; }
    if (carClipL && tilt) { tilt.updateWorldMatrix(true, false); carClipW.copy(carClipL).applyMatrix4(tilt.matrixWorld); }
    const r0 = perf ? performance.now() : 0; perfSimEnd = r0;
    if (runOn && runTick) runTick(dt); // t1076u runner (before either draw path)
    if (runStepping) return; // QA fixed-step clock: simulate only (the normal frame loop keeps drawing)
    if (postWanted()) { const p = ensurePost(); if (p) { p.render(); if (perf) perfRenMs = performance.now() - r0; return; } }
    drawLayers(); if (perf) perfRenMs = performance.now() - r0;
  }
  function drawLayers() {
    renderer.clear();
    if (!thumb && !sky.mesh.visible) { renderer.render(plateScene, plateCam); renderer.clearDepth(); }
    if ((globalThis as any).__rrQaScene) { scene.updateMatrixWorld(true); camera.updateMatrixWorld(true); const nodes: number[] = []; root.traverse((n) => { nodes.push(n.position.x, n.position.y, n.position.z, n.quaternion.x, n.quaternion.y, n.quaternion.z, n.quaternion.w, n.scale.x, n.visible ? 1 : 0); }); (globalThis as any).__rrQaScene = { nodes, cam: [camera.position.x, camera.position.y, camera.position.z, camera.quaternion.x, camera.quaternion.y, camera.quaternion.z, camera.quaternion.w, camera.fov], frozen: runFrozen, t }; }
    camera.layers.set(0); renderer.render(scene, camera);
    if (!thumb && dimMat.opacity > 0.002) renderer.render(dimScene, plateCam);
    renderer.clearDepth(); camera.layers.set(RIDE_LAYER); if (shadowOn && shadowReal && (tier === 'ultra' || (frames & 1) === 0 || shadowDirty)) { renderer.shadowMap.needsUpdate = true; shadowDirty = false; } /* High: the ride's shadow map is redrawn every other frame (3D upgrade perf); Ultra every frame */ renderer.render(scene, camera); camera.layers.set(0);
  }
  // ---- post-processing (post.ts): full-effects tier only; the direct path above is the low-tier / fallback look.
  // QA can pin it with globalThis.__roadFx = 'high' | 'low'.
  function postWanted() { if (thumb) return false; const f = (globalThis as any).__roadFx; return f === 'high' || (f !== 'low' && !lowTier && fxQ >= 1); }
  function ensurePost() {
    if (post || postFailed) return post;
    try {
      post = createPost(renderer, drawLayers, { msaa: tcfg.msaa, bloomDiv: tcfg.bloomDiv }); if (tier !== 'high' && tier !== 'ultra') post.bloom.enabled = false; /* bloom only on High / Ultra */
      post.setSize(canvas.clientWidth || 390, canvas.clientHeight || 844, dpr);
      if ((globalThis as any).__roadFx) (globalThis as any).__roadPost = post; // QA hook only when QA pinned the tier
    } catch (e) { postFailed = true; post = null; console.warn('road post off', e); }
    return post;
  }
  function loop(now: number) {
    raf = requestAnimationFrame(loop);
    if (!last) { last = now; statT0 = now; }
    if (runShakeOff !== 0) { camera.position.x -= runShakeOff; runShakeOff = 0; } // v2 polish: undo last frame's hit shake before the camera is placed
    const el = now - last; if (el < minInterval) return;
    // QA frame stepping (qa/power-shots.mjs): with __roadStepDt set, advance exactly one fixed step per granted frame
    const QA = globalThis as any; if (QA.__roadStepDt) { if (!(QA.__roadSteps > 0)) { last = now; return; } QA.__roadSteps--; }
    let dt = QA.__roadStepDt; if (!dt) { rawDtS = Math.min(0.5, el / 1000); const raw = Math.min(coinPhase ? 0.15 : 0.05, rawDtS); /* in a drive a slow device (< 10 fps) still gets the drive in real time: the 60 Hz sim substeps up to 0.25 s a frame */ dtSm = dtSm <= 0 || raw > dtSm * 1.9 || raw < dtSm * 0.5 ? raw : dtSm + (raw - dtSm) * 0.4; dt = dtSm; } last = now;
    const f0 = performance.now(); frame(dt); const work = performance.now() - f0;
    if (!readyMarked && vehicle && plateName) { readyMarked = true; readyRes(); loadMark('ready'); world.loadProps(); void loadHdr(); if (!deferBg) for (const n of platesLater.splice(0)) void loadPlate(n); }
    if (perf) perf.record(now, el, Math.max(0, perfSimEnd - f0), perfRenMs);
    frameMsAvg = frameMsAvg * 0.9 + work * 0.1; frames++; statFrames++;
    if (!QA.__roadStepDt) { winFrames++; if (el > (1000 / effCap) * 1.45) winMiss++; if (el > winMax) winMax = el; }
    if (now - statT0 >= 1000) {
      lastFps = (statFrames * 1000) / (now - statT0); statFrames = 0; statT0 = now;
      govern();
      winFrames = 0; winMiss = 0; winMax = 0;
    }
    // resolution steps normally wait for the next question; if the drive itself is badly slow (< ~24 fps) apply now: one resize beats seconds of stutter
    if (pendingDpr && (!coinPhase || lastFps < 24)) { dpr = pendingDpr; pendingDpr = 0; resize(); }
  }
  // ---- frame-time governor (perf audit): steady frame pacing beats a higher average. Judged on missed frames (a frame
  // that took > 1.45x the target interval, i.e. a skipped vsync = the judder you see), not on the CPU time of the JS
  // (a phone is usually GPU-bound with idle JS, which made the old governor climb to full resolution at 40 fps and only
  // react below 28 fps). Two struggling 1 s windows step quality down one notch; 8 clean windows try one notch back up,
  // and a notch that fails right after a step up is held off (backoff doubles). Resolution steps wait for the next
  // question (a resize is a reallocation), so nothing changes size mid-drive; no notch recompiles a shader.
  let winFrames = 0, winMiss = 0, winMax = 0, okWindows = 0, effCap = cap, pendingDpr = 0, lastUpAt = -1e9, upHold = 30000, sinceUp = 99;
  let worldLite = !!lowTier;
  const dprFloor = mobileGpu ? Math.min(maxDpr, 1.15) : Math.min(maxDpr, tier === 'low' ? 1.0 : tier === 'medium' ? 1.15 : tier === 'high' ? 1.25 : 1.35);
  const setCap = (c: number) => { effCap = c; minInterval = 1000 / c - Math.min(4, 250 / c); };
  const curDpr = () => pendingDpr || dpr;
  function stepDown(): boolean {
    if (effCap > 30) { setCap(30); return true; } // steady 30 beats judder without sacrificing HD visuals
    if (shadowOn) { shadowOn = false; catcher.visible = false; shadow.visible = true; return true; } // castShadow stays: no recompiles
    if (curDpr() > dprFloor + 1e-3) { pendingDpr = Math.max(dprFloor, curDpr() - 0.25); return true; }
    if (fxQ > 0.5) { fxQ = 0.5; return true; }
    if (!worldLite) { worldLite = true; world.setLite(true); for (const d of rotorDiscs) d.visible = false; return true; } // last notch: no traffic, one mountain ring, no rotor blur
    return false;
  }
  function stepUp(): boolean {
    if (worldLite && !lowTier) { worldLite = false; world.setLite(false); for (const d of rotorDiscs) d.visible = true; return true; }
    if (fxQ < 1 && fxQ0 >= 1) { fxQ = 1; return true; }
    if (curDpr() < maxDpr - 1e-3) { pendingDpr = Math.min(maxDpr, curDpr() + 0.25); return true; }
    if (effCap < cap) { setCap(cap); return true; }
    return false;
  }
  function govern() {
    const QA = globalThis as any; if (QA.__roadStepDt || QA.__roadQA || (typeof document !== 'undefined' && document.hidden)) return;
    if (winFrames < 5 || winMax > 400) { okWindows = 0; return; } // a paused / backgrounded tab or a load stall is not a frame-rate verdict
    sinceUp++;
    const miss = winMiss / winFrames, fps = lastFps;
    const budgetMs = (1000 / Math.max(24, effCap)) * 1.35;
    const struggling = miss > 0.22 || fps < effCap * 0.78 || (runOn && frameMsAvg > budgetMs);
    if (struggling) {
      okWindows = 0;
      if (sinceUp <= 3 && performance.now() - lastUpAt < 6000) { upHold = Math.min(upHold * 2, 8 * 60000); slowWindows = 0; stepDown(); lastUpAt = performance.now(); return; } // the last step up was too much
      if (++slowWindows >= 3) { slowWindows = 0; stepDown(); }
    } else {
      slowWindows = 0;
      if (miss < 0.02 && ++okWindows >= 16 && performance.now() - lastUpAt > upHold) { okWindows = 0; if (stepUp()) { lastUpAt = performance.now(); sinceUp = 0; } }
    }
  }
  const onResize = () => resize(); window.addEventListener('resize', onResize);
  // Mobile browsers can keep issuing animation frames while a tab is backgrounded. Stop the
  // render loop entirely when hidden, then restart with a fresh time origin so returning from
  // the app switcher never simulates a huge catch-up step or burns battery off-screen.
  const onVisibility = () => {
    if (document.hidden) {
      if (raf) cancelAnimationFrame(raf);
      raf = 0;
      last = 0;
      dtSm = 0;
      return;
    }
    if (!o.still && !disposed && !raf) {
      last = 0;
      dtSm = 0;
      statT0 = performance.now();
      raf = requestAnimationFrame(loop);
    }
  };
  if (!o.still && typeof document !== 'undefined') document.addEventListener('visibilitychange', onVisibility);
  resize();
  if (!o.still && !(typeof document !== 'undefined' && document.hidden)) raf = requestAnimationFrame(loop);

  return {
    /** t1076u RR runner hooks (see runOn above) */
    runner: {
      /** rr-gfx loading screen: everything the run needs, with real progress (tasks done / total). Rejects on a failed or
       *  stalled asset (240 s) so the screen can offer Retry; finishes with a sliced shader warm-up of the whole scene. */
      async preload(extra: [string, () => Promise<unknown>][], onProg: (done: number, total: number, label: string) => void) {
        deferBg = true; (world as any).deferLate?.();
        const tasks: [string, () => Promise<unknown>][] = [
          ['City', () => readyP], ['Streets', () => { world.loadProps(); return world.ready; }], ['Night light', () => loadHdr()], ['Downtown', () => downtown ? downtown.preload() : Promise.resolve()], ...extra,
        ]; // load time (t1090u follow-up): only what the first minute needs. The sky HDR follows the first frame on its own;
        // Downtown + the rides stream in the background once the run is on (backgroundLoad) and are gated until ready.
        const mi0 = minInterval; void readyP.then(() => { minInterval = Math.max(minInterval, 1000); }); // behind the opaque loading screen: 1 fps is plenty, the CPU goes to parsing
        const total = tasks.length + 1; let done = 0; onProg(0, total, tasks[0][0]);
        const lim = <T,>(p: Promise<T>, label: string) => Promise.race([p, new Promise<T>((_, rej) => setTimeout(() => rej(new Error(label + ' timed out')), 240000)) /* stall guard: Fast 3G needs ~2-3 min for the full set */]);
        const pending = tasks.map((t) => t[0]); // the label names what is still loading, not what just finished
        await Promise.all(tasks.map(([label, f]) => lim(Promise.resolve().then(f), label).then(() => { done++; pending.splice(pending.indexOf(label), 1); onProg(done, total, pending[0] ?? 'Shaders'); })));
        minInterval = mi0; onProg(done, total, 'Shaders');
        // the run adds 2 lights + its layer; three.js rebuilds every program when the light set changes, so compile with them in (was a ~2.6 s hitch at run start)
        if (!runLayer.parent) scene.add(runLayer); const lit = !runRim.parent; if (lit) scene.add(runRim, runRim.target, runFill);
        await warmUpSliced(scene, [scene.fog ?? fog]); void lit; /* the run keeps its fog: one variant, not two */ /* kept in: the run starts right after (on(true) sets their intensity) */ onProg(total, total, 'Ready');
      },
      /** after the run starts: Downtown's models stream in (hidden until a Downtown zone is entered with them ready), then shaders for them */
      backgroundLoad() {
        deferBg = false; (world as any).loadLate?.(); for (const n of platesLater.splice(0)) void loadPlate(n);
        // t1171u: asynchronously pre-warm Road to Riches ride GLBs right after start so mid-run swaps have zero parse/compile stutter
        const preRides: RideId[] = ['skate', 'bike', 'moped', 'muscle', 'suv', 'sports', 'heli', 'propplane', 'jet', 'fighter'];
        void (async () => {
          for (const rid of preRides) {
            if (disposed) break;
            try { await Promise.all(rideModelFiles(rid).filter((f) => /\.(gltf|glb)$/.test(f)).map((f) => loadModel(f))); } catch {}
            await new Promise((r) => setTimeout(r, 80));
          }
        })();
        const p = downtown?.preload(); return p ? p.then(() => { (globalThis as any).__rrDtLoadedAt = Math.round(performance.now()); return warmUp(downtown!.group, true); }).catch(() => {}) : Promise.resolve();
      },
      /** files of a ride (GLB + textures) fetched + parsed now, so a ride pickup mid-run doesn't stall */
      preloadRide(id: RideId) { return Promise.all(rideModelFiles(id).filter((f) => /\.(gltf|glb)$/.test(f)).map((f) => loadModel(f))); },
      on(v: boolean, tick: ((dt: number) => void) | null = null) { if ((globalThis as any).__runLog) (globalThis as any).__runLog.push({ e: 'on', v, at: Math.round(performance.now()) }); runOn = v; runTick = v ? tick : null; runFrozen = false; runManual = false;
        // night kept, visibility raised for the run: a touch more exposure, a cool sky/ground fill and a cyan rim on the runner (2 cheap lights, no shadows / post)
        if (v) { if (!runLayer.parent) scene.add(runLayer); runExpo = renderer.toneMappingExposure; renderer.toneMappingExposure = runExpo * 1.26; runRim.intensity = 1.6; runFill.intensity = 0.55; for (const L of layers) L.uniforms.runGlow.value = 1; natU.value = 1; world.setWetFloor?.(0.55); world.setRoadside(1); scene.add(runRim, runRim.target, runFill); }
        else { runHitT = 0; runShake = 0; runHitMatsRestore(); runX = runY = runCrouch = runSlide = runLean = runPitch = 0; natU.value = 0; world.setWetFloor?.(0); world.setRoadside(0); world.setRunLanes(0); downtown?.setLanes(0); coinSteerX = 0; scene.remove(runLayer, runRim, runRim.target, runFill); for (const L of layers) L.uniforms.runGlow.value = 0; renderer.toneMappingExposure = runExpo; tilt?.scale.set(1, 1, 1); } },
      lean(v: number) { runLean = v; },
      /** runner: district crossfade length (s); 0..1 progress of the blend in flight (-1 = none) */
      zoneBlend(s?: number) { if (s != null) ZB_S = s; return zb ? Math.min(1, zb.t / ZB_S) : -1; },
      /** runner flight: nose pitch (rad, + = nose up) */
      pitch(v: number) { runPitch = v; },
      view: () => view,
      rim(ax: number, ay: number, az: number, bx: number, by: number, bz: number) { runRim.position.set(ax, ay, az); runRim.target.position.set(bx, by, bz); runRim.target.updateMatrixWorld(); },
      alt: () => (def.air ? alt : 0), air: () => !!def.air,
      /** QA only: the road runs on this fixed-step clock instead of the frame clock (deterministic tests) */
      manual(v: boolean) { runManual = v; },
      step(n: number, dt: number) { runStepping = true; try { for (let i = 0; i < n; i++) frame(dt); } finally { runStepping = false; } },
      pose(x: number, y: number, crouch: number, slide = 0) { runX = x; runY = y; runCrouch = Math.max(0, Math.min(1, crouch)); runSlide = Math.max(0, Math.min(1, slide)); },
      freeze(v: boolean) { if ((globalThis as any).__runLog && v !== runFrozen) (globalThis as any).__runLog.push({ e: 'freeze', v, at: Math.round(performance.now()), st: new Error().stack?.split('\n').slice(2, 4).join(' | ') }); runFrozen = v; },
      /** t1146u: clean Game Over settle — stop any spinning/tumbling, clear red hit tint & camera shake, stand cleanly upright, then freeze */
      settle() {
        runHitT = 0; runShake = 0;
        if (runShakeOff !== 0) { camera.position.x -= runShakeOff; runShakeOff = 0; }
        runHitMatsRestore();
        runY = 0; runCrouch = 0; runSlide = 0; runLean = 0; runPitch = 0;
        if (tilt) { tilt.rotation.set(0, 0, 0); tilt.position.set(0, 0, 0); tilt.scale.set(1, 1, 1); }
        if (vehicle) { vehicle.position.y = 0; vehicle.rotation.set(0, Math.PI, 0); }
        if (qRun && mixer) {
          qRun.w = 0;
          qRun.run.setEffectiveWeight(0);
          qRun.sprint?.setEffectiveWeight(0);
          qRun.idle.setEffectiveWeight(1);
          mixer.update(1 / 60);
        }
        runFrozen = true;
      },
      dist: () => roadDist,
      lanes(w: number) { world.setRunLanes(w); downtown?.setLanes(w); },
      /** metres of road path ahead of the ride (path table reach: PATH_N samples x spacing) */
      reach() { return (PATH_N - PATH_BEHIND - 2) * pathD; },
      /** runner: push the fog out so a fast ride sees its reaction distance (never nearer than the ride's normal fog) */
      fogFar(f: number) { if (groundWorld || worldOn) fog.far = Math.max(fog.near + 50, f); },
      point(a: number, x: number, y: number, out: THREE.Vector3) { onPath(a, x, y); return out.copy(pp); },
      yaw: (a: number) => -pathHeading(world.path.tab, pathD, a),
      layer: runLayer, camera,
      /** v2 polish: hit feedback (damage tint on the runner + camera shake). Visual only: lives / collisions are untouched. shake=false for reduced motion */
      hitFx(shake = true) { if (!runOn) return; runHitT = RUN_HIT_S; if (shake) runShake = RUN_SHAKE_S; if (!runHitMats.size && vehicle) vehicle.traverse((o: any) => { const ms = o.isMesh ? (Array.isArray(o.material) ? o.material : [o.material]) : []; for (const m of ms) if (m && m.isMeshStandardMaterial && !runHitMats.has(m)) { runHitMats.set(m, [m.emissive.getHex(), m.emissiveIntensity]); m.emissive.setHex(0x8b092c); m.emissiveIntensity = 0.8; } }); },
      hitFxState: () => ({ hit: +runHitT.toFixed(3), shake: +runShake.toFixed(3), mats: runHitMats.size }),
      coinLook: () => ({ rimGeo: coinRimGeo, rimMat: coinRimMat, faceGeo: coinFaceGeo, faceMat: coinFaceMat, glowTex }),
      rideDims: () => ({ w: dim.w, h: dim.h, len: dim.len }),
      /** QA only: where the ride is, where the camera is and where the ride lands on screen (NDC) */
      probe() { const v = new THREE.Vector3(); const rp = vehicle ? vehicle.getWorldPosition(v.clone()) : null; const c = camera.getWorldPosition(new THREE.Vector3()); const n = rp ? rp.clone().add(new THREE.Vector3(0, Math.max(0.5, dim.h * 0.5), 0)).project(camera) : null;
        let meshes = 0, hiddenM = 0, culled = 0; vehicle?.traverse((o: any) => { if (o.isMesh) { meshes++; if (!o.visible) hiddenM++; if (o.frustumCulled) culled++; } });
        return { camLocal: camera.position.toArray().map((x) => +x.toFixed(2)), base: camBaseP.toArray().map((x) => +x.toFixed(2)), pathLook: +pathLook.toFixed(3), par: camera.parent?.type ?? null, gw: groundWorld, view, veh: rp?.toArray().map((x) => +x.toFixed(2)), cam: c.toArray().map((x) => +x.toFixed(2)), ndc: n?.toArray().map((x) => +x.toFixed(2)), vis: !!vehicle?.visible, rootVis: root.visible, meshes, hiddenM, culled, camSx: +camSx.toFixed(2), runX, steer: +coinSteerX.toFixed(2), clip: renderer.clippingPlanes.length, fov: camera.fov, near: camera.near, far: camera.far, rotY: +camera.rotation.y.toFixed(3) }; },
    },
    setZone, setVehicle, worldStats: () => world.stats(), mergeStats: () => lastMerge,
    setView(v: RoadView) { view = v; streakGroup.visible = false; dimTarget = thumb ? 1 : v === 'question' ? 0.55 : v === 'garage' ? 0.35 : 1; resize(); },
    /** the clear screen band (fractions of the height) the UI leaves for the ride in the current screen state */
    setBand(top: number, bottom: number) { if (Math.abs(top - bandT) + Math.abs(bottom - bandB) < 0.002) return; bandT = top; bandB = bottom; frameCamera(); },
    setSpeed(mps: number) { targetSpeed = mps; if (mps > 0) cruiseRef = mps; },
    /** live ground speed as a multiple of the ride's set cruise speed (1 = cruising; >1 rush; 0 stopped), for the gauge */
    speedFactor(): number { if (cruiseRef <= 0) return 0; const f = (Math.max(0, speed) * boostSpeedMul(boost) * rush * dbMul) / cruiseRef; return Math.abs(f - 1) < 0.015 ? 1 : f < 0.01 ? 0 : f; },
    /** the ride's Power level: speeds up every cadence-type animation (road.ts animRate) */
    /** QA: soles vs deck for board rides (gap above the grip tape, inside the deck outline) */
    soleCheck: () => soleCheck(),
    setPower(level: number) { power = Math.max(0, level); },
    setSpeedNow(mps: number) { targetSpeed = mps; speed = mps; },
    setBoost(b: number) { boost = Math.max(0, Math.min(1, b)); },
    /** visual-only Boost burst (a Rare+ answer, strength scaled by Cash Boost / turbo, 0..1) for ms: flame, speed lines, FOV kick, gold glow. Speed and coins are untouched. */
    fxBurst(k: number, ms: number) { fxBK = Math.max(0, Math.min(1, k || 0)); fxBMs = fxBK > 0 ? Math.max(600, ms || 0) : 0; fxBAge = 0; },
    /** gold glow strength for an owned Cash Boost (0..1), shown while the coin drive runs */
    setCashGlow(k: number) { cashGlow = Math.max(0, Math.min(1, k || 0)); },
    /** effects tier: 1 full (warp lines, all sparks), 0.5 reduced; the scene also drops to 0.5 by itself if it can't hold the frame rate */
    /** Settings > Camera shake: off removes the boost rumble and the coin-pickup kick shake (the slow chase sway stays) */
    setShake(on: boolean) { shakeOn = on; },
    setFxQuality(q: number) { fxQ = fxQ0 = q >= 0.75 ? 1 : 0.5; },
    /** after a right answer: the world rushes past at k x the ride's speed (RUSH per tier, road.ts); 0 / 1 = normal */
    setRush(k: number) { rushT = Math.max(1, k || 1); },
    /**
     * after a right answer: rush down the road until the ride passes the goal mile marker (fromMi -> toMi labels), then
     * settle back to cruise; resolves when the goal is passed (the next question waits for it). k = peak burst (RUSH).
     */
    travelTo(fromMi: number, toMi: number, k: number, secs: number, fmt: (mi: number) => string): Promise<void> {
      if (trip) { const d = trip.done; trip = null; d(); }
      return new Promise<void>((done) => { tripReq = { fromMi, toMi, k: Math.max(1.5, k), secs, fmt, done }; });
    },
    clearMarkers() { markers.clear(); trip = null; tripReq = null; },
    markerStops: () => markers.stops(),
    /** plate live effects on / off (reduced motion) */
    setLive(on: boolean) { for (const L of layers) L.uniforms.live.value = on ? 1 : 0; },
    /** render n frames synchronously (stills for screenshots) */
    step(n = 1, dt = 1 / 30) { for (let i = 0; i < n; i++) frame(dt); },
    stats(): RoadStats { return { fps: Math.round(lastFps * 10) / 10, frameMs: Math.round(frameMsAvg * 100) / 100, dpr, frames, drawCalls: renderer.info.render.calls, triangles: renderer.info.render.triangles, dim: { ...dim }, alt: Math.round(alt * 10) / 10, foot: mode === 'walk' && bones.foot_L ? (() => { const v = new THREE.Vector3().setFromMatrixPosition(bones.foot_L.matrixWorld); const w = new THREE.Vector3().setFromMatrixPosition(bones.foot_R.matrixWorld); return [v.y, v.z, w.y, w.z].map((x) => Math.round(x * 1000) / 1000); })() : undefined, runHz: mode === 'walk' && speed > 0.3 ? Math.round((speed / runCycleM) * 100) / 100 : 0, slip } as RoadStats; },
    preload(names: string[]) { names.forEach((n) => { if ((readyMarked && !deferBg) || n === plateName) void loadPlate(n); else if (!platesLater.includes(n)) platesLater.push(n); }); }, // the next zone's plate waits for the first frame
    startCoinPhase(opts: { spacing: number; value: number; speedMps?: number; boost?: boolean; reducedMotion?: boolean; onCollect?: (cash: number, n: number) => void; onEnd?: (passed: number, got: number) => void; /** seeded layout (friend challenges) */ rand?: () => number }): string {
      hideCoins(); coinWall = newDriveWall(); /* stamped on the drive's first frame */
      coinReduced = !!opts.reducedMotion;
      onCoinCollect = opts.onCollect ?? null;
      onCoinEnd = opts.onEnd ?? null;
      coinSteer = 0; coinSteerX = 0; coinPaused = false;
      coinRand = opts.rand ?? null;
      coinPhase = createPhase({ rand: opts.rand, travel: roadDist, spacing: opts.spacing, value: opts.value, speedMps: opts.speedMps, boost: opts.boost, bands: def.air && FLY[mode]?.alt ? AIR_BANDS : undefined, ride: def.air ? mode : undefined }); // aircraft: coins in height bands (David 7:09 PM); pickup uses this ride's wing reach
      syncCoinVisuals(coinPhase.travel);
      return coinLayoutKey(coinPhase);
    },
    /** QA: the path under the ride (u in drives), its grade and turn rate at u; setPathU jumps along the path */
    pathAt: (u?: number) => { const q = u ?? pathU; return { u: q, L: pathS.L, grade: gradeAt(q, pathS.grade), turn: headingRate(q, pathS.head), d: pathD }; },
    setPathU(u: number) { pathU = u; },
    stopCoinPhase() { coinPhase = null; onCoinEnd = null; onCoinCollect = null; hideCoins(); },
    setSteer(v: number) { coinSteer = Math.max(-1, Math.min(1, v)); },
    /** aircraft: climb input (-1 skim the deck … 0 cruise ~25 ft … 1 full climb); the height holds when you let go */
    setClimb(v: number) { climbC = Math.max(-1, Math.min(1, v)); },
    /** aircraft in low flight: the live height above the ground under it (m), else null */
    agl(): number | null { return lowAir() ? (aglSm < 0 ? aglNow : aglSm) : null; },
    setCoinPaused(on: boolean) { coinPaused = !!on; },
    coinPhase: () => (coinPhase ? { active: true, t: coinPhase.elapsedMs, collected: coinPhase.collectedIds.length, cash: coinPhase.collectedValue, spawning: coinPhase.spawning, rideX: coinPhase.x, next: coinPhase.coins.slice(0, 3).map((c) => [Math.round(c.travel - coinPhase!.travel), +c.x.toFixed(2)]), coins: coinPhase.coins.map((c) => [Math.round(c.travel - coinPhase!.travel), +c.x.toFixed(1), c.y ?? null, c.boost ? 1 : 0]), rideY: coinPhase.y ?? null, phaseMs: coinPhase.phaseMs, hasBoost: coinPhase.hasBoost, boosted: coinPhase.boosted } : { active: false, t: 0, collected: 0, cash: 0, spawning: false }),
    dispose() { disposed = true; downtown?.dispose(); perf?.dispose(); if (raf) cancelAnimationFrame(raf); raf = 0; window.removeEventListener('resize', onResize); if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', onVisibility); post?.dispose(); renderer.dispose(); ktx2.dispose(); },
  };
}
export type RoadScene = Awaited<ReturnType<typeof createRoadScene>>;
