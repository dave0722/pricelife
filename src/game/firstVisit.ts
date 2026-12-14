/**
 * First-visit and post-game helpers (David, t456u / t460u / t619u–t622u).
 * Play Now goes straight to Home with no name gate. Finished runs auto-save
 * wealth to the board. New players (no profile yet) see "Make Profile";
 * returning players do not see that button. The push prompt never appears
 * before the first finished game.
 */
import { t } from '../i18n';
import { isPlaceholderName, needsBoardName, finishedGameCount, isFirstFinishedGame } from '../leaderboard/namePrompt';

export { finishedGameCount, isFirstFinishedGame };

export const SAVE_SCORE_BUTTON = t('Make Profile');
export const SAVE_SCORE_CLAIM = t('Save');
export const SAVE_SCORE_CANCEL = t('Cancel');
export const SAVE_SCORE_HEADLINE = t('Pick a character and a unique name to show on the leaderboard.');

/** Local or already-registered leaderboard identity. Hidden / opted-out players are not asked to save. */
export function hasLeaderboardProfile(opts: {
  onboarded?: boolean | null;
  nickname?: string | null;
  boardName?: string | null;
  registeredName?: string | null;
  hidden?: boolean | null;
  optOut?: boolean | null;
}): boolean {
  if (opts.hidden || opts.optOut) return true;
  if (!needsBoardName(opts.boardName ?? null)) return true;
  if (!needsBoardName(opts.registeredName ?? null)) return true;
  return !!(opts.onboarded && !isPlaceholderName(opts.nickname));
}

export function shouldShowSaveScoreButton(opts: {
  onboarded?: boolean | null;
  nickname?: string | null;
  boardName?: string | null;
  registeredName?: string | null;
  hidden?: boolean | null;
  optOut?: boolean | null;
}): boolean {
  return !hasLeaderboardProfile(opts);
}

/** Push may appear on Home only, and only after the player has finished at least one game. */
export function canShowPushPrompt(opts: { screen: string; finishedGames: number }): boolean {
  return opts.finishedGames >= 1 && opts.screen === 'map';
}

/**
 * Brand-new device on the plain site URL (no query, not a challenge path): skip the Title and
 * drop into Road to Riches at its first price question, on the default starter ride (walk).
 * Returning players (a save or a device identity) and any link with parameters still open on the Title.
 */
export function shouldInstantStartRoad(opts: {
  hasSave: boolean;
  hasIdentity: boolean;
  search?: string;
  pathname?: string;
}): boolean {
  if (opts.hasSave || opts.hasIdentity) return false;
  const path = String(opts.pathname || '/');
  if (/\/challenge(\.html)?\/?$/i.test(path)) return false;
  let q: URLSearchParams;
  try { q = new URLSearchParams(String(opts.search || '').replace(/^\?/, '')); } catch { return false; }
  for (const _ of q.keys()) return false;
  return true;
}

/**
 * `?home` or `?home=1` skips the Title / Play Now screen and opens Home (map)
 * for both new and returning devices. Challenge paths stay on the Title.
 * Other query params without `home` are unchanged (they still open on the Title,
 * except the existing play/ride/challenge routers).
 */
export function shouldOpenHome(opts: { search?: string; pathname?: string } = {}): boolean {
  const path = String(opts.pathname || '/');
  if (/\/challenge(\.html)?\/?$/i.test(path)) return false;
  let q: URLSearchParams;
  try { q = new URLSearchParams(String(opts.search || '').replace(/^\?/, '')); } catch { return false; }
  if (!q.has('home')) return false;
  const v = (q.get('home') || '').trim().toLowerCase();
  return v === '' || v === '1' || v === 'true';
}

/** @deprecated same gate as shouldInstantStartRoad (plain-URL first visit). */
export const shouldInstantStartDaily = shouldInstantStartRoad;
