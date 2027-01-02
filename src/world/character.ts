/**
 * PRICELIFE WORLD on-foot character (David t920u). The CC0 Quaternius Superhero body (Universal Base Characters, same file
 * Road to Riches uses) wearing the PriceLife outfit (indigo bomber, dark denim, white / magenta sneakers) tailored in the
 * shader from the rig's own skin weights, blond hair rebound to THIS skeleton, and Quaternius' Universal Animation
 * Library (CC0) clips: Idle, Walk, Jog, Sprint, Jump start / loop / land, Interact (door), Driving.
 *
 * T-POSE ROOT CAUSE (old runner.ts): the hair was attached as a SkeletonUtils.clone of hair.gltf's WHOLE scene, which
 * carries its own copy of the 65-bone rig. Parented under the head bone, those duplicate bones ('thigh_l', 'upperarm_r',
 * ...) sat earlier in the depth-first search PropertyBinding uses to bind tracks by name, so the clips drove the hidden
 * hair skeleton while the body stayed in its bind (T) pose. The "jacket" was a literal dark box on the spine.
 * Fix: rebind the hair SkinnedMesh to the body's own bones (no second skeleton), no box, real clothing in the shader.
 *
 * Animation: an explicit state machine (IDLE, WALKING, RUNNING, SPRINTING, JUMPING, FALLING, LANDING, ENTERING_VEHICLE,
 * DRIVING, EXITING_VEHICLE); locomotion weights blend smoothly by speed and each loop's playback rate is locked to the
 * ground speed by its measured stride, so feet do not slide. Every state has a real clip: it can never fall back to T.
 */
import * as THREE from 'three';
import type { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import { createContactShadowMat } from './realism';

export type CharState = 'IDLE' | 'WALKING' | 'RUNNING' | 'SPRINTING' | 'JUMPING' | 'FALLING' | 'LANDING' | 'ENTERING_VEHICLE' | 'EXITING_VEHICLE' | 'DRIVING' | 'INTERACTING' | 'SITTING' | 'WADING' | 'TREADING' | 'SWIMMING' | 'DIVING' | 'CLIMBING';
export interface CharInput { speed: number; grounded: boolean; vy: number; sprint: boolean; water?: 'dry' | 'ankle' | 'knee' | 'waist' | 'tread' | 'swim' | 'fast-swim' | 'dive' | 'climb'; }
export interface WorldCharacter {
  root: THREE.Object3D;
  /** on foot, standing on a board / scooter, or seated (bikes, driving) */
  setPose(p: 'foot' | 'stand' | 'sit'): void;
  /** locomotion / air state from the controller; returns the resulting state */
  drive(i: CharInput): CharState;
  /** scripted states: the door interaction going in / out of a vehicle */
  act(s: 'ENTERING_VEHICLE' | 'EXITING_VEHICLE' | null): void;
  state(): CharState;
  update(dt: number): void;
  /** QA: the main weights + a bone's rotation, proves the rig is animating */
  debug(): Record<string, number | string>;
  dispose(): void;
  /** legacy (runner.ts API) */
  setSpeed(mps: number, sprint: boolean): void;
}

export const OUTFIT_SHADER = (sh: any) => {
  sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aCloth; varying vec4 vCloth; varying vec3 vBind;')
    .replace('#include <begin_vertex>', '#include <begin_vertex>\nvCloth = aCloth; vBind = position; transformed += normal * (aCloth.x * (0.038 + 0.014 * smoothstep(1.0, 1.25, position.y) * (1.0 - smoothstep(0.18, 0.3, abs(position.x)))) + aCloth.y * (0.024 + 0.014 * (1.0 - smoothstep(0.15, 0.5, position.y))) + aCloth.z * 0.02);');
  sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec4 vCloth; varying vec3 vBind; uniform vec3 uJacket; uniform vec3 uPants; uniform vec3 uShoe;')
    .replace('#include <map_fragment>', `#include <map_fragment>
float jk = smoothstep(0.3, 0.7, vCloth.x), dk = smoothstep(0.3, 0.7, vCloth.y), sk = smoothstep(0.3, 0.7, vCloth.z); float cl = clamp(jk + dk + sk, 0.0, 1.0);
vec3 jacket = uJacket * (0.92 + 0.08 * sin(vBind.y * 420.0));
float twill = 0.88 + 0.12 * sin((vBind.x + vBind.y) * 520.0) * sin(vBind.y * 90.0 + vBind.x * 40.0);
vec3 denim = uPants * twill;
float sole = 1.0 - smoothstep(0.022, 0.03, vBind.y);
vec3 shoe = mix(uShoe, vec3(0.9, 0.9, 0.92), sole);
float fold = 0.86 + 0.14 * smoothstep(-0.6, 0.9, sin(vBind.y * 46.0 + sin(vBind.x * 30.0) * 1.6));
diffuseColor.rgb = mix(diffuseColor.rgb, (jacket * jk + denim * dk) * fold + shoe * sk, cl);`)
    .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, jk * 0.6 + dk * 0.85 + sk * 0.5, cl);')
    .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = normalize(mix(normal, nonPerturbedNormal, cl));');
};
/** which part of the outfit each vertex wears, from the bones that move it: x jacket, y jeans, z sneakers, w skin */
export function outfitWeights(m: THREE.SkinnedMesh) {
  const g = m.geometry; if (g.attributes.aCloth) return; const si = g.attributes.skinIndex, sw = g.attributes.skinWeight, pos = g.attributes.position; const names = m.skeleton.bones.map((b) => b.name);
  const part = names.map((n) => /^(spine|clavicle|upperarm|lowerarm)/.test(n) ? 0 : /^(pelvis|thigh|calf)/.test(n) ? 1 : /^(foot|ball)/.test(n) ? 2 : /^neck/.test(n) ? 4 : 3);
  const out = new Float32Array(pos.count * 4);
  for (let i = 0; i < pos.count; i++) {
    const w = [0, 0, 0, 0, 0]; for (let c = 0; c < 4; c++) w[part[si.getComponent(i, c)] ?? 3] += sw.getComponent(i, c);
    const y = pos.getY(i);
    if (y > 0.9 && w[1] > 0) { w[0] += w[1]; w[1] = 0; }
    if (w[4] > 0) { if (y < 1.5) w[0] += w[4]; else w[3] += w[4]; }
    if (y < 0.13 && w[1] > 0) { w[2] += w[1]; w[1] = 0; }
    let best = 0; for (let k = 1; k < 4; k++) if (w[k] > w[best]) best = k; out[i * 4 + best] = 1;
  }
  g.setAttribute('aCloth', new THREE.BufferAttribute(out, 4));
}
export interface Outfit { jacket: string; pants: string; shoe: string; hair: string; skin?: string }
export const PLAYER_OUTFIT: Outfit = { jacket: '#1a1040', pants: '#101a33', shoe: '#ff3fd0', hair: '#f0c26a' };

function measureSpeed(root: THREE.Object3D, clip: THREE.AnimationClip): number {
  const mx = new THREE.AnimationMixer(root); const act = mx.clipAction(clip); act.play(); let foot: THREE.Object3D | null = null;
  root.traverse((n: any) => { if (!foot && n.isBone && /^foot_l$/i.test(n.name)) foot = n; });
  if (!foot) { mx.stopAllAction(); return 0; }
  let zmin = 1e9, zmax = -1e9; const inv = new THREE.Matrix4(); const v = new THREE.Vector3();
  for (let i = 0; i < 40; i++) { mx.setTime((i / 40) * clip.duration); root.updateMatrixWorld(true); inv.copy(root.matrixWorld).invert(); v.setFromMatrixPosition((foot as THREE.Object3D).matrixWorld).applyMatrix4(inv); zmin = Math.min(zmin, v.z); zmax = Math.max(zmax, v.z); }
  mx.stopAllAction(); mx.uncacheRoot(root); mx.uncacheClip(clip);
  return (2 * (zmax - zmin) * 0.92 * root.scale.z) / clip.duration; // metres per second at timeScale 1 (two strides per cycle)
}

export interface RigAssets { body: THREE.Object3D; hair: THREE.Object3D; clips: THREE.AnimationClip[] }
export async function loadRig(loader: GLTFLoader, bodyBase = '/road/models/runner/', animUrl = '/world/models/runner-anims.glb'): Promise<RigAssets> {
  const [body, hair, anims] = await Promise.all([loader.loadAsync(`${bodyBase}body.gltf`), loader.loadAsync(`${bodyBase}hair.gltf`), loader.loadAsync(animUrl)]);
  return { body: body.scene, hair: hair.scene, clips: anims.animations };
}
/** a dressed, correctly bound copy of the rig (no animation state) */
export function dressRig(a: RigAssets, o: Outfit, height = 1.8): THREE.Object3D {
  const r = SkeletonUtils.clone(a.body) as THREE.Object3D; r.animations = a.clips;
  const byName: Record<string, THREE.Bone> = {}; r.traverse((n: any) => { if (n.isBone) byName[n.name] = n; });
  let host: THREE.Object3D | null = null;
  const U = { uJacket: { value: new THREE.Color(o.jacket) }, uPants: { value: new THREE.Color(o.pants) }, uShoe: { value: new THREE.Color(o.shoe) } };
  r.traverse((n: any) => {
    if (!n.isMesh) return; n.frustumCulled = false; n.castShadow = true; n.receiveShadow = true; host ??= n.parent;
    const m0 = n.material as THREE.MeshStandardMaterial; const m = m0.clone();
    if (/Superhero/.test(m0.name)) { outfitWeights(n); m.onBeforeCompile = (sh) => { Object.assign(sh.uniforms, U); OUTFIT_SHADER(sh); }; m.customProgramCacheKey = () => 'outfit'; if (o.skin) m.color.set(o.skin); }
    else if (/Eyes/.test(m0.name)) m.color.set('#4a7ec8');
    n.material = m;
  });
  // hair: rebind each hair SkinnedMesh to THIS body's bones by name (never add the hair file's own skeleton to the tree)
  a.hair.traverse((n: any) => {
    if (!n.isSkinnedMesh || !host) return; const hm = (n.material as THREE.MeshStandardMaterial).clone(); hm.color.set(o.hair); hm.alphaTest = 0.4; hm.transparent = false; hm.side = THREE.DoubleSide;
    const sm = new THREE.SkinnedMesh(n.geometry, hm); sm.frustumCulled = false; n.updateMatrix(); sm.matrix.copy(n.matrix); sm.matrix.decompose(sm.position, sm.quaternion, sm.scale); host.add(sm);
    sm.bind(new THREE.Skeleton(n.skeleton.bones.map((b: THREE.Bone) => byName[b.name] ?? b), n.skeleton.boneInverses.map((x: THREE.Matrix4) => x.clone())), n.bindMatrix.clone());
  });
  r.scale.multiplyScalar(height / 1.81);
  return r;
}

export function createCharacter(a: RigAssets, outfit: Outfit = PLAYER_OUTFIT): WorldCharacter {
  const root = dressRig(a, outfit); const mixer = new THREE.AnimationMixer(root);
  const clip = (n: string) => THREE.AnimationClip.findByName(a.clips, n);
  const mk = (n: string, loop = true) => { const c = clip(n); if (!c) return null; const x = mixer.clipAction(c); if (!loop) { x.setLoop(THREE.LoopOnce, 1); x.clampWhenFinished = true; } x.enabled = true; x.setEffectiveWeight(0); x.play(); return x; };
  const A = { idle: mk('Idle_Loop')!, walk: mk('Walk_Loop'), jog: mk('Jog_Fwd_Loop'), sprint: mk('Sprint_Loop'), jStart: mk('Jump_Start', false), jLoop: mk('Jump_Loop'), jLand: mk('Jump_Land', false), interact: mk('Interact', false), sit: mk('Driving_Loop') ?? mk('Sitting_Idle_Loop') };
  const natural: Record<string, number> = {}; for (const k of ['walk', 'jog', 'sprint'] as const) { const x = A[k]; if (x) natural[k] = measureSpeed(dressRigShadow(root), x.getClip()) || ({ walk: 1.4, jog: 3.6, sprint: 6.5 } as any)[k]; }
  const w: Record<string, number> = { idle: 1, walk: 0, jog: 0, sprint: 0, jStart: 0, jLoop: 0, jLand: 0, interact: 0, sit: 0 };
  const target: Record<string, number> = { ...w };
  let st: CharState = 'IDLE'; let pose: 'foot' | 'stand' | 'sit' = 'foot'; let airT = 0, landT = 0, scripted: 'ENTERING_VEHICLE' | 'EXITING_VEHICLE' | null = null; let lastSpeed = 0;
  const setT = (o: Partial<Record<string, number>>) => { for (const k in target) target[k] = 0; Object.assign(target, o); };

  // AYE-155: procedural swim rig. The animation library has no swim clips, so swimming / treading / diving poses are
  // applied straight to the bones after the mixer (which keeps playing Idle so nothing ever drops to the bind T-pose).
  // Bone axes (bind pose, dressed-root space: +Y up, +Z forward/face, +X character's left): every limb bone's child lies
  // along its local +Y, so a limb is posed by aiming that axis at a direction given in root space.
  type SwimMode = 'tread' | 'swim' | 'fast-swim' | 'dive' | 'climb';
  let swimMode: SwimMode | null = null; let swimW = 0; let swimT = 0; let swimSpd = 0;
  const SB: Record<string, THREE.Bone> = {};
  root.traverse((n: any) => { if (n.isBone) SB[n.name] = n; });
  const _sq1 = new THREE.Quaternion(), _sq2 = new THREE.Quaternion(), _sq3 = new THREE.Quaternion(), _sq4 = new THREE.Quaternion();
  const _sv1 = new THREE.Vector3(), _sv2 = new THREE.Vector3(), _sv3 = new THREE.Vector3();
  /** rotate bone so its local +Y axis points along dir (dressed-root space) */
  const aimBone = (bone: THREE.Bone | undefined, dx: number, dy: number, dz: number, w: number) => {
    if (!bone || !bone.parent) return;
    root.updateWorldMatrix(true, false);
    bone.parent.getWorldQuaternion(_sq1); root.getWorldQuaternion(_sq2);
    _sq1.premultiply(_sq2.invert()); // parent orientation expressed in root space
    _sv1.set(dx, dy, dz).normalize().applyQuaternion(_sq1.invert()); // wanted direction in parent space
    _sv2.set(0, 1, 0).applyQuaternion(bone.quaternion).normalize(); // current bone axis in parent space
    _sq3.setFromUnitVectors(_sv2, _sv1);
    _sq4.copy(_sq3).multiply(bone.quaternion);
    bone.quaternion.slerp(_sq4, w);
    bone.updateWorldMatrix(false, true);
  };
  const turnBone = (bone: THREE.Bone | undefined, ax: number, ay: number, az: number, ang: number, w: number) => {
    if (!bone || Math.abs(ang) < 1e-4) return;
    _sq3.setFromAxisAngle(_sv3.set(ax, ay, az).normalize(), ang * w);
    bone.quaternion.multiply(_sq3);
    bone.updateWorldMatrix(false, true);
  };
  const N = (x: number, y: number, z: number): [number, number, number] => { const l = Math.hypot(x, y, z) || 1; return [x / l, y / l, z / l]; };
  const applySwimPose = (dt: number) => {
    const want = swimMode ? 1 : 0;
    swimW += (want - swimW) * Math.min(1, dt * 7);
    if (swimW < 0.01 || !SB.pelvis) return;
    const w = swimW; const mode = swimMode ?? 'tread';
    const fast = mode === 'fast-swim';
    const moving = swimSpd > 0.35;
    const freq = mode === 'dive' ? 0.75 : fast ? 1.35 : 0.95;
    swimT += dt * (moving || mode === 'tread' ? 1 : 0.45);
    const ph = swimT * freq * Math.PI * 2;
    const L = SB; const side = { l: 1, r: -1 } as const;
    if (mode === 'tread' || mode === 'climb' || ((mode === 'swim' || mode === 'fast-swim') && !moving)) {
      for (const s of ['l', 'r'] as const) {
        const k = side[s]; const a = ph * 0.9 + (s === 'l' ? 0 : Math.PI);
        const ua = N(k * (0.78 + 0.18 * Math.sin(a)), -0.55 + 0.12 * Math.cos(a), 0.18 * Math.cos(a) + 0.12);
        aimBone(L['upperarm_' + s], ua[0], ua[1], ua[2], w);
        const fa = N(k * (0.55 + 0.35 * Math.sin(a + 0.8)), -0.35, 0.55 + 0.25 * Math.cos(a));
        aimBone(L['lowerarm_' + s], fa[0], fa[1], fa[2], w);
        aimBone(L['hand_' + s], fa[0], fa[1], fa[2], w * 0.8);
        const cyc = ph * 0.8 + (s === 'l' ? 0 : Math.PI);
        const th = N(k * 0.16, -0.72 + 0.22 * Math.sin(cyc), 0.62 + 0.25 * Math.cos(cyc));
        aimBone(L['thigh_' + s], th[0], th[1], th[2], w);
        const cf = N(k * 0.08, -0.85 - 0.1 * Math.cos(cyc), -0.35 + 0.3 * Math.sin(cyc));
        aimBone(L['calf_' + s], cf[0], cf[1], cf[2], w);
        aimBone(L['foot_' + s], 0, -0.55, 0.83, w * 0.8);
      }
      turnBone(L.spine_02, 1, 0, 0, 0.06 + 0.03 * Math.sin(ph), w);
      turnBone(L.neck_01, 1, 0, 0, -0.08, w);
      return;
    }
    const breast = mode === 'dive' || !fast;
    const u = (Math.sin(ph) + 1) / 2;
    const sweep = Math.sin(ph - Math.PI * 0.5) * 0.5 + 0.5;
    for (const s of ['l', 'r'] as const) {
      const k = side[s];
      if (breast) {
        const ua = N(k * (0.18 + 0.75 * u), 0.96 - 0.55 * u, -0.12 - 0.25 * u);
        aimBone(L['upperarm_' + s], ua[0], ua[1], ua[2], w);
        const fa = N(k * (0.10 + 0.55 * sweep - 0.35 * u), 0.98 - 1.25 * u, -0.05 - 0.2 * u);
        aimBone(L['lowerarm_' + s], fa[0], fa[1], fa[2], w);
        aimBone(L['hand_' + s], fa[0], fa[1], fa[2] - 0.1, w * 0.8);
        const kp = (Math.sin(ph + Math.PI * 0.35) + 1) / 2;
        const th = N(k * (0.12 + 0.42 * kp), -0.98 + 0.55 * kp, -0.05 - 0.55 * kp);
        aimBone(L['thigh_' + s], th[0], th[1], th[2], w);
        const cf = N(k * (0.05 + 0.35 * kp), -0.98 + 0.1 * kp, -0.1 + 0.45 * kp);
        aimBone(L['calf_' + s], cf[0], cf[1], cf[2], w);
        aimBone(L['foot_' + s], k * 0.25 * kp, -0.9, -0.35, w * 0.8);
      } else {
        const a = ph + (s === 'l' ? 0 : Math.PI);
        const ua = N(k * (0.22 + 0.28 * Math.max(0, Math.sin(a))), Math.cos(a), -Math.sin(a) * 0.85);
        aimBone(L['upperarm_' + s], ua[0], ua[1], ua[2], w);
        const b = a - 0.55;
        const fa = N(k * (0.12 + 0.2 * Math.max(0, Math.sin(b))), Math.cos(b), -Math.sin(b) * 0.9);
        aimBone(L['lowerarm_' + s], fa[0], fa[1], fa[2], w);
        aimBone(L['hand_' + s], fa[0], fa[1], fa[2], w * 0.8);
        const f = Math.sin(ph * 2.6 + (s === 'l' ? 0 : Math.PI));
        aimBone(L['thigh_' + s], k * 0.1, -0.97, f * 0.22, w);
        const f2 = Math.sin(ph * 2.6 + (s === 'l' ? 0 : Math.PI) - 0.7);
        aimBone(L['calf_' + s], k * 0.06, -0.97, f2 * 0.25, w);
        aimBone(L['foot_' + s], 0, -0.8, -0.6, w * 0.8);
      }
    }
    if (breast) {
      turnBone(L.neck_01, 1, 0, 0, mode === 'dive' ? -0.25 : -0.55 - 0.2 * u, w);
      turnBone(L.Head, 1, 0, 0, mode === 'dive' ? -0.1 : -0.25, w);
    } else {
      turnBone(L.spine_02, 0, 1, 0, 0.12 * Math.sin(ph), w);
      turnBone(L.neck_01, 1, 0, 0, -0.35, w);
      turnBone(L.neck_01, 0, 1, 0, 0.45 * Math.max(0, Math.sin(ph)), w);
    }
  };

  // t927u: the Quaternius rig faces +Z, the World's heading 0 faces -Z, so the model sits in a holder turned 180 degrees:
  // callers set holder yaw = heading and the character faces where it walks (on foot, entering/exiting, seated)
  const holder = new THREE.Group(); holder.name = 'character'; root.rotation.y = Math.PI;
  // t1219u: ground-contact audit — measure actual animated Idle_Loop sole height + OUTFIT_SHADER 2cm shoe-sole inflation
  // so shoes rest flush on groundAt on every surface (tarmac, concrete, sidewalks, interiors) with zero sinking
  const SHOE_INFLATE = 0.024;
  if (A.idle) { A.idle.setEffectiveWeight(1); mixer.update(0); }
  root.updateMatrixWorld(true);
  let soleMinY = Infinity;
  const invRoot = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const tmpV = new THREE.Vector3();
  root.traverse((n: any) => {
    if (n.isBone && /^(foot|toes|ball)_[lr]$/i.test(n.name)) {
      tmpV.setFromMatrixPosition(n.matrixWorld).applyMatrix4(invRoot);
      // Quaternius foot/toe bones sit ~0.075m above the shoe sole in scaled rig space
      const estSole = tmpV.y - 0.075;
      if (estSole < soleMinY) soleMinY = estSole;
    }
  });
  const cbb = new THREE.Box3().setFromObject(root);
  if (Number.isFinite(cbb.min.y)) soleMinY = Math.min(soleMinY, cbb.min.y);
  const footLift = Number.isFinite(soleMinY) ? Math.max(SHOE_INFLATE, -soleMinY + SHOE_INFLATE) : SHOE_INFLATE;
  root.position.y += footLift;
  holder.add(root);
  return {
    root: holder,
    setPose(p) { pose = p; },
    setSpeed(mps, sprint) { this.drive({ speed: mps, grounded: true, vy: 0, sprint }); },
    act(s) { scripted = s; if (s && A.interact) { A.interact.reset(); A.interact.setEffectiveTimeScale(1.25); A.interact.play(); } },
    drive(i) {
      lastSpeed = i.speed;
      if (scripted) { st = scripted; setT({ interact: 0.75, idle: 0.25 }); return st; }
      if (pose === 'sit') { st = 'DRIVING'; setT({ sit: 1 }); return st; }
      if (pose === 'stand') { st = 'IDLE'; setT({ idle: 1 }); return st; }
      swimSpd = Math.abs(i.speed);
      swimMode = i.water === 'tread' || i.water === 'swim' || i.water === 'fast-swim' || i.water === 'dive' || i.water === 'climb' ? i.water : null;
      if (i.water && i.water !== 'dry') {
        airT = 0;
        if (i.water === 'climb') { st = 'CLIMBING'; setT({ jog: 0.6, idle: 0.4 }); return st; }
        if (i.water === 'dive') { st = 'DIVING'; setT({ jog: Math.abs(i.speed) > 0.4 ? 0.85 : 0.35, idle: Math.abs(i.speed) > 0.4 ? 0.15 : 0.65 }); return st; }
        if (i.water === 'swim' || i.water === 'fast-swim') { st = 'SWIMMING'; setT({ sprint: i.water === 'fast-swim' && A.sprint ? 0.8 : 0, jog: i.water === 'fast-swim' && A.sprint ? 0.2 : 0.9, idle: 0.1 }); return st; }
        if (i.water === 'tread') { st = 'TREADING'; setT({ walk: A.walk ? 0.5 : 0, idle: A.walk ? 0.5 : 1 }); return st; }
        // Shallow wading (ankle / knee / waist)
        const s = Math.abs(i.speed);
        if (s < 0.15) { st = 'IDLE'; setT({ idle: 1 }); return st; }
        st = i.water === 'waist' ? 'WADING' : 'WALKING';
        setT(A.walk ? { walk: 0.85, jog: 0.15 } : { jog: 1 }); return st;
      }
      if (!i.grounded) {
        if (airT === 0 && i.vy > 0.5 && A.jStart) { A.jStart.reset().play(); }
        airT += 1 / 60;
        // t1179u coyote grace: only show FALLING when actually jumping or sustained airborne (>0.14s)
        if (i.vy <= 0.5 && airT < 0.14) {
          const s = Math.abs(i.speed);
          if (s < 0.15) { st = 'IDLE'; setT({ idle: 1 }); return st; }
          st = s < 2.0 ? 'WALKING' : 'RUNNING';
          setT(s < 2.0 && A.walk ? { walk: 1 } : { jog: 1 }); return st;
        }
        st = i.vy > 0 ? 'JUMPING' : 'FALLING';
        setT(st === 'JUMPING' && airT < 0.35 ? { jStart: 1 } : { jLoop: 1 }); return st;
      }
      if (airT > 0.2) { landT = 0.32; if (A.jLand) A.jLand.reset().play(); } airT = 0;
      const s = Math.abs(i.speed);
      if (landT > 0) { st = 'LANDING'; setT({ jLand: 0.7, idle: s < 0.3 ? 0.3 : 0, jog: s >= 0.3 ? 0.3 : 0 }); return st; }
      if (s < 0.15) { st = 'IDLE'; setT({ idle: 1 }); return st; }
      if (i.sprint && s > 5 && A.sprint) { st = 'SPRINTING'; const k = Math.min(1, (s - 5) / 1.5); setT({ sprint: k, jog: 1 - k }); return st; }
      if (s < 2.0 && A.walk) { st = 'WALKING'; const k = Math.min(1, s / 0.6); setT({ walk: k, idle: 1 - k }); return st; }
      st = 'RUNNING'; const k = A.walk ? Math.min(1, (s - 2.0) / 1.2) : 1; setT({ jog: k, walk: A.walk ? 1 - k : 0 }); return st;
    },
    state: () => st,
    update(dt) {
      if (landT > 0) landT = Math.max(0, landT - dt);
      const rate = 1 - Math.exp(-dt * 12);
      let sum = 0; for (const k in w) { w[k] += (target[k] - w[k]) * rate; if ((A as any)[k]) sum += w[k]; }
      if (sum < 1e-3) { w.idle = 1; sum = 1; } // never let every weight hit zero (that IS the T-pose)
      for (const k in w) { const x = (A as any)[k] as THREE.AnimationAction | null; if (!x) continue; x.setEffectiveWeight(w[k] / sum); }
      const s = Math.abs(lastSpeed);
      for (const k of ['walk', 'jog', 'sprint'] as const) { const x = A[k]; if (x && natural[k]) x.setEffectiveTimeScale(Math.max(0.5, Math.min(2.8, s / natural[k]))); } // t1057u: 2.8 covers jog at 9.2 m/s (~2.56× natural)
      mixer.update(dt);
      applySwimPose(dt);
      if (scripted && A.interact && !A.interact.isRunning()) { /* hold the last frame until the scene ends the state */ }
    },
    debug() { const b = root.getObjectByName('thigh_l') as THREE.Object3D | undefined; return { state: st, idle: +w.idle.toFixed(2), walk: +w.walk.toFixed(2), jog: +w.jog.toFixed(2), sprint: +w.sprint.toFixed(2), thighX: b ? +b.quaternion.x.toFixed(3) : NaN, natWalk: natural.walk ?? 0, natJog: natural.jog ?? 0 }; },
    dispose() { mixer.stopAllAction(); mixer.uncacheRoot(root); },
  };
}
/** measureSpeed needs a root it can pose without disturbing the live one: the live root is fine before the first update */
function dressRigShadow(r: THREE.Object3D) { return r; }

/**
 * t955u: a traffic driver: the dressed rig frozen in its seated Driving pose and baked to static geometry (no skinning
 * cost), in the CAR frame (x right, y up, z rear: the rig is turned 180 degrees), so traffic can instance it in every car.
 * `pelvis` = where the pelvis ends up (car frame), to put it on the seat.
 */
export function bakeSeated(a: RigAssets, o: Outfit): { parts: { geo: THREE.BufferGeometry; mat: THREE.Material }[]; pelvis: THREE.Vector3 } {
  return bakePose(a, o, ['Driving_Loop', 'Sitting_Idle_Loop'], 0.25, true);
}
/** t956u: the same dressed driver walking, baked to `frames` static poses in the rig's own frame (faces +Z, like the
 * pedestrian models), so a driver who hops out keeps his clothes when he joins the pedestrian system */
export function bakeWalk(a: RigAssets, o: Outfit, frames: number): { geo: THREE.BufferGeometry; mat: THREE.Material }[][] {
  const out: { geo: THREE.BufferGeometry; mat: THREE.Material }[][] = []; for (let f = 0; f < frames; f++) out.push(bakePose(a, o, ['Walk_Loop'], f / frames, false).parts); return out;
}
function bakePose(a: RigAssets, o: Outfit, clips: string[], frac: number, flipIt: boolean): { parts: { geo: THREE.BufferGeometry; mat: THREE.Material }[]; pelvis: THREE.Vector3 } {
  const root = dressRig(a, o); const mixer = new THREE.AnimationMixer(root);
  let c: THREE.AnimationClip | null = null; for (const n of clips) { c ??= THREE.AnimationClip.findByName(a.clips, n); }
  if (c) { mixer.clipAction(c).play(); mixer.setTime(c.duration * frac); }
  root.updateMatrixWorld(true);
  const flip = new THREE.Matrix4(); if (flipIt) flip.makeRotationY(Math.PI); const v = new THREE.Vector3(); const parts: { geo: THREE.BufferGeometry; mat: THREE.Material }[] = [];
  let pelvis: THREE.Vector3 | null = null; root.traverse((n) => { if (!pelvis && /hips|pelvis/i.test(n.name)) pelvis = n.getWorldPosition(new THREE.Vector3()).applyMatrix4(flip); });
  // Ground walking poses using the a0ede62 sole-offset fix (+2.4cm OUTFIT_SHADER sole inflation)
  let minY = Infinity;
  const rawMeshes: { src: THREE.BufferGeometry; out: Float32Array; mat: THREE.Material }[] = [];
  root.traverse((n: any) => {
    if (!n.isMesh) return; const src = n.geometry as THREE.BufferGeometry; const pos = src.attributes.position; const out = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) {
      if (n.isSkinnedMesh) n.getVertexPosition(i, v); else v.fromBufferAttribute(pos, i);
      v.applyMatrix4(n.matrixWorld).applyMatrix4(flip);
      out[i * 3] = v.x; out[i * 3 + 1] = v.y; out[i * 3 + 2] = v.z;
      if (!flipIt && v.y < minY) minY = v.y;
    }
    rawMeshes.push({ src, out, mat: n.material as THREE.Material });
  });
  const soleLift = !flipIt && Number.isFinite(minY) ? -minY + 0.024 : 0;
  for (const rm of rawMeshes) {
    if (soleLift !== 0) {
      for (let i = 1; i < rm.out.length; i += 3) rm.out[i] += soleLift;
    }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(rm.out, 3));
    for (const k of Object.keys(rm.src.attributes)) if (k !== 'position' && k !== 'normal' && k !== 'skinIndex' && k !== 'skinWeight') geo.setAttribute(k, rm.src.attributes[k]);
    if (rm.src.index) geo.setIndex(rm.src.index); geo.computeVertexNormals(); geo.computeBoundingSphere();
    parts.push({ geo, mat: rm.mat });
  }
  mixer.stopAllAction(); return { parts, pelvis: pelvis ?? new THREE.Vector3(0, 0.53, 0.31) };
}

/** Phase 2: Varied HD pedestrian outfits (skin, hair, jacket, pants, shoes) for instanced sidewalk crowds */
export const PEDESTRIAN_OUTFITS: Outfit[] = [
  { jacket: '#2563eb', pants: '#1e293b', shoe: '#f8fafc', hair: '#3b2416', skin: '#f1c29b' },
  { jacket: '#dc2626', pants: '#172554', shoe: '#111827', hair: '#1c1917', skin: '#c68652' },
  { jacket: '#0f766e', pants: '#334155', shoe: '#e2e8f0', hair: '#eab308', skin: '#f6d0b1' },
  { jacket: '#7c3aed', pants: '#18181b', shoe: '#f43f5e', hair: '#27272a', skin: '#8d5524' },
  { jacket: '#d97706', pants: '#1e3a5f', shoe: '#f1f5f9', hair: '#6b3e26', skin: '#e0ac69' },
  { jacket: '#374151', pants: '#111827', shoe: '#cbd5e1', hair: '#a16207', skin: '#f1c29b' },
  { jacket: '#be185d', pants: '#1f2937', shoe: '#ffffff', hair: '#18181b', skin: '#b97a4b' },
  { jacket: '#15803d', pants: '#3f3f46', shoe: '#fef3c7', hair: '#78350f', skin: '#d49b6a' },
];

export type NpcRole = 'guard' | 'police' | 'inmate' | 'dealer' | 'airport' | 'crew' | 'mechanic';

/** Phase 2: Role-specific HD outfits for stationed & patrolling world NPCs */
export const NPC_ROLE_OUTFITS: Record<NpcRole, Outfit[]> = {
  guard: [
    { jacket: '#3f4f2f', pants: '#2d3722', shoe: '#1a1a1a', hair: '#2b1d12', skin: '#e0ac69' },
    { jacket: '#465434', pants: '#2a331f', shoe: '#171717', hair: '#1c1917', skin: '#8d5524' },
    { jacket: '#3b492c', pants: '#26301d', shoe: '#1f1f1f', hair: '#6b4423', skin: '#f1c29b' },
  ],
  police: [
    { jacket: '#172554', pants: '#0f172a', shoe: '#111827', hair: '#292524', skin: '#e8b896' },
    { jacket: '#1e3a8a', pants: '#0f172a', shoe: '#111827', hair: '#18181b', skin: '#b97a4b' },
  ],
  inmate: [
    { jacket: '#ea580c', pants: '#c2410c', shoe: '#e2e8f0', hair: '#27272a', skin: '#d49b6a' },
  ],
  dealer: [
    { jacket: '#111827', pants: '#0f172a', shoe: '#1c1917', hair: '#3b2416', skin: '#f1c29b' },
  ],
  airport: [
    { jacket: '#1e3a8a', pants: '#1e293b', shoe: '#111827', hair: '#451a03', skin: '#e0ac69' },
    { jacket: '#991b1b', pants: '#1f2937', shoe: '#f8fafc', hair: '#1c1917', skin: '#c68652' },
    { jacket: '#0f766e', pants: '#1e293b', shoe: '#e2e8f0', hair: '#a16207', skin: '#f6d0b1' },
  ],
  crew: [
    { jacket: '#eab308', pants: '#1e293b', shoe: '#1c1917', hair: '#27272a', skin: '#b97a4b' },
  ],
  mechanic: [
    { jacket: '#1d4ed8', pants: '#1e3a5f', shoe: '#292524', hair: '#3b2416', skin: '#d49b6a' },
  ],
};

export interface AnimatedNpc {
  root: THREE.Group;
  update(dt: number, movingSpeed: number, distSq: number): void;
  dispose(): void;
}

/**
 * Phase 2: Lightweight HD rigged NPC (Quaternius base + OUTFIT_SHADER + Idle_Loop & Walk_Loop)
 * with a0ede62 sole-offset grounding, contact shadow decal, and distance-based animation throttling.
 */
export function createAnimatedNpc(a: RigAssets, outfit: Outfit, height = 1.78): AnimatedNpc {
  const rig = dressRig(a, outfit, height);
  const mixer = new THREE.AnimationMixer(rig);
  const idleClip = THREE.AnimationClip.findByName(a.clips, 'Idle_Loop');
  const walkClip = THREE.AnimationClip.findByName(a.clips, 'Walk_Loop');
  const idleAct = idleClip ? mixer.clipAction(idleClip) : null;
  const walkAct = walkClip ? mixer.clipAction(walkClip) : null;
  if (idleAct) { idleAct.enabled = true; idleAct.setEffectiveWeight(1); idleAct.play(); }
  if (walkAct) { walkAct.enabled = true; walkAct.setEffectiveWeight(0); walkAct.play(); }
  // Randomize start phase so neighboring NPCs never move in eerie lockstep
  mixer.update(Math.random() * 2.5);

  // Exact a0ede62 sole-offset grounding
  const SHOE_INFLATE = 0.024;
  rig.updateMatrixWorld(true);
  let soleMinY = Infinity;
  const invRoot = new THREE.Matrix4().copy(rig.matrixWorld).invert();
  const tmpV = new THREE.Vector3();
  rig.traverse((n: any) => {
    if (n.isBone && /^(foot|toes|ball)_[lr]$/i.test(n.name)) {
      tmpV.setFromMatrixPosition(n.matrixWorld).applyMatrix4(invRoot);
      const estSole = tmpV.y - 0.075;
      if (estSole < soleMinY) soleMinY = estSole;
    }
  });
  const cbb = new THREE.Box3().setFromObject(rig);
  if (Number.isFinite(cbb.min.y)) soleMinY = Math.min(soleMinY, cbb.min.y);
  const footLift = Number.isFinite(soleMinY) ? Math.max(SHOE_INFLATE, -soleMinY + SHOE_INFLATE) : SHOE_INFLATE;
  rig.position.y += footLift;

  const root = new THREE.Group();
  root.name = 'hd-npc';
  root.add(rig);

  // Soft baked contact shadow under every HD NPC (all tiers)
  const shGeo = new THREE.PlaneGeometry(0.95, 0.95);
  shGeo.rotateX(-Math.PI / 2);
  const shMat = createContactShadowMat(0.52, -5);
  const shMesh = new THREE.Mesh(shGeo, shMat);
  shMesh.position.y = 0.03;
  shMesh.renderOrder = 1;
  root.add(shMesh);

  let walkW = 0;
  let accumDt = 0;

  return {
    root,
    update(dt: number, movingSpeed: number, distSq: number) {
      // Distance LOD + animation throttling so mobile stays 30+ FPS
      if (distSq > 135 * 135) {
        root.visible = false;
        return;
      }
      root.visible = true;
      if (distSq > 85 * 85) return; // static pose at far distance
      accumDt += dt;
      if (distSq > 36 * 36 && accumDt < 0.08) return; // ~12 Hz mid-distance throttle
      const stepDt = accumDt;
      accumDt = 0;

      const wantWalk = movingSpeed > 0.12 ? 1 : 0;
      walkW += (wantWalk - walkW) * Math.min(1, stepDt * 8);
      if (idleAct) idleAct.setEffectiveWeight(1 - walkW);
      if (walkAct) {
        walkAct.setEffectiveWeight(walkW);
        if (wantWalk) walkAct.setEffectiveTimeScale(Math.max(0.6, Math.min(1.6, movingSpeed / 1.35)));
      }
      mixer.update(stepDt);
    },
    dispose() {
      mixer.stopAllAction();
      mixer.uncacheRoot(rig);
      shGeo.dispose();
      shMat.dispose();
    },
  };
}
