import { fortuneBefore, easeOutCubic, wealthAt, wealthBarView } from '../../src/game/wealthBar';
import { TIERS } from '../../src/game/tiers';

describe('wealth bar math', () => {
  test('fortuneBefore subtracts already-applied cash and never goes below 0', () => {
    expect(fortuneBefore(57_225, 12_400)).toBe(44_825);
    expect(fortuneBefore(100, 400)).toBe(0);
    expect(fortuneBefore(0, 0)).toBe(0);
  });

  test('ease-out cubic starts at 0, ends at 1, and is front-loaded late', () => {
    expect(easeOutCubic(0)).toBe(0);
    expect(easeOutCubic(1)).toBe(1);
    expect(easeOutCubic(0.5)).toBeGreaterThan(0.5);
    expect(easeOutCubic(-1)).toBe(0);
    expect(easeOutCubic(2)).toBe(1);
  });

  test('wealthAt interpolates with the same easing', () => {
    expect(wealthAt(1000, 2000, 0)).toBe(1000);
    expect(wealthAt(1000, 2000, 1)).toBe(2000);
    expect(wealthAt(1000, 2000, 0.5)).toBe(1000 + 1000 * easeOutCubic(0.5));
  });

  test('labels are the current tier on the left and the next on the right', () => {
    const starter = TIERS.find((t) => t.id === 'starter')!;
    const mid = starter.threshold + 1000;
    const v = wealthBarView(mid);
    expect(v.tier).toBe('Starter');
    expect(v.next).toBe('Getting By');
    expect(v.progress).toBeGreaterThan(0);
    expect(v.progress).toBeLessThan(1);
  });

  test('crossing a tier fills to the end, then switches labels and restarts the fill', () => {
    const gettingBy = TIERS.find((t) => t.id === 'gettingby')!;
    const before = wealthBarView(gettingBy.threshold - 1);
    expect(before.tier).toBe('Starter');
    expect(before.next).toBe('Getting By');
    expect(before.progress).toBeGreaterThan(0.9);

    const at = wealthBarView(gettingBy.threshold);
    expect(at.tier).toBe('Getting By');
    expect(at.next).toBe('Comfortable');
    expect(at.progress).toBe(0);

    const after = wealthBarView(gettingBy.threshold + 50_000);
    expect(after.tier).toBe('Getting By');
    expect(after.progress).toBeGreaterThan(0);
    expect(after.progress).toBeLessThan(1);
  });

  test('the last tier is full and has no next label', () => {
    const last = TIERS[TIERS.length - 1];
    const v = wealthBarView(last.threshold + 1);
    expect(v.tier).toBe(last.name);
    expect(v.next).toBeNull();
    expect(v.progress).toBe(1);
  });
});
