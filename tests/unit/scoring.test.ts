import {
  MAX_POINTS, QUESTIONS_PER_RUN, POINTS_PER_CORRECT, DOLLARS_PER_POINT, RUN_MILESTONES, runMilestone, gradeFor,
  comboMultiplier, COMBO_MAX, pointsForGuess, percentError, closenessPoints, accuracyPct, WRONG_PENALTY, parseGuess, formatGuessInput, QUESTION_MS, gradeTone,
} from '../../src/game/scoring';

describe('pick-only scoring', () => {
  test('bands: 0-1% = 100, >1-5% = 80, >5-10% = 60, >10-20% = 40, >20-35% = 20, >35-50% = 10, >50% = -25', () => {
    expect(percentError(115, 100)).toBeCloseTo(15); expect(percentError(50, 100)).toBe(50);
    const cases: [number, number][] = [[100, 100], [101, 100], [101.5, 80], [105, 80], [94, 60], [110, 60], [111, 40], [80, 40], [79, 20], [135, 20], [136, 10], [150, 10], [50, 10], [151, -25], [49, -25], [1000, -25]];
    for (const [g, p] of cases) expect([g, pointsForGuess(g, 100).raw]).toEqual([g, p]);
    expect(closenessPoints(0)).toBe(100); expect(closenessPoints(35)).toBe(20);
    expect(accuracyPct(15)).toBe(85); expect(accuracyPct(250)).toBe(0);
  });

  test('pointsForGuess: empty / timeout = -25, runs never below 0, a hit = within 10%', () => {
    expect(WRONG_PENALTY).toBe(25);
    expect(pointsForGuess(null, 100, 300)).toMatchObject({ points: -25, closeness: 0, pctOff: null, hit: false });
    expect(pointsForGuess(0, 100, 300).points).toBe(-25);
    expect(pointsForGuess(null, 100, 10).points).toBe(-10); // clipped at the run total
    expect(Object.is(pointsForGuess(null, 100, 0).points, 0)).toBe(true); // never -0
    expect(pointsForGuess(300, 100, 3).points).toBe(-3);
    expect(pointsForGuess(110, 100).hit).toBe(true); expect(pointsForGuess(111, 100).hit).toBe(false);
    expect(POINTS_PER_CORRECT).toBe(100);
    expect(QUESTIONS_PER_RUN).toBe(10);
    expect(MAX_POINTS).toBe(1000);
    expect(QUESTION_MS).toBe(10_000);
  });

  test('typed input: parse + live formatting', () => {
    expect(parseGuess('$1,299.50')).toBe(1299.5); expect(parseGuess('45000')).toBe(45000); expect(parseGuess('.5')).toBe(0.5);
    for (const bad of ['', '.', '0', 'abc', '1.234', '1..2', '-5']) expect(parseGuess(bad)).toBeNull();
    expect(formatGuessInput('1234567')).toBe('1,234,567'); expect(formatGuessInput('1,2345.678')).toBe('12,345.67');
    expect(formatGuessInput('0012')).toBe('12'); expect(formatGuessInput('.5')).toBe('0.5'); expect(formatGuessInput('12.')).toBe('12.');
    expect(formatGuessInput('$9a9')).toBe('99'); expect(formatGuessInput('')).toBe('');
  });

  test('headline matches the band (empty = Way Off; a late typed guess = Time\'s Up!)', () => {
    expect([100, 80, 60, 40, 20, 0, -25].map((r) => gradeFor(r))).toEqual(['Perfect!', 'Spot On!', 'Nice!', 'Great Guess!', 'Not Bad', 'Too Far', 'Way Off']);
    expect(gradeFor(-25, true, false)).toBe('Way Off');
    expect(gradeFor(-25, true, true)).toBe("Time's Up!");
    expect([40, 20, -25].map(gradeTone)).toEqual(['good', 'meh', 'bad']);
  });

  test('combo multiplier ramps 1, 1.25, 1.5, 1.75, then caps at 2', () => {
    expect([0, 1, 2, 3, 4, 5, 6, 7, 50].map(comboMultiplier)).toEqual([1, 1, 1.25, 1.5, 1.75, 2, 2, 2, 2]);
    expect(comboMultiplier(-3)).toBe(1);
    for (let n = 1; n < 30; n++) {
      expect(comboMultiplier(n + 1)).toBeGreaterThanOrEqual(comboMultiplier(n));
      expect(comboMultiplier(n)).toBeLessThanOrEqual(COMBO_MAX);
    }
  });

  test('run milestones follow the plan thresholds', () => {
    expect(RUN_MILESTONES.map((m) => m.threshold)).toEqual([0, 70_000, 180_000, 350_000, 550_000, 780_000, 1_000_000]);
    expect(runMilestone(0).name).toBe('Broke');
    expect(runMilestone(69_999).name).toBe('Broke');
    expect(runMilestone(70_000).name).toBe('Getting By');
    expect(runMilestone(550_000).name).toBe('Rich');
    expect(runMilestone(1_000_000).name).toBe('Billionaire Energy');
    // legacy 7-question dailies scale the ladder by 0.7: a perfect 700 is still Billionaire Energy
    expect(runMilestone(700_000, 7).name).toBe('Billionaire Energy');
    expect(runMilestone(700_000).name).toBe('Rich');
  });

  test('exact 5% / 20% edges stay in the inclusive higher band, including floaty cases like $3.80 of $4', () => {
    // (4-3.8)/4*100 is 5, but in IEEE it can be a hair over 5; closeness still uses <= maxPct + 1e-9
    expect(pointsForGuess(3.8, 4).raw).toBe(80);
    expect(gradeFor(pointsForGuess(3.8, 4).raw)).toBe('Spot On!');
    expect(pointsForGuess(1.8, 1.5).raw).toBe(40);
    expect(gradeFor(pointsForGuess(1.8, 1.5).raw)).toBe('Great Guess!');
    expect(gradeFor(pointsForGuess(105, 100).raw)).toBe('Spot On!');
    expect(gradeFor(pointsForGuess(110, 100).raw)).toBe('Nice!');
    expect(gradeFor(pointsForGuess(120, 100).raw)).toBe('Great Guess!');
  });

});
