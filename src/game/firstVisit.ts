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
