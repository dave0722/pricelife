import { formatMoney } from '../../src/game/format';
import { generateChoices } from '../../src/game/choices';
import { pointsForGuess, gradeFor } from '../../src/game/scoring';
import { ITEMS } from '../../src/game/items';
import { ITEMS_V3 } from '../../src/game/itemsV3';
import { howForValue, HOW_RESULT } from '../../qa/e2e/choiceHow';

const parseMoney = (t: string) => Number(t.replace(/[^0-9.]/g, ''));

describe('e2e choice band helper', () => {
  test('howForValue matches pointsForGuess / gradeFor, including floaty 5% and 20% edges', () => {
    expect(howForValue(3.8, 4)).toBe('p80');
    expect(HOW_RESULT[String(howForValue(3.8, 4))].title).toBe('Spot On!');
    expect(howForValue(1.8, 1.5)).toBe('p40');
    expect(howForValue(4, 4)).toBe(true);
    expect(howForValue(12, 4)).toBe(false); // 200% off
    expect(howForValue(105, 100)).toBe('p80');
    expect(howForValue(110, 100)).toBe('near');
    expect(howForValue(120, 100)).toBe('p40');
    expect(howForValue(130, 100)).toBe('close');
  });

  test('classifying the rounded on-screen label can disagree with the game; the real option value does not', () => {
    const all = [...ITEMS, ...ITEMS_V3];
    let checked = 0;
    let labelMismatches = 0;
    for (const it of all) {
      for (let i = 0; i < 3; i++) {
        const c = generateChoices(it.price, `practice|${1_700_000_000_000 + i * 997}|${i}|${it.id}`);
        for (const opt of c.options) {
          checked++;
          const how = howForValue(opt, it.price);
          const scored = pointsForGuess(opt, it.price);
          const grade = gradeFor(scored.raw);
          if (how === true) {
            expect(scored.raw).toBe(100);
            expect(grade).toBe('Perfect!');
          } else if (how === 0) {
            expect(scored.raw).toBe(0);
          } else {
            const want = HOW_RESULT[String(how)];
            expect(scored.raw).toBe(want.pts);
            expect(grade).toBe(want.title);
          }
          const fromLabel = parseMoney(formatMoney(opt));
          if (fromLabel !== opt) {
            const labelHow = howForValue(fromLabel, it.price);
            if (labelHow !== how) labelMismatches++;
          }
        }
      }
    }
    expect(checked).toBeGreaterThan(1000);
    // $100+ prices drop cents on screen ($265.99 -> "$266"); that rounded amount can sit in another band
    expect(labelMismatches).toBeGreaterThan(0);
  });
});
