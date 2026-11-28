/**
 * Road to Riches renderer (web, three.js). The approved v2 look: a painted night plate per scenery zone (project-owned
 * art, public/road/plates) with a live PBR ride on top (free CC0 tevy.dev models, HDRI light from a CC0 Poly Haven
 * panorama), contact shadow, light glows on the wet road and neon speed streaks.
 *
 * Alive pass (David, Nov 25 9:43 AM): the plate is shaded live, in plate space so effects stay glued to the painting
 * while it moves: drifting clouds, twinkling windows / stars / neon, flowing waterfalls, rippling water and shimmering
 * wet-road reflections, live fireworks over the Blvd and the Riches, and depth-weighted parallax (the road edges rush
 * past faster than the skyline). On top, 3D ambient life (no traffic since Nov 25 4:35 PM),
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
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { KTX2Loader } from './vendor/KTX2Loader.js';
import { HDRLoader } from 'three/examples/jsm/loaders/HDRLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { createWorld, bendAt } from './world';
import { createMarkers, markerLayout, type MarkerStop } from './markers';
import { createSky } from './sky';
import { goldPlan, GOLD_TRIM_RE, boostSpeedMul, type GoldPlan } from './upgrades';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import { AIR_STREAM, SPACE_STREAM, cruiseMps, animRate, type RideId } from './road';
import { COIN_POOL, createPhase, stepPhase, steerToX, type CoinPhaseState, type CoinSpot } from './coins';
import { VEHICLES, VehicleDef } from './vehicles';
import { makeRig, gripAnchors, rimAnchors, type Rig } from './rig';

/** models whose nose isn't on +Z: extra garage turn so the front faces the viewer */
const GARAGE_TURN: Partial<Record<string, number>> = { heli: 0.95, fighter: 0.95, jet: 0.95, spaceplane: 0.95, skate: -0.77, longboard: -0.77 }; // boards: turn so the deck shows at three-quarters, not edge-on
export type RoadView = 'menu' | 'chase' | 'question' | 'garage' | 'finale';
/**
 * hd: load the 2x Real-ESRGAN plates (1800x3200 WebP, public/road/plates-hd/) instead of the 900x1600 JPEG fallback
 * (low quality setting, low-memory devices or Save-Data). maxDpr: render up to this device pixel ratio (2-3x).
 */
export interface RoadSceneOpts { canvas: HTMLCanvasElement; base?: string; fpsCap?: number; maxDpr?: number; still?: boolean; hd?: boolean; /** debug: keep the procedural sky dome instead of the painted backdrop */ noPlateBg?: boolean }
export interface RoadStats { fps: number; frameMs: number; dpr: number; frames: number; drawCalls: number; triangles: number; dim?: { w: number; h: number; len: number }; alt?: number; runHz?: number; slip?: number; foot?: number[] }

const PLATE_HORIZON = 0.54; // vanishing point of every plate (fraction of height from the top)

/** Live-effect regions per plate, in plate uv with y measured from the TOP: [x0, y0, x1, y1]. */
type Rect = [number, number, number, number];
interface PlateFx { clouds: number; water?: Rect[]; falls?: Rect[]; fireworks?: Rect; lamps: boolean }
const PLATE_FX: Record<string, PlateFx> = {
  backroads: { clouds: 0.5, lamps: false },
  'road-town': { clouds: 0.42, lamps: true },
  suburbs: { clouds: 0.42, lamps: true },
  coast: { clouds: 0.46, water: [[0, 0.5, 0.56, 0.63]], lamps: true },
  uptown: { clouds: 0.4, lamps: true },
  'road-city': { clouds: 0.3, lamps: true },
  checkpoint: { clouds: 0, fireworks: [0, 0, 1, 0.37], lamps: true },
  'mansion-menu': { clouds: 0.42, falls: [[0.55, 0.48, 0.655, 0.62]], water: [[0.42, 0.6, 0.72, 0.665]], lamps: false },
  island: { clouds: 0.46, water: [[0, 0.5, 0.47, 0.66], [0.6, 0.5, 1, 0.64]], lamps: false },
  riches: { clouds: 0, fireworks: [0, 0, 1, 0.36], falls: [[0.615, 0.37, 0.665, 0.5], [0.725, 0.355, 0.8, 0.5]], water: [[0.36, 0.665, 0.64, 0.775]], lamps: false },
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
function cloudTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d')!;
  for (let i = 0; i < 14; i++) { const x = 30 + Math.random() * 68, y = 44 + Math.random() * 40, r = 18 + Math.random() * 22; const gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, 'rgba(255,255,255,0.5)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, 128, 128); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

const PLATE_VS = `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;
const PLATE_FS = `uniform sampler2D map; uniform vec2 cover; uniform float zoom; uniform float opacity; uniform vec2 anchor; uniform float dim;
uniform float time; uniform float cloudY;
uniform float bgMode; uniform float panX; uniform vec3 bgFog; uniform float flyK; uniform float hzU; uniform float scaleU; uniform float ph; uniform float spaceU; uniform float hgtU; uniform float cloudU; uniform float scrollU; uniform float aspU; uniform float w3d; uniform vec4 water[2]; uniform vec4 falls[2]; uniform vec4 fw; uniform float fwOn; uniform float live; varying vec2 vUv;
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
    // fireworks: the painted bursts pulse; new shells keep bursting
    if (fwOn > 0.5) {
      float fr = inRect(p, fw, 0.04);
      if (fr > 0.0) {
        c *= 1.0 + fr * 0.45 * sin(time * 2.4 + hash(floor(p * 34.0)) * 6.28) * smoothstep(0.45, 0.9, L);
        for (int k = 0; k < 3; k++) {
          float fk = float(k); float tt = time / 2.6 + fk * 0.37; float id = floor(tt); float ph = fract(tt);
          vec2 ctr = fw.xy + (fw.zw - fw.xy) * vec2(0.12 + 0.76 * hash(vec2(id, fk + 1.0)), 0.18 + 0.55 * hash(vec2(fk + 3.0, id)));
          ctr.y += ph * ph * 0.03;
          vec2 q = (p - ctr) * vec2(0.5625, 1.0); float dist = length(q); float rad = 0.075 * sqrt(ph);
          float ang = atan(q.y, q.x);
          float rays = pow(abs(cos(ang * 7.0 + id * 1.7)), 28.0);
          float shell = smoothstep(rad + 0.006, rad - 0.004, dist) * smoothstep(rad * 0.25, rad, dist);
          vec3 col = 0.5 + 0.5 * cos(6.28 * (hash(vec2(id, fk)) + vec3(0.0, 0.33, 0.67)));
          c += col * rays * shell * pow(1.0 - ph, 1.4) * 1.8 * fr;
        }
      }
    }
  }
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

export async function createRoadScene(o: RoadSceneOpts) {
  const base = o.base ?? '/road/';
  const canvas = o.canvas;
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: 'high-performance', preserveDrawingBuffer: !!o.still });
  const maxDpr = Math.min(o.maxDpr ?? 2, window.devicePixelRatio || 1);
  const maxAniso = renderer.capabilities.getMaxAnisotropy();
  let dpr = maxDpr;
  renderer.setPixelRatio(dpr);
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.autoClear = false;

  // ---- plate layers (two, for crossfades and the endless dolly loop)
  const plateScene = new THREE.Scene(); const plateCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const quad = new THREE.PlaneGeometry(2, 2);
  const timeU = { value: 0 };
  const mkLayer = () => { const m = new THREE.ShaderMaterial({ vertexShader: PLATE_VS, fragmentShader: PLATE_FS, transparent: true, depthTest: false, depthWrite: false,
    uniforms: { map: { value: null }, cover: { value: new THREE.Vector2(1, 1) }, zoom: { value: 1 }, opacity: { value: 0 }, anchor: { value: new THREE.Vector2(0.5, 1 - PLATE_HORIZON) }, dim: { value: 1 },
      time: timeU, cloudY: { value: 0 }, water: { value: [new THREE.Vector4(-1, -1, -1, -1), new THREE.Vector4(-1, -1, -1, -1)] }, falls: { value: [new THREE.Vector4(-1, -1, -1, -1), new THREE.Vector4(-1, -1, -1, -1)] },
      fw: { value: new THREE.Vector4(-1, -1, -1, -1) }, fwOn: { value: 0 }, live: { value: 1 },
      bgMode: { value: 0 }, panX: { value: 0 }, bgFog: { value: new THREE.Color() }, flyK: { value: 0 }, hzU: { value: PLATE_HORIZON }, scaleU: { value: 1 }, ph: { value: PLATE_HORIZON }, spaceU: { value: 0 }, hgtU: { value: 3 }, cloudU: { value: 0 }, scrollU: { value: 0 }, w3d: { value: 0 }, aspU: { value: 0.46 } } });
    const mesh = new THREE.Mesh(quad, m); mesh.frustumCulled = false; plateScene.add(mesh); return m; };
  const layers = [mkLayer(), mkLayer()];
  const setFx = (m: THREE.ShaderMaterial, name: string) => {
    const fx = PLATE_FX[name] ?? { clouds: 0.4, lamps: true }; const u = m.uniforms; const R = (r?: Rect) => (r ? new THREE.Vector4(r[0], r[1], r[2], r[3]) : new THREE.Vector4(-1, -1, -1, -1));
    u.cloudY.value = fx.clouds; u.water.value = [R(fx.water?.[0]), R(fx.water?.[1])]; u.falls.value = [R(fx.falls?.[0]), R(fx.falls?.[1])]; u.fw.value = R(fx.fireworks); u.fwOn.value = fx.fireworks ? 1 : 0;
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
      const lo = () => texLoader.loadAsync(`${base}plates/${name}.jpg`).then((t) => prep(t, false));
      plates.set(name, o.hd ? texLoader.loadAsync(`${base}plates-hd/${name}.webp`).then((t) => prep(t, true)).catch(lo) : lo());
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
  const pmrem = new THREE.PMREMGenerator(renderer);
  const hdr = await new HDRLoader().loadAsync(`${base}env-night-city.hdr`); hdr.mapping = THREE.EquirectangularReflectionMapping;
  scene.environment = pmrem.fromEquirectangular(hdr).texture; hdr.dispose(); pmrem.dispose();
  scene.environmentIntensity = 0.8; scene.environmentRotation = new THREE.Euler(0, 1.2, 0);
  scene.add(new THREE.HemisphereLight(0x8a6bff, 0x10051e, 0.7));
  const key = new THREE.DirectionalLight(0xffd9f2, 0.6); key.position.set(-3, 6, 4); scene.add(key);
  const magenta = new THREE.PointLight(0xff3fd0, 10, 14); const cyan = new THREE.PointLight(0x22e6ff, 10, 14); scene.add(magenta, cyan);

  const ktx2 = new KTX2Loader().setTranscoderPath(`${base}libs/`).detectSupport(renderer);
  const gltfLoader = new GLTFLoader().setKTX2Loader(ktx2 as any).setMeshoptDecoder(MeshoptDecoder);
  const models = new Map<string, Promise<any>>();
  const loadModel = (file: string) => { if (!models.has(file)) models.set(file, gltfLoader.loadAsync(`${base}models/${file}`)); return models.get(file)!; };

  const glowTex = glowTexture(); const streakTex = streakTexture(); const shadowTex = softShadowTexture(); const cloudTex = cloudTexture();
  const additive = (color: THREE.Color, map = glowTex, opacity = 1) => new THREE.SpriteMaterial({ map, color, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, transparent: true, opacity });
  // the real 3D world you fly over (streamed chunks, instanced CC0 + procedural props, the neon road, fog)
  const world = createWorld((u) => gltfLoader.loadAsync(u), base, renderer.capabilities.getMaxAnisotropy()); scene.add(world.group);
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
  const RIDE_LAYER = 1; [key, magenta, cyan].forEach((l) => l.layers.enableAll()); scene.children.forEach((c) => { if ((c as any).isLight) c.layers.enableAll(); });
  const dimScene = new THREE.Scene(); const dimMat = new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0, depthTest: false, depthWrite: false });
  { const q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), dimMat); q.frustumCulled = false; dimScene.add(q); }
  let dimC = 1;
  if (o.still) await world.ready;
  const root = new THREE.Group(); scene.add(root);
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false, toneMapped: false }));
  shadow.rotation.x = -Math.PI / 2; shadow.position.y = 0.01; shadow.renderOrder = 1; scene.add(shadow);

  // speed streaks: thin neon dashes on the road surface; they move at exactly the ground speed (the feet / wheels match them)
  const streaks: THREE.Mesh[] = [];
  const streakGroup = new THREE.Group(); scene.add(streakGroup);
  for (let i = 0; i < 18; i++) {
    const col = i % 3 === 0 ? new THREE.Color(0.5, 2.2, 2.6) : i % 3 === 1 ? new THREE.Color(2.4, 0.4, 2.0) : new THREE.Color(2.2, 1.6, 0.5);
    const m = new THREE.Mesh(new THREE.PlaneGeometry(0.07, 5), new THREE.MeshBasicMaterial({ map: streakTex, color: col, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
    m.rotation.x = -Math.PI / 2; m.userData.lane = (i % 6) - 2.5; m.userData.z = -Math.random() * 90; streakGroup.add(m); streaks.push(m);
  }
  // (no coins in any animation: David, Nov 25 6:26 PM)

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
  // contrails / exhaust trails for aircraft and rockets
  const trailGeo = new THREE.PlaneGeometry(1, 1).translate(0, -0.5, 0);
  const trails: THREE.Mesh[] = [];

  // ---- vehicle state
  let def: VehicleDef = VEHICLES.walk; let mode: RideId = 'walk'; let vehicle: THREE.Object3D | null = null; let mixer: THREE.AnimationMixer | null = null;
  let spinners: { o: THREE.Object3D; axis: 'x' | 'y' | 'z'; rate: number; wheel: boolean }[] = [];
  let steerNodes: THREE.Object3D[] = []; let steeringWheel: THREE.Object3D | null = null; let pedals: THREE.Object3D[] = []; let cranks: THREE.Object3D | null = null;
  let hidden: THREE.Object3D[] = []; let tilt: THREE.Group | null = null; let body: THREE.Object3D | null = null;
  const glows: THREE.Sprite[] = []; const flames: THREE.Sprite[] = [];
  let paintColor = new THREE.Color(0x5b16c9); let gold = false; let goldLevel = 0;
  let view: RoadView = 'chase'; let power = 0; let cruiseRef = 0; let speed = 0; let targetSpeed = 0; let boost = 0; let t = 0; let rushT = 1, rush = 1;
  let zoom = 1; let carYaw = 0; let alt = 0; let camH = 0;
  let vehicleToken = 0;
  let dim = { w: 1, h: 1, len: 1 };
  // rider / runner
  let rider: THREE.Object3D | null = null; let rig: Rig | null = null; let riderKind: 'walk' | 'stand' | 'sit' | null = null;
  const bones: Record<string, THREE.Object3D> = {};
  let runPhase = 0; let runCycleM = 2.6; let runLift: number[] = []; const GAITS = [0.55, 1]; let gaitCycle = [1.4, 2.6]; let gaitLift: number[][] = [[], []]; let gaitK = 1; let gaitWarp: number[][] = [[], []]; let runDist = 0; let runWarp: number[] = []; let crank = 0; let slip = 0;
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

  // collectible gold coins for the post-answer driving phase (procedural / own art)
  const coinGroup = new THREE.Group(); scene.add(coinGroup);
  const coinGeo = new THREE.CylinderGeometry(0.55, 0.55, 0.1, 32); coinGeo.rotateX(Math.PI / 2);
  const coinRimGeo = new THREE.TorusGeometry(0.48, 0.07, 8, 28);
  const coinMat = new THREE.MeshStandardMaterial({ color: 0xffd24a, metalness: 1, roughness: 0.16, emissive: new THREE.Color(0xc98600), emissiveIntensity: 0.9, envMapIntensity: 1.6 });
  type CoinVis = { root: THREE.Group; mesh: THREE.Mesh; ring: THREE.Mesh; glow: THREE.Sprite; spot: CoinSpot | null; collecting: number };
  const coinPool: CoinVis[] = [];
  for (let i = 0; i < COIN_POOL; i++) {
    const root = new THREE.Group(); root.visible = false;
    const mesh = new THREE.Mesh(coinGeo, coinMat); root.add(mesh);
    const ring = new THREE.Mesh(coinRimGeo, coinMat); root.add(ring);
    const glow = new THREE.Sprite(additive(new THREE.Color(2.1, 1.5, 0.35), glowTex, 0.72)); glow.scale.set(1.7, 1.7, 1); root.add(glow);
    coinGroup.add(root); coinPool.push({ root, mesh, ring, glow, spot: null, collecting: 0 });
  }
  const burstPool: { s: THREE.Sprite; life: number; vx: number; vy: number; vz: number }[] = [];
  for (let i = 0; i < 16; i++) {
    const s = new THREE.Sprite(additive(new THREE.Color(2.4, 1.85, 0.4), glowTex, 0)); s.visible = false; coinGroup.add(s); burstPool.push({ s, life: 0, vx: 0, vy: 0, vz: 0 });
  }
  let coinPhase: CoinPhaseState | null = null; let coinSteer = 0; let coinSteerX = 0; let coinPaused = false; let coinReduced = false;
  let onCoinCollect: ((cash: number, n: number) => void) | null = null; let onCoinEnd: (() => void) | null = null;
  function hideCoins() { for (const c of coinPool) { c.root.visible = false; c.spot = null; } }
  function placeSpot(spot: CoinSpot, travel: number) {
    let vis = coinPool.find((c) => c.spot && c.spot.id === spot.id);
    if (!vis) vis = coinPool.find((c) => !c.spot && !c.root.visible && c.collecting <= 0) ?? coinPool.find((c) => !c.spot && c.collecting <= 0);
    if (!vis) return;
    vis.spot = spot; vis.collecting = 0;
    const z = -(spot.travel - travel);
    const [bx, by] = bendAt(z, { x: bendX, y: bendY });
    const hover = 0.85 + (coinReduced ? 0 : 0.12 * Math.sin(t * 3.2 + spot.id));
    let x = spot.x + bx;
    // magnet pull: draw near coins toward the vehicle's lane
    const dz = -z;
    if (dz < 5.5 && dz > -1 && !coinReduced) {
      const pull = Math.max(0, 1 - dz / 5.5);
      x += (coinSteerX - x) * pull * 0.65;
    }
    vis.root.position.set(x, (groundWorld ? 0.2 : alt) + hover + by, z);
    vis.root.rotation.y = coinReduced ? 0.4 : t * 3.2 + spot.id;
    vis.root.scale.set(1, 1, 1);
    vis.glow.scale.setScalar(coinReduced ? 1.3 : 1.55 + 0.2 * Math.sin(t * 5 + spot.id));
    (vis.glow.material as THREE.SpriteMaterial).opacity = coinReduced ? 0.5 : 0.72;
    vis.mesh.visible = true; vis.ring.visible = true; vis.glow.visible = true; vis.root.visible = true;
  }
  function burstAt(x: number, y: number, z: number) {
    if (coinReduced) return;
    let used = 0;
    for (const b of burstPool) {
      if (b.life > 0) continue;
      const ang = Math.random() * Math.PI * 2, spd = 1.5 + Math.random() * 2.5;
      b.life = 0.45; b.vx = Math.cos(ang) * spd; b.vy = 2.5 + Math.random() * 2; b.vz = Math.sin(ang) * spd;
      b.s.visible = true; b.s.position.set(x, y, z);
      b.s.scale.setScalar(0.5); (b.s.material as THREE.SpriteMaterial).opacity = 1; if (++used >= 6) break;
    }
  }
  function syncCoinVisuals(travel: number) {
    const live = new Set((coinPhase?.coins ?? []).map((c) => c.id));
    for (const c of coinPool) { if (c.collecting > 0) continue; if (c.spot && !live.has(c.spot.id)) { c.root.visible = false; c.spot = null; } }
    if (coinPhase) for (const spot of coinPhase.coins) placeSpot(spot, travel);
  }
  function updateCollecting(dt: number) {
    for (const c of coinPool) {
      if (c.collecting <= 0) continue;
      c.collecting -= dt; const k = Math.max(0, c.collecting / 0.4);
      c.root.position.y += dt * 7 * k;
      c.root.rotation.y += dt * 14 * k;
      c.root.scale.setScalar(k * 0.8 + 0.15);
      (c.glow.material as THREE.SpriteMaterial).opacity = k * 0.72;
      if (c.collecting <= 0) { c.root.visible = false; c.spot = null; c.root.scale.set(1, 1, 1); (c.glow.material as THREE.SpriteMaterial).opacity = 0.72; }
    }
  }
  function updateBursts(dt: number) {
    for (const b of burstPool) {
      if (b.life <= 0) { b.s.visible = false; continue; }
      b.life -= dt; const k = Math.max(0, b.life / 0.45);
      b.s.position.x += b.vx * dt; b.s.position.y += b.vy * dt; b.s.position.z += b.vz * dt;
      b.vy -= 9.8 * dt;
      b.s.scale.setScalar(0.5 + (1 - k) * 1.5); (b.s.material as THREE.SpriteMaterial).opacity = k;
      if (b.life <= 0) b.s.visible = false;
    }
  }

  function paintVehicle(obj: THREE.Object3D) {
    obj.traverse((n: any) => {
      if (n.isMesh) for (const m of (Array.isArray(n.material) ? n.material : [n.material])) for (const k of ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'emissiveMap', 'aoMap']) { const t = m?.[k]; if (t && t.anisotropy !== maxAniso) { t.anisotropy = maxAniso; t.needsUpdate = true; } }
      if (!n.isMesh) return; const mats = Array.isArray(n.material) ? n.material : [n.material];
      mats.forEach((m: any, i: number) => {
        if (def.paint.includes(m.name)) { const c = m.userData.cloned ? m : m.clone(); c.userData.cloned = true; c.color = paintColor.clone().lerp(GOLD_C, gp.body);
          c.emissive = GOLD_C.clone().multiplyScalar(0.05 * gp.glow + (gp.solid ? 0.12 : 0) + 0.1 * gp.body * gp.glow); if (gp.solid) c.metalness = 1;
          if ('clearcoat' in c) { c.clearcoat = 1; c.clearcoatRoughness = 0.05; } c.metalness = Math.max(c.metalness, 0.55 + 0.4 * gp.body); c.roughness = Math.min(c.roughness, 0.35 - 0.15 * gp.body); if (Array.isArray(n.material)) n.material[i] = c; else n.material = c; }
        else if (gp.body > 0 && def.goldOnly?.includes(m.name)) { const c = m.clone(); c.color = (m.color as THREE.Color).clone().lerp(GOLD_C, gp.body); c.metalness = Math.max(c.metalness, 0.4 + 0.5 * gp.body); c.roughness = Math.min(c.roughness, 0.4 - 0.15 * gp.body);
          if (c.emissive) c.emissive = GOLD_C.clone().multiplyScalar(0.05 * gp.glow + 0.1 * gp.body * gp.glow); if (Array.isArray(n.material)) n.material[i] = c; else n.material = c; }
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
    heli: { glass: ['glass_canopy', 'interior'], seatX: 0.22 }, propplane: { glass: ['glass_cockpit', 'cabin'], seatX: 0.2 }, jet: { glass: ['cockpit'] }, fighter: { glass: ['canopy', 'cockpit'] },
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
  const rimify = (m: THREE.MeshStandardMaterial, k = 1) => {
    m.onBeforeCompile = (sh) => { sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
{ float rimF = pow(1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0), 3.0); totalEmissiveRadiance += mix(mix(vec3(1.0, 0.2, 0.75), vec3(0.12, 0.85, 1.0), step(0.0, normal.x)), vec3(1.6, 1.05, 0.25), rimGold) * rimF * ${(0.85 * k).toFixed(2)} * (1.0 + rimGold); }`).replace('#include <common>', '#include <common>\nuniform float rimGold;'); sh.uniforms.rimGold = rimGoldU; };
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
  const tailor = (m: THREE.MeshStandardMaterial) => {
    m.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, outfitU, { rimGold: rimGoldU });
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aCloth; varying vec4 vCloth; varying vec3 vBind;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvCloth = aCloth; vBind = position; transformed += normal * (aCloth.x * (0.038 + 0.014 * smoothstep(1.0, 1.25, position.y) * (1.0 - smoothstep(0.18, 0.3, abs(position.x))) + 0.01 * sin(position.y * 38.0 + position.x * 21.0) * 0.5) + aCloth.y * (0.024 + 0.014 * (1.0 - smoothstep(0.15, 0.5, position.y))) + aCloth.z * 0.02); // a relaxed fit (David 6:50 PM: less skin-tight): a roomy jacket with soft folds, straight-leg jeans');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec4 vCloth; varying vec3 vBind; uniform float goldBody; uniform float goldShoe; uniform float goldGlow; uniform float rimGold;')
        .replace('#include <map_fragment>', `#include <map_fragment>
float jk = smoothstep(0.3, 0.7, vCloth.x), dk = smoothstep(0.3, 0.7, vCloth.y), sk = smoothstep(0.3, 0.7, vCloth.z); float cl = clamp(jk + dk + sk, 0.0, 1.0);
vec3 gold = vec3(1.0, 0.66, 0.16);
vec3 jacket = mix(vec3(0.05, 0.035, 0.16), gold, goldBody) * (0.92 + 0.08 * sin(vBind.y * 420.0)) * mix(1.0, 0.62 + 0.38 * smoothstep(-0.7, 0.7, sin(vBind.y * 75.0)), goldBody); // gold: a quilted lame bomber, so it reads as cloth
float twill = 0.88 + 0.12 * sin((vBind.x + vBind.y) * 520.0) * sin(vBind.y * 90.0 + vBind.x * 40.0);
vec3 denim = vec3(0.035, 0.05, 0.1) * twill * (0.9 + 0.25 * smoothstep(0.35, 0.6, vBind.y) * step(0.0, vBind.z));
float sole = 1.0 - smoothstep(0.022, 0.03, vBind.y);
vec3 shoe = mix(mix(vec3(0.86, 0.86, 0.9), vec3(1.0, 0.18, 0.7), sole), gold, goldShoe);
float fold = 0.86 + 0.14 * smoothstep(-0.6, 0.9, sin(vBind.y * 46.0 + sin(vBind.x * 30.0) * 1.6)); // soft fabric folds
diffuseColor.rgb = mix(diffuseColor.rgb * vec3(1.12, 1.06, 1.0), (jacket * jk + denim * dk) * fold + shoe * sk, cl);`)
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, jk * mix(0.55, 0.25, goldBody) + dk * 0.8 + sk * mix(0.45, 0.25, goldShoe), cl);')
        .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor = mix(metalnessFactor, jk * goldBody * 0.9 + sk * goldShoe * 0.9, cl);')
        .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = normalize(mix(normal, nonPerturbedNormal, cl));')
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
{ float zip = (1.0 - smoothstep(0.004, 0.007, abs(vBind.x))) * step(0.02, vBind.z) * step(0.98, vBind.y) * step(vBind.y, 1.47) * jk;
  float pipe = (1.0 - smoothstep(0.004, 0.008, abs(abs(vBind.x) - 0.2) - 0.0)) * step(1.3, vBind.y) * jk + (1.0 - smoothstep(0.004, 0.008, abs(vBind.y - 0.985))) * jk;
  totalEmissiveRadiance += mix(vec3(0.1, 0.8, 1.0), gold, goldBody) * zip * 1.6 + mix(vec3(1.0, 0.15, 0.7), gold, goldBody) * pipe * 1.2 + vec3(1.0, 0.15, 0.65) * sole * sk * (1.0 - goldShoe) * 0.8 + gold * goldGlow * 0.12 * cl;
  float rimF = pow(1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0), 3.0);
  totalEmissiveRadiance += mix(mix(vec3(1.0, 0.2, 0.75), vec3(0.12, 0.85, 1.0), step(0.0, normal.x)), vec3(1.6, 1.05, 0.25), rimGold) * rimF * 0.45 * (1.0 + rimGold); }`);
    };
    m.customProgramCacheKey = () => 'tailor'; return m;
  };
  /** char1's blond hair (and brows) from the pack's brown hair texture: its shading, re-coloured; blue eyes */
  const blond = (m: THREE.MeshStandardMaterial) => { m.alphaTest = 0.4; m.transparent = false; m.side = THREE.DoubleSide;
    m.onBeforeCompile = (sh) => { sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
{ float lum = dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114)); diffuseColor.rgb = mix(vec3(0.3, 0.17, 0.06), vec3(1.0, 0.8, 0.46), smoothstep(0.01, 0.32, lum)); }`); };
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
      const m0 = n.material as THREE.MeshStandardMaterial; const m = m0.clone();
      for (const k of ['map', 'normalMap', 'roughnessMap', 'metalnessMap'] as const) { const t = (m as any)[k]; if (t) t.anisotropy = maxAniso; }
      if (/Superhero/.test(m0.name)) { outfitWeights(n); n.material = tailor(m); }
      else if (/Hair/.test(m0.name)) n.material = blond(m);
      else if (/Eyes/.test(m0.name)) n.material = blueEyes(m);
    });
    // the hairstyle is rigged to the head bone: rebind it to this rig by bone name
    hair.scene.traverse((n: any) => {
      if (!n.isSkinnedMesh || !host) return; const sm = new THREE.SkinnedMesh(n.geometry, blond((n.material as THREE.MeshStandardMaterial).clone())); sm.frustumCulled = false;
      n.updateMatrix(); sm.matrix.copy(n.matrix); sm.matrix.decompose(sm.position, sm.quaternion, sm.scale); (host as THREE.Object3D).add(sm);
      sm.bind(new THREE.Skeleton(n.skeleton.bones.map((b: THREE.Bone) => byName[b.name] ?? b), n.skeleton.boneInverses.map((x: THREE.Matrix4) => x.clone())), n.bindMatrix.clone());
    });
    r.scale.multiplyScalar(RUNNER.height / 1.81);
    return r;
  }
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

  async function setVehicle(m: RideId, look: { paint?: number; gold?: boolean; goldLevel?: number } = {}) {
    const token = ++vehicleToken; const d = VEHICLES[m] ?? VEHICLES.walk;
    if (look.paint != null) paintColor = new THREE.Color(look.paint); gold = !!look.gold; goldLevel = look.goldLevel ?? (gold ? 3 : 0);
    { // the character's outfit follows the gold level on foot and on every rider (boards, bikes, scooters) alike
      const op = goldPlan(goldLevel, true); rimGoldU.value = op.glow; outfitU.goldBody.value = op.body; outfitU.goldShoe.value = op.trim ? 1 : 0; outfitU.goldGlow.value = op.glow; }
    const runner = m === 'walk' ? await buildRunner().catch((e) => { console.warn('runner', e); return null; }) : null; if (token !== vehicleToken) return;
    // riders on boards / bikes / scooters are the same detailed character (seated: UAL Driving_Loop, standing: Idle_Loop)
    const riderBody = (d.rider || CREW[m]) && m !== 'walk' ? await buildRunner().catch((e) => { console.warn('rider', e); return null; }) : null; if (token !== vehicleToken) return;
    const g = runner ? { scene: runner } : await loadModel(d.file); if (token !== vehicleToken) return;
    const w = d.rider && !runner && !riderBody ? await loadModel(VEHICLES.walk.file) : null; if (token !== vehicleToken) return;
    def = d; mode = m;
    const group = new THREE.Group(); const tiltG = new THREE.Group(); group.add(tiltG);
    const b = runner ?? (SkeletonUtils.clone(g.scene) as THREE.Object3D); tiltG.add(b);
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
    paintVehicle(b);
    if (CREW[m]) b.traverse((n: any) => { // tinted (cars too, so the SUV / limo driver shows): see-through canopy / cockpit glass so the pilot shows
      if (!n.isMesh || !/canopy|glass/i.test(n.name + ' ' + (n.parent?.name || ''))) return;
      const tint = (m0: THREE.Material) => { const c = m0.clone() as THREE.MeshStandardMaterial; c.transparent = true; c.opacity = 0.32; c.depthWrite = false; if (c.color) c.color.lerp(new THREE.Color(0x9ab8ff), 0.5); c.metalness = Math.min(c.metalness ?? 0, 0.3); return c; };
      n.material = Array.isArray(n.material) ? n.material.map(tint) : tint(n.material); });
    spinners = (def.spin ?? []).map((s) => ({ o: b.getObjectByName(s.name)!, axis: s.axis, rate: s.rate, wheel: /wheel|crank/.test(s.name) })).filter((s) => s.o);
    steerNodes = ['steer_FL', 'steer_FR', 'fork', 'handlebar', 'steering'].map((n) => b.getObjectByName(n)).filter(Boolean) as THREE.Object3D[];
    steeringWheel = b.getObjectByName('steering_wheel') ?? null;
    pedals = ['pedal_L', 'pedal_R'].map((n) => b.getObjectByName(n)).filter(Boolean) as THREE.Object3D[]; cranks = b.getObjectByName('cranks') ?? null;
    hidden = []; if (def.hide) b.traverse((n) => { if (def.hide!.test(n.name)) hidden.push(n); });
    for (const n of steerNodes) n.userData.q0 = n.quaternion.clone(); if (steeringWheel) steeringWheel.userData.q0 = steeringWheel.quaternion.clone();
    for (const p of pedals) p.userData.q0 = p.quaternion.clone();
    mixer = null; rider = null; rig = null; qRun = null; boardFeet = null; riderKind = def.rider ?? null; for (const k in bones) delete bones[k];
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
    group.rotation.y = Math.PI; // face away from the camera
    // light glows / engine flames / contrails
    glows.length = 0; flames.length = 0; trails.length = 0;
    const isCar = !def.rider && !def.air;
    const rocketish = m === 'rocket' || m === 'spaceplane';
    for (const p of def.tail ?? []) {
      const s = new THREE.Sprite(additive(rocketish || m === 'jet' ? new THREE.Color(2.6, 1.6, 0.6) : new THREE.Color(2.8, 0.12, 0.25)));
      s.position.set(p[0], p[1], p[2]); if (m === 'rocket') { s.position.set(0, -0.15, 0); group.add(s); } else b.add(s);
      s.scale.set(isCar ? 0.55 : rocketish ? (m === 'rocket' ? 6 : 1.1) : 0.4, isCar ? 0.3 : rocketish ? (m === 'rocket' ? 6 : 1.1) : 0.3, 1); glows.push(s);
      const f = new THREE.Sprite(additive(new THREE.Color(0.6, 1.4, 3.2), glowTex, 0));
      f.position.set(p[0], p[1] - 0.2 * (isCar ? 1 : 0), p[2] - 0.35); f.scale.set(0.5, 0.5, 1);
      if (m === 'rocket') { f.position.set(0, -2.5, 0); f.scale.set(4, 9, 1); group.add(f); } else if (m === 'spaceplane') { f.position.set(p[0], p[1], p[2] - 1.2); f.scale.set(2, 3, 1); b.add(f); } else b.add(f);
      flames.push(f);
    }
    for (const p of def.contrail ?? (m === 'rocket' ? [[0, -0.5, 0] as V3] : [])) {
      const tr = new THREE.Mesh(trailGeo, new THREE.MeshBasicMaterial({ map: streakTex, color: m === 'rocket' ? new THREE.Color(1.6, 1.3, 1.2) : new THREE.Color(1.3, 1.25, 1.5), transparent: true, opacity: 0.32, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, side: THREE.DoubleSide }));
      if (m === 'rocket') { tr.position.set(0, -1, 0); tr.scale.set(3, 70, 1); group.add(tr); } else { tr.position.set(p[0], p[1], p[2]); tr.rotation.x = -Math.PI / 2; tr.scale.set(0.9, 28, 1); b.add(tr); }
      trails.push(tr);
    }
    if (vehicle) root.remove(vehicle);
    group.add(goldG); group.traverse((n) => n.layers.set(RIDE_LAYER)); goldLight.layers.enableAll();
    vehicle = group; root.add(group);
    frameCamera(); frame(0);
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
    heli: { s: 0.62, hgt: 3, cloud: 0.12, space: 0, e: 0.2, wf: 0.92, alt: AIR_STREAM.heli!.alt, v: AIR_STREAM.heli!.v },
    propplane: { s: 0.46, hgt: 10, cloud: 0.3, space: 0, e: 0.22, wf: 0.8, alt: AIR_STREAM.propplane!.alt, v: AIR_STREAM.propplane!.v },
    jet: { s: 0.24, hgt: 60, cloud: 0.45, space: 0, e: 0.24, wf: 0.74, alt: AIR_STREAM.jet!.alt, v: AIR_STREAM.jet!.v },
    fighter: { s: 0.2, hgt: 75, cloud: 0.45, space: 0, e: 0.24, wf: 0.68, alt: AIR_STREAM.fighter!.alt, v: AIR_STREAM.fighter!.v },
    spaceplane: { s: 0.09, hgt: 450, cloud: 0.1, space: 0.6, e: 0.24, wf: 0.56, hzMin: 0.5 },
    rocket: { s: 0.03, hgt: 3000, cloud: 0, space: 1, e: 0.08, wf: 0.3, hzMin: 0.66 },
  };
  const FLY_ALT = 80; // m: where aircraft sit in the 3D scene (road-level objects are hidden while flying)
  let bandT = 0.3, bandB = 0.84;
  const flyT = { k: 0, hz: PLATE_HORIZON, sc: 1, hgt: 3, cloud: 0, space: 0 }; const flyC = { ...flyT }; let scroll = 0;
  let worldOn = false; const fog = new THREE.Fog(new THREE.Color().setRGB(0.4, 0.19, 0.5, THREE.SRGBColorSpace), 100, 2000);
  const camBaseP = new THREE.Vector3(), camBaseR = new THREE.Euler(0, 0, 0, 'YXZ'); let groundWorld = false;
  function frameCamera() { frameCamera0(); camBaseP.copy(camera.position); camBaseR.copy(camera.rotation); }
  function frameCamera0() {
    if (worldOn || camera.near !== 0.1) { worldOn = false; camera.near = 0.1; camera.far = 1500; camera.updateProjectionMatrix(); }
    groundWorld = false;
    const aspect = camera.aspect, fovV = (camera.fov * Math.PI) / 180, th = Math.tan(fovV / 2), thH = th * aspect;
    if (view === 'garage') {
      const hy = 0.24, pitch = Math.atan((0.5 - hy) * 2 * th);
      const size = Math.max(dim.w / (2 * thH * (def.air ? 0.8 : 0.4)), dim.h / (2 * th * (def.air ? 0.22 : 0.2)), dim.len * (def.air ? 0.5 : 0.6));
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
      const hf = Math.min(0.34, (b0 - t0) * 0.78), e = fc.e;
      const wProj = dim.w * (1 - side) + dim.len * side;
      const hProj = mode === 'rocket' ? dim.h : dim.h * Math.cos(e) + dim.len * Math.sin(e) * (1 - side);
      const wf = view === 'question' ? fc.wf * 0.8 : fc.wf;
      const D = Math.max(wProj / (2 * thH * wf), hProj / (2 * th * hf), 2);
      const pitch = e - Math.atan((cy - 0.5) * 2 * th);
      alt = fc.alt ?? FLY_ALT; root.position.set(0, alt, 0); worldOn = !!fc.alt;
      camera.near = 0.5; camera.far = worldOn ? alt * 40 + 8000 : 1500; camera.updateProjectionMatrix();
      if (worldOn) { fog.near = alt * 1.6; fog.far = alt * 16 + 1400; }
      const yc = alt + dim.h / 2;
      camera.position.set(0, yc + D * Math.sin(e), D * Math.cos(e)); camera.rotation.set(-pitch, 0, 0); camH = camera.position.y;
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
    const dd = Math.max(wProj / (2 * thH * wf), hProj / (2 * th * hf), dim.len * 0.6);
    const pitch = Math.atan((0.5 - H) * 2 * th);
    const h = Math.max(0.3, (contact - H) * 2 * th * dd);
    alt = 0; camH = h;
    camera.position.set(0, h, dd); camera.rotation.set(-pitch, 0, 0);
    root.position.set(0, 0, 0);
    Object.assign(flyT, { k: 0, hz: H, sc: (1 - H) / (1 - PLATE_HORIZON), cloud: 0, space: 0 });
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

  function resize() {
    const w = canvas.clientWidth || 390, h = canvas.clientHeight || 844;
    renderer.setPixelRatio(dpr); renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
    for (const L of layers) { const tex = L.uniforms.map.value as THREE.Texture | null; const img: any = tex?.image; if (!img) continue; const ia = img.width / img.height, sa = w / h;
      L.uniforms.cover.value.set(sa < ia ? sa / ia : 1, sa < ia ? 1 : ia / sa); }
    frameCamera();
    if (vehicle) frame(0); // setSize clears the canvas: draw now so a resolution step never shows a black frame
  }

  async function setZone(name: string, instant = false) {
    if (name === plateName) return; const tex = await loadPlate(name); plateName = name; sampleTone(name, tex);
    const [a, b] = layers; // a = current, b = incoming
    b.uniforms.map.value = tex; b.uniforms.zoom.value = 1; b.uniforms.opacity.value = instant ? 1 : 0; setFx(b, name);
    zoneFx = PLATE_FX[name] ?? zoneFx; world.setZone(name); sky.setZone(name); syncEnv();
    if (instant) a.uniforms.opacity.value = 0;
    fadeFrom = instant ? null : a; fade = instant ? 1 : 0; layers.reverse(); zoom = 1; resize();
  }

  // ---- loop with an fps cap + adaptive resolution
  const cap = o.fpsCap ?? 60; const minInterval = 1000 / cap - 0.5;
  let raf = 0, last = 0, frames = 0, statFrames = 0, statT0 = 0, frameMsAvg = 16, lastFps = 0, slowWindows = 0, fastWindows = 0;
  let roadDist = 0, bendX = 0, bendY = 0, lagV = 0; const hzV = new THREE.Vector3();
  renderer.info.autoReset = false;
  function frame(dt: number) {
    t += dt; timeU.value = t; renderer.info.reset();
    speed += (targetSpeed - speed) * Math.min(1, dt * (targetSpeed > speed ? 2 : 1.6)); // stall <-> resume eases both ways
    rush += (rushT - rush) * Math.min(1, dt * (rushT > rush ? 4 : 1.4)); // burst: quick acceleration, smooth slow-down back to cruise
    const rushK = Math.min(1, (rush - 1) / 3); // 0..1 how hard the reward rush is right now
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
      const sway = chase && moving ? Math.sin(t * 0.7) : 0; const swayV = chase && moving ? Math.cos(t * 0.7) * 0.7 : 0;
      vehicle.rotation.y = Math.PI + carYaw + sway * (def.air ? 0.03 : 0.02) + ((globalThis as any).__roadYaw ?? 0);
      vehicle.position.set(coinPhase ? coinSteerX : 0, 0, 0); tilt.rotation.set(0, 0, 0); tilt.position.set(0, 0, 0);
      if (coinPhase) tilt.rotation.z += -coinSteer * 0.12;
      const inFlight = !!def.air && view !== 'garage';
      const hover = view === 'garage'; // the garage: character + ride float with a gentle bob, nothing else moves (David 9:41 PM)
      for (const n of hidden) n.visible = !inFlight;
      if (inFlight) {
        // aircraft: heli flies nose-down; planes bank into the gentle turns; slight altitude bob in the air
        tilt.rotation.x = (def.pitch ?? 0) * (moving ? 1 : 0.4); tilt.rotation.z = -(def.bank ?? 0.05) * swayV;
        if (mode === 'rocket') { tilt.rotation.z = 0; tilt.rotation.y = t * 0.6; }
        vehicle.position.y = Math.sin(t * 1.3) * Math.max(0.15, dim.h * 0.04);
      } else if (hover) {
        const amp = Math.max(0.035, dim.h * 0.03); vehicle.position.y = amp * (1.2 + Math.sin(t * 1.5)); tilt.rotation.z = 0.025 * Math.sin(t * 0.9); tilt.rotation.x = 0.015 * Math.sin(t * 1.5 + 0.8);
      } else if (def.lean) {
        tilt.rotation.z = -0.14 * swayV * Math.min(1, speed / 8); // two-wheelers lean into the sway (rider leans with the bike)
      } else if (!def.rider) {
        tilt.rotation.z = 0.012 * swayV * Math.min(1, speed / 10); tilt.rotation.x = -0.004 * Math.min(1, boost * 3); // body roll + squat
        vehicle.position.y = Math.sin(t * 11) * 0.004 * Math.min(1, speed / 10);
      }
      // steering follows the sway
      const steer = -0.18 * swayV * (moving ? 1 : 0);
      for (const n of steerNodes) { n.quaternion.copy(n.userData.q0); n.rotateY(steer * (/steer_/.test(n.name) ? 1 : 0.5)); }
      if (steeringWheel) { steeringWheel.quaternion.copy(steeringWheel.userData.q0); steeringWheel.rotateZ(steer * 3); }
      // wheels roll at speed / radius; rotors / fans spin at their own rate
      const wheelRate = (def.wheelR ? speed * boostSpeedMul(boost) * rush / def.wheelR : speed * 1.6);
      for (const s of spinners) (s.o.rotation as any)[s.axis] += (s.wheel ? wheelRate * s.rate : s.rate * (def.air ? 6 : 1) * (view === 'garage' ? 1 : cadence)) * dt;
      crank += wheelRate * 0.36 * dt * aRate; // pedal cadence: a higher gear's worth faster with each Power level
      for (const p of pedals) { p.quaternion.copy(p.userData.q0); p.rotateX(-crank); }
      // rider / runner
      if (mixer && rider) {
        resetBones();
        if (qRun) {
          // idle <-> jog crossfade by speed, jog -> sprint while boosting; each clip's rate = its cycles per second at this ground speed
          const v = Math.max(0, speed) * boostSpeedMul(boost) * rush; qRun.w += ((v > 0.4 ? 1 : 0) - qRun.w) * Math.min(1, dt * 3.5); // eased crossfades (David 8:58 PM: no pops)
          const skT = qRun.sprint ? Math.min(1, Math.max(boost * 1.5, rushK * 1.5)) : 0; qRun.sk = (qRun.sk ?? skT) + (skT - (qRun.sk ?? skT)) * Math.min(1, dt * 3); const sk = qRun.sk;
          qRun.run.setEffectiveWeight(qRun.w * (1 - sk)); qRun.sprint?.setEffectiveWeight(qRun.w * sk); qRun.idle.setEffectiveWeight(1 - qRun.w);
          qRun.run.timeScale = v > 0.4 ? (v / qRun.cycle) * qRun.dur : 1; if (qRun.sprint) qRun.sprint.timeScale = v > 0.4 ? (v / qRun.scycle) * qRun.sdur : 1; mixer.update(dt);
        } else mixer.update(dt);
        if (qRun) { /* clip-driven */ } else if (mode === 'walk') {
          // stride: cycles per second = ground speed / metres per cycle (measured from the planted foot's sweep)
          const v = Math.max(0, speed);
          gaitK = Math.max(GAITS[0], Math.min(GAITS[1], v / 4.6)); const gu = (gaitK - GAITS[0]) / (GAITS[1] - GAITS[0]);
          const cyc = gaitCycle[0] + (gaitCycle[1] - gaitCycle[0]) * gu; runCycleM = cyc;
          const hz = v > 0.3 ? v / cyc : 0;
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
      if (rig && rider) { try { vehicle?.updateMatrixWorld(true); rig.solve(dt, moving && !def.air, cadence); if (soleCal > 0 && boardFeet && !moving) { soleCal--; if (fixSoles()) rig.solve(0, false); } (globalThis as any).__roadRig = { mode, lean: rig.lean(), reach: rig.reach(), z: rider.position.z, probe: rig.probe(), limbs: rig.limbs.map((l) => `${l.e.name}:${l.err.toFixed(3)}`) }; } catch (e) { console.warn('rig', e); rig = null; } }
      const fl = boost; for (const f of flames) { const always = mode === 'rocket' || mode === 'spaceplane' ? 0.75 : 0; const k = Math.max(fl, always); (f.material as THREE.SpriteMaterial).opacity = k * (0.7 + 0.3 * (0.5 + 0.5 * Math.sin(t * 38 * cadence + f.id))); /* exhaust flicker speeds up with Power */ if (mode !== 'rocket' && mode !== 'spaceplane') { const s = 0.4 + fl * 0.8 * (0.8 + Math.random() * 0.4); f.scale.set(s, s, 1); } }
      for (const tr of trails) (tr.material as THREE.MeshBasicMaterial).opacity = inFlight ? 0.13 + 0.04 * Math.sin(t * 7) : 0;
    }
    magenta.position.set(-3, 1.4 + alt, 0); cyan.position.set(3, 1.4 + alt, 0);
    // gold glow (in the ride's own space, so it follows lean, bank and altitude)
    goldG.visible = gp.glow > 0 && !!vehicle;
    if (goldG.visible) {
      const size = Math.max(dim.h, dim.w, dim.len * 0.6); const pulse = 0.85 + 0.15 * Math.sin(t * 3.1);
      const sc = 1 / Math.max(1e-6, vehicle!.scale.x);
      goldAura.position.set(0, dim.h * 0.5, dim.len * 0.35); goldAura.scale.set(size * 2.3 * sc, size * 2.0 * sc, 1); (goldAura.material as THREE.SpriteMaterial).opacity = (0.16 + 0.34 * gp.glow) * pulse;
      const onGround = !def.air || view === 'garage'; goldPool.visible = onGround; goldPool.position.set(0, 0.03, 0); goldPool.scale.set(Math.max(dim.w, 0.8) * 3.2, 1, Math.max(dim.len, 0.8) * 1.9); (goldPool.material as THREE.MeshBasicMaterial).opacity = (0.25 + 0.5 * gp.glow) * pulse;
      goldLight.intensity = 6 * gp.glow * pulse * Math.max(1, size * size * 0.5); goldLight.distance = Math.max(6, size * 4); goldLight.position.set(0, dim.h + 0.6, -(dim.len * 0.5 + 1.2));
      sparkles.forEach((sp, i) => { sp.visible = i < gp.sparkles; if (!sp.visible) return; const a = sp.userData.a + t * (0.9 + (i % 3) * 0.2); const r = Math.max(dim.w, dim.len * 0.7) * 0.65 + 0.15;
        sp.position.set(Math.cos(a) * r, dim.h * (0.15 + 0.85 * ((sp.userData.h + t * 0.15) % 1)), Math.sin(a) * r); const k = size * 0.07 * (0.6 + 0.4 * Math.sin(t * 7 + i)); sp.scale.set(k, k, 1); });
    }
    // BOOST you can see: a field-of-view kick and speed lines while it lasts (plus the ride's own flames / squat)
    { const fov = 44 + 9 * boost + 8 * rushK; if (Math.abs(camera.fov - fov) > 0.01) { camera.fov += (fov - camera.fov) * Math.min(1, dt * 4); camera.updateProjectionMatrix(); } }
    // contact shadow stays on the road (under an aircraft it's a faint far shadow that shows how high it flies)
    const sw = Math.max(dim.w, 0.8) * (def.air ? 0.7 : 1.5), sl = Math.max(dim.len, 0.8) * (def.air ? 0.7 : 1.25);
    shadow.scale.set(sw, sl, 1); (shadow.material as THREE.MeshBasicMaterial).opacity = def.air && view !== 'garage' ? 0.22 : 0.85;
    const flying = !!def.air && view !== 'garage';
    shadow.position.set(root.position.x, 0.01, 0); shadow.visible = !flying;
    // streaks: lane dashes on the road surface at exactly the ground speed
    streakGroup.visible = !flying && ground > 3 && view !== 'garage' && view !== 'menu';
    if (streakGroup.visible) for (const m of streaks) { m.userData.z += dt * ground * (1 + boost) * rush; if (m.userData.z > camera.position.z + 2) m.userData.z = -90 - Math.random() * 20; m.position.set(m.userData.lane * 1.6, 0.02, m.userData.z); (m.material as THREE.MeshBasicMaterial).opacity = Math.min(1, ground / 25) * 0.8; }
    // street lamps (painted-plate views only)
    ambient.visible = view !== 'garage' && !flying;
    if (ambient.visible) {
      const camZ = camera.position.z;
      lamps.forEach((l) => { l.visible = zoneFx.lamps; if (!l.visible) return; l.userData.z += ground * dt; if (l.userData.z > camZ + 6) l.userData.z -= 130; l.position.z = l.userData.z; });
    }
    // clouds stream past aircraft
    skyGroup.visible = flying && mode !== 'rocket';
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
    if (worldOn) { ambient.visible = false; streakGroup.visible = groundWorld && (boost > 0.05 || rushK > 0.05 || !!coinPhase) && view !== 'menu' && !coinReduced; }
    if (dbg) { camera.position.set(dbg[0], dbg[1] + alt, dbg[2]); camera.lookAt(0, dbg[3] + alt, 0); }
    // the 3D world: on the ground you travel down it at your real speed; in the air it streams below at flight speed
    world.group.visible = worldOn && (groundWorld || flyC.k > 0.5); scene.fog = world.group.visible ? fog : null;
    // the HD painting is the far layer behind the 3D world in every zone, ground and air (David 6:50 PM); the procedural
    // sky dome only stands in if the painting is not loaded yet
    const bgNow = world.group.visible && !!layers[0].uniforms.map.value && !o.noPlateBg;
    if (bgNow !== bgOn) { bgOn = bgNow; syncEnv(); }
    sky.mesh.visible = world.group.visible && !bgOn; world.setBgFade(bgOn ? 1 : 0);
    if (world.group.visible) {
      world.setGround(groundWorld);
      // flight: the ride's cruise speed (Power upgrades raise it) scales how fast the world streams below
      // flight: the ladder's stream speed (road.ts AIR_STREAM) times Power (speed / stock cruise); stalled = hanging still
      const baseV = (groundWorld ? ground : (FLY[mode]?.v ?? 60) * (speed / Math.max(0.1, cruiseMps(mode, 0)))) * boostSpeedMul(boost);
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
      const dist = baseV * rush * dt;
      roadDist += dist; world.update(dt, dist, t);
      markers.update(world.travel(), !groundWorld, groundWorld ? 0 : alt, 11.6, Math.max(dim.w, dim.h, dim.len));
      // the road ahead curves and rolls over hills (a slow schedule along the distance travelled); flat under aircraft
      if (groundWorld) { bendX = 0.00022 * Math.sin(roadDist / 700 + 0.6) + 0.00008 * Math.sin(roadDist / 260); bendY = 0.00007 * Math.sin(roadDist / 430 + 1); } else { bendX *= 0.95; bendY *= 0.95; }
      world.setBend(bendX, bendY);
      if (coinPhase) {
        coinSteerX += (steerToX(coinSteer) - coinSteerX) * Math.min(1, dt * 8);
        const actual = dt > 0 ? dist / dt : 0;
        const step = stepPhase(coinPhase, dt * 1000, actual, coinSteerX, { paused: coinPaused });
        for (const c of step.collected) {
          const vis = coinPool.find((v) => v.spot && v.spot.id === c.id);
          if (vis) { burstAt(vis.root.position.x, vis.root.position.y, vis.root.position.z); vis.collecting = 0.4; vis.spot = null; }
          else burstAt(c.x, groundWorld ? 1 : alt + 0.8, 0);
        }
        if (step.cash && onCoinCollect) onCoinCollect(step.cash, step.collected.length);
        syncCoinVisuals(coinPhase.travel);
        if (step.ended) { const done = onCoinEnd; coinPhase = null; hideCoins(); onCoinEnd = null; onCoinCollect = null; done?.(); }
      } else if (coinGroup.children.length) { /* keep bursts decaying after the phase */ }
      updateBursts(dt); updateCollecting(dt);
    } else { updateBursts(dt); updateCollecting(dt); }

    // chase camera: lags behind speed changes, sways, rolls and looks into the curve ahead; the menu drifts slowly
    if (!dbg) {
      camera.position.copy(camBaseP); camera.rotation.copy(camBaseR);
      if (groundWorld && vehicle) {
        lagV += (ground - lagV) * Math.min(1, dt * 1.6); const lag = Math.max(-0.6, Math.min(1.2, (ground - lagV) * 0.12));
        const look = bendX * 2 * 60; // road heading 60 m ahead
        if (view === 'menu') { const a = Math.sin(t * 0.11) * 0.32; const r0 = Math.hypot(camBaseP.x, camBaseP.z); camera.position.x = Math.sin(a) * r0; camera.position.z = Math.cos(a) * r0; camera.rotation.y = a; camera.position.y += Math.sin(t * 0.17) * 0.05 * r0; }
        else {
          camera.position.z += lag * (dim.len + 1); camera.position.x += (coinPhase ? coinSteerX : 0) + Math.sin(t * 0.7) * 0.06 * camBaseP.z * (moving ? 1 : 0.2) - look * 1.5;
          camera.position.y += (mode === 'walk' && moving ? Math.abs(Math.sin(t * Math.PI * 2 * (speed / Math.max(1, runCycleM)))) * 0.03 : 0);
          camera.rotation.y = -Math.atan(look) * 0.55; camera.rotation.z = -look * 0.6;
          if (vehicle) vehicle.rotation.y -= Math.atan(look) * 0.35;
        }
      }
    }
    sky.update(camera, t, flyC.k > 0.5 ? Math.min(0.04, alt / 20000) : 0);
    dimC += (dimTarget - dimC) * Math.min(1, dt > 0 ? dt * 4 : 1); dimMat.opacity = world.group.visible ? 1 - dimC : 0;
    if (bgOn) {
      // line the painting's horizon up with the 3D horizon on screen, pan it as the road curves / the camera yaws
      hzV.set(camera.position.x, camera.position.y, camera.position.z - 1e5).project(camera);
      // flying: only the painting's sky band (its top third: stars, clouds, sunset glow) sits above the real horizon; the
      // painted scenery below it would be the wrong scale from the air
      const air = !groundWorld; const ph = air ? 0.3 : PLATE_HORIZON;
      const hz = Math.max(0.05, Math.min(0.95, (1 - hzV.y) / 2)); const sc = Math.max(1, hz / ph) * 1.14;
      const hfov = 2 * Math.atan(Math.tan((camera.fov * Math.PI) / 360) * camera.aspect);
      const pan = Math.max(-0.06, Math.min(0.06, (-camera.rotation.y / Math.max(0.2, hfov)) * 0.5));
      for (const L of layers) { const u = L.uniforms; u.bgMode.value = 1; (u.bgFog.value as THREE.Color).copy(fog.color); u.ph.value = ph; u.hzU.value = hz; u.scaleU.value = sc; u.panX.value = pan; u.dim.value = 1; u.flyK.value = air ? 1 : 0; }
    } else for (const L of layers) { L.uniforms.bgMode.value = 0; L.uniforms.ph.value = PLATE_HORIZON; }
    renderer.clear();
    if (!sky.mesh.visible) { renderer.render(plateScene, plateCam); renderer.clearDepth(); }
    camera.layers.set(0); renderer.render(scene, camera);
    if (dimMat.opacity > 0.002) renderer.render(dimScene, plateCam);
    renderer.clearDepth(); camera.layers.set(RIDE_LAYER); renderer.render(scene, camera); camera.layers.set(0);
  }
  function loop(now: number) {
    raf = requestAnimationFrame(loop);
    if (!last) { last = now; statT0 = now; }
    const el = now - last; if (el < minInterval) return;
    // QA frame stepping (qa/power-shots.mjs): with __roadStepDt set, advance exactly one fixed step per granted frame
    const QA = globalThis as any; if (QA.__roadStepDt) { if (!(QA.__roadSteps > 0)) { last = now; return; } QA.__roadSteps--; }
    const dt = QA.__roadStepDt || Math.min(0.1, el / 1000); last = now;
    const f0 = performance.now(); frame(dt); const work = performance.now() - f0;
    frameMsAvg = frameMsAvg * 0.9 + work * 0.1; frames++; statFrames++;
    if (now - statT0 >= 1000) {
      lastFps = (statFrames * 1000) / (now - statT0); statFrames = 0; statT0 = now;
      // adaptive resolution (30 fps always wins): only if the frame rate falls below 30 for 2 one-second windows in a
      // row is the pixel ratio dropped a step (not below 1); when frames are cheap again (work < 40% of the 30 fps
      // budget for 5 windows) it climbs back toward the device's full ratio.
      const floor = Math.min(cap, 30) - 1.5;
      if (lastFps < floor && dpr > 1) { fastWindows = 0; if (++slowWindows >= 2) { dpr = Math.max(1, dpr - 0.25); resize(); slowWindows = 0; } }
      else { slowWindows = 0; if (dpr < maxDpr && frameMsAvg < 13 && ++fastWindows >= 5) { dpr = Math.min(maxDpr, dpr + 0.25); resize(); fastWindows = 0; } }
    }
  }
  const onResize = () => resize(); window.addEventListener('resize', onResize);
  resize();
  if (!o.still) raf = requestAnimationFrame(loop);

  return {
    setZone, setVehicle, worldStats: () => world.stats(),
    setView(v: RoadView) { view = v; streakGroup.visible = false; dimTarget = v === 'question' ? 0.55 : v === 'garage' ? 0.35 : 1; resize(); },
    /** the clear screen band (fractions of the height) the UI leaves for the ride in the current screen state */
    setBand(top: number, bottom: number) { if (Math.abs(top - bandT) + Math.abs(bottom - bandB) < 0.002) return; bandT = top; bandB = bottom; frameCamera(); },
    setSpeed(mps: number) { targetSpeed = mps; if (mps > 0) cruiseRef = mps; },
    /** live ground speed as a multiple of the ride's set cruise speed (1 = cruising; >1 rush; 0 stopped), for the gauge */
    speedFactor(): number { if (cruiseRef <= 0) return 0; const f = (Math.max(0, speed) * boostSpeedMul(boost) * rush) / cruiseRef; return Math.abs(f - 1) < 0.015 ? 1 : f < 0.01 ? 0 : f; },
    /** the ride's Power level: speeds up every cadence-type animation (road.ts animRate) */
    /** QA: soles vs deck for board rides (gap above the grip tape, inside the deck outline) */
    soleCheck: () => soleCheck(),
    setPower(level: number) { power = Math.max(0, level); },
    setSpeedNow(mps: number) { targetSpeed = mps; speed = mps; },
    setBoost(b: number) { boost = Math.max(0, Math.min(1, b)); },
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
    preload(names: string[]) { names.forEach((n) => void loadPlate(n)); },
    startCoinPhase(opts: { spacing: number; value: number; speedMps?: number; reducedMotion?: boolean; onCollect?: (cash: number, n: number) => void; onEnd?: () => void }) {
      hideCoins();
      coinReduced = !!opts.reducedMotion;
      onCoinCollect = opts.onCollect ?? null;
      onCoinEnd = opts.onEnd ?? null;
      coinSteer = 0; coinSteerX = 0; coinPaused = false;
      coinPhase = createPhase({ travel: roadDist, spacing: opts.spacing, value: opts.value, speedMps: opts.speedMps });
      syncCoinVisuals(coinPhase.travel);
    },
    stopCoinPhase() { coinPhase = null; onCoinEnd = null; onCoinCollect = null; hideCoins(); },
    setSteer(v: number) { coinSteer = Math.max(-1, Math.min(1, v)); },
    setCoinPaused(on: boolean) { coinPaused = !!on; },
    coinPhase: () => (coinPhase ? { active: true, t: coinPhase.elapsedMs, collected: coinPhase.collectedIds.length, cash: coinPhase.collectedValue, spawning: coinPhase.spawning } : { active: false, t: 0, collected: 0, cash: 0, spawning: false }),
    dispose() { cancelAnimationFrame(raf); window.removeEventListener('resize', onResize); renderer.dispose(); ktx2.dispose(); },
  };
}
export type RoadScene = Awaited<ReturnType<typeof createRoadScene>>;
