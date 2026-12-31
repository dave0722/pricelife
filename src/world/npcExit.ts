/**
 * t956u / t957u: when the player takes a traffic car, its driver HOPS OUT and becomes a normal, friendly pedestrian.
 * A one-off full rig (same outfit as his baked seated self) plays: seated a beat -> the door interaction on the driver's
 * side while he steps out -> a calm walk round the back of the car to the kerb on the car's own side -> hand-off to the
 * pooled pedestrian system (baked walker in the same clothes), which walks him away along the sidewalk. No fleeing,
 * no aggression, nothing floating in the seat. One actor at a time (a newer carjack hands the older one off at once).
 */
import * as THREE from 'three';
import { createCharacter, type RigAssets, type Outfit, type WorldCharacter } from './character';
import type { TakenCar } from './traffic';

export interface ExitActor { tick(dt: number): boolean; finish(): void; phase(): string; pos(): { x: number; z: number; y: number } }
export function startExit(o: { rig: RigAssets; outfit: Outfit; car: TakenCar; seat: THREE.Vector3; pelvis: THREE.Vector3; parent: THREE.Object3D; ground: (x: number, z: number) => number;
  handoff: (back: number) => void }): ExitActor {
  const { car, seat } = o; const ch = Math.cos(car.heading), sh = Math.sin(car.heading);
  const W = (x: number, z: number): [number, number] => [car.x + x * ch + z * sh, car.z - x * sh + z * ch]; // car frame (x right, z rear) -> world
  const ch0 = createCharacter(o.rig, o.outfit); const c: WorldCharacter = ch0; o.parent.add(c.root);
  const door = W(-car.w / 2 - 0.95, seat.z); const rearL = W(-car.w / 2 - 0.95, car.len / 2 + 1.25);
  const kerbX = 4.5 + 2.5 * 0.45 - 1.7; const rearR = W(kerbX, car.len / 2 + 1.25);
  const path: [number, number][] = [door, rearL, rearR]; let seg = 1; let t = 0; let ph: 'seated' | 'out' | 'walk' | 'done' = 'walk'; let yaw = car.heading + Math.PI;
  const sp = W(seat.x - o.pelvis.x, seat.z - o.pelvis.z); const seatY = car.y + seat.y - o.pelvis.y; const P = c.root.position;
  c.setPose('foot'); P.set(door[0], o.ground(door[0], door[1]), door[1]); c.root.rotation.set(0, yaw, 0);
  const finish = () => { if (ph === 'done') return; ph = 'done'; o.parent.remove(c.root); c.dispose(); o.handoff(car.len / 2 + 1.1); };
  return {
    phase: () => ph, pos: () => ({ x: P.x, z: P.z, y: P.y }), finish,
    tick(dt) {
      if (ph === 'done') return false; t += dt;
      if (ph === 'seated') { c.drive({ speed: 0, grounded: true, vy: 0, sprint: false }); if (t > 0.35) { ph = 'out'; t = 0; c.setPose('foot'); c.act('EXITING_VEHICLE'); yaw = car.heading + Math.PI / 2; } }
      else if (ph === 'out') { const k = Math.min(1, t / 1.1); const e = k * k * (3 - 2 * k); P.x = sp[0] + (door[0] - sp[0]) * e; P.z = sp[1] + (door[1] - sp[1]) * e; P.y = seatY + (o.ground(P.x, P.z) - seatY) * e; c.drive({ speed: 0, grounded: true, vy: 0, sprint: false }); if (t > 1.25) { ph = 'walk'; t = 0; c.act(null); seg = 1; } }
      else {
        const [tx, tz] = path[seg]; const dx = tx - P.x, dz = tz - P.z; const d = Math.hypot(dx, dz); const v = 1.3;
        if (d < 0.15) { seg++; if (seg >= path.length) { finish(); return false; } }
        else { const st = Math.min(d, v * dt); P.x += (dx / d) * st; P.z += (dz / d) * st; P.y = o.ground(P.x, P.z); const want = Math.atan2(-dx, -dz); let dh = want - yaw; dh = Math.atan2(Math.sin(dh), Math.cos(dh)); yaw += dh * Math.min(1, dt * 8); }
        c.drive({ speed: v, grounded: true, vy: 0, sprint: false });
      }
      c.root.rotation.set(0, yaw, 0); c.update(dt); return true;
    },
  };
}
