import * as G from '../../src/game/state';
import { QUESTION_MS, TIMER_GRACE_MS, MAX_POINTS } from '../../src/game/scoring';
import { shareCard, parseChallenge, challengeLink, archiveDates, dailyNumber, dateForNumber, sanitizeName } from '../../src/game/share';
import { TRAVEL_BY_TIER, TRAVEL_LABEL, TRAVEL_ORDER, TRAVEL_MODES, travelModeFor, modesInTier, TIERS } from '../../src/game/tiers';
import { choiceSeed } from '../../src/game/choices';
import { mulberry32 } from '../../src/game/rng';

const NOON = (y: number, m: number, d: number) => Date.UTC(y, m - 1, d, 17);
const T = NOON(2026, 11, 19);
const fresh = () => G.selectCharacter(G.newSave(T), 'max', 'Tester');
function rightChoice(s: G.SaveState) { return G.currentItem(s)!.price; }
function wrongChoice(s: G.SaveState) { return rightChoice(s) * 3; } // typed guess 200% off: -25

describe('20 s question clock', () => {
  test('no speed bonus: a right pick scores 100 at 1 s or 8 s', () => {
    let a = G.startQuestion(G.startRun(fresh(), 'daily', T, mulberry32(1)), T);
    let b = a;
    a = G.submitPick(a, rightChoice(a), T + 1000);
    b = G.submitPick(b, rightChoice(b), T + 8000);
    expect(G.runPoints(a.run!)).toBe(100);
    expect(G.runPoints(b.run!)).toBe(100);
  });
  test('timeout before 20 s throws; at 20 s records a timeout mark with 0 points and resets combo', () => {
    let s = G.startQuestion(G.startRun(fresh(), 'daily', T, mulberry32(1)), T);
    expect(() => G.timeoutQuestion(s, T + QUESTION_MS - 1)).toThrow();
    s = G.timeoutQuestion(s, T + QUESTION_MS);
    const g = s.run!.guesses[0];
    expect(g.pick).toBeNull(); expect(g.timedOut).toBe(true); expect(g.points).toBe(0); /* -25 clipped: the run is at 0 */ expect(g.combo).toBe(0);
    expect(G.runMarks(s.run!)).toEqual(['timeout']);
  });
  test('a typed guess is submitted at the buzzer even if the UI fires late; never before time is up', () => {
    let s = G.startQuestion(G.startRun(fresh(), 'daily', T, mulberry32(1)), T);
    expect(() => G.submitGuess(s, rightChoice(s), T + QUESTION_MS - 1, { atBuzzer: true })).toThrow(/not up/);
    s = G.submitGuess(s, rightChoice(s), T + QUESTION_MS + 5000, { atBuzzer: true });
    expect(s.run!.guesses[0]).toMatchObject({ points: 100, timedOut: false });
  });
  test('a pick arriving after the grace window counts as a timeout even if it is right', () => {
    let s = G.startQuestion(G.startRun(fresh(), 'daily', T, mulberry32(1)), T);
    s = G.submitPick(s, rightChoice(s), T + QUESTION_MS + TIMER_GRACE_MS + 1);
    expect(s.run!.guesses[0].timedOut).toBe(true);
    expect(s.run!.guesses[0].points).toBe(0);
  });
  test('a pick inside the grace window still counts', () => {
    let s = G.startQuestion(G.startRun(fresh(), 'daily', T, mulberry32(1)), T);
    s = G.submitPick(s, rightChoice(s), T + QUESTION_MS + 200);
    expect(s.run!.guesses[0].correct).toBe(true);
    expect(s.run!.guesses[0].points).toBe(100); // no speed bonus
  });
  test('startQuestion is idempotent and survives a save/reload (no free time by refreshing)', () => {
    let s = G.startQuestion(G.startRun(fresh(), 'daily', T, mulberry32(1)), T);
    s = G.startQuestion(s, T + 5000);
    expect(s.run!.qStartedAt).toBe(T);
    const re = G.hydrate(JSON.parse(JSON.stringify(s)), T + 6000);
    expect(G.timeLeftMs(re, T + 6000)).toBe(QUESTION_MS - 6000);
  });
});

describe('daily set, archive and practice', () => {
  test('everyone gets the same 7 items and the same choices for a date', () => {
    const a = G.startRun(fresh(), 'daily', T, mulberry32(1));
    const b = G.startRun(G.newSave(T), 'daily', T, mulberry32(999));
    expect(a.run!.itemIds).toEqual(b.run!.itemIds);
    expect(G.currentChoices(a)!.options).toEqual(G.currentChoices(b)!.options);
  });
  test('archive replays an earlier day with that day’s set and does not touch the streak', () => {
    const day = '2026-11-12';
    let s = fresh();
    const streak0 = s.daily.streak;
    s = G.startRun(s, 'archive', T, mulberry32(3), { date: day });
    const daily12 = G.startRun(G.newSave(NOON(2026, 11, 12)), 'daily', NOON(2026, 11, 12), mulberry32(5));
    expect(s.run!.itemIds).toEqual(daily12.run!.itemIds);
    for (let i = 0, n = s.run!.itemIds.length; i < n; i++) { s = G.submitPick(s, rightChoice(s), T); s = G.nextQuestion(s, T); }
    expect(s.daily.streak).toBe(streak0);
    expect(s.archive[day].best).toBe(700);
    expect(s.daily.history[day]).toBeUndefined();
  });
  test('archive rejects future, pre-launch and (unfinished) today', () => {
    expect(() => G.startRun(fresh(), 'archive', T, Math.random, { date: '2026-11-20' })).toThrow();
    expect(() => G.startRun(fresh(), 'archive', T, Math.random, { date: '2026-10-31' })).toThrow();
    expect(() => G.startRun(fresh(), 'archive', T, Math.random, { date: '2026-11-19' })).toThrow();
  });
  test('archive dates are newest first and exclude today', () => {
    const d = archiveDates('2026-11-19');
    expect(d[0]).toBe('2026-11-18'); expect(d[d.length - 1]).toBe('2026-11-01'); expect(d).toHaveLength(18);
    expect(archiveDates('2026-11-01')).toEqual([]);
  });
  test('practice choices differ from the daily seed', () => {
    const r = { date: '2026-11-19', startedAt: 1, index: 2 };
    expect(choiceSeed({ ...r, mode: 'practice' }, 'x')).not.toBe(choiceSeed({ ...r, mode: 'daily' }, 'x'));
    expect(choiceSeed({ ...r, mode: 'archive' }, 'x')).toBe(choiceSeed({ ...r, mode: 'daily' }, 'x'));
  });
});

describe('share card and challenge links', () => {
  test('share card format: number, squares, score, site URL, no spoilers', () => {
    const txt = shareCard({ date: '2026-11-19', mode: 'daily', marks: ['right', 'right', 'wrong', 'right', 'right', 'timeout', 'right'], points: 480, streak: 5, link: null });
    expect(txt).toBe('PriceLife Daily #19 💸\n🟩🟩🟥🟩🟩⬛🟩\n480/700\nhttps://pricelife.app');
    expect(txt).not.toMatch(/\$\d+\.\d\d/);
  });
  test('daily numbers round-trip from launch', () => {
    expect(dailyNumber('2026-11-01')).toBe(1);
    expect(dateForNumber(19)).toBe('2026-11-19');
  });
  test('challenge link round-trips and sanitizes the name', () => {
    const link = challengeLink('https://x.example/app/?old=1', { date: '2026-11-18', points: 530, name: '<b>Dave</b>!!' });
    expect(link).toBe('https://x.example/app/?c=2026-11-18&s=530&n=bDaveb');
    const r = parseChallenge(link.split('?')[1], '2026-11-19');
    expect(r).toEqual({ ok: true, challenge: { date: '2026-11-18', points: 530, name: 'bDaveb' } });
    expect(sanitizeName('a'.repeat(40))).toHaveLength(16);
  });
  test('parseChallenge rejects future, invalid and pre-launch; clamps the score', () => {
    expect(parseChallenge('?c=2026-11-20', '2026-11-19')).toEqual({ ok: false, reason: 'future' });
    expect(parseChallenge('?c=banana', '2026-11-19')).toEqual({ ok: false, reason: 'invalid' });
    expect(parseChallenge('?c=2026-02-30', '2026-11-19')).toEqual({ ok: false, reason: 'invalid' });
    expect(parseChallenge('?c=2026-10-01', '2026-11-19')).toEqual({ ok: false, reason: 'too-old' });
    expect(parseChallenge('', '2026-11-19')).toEqual({ ok: false, reason: 'none' });
    const r: any = parseChallenge('?c=19&s=999', '2026-11-19');
    expect(r.ok).toBe(true); expect(r.challenge.points).toBeNull();
    expect((parseChallenge('?c=19&s=537', '2026-11-19') as any).challenge.points).toBe(540);
  });
});

describe('travel modes', () => {
  test('10 modes in order on rising wealth thresholds: walk, skateboard, bicycle, moped, SUV, sports car, limo, helicopter, jet, rocket', () => {
    expect(TRAVEL_ORDER).toEqual(['walk', 'skate', 'bike', 'moped', 'suv', 'sports', 'limo', 'heli', 'jet', 'rocket']);
    for (let i = 1; i < TRAVEL_MODES.length; i++) expect(TRAVEL_MODES[i].threshold).toBeGreaterThan(TRAVEL_MODES[i - 1].threshold);
    // respaced evenly along ~8 months of every-other-day play (David, Nov 22 9:25 PM); the skateboard stays in the first session
    expect(TRAVEL_MODES.map((m) => m.threshold)).toEqual([0, 5_000, 600_000, 5_000_000, 40_000_000, 300_000_000, 2_500_000_000, 20_000_000_000, 150_000_000_000, 1_000_000_000_000]);
    expect(TRAVEL_MODES.map((m) => m.label)).toEqual(['Lamborfeeties', 'Skateboard', 'Bicycle', 'Moped scooter', 'SUV', 'Electric GT', 'Stretch limo', 'Chinook', 'Fighter jet', 'Spaceplane']);
  });
  test('one ride per level (Nov 22 10:38 PM): each of the 10 levels starts on its own ride at the same threshold', () => {
    expect(TRAVEL_BY_TIER).toEqual(TRAVEL_ORDER);
    expect(TIERS.map((t) => modesInTier(t.index))).toEqual(TRAVEL_ORDER.map((m) => [m]));
    expect(TIERS.map((t) => [t.name, TRAVEL_LABEL[TRAVEL_BY_TIER[t.index]]])).toEqual([['Broke', 'Lamborfeeties'], ['Starter', 'Skateboard'], ['Getting By', 'Bicycle'], ['Comfortable', 'Moped scooter'], ['Rich', 'SUV'], ['Wealthy', 'Electric GT'], ['Elite', 'Stretch limo'], ['Billionaire', 'Chinook'], ['Mogul', 'Fighter jet'], ['Trillionaire', 'Spaceplane']]);
  });
  test('travelModeFor follows fortune thresholds', () => {
    TRAVEL_MODES.forEach((m, i) => {
      expect(travelModeFor(m.threshold)).toBe(m.mode);
      if (i > 0) expect(travelModeFor(m.threshold - 1)).toBe(TRAVEL_MODES[i - 1].mode);
    });
  });
});

describe('themes', () => {
  test('new saves default to the Neon theme; a chosen theme survives reload; unknown/missing/unchosen themes fall back to Neon', () => {
    expect(G.newSave(T).settings.theme).toBe('neon');
    const s = G.updateSettings(G.newSave(T), { theme: 'sunset' });
    expect(G.hydrate(JSON.parse(JSON.stringify(s)), T).settings.theme).toBe('sunset');
    const raw: any = JSON.parse(JSON.stringify(G.newSave(T))); delete raw.settings.theme;
    expect(G.hydrate(raw, T).settings.theme).toBe('neon');
    raw.settings.theme = 'neon-pink';
    expect(G.hydrate(raw, T).settings.theme).toBe('neon');
    raw.settings.theme = 'black'; // the old default, never picked by the player -> moves to the new default
    expect(G.hydrate(raw, T).settings.theme).toBe('neon');
  });
});

describe('pacing: no travel mode (and so no tier) is ever skipped', () => {
  const { capFortuneGain, travelIndexFor } = require('../../src/game/tiers');
  test('one gain can lift at most one travel mode', () => {
    expect(capFortuneGain(0, 5e12)).toBe(TRAVEL_MODES[2].threshold - 1);                            // walk -> skateboard, stops below bicycle
    expect(capFortuneGain(TRAVEL_MODES[2].threshold, 5e12)).toBe(TRAVEL_MODES[4].threshold - 1);  // bicycle -> moped, stops below compact car
    expect(capFortuneGain(TRAVEL_MODES[7].threshold, 5e12)).toBe(1e12 - 1);                         // helicopter -> jet, stops below the rocket
    expect(capFortuneGain(TRAVEL_MODES[8].threshold, 5e12)).toBe(TRAVEL_MODES[8].threshold + 5e12); // jet -> rocket is one step
    expect(capFortuneGain(1e12, 5e12)).toBe(1e12 + 5e12);                            // top: uncapped
  });
  test('a perfect first daily rides walk -> skateboard -> bicycle -> ... one mode at a time', () => {
    for (const right of [() => true, (i: number) => i % 2 === 0]) {
      let s = G.startRun(fresh(), 'daily', NOON(2026, 11, 26), mulberry32(1));
      const seen: number[] = [0];
      for (let i = 0, n = s.run!.itemIds.length; i < n; i++) {
        s = G.startQuestion(s, NOON(2026, 11, 26)); s = G.submitPick(s, right(i) ? rightChoice(s) : wrongChoice(s), NOON(2026, 11, 26) + 500);
        const m = travelIndexFor(s.fortune);
        expect(m - seen[seen.length - 1]).toBeLessThanOrEqual(1);
        seen.push(m); s = G.nextQuestion(s, NOON(2026, 11, 26));
      }
      if (right(1)) expect(seen).toContain(1); // a perfect first daily already reaches the skateboard
    }
  });
  test('the first exact guess earns $1,260 on foot (100 pts × $1,000 × $0.0063 floor × 2 daily; pace 60 days); the skateboard comes a few picks later', () => {
    let s = G.startQuestion(G.startRun(fresh(), 'daily', T, mulberry32(1)), T);
    s = G.submitPick(s, rightChoice(s), T + 500);
    expect(s.fortune).toBe(1260);
    expect(travelModeFor(s.fortune)).toBe('walk');
  });
});
