import { fitItemNameFont, wrappedLineCount } from '../../src/ui/itemNameFit';

const LONG = "Marilyn's 'Happy Birthday' Dress";

describe('itemNameFit', () => {
  test('greedy wrap counts lines', () => {
    expect(wrappedLineCount('Real Castle', 20)).toBe(1);
    expect(wrappedLineCount('Record Tuna', 8)).toBe(2);
    expect(wrappedLineCount('Record License Plate', 10)).toBe(3);
    expect(wrappedLineCount(LONG, 13)).toBeGreaterThan(2);
  });

  test('short names keep the base size', () => {
    const fit = fitItemNameFont('Real Castle', { width: 98, base: 12, maxLines: 3 });
    expect(fit.fontSize).toBe(12);
    expect(fit.lines).toBe(1);
  });

  test('the longest pool name fits in 3 lines at tray width 390 and 360', () => {
    const wide = fitItemNameFont(LONG, { width: 98, base: 12, maxLines: 3, min: 8 });
    expect(wide.lines).toBeLessThanOrEqual(3);
    expect(wide.fontSize).toBeGreaterThanOrEqual(8);
    expect(wide.fontSize).toBeLessThan(12);

    const narrow = fitItemNameFont(LONG, { width: 88, base: 10.5, maxLines: 3, min: 8 });
    expect(narrow.lines).toBeLessThanOrEqual(3);
    expect(narrow.fontSize).toBeGreaterThanOrEqual(8);
    expect(narrow.fontSize).toBeLessThanOrEqual(10.5);
  });

  test('a very long token shrinks until it wraps within maxLines', () => {
    const fit = fitItemNameFont('SupercalifragilisticexpialidociousName', { width: 80, base: 12, maxLines: 3, min: 7, charRatio: 0.6 });
    expect(fit.lines).toBeLessThanOrEqual(3);
    expect(fit.fontSize).toBeLessThan(12);
    expect(fit.fontSize).toBeGreaterThanOrEqual(7);
  });
});
