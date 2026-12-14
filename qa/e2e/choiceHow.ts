import { formatMoney } from '../../src/game/format';
import { pointsForGuess } from '../../src/game/scoring';

/** Which of the 6 options to tap, by the points it scores: true = exact (+100), 'p80' = 1-5% off, 'near' = 5-10% (+60),
 *  'p40' = 10-20% (+40), 'close' = 20-35% (+20), false = the >50%-off option (-25). */
export type How = boolean | 'p80' | 'near' | 'p40' | 'close';
/** Points + headline for each `how` (matches `pointsForGuess` / `gradeFor`). */
export const HOW_RESULT: Record<string, { pts: number; title: string }> = {
  true: { pts: 100, title: 'Perfect!' }, p80: { pts: 80, title: 'Spot On!' }, near: { pts: 60, title: 'Nice!' },
  p40: { pts: 40, title: 'Great Guess!' }, close: { pts: 20, title: 'Not Bad' }, false: { pts: -25, title: 'Way Off' },
};
/** Band of a real option value (not the rounded on-screen label) using the same rules as the game. */
export function howForValue(value: number, price: number): How | 0 {
  if (value === price || formatMoney(value) === formatMoney(price)) return true;
  const raw = pointsForGuess(value, price).raw;
  if (raw === 80) return 'p80';
  if (raw === 60) return 'near';
  if (raw === 40) return 'p40';
  if (raw === 20) return 'close';
  if (raw < 0) return false;
  return 0; // 35-50% off: 0 pts, "Too Far" — the 6-choice layout does not place an option in this band
}
