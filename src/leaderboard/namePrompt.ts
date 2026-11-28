/**
 * Friendly prompt to add a public leaderboard name (David, Nov 23 2026).
 * Shown after a finished game or on the leaderboard when the player has no name
 * or a Player###### placeholder. "Later" stores a local cooldown only — no tracking.
 */
import { t } from '../i18n';
export const NAME_PROMPT_HEADLINE = t('Add a profile name to keep track of your spot on the leaderboard?');
export const NAME_PROMPT_ADD = t('Add Name');
export const NAME_PROMPT_LATER = t('Later');
export const NAME_PROMPT_KEY = 'pricelife.lb.namePrompt.until';
export const NAME_PROMPT_COOLDOWN_MS = 3 * 24 * 60 * 60 * 1000; // 3 days after Later

const PLACEHOLDER = /^Player\d{6}$/;

let shownThisSession = false;

export function isPlaceholderName(name: string | null | undefined): boolean {
  const n = (name ?? '').trim();
  if (!n || n === 'You') return true;
  return PLACEHOLDER.test(n);
}

/** True when the board is missing a real public name (null, empty, You, or Player######). */
export function needsBoardName(boardName: string | null | undefined): boolean {
  return isPlaceholderName(boardName);
}

function storage(): { getItem(k: string): string | null; setItem(k: string, v: string): void; removeItem(k: string): void } | null {
  try { return (globalThis as any).localStorage ?? null; } catch { return null; }
}

export function namePromptCoolingDown(now = Date.now()): boolean {
  if (shownThisSession) return true;
  const raw = storage()?.getItem(NAME_PROMPT_KEY);
  const until = raw ? Number(raw) : 0;
  return Number.isFinite(until) && until > now;
}

export function dismissNamePrompt(now = Date.now()): void {
  shownThisSession = true;
  try { storage()?.setItem(NAME_PROMPT_KEY, String(now + NAME_PROMPT_COOLDOWN_MS)); } catch {}
}

/** Hide for this visit after Add Name (so closing the picker does not immediately re-open the prompt). */
export function markNamePromptShown(): void {
  shownThisSession = true;
}

export function resetNamePromptSession(): void {
  shownThisSession = false;
}

export function shouldShowNamePrompt(opts: {
  boardName?: string | null;
  hidden?: boolean | null;
  optOut?: boolean | null;
  /** When the taken-name picker is already opening, do not stack this prompt. */
  nameTakenOpen?: boolean;
  now?: number;
}): boolean {
  if (opts.hidden || opts.optOut || opts.nameTakenOpen) return false;
  if (!needsBoardName(opts.boardName ?? null)) return false;
  if (namePromptCoolingDown(opts.now)) return false;
  return true;
}

/** First-result name prompt (David, t430u): ask once after the first finished game, never block play. */
export const FIRST_NAME_PROMPT_KEY = 'pricelife.lb.firstNamePrompt';
export const FIRST_NAME_PROMPT_CLAIM = t('Claim');
export const FIRST_NAME_PROMPT_SKIP = t('Not now');
export const FIRST_NAME_PROMPT_JOIN = t('Pick a name to join the leaderboard.');

export type FirstNamePromptFlag = 'shown' | 'skipped' | 'saved';

/** Same real-data rule as today's ladder/daily board: hide unless at least 20 finishes, ranked, and beats someone. */
export const TODAY_PERCENTILE_MIN = 20;

export function todayBeatPercentile(rank: number | null | undefined, count: number | null | undefined): number | null {
  if (rank == null || rank < 1 || count == null || count < TODAY_PERCENTILE_MIN) return null;
  const pct = Math.floor(((count - rank) / count) * 100);
  return pct > 0 ? pct : null;
}

export function firstNamePromptHeadline(pct: number | null | undefined): string {
  if (pct != null && pct > 0) return t('You beat {pct}% today. Pick a name to claim your rank.', { pct });
  return FIRST_NAME_PROMPT_JOIN;
}

export function finishedGameCount(stats: { runs?: number | null; holPlays?: number | null }): number {
  return Math.max(0, Math.floor(Number(stats.runs) || 0)) + Math.max(0, Math.floor(Number(stats.holPlays) || 0));
}

/** True when this just-finished run is the player's first completed solo game (Daily, Road to Riches, Ladder, or High/Low). */
export function isFirstFinishedGame(stats: { runs?: number | null; holPlays?: number | null }): boolean {
  return finishedGameCount(stats) === 1;
}

export function firstNamePromptFlag(): FirstNamePromptFlag | null {
  const raw = (storage()?.getItem(FIRST_NAME_PROMPT_KEY) ?? '').trim();
  if (raw === 'shown' || raw === 'skipped' || raw === 'saved') return raw;
  return null;
}

export function markFirstNamePrompt(flag: FirstNamePromptFlag): void {
  try { storage()?.setItem(FIRST_NAME_PROMPT_KEY, flag); } catch {}
}

export function resetFirstNamePrompt(): void {
  try { storage()?.removeItem(FIRST_NAME_PROMPT_KEY); } catch {}
}

/**
 * Show the inline first-result card only after the first finished game, when the player still has no
 * real public leaderboard name, has not already been offered this prompt, and is not hidden/opted-out.
 * A local profile name that was never claimed on the board still qualifies (prefill it; do not treat it as listed).
 */
export function shouldShowFirstNamePrompt(opts: {
  runs: number;
  holPlays?: number;
  /** Official board nickname if known (last sync / whoami). Not the local profile name. */
  boardName?: string | null;
  /** Name already accepted on the board (e.g. from the persisted profile signature) when last sync is still empty. */
  registeredName?: string | null;
  hidden?: boolean | null;
  optOut?: boolean | null;
}): boolean {
  if (opts.hidden || opts.optOut) return false;
  if (firstNamePromptFlag()) return false;
  if (!isFirstFinishedGame({ runs: opts.runs, holPlays: opts.holPlays })) return false;
  const publicName = !needsBoardName(opts.boardName) ? opts.boardName : (opts.registeredName ?? null);
  if (!needsBoardName(publicName)) return false;
  return true;
}
