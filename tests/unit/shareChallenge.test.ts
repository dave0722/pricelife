import { holChallengeLink, parseHolChallenge, h2hOutcome, challengeLink, parseChallenge } from '../../src/game/share';
import { newHolRunSeeded, holAnswer, holNextRng, newHolSeed } from '../../src/game/holRules';
import { HOL_POOL, holItem } from '../../src/game/holPool';
import { cardTexts, paintCard, CARD_W, CARD_H } from '../../src/game/shareCard';
import { ladderCardSpec, dailyCardSpec, holCardSpec, roadCardSpec, h2hCardSpec, cardShareText } from '../../src/game/cardSpecs';

describe('Higher or Lower challenge links', () => {
  test('round-trip seed, score and name', () => {
    const link = holChallengeLink('https://pricelife.app/challenge', { seed: 3735928559, points: 12, name: 'Dave P!' });
    expect(link).toBe('https://pricelife.app/challenge?h=1ps9wxb&s=12&n=Dave+P');
    const r = parseHolChallenge(link.split('?')[1]);
    expect(r).toEqual({ ok: true, challenge: { seed: 3735928559, points: 12, name: 'Dave P' } });
  });
  test('bad seeds are rejected, missing param is none, bad score is dropped', () => {
    expect(parseHolChallenge('?c=2026-11-29')).toEqual({ ok: false, reason: 'none' });
    expect(parseHolChallenge('?h=ZZZ')).toEqual({ ok: false, reason: 'invalid' });
    expect(parseHolChallenge('?h=zzzzzzz')).toEqual({ ok: false, reason: 'invalid' }); // > 2^32
    expect(parseHolChallenge('?h=abc&s=12345')).toMatchObject({ ok: true, challenge: { points: null } });
  });
  test('daily challenge links still round-trip on /challenge', () => {
    const link = challengeLink('https://pricelife.app/challenge', { date: '2026-11-29', points: 750, name: 'Sam' });
    const r = parseChallenge(link.split('?')[1], '2026-11-29');
    expect(r).toEqual({ ok: true, challenge: { date: '2026-11-29', points: 750, name: 'Sam' } });
  });
});

describe('seeded Higher or Lower chain', () => {
  const play = (seed: number, pick: (i: number) => 'higher' | 'lower' | null, steps = 12) => {
    let run = newHolRunSeeded(HOL_POOL, seed);
    for (let i = 0; i < steps && !run.over; i++) run = holAnswer(run, pick(i), holItem, HOL_POOL, holNextRng(run)).run;
    return run;
  };
  test('same seed = same items, whatever the answers', () => {
    const a = play(42, () => 'higher', 2); const b = play(42, () => 'lower', 2);
    expect(a.ids.slice(0, 4)).toEqual(b.ids.slice(0, 4));
    const right = play(777, () => null, 2);
    expect(right.ids.length).toBeGreaterThanOrEqual(3);
    expect(right.seed).toBe(777);
  });
  test('different seeds give different chains; items are never repeated', () => {
    const a = newHolRunSeeded(HOL_POOL, 1); const b = newHolRunSeeded(HOL_POOL, 2);
    expect(a.ids.join() === b.ids.join()).toBe(false);
    const long = play(9, () => null, 3);
    expect(new Set(long.ids).size).toBe(long.ids.length);
  });
  test('perfect replays follow the exact same chain', () => {
    const seed = newHolSeed(() => 0.5);
    const pickRight = (run: ReturnType<typeof newHolRunSeeded>) => (holItem(run.ids[run.idx + 1])!.price > holItem(run.ids[run.idx])!.price ? 'higher' : 'lower');
    const go = () => { let run = newHolRunSeeded(HOL_POOL, seed); for (let i = 0; i < 15; i++) run = holAnswer(run, pickRight(run), holItem, HOL_POOL, holNextRng(run)).run; return run; };
    const x = go(); const y = go();
    expect(x.ids).toEqual(y.ids); expect(x.score).toBe(15);
  });
});

describe('share cards: clean and punchy', () => {
  test('at most 3 text elements plus the logo block, all from the inputs', () => {
    const specs = [
      ladderCardSpec({ number: 8, right: 5, total: 6, timeMs: 42_000 }),
      dailyCardSpec({ label: 'Daily #3', right: 9, total: 10, points: 880, fastestMs: 1830 }),
      holCardSpec({ score: 12, bestStreak: 7 }),
      roadCardSpec({ earned: '$64,000', answered: 10, total: 10, best: 'LEGENDARY' }),
      h2hCardSpec({ tag: 'Higher or Lower', outcome: 'win', me: 12, them: 9, opponent: 'Sam' }),
    ];
    for (const s of specs) expect(cardTexts(s).texts.length).toBeLessThanOrEqual(3);
    expect(specs[0]).toMatchObject({ headline: '5/6', stat: 'Done in 0:42' });
    expect(specs[1]).toMatchObject({ headline: '9/10', stat: 'Fastest right answer: 1.8s' });
    expect(specs[2]).toMatchObject({ headline: '12', stat: '7 right in a row' });
    expect(specs[4]).toMatchObject({ headline: 'WIN', stat: '12 – 9 vs Sam', accent: 'win' });
    expect(cardShareText(specs[2], 'https://x/challenge?h=1')).toContain('https://x/challenge?h=1');
  });
  test('perfect ladder goes gold; outcomes map to WIN / LOSE / TIE', () => {
    expect(ladderCardSpec({ number: 1, right: 6, total: 6, timeMs: 30_000 })).toMatchObject({ accent: 'gold', stat: 'Perfect ladder in 0:30' });
    expect(h2hOutcome(3, 5)).toBe('loss'); expect(h2hOutcome(5, 5)).toBe('tie'); expect(h2hOutcome(6, 5)).toBe('win');
    expect(h2hCardSpec({ tag: 't', outcome: 'loss', me: 1, them: 2, opponent: null })).toMatchObject({ headline: 'LOSE', stat: '1 – 2', punch: 'Rematch?' });
  });
  test('paints onto a 2D context without throwing', () => {
    const calls: string[] = [];
    const grad = { addColorStop: () => {} };
    const ctx: any = new Proxy({ measureText: (t: string) => ({ width: t.length * 10 }), createLinearGradient: () => grad, createRadialGradient: () => grad, fillText: (t: string) => calls.push(t) }, {
      get: (o: any, k) => (k in o ? o[k] : () => {}), set: () => true,
    });
    paintCard(ctx, holCardSpec({ score: 12, bestStreak: 7 }), CARD_W, CARD_H);
    expect(calls).toEqual(expect.arrayContaining(['PRICE', 'LIFE', '12', '7 right in a row', 'Beat me.', 'pricelife.app']));
  });
});

import { roadChallengeLink, parseRoadChallenge, roadChallengeScore, roadDriveRng, challengeDone, markChallengeDone, roadDoneKey } from '../../src/game/roadChallenge';
import { ROAD_POOL_ITEMS } from '../../src/road/items';
import { createPhase, stepPhase, coinLayoutKey, coinsPassed, coinsTaken, coinSpacing, coinApproachMps } from '../../src/road/coins';

describe('Road to Riches challenge', () => {
  const items = ROAD_POOL_ITEMS.slice(5, 15).map((i) => i.id);
  test('link round-trips seed, items, lent ride + levels, score and name', () => {
    const link = roadChallengeLink('https://pricelife.app/challenge', { seed: 123456789, items, ride: 'jet', engine: 3, time: 2, points: 742, name: 'Sam' })!;
    const r = parseRoadChallenge(link.split('?')[1]);
    expect(r).toEqual({ ok: true, challenge: { seed: 123456789, items, ride: 'jet', engine: 3, time: 2, points: 742, name: 'Sam' } });
    expect(parseRoadChallenge('?r=abc&i=zzz&v=jet&p=00').ok).toBe(false);
    expect(parseRoadChallenge('?r=abc&i=' + link.split('i=')[1].split('&')[0] + '&v=ufo&p=00').ok).toBe(false);
  });
  test('score is skill only: accuracy (700) + coin share (300)', () => {
    const g = Array.from({ length: 10 }, () => ({ pctOff: 10 }));
    expect(roadChallengeScore(g, 10, 40, 50)).toMatchObject({ score: 630 + 240, avgOff: 10, coins: 40, passed: 50 });
    expect(roadChallengeScore([{ pctOff: null, timedOut: true }], 10, 0, 0).score).toBe(0);
    expect(roadChallengeScore(Array.from({ length: 10 }, () => ({ pctOff: 0 })), 10, 30, 30).score).toBe(1000);
  });
  test('same seed + drive = same coin layout, on any player state (coin value never moves a coin)', () => {
    for (const ride of ['walk', 'jet'] as const) {
      const lay = (value: number) => { const s = createPhase({ travel: 500, spacing: coinSpacing(ride, 2), speedMps: coinApproachMps(ride, 2), value, rand: roadDriveRng(99, 3), boost: true }); return coinLayoutKey(s, 40); };
      expect(lay(10)).toBe(lay(5_000_000));
    }
    const a = createPhase({ travel: 0, spacing: 8, speedMps: 30, value: 10, rand: roadDriveRng(99, 3) });
    const b = createPhase({ travel: 0, spacing: 8, speedMps: 30, value: 10, rand: roadDriveRng(99, 4) });
    expect(coinLayoutKey(a)).not.toBe(coinLayoutKey(b));
  });
  test('coins available per drive are fixed by distance: same whatever the steering, frame timing, boost or a cut-short drive', () => {
    const run = (steer: number, dt: number, speed: number, cutAt = Infinity, boost = false) => {
      const r = roadDriveRng(7, 0); const s = createPhase({ travel: 0, spacing: 8, speedMps: 30, value: 10, rand: r, boost });
      for (let i = 0; i < 20000 && !s.ended && s.elapsedMs < cutAt; i++) stepPhase(s, dt, speed, steer + Math.sin(i / 7) * 0.5, { rand: r });
      return { passed: coinsPassed(s, r), got: coinsTaken(s), ended: s.ended, key: coinLayoutKey(createPhase({ travel: 0, spacing: 8, speedMps: 30, value: 10, rand: roadDriveRng(7, 0) })) };
    };
    const base = run(-1, 16, 30);
    expect(base.ended).toBe(true); expect(base.passed).toBeGreaterThan(20);
    for (const o of [run(1, 16, 30), run(0, 33, 30), run(-1, 8, 36), run(1, 50, 26), run(-1, 16, 30, 6000)]) {
      expect(o.passed).toBe(base.passed); expect(o.got).toBeLessThanOrEqual(o.passed); expect(o.key).toBe(base.key);
    }
    // a boost drive: taking the boost coin (it stretches the road ahead) or missing it leaves the set the same
    const boosts = [-1, -0.5, 0, 0.5, 1].map((st) => { const r = roadDriveRng(9, 0); const s = createPhase({ travel: 0, spacing: 8, speedMps: 30, value: 10, rand: r, boost: true }); for (let i = 0; i < 20000 && !s.ended; i++) stepPhase(s, 16, s.boosted ? 30 * 1.6 : 30, st, { rand: r }); return { passed: coinsPassed(s, r), boosted: s.boosted }; });
    expect(new Set(boosts.map((b) => b.passed)).size).toBe(1);
  });
  test('finished links are remembered locally', () => {
    expect(challengeDone(roadDoneKey(5))).toBe(false); markChallengeDone(roadDoneKey(5)); expect(challengeDone(roadDoneKey(5))).toBe(true);
  });
});
