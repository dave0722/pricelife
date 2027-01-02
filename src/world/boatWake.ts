/**
 * Phase 2 Dynamic Curved Boat Wake Ribbon System & Ambient AI Cruising Boats.
 * - Single-draw-call pooled ribbon mesh supporting up to 6 boats simultaneously (player + AI).
 * - Pre-allocated ring buffer per boat (44 segments): zero per-frame allocations.
 * - Wakes naturally curve with steering, widen with age/speed, boost outside-turn crests on hard carves,
 *   and intensify turbulent prop-wash on throttle acceleration.
 * - Scales cleanly across Low / Medium / High / Ultra graphics profiles.
 */
import * as THREE from 'three';
import { WATER_Y } from './geo/region';
import { terrainY } from './geo/world';
import { waveHeightAt, type BoatTypeId } from './waterSystem';
import { BOAT_SPECS, createBoatMesh, type BoatVisualRig } from './boats';
import type { ResolvedGfxTier } from './graphicsSettings';
import type { WaterBoatContact } from './waterShader';

export const MAX_WAKE_SLOTS = 6;
const SEGMENTS = 44;
const SAMPLE_DIST = 1.65;
const MAX_AGE = 6.5;

export interface WakeBoatInput {
  x: number;
  z: number;
  heading: number;
  speed: number;
  steer: number;
  halfBeam: number;
  halfLength: number;
  accel: number;
  active: boolean;
}

export interface BoatWakeSystem {
  mesh: THREE.Mesh;
  updateBoat(slot: number, input: WakeBoatInput, dt: number, t: number): void;
  clearSlot(slot: number): void;
  tick(dt: number, t: number, sunCol: THREE.Color, nightK: number, stormK: number): void;
  setQuality(tier: ResolvedGfxTier): void;
  dispose(): void;
}

interface TrailBuffer {
  x: Float32Array;
  z: Float32Array;
  rx: Float32Array;
  rz: Float32Array;
  age: Float32Array;
  speed: Float32Array;
  steer: Float32Array;
  halfBeam: Float32Array;
  accel: Float32Array;
  count: number;
  lastX: number;
  lastZ: number;
  distAcc: number;
  timeAcc: number;
  initialized: boolean;
}

function makeTrailBuffer(): TrailBuffer {
  return {
    x: new Float32Array(SEGMENTS),
    z: new Float32Array(SEGMENTS),
    rx: new Float32Array(SEGMENTS),
    rz: new Float32Array(SEGMENTS),
    age: new Float32Array(SEGMENTS),
    speed: new Float32Array(SEGMENTS),
    steer: new Float32Array(SEGMENTS),
    halfBeam: new Float32Array(SEGMENTS),
    accel: new Float32Array(SEGMENTS),
    count: 0,
    lastX: 0,
    lastZ: 0,
    distAcc: 0,
    timeAcc: 0,
    initialized: false,
  };
}

const WAKE_VS = [
  'attribute vec4 aInfo;',
  'attribute float aAccel;',
  'varying vec4 vInfo;',
  'varying float vAccel;',
  'varying vec3 vWPos;',
  'void main() {',
  '  vInfo = aInfo;',
  '  vAccel = aAccel;',
  '  vec4 wp = modelMatrix * vec4(position, 1.0);',
  '  vWPos = wp.xyz;',
  '  gl_Position = projectionMatrix * viewMatrix * wp;',
  '}',
].join('\n');

const WAKE_FS = [
  'uniform float uTime;',
  'uniform float uWakeTier;',
  'uniform vec3 uSunCol;',
  'uniform float uNightK;',
  'uniform float uStormK;',
  'varying vec4 vInfo;',
  'varying float vAccel;',
  'varying vec3 vWPos;',
  'float h21(vec2 p) {',
  '  p = fract(p * vec2(127.1, 311.7));',
  '  p += dot(p, p + 34.5);',
  '  return fract(p.x * p.y);',
  '}',
  'float vnoise(vec2 p) {',
  '  vec2 i = floor(p); vec2 f = fract(p);',
  '  f = f * f * (3.0 - 2.0 * f);',
  '  return mix(mix(h21(i), h21(i + vec2(1.0, 0.0)), f.x), mix(h21(i + vec2(0.0, 1.0)), h21(i + vec2(1.0, 1.0)), f.x), f.y);',
  '}',
  'void main() {',
  '  float u = vInfo.x;',
  '  float age = vInfo.y;',
  '  float inten = vInfo.z;',
  '  float steer = vInfo.w;',
  '  if (inten < 0.01 || age >= 0.995) discard;',
  '  float au = abs(u);',
  '  float headFade = smoothstep(0.0, 0.055, age);',
  '  float tailFade = pow(1.0 - age, 1.35);',
  '  float distFade = 1.0 - smoothstep(260.0, 820.0, length(vWPos - cameraPosition));',
  '  float foam = 0.0;',
  '  if (uWakeTier < 0.5) {',
  '    // Low profile: clean lightweight V-wake decal',
  '    float arm = exp(-pow((au - 0.72) / 0.17, 2.0));',
  '    float center = exp(-pow(au / 0.34, 2.0)) * 0.55;',
  '    foam = (arm + center) * headFade * tailFade * inten * 0.78;',
  '  } else {',
  '    // Medium / High / Ultra: Kelvin V-wake arms + asymmetric turn boost + turbulent prop-wash foam',
  '    vec2 np = vWPos.xz * 0.38;',
  '    float n1 = vnoise(np + vec2(uTime * 0.35, -uTime * 0.25));',
  '    float n2 = vnoise(np * 2.4 - vec2(uTime * 0.55, uTime * 0.42));',
  '    float lacy = smoothstep(0.24, 0.78, n1 * 0.6 + n2 * 0.4);',
  '    float armPos = mix(0.62, 0.86, smoothstep(0.0, 0.65, age));',
  '    float armW = mix(0.11, 0.19, age);',
  '    float arm = exp(-pow((au - armPos) / armW, 2.0));',
  '    // Outer side of turn gets wider, brighter foam crest',
  '    float outerBoost = 1.0 + max(0.0, -u * steer) * 0.75;',
  '    arm *= outerBoost * (0.58 + 0.42 * lacy);',
  '    // Secondary interior Kelvin wavelets',
  '    float ripples = (sin((au * 14.0 - age * 10.0) + n1 * 3.0) * 0.5 + 0.5) * smoothstep(0.95, 0.35, au) * smoothstep(0.15, 0.65, au) * 0.24;',
  '    // Turbulent prop-wash center foam (intensifies under throttle acceleration)',
  '    float washW = mix(0.24, 0.42, age);',
  '    float wash = exp(-pow(au / washW, 2.0)) * (0.52 + 0.48 * n2) * (0.75 + clamp(vAccel, 0.0, 1.0) * 0.65) * pow(1.0 - age, 0.55);',
  '    foam = (arm * 1.18 + wash * 0.95 + ripples * (uWakeTier >= 1.5 ? 1.0 : 0.4)) * headFade * tailFade * inten;',
  '  }',
  '  float edgeSoft = smoothstep(1.0, 0.80, au);',
  '  float alpha = clamp(foam * distFade * edgeSoft * 1.25, 0.0, 0.94);',
  '  if (alpha < 0.015) discard;',
  '  vec3 dayCol = mix(vec3(0.84, 0.95, 0.98), vec3(0.98, 0.99, 1.0), clamp(foam * 1.2, 0.0, 1.0));',
  '  dayCol *= mix(vec3(1.0), uSunCol * 0.5 + vec3(0.55), 0.35) * (1.0 - uStormK * 0.24);',
  '  vec3 col = mix(dayCol, vec3(0.36, 0.44, 0.56), uNightK * 0.80);',
  '  gl_FragColor = vec4(col, alpha);',
  '}',
].join('\n');

export function createBoatWakeSystem(scene: THREE.Scene): BoatWakeSystem {
  const trails: TrailBuffer[] = [];
  for (let s = 0; s < MAX_WAKE_SLOTS; s++) trails.push(makeTrailBuffer());

  const vertsPerSlot = SEGMENTS * 2;
  const totalVerts = MAX_WAKE_SLOTS * vertsPerSlot;
  const quadsPerSlot = SEGMENTS - 1;
  const totalIdx = MAX_WAKE_SLOTS * quadsPerSlot * 6;

  const pos = new Float32Array(totalVerts * 3);
  const info = new Float32Array(totalVerts * 4);
  const accelArr = new Float32Array(totalVerts);
  const idx = new Uint32Array(totalIdx);

  for (let i = 0; i < totalVerts; i++) pos[i * 3 + 1] = -9999;

  let ii = 0;
  for (let s = 0; s < MAX_WAKE_SLOTS; s++) {
    const baseV = s * vertsPerSlot;
    for (let k = 0; k < quadsPerSlot; k++) {
      const a = baseV + k * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      idx[ii++] = a; idx[ii++] = c; idx[ii++] = b;
      idx[ii++] = b; idx[ii++] = c; idx[ii++] = d;
    }
  }

  const geo = new THREE.BufferGeometry();
  const posAttr = new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage);
  const infoAttr = new THREE.BufferAttribute(info, 4).setUsage(THREE.DynamicDrawUsage);
  const accelAttr = new THREE.BufferAttribute(accelArr, 1).setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('position', posAttr);
  geo.setAttribute('aInfo', infoAttr);
  geo.setAttribute('aAccel', accelAttr);
  geo.setIndex(new THREE.BufferAttribute(idx, 1));

  const uniforms = {
    uTime: { value: 0 },
    uWakeTier: { value: 2.0 },
    uSunCol: { value: new THREE.Color(1, 0.92, 0.82) },
    uNightK: { value: 0 },
    uStormK: { value: 0 },
  };

  const mat = new THREE.ShaderMaterial({
    vertexShader: WAKE_VS,
    fragmentShader: WAKE_FS,
    uniforms,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -2,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'boat-wakes';
  mesh.frustumCulled = false;
  mesh.renderOrder = 2;
  scene.add(mesh);

  const pushSample = (tr: TrailBuffer, x: number, z: number, rx: number, rz: number, speed: number, steer: number, halfBeam: number, accel: number) => {
    // Shift right by 1 (oldest drops off end) — 44 floats copy, zero allocations
    const n = Math.min(tr.count + 1, SEGMENTS);
    for (let i = n - 1; i > 0; i--) {
      tr.x[i] = tr.x[i - 1];
      tr.z[i] = tr.z[i - 1];
      tr.rx[i] = tr.rx[i - 1];
      tr.rz[i] = tr.rz[i - 1];
      tr.age[i] = tr.age[i - 1];
      tr.speed[i] = tr.speed[i - 1];
      tr.steer[i] = tr.steer[i - 1];
      tr.halfBeam[i] = tr.halfBeam[i - 1];
      tr.accel[i] = tr.accel[i - 1];
    }
    tr.x[0] = x;
    tr.z[0] = z;
    tr.rx[0] = rx;
    tr.rz[0] = rz;
    tr.age[0] = 0;
    tr.speed[0] = speed;
    tr.steer[0] = steer;
    tr.halfBeam[0] = halfBeam;
    tr.accel[0] = accel;
    tr.count = n;
  };

  const clearSlot = (slot: number) => {
    if (slot < 0 || slot >= MAX_WAKE_SLOTS) return;
    const tr = trails[slot];
    tr.count = 0;
    tr.initialized = false;
    tr.distAcc = 0;
    tr.timeAcc = 0;
    const baseV = slot * vertsPerSlot;
    for (let i = 0; i < vertsPerSlot; i++) {
      pos[(baseV + i) * 3 + 1] = -9999;
      info[(baseV + i) * 4 + 2] = 0;
    }
    posAttr.needsUpdate = true;
    infoAttr.needsUpdate = true;
    accelAttr.needsUpdate = true;
  };

  const updateBoat = (slot: number, inp: WakeBoatInput, dt: number, _t: number) => {
    if (slot < 0 || slot >= MAX_WAKE_SLOTS) return;
    const tr = trails[slot];
    if (!inp.active) {
      // Let existing wake fade out naturally
      return;
    }
    const fx = -Math.sin(inp.heading);
    const fz = -Math.cos(inp.heading);
    const rx = Math.cos(inp.heading);
    const rz = -Math.sin(inp.heading);
    // Stern origin slightly behind hull center
    const sx = inp.x - fx * (inp.halfLength * 0.72);
    const sz = inp.z - fz * (inp.halfLength * 0.72);
    const sp = Math.abs(inp.speed);

    if (!tr.initialized) {
      tr.initialized = true;
      tr.lastX = sx;
      tr.lastZ = sz;
      pushSample(tr, sx, sz, rx, rz, sp, inp.steer, inp.halfBeam, inp.accel);
      return;
    }

    const d = Math.hypot(sx - tr.lastX, sz - tr.lastZ);
    // If teleported (> 45m in one step), reset trail cleanly
    if (d > 45) {
      clearSlot(slot);
      tr.initialized = true;
      tr.lastX = sx;
      tr.lastZ = sz;
      pushSample(tr, sx, sz, rx, rz, sp, inp.steer, inp.halfBeam, inp.accel);
      return;
    }

    tr.distAcc += d;
    tr.timeAcc += dt;
    tr.lastX = sx;
    tr.lastZ = sz;

    // Keep head sample pinned to moving stern so there's never a gap behind the boat
    if (tr.count > 0) {
      tr.x[0] = sx;
      tr.z[0] = sz;
      tr.rx[0] = rx;
      tr.rz[0] = rz;
      tr.speed[0] = sp;
      tr.steer[0] = inp.steer;
      tr.halfBeam[0] = inp.halfBeam;
      tr.accel[0] = inp.accel;
      tr.age[0] = 0;
    }

    if (sp > 1.0 && (tr.distAcc >= SAMPLE_DIST || tr.timeAcc >= 0.14)) {
      tr.distAcc = 0;
      tr.timeAcc = 0;
      pushSample(tr, sx, sz, rx, rz, sp, inp.steer, inp.halfBeam, inp.accel);
    }
  };

  const tick = (dt: number, t: number, sunCol: THREE.Color, nightK: number, stormK: number) => {
    uniforms.uTime.value = t;
    uniforms.uSunCol.value.copy(sunCol);
    uniforms.uNightK.value = nightK;
    uniforms.uStormK.value = stormK;

    let anyDirty = false;
    for (let s = 0; s < MAX_WAKE_SLOTS; s++) {
      const tr = trails[s];
      if (tr.count < 2) continue;
      anyDirty = true;
      let alive = 0;
      for (let i = 0; i < tr.count; i++) {
        if (i > 0) tr.age[i] += dt;
        if (tr.age[i] < MAX_AGE) alive = i + 1;
      }
      if (alive < 2) {
        clearSlot(s);
        continue;
      }
      tr.count = alive;
      const baseV = s * vertsPerSlot;
      for (let i = 0; i < SEGMENTS; i++) {
        const vL = baseV + i * 2;
        const vR = vL + 1;
        if (i >= tr.count) {
          pos[vL * 3 + 1] = -9999;
          pos[vR * 3 + 1] = -9999;
          info[vL * 4 + 2] = 0;
          info[vR * 4 + 2] = 0;
          continue;
        }
        const ageNorm = Math.min(1, tr.age[i] / MAX_AGE);
        const sp = tr.speed[i];
        const hb = tr.halfBeam[i];
        const st = tr.steer[i];
        const inten = Math.min(1, Math.max(0, (sp - 1.1) / 14));
        // Kelvin V-wake expansion widens with age & speed
        const halfW = hb * (1.05 + tr.age[i] * (1.35 + sp * 0.08));
        // Subtle outward curve bias during steering carves
        const drift = st * tr.age[i] * 0.65;
        const cx = tr.x[i] + tr.rx[i] * drift;
        const cz = tr.z[i] + tr.rz[i] * drift;
        const wy = WATER_Y + waveHeightAt(cx, cz, t) + 0.08;

        pos[vL * 3] = cx - tr.rx[i] * halfW;
        pos[vL * 3 + 1] = wy;
        pos[vL * 3 + 2] = cz - tr.rz[i] * halfW;
        pos[vR * 3] = cx + tr.rx[i] * halfW;
        pos[vR * 3 + 1] = wy;
        pos[vR * 3 + 2] = cz + tr.rz[i] * halfW;

        info[vL * 4] = -1;
        info[vL * 4 + 1] = ageNorm;
        info[vL * 4 + 2] = inten;
        info[vL * 4 + 3] = st;
        info[vR * 4] = 1;
        info[vR * 4 + 1] = ageNorm;
        info[vR * 4 + 2] = inten;
        info[vR * 4 + 3] = st;
        accelArr[vL] = tr.accel[i];
        accelArr[vR] = tr.accel[i];
      }
    }
    if (anyDirty) {
      posAttr.needsUpdate = true;
      infoAttr.needsUpdate = true;
      accelAttr.needsUpdate = true;
    }
  };

  const setQuality = (tier: ResolvedGfxTier) => {
    uniforms.uWakeTier.value = tier === 'low' ? 0 : tier === 'medium' ? 1 : tier === 'high' ? 2 : 3;
  };

  const dispose = () => {
    scene.remove(mesh);
    geo.dispose();
    mat.dispose();
  };

  return { mesh, updateBoat, clearSlot, tick, setQuality, dispose };
}

// ---------------------------------------------------------------- Ambient AI Cruising Boats
export interface AiBoatAgent {
  id: BoatTypeId;
  rig: BoatVisualRig;
  waypoints: Array<[number, number]>;
  wpIdx: number;
  x: number;
  z: number;
  heading: number;
  speed: number;
  cruiseSpeed: number;
  steer: number;
  active: boolean;
}

export interface AiBoatFleet {
  agents: readonly AiBoatAgent[];
  setQuality(tier: ResolvedGfxTier): void;
  tick(dt: number, t: number, wakes: BoatWakeSystem, contactsOut: WaterBoatContact[], nightK: number): void;
  dispose(): void;
}

const AI_ROUTES: Array<{ id: BoatTypeId; cruise: number; pts: Array<[number, number]> }> = [
  // 1. Sunset Bay Offshore Speedboat loop (south ocean, sweeping curves)
  { id: 'speedboat', cruise: 16.5, pts: [[-1100, 1340], [-520, 1410], [180, 1350], [760, 1280], [320, 1460], [-560, 1490]] },
  // 2. Crown Strait Luxury Yacht patrol (between Mainland & Billionaire Island)
  { id: 'luxury-yacht', cruise: 10.5, pts: [[-1320, -1180], [-980, -1210], [-420, -1260], [160, -1320], [-360, -1420], [-1080, -1340]] },
  // 3. West Coast Harbor Fishing Boat (off Lighthouse Point & Old Port)
  { id: 'fishing-boat', cruise: 11.0, pts: [[-1720, 650], [-1680, 150], [-1740, -350], [-1850, 120]] },
  // 4. East Coast Jet Ski carving loop
  { id: 'jet-ski', cruise: 18.0, pts: [[3180, -380], [3240, 180], [3120, 740], [3320, 220]] },
  // 5. South-East Coastal Cruiser
  { id: 'police-boat', cruise: 14.0, pts: [[1050, 1180], [1680, 1160], [2380, 1140], [1760, 1340]] },
];

function wrapAngle(a: number): number {
  let r = a;
  while (r > Math.PI) r -= Math.PI * 2;
  while (r < -Math.PI) r += Math.PI * 2;
  return r;
}

export function createAiBoatFleet(scene: THREE.Scene): AiBoatFleet {
  const agents: AiBoatAgent[] = [];
  for (let i = 0; i < AI_ROUTES.length; i++) {
    const rt = AI_ROUTES[i];
    // Filter out any waypoint accidentally too shallow
    const validPts = rt.pts.filter(([x, z]) => terrainY(x, z) < WATER_Y - 1.2);
    if (validPts.length < 2) continue;
    const rig = createBoatMesh(rt.id);
    const [x0, z0] = validPts[0];
    const [x1, z1] = validPts[1];
    const h0 = Math.atan2(-(x1 - x0), -(z1 - z0));
    rig.root.position.set(x0, WATER_Y, z0);
    rig.root.rotation.y = h0;
    scene.add(rig.root);
    agents.push({
      id: rt.id,
      rig,
      waypoints: validPts,
      wpIdx: 1,
      x: x0,
      z: z0,
      heading: h0,
      speed: rt.cruise,
      cruiseSpeed: rt.cruise,
      steer: 0,
      active: true,
    });
  }

  const setQuality = (tier: ResolvedGfxTier) => {
    const maxActive = tier === 'low' ? 2 : tier === 'medium' ? 3 : agents.length;
    for (let i = 0; i < agents.length; i++) {
      const on = i < maxActive;
      agents[i].active = on;
      agents[i].rig.root.visible = on;
    }
  };

  const tick = (dt: number, t: number, wakes: BoatWakeSystem, contactsOut: WaterBoatContact[], nightK: number) => {
    for (let i = 0; i < agents.length; i++) {
      const a = agents[i];
      const slot = i + 1; // slot 0 reserved for player boat
      if (!a.active) {
        wakes.updateBoat(slot, { x: a.x, z: a.z, heading: a.heading, speed: 0, steer: 0, halfBeam: 1, halfLength: 2, accel: 0, active: false }, dt, t);
        continue;
      }
      const sp = BOAT_SPECS[a.id];
      const [tx, tz] = a.waypoints[a.wpIdx];
      const dx = tx - a.x;
      const dz = tz - a.z;
      const dist = Math.hypot(dx, dz);
      if (dist < 28) {
        a.wpIdx = (a.wpIdx + 1) % a.waypoints.length;
      }
      const wantH = Math.atan2(-dx, -dz);
      const diff = wrapAngle(wantH - a.heading);
      const maxTurn = sp.turnRate * 0.45 * dt;
      const dH = Math.max(-maxTurn, Math.min(maxTurn, diff));
      a.heading = wrapAngle(a.heading + dH);
      a.steer = Math.max(-1, Math.min(1, diff * 1.4));
      a.speed = a.cruiseSpeed * (1 - Math.abs(a.steer) * 0.18);

      const fx = -Math.sin(a.heading);
      const fz = -Math.cos(a.heading);
      a.x += fx * a.speed * dt;
      a.z += fz * a.speed * dt;

      const wy = WATER_Y + waveHeightAt(a.x, a.z, t);
      a.rig.root.position.set(a.x, wy - 0.04, a.z);
      a.rig.root.rotation.y = a.heading;
      a.rig.root.rotation.z = -a.steer * sp.bankFactor * 0.7 + Math.sin(t * 1.7 + i) * 0.03;
      a.rig.root.rotation.x = sp.bowRise * 0.55 + Math.cos(t * 1.4 + i) * 0.025;
      if (a.rig.updateLights) a.rig.updateLights(t, nightK > 0.35);

      wakes.updateBoat(
        slot,
        {
          x: a.x,
          z: a.z,
          heading: a.heading,
          speed: a.speed,
          steer: a.steer,
          halfBeam: sp.beam * 0.5,
          halfLength: sp.length * 0.5,
          accel: 0.25,
          active: true,
        },
        dt,
        t,
      );

      contactsOut.push({
        x: a.x,
        z: a.z,
        heading: a.heading,
        halfBeam: sp.beam * 0.5,
        halfLength: sp.length * 0.5,
        speed: a.speed,
      });
    }
  };

  const dispose = () => {
    for (const a of agents) scene.remove(a.rig.root);
    agents.length = 0;
  };

  return { agents, setQuality, tick, dispose };
}
