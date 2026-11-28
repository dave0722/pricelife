import * as G from '../../src/game/state';
import { QUESTION_MS } from '../../src/game/scoring';
import { LADDER_MS, isLadderDay } from '../../src/game/ladderRules';
import {
  clearStalePaused, formatResumeClock, isFinishedResult, parkActiveRun, pauseRunClock,
  resumeRunClock, resumeTitle, runTimeLeftMs, sessionFor, sessionLeftMs, stashActiveRun,
} from '../../src/game/resume';
import { mulberry32 } from '../../src/game/rng';
import { nyDateKey } from '../../src/game/time';

const T = Date.UTC(2026, 10, 19, 17); // 12:00 EST, 2026-11-19
const NEXT_DAY = T + 24 * 3600 * 1000;
const fresh = () => G.newSave(T);

test('formatResumeClock and resume titles', () => {
  expect(formatResumeClock(8000)).toBe('0:08');
  expect(formatResumeClock(72_000)).toBe('1:12');
  expect(formatResumeClock(0)).toBe('0:00');
  expect(resumeTitle(8000)).toBe('Resume 0:08');
  expect(resumeTitle(null)).toBe('Resume');
  expect(resumeTitle(0)).toBe('Resume');
});

test('pausing a Guess Game question freezes the remaining time across hours away', () => {
  let s = G.startQuestion(G.startRun(fresh(), 'practice', T, mulberry32(1)), T);
  expect(G.timeLeftMs(s, T + 3000)).toBe(QUESTION_MS - 3000);
  const paused = pauseRunClock(s.run!, T + 3000);
  expect(paused.qPausedLeftMs).toBe(QUESTION_MS - 3000);
  expect(runTimeLeftMs(paused, T + 3000)).toBe(QUESTION_MS - 3000);
  expect(runTimeLeftMs(paused, T + 3_600_000)).toBe(QUESTION_MS - 3000);
  const live = resumeRunClock(paused, T + 3_600_000);
  expect(live.qPausedLeftMs).toBeUndefined();
  expect(runTimeLeftMs(live, T + 3_600_000)).toBe(QUESTION_MS - 3000);
  expect(runTimeLeftMs(live, T + 3_600_000 + 1000)).toBe(QUESTION_MS - 4000);
});

test('stash + startRun resumes the same practice questions, score, and remaining ms', () => {
  let s = G.startQuestion(G.startRun(fresh(), 'practice', T, mulberry32(2)), T);
  const ids = s.run!.itemIds.slice();
  s = G.submitPick(s, G.currentChoices(s)!.options[0], T + 2000);
  s = G.nextQuestion(s, T + 2500);
  s = G.startQuestion(s, T + 2500);
  s = stashActiveRun(s, T + 2500 + 4000);
  expect(s.run).toBeNull();
  expect(sessionFor(s, 'practice')?.index).toBe(1);
  expect(sessionFor(s, 'practice')?.guesses.length).toBe(1);
  expect(sessionLeftMs(s, 'practice', T + 2500 + 4000)).toBe(QUESTION_MS - 4000);

  const later = T + 60 * 60 * 1000;
  const back = G.startRun(s, 'practice', later, mulberry32(99));
  expect(back.run!.itemIds).toEqual(ids);
  expect(back.run!.index).toBe(1);
  expect(back.run!.guesses.length).toBe(1);
  expect(G.timeLeftMs(back, later)).toBe(QUESTION_MS - 4000);
  expect(back.pausedModes?.practice).toBeUndefined();
});

test('a new NY day clears a stale daily (and yesterday\'s practice) instead of resuming them', () => {
  let s = G.startQuestion(G.startRun(fresh(), 'daily', T, mulberry32(3)), T);
  s = stashActiveRun(s, T + 1000);
  expect(s.pausedModes?.daily).toBeTruthy();
  const cleaned = { ...s, pausedModes: clearStalePaused(s.pausedModes, NEXT_DAY, false) };
  expect(cleaned.pausedModes?.daily).toBeUndefined();

  let p = G.startQuestion(G.startRun(fresh(), 'practice', T, mulberry32(4)), T);
  p = stashActiveRun(p, T + 1000);
  const p2 = G.hydrate(JSON.parse(JSON.stringify(p)), NEXT_DAY);
  expect(p2.pausedModes?.practice).toBeUndefined();
});

test('backing out of a last-question result is flagged as finished (no Resume)', () => {
  let s = G.startRun(fresh(), 'practice', T, mulberry32(5));
  const n = s.run!.itemIds.length;
  for (let i = 0; i < n; i++) {
    s = G.startQuestion(s, T + i * 1000);
    const ch = G.currentChoices(s)!;
    s = G.submitChoice(s, 0, T + i * 1000 + 200);
    if (i < n - 1) s = G.nextQuestion(s, T + i * 1000 + 300);
  }
  expect(G.awaitingNext(s)).toBe(true);
  expect(isFinishedResult(s)).toBe(true);
});

test('parkActiveRun freezes an unsaved mid-question run so Home can offer Resume', () => {
  let s = G.startQuestion(G.startRun(fresh(), 'practice', T, mulberry32(6)), T);
  const parked = parkActiveRun(s, T + 5000);
  expect(parked.run).toBeNull();
  expect(parked.pausedModes?.practice?.qPausedLeftMs).toBe(QUESTION_MS - 5000);
});

test('hydrate keeps a running (unpaused) clock, matching the old no-free-time reload', () => {
  let s = G.startQuestion(G.startRun(fresh(), 'daily', T, mulberry32(1)), T);
  const re = G.hydrate(JSON.parse(JSON.stringify(s)), T + 6000);
  expect(G.timeLeftMs(re, T + 6000)).toBe(QUESTION_MS - 6000);
});

test('ladder pause freezes the 1:30 clock', () => {
  // Find a ladder day at or after launch if 2026-11-19 is not one.
  const date = nyDateKey(T);
  if (!isLadderDay(date)) {
    // Still exercise pauseRunClock on a synthetic ladder run.
    const run: G.RunState = {
      mode: 'daily', date, itemIds: ['x'], index: 0, guesses: [], startedAt: T, finished: false,
      ladder: { attempts: [], at: [] },
    } as any;
    // If item validation would reject this we only test pause math on a hand-built run.
    const paused = pauseRunClock({ ...run, itemIds: run.itemIds }, T + 20_000);
    expect(paused.ladder!.pausedLeftMs).toBe(LADDER_MS - 20_000);
    const live = resumeRunClock(paused, T + 3_600_000);
    expect(runTimeLeftMs(live, T + 3_600_000)).toBe(LADDER_MS - 20_000);
    return;
  }
  let s = G.startRun(fresh(), 'daily', T, mulberry32(8));
  expect(s.run!.ladder).toBeTruthy();
  const paused = pauseRunClock(s.run!, T + 20_000);
  expect(paused.ladder!.pausedLeftMs).toBe(LADDER_MS - 20_000);
  const live = resumeRunClock(paused, T + 90 * 60 * 1000);
  expect(runTimeLeftMs(live, T + 90 * 60 * 1000)).toBe(LADDER_MS - 20_000);
});

test('resuming practice does not increment practice.runs or deal a new bag', () => {
  let s = G.startRun(fresh(), 'practice', T, mulberry32(7));
  expect(s.practice.runs).toBe(1);
  const bag = s.practice.bag?.slice();
  const ids = s.run!.itemIds.slice();
  s = stashActiveRun(G.startQuestion(s, T), T + 1000);
  const back = G.startRun(s, 'practice', T + 5000, mulberry32(99));
  expect(back.practice.runs).toBe(1);
  expect(back.practice.bag).toEqual(bag);
  expect(back.run!.itemIds).toEqual(ids);
});
