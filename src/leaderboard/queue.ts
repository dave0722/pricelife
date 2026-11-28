/** Pure parts of the leaderboard sync queue (no React Native imports, so unit tests can load them). */
import { addDays } from '../game/time';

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
}

export interface ProfileInput { name: string; character: string; outfit: number }
export const profileSig = (p: ProfileInput) => `${p.name}|${p.character}|${p.outfit}`;
/** Per-question points of a stored daily record, or null when the record has no usable log. */
export function perQuestionPoints(rec: { log?: { points?: number }[] } | undefined): number[] | null {
  if (!rec?.log?.length || rec.log.some((x) => typeof x.points !== 'number')) return null;
  return rec.log.map((x) => x.points as number);
}

/** What the sync loop still has to do for the current save (pure; exported for tests). */
export interface Work { profile?: ProfileInput; start?: string; submit?: { day: string; points: number[] | null; /** Daily Price Ladder: the submits (the server replays them) */ ladder?: (string | null)[][] }; double?: string }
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
  const named = !!(profile && game.profile?.onboarded && profile.name && profile.name !== 'You');
  if (profile && s.profileSig !== profileSig(profile) && (s.profileSig || active || named)) { out.profile = profile; return out; }
  if (run && run.mode === 'daily' && !run.finished && window.includes(run.date) && !s.started[run.date]) out.start = run.date;
  for (const d of window) {
    const rec = game.daily?.history?.[d];
    if (rec && !s.submitted[d]) { out.submit = rec.ladder && Array.isArray(rec.ladder.attempts) ? { day: d, points: perQuestionPoints(rec), ladder: rec.ladder.attempts } : { day: d, points: perQuestionPoints(rec) }; break; }
  }
  for (const d of Object.keys(s.doubleWanted)) {
    if (!s.doubled[d] && (s.submitted[d] === 'ok' || s.submitted[d] === 'already') && window.includes(d)) { out.double = d; break; }
  }
  return out;
}

