import { CROSS_MS, CROSSER_SIZE, FAST_CROSS_SCALE, FIRST_MS, GAP_MS, nextDelay, nextKind, pickLane, planPass, readAmbientFlag, seeded, CrosserKind } from '../../src/ui/ambient/schedule';

describe('home sky traffic scheduler', () => {
  test('gaps between passes are random within 15–45 s (first pass sooner)', () => {
    const r = seeded(1);
    const gaps = Array.from({ length: 400 }, () => nextDelay(r, false));
    expect(Math.min(...gaps)).toBeGreaterThanOrEqual(GAP_MS[0]);
    expect(Math.max(...gaps)).toBeLessThanOrEqual(GAP_MS[1]);
    expect(new Set(gaps).size).toBeGreaterThan(300);
    const firsts = Array.from({ length: 100 }, () => nextDelay(r, true));
    expect(Math.min(...firsts)).toBeGreaterThanOrEqual(FIRST_MS[0]);
    expect(Math.max(...firsts)).toBeLessThanOrEqual(FIRST_MS[1]);
  });

  test('debug fast mode comes within a few seconds', () => {
    const r = seeded(2);
    for (let i = 0; i < 50; i++) expect(nextDelay(r, i === 0, true)).toBeLessThanOrEqual(2500);
  });

  test('mixes plane and helicopter, never three of a kind in a row', () => {
    const r = seeded(3);
    const h: CrosserKind[] = [];
    for (let i = 0; i < 500; i++) h.push(nextKind(r, h));
    expect(h.filter((k) => k === 'plane').length).toBeGreaterThan(150);
    expect(h.filter((k) => k === 'heli').length).toBeGreaterThan(150);
    for (let i = 2; i < h.length; i++) expect(h[i] === h[i - 1] && h[i] === h[i - 2]).toBe(false);
    expect(nextKind(r, ['plane', 'heli'], 'heli')).toBe('heli');
  });

  test('random direction, speed and drift per pass', () => {
    const r = seeded(4);
    const ps = Array.from({ length: 200 }, (_, i) => planPass(r, i % 2 ? 'plane' : 'heli', 100));
    expect(ps.some((p) => p.fromLeft)).toBe(true);
    expect(ps.some((p) => !p.fromLeft)).toBe(true);
    for (const p of ps) {
      expect(p.ms).toBeGreaterThanOrEqual(CROSS_MS[p.kind][0]);
      expect(p.ms).toBeLessThanOrEqual(CROSS_MS[p.kind][1]);
      if (p.kind === 'plane') expect(p.drift).toBeLessThan(0);
    }
    const fast = planPass(seeded(5), 'plane', 0, true);
    expect(fast.ms).toBeLessThanOrEqual(CROSS_MS.plane[1] * FAST_CROSS_SCALE);
  });

  test('lane prefers the sky above the city, stays on screen, and never crosses the character', () => {
    const r = seeded(6);
    const h = CROSSER_SIZE.plane.h;
    for (let i = 0; i < 200; i++) {
      const y = pickLane(r, { sky: { top: 100, bottom: 160 }, fallback: { top: 300, bottom: 360 }, visible: { top: 0, bottom: 800 }, avoid: [], h })!;
      expect(y).toBeGreaterThanOrEqual(100);
      expect(y + h).toBeLessThanOrEqual(160);
    }
    // sky scrolled off screen -> strip under the header
    const y2 = pickLane(r, { sky: { top: -200, bottom: -140 }, fallback: { top: 300, bottom: 360 }, visible: { top: 120, bottom: 600 }, avoid: [], h })!;
    expect(y2).toBeGreaterThanOrEqual(300);
    expect(y2 + h).toBeLessThanOrEqual(360);
    // character sits in the sky band: lanes overlapping it (+margin) are rejected
    const avoid = [{ top: 110, bottom: 150 }];
    for (let i = 0; i < 100; i++) {
      const y = pickLane(r, { sky: { top: 100, bottom: 160 }, fallback: { top: 300, bottom: 400 }, visible: { top: 0, bottom: 800 }, avoid, h })!;
      expect(y + h + 14 <= 110 || y - 14 >= 150).toBe(true);
    }
    // nowhere free -> skip this pass
    expect(pickLane(r, { sky: { top: 100, bottom: 160 }, fallback: { top: 100, bottom: 160 }, visible: { top: 0, bottom: 800 }, avoid: [{ top: 0, bottom: 800 }], h })).toBeNull();
  });

  test('debug flag parsing', () => {
    expect(readAmbientFlag('?ambient=fast', null)).toEqual({ fast: true, force: null });
    expect(readAmbientFlag('?x=1&ambient=heli', null)).toEqual({ fast: true, force: 'heli' });
    expect(readAmbientFlag('', 'plane')).toEqual({ fast: true, force: 'plane' });
    expect(readAmbientFlag('', null)).toEqual({ fast: false, force: null });
  });
});
