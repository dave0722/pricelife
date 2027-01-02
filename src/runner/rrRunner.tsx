/**
 * ROAD TO RICHES RUNNER (t1076u, David Dec 12: "a Road to Riches upgrade, not an open world upgrade").
 * RR's OWN scene (src/road/scene.ts: painted district plates, lighting, camera, the rigged runner, RR's gold coin look) played
 * as a 3-lane endless runner. Road-space model: every item lives at a distance d along RR's road and a lateral lane x; each
 * frame the scene's path places it (scene.runner.point). The round (lives, power-ups, 10-30 s question-mark timer, 10
 * questions) is the shared core (engine.ts); payouts go through lb_road_submit only (payout.ts).
 * Question marks freeze the whole road (scene.runner.freeze): position, lane, speed, jump and the run-cycle frame resume exactly.
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { View, Text, Pressable, Image, StyleSheet, Animated } from 'react-native';
import * as THREE from 'three';
import { F } from '../ui/theme';
import { hexA, boxGlow, textGlow } from '../ui/neon/kit';
import { haptic, sfx } from '../ui/feedback';
import { UI } from '../ui/assets';
import { t as tx } from '../i18n';
import { IS_PREVIEW } from '../config/preview';
import type { RoadScene } from '../road/scene';
import { ZONES, type RideId } from '../road/road';
import { createObstacleModels, obstacleWidth } from '../road/gfx/obstacles'; // rr-gfx stage 5: real obstacle models fitted to the colliders
import * as E from './engine';
import * as GS from '../game/state';
import { readRecentItems, rememberRecentItems } from '../game/recentItems';
const AIR_GROUND = -7.6; const RAMP_T = 1.3, RAMP_H = 4.2; /* car jump: seconds aloft, apex height (m) */ const HELI_GROUND = -6.6; /* the heli skids on the road */ const JOY_RATE = { x: 18, y: 15 }; // m/s at full stick
import { airSpec, buildAir, animAir, airModel, airModelsReady, AIR_YMIN, AIR_YMAX, AIR_ALTS, AIR_CRUISE, type AirKind, type AirPart, type AirSpec } from './airObstacles';
import { useWindowDimensions } from '../ui/frame';
import { getStore, actions } from '../store/game';
import { questionMsFor } from '../game/scoring';
import { isWayOff, rarityFor, kmGained } from '../road/road';
import { ITEM_IMG } from '../ui/itemImages';
import { formatMoney } from '../game/format';
import { submitRunnerRun, type RunnerPayout } from './payout';

const PURPLE = '#B07BFF', CYAN = '#22E6FF', GOLD = '#FFD23F', MAG = '#FF3FD0', RED = '#FF3F7A', GREEN = '#2BD46A';
/** road geometry (world.ts road shader): painted edge lines at x = +-12.5 m, one shader, so the same carriageway in every district */
export const ROAD_EDGE = 12.5;
/** lane counts (config): lanes fill the carriageway edge to edge, width = 2 * ROAD_EDGE / n (foot / car 7 x 3.57 m, heli 5 x 5 m) */
export const RUN_LANES = { foot: 3, ground: 3, air: 3 }; // t1088u: back to 3 lanes, ~8.3 m apart across the 25 m road (flight itself is free-form drag)
/** t1088u: obstacle rows ~35% closer (time-based, so reaction time scales with speed) */
export const ROW_DENSITY_K = 0.65;
/** t1096u: rides keep the pre-density row timing so rows stay >= ~1.5 s apart even at the 20 min ride speed */
export const ROW_DENSITY_RIDE_K = 1.0;
/** runner speed multiplier (David: 5x); every spacing is time-based (s x speed) so reaction time stays constant */
export const SPEED_K = 10; // t1092u: foot 2x again (~82 -> 135 m/s); car (x1.45x5) ~980 and heli (x1.45x1.5x2) ~590 ride on top of it
/** ride speed multipliers on top of the base ride ratios (car x1.45, heli x2.175 of foot): David t1085u car x5, flying x2 (config: he may swap which is faster) */
export const RIDE_SPEED_K = { car: 1, air: 1 }; /* t1104u: car / heli half speed: start = foot start 82 m/s, still doubling every 10 min of active play */
/** t1096u: safety ceiling for rides (m/s): path table reach, streaming and fog stay ahead of the ride up to here (~33 min of play) */
export const RIDE_V_CAP = 800; /* t1104u: halved with the ride speeds */ 
/** heli free flight (t1085u: finger control like before): x within the carriageway, altitude offset range, obstacle levels */
export const AIR_X = ROAD_EDGE - 2.5;
export const RR_LANES = Array.from({ length: RUN_LANES.foot }, (_, i) => +((i - (RUN_LANES.foot - 1) / 2) * ((2 * ROAD_EDGE) / RUN_LANES.foot)).toFixed(3));
/** metres of road per RR zone: the run moves through RR's district plates in order */
export const ZONE_LEN = 280 * SPEED_K;
export const ZONE_S = 120; // t1098u: seconds of active play per district // districts last as long in time as before
/** nothing is ever placed closer than this ahead of the runner (QA spawns included) */
export const MIN_AHEAD = 10;
/** borrowed rides (never owned: RR's stock look, nothing saved): one ground, one air */
export const RIDE_GROUND: RideId = 'sports' as RideId, RIDE_AIR: RideId = 'heli' as RideId; const RIDE_S = 30;
/** t1164u: 10 distinct drivable & flyable vehicles in the Road to Riches run vehicle-coin pool */
export const RUN_VEHICLE_POOL: RideId[] = ['sports', 'heli', 'muscle', 'suv', 'egt', 'propplane', 'gwagon', 'limo', 'jet', 'sportbike'] as RideId[];
export const RUN_VEHICLE_LABELS: Record<string, string> = {
  sports: 'SUPERCAR', heli: 'HELICOPTER', muscle: 'MUSCLE CAR', suv: 'MODERN SUV',
  egt: 'ELECTRIC GT', propplane: 'PERSONAL PLANE', gwagon: 'OFF-ROAD 4X4',
  limo: 'LUXURY LIMO', jet: 'BUSINESS JET', sportbike: 'SPORT BIKE',
};
const isAirRide = (r: RideId) => r === 'heli' || r === 'propplane' || r === 'jet' || r === 'fighter' || r === 'spaceplane' || r === 'rocket';
const isGroundRide = (r: RideId) => r !== 'walk' && !isAirRide(r);
(globalThis as any).__rrRunVehicles = RUN_VEHICLE_POOL;
/** t1080u stage 4: the three movement / obstacle systems. tag = what the round / HUD / spawner see; spawnAhead = reaction distance
 *  (m at spawn, about 5-7 s at the mode's speed); gap = base spacing between obstacle rows; obs = the obstacle set of the mode */
export const MODE_SYS = {
  foot: { tag: 'foot', spawnAhead: 58 * SPEED_K, gap: 16 * SPEED_K, gapT: 1.95, aheadT: 7, mul: 1, obs: ['jump', 'slide', 'block'] },
  ground: { tag: 'ground', spawnAhead: 95 * SPEED_K, gap: 30 * SPEED_K, gapT: 2.5, aheadT: 6.5, mul: RIDE_SPEED_K.car, obs: ['car', 'block'] },
  // stage 5: Classic RR streams an aircraft 1.5x a ground ride (AIR_STREAM 60 m/s vs the ground pace's cruiseMps 40 m/s, road.ts):
  // the runner keeps that ratio (air = ground x 1.5). Ground rides and walking share one pace in Classic; the runner keeps the car
  // 1.45x the runner so a ride feels like one. The m/s scale is the runner's own (Classic's 40 m/s is a backdrop pace, not dodgeable)
  air: { tag: 'heli', spawnAhead: 125 * SPEED_K, gap: 36 * SPEED_K, gapT: 2.2, aheadT: 6, mul: RIDE_SPEED_K.air, obs: ['air'] },
} as const;
const lanesOf = (ride: RideId) => (isAirRide(ride) ? RUN_LANES.air : isGroundRide(ride) ? RUN_LANES.ground : RUN_LANES.foot); const halfOf = (ride: RideId) => (lanesOf(ride) - 1) / 2;
const laneWOf = (ride: RideId) => (2 * ROAD_EDGE) / lanesOf(ride); const laneIds = (ride: RideId) => Array.from({ length: lanesOf(ride) }, (_, i) => i - halfOf(ride)); const BAND_H = 3;
const SPAWN_AHEAD = 58 * SPEED_K, COIN_FLY = 0.42, COIN_FLY_MIN = 6, SLOW_K = 0.88 * 0.91 /* David 12/15: another ~9% slower (base, top, ramp, rides) */, V0 = 8.2 * SPEED_K * SLOW_K, VMAX = 13.5 * SPEED_K * SLOW_K, G = 27, JUMP_V = 9.6, SLIDE_S = 0.8, PLAYER_HW = 0.34, PLAYER_H = 1.8;
const POWER_LABEL: Record<E.PowerId, string> = { magnet: 'MAGNET', shield: 'SHIELD', mult: '2X COINS', speed: 'SPEED', second: 'SECOND CHANCE', stab: 'STABILIZER', grip: 'GRIP' };
const POWER_COL: Record<E.PowerId, string> = { magnet: '#FF5A7A', shield: CYAN, mult: GOLD, speed: '#7CFF6B', second: '#FF3F7A', stab: PURPLE, grip: '#FF9A3F' };

type Kind = 'coin' | 'qmark' | 'power' | 'obstacle' | 'ride';
interface Item { kind: Kind; ride?: RideId; band: number; ob?: 'jump' | 'slide' | 'block' | 'air' | 'car' | 'struct' | 'ramp'; rampCoin?: boolean; parts?: AirPart[]; spec?: AirSpec; power?: E.PowerId; d: number; lane: number; x: number; y: number; h0: number; h1: number; hl: number; hw: number; obj: THREE.Object3D; alive: boolean; pop: number; fx?: number; fy?: number; fd?: number }

// ------------------------------------------------------------------ visuals (built once per run, pooled, disposed on stop)
function rideTex(air: boolean): THREE.CanvasTexture {
  const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d')!; const col = air ? CYAN : GOLD;
  x.fillStyle = 'rgba(12,6,34,0.92)'; x.beginPath(); x.arc(64, 64, 58, 0, Math.PI * 2); x.fill(); x.lineWidth = 8; x.strokeStyle = col; x.stroke(); x.fillStyle = col;
  if (air) { x.fillRect(30, 58, 68, 16); x.fillRect(58, 34, 12, 60); x.fillRect(40, 30, 48, 6); x.fillRect(84, 62, 18, 6); }
  else { x.beginPath(); x.moveTo(26, 76); x.lineTo(34, 54); x.lineTo(90, 54); x.lineTo(102, 76); x.closePath(); x.fill(); x.fillStyle = '#fff'; x.beginPath(); x.arc(44, 80, 9, 0, Math.PI * 2); x.arc(86, 80, 9, 0, Math.PI * 2); x.fill(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
function iconTex(p: E.PowerId): THREE.CanvasTexture {
  const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d')!; const col = POWER_COL[p];
  x.fillStyle = 'rgba(12,6,34,0.92)'; x.beginPath(); x.arc(64, 64, 58, 0, Math.PI * 2); x.fill(); x.lineWidth = 8; x.strokeStyle = col; x.stroke();
  x.fillStyle = col; x.strokeStyle = col; x.lineWidth = 12; x.lineCap = 'round'; x.lineJoin = 'round';
  if (p === 'magnet') { x.beginPath(); x.arc(64, 60, 24, Math.PI, 0, true); x.stroke(); x.fillStyle = '#fff'; x.fillRect(34, 56, 12, 16); x.fillRect(82, 56, 12, 16); }
  else if (p === 'shield') { x.beginPath(); x.moveTo(64, 28); x.lineTo(94, 40); x.quadraticCurveTo(92, 82, 64, 100); x.quadraticCurveTo(36, 82, 34, 40); x.closePath(); x.fill(); }
  else if (p === 'speed') { x.beginPath(); x.moveTo(72, 24); x.lineTo(40, 70); x.lineTo(62, 70); x.lineTo(54, 104); x.lineTo(88, 56); x.lineTo(66, 56); x.closePath(); x.fill(); }
  else if (p === 'second') { x.beginPath(); x.moveTo(64, 100); x.bezierCurveTo(20, 70, 30, 30, 64, 50); x.bezierCurveTo(98, 30, 108, 70, 64, 100); x.fill(); }
  else { x.font = '900 52px sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(p === 'mult' ? '2x' : p === 'grip' ? 'G' : 'S', 64, 68); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
/** the question mark: a real "?" (tube along the hook curve + a dot), neon purple, emissive + additive halo sprite + a few motes */
export function qmarkGeometry(thick = 0.062): { hook: THREE.TubeGeometry; dot: THREE.SphereGeometry } {
  const pts: THREE.Vector3[] = []; const cy = 0.72, r = 0.21;
  for (let i = 0; i <= 14; i++) { const a = THREE.MathUtils.degToRad(165 - (i / 14) * 225); pts.push(new THREE.Vector3(r * Math.cos(a), cy + r * Math.sin(a), 0)); }
  pts.push(new THREE.Vector3(0.05, 0.43, 0), new THREE.Vector3(0, 0.36, 0), new THREE.Vector3(0, 0.27, 0));
  return { hook: new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 48, thick, 12, false), dot: new THREE.SphereGeometry(thick === 0.062 ? 0.075 : thick * 1.3, 16, 12) };
}
/** t1080u stage 8: recognisable 3D power-up models (procedural, shared geometry; ~0.9 m tall) */
function powerGeos() {
  const ext = (sh: THREE.Shape, depth: number) => { const g = new THREE.ExtrudeGeometry(sh, { depth, bevelEnabled: true, bevelThickness: 0.03, bevelSize: 0.03, bevelSegments: 2, curveSegments: 10 }); g.center(); return g; };
  const heart = new THREE.Shape(); heart.moveTo(0, -0.38); heart.bezierCurveTo(-0.08, -0.28, -0.42, -0.08, -0.42, 0.12); heart.bezierCurveTo(-0.42, 0.34, -0.16, 0.42, 0, 0.24); heart.bezierCurveTo(0.16, 0.42, 0.42, 0.34, 0.42, 0.12); heart.bezierCurveTo(0.42, -0.08, 0.08, -0.28, 0, -0.38);
  const bolt = new THREE.Shape(); [[0.1, 0.45], [-0.22, 0.0], [-0.02, 0.0], [-0.12, -0.45], [0.22, 0.06], [0.02, 0.06], [0.1, 0.45]].forEach(([x, y], i) => (i ? bolt.lineTo(x, y) : bolt.moveTo(x, y)));
  const shield = new THREE.Shape(); shield.moveTo(0, 0.42); shield.quadraticCurveTo(0.22, 0.36, 0.36, 0.38); shield.quadraticCurveTo(0.36, -0.12, 0, -0.42); shield.quadraticCurveTo(-0.36, -0.12, -0.36, 0.38); shield.quadraticCurveTo(-0.22, 0.36, 0, 0.42);
  return { heart: ext(heart, 0.16), bolt: ext(bolt, 0.14), shield: ext(shield, 0.12), magnet: new THREE.TorusGeometry(0.28, 0.1, 12, 24, Math.PI), tip: new THREE.BoxGeometry(0.21, 0.16, 0.21), coin: new THREE.CylinderGeometry(0.3, 0.3, 0.07, 28).rotateX(Math.PI / 2), ring: new THREE.TorusGeometry(0.36, 0.035, 8, 32), ball: new THREE.SphereGeometry(0.12, 16, 12), tyre: new THREE.TorusGeometry(0.28, 0.12, 12, 24), hub: new THREE.CylinderGeometry(0.16, 0.16, 0.2, 16).rotateX(Math.PI / 2) };
}
/** David 12/15: orange/white striped barricade boards with amber warning lights, plus decorative cones beside jump / block barriers. Visual only: no hitboxes. */
let stripeTex: THREE.CanvasTexture | null = null;
const stripeMat = () => { if (!stripeTex && typeof document !== 'undefined') { const c = document.createElement('canvas'); c.width = 128; c.height = 32; const g = c.getContext('2d')!; g.fillStyle = '#f4f4f4'; g.fillRect(0, 0, 128, 32); g.fillStyle = '#ff6a13'; for (let x = -32; x < 160; x += 32) { g.beginPath(); g.moveTo(x, 32); g.lineTo(x + 16, 32); g.lineTo(x + 32, 0); g.lineTo(x + 16, 0); g.closePath(); g.fill(); } stripeTex = new THREE.CanvasTexture(c); stripeTex.colorSpace = THREE.SRGBColorSpace; stripeTex.wrapS = THREE.RepeatWrapping; } const t = stripeTex ? stripeTex.clone() : null; if (t) { t.needsUpdate = true; } return new THREE.MeshStandardMaterial({ map: t, roughness: 0.5 }); };
const amberLamp = new THREE.MeshBasicMaterial({ color: new THREE.Color(3.8, 2.0, 0.35), toneMapped: false });
const coneMat = new THREE.MeshStandardMaterial({ color: 0xff6210, roughness: 0.48 });
const coneBand = new THREE.MeshStandardMaterial({ color: 0xf7f7fa, emissive: 0x555555, emissiveIntensity: 0.35, roughness: 0.35 });
const coneBaseMat = new THREE.MeshStandardMaterial({ color: 0x1a1c22, roughness: 0.85 });
const legMetalMat = new THREE.MeshStandardMaterial({ color: 0x383c48, roughness: 0.55, metalness: 0.65 });
let hazardTex: THREE.CanvasTexture | null = null;
const hazardMat = () => {
  if (!hazardTex && typeof document !== 'undefined') {
    const c = document.createElement('canvas'); c.width = 256; c.height = 64; const g = c.getContext('2d')!;
    g.fillStyle = '#e8b618'; g.fillRect(0, 0, 256, 64); g.fillStyle = '#14151a';
    for (let x = -64; x < 320; x += 48) { g.beginPath(); g.moveTo(x, 64); g.lineTo(x + 22, 64); g.lineTo(x + 48, 0); g.lineTo(x + 26, 0); g.closePath(); g.fill(); }
    hazardTex = new THREE.CanvasTexture(c); hazardTex.colorSpace = THREE.SRGBColorSpace; hazardTex.wrapS = THREE.RepeatWrapping;
  }
  const t = hazardTex ? hazardTex.clone() : null; if (t) t.needsUpdate = true;
  return new THREE.MeshStandardMaterial({ map: t, roughness: 0.45, metalness: 0.15 });
};
function addTrafficCone(gg: THREE.Group, cx: number, cz: number) {
  const cone = new THREE.Mesh(new THREE.ConeGeometry(0.19, 0.72, 12), coneMat); cone.position.set(cx, 0.39, cz); gg.add(cone);
  const b1 = new THREE.Mesh(new THREE.CylinderGeometry(0.088, 0.115, 0.11, 12), coneBand); b1.position.set(cx, 0.53, cz); gg.add(b1);
  const b2 = new THREE.Mesh(new THREE.CylinderGeometry(0.135, 0.158, 0.09, 12), coneBand); b2.position.set(cx, 0.33, cz); gg.add(b2);
  const base = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.06, 0.46), coneBaseMat); base.position.set(cx, 0.03, cz); gg.add(base);
}
function dressBarrier(gg: THREE.Group, ob: string, w: number, glowTex?: THREE.Texture) {
  if (typeof document === 'undefined') return;
  const top = ob === 'jump' ? 0.88 : 2.18; const bh = ob === 'jump' ? 0.38 : 0.44;
  const m = stripeMat(); if (m.map) m.map.repeat.set(Math.max(1, Math.round(w / 0.85)), 1);
  const board = new THREE.Mesh(new THREE.BoxGeometry(w, bh, 0.09), m); board.position.set(0, top - bh / 2 - 0.02, 0.3); gg.add(board);
  // A-frame sawhorse metal legs
  for (const lx of [-w / 2 + 0.18, w / 2 - 0.18]) {
    const legF = new THREE.Mesh(new THREE.BoxGeometry(0.07, top, 0.07), legMetalMat); legF.position.set(lx, top / 2, 0.44); legF.rotation.x = -0.18; gg.add(legF);
    const legB = new THREE.Mesh(new THREE.BoxGeometry(0.07, top, 0.07), legMetalMat); legB.position.set(lx, top / 2, 0.16); legB.rotation.x = 0.18; gg.add(legB);
  }
  // Twin glowing amber beacon lights on top + additive halo
  for (const x of [-w / 2 + 0.18, w / 2 - 0.18]) {
    const housing = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.12, 0.10), legMetalMat); housing.position.set(x, top + 0.04, 0.3); gg.add(housing);
    const l = new THREE.Mesh(new THREE.SphereGeometry(0.09, 10, 8), amberLamp); l.position.set(x, top + 0.13, 0.3); gg.add(l);
    if (glowTex) {
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: '#ffaa22', transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
      sp.scale.setScalar(0.85); sp.position.set(x, top + 0.14, 0.34); gg.add(sp);
    }
  }
  // Warm amber wet-road reflection pool under barricade
  if (glowTex) {
    const pool = new THREE.Mesh(new THREE.PlaneGeometry(w + 1.8, 2.8).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: glowTex, color: new THREE.Color(1.2, 0.65, 0.15), transparent: true, opacity: 0.45, blending: THREE.AdditiveBlending, depthWrite: false }));
    pool.position.set(0, 0.04, 0.65); gg.add(pool);
  }
  for (const sd of [-1, 1]) addTrafficCone(gg, sd * (w / 2 + 0.42), 0.38);
}
function dressGantry(gg: THREE.Group, w: number) {
  if (typeof document === 'undefined') return;
  const hm = hazardMat(); if (hm.map) hm.map.repeat.set(Math.max(2, Math.round(w / 1.1)), 1);
  const concreteMat = new THREE.MeshStandardMaterial({ color: 0x262932, roughness: 0.78, metalness: 0.25 });
  // Heavy concrete/steel gantry pillars + top crossbeam with crisp yellow-black diagonal hazard stripes (matching Image 2)
  const beam = new THREE.Mesh(new THREE.BoxGeometry(w + 0.5, 0.48, 0.46), hm); beam.position.set(0, 1.56, 0.18); gg.add(beam);
  for (const sx of [-1, 1]) {
    const pil = new THREE.Mesh(new THREE.BoxGeometry(0.32, 2.4, 0.46), concreteMat); pil.position.set(sx * (w / 2 + 0.16), 1.2, 0.0); gg.add(pil);
    addTrafficCone(gg, sx * (w / 2 + 0.52), 0.35);
  }
}
function kit(glowTex: THREE.Texture) {
  const q = qmarkGeometry(0.105); /* stage 6: a chunky 3D ? (tube 0.105 m, was 0.062): reads as an object with depth from the chase camera */
  const std = (c: string, e: number, extra: Partial<THREE.MeshStandardMaterialParameters> = {}) => new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: e, roughness: 0.45, metalness: 0.1, ...extra });
  const crownSh = new THREE.Shape(); crownSh.moveTo(-0.2, -0.13); crownSh.lineTo(0.2, -0.13); crownSh.lineTo(0.25, 0.12); crownSh.lineTo(0.11, 0.01); crownSh.lineTo(0, 0.18); crownSh.lineTo(-0.11, 0.01); crownSh.lineTo(-0.25, 0.12); crownSh.closePath();
  const pg = powerGeos(); const g = { ...pg, crown: new THREE.ShapeGeometry(crownSh), hook: q.hook, dot: q.dot, barrier: new THREE.BoxGeometry(2.3, 0.62, 0.3), leg: new THREE.BoxGeometry(0.12, 0.62, 0.36), post: new THREE.BoxGeometry(0.16, 2.4, 0.16), bar: new THREE.BoxGeometry(2.5, 0.42, 0.22), block: new THREE.BoxGeometry(2.1, 2.2, 1.0), stripe: new THREE.BoxGeometry(2.12, 0.18, 1.02), plane: new THREE.PlaneGeometry(1, 1), mote: new THREE.BufferGeometry(), carBody: new THREE.BoxGeometry(1.9, 0.62, 4.3), carCab: new THREE.BoxGeometry(1.62, 0.52, 2.2), wheel: new THREE.CylinderGeometry(0.34, 0.34, 0.26, 14).rotateZ(Math.PI / 2), lamp: new THREE.BoxGeometry(0.42, 0.14, 0.05), dHub: new THREE.BoxGeometry(1.1, 0.4, 1.1), dArm: new THREE.BoxGeometry(3.4, 0.1, 0.16), rotor: new THREE.CylinderGeometry(0.62, 0.62, 0.03, 18), crate: new THREE.BoxGeometry(1.0, 0.7, 1.0), nav: new THREE.SphereGeometry(0.09, 8, 6) };
  const mp = new Float32Array(10 * 3); for (let i = 0; i < 10; i++) { const a = (i / 10) * Math.PI * 2; mp[i * 3] = Math.cos(a) * 0.55; mp[i * 3 + 1] = 0.2 + (i % 4) * 0.22; mp[i * 3 + 2] = Math.sin(a) * 0.55; } g.mote.setAttribute('position', new THREE.BufferAttribute(mp, 3));
  const m = { q: std('#B57CFF', 1.9, { emissive: '#8A3DFF' }), qdot: std('#E2C8FF', 2.2, { emissive: '#B07BFF' }), halo: new THREE.SpriteMaterial({ map: glowTex, color: '#9B4DFF', transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false }),
    mote: new THREE.PointsMaterial({ color: '#D9B8FF', size: 0.09, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false }),
    orange: std('#FF7A1A', 0.55), white: std('#F4F4F8', 0.5), mag: std(MAG, 1.4), cyan: std(CYAN, 1.3), dark: std('#2A2F48', 0.12, { metalness: 0.5 }), gold: std(GOLD, 0.9),
    paint: ['#B3261E', '#1F4E8C', '#D8D8DC', '#2B2B30', '#C99A2E'].map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.32, metalness: 0.6 })), glass: new THREE.MeshStandardMaterial({ color: '#0c1118', roughness: 0.1, metalness: 0.8 }), tyre: new THREE.MeshStandardMaterial({ color: '#111', roughness: 0.9 }), tail: new THREE.MeshBasicMaterial({ color: '#ff2a1a', toneMapped: false }), navG: new THREE.MeshBasicMaterial({ color: '#2bff6a', toneMapped: false }), rotorM: new THREE.MeshBasicMaterial({ color: '#9aa4b8', transparent: true, opacity: 0.35, depthWrite: false }), crateM: new THREE.MeshStandardMaterial({ color: '#8a6a3a', roughness: 0.8 }), droneM: new THREE.MeshStandardMaterial({ color: '#FF8A1F', emissive: '#FF6A00', emissiveIntensity: 0.35, roughness: 0.45, metalness: 0.3 }), strobe: new THREE.MeshBasicMaterial({ color: '#ffffff', toneMapped: false }),
    pw: Object.fromEntries((Object.keys(POWER_COL) as E.PowerId[]).map((p) => [p, new THREE.MeshStandardMaterial({ color: POWER_COL[p], emissive: POWER_COL[p], emissiveIntensity: 0.45, roughness: 0.35, metalness: 0.35 })])) as Record<E.PowerId, THREE.MeshStandardMaterial>, silver: new THREE.MeshStandardMaterial({ color: '#d9dde6', roughness: 0.25, metalness: 0.9 }), goldM: new THREE.MeshStandardMaterial({ color: '#FFC23A', emissive: '#a86a00', emissiveIntensity: 0.4, roughness: 0.3, metalness: 0.85 }),
    coinGlow: new THREE.SpriteMaterial({ map: glowTex, color: '#FFB800', transparent: true, opacity: 0.65, blending: THREE.AdditiveBlending, depthWrite: false }),
    coinCrownFace: (() => {
      const tl = new THREE.TextureLoader();
      const map = tl.load('/road/gfx/tex/coin_crown_diff.webp'); map.colorSpace = THREE.SRGBColorSpace;
      const bump = tl.load('/road/gfx/tex/coin_crown_bump.webp');
      return new THREE.MeshStandardMaterial({ map, bumpMap: bump, bumpScale: 0.04, color: '#ffd452', emissive: '#9a5e00', emissiveIntensity: 0.35, roughness: 0.22, metalness: 0.9 });
    })(),
    qBox: new THREE.MeshStandardMaterial({ color: '#6b20c8', emissive: '#9b38ff', emissiveIntensity: 1.15, roughness: 0.15, metalness: 0.25, transparent: true, opacity: 0.42 }),
    qEdge: new THREE.LineBasicMaterial({ color: '#e6b8ff' }),
    crown: new THREE.MeshBasicMaterial({ color: '#7A3E00', side: THREE.DoubleSide, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }),
    powGlow: {} as Record<string, THREE.SpriteMaterial>, icon: {} as Record<string, THREE.MeshBasicMaterial> };
  const texs: THREE.Texture[] = [];
  for (const [k2, air] of RUN_VEHICLE_POOL.map((r) => ['ride:' + r, isAirRide(r)] as const)) { const t = rideTex(air); texs.push(t); m.icon[k2] = new THREE.MeshBasicMaterial({ map: t, transparent: true, side: THREE.DoubleSide, toneMapped: false }); m.powGlow[k2] = new THREE.SpriteMaterial({ map: glowTex, color: air ? CYAN : GOLD, transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false }); }
  for (const p of Object.keys(POWER_LABEL) as E.PowerId[]) { const t = iconTex(p); texs.push(t); m.icon[p] = new THREE.MeshBasicMaterial({ map: t, transparent: true, side: THREE.DoubleSide, toneMapped: false }); m.powGlow[p] = new THREE.SpriteMaterial({ map: glowTex, color: POWER_COL[p], transparent: true, opacity: 0.7, blending: THREE.AdditiveBlending, depthWrite: false }); }
  const gfx = createObstacleModels(); /* rr-gfx */
  return { g, m, gfx, dispose() { gfx.dispose(); Object.values(g).forEach((x) => x.dispose()); for (const [k, v] of Object.entries(m)) { if (k === 'powGlow' || k === 'icon' || k === 'paint' || k === 'pw') Object.values(v as any).forEach((x: any) => x.dispose()); else (v as any).dispose(); } texs.forEach((t) => t.dispose()); } };
}
type Kit = ReturnType<typeof kit>;
let _obShadowMat: THREE.MeshBasicMaterial | null = null;
let _obShadowGeo: THREE.PlaneGeometry | null = null;
/** subtle ground contact shadow under ground-ride obstacles (no yellow beams/pillars) */
function obShadowOf(w: number, len = 2.6): THREE.Mesh {
  if (!_obShadowMat) {
    let tx: THREE.Texture | undefined;
    if (typeof document !== 'undefined') {
      const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d')!;
      const gr = g.createRadialGradient(32, 32, 4, 32, 32, 30);
      gr.addColorStop(0, 'rgba(0,0,0,0.52)'); gr.addColorStop(0.65, 'rgba(0,0,0,0.22)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
      tx = new THREE.CanvasTexture(c);
    }
    _obShadowMat = new THREE.MeshBasicMaterial({ map: tx, color: 0x000000, transparent: true, opacity: 0.85, depthWrite: false });
  }
  _obShadowGeo ??= new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  const m = new THREE.Mesh(_obShadowGeo, _obShadowMat);
  m.name = 'obShadow';
  m.scale.set(w + 0.9, 1, len);
  m.position.y = 0.03;
  return m;
}
/** t1098u: stunt ramp for car rides: a yellow / black striped wedge rising to 1.1 m over 7 m, lane-wide */
function buildRamp(): THREE.Group {
  // t1158u: Player travels toward -Z; approaching car meets +Z near edge first (y = 0) and launches off -Z far edge (y = H).
  const g = new THREE.Group(); const W = 6.2, L = 7, H = 1.1;
  const sh = new THREE.Shape(); sh.moveTo(0, 0); sh.lineTo(L, 0); sh.lineTo(L, H); sh.closePath();
  const geo = new THREE.ExtrudeGeometry(sh, { depth: W, bevelEnabled: false });
  geo.rotateY(Math.PI / 2); // x=0 -> z=0 (low), x=L -> z=-L (tall), extrude z=[0..W] -> x=[0..W]
  geo.translate(-W / 2, 0, L / 2); // x=[-W/2..+W/2], near z=+L/2 (y=0), far z=-L/2 (y=H)
  // Self-verify vertex heights at near (+Z) vs far (-Z) edges
  const posAttr = geo.attributes.position as THREE.BufferAttribute;
  let nearMaxY = 0, farMaxY = 0;
  for (let i = 0; i < posAttr.count; i++) {
    const py = posAttr.getY(i), pz = posAttr.getZ(i);
    if (pz > L * 0.4) nearMaxY = Math.max(nearMaxY, py);
    if (pz < -L * 0.4) farMaxY = Math.max(farMaxY, py);
  }
  (globalThis as any).__rampOrientationCheck = { nearMaxY: +nearMaxY.toFixed(3), farMaxY: +farMaxY.toFixed(3), ok: nearMaxY < 0.05 && farMaxY >= H - 0.05 };
  const c = document.createElement('canvas'); c.width = 128; c.height = 16; const x = c.getContext('2d')!;
  for (let i = 0; i < 8; i++) { x.fillStyle = i % 2 ? '#111' : '#ffcc00'; x.fillRect(i * 16, 0, 16, 16); }
  const tx = new THREE.CanvasTexture(c); tx.wrapS = tx.wrapT = THREE.RepeatWrapping; tx.colorSpace = THREE.SRGBColorSpace;
  const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map: tx, roughness: 0.6 })); g.add(m);
  const lip = new THREE.Mesh(new THREE.BoxGeometry(W, 0.12, 0.3), new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 2.2, 0.3), toneMapped: false }));
  lip.position.set(0, H + 0.05, -L / 2 + 0.15); g.add(lip);
  g.rotation.y = 0; g.userData.s0 = 1; return g;
}
function build(k: Kit, coin: ReturnType<RoadScene['runner']['coinLook']>, kind: Kind, ob?: Item['ob'], power?: E.PowerId, ride?: RideId): THREE.Object3D {
  if (kind === 'obstacle' && ob === 'air') { const d = airModel('drone', 4.4, 0, 0, 0, -1.0, 0); if (d) { d.userData.s0 = 1; return d; } } // CC0 quad-rotor drone, as wide as its collider
  if (kind === 'obstacle' && ob && ob !== 'struct' && ob !== 'ramp') { const o = k.gfx.build(ob, ride ? laneWOf(ride) : 3); if (o) { const gg = new THREE.Group(); gg.add(o); if (ob === 'jump' || ob === 'block') dressBarrier(gg, ob, obstacleWidth(ob, ride ? laneWOf(ride) : 3), coin.glowTex); else if (ob === 'slide') dressGantry(gg, obstacleWidth(ob, ride ? laneWOf(ride) : 3)); gg.userData.s0 = 1; return gg; } } // rr-gfx: the model fitted to this obstacle's collider
  const grp = new THREE.Group(); const M = (g: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); grp.add(o); return o; };
  if (kind === 'coin') { const spin = new THREE.Group(); spin.name = 'spin'; spin.add(new THREE.Mesh(coin.rimGeo, coin.rimMat), new THREE.Mesh(coin.faceGeo, (k.m as any).coinCrownFace ?? coin.faceMat)); spin.scale.setScalar(1.06); grp.add(spin); const s = new THREE.Sprite(k.m.coinGlow); s.scale.setScalar(1.65); grp.add(s); }
  else if (kind === 'qmark') { const sym = new THREE.Group(); sym.name = 'spin';
    const cubeG = new THREE.BoxGeometry(0.95, 0.95, 0.95);
    const cube = new THREE.Mesh(cubeG, (k.m as any).qBox); cube.position.y = 0.48; sym.add(cube);
    const edges = new THREE.LineSegments(new THREE.EdgesGeometry(cubeG), (k.m as any).qEdge); edges.position.y = 0.48; sym.add(edges);
    const h = new THREE.Mesh(k.g.hook, k.m.qdot); const d = new THREE.Mesh(k.g.dot, k.m.qdot); d.position.y = 0.14; h.scale.setScalar(0.75); d.scale.setScalar(0.75); h.position.y = 0.12; sym.add(h, d);
    sym.position.y = -0.45; const face = new THREE.Group(); face.name = 'face'; face.add(sym); grp.add(face);
    const halo = new THREE.Sprite(k.m.halo); halo.scale.setScalar(2.4); grp.add(halo); const pts = new THREE.Points(k.g.mote, k.m.mote); pts.name = 'motes'; pts.position.y = -0.45; grp.add(pts); grp.scale.setScalar(1.15); }
  else if (kind === 'ride' && ride) { const face = new THREE.Group(); face.name = 'face'; const ic = new THREE.Mesh(k.g.plane, k.m.icon['ride:' + ride]); ic.scale.setScalar(1.25); face.add(ic); grp.add(face); const s = new THREE.Sprite(k.m.powGlow['ride:' + ride]); s.scale.setScalar(2.2); grp.add(s); }
  else if (kind === 'power' && power) { const face = new THREE.Group(); face.name = 'face'; const mdl = new THREE.Group(); mdl.name = 'spin3d'; const add3 = (g: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0, rz = 0) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.rotation.z = rz; mdl.add(o); return o; }; const pm = k.m.pw[power];
    if (power === 'magnet') { add3(k.g.magnet, pm, 0, -0.05, 0, Math.PI); for (const x of [-0.28, 0.28]) add3(k.g.tip, k.m.silver, x, 0.1, 0); }
    else if (power === 'shield') { add3(k.g.shield, pm); const e = add3(k.g.ball, k.m.silver, 0, 0.04, 0.1); e.scale.set(1, 1, 0.4); }
    else if (power === 'mult') { for (const [x, y, z] of [[-0.12, -0.12, -0.05], [0.12, 0.1, 0.05]]) add3(k.g.coin, k.m.goldM, x, y, z); }
    else if (power === 'speed') add3(k.g.bolt, pm);
    else if (power === 'second') add3(k.g.heart, pm);
    else if (power === 'stab') { add3(k.g.ring, pm); const r2 = add3(k.g.ring, pm); r2.rotation.y = Math.PI / 2; const r3 = add3(k.g.ring, k.m.silver); r3.rotation.x = Math.PI / 2; r3.scale.setScalar(0.8); add3(k.g.ball, k.m.silver); }
    else if (power === 'grip') { add3(k.g.tyre, k.m.dark); add3(k.g.hub, pm); }
    mdl.scale.setScalar(1.15); face.add(mdl); grp.add(face); const s = new THREE.Sprite(k.m.powGlow[power]); s.scale.setScalar(1.7); grp.add(s); }
  else if (ob === 'jump') { M(k.g.barrier, k.m.orange, 0, 0.5, 0); const st = M(k.g.barrier, k.m.white, 0, 0.5, 0); st.scale.set(1.002, 0.3, 1.05); for (const x of [-1.0, 1.0]) M(k.g.leg, k.m.dark, x, 0.16, 0); }
  else if (ob === 'slide') { for (const x of [-1.15, 1.15]) M(k.g.post, k.m.dark, x, 1.2, 0); M(k.g.bar, k.m.mag, 0, 1.55, 0); const s2 = M(k.g.bar, k.m.cyan, 0, 1.2, 0); s2.scale.set(1, 0.25, 1.1); }
  else if (ob === 'air') { // a cargo drone: hub, crossed arms, four rotors (spinning), nav lights, a crate slung under; collider 4.0 x 1.6 x 2.4 m
    const dm = k.m.droneM; M(k.g.dHub, dm, 0, 0.25, 0); const a1 = M(k.g.dArm, dm, 0, 0.3, 0); a1.rotation.y = Math.PI / 4; const a2 = M(k.g.dArm, dm, 0, 0.3, 0); a2.rotation.y = -Math.PI / 4;
    const rot = new THREE.Group(); rot.name = 'rotors'; for (const [x, z] of [[1.2, 1.2], [-1.2, 1.2], [1.2, -1.2], [-1.2, -1.2]]) { const r = new THREE.Mesh(k.g.rotor, k.m.rotorM); r.position.set(x, 0.42, z); rot.add(r); } grp.add(rot);
    M(k.g.nav, k.m.tail, -1.2, 0.3, 1.2); M(k.g.nav, k.m.navG, 1.2, 0.3, 1.2); M(k.g.crate, k.m.crateM, 0, -0.45, 0); const st = M(k.g.nav, k.m.strobe, 0, 0.5, 0); st.scale.setScalar(1.8); grp.scale.setScalar(1.4); grp.userData.s0 = 1.4; }
  else if (ob === 'car') { // stopped traffic: a saloon seen from behind (tail lights toward the runner); collider 1.9 x 1.45 x 4.3 m
    const paint = k.m.paint[Math.floor(Math.random() * k.m.paint.length)]; M(k.g.carBody, paint, 0, 0.6, 0); M(k.g.carCab, k.m.glass, 0, 1.17, -0.2);
    for (const [x, z] of [[0.86, 1.35], [-0.86, 1.35], [0.86, -1.35], [-0.86, -1.35]]) M(k.g.wheel, k.m.tyre, x, 0.34, z);
    for (const x of [0.66, -0.66]) M(k.g.lamp, k.m.tail, x, 0.72, 2.16); }
  else { M(k.g.block, k.m.dark, 0, 1.1, 0); M(k.g.stripe, k.m.cyan, 0, 1.9, 0); M(k.g.stripe, k.m.mag, 0, 0.35, 0); }
  return grp;
}

export interface RunnerHud { alt?: number; spd?: number; ax?: number; ay?: number; ride: RideId; rideLeft: number; lives: number; coins: number; distance: number; answered: number; correct: number; zone: number; score: number; powers: [E.PowerId, number][]; flash: number; notice: { t: string; c: string } | null }
interface RunState {
  g: any; qPaused: boolean; airTX: number; airTY: number; fog: number;
  ride: RideId; rideLeft: number; band: number; yA: number; land: number; rideBusy: number; nextRide: number; rideAlt: boolean; qa?: any;
  R: E.Round; yp: number; slideP: number; D0: number; D: number; Dp: number; lane: number; x: number; y: number; vy: number; slideT: number; v: number; items: Item[]; pool: Record<string, THREE.Object3D[]>; nextOb: number; nextCoin: number; nextPow: number;
  rnd: () => number; k: Kit; zone: number; notice: { t: string; c: string; left: number } | null; hudT: number; flash: number; invuln: number; used: Set<string>; runId: string; stop: () => void;
  pending: { L: Item; t: number } | null; paused: boolean; frames: number[]; qaSpawn: (kind: Kind, o: { ahead: number; lane: number; ob?: Item['ob']; power?: E.PowerId }) => void;
}

export function useRoadRunner(o: { scene: RoadScene | null; top: number; bottom: number; homePlate: string; onRide?: (r: RideId) => void; ui: { Glass: any; Hearts: any; Pill: any; BigButton: any; Headline: any; RoadQuestionPanel: any; QuestionTimer: any; RevealCard: any }; onExit: () => void }) {
  const { scene } = o; const { Glass, Hearts, Pill, BigButton, Headline, RoadQuestionPanel, QuestionTimer, RevealCard } = o.ui;
  const [active, setActive] = useState(false);
  const [hud, setHud] = useState<RunnerHud | null>(null);
  // RR's question system (t1083u): a private copy of the save runs a real practice Road run (game/state.ts: the same item pool, prices,
  // range, timer, validation and scoring as Classic); nothing of it is written back: the run pays only through lb_road_submit
  type RunQ = { item: { id: string; name: string; image: string; price: number }; n: number; phase: 'question' | 'locked' | 'feedback'; rec: GS.GuessRecord | null; before?: number; after?: number };
  const [q, setQ] = useState<RunQ | null>(null); const qRef = useRef<RunQ | null>(null); qRef.current = q;
  const [typed, setTyped] = useState(''); const typedRef = useRef(''); typedRef.current = typed;
  const [qPaused, setQPaused] = useState(false); const contRef = useRef<null | (() => void)>(null); const [swapFx, setSwapFx] = useState(0); const swapA = useRef(new Animated.Value(0)).current; useEffect(() => { if (!swapFx) return; swapA.setValue(1); Animated.timing(swapA, { toValue: 0, duration: 420, useNativeDriver: true }).start(); }, [swapFx]); const landRef = useRef<null | (() => void)>(null); const { width: WW, height: HH } = useWindowDimensions();
  const openQ = (S: RunState) => { S.g = GS.startQuestion(S.g, Date.now()); const it = GS.currentItem(S.g) as any; setTyped(''); setQ({ item: { id: it.id, name: it.name, image: it.image, price: it.price }, n: S.R.answered + 1, phase: 'question', rec: null }); };
  // Classic's keypad rules (RoadScreen press): whole dollars, '000' appends three zeros, a leading 0 is replaced, 13 digits max
  const pressQ = (k: string) => { if (k.startsWith('SET:')) { setTyped(k.slice(4)); return; } haptic('tap'); setTyped((t) => (k === '⌫' ? t.slice(0, -1) : k === '000' ? (t ? (t + '000').slice(0, 13) : t) : t === '0' ? k : (t + k).slice(0, 13))); };
  const submitQ = (atBuzzer: boolean) => {
    const S = st.current; const cq = qRef.current; if (!S || !cq || cq.phase !== 'question' || S.qPaused) return;
    const tv = Number(typedRef.current) || 0; const v = atBuzzer ? null : tv > 0 ? tv : null; if (!atBuzzer && v == null) return;
    const before = S.g.fortune; try { S.g = v == null ? GS.timeoutQuestion(S.g, Date.now()) : GS.submitGuess(S.g, v, Date.now(), { atBuzzer }); } catch { S.g = GS.timeoutQuestion(S.g, Date.now()); }
    const rec = S.g.run.guesses[S.g.run.guesses.length - 1] as GS.GuessRecord; const off = isWayOff(rec);
    E.answerPrice(S.R, rec.itemId, rec.pick, off); setQ({ ...cq, phase: 'locked', rec, before, after: S.g.fortune }); sfx('good'); let closed = false;
    setTimeout(() => { setQ((x) => (x && x.rec === rec ? { ...x, phase: 'feedback' } : x)); }, 900); /* Classic's reveal: the PriceReels slot machine rolls the real price in; its tier sound / haptic fire when the reels land */
    contRef.current = () => { if (closed) return; closed = true; contRef.current = null; close(); }; landRef.current = () => { sfx(off ? 'miss' : ['legendary', 'epic'].includes(rarityFor(rec.pctOff).id) ? 'great' : 'good'); haptic(off ? 'warning' : 'success'); setTimeout(() => contRef.current?.(), 2200); }; setTimeout(() => contRef.current?.(), 9000);
    const close = () => { const s2 = st.current; if (!s2 || s2 !== S) return; setQ(null); if (!S.g.run.finished) { try { S.g = GS.nextQuestion(S.g, Date.now()); } catch {} }
      if (S.R.state === 'over' || S.R.state === 'done') { finish(S); return; } S.invuln = 1.2; scene?.runner.freeze(false); };
  };
  const pauseQ = (on: boolean) => { const S = st.current; if (!S || !S.g?.run) return; const run = S.g.run; const Q = questionMsFor(run);
    if (on) { run.qPausedLeftMs = GS.timeLeftMs(S.g, Date.now()); } else { const left = run.qPausedLeftMs ?? Q; run.qPausedLeftMs = null; run.qStartedAt = Date.now() - (Q - left); }
    S.qPaused = on; setQPaused(on); };
  const qKey = (e: KeyboardEvent): boolean => { const cq = qRef.current; const S = st.current; if (!cq || !S) return false; const c = e.code;
    if (c === 'Escape' || c === 'KeyP') { pauseQ(!S.qPaused); e.preventDefault(); return true; } if (cq.phase !== 'question' || S.qPaused) return false;
    if (/^[0-9]$/.test(e.key)) pressQ(e.key); else if (e.key === 'Backspace') pressQ('⌫'); else if (e.key === 'Enter') submitQ(false); else return false; e.preventDefault(); return true; };
  const qKeyRef = useRef(qKey); qKeyRef.current = qKey;
  const [pause, setPause] = useState(false);
  const [end, setEnd] = useState<{ R: E.Round; pay: RunnerPayout | null; best: number } | null>(null);
  const st = useRef<RunState | null>(null);

  const stopRun = useCallback(() => { const S = st.current; if (!S) return; S.stop(); st.current = null; setActive(false); setHud(null); setQ(null); setPause(false); }, []);
  const finish = useCallback((S: RunState) => {
    const R = S.R; const best = Math.max(Number((globalThis as any).localStorage?.getItem('rrRunnerBest') || 0), Math.round(R.distance));
    try { (globalThis as any).localStorage?.setItem('rrRunnerBest', String(best)); } catch {}
    setEnd({ R: { ...R }, pay: null, best }); sfx(R.state === 'over' ? 'miss' : 'fanfare');
    S.slideT = 0; S.y = 0; S.vy = 0; S.land = 0;
    submitRunnerRun(S.runId, R).then((pay) => setEnd((e) => (e ? { ...e, pay } : e))).catch(() => {});
    scene?.runner.settle();
  }, [scene]);

  // rr-gfx loading screen (t1090u): the first start preloads everything the run needs with real progress, then starts
  const [loadUi, setLoadUi] = useState<null | { done: number; total: number; label: string; err?: string }>(null); const preloaded = useRef(false); const ridesReady = useRef(false); const loadingRef = useRef(false);
  const start = useCallback(() => {
    if (!scene || st.current || loadingRef.current) return;
    if (!preloaded.current) {
      loadingRef.current = true; setLoadUi({ done: 0, total: 1, label: 'City' }); const t0 = performance.now();
      const ob = createObstacleModels(); /* fills the HTTP cache + checks the files; the run's kit parses its own copy */
      const pre = scene.runner.preload([['Obstacles', () => ob.loaded.then(() => { const e = ob.error(); ob.dispose(); if (e) throw new Error(e); })], ['Downtown HD', () => ((globalThis as any).__downtown?.preload?.() ?? Promise.resolve())]],
        (done, total, label) => { if (loadingRef.current) setLoadUi({ done, total, label }); });
      /* a preload that fails or stalls no longer leaves the Retry screen: the run starts and the rest loads in the background */
      /* safety cap (David 12/15): if the preload has not finished after 15 s (stalled or failed optional asset), start the run anyway */
      let started = false;
      const startOnce = () => { if (started) return; started = true; preloaded.current = true; loadingRef.current = false; { void scene.runner.backgroundLoad(); /* t1147u: preload ground + air rides right away so the early vehicle-switch coin spawns within the first ~6-10 s */ void Promise.all([scene.runner.preloadRide(RIDE_GROUND), scene.runner.preloadRide(RIDE_AIR)]).then(() => { ridesReady.current = true; (globalThis as any).__rrBgDone = Math.round(performance.now()); for (const r of RUN_VEHICLE_POOL) if (r !== RIDE_GROUND && r !== RIDE_AIR) void scene.runner.preloadRide(r).catch(() => {}); }).catch(() => { ridesReady.current = true; }); } /* background: rides (pickups held until in) + Downtown */ (globalThis as any).__rrLoadMs = Math.round(performance.now() - t0); setLoadUi(null); startNow(); };
      setTimeout(() => { if (!started && loadingRef.current) { console.warn('runner preload: 15 s safety cap reached, starting'); startOnce(); } }, 15000);
      pre.catch((e) => { console.warn('runner preload', e); }).then(startOnce)
        .catch((e) => { loadingRef.current = false; setLoadUi((u) => ({ ...(u ?? { done: 0, total: 1, label: '' }), err: String(e?.message ?? e) })); });
      return;
    }
    startNow();
  }, [scene]); // eslint-disable-line react-hooks/exhaustive-deps
  const startNow = useCallback(() => {
    if (!scene || st.current) return;
    const RS = scene.runner; const seed = (Date.now() ^ Math.floor(Math.random() * 1e9)) >>> 0; const k = kit(RS.coinLook().glowTex); const coin = RS.coinLook();
    const D0 = RS.dist();
    const S: RunState = { g: null as any, qPaused: false, airTX: 0, airTY: 0, fog: 0, ride: 'walk' as RideId, rideLeft: 0, band: 0, yA: 0, land: 0, rideBusy: 0, nextRide: D0 + Math.max(150, V0 * 2.5), rideAlt: false, R: E.newRound(seed), yp: 0, slideP: 0, D0, D: D0, Dp: D0, lane: 0, x: 0, y: 0, vy: 0, slideT: 0, v: V0, items: [], pool: {}, nextOb: D0 + V0 * 5, nextCoin: D0 + V0 * 2.2, nextPow: D0 + V0 * 27, rnd: E.rngOf(seed ^ 0x9e37), k, zone: 0, notice: null, hudT: 0, flash: 0, invuln: 0, used: new Set(), runId: uuid(), stop: () => {}, pending: null, paused: false, frames: [], qaSpawn: () => {} };
    S.qPaused = false; { const g0 = JSON.parse(JSON.stringify(getStore().game)); g0.run = null; g0.pausedModes = {}; S.g = GS.startRun(g0, 'practice', Date.now(), S.rnd, { road: true, avoid: readRecentItems() }); { const pr = S.g.practice; rememberRecentItems(S.g.run?.itemIds ?? []); actions.saveRoadBag({ bag: pr.bag, last: pr.last, bagRev: pr.bagRev, lux: pr.lux, luxLast: pr.luxLast, luxRev: pr.luxRev }); /* t1099u: no-repeat across runs: the dealt items leave the shared shuffle bag */ } } // private practice Road run (never saved)
    const key = (kind: Kind, ob?: string, p?: string) => kind + (ob ?? '') + (p ?? '');
    const add = (kind: Kind, d0: number, lane: number, ex: { ob?: Item['ob']; power?: E.PowerId; y?: number; ride?: RideId; band?: number; spec?: AirSpec } = {}) => {
      const d = Math.max(d0, S.D + MIN_AHEAD); // never on top of / right in front of the runner
      const kk = key(kind, ex.ob, ex.spec?.variant ?? ex.power ?? ex.ride) + (kind === 'obstacle' && !ex.spec && k.gfx.ready() ? ':gfx' + laneWOf(S.ride).toFixed(1) : '') + ((ex.ob === 'air' || ex.spec) && airModelsReady() ? ':m' : '') + (kind === 'obstacle' && isGroundRide(S.ride) ? ':g' : ''); /* rr-gfx: boxes pooled before the models loaded are never reused after */ const obj = S.pool[kk]?.pop() ?? (ex.ob === 'ramp' ? buildRamp() : ex.spec ? buildAir(ex.spec, -7.6) : build(k, coin, kind, ex.ob, ex.power, kind === 'obstacle' ? S.ride : ex.ride)); if (kind === 'obstacle' && ex.ob !== 'ramp' && isGroundRide(S.ride) && !obj.getObjectByName('obShadow')) obj.add(obShadowOf(ex.ob === 'car' ? 2.1 : 2.4, ex.ob === 'car' ? 4.8 : 2.0)); obj.userData.k = kk; obj.visible = true; obj.userData.base = kind === 'qmark' ? (isAirRide(S.ride) ? 2.1 : 1.15) : (kind === 'power' || kind === 'ride') && isAirRide(S.ride) ? 2.0 : obj.userData.s0 ?? 1; /* stage 8: pickups in the air 2x too */ obj.scale.setScalar(obj.userData.base); /* stage 6: a ? mark in the air is drawn 2.1x (seen from the heli's chase it was a dot) */ RS.layer.add(obj);
      const air = isAirRide(S.ride); const band = ex.band ?? 0; const x = lane * laneWOf(S.ride); const ob = ex.ob; let y = 0, h0 = 0, h1 = 0, hl = 0.4, hw = 0.5;
      if (kind === 'obstacle') { [h0, h1] = ob === 'jump' ? [0, 0.78] : ob === 'slide' ? [1.08, 2.5] : ob === 'car' ? [0, 1.45] : [0, 2.2]; hw = ob === 'jump' || ob === 'slide' || ob === 'block' || ob === 'car' ? obstacleWidth(ob, laneWOf(S.ride)) / 2 : 1.2; /* rr-gfx: collider = model width (src/road/gfx/obstacles.ts) */ hl = ob === 'block' ? 0.5 : ob === 'car' ? 2.15 : ob === 'ramp' ? 3.5 : 0.2; if (ob === 'ramp') hw = 3.1; }
      else if (kind === 'coin') { y = ex.y ?? 0.9; h0 = y - 0.45; h1 = y + 0.45; hw = 0.45; hl = 0.45; }
      else if (kind === 'qmark') { y = 1.15; h0 = 0.45; h1 = 1.85; hw = 0.55; hl = 0.45; }
      else { y = 1.1; h0 = 0.5; h1 = 1.7; hw = 0.55; hl = 0.45; }
      if (ob === 'air') { y = (ex as any).y ?? band * BAND_H; h0 = y - 1.2; h1 = y + 0.85; hw = 2.4; hl = 2.4; }
      else if (air && kind !== 'obstacle') { y = ex.y ?? AIR_ALTS[Math.max(0, Math.min(AIR_ALTS.length - 1, band + 2))]; h0 = y - 1.3; h1 = y + 1.3; hw = 1.3; }
      if (ex.spec) { y = 0; hw = 99; hl = ex.spec.hl; h0 = -99; h1 = 999; } /* a structure: its own collision boxes (parts) */
      const L: Item = { kind, ride: ex.ride, band, ob, power: ex.power, d, lane, x: ex.spec ? 0 : x, y, h0, h1, hl, hw, obj, alive: true, pop: 0, parts: ex.spec?.parts, spec: ex.spec }; S.items.push(L); return L; };
    const release = (L: Item) => { L.alive = false; RS.layer.remove(L.obj); (S.pool[L.obj.userData.k] ??= []).push(L.obj); };
    const passObs: Item[] = []; const passFrom: number[] = []; const passOk: number[] = [];
    const busy = (d: number, lane: number | null, gap: number) => S.items.some((l) => l.alive && Math.abs(l.d - d) < gap && (lane == null || l.lane === lane || (l.kind === 'obstacle' && l.ob !== 'block')));
    S.qaSpawn = (kind, qq) => { add(kind, S.D + qq.ahead, qq.lane, { ob: kind === 'obstacle' ? (qq.ob ?? (isAirRide(S.ride) ? 'air' : 'block')) : undefined, power: qq.power, band: (qq as any).band ?? 0, ride: (qq as any).ride }); };
    const onKey = (e: KeyboardEvent) => { if (st.current?.R.state === 'question' && qKeyRef.current(e)) { e.stopImmediatePropagation(); return; } const c = e.code; if (st.current?.paused && st.current.R.state !== 'question' && (c === 'Escape' || c === 'KeyP')) { togglePause(); e.preventDefault(); e.stopImmediatePropagation(); return; } /* stage 7: the pause key also resumes (it was swallowed while paused) */ if (!st.current || st.current.R.state === 'question' || st.current.paused) return; let used = true;
      if (c === 'KeyA' || c === 'ArrowLeft') laneTo(-1); else if (c === 'KeyD' || c === 'ArrowRight') laneTo(1); else if (c === 'KeyW' || c === 'ArrowUp' || c === 'Space') jump(); else if (c === 'KeyS' || c === 'ArrowDown') slide(); else if (c === 'Escape' || c === 'KeyP') togglePause(); else used = false;
      if (used) { e.preventDefault(); e.stopImmediatePropagation(); } };
    if (typeof window !== 'undefined') window.addEventListener('keydown', onKey, true);
    const vA = new THREE.Vector3(), vB = new THREE.Vector3(), vT = new THREE.Vector3();
    const setRide = (ride: RideId) => { if (ride === S.ride) return; (S as any).landing = 0; S.invuln = Math.max(S.invuln, 1.5); /* t1094u: invulnerable through the 1.2 s blend */ for (const L of S.items) if (L.alive) release(L); S.items = []; S.ride = ride; S.band = 0; S.yA = 0; S.airTY = isAirRide(ride) ? AIR_CRUISE : 0; (S as any).airIdle = 0; if (isAirRide(ride)) { S.yA = HELI_GROUND; (S as any).takeoff = 1.3; } /* t1094u: the heli takes off from the road */ S.airTX = Math.max(-AIR_X, Math.min(AIR_X, S.x)); S.y = 0; S.vy = 0; S.slideT = 0; S.rideLeft = ride === 'walk' ? 0 : RIDE_S;
      S.lane = Math.max(-halfOf(ride), Math.min(halfOf(ride), Math.round(S.lane))); S.x = S.lane * laneWOf(ride); RS.lanes(laneWOf(ride)); S.invuln = Math.max(S.invuln, 1.3);
      /* t1163u: Spawn the very first vehicle-appropriate obstacle wave right ahead (~1.9 s travel) so there is NEVER a 10-second empty gap! */
      const firstD = S.D + Math.max(45, S.v * 1.9);
      const LN0 = laneIds(ride);
      if (isAirRide(ride)) {
        const l0 = LN0[Math.floor(S.rnd() * LN0.length)];
        add('obstacle', firstD, l0, { ob: 'air', band: 0, y: AIR_ALTS[2] });
        const l1 = LN0[(LN0.indexOf(l0) + 1) % LN0.length];
        add('obstacle', firstD, l1, { ob: 'air', band: 1, y: AIR_ALTS[3] });
      } else if (isGroundRide(ride)) {
        const l0 = LN0[Math.floor(S.rnd() * LN0.length)];
        add('obstacle', firstD, l0, { ob: 'car' });
      } else {
        const l0 = LN0[Math.floor(S.rnd() * LN0.length)];
        add('obstacle', firstD, l0, { ob: 'jump' });
      }
      if (isAirRide(ride)) {
        const lane = S.lane;
        for (let i = 0; i < 3; i++) {
          const d = S.D + S.v * (0.7 + i * 0.3);
          if (!S.items.some((it) => it.alive && it.kind === 'obstacle' && Math.abs(it.d - d) < it.hl + 4)) add('coin', d, lane, { y: AIR_CRUISE });
        }
      }
      S.nextOb = firstD + Math.max(36, S.v * 1.6); S.nextCoin = S.D + S.v * 1.1; S.nextPow = Math.max(S.nextPow, S.D + S.v * 12); o.onRide?.(ride);
      const rLabel = RUN_VEHICLE_LABELS[ride] ?? String(ride).toUpperCase();
      S.notice = { t: ride === 'walk' ? tx('BACK ON FOOT') : `BORROWED ${rLabel}`, c: isAirRide(ride) ? CYAN : GOLD, left: 1.4 }; sfx('whoosh'); haptic('success'); };
    const tick = (dt: number) => { if ((globalThis as any).__rrFirstTick == null) (globalThis as any).__rrFirstTick = Math.round(performance.now()); /* load-time QA: the first simulated frame of the run */
      const R = S.R; if (dt <= 0 || S.paused) return; S.frames.push(dt); if (S.frames.length > 600) S.frames.shift();
      if (R.state === 'over' || R.state === 'done') return;
      if (RS.view() !== 'chase') scene.setView('chase'); // the run always owns the camera: a late RoadScreen view effect (menu orbit) once swung it sideways and the runner left the frame
      S.Dp = S.D; S.D = RS.dist(); const run = S.D - S.D0; const air = isAirRide(S.ride), car = isGroundRide(S.ride);
      // ---- player: lane glide (Grip / Stabilizer = sharper), jump arc with a short landing squash, slide crouch eased in and out, air bands
      S.yp = S.y; S.slideP = S.slideT;
      const laneX = air ? S.airTX : S.lane * laneWOf(S.ride); const sharp = (car && R.powers.grip != null) || (air && R.powers.stab != null) ? 22 : air ? 7 : 18; S.x += (laneX - S.x) * (1 - Math.exp(-dt * sharp)); if (!air && Math.abs(laneX - S.x) < 0.03) S.x = laneX; /* snap: no sideways sliding after a lane change */
      if (car && (S as any).airborne) { const A = S as any; A.jt += dt; const u = Math.min(1, A.jt / RAMP_T); S.y = 4 * RAMP_H * u * (1 - u); if (u >= 1) { S.y = 0; A.airborne = false; S.land = 0.14; } }
      if (!air && !car && (S.y > 0 || S.vy > 0)) { S.vy -= G * dt; S.y = Math.max(0, S.y + S.vy * dt); if (S.y === 0) { S.vy = 0; S.land = 0.14; } }
      if (air) { S.lane = Math.max(-halfOf(S.ride), Math.min(halfOf(S.ride), Math.round(S.x / laneWOf(S.ride)))); if ((S as any).takeoff > 0) (S as any).takeoff -= dt; S.yA += (S.airTY - S.yA) * (1 - Math.exp(-dt * ((S as any).takeoff > 0 || (S as any).landing > 0 ? 2.6 : R.powers.stab != null ? 12 : 5))); /* t1094u: take-off climb / landing descent are gentler */ const J = (S as any).joy; if (J && (J.x || J.y)) (S as any).input?.airAim(S.airTX + J.x * JOY_RATE.x * dt, S.airTY - J.y * JOY_RATE.y * dt); /* floating joystick: a rate control (centre = hold / stabilise) */
        // Accidental vertical drift while steering sideways must not leave the aircraft at the floor.
        // After a short grace period, gently return to the default cruise altitude; manual control and landing take priority.
        if (R.state === 'run' && !((S as any).landing > 0)) {
          if (J && J.y) (S as any).airIdle = 0;
          else {
            (S as any).airIdle = ((S as any).airIdle ?? 0) + dt;
            if ((S as any).airIdle > 2.5) {
              S.airTY += (AIR_CRUISE - S.airTY) * (1 - Math.exp(-dt * 1.2));
              if (Math.abs(S.airTY - AIR_CRUISE) < 0.02) S.airTY = AIR_CRUISE;
              S.band = Math.max(-2, Math.min(2, Math.round((S.airTY - AIR_CRUISE) / 6)));
            }
          }
        }
      }
      if (S.slideT > 0) S.slideT -= dt; S.land = Math.max(0, S.land - dt);
      const crouch = Math.max(S.slideT > 0 ? Math.min(1, Math.min(S.slideT, SLIDE_S - S.slideT) * 8) : 0, S.land > 0 ? 0.28 * (S.land / 0.14) : 0);
      const slideK = S.slideT > 0 ? Math.min(1, Math.min(S.slideT, SLIDE_S - S.slideT) * 8) : 0; RS.pose(S.x, air ? S.yA : S.y, crouch, slideK); RS.lean(air ? Math.max(-0.5, Math.min(0.5, -(laneX - S.x) * 0.09)) : Math.max(-0.22, Math.min(0.22, -(laneX - S.x) * 0.09))); RS.pitch(air ? Math.max(-0.3, Math.min(0.3, -0.07 + (S.airTY - S.yA) * 0.035)) : car && (S as any).airborne ? Math.max(-0.28, Math.min(0.28, Math.atan2(4 * RAMP_H * (1 - 2 * Math.min(1, (S as any).jt / RAMP_T)) / RAMP_T, S.v))) * 0.8 : 0); /* t1098u: the jumping car noses up on the way up, down on the way down */ /* heli: banks into the turn, noses down in cruise, up while climbing */
      RS.point(7, S.x, RS.alt() + 5, vA); RS.point(0, S.x, RS.alt() + 1, vB); RS.rim(vA.x, vA.y, vA.z, vB.x, vB.y, vB.z);
      // ---- gradual speed ramp: 8.2 -> 13.5 m/s over ~6 min of active play; rides faster; Speed power +15%
      if (R.state === 'run' || R.state === 'finale') { const sysV = air ? MODE_SYS.air : car ? MODE_SYS.ground : MODE_SYS.foot; const vT = (sysV === MODE_SYS.foot ? Math.min(VMAX, V0 + R.active * 0.0147 * SPEED_K * SLOW_K) : Math.min(RIDE_V_CAP, V0 * sysV.mul * Math.pow(2, R.active / 600))) * (R.powers.speed != null ? 1.15 : 1); /* t1096u: rides double every 10 min of active play, decoupled from the foot ramp */
        /* stage 5: eased toward the mode's target (no jump in speed on a ride switch or power-up): ~1.3 s to 90% */ S.v += (vT - S.v) * (1 - Math.exp(-dt * 1.8)); scene.setSpeed(S.v); }
      if (S.rideLeft > 0 && R.state === 'run') { S.rideLeft -= dt; if (S.rideLeft <= 0) { if (air && !(S as any).landing) { (S as any).landing = 1.2; S.rideLeft = 0.001; S.airTY = HELI_GROUND; S.invuln = Math.max(S.invuln, 2.8); } else if (!air) setRide('walk' as RideId); } } /* t1094u: the heli descends and touches down before the runner steps out */
      if ((S as any).landing > 0 && R.state === 'run') { (S as any).landing -= dt; S.airTY = HELI_GROUND; if ((S as any).landing <= 0) setRide('walk' as RideId); }
      const zi = Math.min(ZONES.length - 1, Math.floor((R.active + 3) / ZONE_S)); /* t1098u: a district lasts ZONE_S (120 s) of active play in any mode; the crossfade starts 3 s early */ /* t1089u: the district crossfade starts up to 250 m before the boundary */
      if (zi !== S.zone) { S.zone = zi; RS.zoneBlend(Math.max(1.2, Math.min(2.5, 260 / Math.max(1, S.v)))); void scene.setZone(ZONES[zi].plate); scene.preload(ZONES.slice(zi + 1, zi + 2).map((z) => z.plate)); S.notice = { t: ZONES[zi].name.toUpperCase(), c: CYAN, left: 1.6 }; sfx('whoosh'); }
      E.tickRound(R, R.state === 'question' ? 0 : dt, run, ZONES[S.zone].id as any, air ? 'heli' : car ? 'ground' : 'foot');
      if (S.notice) { S.notice.left -= dt; if (S.notice.left <= 0) S.notice = null; }
      S.invuln = Math.max(0, S.invuln - dt); S.flash = Math.max(0, S.flash - dt);
      // ---- spawns (one lane / cell always free; nothing within 7-9 m of another item; reaction distance >= 58 m; never closer than MIN_AHEAD)
      if (R.state === 'run') {
        const sys = air ? MODE_SYS.air : car ? MODE_SYS.ground : MODE_SYS.foot; const LN = laneIds(S.ride), nL = LN.length; const far = S.D + Math.min(Math.max(600, RS.reach() - 80), Math.max(sys.spawnAhead, S.v * sys.aheadT)); RS.fogFar(Math.min(4500, Math.max(air ? 1500 : 1300, (far - S.D) * 1.15))); /* t1085u: fast rides see their reaction distance */ /* stage 5: reaction distance grows with speed (seconds, not metres) */
        if (far > S.nextOb) { const r = S.rnd(); const free = !busy(far, null, 7) && !S.items.some((it) => it.alive && it.kind === 'qmark' && Math.abs(it.d - far) < Math.max(12, S.v * 0.3)); const shuf = <T,>(a: T[]) => a.map((v) => [S.rnd(), v] as [number, T]).sort((p, q) => p[0] - q[0]).map((p) => p[1]); /* stage 6: a clear 12 m around every ? mark */
          if (air) { /* t1086u: real-scale aerial structures in low / mid / high bands (airObstacles.ts) + drones at varied altitudes; never all avoidable at one altitude */
            const r2 = S.rnd(); const lx = LN.map((l) => l * laneWOf(S.ride)); const kinds: AirKind[] = ['flycar', 'hover', 'cruiser', 'airdrone', 'transport', 'flycar', 'hover', 'boom', 'deck', 'lines', 'tower'];
            if (r2 < 0.72) { const kind = kinds[Math.floor(S.rnd() * kinds.length)]; const sp = airSpec(kind, S.rnd, lx); if (free) { add('obstacle', far, 0, { ob: 'struct', spec: sp }); } }
            else { const cells = shuf(LN.flatMap((l) => AIR_ALTS.map((_, k) => [l, k] as [number, number]))).slice(0, 4 + Math.min(5, Math.floor(R.active / 30))); /* drones: 4-9 of 15 lane x altitude cells (3 lanes x 5 altitudes); >= 6 cells always open */
              if (free) cells.forEach(([l, k]) => add('obstacle', far, l, { ob: 'air', band: k - 2, y: AIR_ALTS[k] })); } }
          else if (car && S.rnd() < 0.22 && S.D - ((S as any).lastRamp ?? -1e9) > S.v * 9) { /* t1098u: a stunt ramp in one lane, a shield coin at the top of its arc, often a blocking row behind it that the jump clears */
            if (free) { const rl = LN[Math.floor(S.rnd() * LN.length)]; (S as any).lastRamp = S.D; add('obstacle', far, rl, { ob: 'ramp' }); const sc = add('power', far + S.v * RAMP_T * 0.5, rl, { power: 'shield' }); sc.y = RAMP_H + 0.6; sc.h0 = sc.y - 1.0; sc.h1 = sc.y + 1.0; sc.rampCoin = true; sc.obj.position.y = sc.y;
              if (S.rnd() < 0.6) { const bd = far + S.v * RAMP_T * 0.55; const openCandidates = LN.filter((l) => l !== rl); const guaranteedOpen = openCandidates[Math.floor(S.rnd() * openCandidates.length)]; for (const l of LN) if (l !== guaranteedOpen && (l !== rl || S.rnd() < 0.6)) add('obstacle', bd, l, { ob: 'block' }); } } }
          else { const ob: Item['ob'] = car ? (r < 0.65 ? 'car' : 'block') : r < 0.34 ? 'jump' : r < 0.6 ? 'slide' : 'block';
            if ((ob === 'block' || ob === 'car') && nL <= 3) { const two = S.rnd() < Math.min(0.65, 0.45 + R.active / 600); const lanes = shuf(LN).slice(0, two ? nL - 1 : 1); /* t1088u: 3 lanes: 1- or 2-lane blocking rows (2-lane more often as the run goes on); always >= 1 lane open */ if (free) lanes.forEach((l) => add('obstacle', far, l, { ob })); }
            else if (ob === 'block' || ob === 'car') { const pr = S.rnd(); const kMax = Math.min(nL - 2, 2 + Math.floor(R.active / 45)); let lanes: number[]; /* patterns across every lane; >= 2 lanes always free */
              if (pr < 0.2 && R.active > 30) { const g0 = Math.floor(S.rnd() * (nL - 1)); lanes = LN.filter((_, i) => i !== g0 && i !== g0 + 1).filter(() => S.rnd() < 0.75).slice(0, nL - 2); } /* wall with a 2-lane gap (gappy) */
              else if (pr < 0.4) { const w = 2 + Math.floor(S.rnd() * Math.max(1, kMax - 1)); const s0 = Math.floor(S.rnd() * (nL - w + 1)); lanes = LN.slice(s0, s0 + w); } /* contiguous run */
              else lanes = shuf(LN).slice(0, 1 + Math.floor(S.rnd() * kMax)); /* scatter */
              if (free) lanes.forEach((l) => add('obstacle', far, l, { ob })); }
            else if (free) { const maxW = Math.max(1, nL - 1); const w = Math.min(maxW, 1 + Math.floor(S.rnd() * maxW)); const s0 = Math.floor(S.rnd() * (nL - w + 1)); LN.slice(s0, s0 + w).forEach((l) => add('obstacle', far, l, { ob })); } } /* t1153u: ALWAYS leave >= 1 completely clear open lane */
          const rawGap = (sys === MODE_SYS.foot ? ROW_DENSITY_K : ROW_DENSITY_RIDE_K) * Math.max(sys.gapT * 0.75, sys.gapT * 1.5 - R.active * 0.0025) * Math.max(S.v, V0 * sys.mul) * (0.8 + S.rnd() * 0.6);
          const safeMinGap = air ? Math.max(44, S.v * 0.75) : Math.max(24, S.v * 0.58);
          S.nextOb = !free ? far + 4 : far + Math.max(safeMinGap, rawGap); } /* stage 5: rows spaced in time (s x speed): denser over ~4 min of play, never under 0.75x the base gap */
        // passability (David 12/15): every stretch of barrier rows must leave a way through. Walk the obstacles ahead in road order; a lane is
        // open through a row if nothing blocks it, or the obstacle there is a jump / slide bar (cleared by jumping / sliding). Rows closer
        // together than a lane change takes (~0.45 s per lane at the current speed) are treated as one: the open lane must be reachable.
        if (!air && R.state === 'run') {
          const obs = passObs; obs.length = 0; for (const it of S.items) if (it.alive && it.kind === 'obstacle' && it.d > S.D + 2 && (it.ob === 'block' || it.ob === 'car' || it.ob === 'jump' || it.ob === 'slide')) obs.push(it); obs.sort((a, b) => a.d - b.d);
          const lw = laneWOf(S.ride); const perLane = Math.max(14, S.v * 0.45); const LN2 = laneIds(S.ride);
          let hasReach = false; let prevD = -1e9; let prevLane = S.lane; passFrom.length = 0;
          let i = 0;
          while (i < obs.length) {
            let j = i; while (j + 1 < obs.length && obs[j + 1].d - obs[i].d < 3) j++;
            const d = obs[i].d;
            const blocked = (l: number) => { for (let q = i; q <= j; q++) { const o = obs[q]; if ((o.ob === 'block' || o.ob === 'car' || o.ob === 'jump' || o.ob === 'slide') && Math.abs(o.x - l * lw) < o.hw + 0.34) return true; } return false; };
            const gap = d - prevD; const steps: number = hasReach ? Math.floor(gap / perLane) : 99;
            if (!hasReach) { passFrom.length = 0; passFrom.push(prevLane); }
            passOk.length = 0; let openN = 0, openNear = 0;
            for (const l of LN2) { if (blocked(l)) continue; if (!openN || Math.abs(l - prevLane) < Math.abs(openNear - prevLane)) openNear = l; openN++; let ok = false; for (const f of passFrom) if (Math.abs(l - f) <= steps) ok = true; if (ok) passOk.push(l); }
            if (!passOk.length) {
              const target = openN ? openNear : passFrom[0];
              for (let q = i; q <= j; q++) { const o = obs[q]; if ((o.ob === 'block' || o.ob === 'car') && Math.abs(o.x - target * lw) < o.hw + 0.34) release(o); }
              passFrom.length = 0; passFrom.push(target);
            } else { passFrom.length = 0; for (const l of passOk) passFrom.push(l); }
            hasReach = true; prevD = d; prevLane = passFrom[0];
            i = j + 1; /* loading fix (David 12/15): bfce195 dropped this, so the row loop never advanced = frozen page */
          }
        }
        if (far > S.nextCoin) { const l = LN[Math.floor(S.rnd() * nL)]; const b = air ? [0, 0, 0, -1, 1][Math.floor(S.rnd() * 5)] : 0; const fr = S.rnd(); const form = car || air ? (fr < 0.3 ? 'zig' : 'line') : fr < 0.55 ? 'line' : fr < 0.8 ? 'zig' : 'arc'; const h = (nL - 1) / 2; const l2 = l <= -h ? l + 1 : l >= h ? l - 1 : l + (S.rnd() < 0.5 ? -1 : 1); /* stage 8: coin formations: line, zigzag (switches lane halfway), jump arc (foot) */
          for (let i = 0; i < 6; i++) { const d = far + i * 0.32 * S.v; /* 0.32 s apart (2.6 m at the old 8.2 m/s) */ const lc = form === 'zig' && i >= 3 ? l2 : l; const ob = S.items.find((it) => it.alive && it.kind === 'obstacle' && Math.abs(it.d - d) < (it.ob === 'car' ? 3 : 1.6) && (it.ob === 'jump' || it.ob === 'slide' || (it.lane === lc && it.band === b)));
            if (S.items.some((it) => it.alive && it.kind === 'qmark' && it.lane === lc && Math.abs(it.d - d) < 4)) continue; if (air && S.items.some((it) => it.alive && it.spec && Math.abs(it.d - d) < it.hl + 4 && !it.spec.coinSafe(lc * laneWOf(S.ride), AIR_ALTS[b + 2]))) continue; /* t1086u: never inside a structure */ /* stage 6: never a coin inside a ? mark */ if (!ob) add('coin', d, lc, form === 'arc' ? { y: 0.9 + 1.25 * Math.sin((Math.PI * i) / 5) } : { band: b }); else if (ob.ob === 'jump') add('coin', d, lc, { y: 1.9 }); }
          S.nextCoin = far + (3.85 + S.rnd() * 2.2) * S.v; }
        if (far > S.nextPow) { const ids: E.PowerId[] = car ? ['grip', 'grip', 'magnet', 'shield', 'mult'] : air ? ['stab', 'stab', 'magnet', 'shield', 'mult'] : ['magnet', 'shield', 'mult', 'speed', 'second']; const l = LN[Math.floor(S.rnd() * nL)];
          if (!busy(far, l, 8) && !busy(far, null, 4)) { add('power', far, l, { power: ids[Math.floor(S.rnd() * ids.length)] }); S.nextPow = far + ((car || air ? 12 : 30) + S.rnd() * 18) * S.v; } else S.nextPow = far + 0.25 * S.v; }
        if (S.ride === 'walk' && far > S.nextRide && ridesReady.current) { const first = !(S as any).firstRideSpawned; const dSpawn = first ? Math.min(far, S.D + Math.max(160, S.v * 4.5)) : far; const l = LN[Math.floor(S.rnd() * nL)]; if (!busy(dSpawn, null, 8)) { (S as any).firstRideSpawned = true; const rIdx = ((S as any).ridePoolIdx ?? 0) % RUN_VEHICLE_POOL.length; (S as any).ridePoolIdx = rIdx + 1; add('ride', dSpawn, l, { ride: RUN_VEHICLE_POOL[rIdx] }); S.nextRide = dSpawn + (24 + S.rnd() * 14) * S.v; } else S.nextRide = far + 0.25 * S.v; }
        if (E.questionDue(R)) { const l = LN[Math.floor(S.rnd() * nL)]; const qb = air ? Math.floor(S.rnd() * 5) - 2 : 0; /* stage 6: any reachable cell: foot / car at chest height in a lane, heli in a lane x band */ if (!busy(far, null, 9)) { add('qmark', far, l, { band: qb }); E.markSpawned(R); } }
      }
      // ---- place items on this frame's path + pickups / hits (swept along the road, real lane x, jump height / air band)
      const tt = performance.now() / 1000; const magnet = R.powers.magnet != null; const camYaw = Math.atan2(RS.camera.matrixWorld.elements[8], RS.camera.matrixWorld.elements[10]); const base = RS.alt();
      for (const L of S.items) { if (!L.alive) continue; const a = L.d - S.D;
        if (L.pop > 0) { L.pop -= dt;
          if (L.kind === 'coin') { // RR-style coin flight to the counter, in SCREEN space: the coin is re-placed every frame on the camera ray through
            // its screen position at the distance it had from the camera when collected (never nearer), so it keeps its size and can never pass close to the lens
            const cam = RS.camera; const u = Math.min(1, Math.max(0, 1 - L.pop / COIN_FLY)); const e = 1 - (1 - u) * (1 - u);
            const nx = (L.fx ?? 0) + (-0.78 - (L.fx ?? 0)) * e, ny = (L.fy ?? 0) + (0.93 - (L.fy ?? 0)) * e;
            vT.set(nx, ny, 0.5).unproject(cam).sub(cam.position).normalize(); L.obj.position.copy(cam.position).addScaledVector(vT, Math.max(COIN_FLY_MIN, L.fd ?? COIN_FLY_MIN)); if (L.obj.parent) L.obj.parent.worldToLocal(L.obj.position);
            L.obj.quaternion.copy(cam.quaternion); L.obj.scale.setScalar(Math.max(0.25, 1 - 0.6 * e)); if (L.pop <= 0) release(L); continue; }
          const s = 1 + (0.25 - Math.max(0, L.pop)) * 4; L.obj.scale.setScalar(s * (L.obj.userData.base ?? 1)); L.y += dt * 3; if (L.pop <= 0) release(L); }
        if (L.kind === 'coin' && magnet && a < Math.max(14, S.v * 1.7) && a > -1 && L.pop <= 0) { L.x += (S.x - L.x) * Math.min(1, dt * 8); if (air) L.y += (S.yA - L.y) * Math.min(1, dt * 8); }
        const bob = L.kind === 'qmark' ? Math.sin(tt * 2.1) * 0.12 : L.kind === 'power' || L.kind === 'ride' ? Math.sin(tt * 2.6) * 0.1 : 0;
        RS.point(a, L.x, base + L.y + bob, L.obj.position); L.obj.rotation.y = RS.yaw(a);
        const spin = L.obj.getObjectByName('spin'); const face = L.obj.getObjectByName('face');
        if (L.kind === 'coin' && spin) spin.rotation.y = tt * 3.2 + L.d; if (L.kind === 'power') { const s3 = L.obj.getObjectByName('spin3d'); if (s3) s3.rotation.y = Math.sin(tt * 1.6 + L.d) * 0.75; }
        if (face) face.rotation.y = camYaw - L.obj.rotation.y + Math.sin(tt * 0.9 + L.d) * 0.35; // faces the camera, gentle slow sway: always readable
        if (L.kind === 'qmark') { const m = L.obj.getObjectByName('motes'); if (m) m.rotation.y = tt * 0.8; } else if (L.ob === 'air') { const ro = L.obj.getObjectByName('rotors'); if (ro) for (const c of ro.children) c.rotation.y = tt * 40; } else if (L.ob === 'struct') animAir(L.obj, tt);
        if (!L.alive || L.pop > 0) continue;
        // passed: gone as soon as it is behind the runner (never left between the runner and the camera / near plane); a missed mark costs nothing
        if (a < -(L.hl + 1.2) && L.d + L.hl + 3 < S.Dp) { /* 5x speed: cull only what the previous step had already passed, so the swept test below still sees an item crossed in this step */ if (L.kind === 'qmark') E.markMissed(R); release(L); continue; }
        const reach = (L.hl + (car ? 2.3 : air ? 3 : 0.3)); if (L.d + reach < S.Dp || L.d - reach > S.D) continue; // swept: [previous, current] distance
        const phw = car ? 0.93 : air ? 2.0 : PLAYER_HW; if (Math.abs(S.x - L.x) > L.hw + phw) continue;
        let bot: number, top: number;
        if (air) { bot = S.yA - 1.2; top = S.yA + 1.2; } else { const yc = L.ob === 'jump' ? Math.max(S.yp, S.y) : S.y; /* the swept frame: clearing at either end of this frame's span counts */ bot = yc; top = yc + (car ? 1.2 : S.slideT > 0 || S.slideP > 0 ? 1.0 : PLAYER_H); }
        if (!(bot < L.h1 && top > L.h0)) continue;
        if (L.parts && !L.parts.some((p) => Math.abs(S.x - p.x) < p.hw + phw && bot < p.h1 && top > p.h0)) continue; // 3D: only a real intersection with one of the structure's members
        // an obstacle that reaches the runner while he is invulnerable (after a hit, after a ride change, QA) would otherwise pass straight through him on screen: it breaks apart instead
        if (L.kind === 'obstacle' && L.ob === 'ramp') { if (car && !(S as any).airborne && Math.abs(S.x - L.x) < L.hw + 0.9 && L.d - S.D < 3.5 && L.d - S.Dp > -3.5) { (S as any).airborne = true; (S as any).jt = 0; sfx('whoosh'); } continue; } /* t1098u: a ramp launches the car; never a hit */
        if (L.kind === 'obstacle' && car && (S as any).airborne && S.y > 1.3) continue; /* airborne: clears the row behind the ramp */
        if (L.kind === 'obstacle') { if (R.state === 'question') continue; if (S.invuln > 0) { release(L); continue; } // removed on contact: never drawn through / over the runner
          release(L); const r = E.hitObstacle(R); (S as any).hitLog = [...((S as any).hitLog ?? []), { ob: L.ob, y: +S.y.toFixed(2), slide: +S.slideT.toFixed(2), gap: +(L.d - S.D).toFixed(2), x: +S.x.toFixed(2), lx: L.x, lane: L.lane, hw: L.hw, ride: S.ride, dp: +(L.d - S.Dp).toFixed(2) }]; S.flash = 0.6; S.invuln = 1.0; { const st = getStore().game.settings; (RS as any).hitFx?.(!st.reducedMotion && st.cameraShake !== false); } /* v2 polish: City Run damage flash + camera shake */ if (r !== 'shield' && r !== 'saved') S.notice = { t: tx('HIT!'), c: RED, left: 0.8 }; haptic(r === 'over' ? 'heavy' : 'warning'); sfx('miss');
          if (r === 'shield') S.notice = { t: tx('SHIELD SAVED YOU'), c: CYAN, left: 1.1 }; else if (r === 'saved') S.notice = { t: tx('SECOND CHANCE!'), c: RED, left: 1.2 };
          if (r === 'over') { finish(S); return; } continue; }
        if (L.kind === 'coin') { E.addCoin(R, 1); L.pop = COIN_FLY; const cam = RS.camera; L.obj.getWorldPosition(vB); L.fd = vB.distanceTo(cam.position); vB.project(cam); L.fx = vB.x; L.fy = vB.y; sfx('coin'); haptic('tap'); continue; }
        if (L.kind === 'power' && L.rampCoin && !(car && (S as any).airborne && S.y > 1.6)) continue; /* the ramp's shield coin: only reachable at the top of the jump */
        if (L.kind === 'power' && L.power) { E.givePower(R, L.power); L.pop = 0.25; S.notice = { t: POWER_LABEL[L.power], c: POWER_COL[L.power], left: 0.9 }; sfx('good'); haptic('success'); continue; }
        if (L.kind === 'ride' && L.ride && R.state === 'run') { L.pop = 0.25; setRide(L.ride); return; }
        if (L.kind === 'qmark' && R.state === 'run') { E.openQuestion(R); L.pop = 0.35; S.invuln = 2; S.pending = { L, t: 0.35 }; S.notice = { t: tx('PRICE CHECK!'), c: PURPLE, left: 0.9 }; sfx('great'); haptic('success'); }
      }
      // collect animation plays, then the road freezes (safe pause) and RR's price question opens
      if (S.pending) { S.pending.t -= dt; if (S.pending.t <= 0) { if (S.pending.L.alive) release(S.pending.L); S.pending = null; RS.freeze(true); openQ(S); } }
      if (S.items.length > 120) S.items = S.items.filter((l) => l.alive);
      if ((R.state as string) === 'done') { finish(S); return; }
      S.hudT -= dt; if (S.hudT <= 0) { S.hudT = 0.12; pushHud(); }
    };
    const pushHud = () => { const R = S.R; setHud({ ride: S.ride, rideLeft: S.rideLeft, lives: R.lives, coins: R.coinValue, distance: R.distance, answered: R.answered, correct: R.correct, zone: S.zone, score: Math.round(R.distance) + R.coinValue * 10 + R.correct * 500, powers: Object.entries(R.powers) as [E.PowerId, number][], flash: S.flash, notice: S.notice ? { t: S.notice.t, c: S.notice.c } : null, ...(isAirRide(S.ride) ? { alt: Math.round(S.yA - AIR_GROUND), spd: Math.round(S.v * 3.6), ax: Math.max(-1, Math.min(1, (S.airTX - S.x) / 6 + ((S as any).joy?.x ?? 0))), ay: Math.max(-1, Math.min(1, (S.airTY - S.yA) / 6 - ((S as any).joy?.y ?? 0))) } : {}) }); };
    const airAim = (tx: number, ty: number) => { if (!isAirRide(S.ride)) return; const previousY = S.airTY; S.airTX = Math.max(-AIR_X, Math.min(AIR_X, tx)); S.airTY = Math.max(AIR_YMIN, Math.min(AIR_YMAX, ty)); S.band = Math.max(-2, Math.min(2, Math.round((S.airTY - AIR_CRUISE) / 6)));
      if (Math.abs(S.airTY - previousY) > 0.01) (S as any).airIdle = 0; };
    const laneTo = (dir: number) => { if (isAirRide(S.ride)) { airAim(S.airTX + dir * laneWOf(S.ride), S.airTY); haptic('tap'); return; } const hh = halfOf(S.ride); const n = Math.max(-hh, Math.min(hh, S.lane + dir)); if (n !== S.lane) { S.lane = n; haptic('tap'); } };
    const jump = () => { if (isAirRide(S.ride)) { airAim(S.airTX, S.airTY + 7); return; } if (S.ride !== 'walk') return; if (S.y <= 0.02 && S.vy <= 0) { S.vy = JUMP_V; S.slideT = 0; sfx('whoosh'); } };
    const slide = () => { if (isAirRide(S.ride)) { airAim(S.airTX, S.airTY - 7); return; } if (S.ride !== 'walk') return; S.slideT = SLIDE_S; if (S.y > 0) S.vy = Math.min(S.vy, -12); };
    const togglePause = () => { if (S.R.state === 'question' || end) return; S.paused = !S.paused; RS.freeze(S.paused); setPause(S.paused); };
    (S as any).input = { laneTo, jump, slide, togglePause, airAim, airJoy: (x: number, y: number) => { (S as any).joy = { x, y }; }, air: () => ({ on: isAirRide(S.ride), tx: S.airTX, ty: S.airTY }) };
    // QA (preview / e2e): a fixed-step game clock for deterministic tests
    S.qa = { manual: (v: boolean) => RS.manual(v), step: (n: number, dt: number) => RS.step(n, dt), setRide: (r: RideId) => setRide(r), probe: () => RS.probe(), lanes: () => ({ n: lanesOf(S.ride), w: laneWOf(S.ride), half: halfOf(S.ride) }), qItem: () => (S.g?.run ? GS.currentItem(S.g) : null), spawnAir: (kind: AirKind, ahead: number) => { const sp = airSpec(kind, S.rnd, laneIds(S.ride).map((l) => l * laneWOf(S.ride))); add('obstacle', S.D + ahead, 0, { ob: 'struct', spec: sp }); return sp; }, hits: () => (S as any).hitLog ?? [], zb: (s?: number) => RS.zoneBlend(s), zoneLen: ZONE_LEN, zoneS: ZONE_S };
    scene.setView('chase'); scene.setSpeed(V0); void scene.setZone(ZONES[0].plate, true); scene.preload([ZONES[1].plate]);
    RS.on(true, tick); RS.lanes(laneWOf(S.ride));
    S.stop = () => { if (S.ride !== 'walk') o.onRide?.('walk' as RideId); RS.on(false); if (typeof window !== 'undefined') window.removeEventListener('keydown', onKey, true);
      for (const L of S.items) if (L.alive) RS.layer.remove(L.obj); k.dispose(); scene.setSpeed(0); scene.setView('menu'); void scene.setZone(o.homePlate, true); };
    st.current = S; setEnd(null); setActive(true); pushHud();
    if (IS_PREVIEW || (globalThis as any).__E2E) (globalThis as any).__rrRunner = () => st.current;
  }, [scene, finish, o.homePlate]);

  useEffect(() => () => { st.current?.stop(); st.current = null; }, [scene]);


  const inp = () => (st.current as any)?.input as { laneTo: (d: number) => void; jump: () => void; slide: () => void; togglePause: () => void } | undefined;
  // multitouch: every finger is its own gesture (a second thumb can swipe while the first is still down); one action per finger
  const sw = useRef(new Map<string, { x: number; y: number; done: boolean }>());
  const touchesOf = (e: any): { id: string; x: number; y: number }[] => { const n = e.nativeEvent; const t = n.touches && n.touches.length ? Array.from(n.touches as any[]) : [n]; return t.map((q: any) => ({ id: String(q.identifier ?? 'm'), x: q.pageX, y: q.pageY })); };
  // t1086u finger flight: in the air a drag anywhere (outside the HUD buttons) steers: x -> lateral, y -> climb / dive, diagonals combine;
  // the ride follows the finger relative to where the drag started (no snapping), 12 px deadzone, release = the heli eases to a hover there
  const [ctl, setCtlS] = useState<'drag' | 'stick'>(() => { try { return (globalThis as any).localStorage?.getItem('rr.flyCtl') === 'stick' ? 'stick' : 'drag'; } catch { return 'drag'; } }); const ctlRef = useRef(ctl); ctlRef.current = ctl;
  const setCtl = (c: 'drag' | 'stick') => { setCtlS(c); try { (globalThis as any).localStorage?.setItem('rr.flyCtl', c); } catch {} };
  const joyRef = useRef<null | { id: string; bx: number; by: number }>(null); const [joyVis, setJoyVis] = useState<null | { bx: number; by: number; kx: number; ky: number }>(null); const JOY_R = 60;
  const joyOff = () => { if (joyRef.current) { joyRef.current = null; setJoyVis(null); (inp() as any)?.airJoy?.(0, 0); } };
  const FLY_SENS = { x: 1.0, y: 1.0 }; const pauseMT = useRef(0); /* pause tapped by a 2nd finger while the 1st one flies: the swipe pad holds the responder, so the press comes from the raw touch */ const flyRef = useRef(new Map<string, { x: number; y: number; tx: number; ty: number; live: boolean; lastY?: number }>());
  const tStart = (e: any) => { const I: any = inp(); const air = I?.air?.(); for (const t of touchesOf(e)) { if (t.y < o.top + 86 && !flyRef.current.has(t.id) && !sw.current.has(t.id) && joyRef.current?.id !== t.id) continue; /* multitouch: a finger that lands on the HUD rows (pause, pills) never becomes a steering finger */ if (air?.on && ctlRef.current === 'stick') { if (!joyRef.current) { joyRef.current = { id: t.id, bx: t.x, by: t.y }; setJoyVis({ bx: t.x, by: t.y, kx: 0, ky: 0 }); } continue; } if (air?.on) { if (!flyRef.current.has(t.id)) flyRef.current.set(t.id, { x: t.x, y: t.y, tx: air.tx, ty: air.ty, live: false }); continue; } if (!sw.current.has(t.id)) sw.current.set(t.id, { x: t.x, y: t.y, done: false }); } };
  const tMove = (e: any) => { const I: any = inp(); const air = I?.air?.(); for (const t of touchesOf(e)) {
    if (air?.on && ctlRef.current === 'stick') { const j = joyRef.current; if (!j || j.id !== t.id) continue; let dx = t.x - j.bx, dy = t.y - j.by; const m = Math.hypot(dx, dy); if (m > JOY_R) { dx *= JOY_R / m; dy *= JOY_R / m; } const dz = m < 8 ? 0 : 1; I.airJoy((dz * dx) / JOY_R, (dz * dy) / JOY_R); setJoyVis({ bx: j.bx, by: j.by, kx: dx, ky: dy }); continue; }
    if (air?.on) { const f = flyRef.current.get(t.id); if (!f) continue; const dx = t.x - f.x, dy = t.y - f.y; if (!f.live && Math.hypot(dx, dy) < 12) continue; f.live = true;
      const manualY = Math.abs(dy) > Math.abs(dx) * 0.35 ? dy : (f.lastY ?? 0);
      const deltaY = manualY - (f.lastY ?? 0); f.lastY = manualY;
      I.airAim(f.tx + dx * FLY_SENS.x * (2 * AIR_X) / Math.max(200, WW * 0.7), I.air().ty - deltaY * FLY_SENS.y * (AIR_YMAX - AIR_YMIN) / Math.max(300, HH * 0.5)); continue; }
    const s0 = sw.current.get(t.id); if (!s0 || s0.done) continue; const dx = t.x - s0.x, dy = t.y - s0.y; if (Math.max(Math.abs(dx), Math.abs(dy)) < 30) continue; s0.done = true; if (!I) return;
    if (Math.abs(dx) > Math.abs(dy)) I.laneTo(dx > 0 ? 1 : -1); else if (dy < 0) I.jump(); else I.slide(); } };
  const tEnd = (e: any) => { const live = new Set(touchesOf(e).map((t) => t.id)); const n = e.nativeEvent; if (!n.touches || !n.touches.length) { sw.current.clear(); flyRef.current.clear(); joyOff(); } else { if (joyRef.current && !live.has(joyRef.current.id)) joyOff(); for (const k of [...sw.current.keys()]) if (!live.has(k)) sw.current.delete(k); for (const k of [...flyRef.current.keys()]) if (!live.has(k)) flyRef.current.delete(k); } };

  if (IS_PREVIEW || (globalThis as any).__E2E) (globalThis as any).__rrTouch = (ph: 'start' | 'move' | 'end', ts: { id: number; x: number; y: number }[]) => { const e = { nativeEvent: { touches: ts.map((t) => ({ identifier: t.id, pageX: t.x, pageY: t.y })) } }; if (ph === 'start') tStart(e); else if (ph === 'move') tMove(e); else tEnd(e); }; // QA: synthetic multi-finger input through the real handlers
  const view = loadUi && !active ? <RunLoading s={loadUi} onRetry={() => { setLoadUi(null); setTimeout(() => start(), 30); }} onExit={() => { setLoadUi(null); o.onExit(); }} /> : !active ? null : (
    <View style={StyleSheet.absoluteFill} pointerEvents="box-none" testID="rr-runner">
      
      {/* swipe pad: fires on the move (36 px), not on release, for a fast response; one gesture = one action */}
      <View testID="rr-runner-swipe" style={[StyleSheet.absoluteFill, { touchAction: 'none' } as any]} onStartShouldSetResponder={() => true} onMoveShouldSetResponder={() => true}
        onResponderGrant={tStart} onResponderStart={tStart} onResponderMove={tMove} onResponderEnd={tEnd} onResponderRelease={() => { sw.current.clear(); flyRef.current.clear(); joyOff(); }} onResponderTerminationRequest={() => false} />
      {hud && !q ? <View pointerEvents="box-none" style={{ position: 'absolute', top: o.top, left: 12, right: 12, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        <Pill testID="rr-run-wealth" icon={UI.coin} value={formatMoney(getStore().game.fortune, { cents: false })} color={GOLD} />
        <Hearts lives={hud.lives} flash={hud.flash > 0} />
        <Pill testID="rr-run-q" icon={UI.fire} label="Q" value={hud.answered + '/10'} color={'#FFB800'} />
      </View> : null}
      {hud && !q ? <View pointerEvents="box-none" style={{ position: 'absolute', top: o.top + 44, left: 12, right: 12, flexDirection: 'row', alignItems: 'center', gap: 6 }}>
        <Pressable testID="rr-run-pause" onTouchStart={(e: any) => { if ((e.nativeEvent?.touches?.length ?? 0) > 1) { pauseMT.current = Date.now(); inp()?.togglePause(); } }} onPress={() => { if (Date.now() - pauseMT.current > 600) inp()?.togglePause(); }} hitSlop={10} style={[{ width: 34, height: 34, borderRadius: 10, borderWidth: 1.5, borderColor: CYAN, backgroundColor: 'rgba(10,6,30,0.85)', alignItems: 'center', justifyContent: 'center' }, boxGlow(CYAN, 8, 0.6)]}><Text style={{ fontFamily: F.black, fontSize: 14, color: '#fff' }}>❚❚</Text></Pressable>
        <Glass color={MAG} style={{ paddingHorizontal: 10, paddingVertical: 5 }}><Text testID="rr-run-zone" style={{ fontFamily: F.display, fontSize: 12, color: '#fff' }}>{ZONES[hud.zone].name}</Text></Glass>
        {hud.ride !== 'walk' ? <Glass color={isAirRide(hud.ride) ? CYAN : GOLD} style={{ paddingHorizontal: 8, paddingVertical: 5 }}><Text testID="rr-run-ride" style={{ fontFamily: F.hud, fontSize: 10, color: '#fff' }}>{(RUN_VEHICLE_LABELS[hud.ride] ?? (isAirRide(hud.ride) ? tx('HELI') : tx('CAR'))) + ' ' + Math.ceil(hud.rideLeft) + 's'}</Text></Glass> : null}
        <View style={{ flex: 1 }} />
        <View style={{ alignItems: 'flex-end' }}><Text testID="rr-run-dist" style={[{ fontFamily: F.hud, fontSize: 13, color: '#fff' }, textGlow(CYAN, 6, 0.6)]}>{Math.round(hud.distance) + ' m'}</Text><Text style={{ fontFamily: F.hud, fontSize: 10, color: GOLD }}>{tx('SCORE') + ' ' + hud.score.toLocaleString('en-US')}</Text><Text testID="rr-run-coins" style={{ fontFamily: F.hud, fontSize: 10, color: '#FFE27A' }}>{'● ' + hud.coins.toLocaleString('en-US') + ' ' + tx('COINS')}</Text></View>
      </View> : null}
      {hud && hud.powers.length ? <View pointerEvents="none" style={{ position: 'absolute', left: 12, bottom: o.bottom + 16, gap: 6 }}>
        {hud.powers.map(([p, s]) => <Glass key={p} color={POWER_COL[p]} style={{ paddingHorizontal: 8, paddingVertical: 4, flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <Text style={{ fontFamily: F.hud, fontSize: 10, color: POWER_COL[p] }}>{POWER_LABEL[p]}</Text>
          {E.POWER_S[p] > 0 ? <View style={{ width: 44, height: 5, borderRadius: 3, backgroundColor: 'rgba(255,255,255,0.15)', overflow: 'hidden' }}><View style={{ width: Math.max(0, Math.min(1, s / E.POWER_S[p])) * 44, height: 5, backgroundColor: POWER_COL[p] }} /></View> : <Text style={{ fontFamily: F.hud, fontSize: 10, color: '#fff' }}>×1</Text>}
        </Glass>)}
      </View> : null}
      {hud?.notice && !q ? <View pointerEvents="none" style={{ position: 'absolute', top: o.top + 96, left: 0, right: 0, alignItems: 'center' }}><Text testID="rr-run-notice" style={[{ fontFamily: F.black, fontSize: 20, letterSpacing: 1, color: '#fff' }, textGlow(hud.notice.c, 12, 1)]}>{hud.notice.t}</Text></View> : null}
      {hud && hud.flash > 0 ? <View pointerEvents="none" style={[StyleSheet.absoluteFill, { borderWidth: 6, borderColor: hexA(RED, 0.7) }]} /> : null}
      {hud && (hud.distance < 40 || (hud.ride !== 'walk' && hud.rideLeft > RIDE_S - 3)) && !q ? <Text pointerEvents="none" style={{ position: 'absolute', bottom: o.bottom + 14, left: 0, right: 0, textAlign: 'center', fontFamily: F.hud, fontSize: 10, letterSpacing: 1, color: '#E6DCFF' }}>{isAirRide(hud.ride) ? (ctl === 'stick' ? tx('TOUCH + PUSH THE STICK TO FLY') : tx('DRAG TO FLY')) + ' · ' + tx('ARROWS / WASD') : hud.ride !== 'walk' ? tx('SWIPE OR A/D: CHANGE LANES · DODGE THE TRAFFIC') : tx('SWIPE OR A/D: LANES · UP/SPACE: JUMP · DOWN/S: SLIDE')}</Text> : null}
      {hud && isAirRide(hud.ride) && hud.alt != null && !q ? <View testID="rr-fly-hud" pointerEvents="none" style={{ position: 'absolute', right: 8, top: o.top + 130, alignItems: 'center', gap: 4 }}>
        <Text style={{ fontFamily: F.hud, fontSize: 9, color: '#9EE8FF', letterSpacing: 1 }}>ALT</Text>
        <View style={{ width: 10, height: 150, borderRadius: 5, borderWidth: 1, borderColor: hexA(CYAN, 0.7), backgroundColor: 'rgba(10,6,30,0.55)' }}>{[0.25, 0.5, 0.75].map((f) => <View key={f} style={{ position: 'absolute', left: 0, right: 0, bottom: f * 148, height: 1, backgroundColor: hexA(CYAN, 0.35) }} />)}<View style={{ position: 'absolute', left: -5, width: 18, height: 6, borderRadius: 3, backgroundColor: '#fff', bottom: Math.max(0, Math.min(1, (hud.alt + AIR_GROUND - AIR_YMIN) / (AIR_YMAX - AIR_YMIN))) * 144 }} /></View>
        <Text testID="rr-fly-alt" style={[{ fontFamily: F.black, fontSize: 13, color: '#fff' }, textGlow(CYAN, 6, 0.8)]}>{hud.alt} m</Text>
        <Text testID="rr-fly-spd" style={{ fontFamily: F.hud, fontSize: 10, color: '#FFE27A', marginTop: 6 }}>{hud.spd} km/h</Text>
        <View style={{ width: 34, height: 34, borderRadius: 17, borderWidth: 1, borderColor: hexA(CYAN, 0.6), marginTop: 6, alignItems: 'center', justifyContent: 'center' }}><View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: '#fff', transform: [{ translateX: (hud.ax ?? 0) * 11 }, { translateY: -(hud.ay ?? 0) * 11 }] }} /></View>
      </View> : null}
      {joyVis && (hud ? isAirRide(hud.ride) : false) ? <View testID="rr-fly-joy" pointerEvents="none" style={{ position: 'absolute', left: joyVis.bx - JOY_R, top: joyVis.by - JOY_R, width: JOY_R * 2, height: JOY_R * 2, borderRadius: JOY_R, borderWidth: 2, borderColor: hexA(CYAN, 0.7), backgroundColor: 'rgba(10,6,30,0.25)' }}><View style={{ position: 'absolute', left: JOY_R - 22 + joyVis.kx, top: JOY_R - 22 + joyVis.ky, width: 44, height: 44, borderRadius: 22, backgroundColor: hexA(CYAN, 0.55), borderWidth: 2, borderColor: '#fff' }} /></View> : null}
      {pause ? <View testID="rr-run-paused" style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(5,2,15,0.72)', alignItems: 'center', justifyContent: 'center', padding: 28, gap: 12 }]}>
        <Headline>{tx('PAUSED')}</Headline>
        <View style={{ width: '100%' }}><BigButton testID="rr-run-resume" title={tx('RESUME') + ' ▸'} gold onPress={() => inp()?.togglePause()} /></View>
        <View style={{ width: '100%', padding: 10, borderRadius: 16, borderWidth: 1, borderColor: hexA(CYAN, 0.35), backgroundColor: 'rgba(10,6,30,0.75)' }}>
          <Text style={{ fontFamily: F.hud, fontSize: 11, color: '#9EE8FF', letterSpacing: 1, marginBottom: 8, textAlign: 'center' }}>{tx('GRAPHICS QUALITY')}</Text>
          <View style={{ flexDirection: 'row', gap: 6 }}>
            {(['low', 'medium', 'high'] as const).map((tierId) => {
              const curQ = getStore().game.settings.quality;
              const on = curQ === tierId || (curQ === 'auto' && tierId === 'medium');
              return (
                <Pressable key={tierId} testID={'rr-quality-' + tierId} onPress={() => { sfx('tick'); actions.settings({ quality: tierId }); setHud((h) => h ? { ...h } : h); }}
                  style={{ flex: 1, paddingVertical: 8, borderRadius: 12, alignItems: 'center', backgroundColor: on ? hexA(CYAN, 0.25) : 'rgba(255,255,255,0.06)', borderWidth: 1.5, borderColor: on ? CYAN : 'rgba(255,255,255,0.14)' }}>
                  <Text style={{ fontFamily: F.hud, fontSize: 12, color: on ? '#fff' : '#CFC4F2', textTransform: 'uppercase' }}>{tierId}</Text>
                </Pressable>
              );
            })}
          </View>
        </View>
        <View style={{ width: '100%' }}><BigButton testID="rr-fly-ctl" title={tx('FLIGHT CONTROLS') + ': ' + (ctl === 'stick' ? tx('JOYSTICK') : tx('DRAG'))} small onPress={() => setCtl(ctl === 'stick' ? 'drag' : 'stick')} /></View>
        <View style={{ width: '100%' }}><BigButton testID="rr-run-quit" title={tx('QUIT RUN')} small onPress={() => { stopRun(); o.onExit(); }} /></View>
      </View> : null}
      {q && hud && st.current ? <View testID="rr-run-question" style={StyleSheet.absoluteFill} pointerEvents="box-none">
        <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(5,2,15,0.5)' }]} />
        <View pointerEvents="box-none" style={{ position: 'absolute', top: o.top, left: 12, right: 12, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          <Pill testID="rr-q-cash" icon={UI.coin} value={formatMoney(getStore().game.fortune, { cents: false })} color={GOLD} />
          <Hearts lives={hud.lives} />
          {q.phase !== 'question' ? <View style={{ width: 44 }} /> : <QuestionTimer active={!qPaused} leftAt={() => (st.current ? GS.timeLeftMs(st.current.g, Date.now()) : 0)} totalMs={questionMsFor(st.current.g.run)} onTimeout={() => submitQ(true)} />}
        </View>
        <View pointerEvents="box-none" style={{ position: 'absolute', top: o.top + 46, left: 12 }}>
          <Pressable testID="rr-q-pause" onPress={() => pauseQ(!qPaused)} hitSlop={10} style={[{ width: 34, height: 34, borderRadius: 10, borderWidth: 1.5, borderColor: CYAN, backgroundColor: 'rgba(10,6,30,0.85)', alignItems: 'center', justifyContent: 'center' }, boxGlow(CYAN, 6, 0.6)]}><Text style={{ fontFamily: F.black, fontSize: 14, color: '#fff' }}>❚❚</Text></Pressable>
        </View>
        {q.phase !== 'feedback' ? <RoadQuestionPanel top={o.top} bandMark={() => ({})} qIndex={q.n} small={HH < 720} itemQ={q.item} W={WW} potNote={null} phase={q.phase} ins={{ bottom: o.bottom }} typed={typed} press={pressQ} typedValue={Number(typed) || 0} submit={submitQ} last={q.rec ? { rec: q.rec } : null} />
          : q.rec ? <View testID="rr-q-feedback" style={StyleSheet.absoluteFill} pointerEvents="box-none"><RevealCard last={{ rec: q.rec, km: kmGained(q.before ?? 0, q.after ?? 0), tier: rarityFor(q.rec.pctOff), real: null }} item={{ name: q.item.name, image: q.item.image }} price={q.item.price} onDrive={() => contRef.current?.()} bottom={o.bottom} top={o.top} small={HH < 720} lives={hud.lives} go={tx('KEEP RUNNING') + ' ▸'} mark={() => ({})} onLanded={() => landRef.current?.()} /></View> : null}
        {qPaused ? <View testID="rr-q-paused" style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(5,2,15,0.75)', alignItems: 'center', justifyContent: 'center', padding: 28, gap: 12 }]}>
          <Headline>{tx('PAUSED')}</Headline>
          <View style={{ width: '100%' }}><BigButton testID="rr-q-resume" title={tx('RESUME') + ' ▸'} gold onPress={() => pauseQ(false)} /></View>
        </View> : null}
      </View> : null}
      {end ? <Results end={end} Glass={Glass} BigButton={BigButton} Headline={Headline} onRetry={() => { stopRun(); setTimeout(() => start(), 60); }} onExit={() => { stopRun(); setEnd(null); o.onExit(); }} /> : null}
    </View>
  );
  return { active, start, stop: stopRun, view };
}

/** feedback after RR's price question: the real price, your typed answer, how close (RR's accuracy tier) and the provisional reward
 *  (the shadow run's Classic scoring; the server books the real amount through lb_road_submit at the end of the run) */
function QFeedback({ rec, price, name, lives, bottom, Glass }: { rec: GS.GuessRecord; price: number; name: string; lives: number; bottom: number; Glass: any }) {
  const tier = rarityFor(rec.pctOff); const off = isWayOff(rec);
  return <View testID="rr-q-feedback" pointerEvents="none" style={{ position: 'absolute', left: 20, right: 20, bottom: bottom + 90, alignItems: 'center' }}>
    <Glass color={tier.color} style={{ width: '100%', paddingVertical: 18, paddingHorizontal: 16, alignItems: 'center' }}>
      <Text testID="rr-q-tier" style={[{ fontFamily: F.black, fontSize: 26, color: tier.color }, textGlow(tier.color, 10, 0.9)]}>{rec.timedOut ? tx('Time!') : tier.label}</Text>
      <Text style={{ fontFamily: F.bodyHeavy, fontSize: 13, color: '#E6DCFF', marginTop: 4, textAlign: 'center' }} numberOfLines={1}>{name}</Text>
      <Text testID="rr-q-real" style={{ fontFamily: F.black, fontSize: 30, color: '#fff', marginTop: 6 }}>{formatMoney(price, { cents: false })}</Text>
      <Text testID="rr-q-yours" style={{ fontFamily: F.hud, fontSize: 12, color: '#CFC4F2', marginTop: 2 }}>{tx('YOU') + ' ' + (rec.pick != null ? formatMoney(rec.pick, { cents: false }) : '—') + (rec.pctOff != null ? '  ·  ' + Math.round(rec.pctOff) + '% ' + tx('OFF') : '')}</Text>
      <Text testID="rr-q-earned" style={{ fontFamily: F.black, fontSize: 18, color: off ? RED : GOLD, marginTop: 8 }}>{off ? tx('-1 LIFE') + (lives > 0 ? '' : '') : '+' + formatMoney(rec.earned, { cents: false })}</Text>
    </Glass>
  </View>;
}

function Results({ end, onRetry, onExit, Glass, BigButton, Headline }: { end: { R: E.Round; pay: RunnerPayout | null; best: number }; onRetry: () => void; onExit: () => void; Glass: any; BigButton: any; Headline: any }) {
  const R = end.R; const done = R.answered >= E.RUN_QUESTIONS; const acc = R.answered ? Math.round((R.correct / R.answered) * 100) : 0;
  const rows: [string, string][] = [[tx('Questions'), R.answered + '/10'], [tx('Correct'), R.correct + ' (' + acc + '%)'], [tx('Coins'), String(R.coinValue)], [tx('Distance'), Math.round(R.distance) + ' m'],
    [tx('Districts'), R.districts.map((d) => ZONES.find((z) => z.id === (d as any))?.name ?? d).join(', ')], [tx('Lives left'), String(R.lives)], [tx('Obstacles hit'), String(R.hits)],
    [tx('Wealth earned'), end.pay ? (end.pay.status === 'ok' ? formatMoney(end.pay.earned) : end.pay.label) : tx('Booking…')], [tx('Best distance'), end.best + ' m']];
  return (
    <View testID="rr-run-results" style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(5,2,15,0.7)', alignItems: 'center', justifyContent: 'center', padding: 18 }]}>
      <Glass color={done ? GOLD : RED} style={{ width: '100%', maxWidth: 440, padding: 16 }}>
        <Headline size={30} color={done ? GOLD : RED}>{done ? tx('ROAD COMPLETE!') : tx('GAME OVER')}</Headline>
        <View style={{ height: 10 }} />
        {rows.map(([k, v]) => <View key={k} style={{ flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 3 }}><Text style={{ fontFamily: F.body, fontSize: 13, color: '#CFC4F2' }}>{k}</Text><Text style={{ fontFamily: F.hud, fontSize: 13, color: '#fff', flexShrink: 1, textAlign: 'right', marginLeft: 10 }}>{v}</Text></View>)}
        <View style={{ height: 14 }} />
        <BigButton testID="rr-run-retry" title={tx('RUN AGAIN') + ' ▸'} gold small onPress={onRetry} />
        <View style={{ height: 8 }} />
        <BigButton testID="rr-run-exit" title={tx('ROAD MENU')} small onPress={onExit} />
      </Glass>
    </View>
  );
}
function uuid(): string { const c = (globalThis as any).crypto; if (c?.randomUUID) return c.randomUUID(); const h = () => Math.floor(Math.random() * 65536).toString(16).padStart(4, '0'); return h() + h() + '-' + h() + '-4' + h().slice(1) + '-a' + h().slice(1) + '-' + h() + h() + h(); }

const LOAD_TIPS = ['Swipe up to jump the barriers, down to slide under the beams.', 'Grab a ? to answer a price question: close guesses pay more.', 'Car and helicopter pickups change how you dodge.', 'Coins add up across runs. Three hits and the run is over.'];
/** rr-gfx: neon loading screen with real progress (assets done / total) and a Retry on failure; never an endless spinner */
function RunLoading({ s, onRetry, onExit }: { s: { done: number; total: number; label: string; err?: string }; onRetry: () => void; onExit: () => void }) {
  const [tip] = useState(() => LOAD_TIPS[Math.floor(Math.random() * LOAD_TIPS.length)]); const p = Math.max(0, Math.min(1, s.done / Math.max(1, s.total)));
  return (
    <View testID="rr-loading" style={[StyleSheet.absoluteFill, { backgroundColor: '#07061A', alignItems: 'center', justifyContent: 'center', padding: 28, zIndex: 50 }]}>
      <Text style={{ fontFamily: F.display, fontSize: 34, color: '#fff', letterSpacing: 1, ...textGlow(MAG) }}>PRICELIFE</Text>
      <Text style={{ fontFamily: F.display, fontSize: 18, color: GOLD, marginTop: 4, letterSpacing: 2 }}>ROAD TO RICHES RUN</Text>
      <View style={{ width: '86%', height: 14, borderRadius: 7, borderWidth: 1.5, borderColor: CYAN, marginTop: 36, overflow: 'hidden', backgroundColor: hexA(CYAN, 0.08), ...boxGlow(CYAN) }}>
        <View testID="rr-loading-bar" style={{ width: Math.round(p * 100) + '%', height: '100%', backgroundColor: s.err ? '#FF4D6D' : MAG }} />
      </View>
      <Text testID="rr-loading-label" style={{ fontFamily: F.bold, fontSize: 14, color: '#cfd3ff', marginTop: 12 }}>{s.err ? 'Loading failed: ' + s.err : 'Loading ' + s.label + '... ' + Math.round(p * 100) + '%  (' + s.done + '/' + s.total + ')'}</Text>
      {s.err ? <View style={{ flexDirection: 'row', gap: 12, marginTop: 22 }}>
        <Pressable testID="rr-loading-retry" onPress={onRetry} style={{ paddingHorizontal: 26, paddingVertical: 12, borderRadius: 24, backgroundColor: GOLD }}><Text style={{ fontFamily: F.display, fontSize: 18, color: '#1a1300' }}>RETRY</Text></Pressable>
        <Pressable onPress={onExit} style={{ paddingHorizontal: 22, paddingVertical: 12, borderRadius: 24, borderWidth: 1.5, borderColor: CYAN }}><Text style={{ fontFamily: F.display, fontSize: 18, color: CYAN }}>EXIT</Text></Pressable>
      </View> : <Text style={{ fontFamily: F.body, fontSize: 13, color: '#9aa0d0', marginTop: 28, textAlign: 'center', maxWidth: 320 }}>{tip}</Text>}
    </View>
  );
}
