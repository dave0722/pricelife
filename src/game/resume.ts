/**
 * Pause / resume in-progress game modes. Pure (no React, no storage) so unit tests can pin the clock.
 *
 * A running question or ladder clock is frozen as remaining milliseconds. Resuming rewrites the start
 * timestamp so the same time is left. Saved sessions are keyed per mode (and NY date) on SaveState.pausedModes.
 */
import { nyDateKey } from './time';
import { questionMsFor } from './scoring';
import { LADDER_MS, REVEAL_PAUSE_MS, ladderTimeLeft } from './ladderRules';
import type { HolRun } from './holRules';
import type { RunState, SaveState } from './state';
import { t } from '../i18n';

export type ResumeKind = 'daily' | 'practice' | 'archive' | 'hol';

export interface PausedHol {
  date: string;
  run: HolRun;
  shown: number;
  /** ms left on the current ask clock; null when the timer was not running (reveal, or not yet started). */
  remainingMs: number | null;
  runCash: number;
  rid: string;
  dirs: ('higher' | 'lower' | null)[];
}

export interface PausedModes {
  daily?: RunState;
  practice?: RunState;
  archive?: RunState;
  hol?: PausedHol;
}

/** Clock display for a Resume button, e.g. 0:08 or 1:12. */
export function formatResumeClock(ms: number): string {
  const s = Math.max(0, Math.ceil(ms / 1000));
  const m = Math.floor(s / 60);
  return `${m}:${(s % 60).toString().padStart(2, '0')}`;
}

/** Home button label: "Resume" or "Resume 0:08" when a timed clock is frozen. */
export function resumeTitle(leftMs: number | null | undefined): string {
  if (leftMs == null || leftMs <= 0) return t('Resume');
  return t('Resume {clock}', { clock: formatResumeClock(leftMs) });
}

export function isRunClockPaused(run: RunState): boolean {
  if (run.ladder) return run.ladder.pausedLeftMs != null;
  return run.qPausedLeftMs != null;
}

/** Milliseconds left on this run's active clock (question or ladder), frozen or live. 0 on a result screen. */
export function runTimeLeftMs(run: RunState, now: number): number {
  if (run.finished) return 0;
  if (run.ladder) {
    if (run.ladder.pausedLeftMs != null) return run.ladder.pausedLeftMs;
    return ladderTimeLeft(run.startedAt, run.ladder.attempts.length, now);
  }
  if (run.guesses.length === run.index + 1) return 0; // result / awaiting next
  if (run.qPausedLeftMs != null) return run.qPausedLeftMs;
  const Q = questionMsFor(run);
  if (run.qStartedAt == null) return Q;
  return Math.max(0, Q - (now - run.qStartedAt));
}

/** Freeze a running clock at `now`. Idempotent if already paused. */
export function pauseRunClock(run: RunState, now: number): RunState {
  if (run.finished) return run;
  if (run.ladder) {
    if (run.ladder.pausedLeftMs != null) return run;
    return { ...run, ladder: { ...run.ladder, pausedLeftMs: ladderTimeLeft(run.startedAt, run.ladder.attempts.length, now) } };
  }
  if (run.guesses.length === run.index + 1) return { ...run, qPausedLeftMs: undefined };
  if (run.qPausedLeftMs != null) return run;
  const Q = questionMsFor(run);
  const left = run.qStartedAt == null ? Q : Math.max(0, Q - (now - run.qStartedAt));
  return { ...run, qPausedLeftMs: left };
}

/** Continue a frozen clock from `now` so the same time remains. Idempotent if not paused. */
export function resumeRunClock(run: RunState, now: number): RunState {
  if (run.finished) return run;
  if (run.ladder && run.ladder.pausedLeftMs != null) {
    const left = run.ladder.pausedLeftMs;
    const startedAt = now + left - LADDER_MS - run.ladder.attempts.length * REVEAL_PAUSE_MS;
    const { pausedLeftMs: _drop, ...ladder } = run.ladder;
    return { ...run, startedAt, ladder: { ...ladder } };
  }
  if (run.qPausedLeftMs != null) {
    const left = run.qPausedLeftMs;
    const Q = questionMsFor(run);
    if (run.qStartedAt == null && left >= Q) return { ...run, qPausedLeftMs: undefined };
    return { ...run, qStartedAt: now - (Q - left), qPausedLeftMs: undefined };
  }
  return run;
}

/** Last-question result (already answered): backing out just goes Home, no Resume. */
export function isFinishedResult(s: SaveState): boolean {
  const run = s.run;
  return !!run && !run.finished && run.guesses.length === run.index + 1 && run.index + 1 >= run.itemIds.length;
}

export function clearStalePaused(paused: PausedModes | undefined, now: number, dailyDoneToday: boolean): PausedModes {
  const today = nyDateKey(now);
  const out: PausedModes = {};
  if (paused?.daily && !paused.daily.finished && paused.daily.date === today && !dailyDoneToday) out.daily = paused.daily;
  if (paused?.practice && !paused.practice.finished && paused.practice.date === today) out.practice = paused.practice;
  if (paused?.archive && !paused.archive.finished) out.archive = paused.archive;
  if (paused?.hol && !paused.hol.run.over && paused.hol.date === today) out.hol = paused.hol;
  return out;
}

/** Park an in-progress `s.run` into pausedModes (clock frozen) and clear the active run. */
export function stashActiveRun(s: SaveState, now: number): SaveState {
  if (!s.run || s.run.finished) return s;
  const paused = pauseRunClock(s.run, now);
  const kind = paused.mode;
  const dailyDone = !!s.daily.history[nyDateKey(now)];
  const pausedModes = clearStalePaused({ ...(s.pausedModes ?? {}), [kind]: paused }, now, dailyDone);
  return { ...s, run: null, pausedModes };
}

/** After a reload, freeze and park any leftover active run so Home can offer Resume with the same time left. */
export function parkActiveRun(s: SaveState, now: number): SaveState {
  if (!s.run || s.run.finished) {
    const dailyDone = !!s.daily.history[nyDateKey(now)];
    const pausedModes = clearStalePaused(s.pausedModes, now, dailyDone);
    return pausedModes === s.pausedModes ? s : { ...s, pausedModes };
  }
  return stashActiveRun(s, now);
}

export function sessionFor(s: SaveState, kind: 'daily' | 'practice' | 'archive'): RunState | undefined {
  if (s.run && !s.run.finished && s.run.mode === kind) return s.run;
  return s.pausedModes?.[kind];
}

export function holSession(s: SaveState): PausedHol | undefined {
  const h = s.pausedModes?.hol;
  return h && !h.run.over ? h : undefined;
}

/** Left on the Home Resume chip; null if this mode has no paused timed clock (e.g. a result screen). */
export function sessionLeftMs(s: SaveState, kind: 'daily' | 'practice' | 'archive', now: number): number | null {
  const run = sessionFor(s, kind);
  if (!run) return null;
  if (!run.ladder && run.guesses.length === run.index + 1) return null;
  return runTimeLeftMs(run, now);
}

/**
 * Higher or Lower resume (David, Nov 25 2026 8:14 AM: "High/low has to have a resume function too").
 * The snapshot taken whenever the player leaves the screen by ANY route (Back button, edge swipe, browser / Android back,
 * switching modes, hiding the tab, reloading). An answer that is mid-reveal is settled first: the run moves on to the
 * next pair, a right answer whose cash was not yet credited is reported in creditStreak (the caller pays it once), and
 * an answer that ended the game returns finished = true (no pause: the game is booked as over).
 */
export interface HolPending { run: HolRun; right: boolean; credited: boolean }
export function holPauseSnapshot(a: {
  date: string; run: HolRun; shown: number; askLeftMs: number | null; runCash: number; rid: string;
  dirs: ('higher' | 'lower' | null)[]; pending: HolPending | null;
}): { pause: PausedHol | null; creditStreak: number | null; finished: boolean; run: HolRun } {
  const p = a.pending;
  const run = p ? p.run : a.run;
  const creditStreak = p && p.right && !p.credited ? p.run.streak : null;
  if (run.over) return { pause: null, creditStreak, finished: true, run };
  return {
    pause: { date: a.date, run, shown: p ? p.run.idx : a.shown, remainingMs: p ? null : a.askLeftMs, runCash: a.runCash, rid: a.rid, dirs: [...a.dirs] },
    creditStreak, finished: false, run,
  };
}
