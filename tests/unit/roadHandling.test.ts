import { createBody, HANDLING } from '../../src/road/handling';

describe('ride handling feel (visual body dynamics)', () => {
  it('settles to rest at a steady speed and holds no offset', () => {
    const b = createBody(HANDLING.suv!); for (let i = 0; i < 600; i++) b.step(1 / 60, 30, 0, 0);
    expect(Math.abs(b.s.roll) + Math.abs(b.s.pitch) + Math.abs(b.s.slip)).toBeLessThan(1e-4);
  });
  it('squats under acceleration and rolls in a lane change, with bounded angles', () => {
    const b = createBody(HANDLING.muscle!); let maxP = 0, maxR = 0, maxS = 0;
    for (let i = 0; i < 120; i++) { b.step(1 / 60, 10 + i * 0.3, 0, 0); maxP = Math.max(maxP, b.s.pitch); }
    for (let i = 0; i < 60; i++) { b.step(1 / 60, 46, (i / 60) * 4, 0); maxR = Math.max(maxR, Math.abs(b.s.roll)); maxS = Math.max(maxS, Math.abs(b.s.slip)); }
    expect(maxP).toBeGreaterThan(0.005); expect(maxP).toBeLessThan(0.08);
    expect(maxR).toBeGreaterThan(0.005); expect(maxR).toBeLessThan(0.12); expect(maxS).toBeLessThan(0.2);
  });
  it('is frame-rate independent (30 vs 120 fps end within a small tolerance)', () => {
    const run = (fps: number) => { const b = createBody(HANDLING.sports!); for (let t = 0; t < 2; t += 1 / fps) b.step(1 / fps, 20 + t * 10, Math.sin(t * 3), 0.1); return b.s; };
    const a = run(30), c = run(120); expect(Math.abs(a.roll - c.roll)).toBeLessThan(0.01); expect(Math.abs(a.pitch - c.pitch)).toBeLessThan(0.01);
  });
});
