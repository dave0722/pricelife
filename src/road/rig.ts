/**
 * Rider IK on the UBC (UE-mannequin) rig: hands on the grips / rim / stick, feet on the pedals / pegs / deck, a board push.
 * Runs after the clip each frame (the clip gives the torso and head; IK places the limbs). See ik.ts for the math.
 */
import * as THREE from 'three';
import { solveTwoBone, pushFoot, Vec } from './ik';

export type Target =
  | { kind: 'anchor'; o: THREE.Object3D; off?: THREE.Vector3 } // a point that moves with a vehicle part (grip, pedal, wheel rim)
  | { kind: 'fixed'; p: THREE.Vector3 } // ride (tilt) space
  | { kind: 'push'; deck: THREE.Vector3; side: number; period: number; rest: number }; // board push foot (ride space)
export type Limb = { u: THREE.Object3D; l: THREE.Object3D; e: THREE.Object3D; t: Target; pole: THREE.Vector3; err: number; flat?: { dir: THREE.Vector3; q: THREE.Quaternion; toe: THREE.Vector3 } };

const V = () => new THREE.Vector3();
const a = V(), b = V(), c = V(), tgt = V(), pole = V(), q = new THREE.Quaternion(), pq = new THREE.Quaternion(), d0 = V(), d1 = V();
const toVec = (v: THREE.Vector3): Vec => [v.x, v.y, v.z];

/** rotate bone so its child moves from world `from` to world `to` (both relative to the bone's world origin) */
function aim(bone: THREE.Object3D, origin: THREE.Vector3, from: THREE.Vector3, to: THREE.Vector3) {
  d0.subVectors(from, origin).normalize(); d1.subVectors(to, origin).normalize();
  if (d0.lengthSq() < 1e-8 || d1.lengthSq() < 1e-8) return;
  q.setFromUnitVectors(d0, d1); bone.parent!.getWorldQuaternion(pq);
  // local' = parent^-1 * q * parent * local
  bone.quaternion.premultiply(pq.clone().invert().multiply(q).multiply(pq)); bone.updateMatrixWorld(true);
}

export function makeRig(rider: THREE.Object3D, space: THREE.Object3D) {
  const bone = (n: string) => rider.getObjectByName(n)!;
  const limbs: Limb[] = [];
  /** +1 if the bone sits on the rider's +x side (rider space) */
  const sideOf = (n: string) => { rider.updateMatrixWorld(true); return rider.worldToLocal(bone(n).getWorldPosition(V())).x >= 0 ? 1 : -1; };
  /** flat: for a foot, the toe direction in ride space: the foot is turned so its sole lies flat (David 10:33 PM) */
  const add = (side: 'l' | 'r', arm: boolean, t: Target, poleRider: THREE.Vector3, flat?: THREE.Vector3) => {
    const [u, l, e] = arm ? [`upperarm_${side}`, `lowerarm_${side}`, `hand_${side}`] : [`thigh_${side}`, `calf_${side}`, `foot_${side}`];
    if (!rider.getObjectByName(u)) return;
    const sx = sideOf(u); const L: Limb = { u: bone(u), l: bone(l), e: bone(e), t, pole: poleRider.clone().setX(poleRider.x * sx), err: 0 };
    const ball = !arm && flat ? rider.getObjectByName(`ball_${side}`) : null;
    if (ball && flat) { // the clip's standing foot (flat on the ground, rider upright) in ride space: the shape a flat sole has
      rider.updateMatrixWorld(true); space.updateMatrixWorld(true); const qs = space.getWorldQuaternion(new THREE.Quaternion()).invert();
      const q0 = qs.clone().multiply(L.e.getWorldQuaternion(new THREE.Quaternion()));
      const toe = space.worldToLocal(ball.getWorldPosition(V())).sub(space.worldToLocal(L.e.getWorldPosition(V()))).setY(0).normalize();
      L.flat = { dir: flat.clone().setY(0).normalize(), q: q0, toe }; }
    limbs.push(L);
  };
  /** of two candidate targets, which one is on the side of bone `n` (rider space x) */
  const pick = <T>(n: string, A: T, B: T, worldOf: (x: T) => THREE.Vector3): [T, T] => { const s = sideOf(n); const ax = rider.worldToLocal(worldOf(A).clone()).x - rider.worldToLocal(worldOf(B).clone()).x; return (ax >= 0 ? 1 : -1) === s ? [A, B] : [B, A]; };
  let time = 0;
  /** forward lean (rad) spread over the spine, so the hands can reach bars that the clip's upright torso cannot */
  let lean = 0; const spine = ['pelvis', 'spine_01', 'spine_02', 'spine_03'].map((n) => rider.getObjectByName(n)).filter(Boolean) as THREE.Object3D[];
  const axis = V();
  // the neck and head turn back by the same lean so the face stays level, eyes down the road (David, Nov 26 12:45 AM: "less hunched, looking forward")
  const neck = ['neck_01', 'Head'].map((n) => rider.getObjectByName(n)).filter(Boolean) as THREE.Object3D[];
  const turn = (sb: THREE.Object3D, ang: number) => { axis.set(1, 0, 0).applyQuaternion(rider.getWorldQuaternion(pq)); q.setFromAxisAngle(axis, ang); sb.parent!.getWorldQuaternion(pq); sb.quaternion.premultiply(pq.clone().invert().multiply(q).multiply(pq)); sb.updateMatrixWorld(true); };
  // shoulders roll forward (clavicles about the rider's up axis) once the capped lean alone cannot reach the bars
  const clav = ['clavicle_l', 'clavicle_r'].map((n) => rider.getObjectByName(n)).filter(Boolean) as THREE.Object3D[]; let reachK = 0;
  const clavSide = clav.map((cb) => { rider.updateMatrixWorld(true); return rider.worldToLocal(cb.getWorldPosition(V())).x >= 0 ? 1 : -1; });
  function protract(k: number) {
    if (!k) return;
    clav.forEach((cb, i) => { axis.set(0, 1, 0).applyQuaternion(rider.getWorldQuaternion(pq)); q.setFromAxisAngle(axis, -k * clavSide[i]); cb.parent!.getWorldQuaternion(pq); cb.quaternion.premultiply(pq.clone().invert().multiply(q).multiply(pq)); cb.updateMatrixWorld(true); });
  }
  function applyLean(k: number) {
    protract(reachK);
    if (!k || !spine.length) return;
    for (const sb of spine) turn(sb, k / spine.length);
    const back = -k * ((globalThis as any).__rigHeadLevel ?? 1); neck.forEach((nb, i) => turn(nb, back * (neck.length > 1 ? (i ? 0.45 : 0.55) : 1)));
  }
  const targetOf = (L: Limb, out: THREE.Vector3) => {
    const t = L.t;
    if (t.kind === 'anchor') { t.o.getWorldPosition(out); if (t.off) out.add(t.off.clone().applyQuaternion(space.getWorldQuaternion(pq))); }
    else if (t.kind === 'fixed') space.localToWorld(out.copy(t.p));
    else space.localToWorld(out.copy(t.deck));
    return out;
  };
  /** how far (m, world) the worst arm falls short of its target with the current pose */
  function armShort() {
    let worst = -1e9; rider.updateMatrixWorld(true);
    for (const L of limbs) { if (!/hand/.test(L.e.name)) continue; L.u.getWorldPosition(a); L.l.getWorldPosition(b); L.e.getWorldPosition(c);
      const reach = a.distanceTo(b) + b.distanceTo(c); worst = Math.max(worst, a.distanceTo(targetOf(L, tgt)) - reach * 0.96); }
    return worst;
  }
  /** pick the smallest forward lean that lets the hands reach (call once, with the clip pose applied) */
  function fitLean(max = 0.9, maxReach = 0) {
    const bs = [...spine, ...neck, ...clav]; const saved = bs.map((sb) => sb.quaternion.clone()); lean = 0; reachK = 0;
    const reset = () => { bs.forEach((sb, i) => sb.quaternion.copy(saved[i])); rider.updateMatrixWorld(true); };
    for (let k = 0; k <= max + 1e-6; k += 0.05) { reset(); applyLean(k); lean = k; if (armShort() <= 0) break; }
    for (let r = 0.05; armShort() > 0 && r <= maxReach + 1e-6; r += 0.05) { reset(); reachK = r; applyLean(lean); }
    reset(); return lean;
  }
  const base = new Map<THREE.Object3D, THREE.Quaternion>();
  const snapshot = () => { base.clear(); for (const o of [...spine, ...neck, ...clav, ...limbs.flatMap((l) => (l.flat ? [l.u, l.l, l.e] : [l.u, l.l]))]) base.set(o, o.quaternion.clone()); };
  function solve(dt: number, moving: boolean, rate = 1) {
    if (!base.size) snapshot();
    time += moving ? dt * rate : 0; // rate: the board push cadence speeds up with Power (road.ts animRate)
    // bones the clip does not key would keep last frame's IK / lean and drift: start every frame from the setup pose
    for (const [o, q0] of base) o.quaternion.copy(q0);
    rider.updateMatrixWorld(true); space.updateMatrixWorld(true); applyLean(lean);
    for (const L of limbs) {
      const t = L.t;
      if (t.kind === 'anchor') { t.o.getWorldPosition(tgt); if (t.off) tgt.add(t.off.clone().applyQuaternion(space.getWorldQuaternion(pq))); }
      else if (t.kind === 'fixed') space.localToWorld(tgt.copy(t.p));
      else {
        const cyc = time / t.period, ph = cyc % (1 + t.rest); const deck = toVec(t.deck);
        const p = moving && ph < 1 ? pushFoot(ph, deck, t.side).pos : deck; space.localToWorld(tgt.set(p[0], p[1], p[2]));
      }
      L.u.getWorldPosition(a); L.l.getWorldPosition(b); L.e.getWorldPosition(c);
      pole.copy(L.pole).applyQuaternion(rider.getWorldQuaternion(pq)).add(a);
      const r = solveTwoBone(toVec(a), toVec(b), toVec(c), toVec(tgt), toVec(pole));
      const J = V().fromArray(r.joint), E = V().fromArray(r.end);
      aim(L.u, a, b, J); L.l.getWorldPosition(b); L.e.getWorldPosition(c); aim(L.l, b, c, E);
      L.e.getWorldPosition(c); L.err = c.distanceTo(tgt) / (space.getWorldScale(V()).y || 1);
      if (L.flat) { // sole flush with the deck: the standing foot, turned about the deck's up axis to point along `dir`
        const F = L.flat; const yaw = Math.atan2(F.toe.z * F.dir.x - F.toe.x * F.dir.z, F.toe.x * F.dir.x + F.toe.z * F.dir.z);
        const want = space.getWorldQuaternion(new THREE.Quaternion()).multiply(new THREE.Quaternion().setFromAxisAngle(V().set(0, 1, 0), yaw)).multiply(F.q);
        L.e.parent!.getWorldQuaternion(pq); L.e.quaternion.copy(pq.invert().multiply(want)); L.e.updateMatrixWorld(true);
      }
    }
  }
  const probe = () => { rider.updateMatrixWorld(true); const P = (o: THREE.Object3D) => space.worldToLocal(o.getWorldPosition(V())).toArray().map((x) => +x.toFixed(2));
    return { lean, head: P(rider.getObjectByName('Head')!), pelvis: P(rider.getObjectByName('pelvis')!), sh: limbs.filter((l) => /hand/.test(l.e.name)).map((l) => P(l.u)), tg: limbs.map((l) => space.worldToLocal(targetOf(l, V())).toArray().map((x) => +x.toFixed(2))) }; };
  return { limbs, add, pick, solve, fitLean, armShort, probe, setLean: (k: number) => { lean = k; }, lean: () => lean, reach: () => reachK, err: () => Math.max(0, ...limbs.map((l) => l.err)) };
}
export type Rig = ReturnType<typeof makeRig>;

/** grip points on a bar-like part: the two lateral ends of its top band (part-local), as anchors parented to the part */
export function gripAnchors(part: THREE.Object3D, space: THREE.Object3D, band = 0.1, inset = 0.035): THREE.Object3D[] {
  part.updateMatrixWorld(true); const inv = part.matrixWorld.clone().invert(); const pts: THREE.Vector3[] = [];
  part.traverse((n: any) => { if (!n.isMesh) return; const pos = n.geometry.attributes.position; const m = inv.clone().multiply(n.matrixWorld);
    const step = Math.max(1, Math.floor(pos.count / 4000)); for (let i = 0; i < pos.count; i += step) pts.push(V().fromBufferAttribute(pos, i).applyMatrix4(m)); });
  if (!pts.length) return [];
  // work in ride space for "up" and "lateral", then go back to part space
  const sp = pts.map((p) => space.worldToLocal(p.clone().applyMatrix4(part.matrixWorld)));
  const maxY = Math.max(...sp.map((p) => p.y)), minY = Math.min(...sp.map((p) => p.y)); const top = sp.filter((p) => p.y > maxY - Math.max(0.04, (maxY - minY) * band));
  const minX = Math.min(...top.map((p) => p.x)), maxX = Math.max(...top.map((p) => p.x));
  const end = (lo: boolean) => { const s = top.filter((p) => (lo ? p.x < minX + 0.05 : p.x > maxX - 0.05)); const m = s.reduce((acc, p) => acc.add(p), V()).multiplyScalar(1 / s.length); m.x += lo ? inset : -inset; return m; };
  return [end(true), end(false)].map((p) => { const o = new THREE.Object3D(); o.position.copy(part.worldToLocal(space.localToWorld(p))); part.add(o); return o; });
}

/** two rim points on a steering wheel (left / right of centre, a little above), parented to the wheel so they turn with it */
export function rimAnchors(wheel: THREE.Object3D, space: THREE.Object3D): THREE.Object3D[] {
  wheel.updateMatrixWorld(true); const bb = new THREE.Box3().setFromObject(wheel); const ctr = space.worldToLocal(bb.getCenter(V())); const sz = bb.getSize(V());
  const r = Math.max(0.12, Math.min(0.22, Math.max(sz.x, sz.y) / 2)) * 0.9;
  return [-1, 1].map((s) => { const p = ctr.clone().add(V().set(s * r * 0.96, r * 0.25, -0.01)); const o = new THREE.Object3D(); o.position.copy(wheel.worldToLocal(space.localToWorld(p))); wheel.add(o); return o; });
}
