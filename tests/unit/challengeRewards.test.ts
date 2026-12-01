import * as G from '../../src/game/state';
import { challengePayout, sessionWealthPot, dayWealthCeil, capDayGain, capFortuneGain, setChallengeCurveTrim, challengeCurveTrim, rateFor } from '../../src/game/tiers';
import { challengesForDate } from '../../src/game/challenges';
import { nyDateKey } from '../../src/game/time';

const NOON = (y: number, m: number, d: number) => Date.UTC(y, m - 1, d, 17);
const NOW = NOON(2026, 11, 23);

function completeAll(s: G.SaveState, now: number): G.SaveState {
  s = G.ensureDay(s, now);
  const progress = { ...s.challenges.progress };
  for (const c of challengesForDate(s.challenges.date)) progress[c.metric] = Math.max(progress[c.metric] ?? 0, c.target);
  return { ...s, challenges: { ...s.challenges, progress } };
}

const oldPayout = (base: number, fortune: number) => Math.round(base * rateFor(fortune));

afterEach(() => setChallengeCurveTrim(false));

describe('challenge payouts keep pace with a session', () => {
  test('a full day (easy+medium+hard) equals the session pot at every fortune', () => {
    for (const f of [0, 10_000, 100_000, 1_000_000, 10_000_000, 50_000_000, 1_000_000_000, 1_000_000_000_000]) {
      const pot = sessionWealthPot(f);
      const day = challengePayout('easy', f) + challengePayout('medium', f) + challengePayout('hard', f);
      expect(day).toBe(pot);
      expect(challengePayout('easy', f)).toBe(Math.round(pot * 2 / 10)); // same float order as the server's challenge_payout
      expect(challengePayout('medium', f)).toBe(Math.round(pot * 3 / 10));
      expect(challengePayout('hard', f)).toBe(pot - Math.round(pot * 2 / 10) - Math.round(pot * 3 / 10)); // remainder
    }
  });

  test('$0 floor is $15K / $22.5K / $37.5K (pace 60 days: $250K x PACE_SCALE 0.3)', () => {
    expect(sessionWealthPot(0)).toBe(75_000);
    expect(challengePayout('easy', 0)).toBe(15_000);
    expect(challengePayout('medium', 0)).toBe(22_500);
    expect(challengePayout('hard', 0)).toBe(37_500);
  });

  test('claim pays at current wealth (no day start any more)', () => {
    const now = NOW;
    let s = G.newSave(now);
    // Simulate already sitting on the $0 cap (a typical finished 5-min session).
    s = { ...s, fortune: 250_000, wealthDay: { date: nyDateKey(now), start: 0 } };
    s = completeAll(s, now);
    const r = G.claimChallenges(s, now);
    expect(r.total).toBe(1_250_000); // 5x current $250K
    expect(r.state.fortune).toBe(1_500_000);
    expect(r.state.wealthDay?.challengeEarned).toBe(1_250_000);
  });

  test('claim first, then a game is only ride-capped (no day cap)', () => {
    const now = NOW;
    let s = completeAll(G.newSave(now), now);
    const r = G.claimChallenges(s, now);
    expect(r.total).toBe(75_000);
    expect(r.state.fortune).toBe(75_000);
    const next = capDayGain(r.state.fortune, 10_000_000, G.wealthDayStart(r.state, now), G.wealthDayChallengeEarned(r.state, now));
    expect(next).toBe(4_999_999); // ride cap just below the moped
  });

  test('on-screen total matches the payout, at current fortune', () => {
    const now = NOW;
    let s = { ...G.newSave(now), fortune: 250_000, wealthDay: { date: nyDateKey(now), start: 0 } };
    s = completeAll(s, now);
    const shown = challengesForDate(s.challenges.date).reduce((a, c) => a + G.challengeReward(c, s.fortune), 0);
    expect(shown).toBe(1_250_000);
    expect(G.claimChallenges(s, now).total).toBe(shown);
  });

  test('ride cap still applies to a challenge gain', () => {
    // capFortuneGain stops just below the mode after next; a huge raw gain cannot skip rides.
    const before = 0;
    const raw = challengePayout('hard', 0);
    const capped = capFortuneGain(before, raw);
    expect(capped).toBeLessThanOrEqual(raw);
    expect(capped).toBeGreaterThan(0);
  });

  test('option (b) trim halves the $0 session pot', () => {
    expect(challengeCurveTrim()).toBe(false);
    setChallengeCurveTrim(true);
    expect(dayWealthCeil(0)).toBe(125_000);
    expect(sessionWealthPot(0)).toBe(125_000);
    expect(challengePayout('easy', 0) + challengePayout('medium', 0) + challengePayout('hard', 0)).toBe(125_000);
    setChallengeCurveTrim(false);
    expect(dayWealthCeil(0)).toBe(250_000);
  });

  test('old vs new: new rewards are a much bigger share of a session', () => {
    const cases: [number, number, number, number][] = [
      // fortune, old typical day (25k+60k+120k bases), new day, session pot
      [0, oldPayout(25_000, 0) + oldPayout(60_000, 0) + oldPayout(120_000, 0), 250_000, 250_000],
      [50_000_000, oldPayout(25_000, 50_000_000) + oldPayout(60_000, 50_000_000) + oldPayout(120_000, 50_000_000), 250_000_000, 250_000_000],
    ];
    for (const [f, oldDay, newDay, pot] of cases) {
      expect(challengePayout('easy', f) + challengePayout('medium', f) + challengePayout('hard', f)).toBe(newDay);
      expect(newDay).toBe(pot);
      expect(oldDay).toBeLessThan(pot * 0.2);
    }
  });
});
