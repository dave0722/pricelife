/** Pure parts of the leaderboard sync queue (no React Native imports, so unit tests can load them). */
import { addDays } from '../game/time';
import { LADDER_PROGRESS_READY } from './progressGates';

export interface SyncState {
  started: Record<string, true>;
  /** 'ok' | 'already' | 'rejected:<code>' | 'nolog' */
  submitted: Record<string, string>;
  doubleWanted: Record<string, true>;
  doubled: Record<string, string>;
  /** Last profile signature the server accepted (name|character|outfit); unset = not registered yet. */
  profileSig?: string;
  /** The player deleted their leaderboard data: nothing is sent until they turn the board back on. */
  optOut?: boolean;
  /** Ladder days whose server start must be refreshed before the score is sent again (the clock was paused past the server's 15 minute window). */
  restart?: Record<string, true>;
  /** Ladder days where that refresh was already tried once (so a server that cannot refresh does not loop). */
  restartTried?: Record<string, true>;
}

export interface ProfileInput { name: string; character: string; outfit: number }
export const profileSig = (p: ProfileInput) => `${p.name}|${p.character}|${p.outfit}`;
/** Per-question points of a stored daily record, or null when the record has no usable log. */
export function perQuestionPoints(rec: { log?: { points?: number }[] } | undefined): number[] | null {
  if (!rec?.log?.length || rec.log.some((x) => typeof x.points !== 'number')) return null;
  return rec.log.map((x) => x.points as number);
}

/** What the sync loop still has to do for the current save (pure; exported for tests). */
export interface Work { profile?: ProfileInput; start?: string; submit?: { day: string; points: number[] | null; /** Daily Price Ladder: the submits (the server replays them) */ ladder?: (string | null)[][] }; /** Mid-game Daily Ladder wealth (LADDER_PROGRESS_READY) */ ladderProgress?: { day: string; attempts: (string | null)[][] }; double?: string }
/**
 * Order: the profile (name + avatar) is registered / refreshed first, then the run start, submission and 2x.
 * Once the player has picked a name (first run or Settings), that name is sent immediately so it shows on the
 * board without waiting for a Daily Run. Opted-out players send nothing.
 */
export function pendingWork(s: SyncState, game: any, today: string, profile?: ProfileInput): Work {
  const window = [today, addDays(today, -1)];
  const run = game.run;
  const out: Work = {};
  if (s.optOut) return out;
  const active = (run && run.mode === 'daily' && window.includes(run.date)) || window.some((d) => !!game.daily?.history?.[d]);
  const usableName = !!(profile && profile.name && profile.name !== 'You');
  const named = !!(usableName && game.profile?.onboarded);
  // Never try to claim the placeholder local name "You" (that blocked Daily start for guests).
  if (profile && usableName && s.profileSig !== profileSig(profile) && (s.profileSig || active || named)) { out.profile = profile; return out; }
  if (run && run.mode === 'daily' && !run.finished && window.includes(run.date) && !s.started[run.date]) out.start = run.date;
  // Mid-game Ladder wealth: after the start is registered, send attempts so far (finish still uses submit when history exists).
  if (LADDER_PROGRESS_READY) {
    const live = (run && run.mode === 'daily' && !run.finished && window.includes(run.date)) ? run
      : (game.pausedModes?.daily && !game.pausedModes.daily.finished && window.includes(game.pausedModes.daily.date) ? game.pausedModes.daily : null);
    if (live && !s.submitted[live.date] && s.started[live.date] && live.ladder && Array.isArray(live.ladder.attempts) && live.ladder.attempts.length) {
      out.ladderProgress = { day: live.date, attempts: live.ladder.attempts };
    }
  }
  for (const d of window) {
    const rec = game.daily?.history?.[d];
    if (rec && !s.submitted[d] && s.restart?.[d] && rec.ladder && Array.isArray(rec.ladder.attempts)) { out.start = d; break; }
    if (rec && !s.submitted[d]) { out.submit = rec.ladder && Array.isArray(rec.ladder.attempts) ? { day: d, points: perQuestionPoints(rec), ladder: rec.ladder.attempts } : { day: d, points: perQuestionPoints(rec) }; break; }
  }
  for (const d of Object.keys(s.doubleWanted)) {
    if (!s.doubled[d] && (s.submitted[d] === 'ok' || s.submitted[d] === 'already') && window.includes(d)) { out.double = d; break; }
  }
  return out;
}


/** What the Ladder result screen tells the player about saving the score. Never silent: failed carries the reason code. */
export type LadderSave = { state: 'saving' } | { state: 'saved' } | { state: 'failed'; code: string };
export function ladderSaveState(s: Pick<SyncState, 'submitted'> | null, day: string, lastError: string | null): LadderSave {
  const v = s?.submitted?.[day];
  if (v === 'ok' || v === 'already') return { state: 'saved' };
  if (v && v.startsWith('rejected:')) return { state: 'failed', code: v.slice('rejected:'.length) };
  if (lastError && lastError !== 'too_fast') return { state: 'failed', code: lastError };
  return { state: 'saving' };
}

/**
 * True while a finished Ladder in the server's window (today / yesterday) is not saved yet. The server's wealth must
 * not overwrite the device then: the Ladder pay is only booked when the submit lands (Nov 28 2026: a rejected submit
 * let the older server wealth wipe the +$28.9M).
 */
export function ladderUnsettled(s: Pick<SyncState, 'submitted' | 'optOut'>, game: any, today: string): boolean {
  if (s.optOut) return false;
  for (const d of [today, addDays(today, -1)]) {
    const rec = game?.daily?.history?.[d];
    if (rec?.ladder && Array.isArray(rec.ladder.attempts)) { const v = s.submitted?.[d]; if (v !== 'ok' && v !== 'already') return true; }
  }
  return false;
}
