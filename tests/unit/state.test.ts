import * as G from '../../src/game/state';
import { ITEM_BY_ID } from '../../src/game/items';
import { nyDateKey, addDays } from '../../src/game/time';
import { challengesForDate, CHALLENGE_POOL, CHALLENGE_BY_ID, applyChallengeEvent, freshChallenges, challengeProgress, isComplete } from '../../src/game/challenges';
import { mulberry32 } from '../../src/game/rng';
import { tierFor } from '../../src/game/tiers';

const H = 3_600_000;
const NOON = (y: number, m: number, d: number) => Date.UTC(y, m - 1, d, 17); // 12:00 EST (approx. noon NY in winter)

/** Picks the right option (or the first wrong one) for the current question. */
function pick(s: G.SaveState, right: boolean, now: number) {
  const item = G.currentItem(s)!;
  const ch = G.currentChoices(s)!;
  const choice = right ? item.price : item.price * 3; // typed guess 200% off: -25
  return G.submitPick(s, choice, now);
}
const ALL = () => true;
const NONE = () => false;

function playRun(s: G.SaveState, mode: 'daily' | 'practice', now: number, right: (i: number) => boolean, rand = mulberry32(7), opts?: { date?: string }) {
  s = G.startRun(s, mode, now, rand, opts);
  for (let i = 0, n = s.run!.itemIds.length; i < n; i++) {
    s = pick(s, right(i), now);
    s = G.nextQuestion(s, now);
  }
  return s;
}

describe('runs', () => {
  test('a perfect daily run scores 700 and records history', () => {
    let s = G.newSave(NOON(2026, 11, 19));
    s = playRun(s, 'daily', NOON(2026, 11, 19), ALL);
    expect(s.run!.finished).toBe(true);
    expect(G.runPoints(s.run!)).toBe(700);
    expect(s.daily.history['2026-11-19'].wealth).toBe(751_610); // points × $1,000 + the 2x cash bonus actually added
    expect(s.daily.streak).toBe(1);
    expect(s.stats.bestDaily).toBe(700);
  });

  test('one official daily attempt: cannot replay; resume mid-run instead of restarting', () => {
    const now = NOON(2026, 11, 19);
    let s = G.startRun(G.newSave(now), 'daily', now);
    const firstItem = G.currentItem(s)!.id;
    s = pick(s, false, now);
    // "closing the app" and starting again resumes the same run with the answered question
    const again = G.startRun(s, 'daily', now + 1000);
    expect(again.run!.guesses.length).toBe(1);
    expect(again.run!.itemIds[0]).toBe(firstItem);
    expect(() => pick(again, true, now)).toThrow(/Already answered/);
    const switched = G.startRun(again, 'practice', now);
    expect(switched.run!.mode).toBe('practice');
    expect(switched.pausedModes?.daily?.guesses.length).toBe(1);
    expect(G.dailyStatus(switched, now)).toBe('in-progress');
    s = playRunFrom(G.startRun(switched, 'daily', now), now);
    expect(() => G.startRun(s, 'daily', now + H)).toThrow(/already played/);
    expect(G.dailyStatus(s, now)).toBe('done');
  });

  test('practice runs can repeat and do not touch daily history or streak', () => {
    const now = NOON(2026, 11, 19);
    let s = G.newSave(now);
    s = playRun(s, 'practice', now, NONE);
    s = G.clearFinishedRun(s);
    s = playRun(s, 'practice', now, ALL);
    expect(Object.keys(s.daily.history)).toHaveLength(0);
    expect(s.daily.streak).toBe(0);
    expect(s.stats.runs).toBe(2);
  });

  test('guards: invalid typed guesses, double submit, next before answer', () => {
    const now = NOON(2026, 11, 19);
    let s = G.startRun(G.newSave(now), 'practice', now, mulberry32(1));
    const opts = G.currentChoices(s)!.options;
    expect(() => G.submitPick(s, 0, now)).toThrow(/Type a price/);
    expect(() => G.submitPick(s, -5, now)).toThrow(/Type a price/);
    expect(() => G.submitPick(s, NaN, now)).toThrow();
    expect(() => G.submitPick(s, Infinity, now)).toThrow();
    expect(() => G.submitPick(s, 2e13, now)).toThrow(/too big/);
    expect(() => G.nextQuestion(s, now)).toThrow(/Answer/);
    s = G.submitPick(s, opts[0], now);
    expect(G.awaitingNext(s)).toBe(true);
    expect(() => G.submitPick(s, opts[1], now)).toThrow();
    expect(() => G.nextQuestion(G.newSave(now), now)).toThrow(/No active/);
  });
});

function playRunFrom(s: G.SaveState, now: number) {
  while (!s.run!.finished) {
    if (!G.awaitingNext(s)) s = pick(s, true, now);
    s = G.nextQuestion(s, now);
  }
  return s;
}

describe('streaks (America/New_York days)', () => {
  test('consecutive days increase, a missed day resets, best streak kept', () => {
    let s = G.newSave(NOON(2026, 11, 10));
    const days = [10, 11, 12, 14, 15];
    for (const d of days) { s = G.clearFinishedRun(playRun(s, 'daily', NOON(2026, 11, d), ALL)); }
    expect(s.daily.streak).toBe(2);
    expect(s.daily.bestStreak).toBe(3);
  });
  test('playing at 11:59 PM then 12:01 AM NY counts as two consecutive days', () => {
    const late = Date.UTC(2026, 10, 20, 4, 59); // 2026-11-19 23:59 EST
    const early = Date.UTC(2026, 10, 20, 5, 1); // 2026-11-20 00:01 EST
    expect(nyDateKey(late)).toBe('2026-11-19');
    expect(nyDateKey(early)).toBe('2026-11-20');
    let s = G.clearFinishedRun(playRun(G.newSave(late), 'daily', late, ALL));
    s = G.clearFinishedRun(playRun(s, 'daily', early, ALL));
    expect(s.daily.streak).toBe(2);
  });
  test('displayed streak survives until the end of the next day, then shows 0', () => {
    let s = G.clearFinishedRun(playRun(G.newSave(NOON(2026, 11, 19)), 'daily', NOON(2026, 11, 19), ALL));
    expect(G.displayedStreak(s, NOON(2026, 11, 20))).toBe(1);
    expect(G.displayedStreak(s, Date.UTC(2026, 10, 21, 4, 59))).toBe(1); // Nov 20 23:59 NY
    expect(G.displayedStreak(s, Date.UTC(2026, 10, 21, 5, 0))).toBe(0); // Nov 21 00:00 NY
  });
  test('a daily run started before midnight and finished after counts for the day it started', () => {
    const late = Date.UTC(2026, 10, 20, 4, 50); // Nov 19 23:50 NY
    let s = G.startRun(G.newSave(late), 'daily', late);
    s = playRunFrom(s, late + 20 * 60_000); // finishes 00:10 Nov 20
    expect(s.daily.history['2026-11-19']).toBeDefined();
    expect(G.dailyStatus(s, late + 20 * 60_000)).toBe('available'); // Nov 20's run is open
  });
  test('DST spring-forward and fall-back days keep streaks', () => {
    let s = G.newSave(NOON(2026, 3, 7));
    for (const t of [Date.UTC(2026, 2, 7, 17), Date.UTC(2026, 2, 8, 16), Date.UTC(2026, 2, 9, 16)]) s = G.clearFinishedRun(playRun(s, 'daily', t, ALL));
    expect(s.daily.streak).toBe(3);
    let f = G.newSave(NOON(2026, 10, 31));
    for (const t of [Date.UTC(2026, 9, 31, 16), Date.UTC(2026, 10, 1, 17), Date.UTC(2026, 10, 2, 17)]) f = G.clearFinishedRun(playRun(f, 'daily', t, ALL));
    expect(f.daily.streak).toBe(3);
  });
});

describe('daily challenges', () => {
  test('three per day (easy, medium, hard), deterministic', () => {
    const a = challengesForDate('2026-11-19');
    expect(a).toHaveLength(3);
    expect(a.map((c) => c.tier)).toEqual(['easy', 'medium', 'hard']);
    expect(new Set(a.map((c) => c.id)).size).toBe(3);
    expect(challengesForDate('2026-11-19')).toEqual(a);
  });
  test('reset at New York midnight, not UTC midnight', () => {
    const t = Date.UTC(2026, 10, 19, 23, 0); // 6 PM EST Nov 19 (already Nov 20 in UTC)
    let s = G.newSave(t);
    s = playRun(s, 'practice', t, ALL, mulberry32(3));
    expect(s.challenges.date).toBe('2026-11-19');
    expect(s.challenges.progress.rounds).toBe(10);
    const still = G.ensureDay(s, Date.UTC(2026, 10, 20, 4, 59));
    expect(still.challenges.progress.rounds).toBe(10);
    const next = G.ensureDay(s, Date.UTC(2026, 10, 20, 5, 0));
    expect(next.challenges.date).toBe('2026-11-20');
    expect(next.challenges.progress).toEqual({});
    expect(next.challenges.claimed).toEqual([]);
  });
  test('progress, claim once, reward scaled to a session pot', () => {
    const now = NOON(2026, 11, 19);
    let s = playRun(G.newSave(now), 'practice', now, ALL, mulberry32(9));
    const claimable = G.claimableChallenges(s, now);
    expect(claimable.length).toBeGreaterThanOrEqual(1);
    const before = s.fortune;
    const payAt = s.fortune; // challenges pay at current wealth (no day start)
    const expected = claimable.reduce((a, c) => a + G.challengeReward(c, payAt), 0);
    const r = G.claimChallenges(s, now);
    expect(r.total).toBe(expected);
    expect(r.total).toBeGreaterThan(0);
    expect(r.state.fortune).toBe(before + expected);
    const again = G.claimChallenges(r.state, now);
    expect(again.total).toBe(0);
    expect(again.state.fortune).toBe(r.state.fortune);
  });
  test('metrics: rounds, right, streak, difficulty, category, quick, runs, best run, aces, 1v1, shares', () => {
    let c = freshChallenges('2026-11-19');
    const g = (correct: boolean, difficulty = 'easy', category = 'tech', ms = 5000) => ({ type: 'guess' as const, correct, difficulty, category, ms });
    c = applyChallengeEvent(c, g(true)); c = applyChallengeEvent(c, g(true, 'easy', 'tech', 1200)); c = applyChallengeEvent(c, g(false));
    expect(c.combo).toBe(0);
    expect(c.progress.streak).toBe(2);
    expect(c.progress.right).toBe(2);
    expect(c.progress.quick).toBe(1);
    expect(c.progress['cat:tech']).toBe(2);
    c = applyChallengeEvent(c, g(true, 'hard')); c = applyChallengeEvent(c, g(true, 'easy', 'vehicles')); c = applyChallengeEvent(c, g(true, 'medium', 'vehicles'));
    expect(c.progress.streak).toBe(3);
    expect(c.progress.right).toBe(5);
    expect(c.progress.hard).toBe(1);
    expect(c.progress.medium).toBe(1);
    expect(c.progress.easy).toBe(3);
    expect(c.progress['cat:vehicles']).toBe(2);
    c = applyChallengeEvent(c, g(false, 'hard', 'vehicles')); // wrong picks never count
    expect(c.progress.hard).toBe(1);
    expect(c.progress['cat:vehicles']).toBe(2);
    expect(c.progress.rounds).toBe(7);
    c = applyChallengeEvent(c, { type: 'run', mode: 'practice', points: 400, correctCount: 4 });
    expect(c.progress.bestRun).toBe(400);
    expect(c.progress.practice).toBe(1);
    expect(c.progress.aces ?? 0).toBe(0);
    c = applyChallengeEvent(c, { type: 'run', mode: 'daily', points: 1000, correctCount: 10, questions: 10 });
    c = applyChallengeEvent(c, { type: 'run', mode: 'practice', points: 200, correctCount: 2 });
    expect(c.progress.bestRun).toBe(1000); // a max, not a sum
    expect(c.progress.aces).toBe(1);
    expect(c.progress.dailyDone).toBe(1);
    expect(c.progress.runs).toBe(3);
    c = applyChallengeEvent(c, { type: 'showdown', win: false }); c = applyChallengeEvent(c, { type: 'showdown', win: true });
    expect(c.progress.sdPlayed).toBe(2);
    expect(c.progress.sdWins).toBe(1);
    c = applyChallengeEvent(c, { type: 'share' });
    expect(c.progress.shares).toBe(1);
    // display progress is clamped to each challenge's target
    expect(challengeProgress(c, CHALLENGE_BY_ID.score400)).toBe(400);
    expect(isComplete(c, CHALLENGE_BY_ID.score800)).toBe(true);
    expect(isComplete(c, CHALLENGE_BY_ID.right8)).toBe(false);
  });
  test('pool: 36 challenges, 12 per tier, unique ids, short titles, every metric reachable by some event', () => {
    expect(CHALLENGE_POOL).toHaveLength(36);
    for (const tier of ['easy', 'medium', 'hard']) expect(CHALLENGE_POOL.filter((c) => c.tier === tier)).toHaveLength(12);
    expect(new Set(CHALLENGE_POOL.map((c) => c.id)).size).toBe(36);
    for (const c of CHALLENGE_POOL) {
      expect(c.target).toBeGreaterThan(0);
      expect(c.reward).toBeGreaterThan(0);
      expect(c.title.length).toBeLessThanOrEqual(32);
    }
  });
});

describe('daily challenge rotation', () => {
  const dates = Array.from({ length: 400 }, (_, i) => addDays('2026-11-01', i));
  test('a different set every day, and no challenge repeats within 4 days', () => {
    const lastSeen = new Map<string, number>();
    let minGap = Infinity;
    dates.forEach((d, i) => {
      const ids = challengesForDate(d).map((c) => c.id);
      if (i > 0) expect(ids).not.toEqual(challengesForDate(dates[i - 1]).map((c) => c.id));
      for (const id of ids) {
        if (lastSeen.has(id)) minGap = Math.min(minGap, i - lastSeen.get(id)!);
        lastSeen.set(id, i);
      }
    });
    expect(minGap).toBeGreaterThanOrEqual(4);
  });
  test('previous 3 days share no challenge with today', () => {
    for (let i = 3; i < dates.length; i++) {
      const today = new Set(challengesForDate(dates[i]).map((c) => c.id));
      for (let k = 1; k <= 3; k++) for (const c of challengesForDate(dates[i - k])) expect(today.has(c.id)).toBe(false);
    }
  });
  test('every challenge in the pool shows up within each 12-day cycle', () => {
    const seen = new Set<string>();
    for (let i = 0; i < 24; i++) for (const c of challengesForDate(dates[i])) seen.add(c.id);
    expect(seen.size).toBe(36);
  });
  test('today (Nov 21) and tomorrow (Nov 22) differ', () => {
    const a = challengesForDate('2026-11-21').map((c) => c.id);
    const b = challengesForDate('2026-11-22').map((c) => c.id);
    expect(a.some((id) => b.includes(id))).toBe(false);
  });
});

describe('daily challenge rollover', () => {
  test('play after midnight with a stale save counts for the new day, not yesterday', () => {
    const before = Date.UTC(2026, 10, 21, 4, 50); // Nov 20 23:50 EST
    const after = Date.UTC(2026, 10, 21, 5, 10); // Nov 21 00:10 EST
    let s = G.newSave(before);
    s = G.noteChallengeEvent(s, { type: 'share' }, before);
    expect(s.challenges.date).toBe('2026-11-20');
    expect(s.challenges.progress.shares).toBe(1);
    s = G.noteChallengeEvent(s, { type: 'showdown', win: true }, after); // app left open across midnight, no tick
    expect(s.challenges.date).toBe('2026-11-21');
    expect(s.challenges.progress).toEqual({ sdPlayed: 1, sdWins: 1 });
    expect(s.challenges.claimed).toEqual([]);
  });
  test('claimed state is per day: claim today, roll over, the new set can be claimed again', () => {
    const d1 = NOON(2026, 11, 21);
    const d2 = NOON(2026, 11, 22);
    let s = G.newSave(d1);
    s = playRun(s, 'practice', d1, ALL, mulberry32(4));
    const r1 = G.claimChallenges(s, d1);
    expect(r1.total).toBeGreaterThan(0);
    expect(r1.state.challenges.claimed.length).toBeGreaterThan(0);
    expect(G.claimChallenges(r1.state, d1).total).toBe(0);
    const rolled = G.ensureDay(r1.state, d2);
    expect(rolled.challenges.date).toBe('2026-11-22');
    expect(rolled.challenges.claimed).toEqual([]);
    expect(G.claimableChallenges(rolled, d2)).toEqual([]);
    let s2 = playRun(rolled, 'practice', d2, ALL, mulberry32(5));
    s2 = playRun(G.clearFinishedRun(s2), 'practice', d2, ALL, mulberry32(6)); // Nov 22 easy = Finish 2 Runs
    const r2 = G.claimChallenges(s2, d2);
    expect(r2.state.challenges.claimed.length).toBeGreaterThan(0); // claimed even if the day wealth ceiling already bound (total may be $0)
    expect(G.claimableChallenges(r2.state, d2)).toEqual([]);
  });
  test('legacy save (fixed-pool era) keeps today\'s progress and cannot claim more than 3 today', () => {
    const now = NOON(2026, 11, 21);
    const legacy = { ...G.newSave(now), challenges: { date: '2026-11-21', progress: { rounds: 5, correct5: 4, streak3: 3, practiceRun: 1, score500: 1 }, claimed: ['rounds', 'practiceRun'], combo: 2 } } as any;
    const s = G.hydrate(JSON.parse(JSON.stringify(legacy)), now);
    expect(s.challenges.v).toBe(2);
    expect(s.challenges.progress).toMatchObject({ rounds: 5, right: 4, streak: 3, practice: 1, bestRun: 500 });
    const today = challengesForDate('2026-11-21').map((c) => c.id);
    expect(s.challenges.claimed).toEqual(today.slice(0, 2));
    expect(G.claimableChallenges(s, now).every((c) => c.id === today[2])).toBe(true);
    // a legacy save from an older day just rolls to a fresh day
    const old = G.hydrate({ ...legacy, challenges: { ...legacy.challenges, date: '2026-11-19' } }, now);
    expect(G.ensureDay(old, now).challenges).toEqual(freshChallenges('2026-11-21'));
  });
});

describe('career progression (Billionaire / Trillionaire pacing lives in tests/unit/pacing.test.ts)', () => {
  test('upgrade events fire once per new tier, in order, up to Elite', () => {
    let now = NOON(2026, 11, 1);
    let s = G.newSave(now);
    const seen: number[] = [];
    let runs = 0;
    const r = mulberry32(11);
    while (tierFor(s.fortune).name !== 'Elite' && runs < 400) {
      const mode = G.dailyStatus(s, now) === 'available' ? 'daily' : 'practice';
      s = G.startRun(s, mode, now, r);
      for (let i = 0, n = s.run!.itemIds.length; i < n; i++) {
        s = pick(s, r() < 0.75, now); // ~75% right picks
        if (s.pendingUpgrade) { seen.push(s.pendingUpgrade.to); s = G.dismissUpgrade(s); }
        s = G.nextQuestion(s, now);
      }
      s = G.clearFinishedRun(s);
      const c = G.claimChallenges(s, now); s = c.state;
      if (s.pendingUpgrade) { seen.push(s.pendingUpgrade.to); s = G.dismissUpgrade(s); }
      runs++;
      if (runs % 3 === 0) now += 24 * H;
    }
    expect(tierFor(s.fortune).name).toBe('Elite');
    expect(runs).toBeGreaterThan(8); // still takes days (faster wealth, Nov 22 8:47 PM: was > 15)
    expect(runs).toBeLessThan(400);
    expect(seen).toEqual([...seen].sort((a, b) => a - b));
    expect(new Set(seen).size).toBe(seen.length);
    expect(seen[seen.length - 1]).toBe(6); // Elite is level 6 of 10 since Nov 22 10:38 PM
  });
  test('a poor player (0 points) never upgrades', () => {
    const now = NOON(2026, 11, 19);
    const s = playRun(G.newSave(now), 'practice', now, NONE, mulberry32(2));
    expect(s.fortune).toBe(0);
    expect(s.pendingUpgrade).toBeNull();
  });
});

describe('save file', () => {
  const now = NOON(2026, 11, 19);
  test('hydrate rejects garbage and wrong versions', () => {
    expect(G.hydrate(null, now).fortune).toBe(0);
    expect(G.hydrate('x', now).fortune).toBe(0);
    expect(G.hydrate({ version: 99, fortune: 5 }, now).fortune).toBe(0);
    expect(G.hydrate({ version: 1, fortune: -5 }, now).fortune).toBe(0);
    expect(G.hydrate({ version: 1, fortune: NaN }, now).fortune).toBe(0);
  });
  test('hydrate drops runs that reference removed items', () => {
    const s = G.startRun(G.newSave(now), 'practice', now, mulberry32(1));
    const bad = { ...s, run: { ...s.run!, itemIds: ['nope', ...s.run!.itemIds.slice(1)] } };
    expect(G.hydrate(JSON.parse(JSON.stringify(bad)), now).run).toBeNull();
  });
  test('round trip through JSON keeps progress', () => {
    const s = playRun(G.newSave(now), 'daily', now, ALL);
    const back = G.hydrate(JSON.parse(JSON.stringify(s)), now);
    expect(back.fortune).toBe(s.fortune);
    expect(back.daily).toEqual(s.daily);
  });
  test('reset deletes everything', () => {
    const s = G.resetAll(now);
    expect(s.fortune).toBe(0);
    expect(s.profile.onboarded).toBe(false);
    expect(Object.keys(s.daily.history)).toHaveLength(0);
  });
  test('nickname sanitised', () => {
    const s = G.selectCharacter(G.newSave(now), 'jade', '  <script>Bob!!</script> ');
    expect(s.profile.nickname).toBe('scriptBobscript');
    expect(G.selectCharacter(G.newSave(now), 'jade', '!!!').profile.nickname).toBe('You');
    expect(G.selectCharacter(G.newSave(now), 'jade', 'A'.repeat(40)).profile.nickname).toHaveLength(16);
  });
  test('item ids referenced by runs exist', () => {
    const s = G.startRun(G.newSave(now), 'daily', now);
    for (const id of s.run!.itemIds) expect(ITEM_BY_ID[id]).toBeDefined();
  });
});

describe('daily points, outfits, penalties and practice payouts', () => {
  const { outfitForPoints, outfitProgress, OUTFIT_POINTS } = require('../../src/ui/neon/player');
  const { shareCard } = require('../../src/game/share');
  test('only DAILY runs add to lifetime daily points (practice and archive never do); never below 0', () => {
    const now = NOON(2026, 11, 26);
    let s = playRun(G.newSave(now), 'daily', now, ALL, mulberry32(3));
    const afterDaily = s.stats.dailyPoints;
    expect(afterDaily).toBe(G.runPoints(s.run!));
    s = G.clearFinishedRun(s);
    s = playRun(s, 'practice', now, ALL, mulberry32(4));
    expect(s.stats.dailyPoints).toBe(afterDaily);
    s = G.clearFinishedRun(s);
    s = playRun(s, 'archive' as any, now, ALL, mulberry32(5), { date: '2026-11-21' });
    expect(s.stats.dailyPoints).toBe(afterDaily);
    s = G.clearFinishedRun(s);
    const next = NOON(2026, 11, 27);
    s = playRun(s, 'daily', next, NONE, mulberry32(6));
    expect(G.runPoints(s.run!)).toBe(0); // all wrong from 0: clipped, never negative
    expect(s.stats.dailyPoints).toBe(afterDaily);
  });
  test('outfit thresholds and progress: wealth (Nov 21 8:01 PM)', () => {
    const { OUTFIT_WEALTH, outfitForWealth } = require('../../src/ui/neon/player');
    expect(OUTFIT_WEALTH).toEqual([0, 750_000, 50_000_000, 10_000_000_000]);
    expect([0, 749_999, 750_000, 49_999_999, 50_000_000, 9_999_999_999, 1e10, 1e13].map((w) => outfitForWealth(w))).toEqual([0, 0, 1, 1, 2, 2, 3, 3]);
    expect(outfitProgress(0)).toMatchObject({ current: 0, next: 1, need: 750_000 });
    expect(outfitProgress(1e11)).toMatchObject({ current: 3, next: null, frac: 1 });
    expect(outfitProgress(1_000, 1)).toMatchObject({ current: 1, next: 2, need: 50_000_000, frac: 0 }); // kept outfit, progress from its start
    expect(outfitProgress(Math.sqrt(750_000 * 50_000_000)).frac).toBeCloseTo(0.5, 5); // log scale
    expect(OUTFIT_POINTS).toEqual([0, 9_000, 27_000, 82_000]); // old points rule: grandfathering only
    expect([0, 8_999, 9_000, 27_000, 82_000].map((p) => outfitForPoints(p))).toEqual([0, 0, 1, 2, 3]);
  });
  test('outfits come from wealth; nothing already unlocked is ever taken away (old points rules, both versions)', () => {
    const { outfitFor } = require('../../src/ui/neon/player');
    const now = NOON(2026, 11, 26);
    // [daily points, fortune, outfit] for saves written before outfits moved to wealth
    const cases: [number, number, number][] = [[0, 0, 0], [6_999, 0, 0], [8_000, 0, 1], [22_000, 0, 2], [70_000, 0, 3], [90_000, 0, 3], [30_000, 0, 2], [0, 800_000, 1], [10_000, 60_000_000, 2]];
    for (const [pts, fortune, want] of cases) {
      const raw: any = JSON.parse(JSON.stringify(G.newSave(now)));
      delete raw.stats.outfitFloor; delete raw.stats.outfitByWealth; raw.stats.dailyPoints = pts; raw.fortune = fortune;
      const s = G.hydrate(raw, now);
      expect(outfitFor(s)).toBe(want);
      expect(s.stats.outfitByWealth).toBe(true);
      expect(G.hydrate(JSON.parse(JSON.stringify(s)), now).stats.outfitFloor).toBe(s.stats.outfitFloor); // stable across reloads
    }
    // a save from the 9K/27K/82K build (floor set, no wealth flag) keeps its points outfit too
    const mid: any = JSON.parse(JSON.stringify(G.newSave(now))); delete mid.stats.outfitByWealth; mid.stats.outfitFloor = 0; mid.stats.dailyPoints = 27_500;
    expect(outfitFor(G.hydrate(mid, now))).toBe(2);
    // a brand-new save: points never unlock outfits, wealth does
    const fresh = G.hydrate(JSON.parse(JSON.stringify(G.newSave(now))), now);
    expect(fresh.stats.outfitFloor).toBe(0);
    expect(outfitFor({ stats: { ...fresh.stats, dailyPoints: 90_000 }, fortune: 0 })).toBe(0);
    expect(outfitFor({ stats: fresh.stats, fortune: 750_000 })).toBe(1);
    // later loads never re-apply the points rule
    const later = G.hydrate(JSON.parse(JSON.stringify({ ...fresh, stats: { ...fresh.stats, dailyPoints: 90_000 } })), now);
    expect(outfitFor(later)).toBe(0);
  });
  test('hydrate raises a stale highestTierSeen up to the current fortune tier (old / partial saves)', () => {
    const now = NOON(2026, 11, 26);
    const raw: any = JSON.parse(JSON.stringify(G.newSave(now)));
    raw.fortune = 21_850;
    raw.highestTierSeen = 0; // as if the field was missing or left at Broke
    const s = G.hydrate(raw, now);
    expect(s.highestTierSeen).toBe(1); // Starter
    expect(s.fortune).toBe(21_850);
    raw.highestTierSeen = 3; // already earned Rich: never taken away
    expect(G.hydrate(raw, now).highestTierSeen).toBe(3);
  });
  test('old saves back-fill lifetime daily points from their daily history', () => {
    const now = NOON(2026, 11, 26);
    const raw: any = JSON.parse(JSON.stringify(G.newSave(now)));
    delete raw.stats.dailyPoints; delete raw.practice;
    raw.daily.history = { '2026-11-18': { points: 600, wealth: 600000, completedAt: 1 }, '2026-11-19': { points: 700, wealth: 700000, completedAt: 2 } };
    const s = G.hydrate(raw, now);
    expect(s.stats.dailyPoints).toBe(1300);
    expect(s.practice).toEqual({ date: null, runs: 0 });
  });
  test('practice pays half, and only the first 3 practice runs of a NY day pay out at all', () => {
    const now = NOON(2026, 11, 26);
    let s = G.clearFinishedRun(playRun(G.newSave(now), 'daily', now, NONE, mulberry32(1)));
    const gains: number[] = [];
    for (let k = 0; k < 5; k++) { const f = s.fortune; s = G.clearFinishedRun(playRun(s, 'practice', now + k * 1000, ALL, mulberry32(10 + k))); gains.push(s.fortune - f); }
    expect(gains[0]).toBeGreaterThan(0); // first 3 runs are eligible; later ones may be $0 once the day wealth ceiling binds
    expect(gains.slice(3)).toEqual([0, 0]);
    expect(s.practice).toEqual(expect.objectContaining({ date: '2026-11-26', runs: 5 }));
    expect(s.practice.bag?.length).toBeGreaterThan(0);
    const tomorrow = NOON(2026, 11, 27);
    s = G.clearFinishedRun(playRun(G.clearFinishedRun(playRun(s, 'daily', tomorrow, NONE, mulberry32(2))), 'practice', tomorrow, ALL, mulberry32(3)));
    expect(s.practice).toEqual(expect.objectContaining({ date: '2026-11-27', runs: 1 }));
  });
  test('share card is spoiler-free and does not include the miss-penalty line', () => {
    const txt = shareCard({ date: '2026-11-26', mode: 'daily', marks: ['right', 'wrong', 'timeout'], points: 150, penalty: 50, streak: 2 });
    expect(txt).toBe('PriceLife Daily #26 💸\n🟩🟥⬛\n150/300\nhttps://pricelife.app');
    expect(txt).not.toContain('Misses');
    expect(txt).not.toMatch(/\$\d/);
  });
});
