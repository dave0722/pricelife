import { nyOffsetMinutes, nyDateKey, nyWeekKey, msUntilNextNyMidnight, addDays, daysBetween, formatCountdown } from '../../src/game/time';

const intlKey = (ms: number) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(ms));

describe('America/New_York day boundaries', () => {
  test('matches Intl tz database hourly across 2025-2030 (incl. DST switches)', () => {
    const start = Date.UTC(2025, 0, 1);
    const end = Date.UTC(2031, 0, 1);
    let mismatches = 0;
    for (let t = start; t < end; t += 3_600_000 / 2) if (nyDateKey(t) !== intlKey(t)) mismatches++;
    expect(mismatches).toBe(0);
  });
  test('specific instants', () => {
    expect(nyDateKey(Date.UTC(2026, 10, 19, 4, 59))).toBe('2026-11-18'); // 23:59 EST
    expect(nyDateKey(Date.UTC(2026, 10, 19, 5, 0))).toBe('2026-11-19'); // 00:00 EST
    expect(nyDateKey(Date.UTC(2026, 6, 4, 3, 59))).toBe('2026-07-03'); // 23:59 EDT
    expect(nyDateKey(Date.UTC(2026, 6, 4, 4, 0))).toBe('2026-07-04');
    expect(nyOffsetMinutes(Date.UTC(2026, 2, 8, 6, 59))).toBe(-300); // just before spring forward
    expect(nyOffsetMinutes(Date.UTC(2026, 2, 8, 7, 0))).toBe(-240);
    expect(nyOffsetMinutes(Date.UTC(2026, 10, 1, 5, 59))).toBe(-240); // just before fall back
    expect(nyOffsetMinutes(Date.UTC(2026, 10, 1, 6, 0))).toBe(-300);
  });
  test('countdown to midnight, normal and DST days', () => {
    expect(msUntilNextNyMidnight(Date.UTC(2026, 10, 19, 17, 0))).toBe(12 * 3_600_000); // 12:00 EST -> 12h
    // Day before spring-forward: 2026-03-08 is 23h long. At 00:00 EST Mar 8 -> next midnight in 23h
    expect(msUntilNextNyMidnight(Date.UTC(2026, 2, 8, 5, 0))).toBe(23 * 3_600_000);
    // Fall-back day 2026-11-01 is 25h long
    expect(msUntilNextNyMidnight(Date.UTC(2026, 10, 1, 4, 0))).toBe(25 * 3_600_000);
    for (let t = Date.UTC(2026, 0, 1); t < Date.UTC(2027, 0, 1); t += 7_777_777) {
      const ms = msUntilNextNyMidnight(t);
      expect(ms).toBeGreaterThan(0);
      expect(ms).toBeLessThanOrEqual(25 * 3_600_000);
      expect(nyDateKey(t + ms)).toBe(addDays(nyDateKey(t), 1));
      expect(nyDateKey(t + ms - 1)).toBe(nyDateKey(t));
    }
  });
  test('week starts Monday', () => {
    expect(nyWeekKey(Date.UTC(2026, 10, 19, 17))).toBe('2026-11-16'); // Thu -> Mon
    expect(nyWeekKey(Date.UTC(2026, 10, 23, 4, 59))).toBe('2026-11-16'); // Sun 23:59 EST
    expect(nyWeekKey(Date.UTC(2026, 10, 23, 5, 0))).toBe('2026-11-23'); // Mon 00:00
  });
  test('calendar arithmetic', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29');
    expect(daysBetween('2026-11-18', '2026-11-19')).toBe(1);
    expect(formatCountdown(3_600_000 * 5 + 60_000 * 7)).toBe('5h 07m');
  });
});
