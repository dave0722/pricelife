import { capFortuneGain } from '../../src/game/tiers';
import * as G from '../../src/game/state';
import { TIERS } from '../../src/game/tiers';
import { DAILY_BONUS, tierFor, BASE_RATE, rateFor } from '../../src/game/tiers';
import { comboMultiplier } from '../../src/game/scoring';
import { mulberry32 } from '../../src/game/rng';

const NOON = (y: number, m: number, d: number) => Date.UTC(y, m - 1, d, 17);
const T = NOON(2026, 11, 19);

function pickRun(s: G.SaveState, mode: 'daily' | 'practice', now: number, right: (i: number) => boolean, rand = mulberry32(5)) {
  s = G.startRun(s, mode, now, rand);
  for (let i = 0, n = s.run!.itemIds.length; i < n; i++) {
    const ch = G.currentChoices(s)!;
    const choice = right(i) ? ch.options[ch.correctIndex] : ch.options[ch.correctIndex] * 3; // typed guess 200% off: -25
    s = G.submitPick(s, choice, now);
    s = G.nextQuestion(s, now);
  }
  return s;
}

describe('pick-only rounds', () => {
  test("every question offers 6 options including the real price", () => {
    let s = G.startRun(G.newSave(T), 'practice', T, mulberry32(3));
    for (let i = 0, n = s.run!.itemIds.length; i < n; i++) {
      const ch = G.currentChoices(s)!;
      expect(ch.options).toHaveLength(6);
      expect(ch.options[ch.correctIndex]).toBe(G.currentItem(s)!.price);
      s = G.submitPick(s, ch.options[0], T);
      s = G.nextQuestion(s, T);
    }
    expect(s.run!.finished).toBe(true);
    expect(G.currentChoices(s)).toBeNull();
  });

  test('right pick = 100 points (x2 fortune on the daily), wrong = -25 points and $0; record keeps pick + options', () => {
    let s = G.startRun(G.newSave(T), 'daily', T);
    const ch = G.currentChoices(s)!;
    s = G.submitPick(s, ch.options[ch.correctIndex], T);
    const g = s.run!.guesses[0];
    expect(g).toMatchObject({ points: 100, correct: true, combo: 1, pick: ch.options[ch.correctIndex], closeness: 100, pctOff: 0 });
    expect(g.earned).toBe(Math.round(100 * 1000 * BASE_RATE * DAILY_BONUS)); // $1,000/pt × $0.021 floor × daily ×2
    s = G.nextQuestion(s, T);
    const ch2 = G.currentChoices(s)!;
    const wrong = ch2.options[ch2.correctIndex] * 3;
    s = G.submitPick(s, wrong, T);
    expect(s.run!.guesses[1]).toMatchObject({ points: -25, correct: false, combo: 0, earned: 0, pick: wrong });
    expect(G.runPoints(s.run!)).toBe(75);
    expect(G.runPenalty(s.run!)).toBe(25);
  });

  test('typed guesses score by band: 8% off = +60 (a hit), 30% off = +20, 45% off = 10, 3x = -25; the record keeps % off', () => {
    let s = G.startRun(G.newSave(T), 'daily', T);
    const cases: [number, number, boolean][] = [[1.08, 60, true], [1.3, 20, false], [1.45, 10, false], [0.75, 20, false], [3, -25, false], [0.97, 80, true]];
    s = G.submitPick(s, G.currentItem(s)!.price, T); s = G.nextQuestion(s, T); // bank 100 first
    for (const [k, pts, hit] of cases) {
      const p = G.currentItem(s)!.price;
      s = G.submitPick(s, p * k, T);
      const g = s.run!.guesses[s.run!.guesses.length - 1];
      expect(g.points).toBe(pts); expect(g.correct).toBe(hit);
      expect(g.pctOff).toBeCloseTo(Math.abs(k - 1) * 100, 0);
      if (pts > 0) expect(g.earned).toBeGreaterThan(0); else expect(g.earned).toBe(0);
      s = G.nextQuestion(s, T);
    }
    expect(G.runPenalty(s.run!)).toBe(25);
  });

  test('combo boosts fortune on consecutive right picks and resets on a miss', () => {
    const pattern = [true, true, true, false, true, true, true, false, false, false];
    const s = pickRun(G.newSave(T), 'practice', T, (i) => pattern[i]);
    const g = s.run!.guesses;
    expect(g.map((x) => x.combo)).toEqual([1, 2, 3, 0, 1, 2, 3, 0, 0, 0]);
    // all in Broke/Starter tiers (x1), practice (no daily bonus)
    let fortune = 0;
    for (const x of g) {
      const expected = capFortuneGain(fortune, Math.round(Math.round(Math.max(0, x.points) * 1000 * rateFor(fortune) * comboMultiplier(x.combo)) * 0.5)) - fortune; // practice pays half
      expect(x.earned).toBe(expected);
      fortune += expected;
    }
    // 6 right = 2x cash at the end (payouts.ts rightBonusMult): the run's cash once more, ride-capped
    expect(s.run!.rightBonus).toEqual({ rights: 6, mult: 2, earned: capFortuneGain(fortune, fortune) - fortune });
    expect(s.fortune).toBe(capFortuneGain(fortune, fortune));
    expect(G.runPoints(s.run!)).toBe(500); // 6 × 100 - 4 × 25
    expect(s.stats.bestCombo).toBe(3);
    expect(s.stats.correct).toBe(6);
    expect(s.stats.aces).toBe(0);
  });

  test('an ace (7/7) counts, runCombo reflects the tail streak', () => {
    const s = pickRun(G.newSave(T), 'daily', T, () => true);
    expect(G.runPoints(s.run!)).toBe(700);
    expect(G.runCombo(s.run!)).toBe(7);
    expect(s.stats.aces).toBe(1);
    expect(s.stats.bestCombo).toBe(7);
    expect(s.daily.history['2026-11-19'].points).toBe(700);
  });

  test('daily options are identical for every player regardless of when they start', () => {
    const a = G.startRun(G.newSave(T), 'daily', T);
    const b = G.startRun(G.newSave(T - 5 * 3_600_000), 'daily', T + 3_600_000);
    expect(G.currentChoices(a)).toEqual(G.currentChoices(b));
  });

  test('a mixed daily keeps the streak and the score', () => {
    let s = pickRun(G.newSave(T), 'daily', T, (i) => i % 2 === 0);
    expect(G.runPoints(s.run!)).toBe(325); // legacy 7-item daily: 4 × 100 - 3 × 25
    expect(s.daily.streak).toBe(1);
    s = G.clearFinishedRun(s);
    s = pickRun(s, 'daily', NOON(2026, 11, 20), () => false);
    expect(s.daily.streak).toBe(2); // playing counts for the streak, even with 0 right
    expect(s.daily.history['2026-11-20'].points).toBe(0);
    expect(s.stats.rounds).toBe(17); // 7 (legacy 11-19 daily) + 10 (11-20 is a v2 daily)
    expect(s.stats.correct).toBe(4);
  });
});

describe('save migration v1 -> v2', () => {
  test('keeps fortune, profile, daily history and settings; drops the exact-era run and stats', () => {
    const v1 = {
      version: 1,
      fortune: 2_500_000,
      profile: { onboarded: true, character: 'jade', nickname: 'Dave' },
      daily: { history: { '2026-11-18': { points: 520, wealth: 520_000, completedAt: 1 } }, streak: 4, bestStreak: 6, lastDate: '2026-11-18' },
      settings: { sound: false, haptics: true, reducedMotion: false, quality: 'low' },
      stats: { rounds: 50, runs: 7, perfects: 3, bestPct: 0.4, quickPicks: 5, quickPickHits: 2, bestRun: 620, bestDaily: 520, totalPoints: 3000, earnedFromChallenges: 0 },
      run: { mode: 'practice', date: '2026-11-19', itemIds: ['x'], index: 0, guesses: [{ itemId: 'x', guess: 5, points: 80, mode: 'exact' }], startedAt: 1, finished: false },
      pendingUpgrade: { from: 2, to: 3 },
      highestTierSeen: 3,
    };
    const s = G.hydrate(JSON.parse(JSON.stringify(v1)), T);
    expect(s.version).toBe(G.SAVE_VERSION);
    expect(s.fortune).toBe(2_500_000);
    expect(s.profile.nickname).toBe('Dave');
    expect(s.daily.streak).toBe(4);
    expect(s.daily.history['2026-11-18'].points).toBe(520);
    expect(s.settings.sound).toBe(false);
    expect(s.run).toBeNull();
    expect(s.pendingUpgrade).toBeNull();
    expect((s.stats as any).perfects).toBeUndefined();
    expect((s.stats as any).bestPct).toBeUndefined();
    expect(s.stats.correct).toBe(0);
    expect(s.stats.rounds).toBe(50);
    expect(s.challenges.date).toBe('2026-11-19');
  });

  test('v2 runs with malformed guesses are dropped', () => {
    let s = G.startRun(G.newSave(T), 'practice', T, mulberry32(1));
    const bad = { ...s, run: { ...s.run!, guesses: [{ itemId: s.run!.itemIds[0], guess: 5 }] } };
    expect(G.hydrate(JSON.parse(JSON.stringify(bad)), T).run).toBeNull();
  });
});

describe('6-choice rounds (David, Nov 20 10:51 AM)', () => {
  test('submitChoice scores the picked option with the bands, stores the options + pick index; bad index rejected', () => {
    let s = G.startRun(G.newSave(T), 'daily', T, mulberry32(3));
    s = G.startQuestion(s, T);
    const ch = G.currentChoices(s)!;
    expect(() => G.submitChoice(s, 6, T + 1000)).toThrow(/Pick a price/);
    expect(() => G.submitChoice(s, -1, T + 1000)).toThrow(/Pick a price/);
    s = G.submitChoice(s, ch.correctIndex, T + 1000);
    const g = s.run!.guesses[0];
    expect(g.points).toBe(100); expect(g.pickIndex).toBe(ch.correctIndex); expect(g.options).toEqual(ch.options); expect(g.correct).toBe(true);
    expect(() => G.submitChoice(s, 0, T + 1200)).toThrow(/Already answered/);
  });
  test('a pick after the 20 s clock (beyond the grace) is a timeout: -25 (clipped at 0), no pick recorded', () => {
    let s = G.startRun(G.newSave(T), 'daily', T, mulberry32(3));
    s = G.startQuestion(s, T);
    s = G.submitChoice(s, 0, T + 20_000 + 2_000);
    expect(s.run!.guesses[0].timedOut).toBe(true); expect(s.run!.guesses[0].pick).toBeNull(); expect(s.run!.guesses[0].points).toBe(0);
  });
  test('a brand-new player starts broke: $0, 0 points, Broke tier, walking, starting outfit', () => {
    const s = G.newSave(T);
    expect(s.fortune).toBe(0); expect(s.stats.dailyPoints).toBe(0); expect(s.stats.totalPoints).toBe(0);
    expect(tierFor(s.fortune).id).toBe('broke');
    const { travelModeFor } = require('../../src/game/tiers'); expect(travelModeFor(s.fortune)).toBe('walk');
    const { outfitFor } = require('../../src/ui/neon/player'); expect(outfitFor(s)).toBe(0);
  });
});
