/** When a guest may get an auto Player###### board row (David, Dec 1 2026). */
export function shouldMintGuestPlaceholder(opts: {
  openedPage?: boolean;
  startedRun?: boolean;
  answeredQuestion?: boolean;
  finishedOrSubmittedRun?: boolean;
}): boolean {
  return !!(opts.answeredQuestion || opts.finishedOrSubmittedRun);
}

/** True once this save already has real play (an answer or a finished run), so a later boot can still mint. */
export function guestHasPlayed(game: {
  run?: { finished?: boolean; guesses?: unknown[]; ladder?: { attempts?: unknown[] } } | null;
  pausedModes?: { hol?: { dirs?: unknown[] } } | null;
} | null | undefined, holDirs?: unknown[]): boolean {
  const r = game?.run;
  if (r?.finished) return true;
  if (r && Array.isArray(r.guesses) && r.guesses.length > 0) return true;
  if (r && Array.isArray(r.ladder?.attempts) && r.ladder!.attempts!.length > 0) return true;
  if (Array.isArray(game?.pausedModes?.hol?.dirs) && game!.pausedModes!.hol!.dirs!.length > 0) return true;
  if (Array.isArray(holDirs) && holDirs.length > 0) return true;
  return false;
}
