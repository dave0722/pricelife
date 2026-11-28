import { timerWarn, timerColor, TIMER_RED, TIMER_NORMAL, TIMER_PILL, TIMER_PILL_OLD, TIMER_WARN_SECS } from '../../src/ui/neon/timerLook';
import { QUESTION_MS } from '../../src/game/scoring';

describe('question timer look (David, Nov 20 2:19 PM)', () => {
  test('10 s per question (Nov 21 8:19 PM)', () => expect(QUESTION_MS).toBe(10000));
  test('red + urgent pulse in the last 3 s, normal above', () => {
    expect(TIMER_WARN_SECS).toBe(3);
    for (let s = 10; s >= 4; s--) { expect(timerWarn(s)).toBe(false); expect(timerColor(s)).toBe(TIMER_NORMAL); }
    for (let s = 3; s >= 0; s--) { expect(timerWarn(s)).toBe(true); expect(timerColor(s)).toBe(TIMER_RED); }
  });
  test('pill is 15-20% larger than before', () => {
    for (const k of ['minWidth', 'height', 'font'] as const) {
      const r = TIMER_PILL[k] / TIMER_PILL_OLD[k];
      expect(r).toBeGreaterThanOrEqual(1.15); expect(r).toBeLessThanOrEqual(1.2);
    }
  });
});
