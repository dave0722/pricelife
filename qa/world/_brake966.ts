// t966u: brake-light decision under realistic 60 fps (and 20 fps) speed traces
import { brakeStep, newBrakeState } from '../../src/world/brakeLogic';
type Case = { name: string; expect: boolean; run: (t: number) => { thr: number; a: number; noise?: number } };
const cases: Case[] = [
  { name: 'cruise full throttle 5 m/s (speed capped)', expect: false, run: () => ({ thr: 1, a: 0 }) },
  { name: 'cruise half throttle', expect: false, run: () => ({ thr: 0.5, a: 0 }) },
  { name: 'joystick wobble -0.3 while moving (inside deadzone)', expect: false, run: () => ({ thr: -0.3, a: -1.2 }) },
  { name: 'sideways steer with slight back -0.2', expect: false, run: () => ({ thr: -0.2, a: -1 }) },
  { name: 'coast (stick released), rolling drag', expect: false, run: () => ({ thr: 0, a: -1.0 }) },
  { name: 'coast uphill 15% grade', expect: false, run: () => ({ thr: 0, a: -1.0 - 9.8 * 0.149 }) },
  { name: 'throttle uphill 20% (losing speed)', expect: false, run: () => ({ thr: 1, a: -1.6 }) },
  { name: 'cruise over bumpy terrain (speed reading noise 0.25 m/s)', expect: false, run: () => ({ thr: 0.6, a: 0, noise: 0.25 }) },
  { name: 'PULL BACK full (brake 8 m/s2)', expect: true, run: () => ({ thr: -1, a: -8 }) },
  { name: 'PULL BACK half', expect: true, run: () => ({ thr: -0.5, a: -4 }) },
  { name: 'hit a wall, no throttle (-12 m/s2)', expect: true, run: () => ({ thr: 0, a: -12 }) },
];
let fail = 0;
for (const fps of [60, 20]) for (const c of cases) { const st = newBrakeState(); const dt = 1 / fps; let v = 5; let lit = 0, n = 0; let seed = 1; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5) * 2;
  st.lastV = v; for (let t = 0; t < 0.5; t += dt) { const r = c.run(t); v = Math.max(0.9, v + r.a * dt); const vr = v + (r.noise ? rnd() * r.noise : 0); if (brakeStep(st, r.thr, vr, dt, true)) lit++; n++; }
  const got = lit > n * 0.3; const ok = got === c.expect; if (!ok) fail++; console.log(`${ok ? 'PASS' : 'FAIL'} ${fps}fps ${c.name}: lit ${lit}/${n}`); }
console.log(fail ? `${fail} FAILED` : 'ALL PASS'); process.exit(fail ? 1 : 0);
