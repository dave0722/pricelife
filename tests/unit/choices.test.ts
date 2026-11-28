import { generateChoices, CHOICE_COUNT, choiceSeed, meetsCoverage } from '../../src/game/choices';
import { percentError, pointsForGuess } from '../../src/game/scoring';
import { ITEMS } from '../../src/game/items';
import { formatMoney } from '../../src/game/format';

const SEEDS = Array.from({ length: 60 }, (_, i) => `seed-${i}`);

describe('6-choice price options', () => {
  test('every catalog item x 60 seeds: 6 options, exact price once, no duplicates or look-alikes, some near / some mid / exactly one far', () => {
    for (const it of ITEMS) for (const seed of SEEDS) {
      const c = generateChoices(it.price, it.id + seed);
      expect(CHOICE_COUNT).toBe(6);
      expect(c.options).toHaveLength(6);
      expect(c.options[c.correctIndex]).toBe(it.price);
      expect(c.options.filter((o) => o === it.price)).toHaveLength(1);
      expect(new Set(c.options).size).toBe(6);
      expect(new Set(c.options.map((o) => formatMoney(o))).size).toBe(6);
      const ds = c.options.filter((o) => o !== it.price), offs = ds.map((o) => percentError(o, it.price));
      expect(meetsCoverage(it.price, ds)).toBe(true);
      expect(offs.filter((e) => e > 50)).toHaveLength(1); // one far
      expect(offs.some((e) => e <= 10)).toBe(true); // near
      expect(offs.some((e) => e > 10 && e <= 35)).toBe(true); // mid
      expect(offs.every((e) => e > 1.4 && (e <= 45 || e > 50))).toBe(true);
      for (const o of c.options) { expect(o).toBeGreaterThan(0); expect(o / it.price).toBeLessThan(2.6); expect(it.price / o).toBeLessThan(4); }
    }
  });

  test('picking each option scores with the existing bands: 100 for the exact price, one -25, a 60+ and a 20-40 option', () => {
    for (const it of ITEMS) {
      const c = generateChoices(it.price, choiceSeed({ mode: 'daily', date: '2026-11-20', startedAt: 0, index: 0 }, it.id));
      const pts = c.options.map((o) => pointsForGuess(o, it.price).raw).sort((a, b) => b - a);
      expect(pts[0]).toBe(100); expect(pts[1]).toBeLessThan(100); expect(pts[1]).toBeGreaterThanOrEqual(60);
      expect(pts.filter((p) => p === -25)).toHaveLength(1); expect(pts[5]).toBe(-25);
      expect(pts.some((p) => p === 20 || p === 40)).toBe(true);
    }
  });

  test('the emergency fallback is never needed for the shipped catalog', () => {
    for (const it of ITEMS) for (const seed of SEEDS) {
      const c = generateChoices(it.price, it.id + seed);
      const f = [1.04, 0.915, 1.17, 0.71, 1.9].map((k) => Math.round(it.price * k * 100) / 100);
      expect(c.options.filter((o) => o !== it.price).every((o) => f.includes(o))).toBe(false);
    }
  });

  test('deterministic per daily item (every player sees the same options that day), varied across days and practice', () => {
    const d = (date: string, id: string) => generateChoices(1599, choiceSeed({ mode: 'daily', date, startedAt: Math.random() * 1e12, index: 3 }, id));
    expect(d('2026-11-20', 'tv')).toEqual(d('2026-11-20', 'tv'));
    expect(new Set(SEEDS.map((s) => JSON.stringify(generateChoices(1599, s).options))).size).toBeGreaterThan(20);
    const p1 = choiceSeed({ mode: 'practice', date: '2026-11-20', startedAt: 1, index: 0 }, 'tv'), p2 = choiceSeed({ mode: 'practice', date: '2026-11-20', startedAt: 2, index: 0 }, 'tv');
    expect(p1).not.toBe(p2);
  });

  test('correct answer position is shuffled roughly uniformly over the 6 buttons', () => {
    const counts = Array(6).fill(0);
    for (const it of ITEMS) for (const seed of SEEDS.slice(0, 20)) counts[generateChoices(it.price, it.id + seed).correctIndex]++;
    for (const c of counts) expect(c / (ITEMS.length * 20)).toBeGreaterThan(0.12);
  });

  test('sometimes every distractor is on one side (the real price can be the cheapest or the dearest option)', () => {
    let low = 0, high = 0;
    for (const it of ITEMS) for (const seed of SEEDS.slice(0, 20)) {
      const o = generateChoices(it.price, it.id + seed).options;
      if (Math.min(...o) === it.price) low++; if (Math.max(...o) === it.price) high++;
    }
    expect(low).toBeGreaterThan(ITEMS.length * 20 * 0.08); expect(high).toBeGreaterThan(ITEMS.length * 20 * 0.08);
  });
  // rank uniformity and heuristic strategies: tests/unit/choices-tells.test.ts
});
