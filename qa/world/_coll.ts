import { collide, newCar } from '../../src/world/physics';
const box = { kind: 'box' as const, minX: 1.9 - 1.06, maxX: 1.9 + 1.06, minZ: -20, maxZ: -14.6, id: 'parked' }; // parked minivan (2.02 wide + 5 cm pad) in the next lane
for (const [lab, x0, h] of [['squeeze 2 cm gap', -0.0, 0], ['angled 3 deg into it', -0.2, -0.05], ['alongside, steering 3deg in', -0.05, -0.05]] as const) {
  const s = newCar(x0, lab.startsWith('alongside') ? -15 : 0, h); s.speed = 8; let hits = 0; const dt = 1 / 60;
  for (let i = 0; i < 240; i++) { if (lab.startsWith('alongside')) s.heading = -0.05; s.x += -Math.sin(s.heading) * s.speed * dt; s.z += -Math.cos(s.heading) * s.speed * dt; if (collide(s, 0.9, [box], false, { hw: 0.82, hl: 2.25 })) hits++; }
  console.log(lab.padEnd(24), 'z', s.z.toFixed(1), 'x', s.x.toFixed(2), 'speed', s.speed.toFixed(2), 'contact steps', hits);
}
