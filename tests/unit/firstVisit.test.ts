import {
  SAVE_SCORE_BUTTON, SAVE_SCORE_CANCEL, SAVE_SCORE_CLAIM, SAVE_SCORE_HEADLINE,
  canShowPushPrompt, hasLeaderboardProfile, shouldShowSaveScoreButton,
} from '../../src/game/firstVisit';
import { finishedGameCount, isFirstFinishedGame } from '../../src/leaderboard/namePrompt';

describe('Make Profile', () => {
  test('button copy', () => {
    expect(SAVE_SCORE_BUTTON).toBe('Make Profile');
    expect(SAVE_SCORE_CLAIM).toBe('Save');
    expect(SAVE_SCORE_CANCEL).toBe('Cancel');
    expect(SAVE_SCORE_HEADLINE).toMatch(/character/i);
    expect(SAVE_SCORE_HEADLINE).toMatch(/show on the leaderboard/i);
  });

  test('shows only for new players with no leaderboard profile', () => {
    expect(shouldShowSaveScoreButton({ onboarded: false, nickname: 'You' })).toBe(true);
    expect(shouldShowSaveScoreButton({ onboarded: false, nickname: '' })).toBe(true);
    expect(shouldShowSaveScoreButton({ onboarded: true, nickname: 'You' })).toBe(true);
    expect(shouldShowSaveScoreButton({ onboarded: true, nickname: 'Alex' })).toBe(false);
    expect(shouldShowSaveScoreButton({ onboarded: false, nickname: 'You', boardName: 'Alex' })).toBe(false);
    expect(shouldShowSaveScoreButton({ onboarded: false, nickname: 'You', registeredName: 'Dana' })).toBe(false);
    expect(shouldShowSaveScoreButton({ onboarded: false, nickname: 'You', hidden: true })).toBe(false);
    expect(shouldShowSaveScoreButton({ onboarded: false, nickname: 'You', optOut: true })).toBe(false);
  });

  test('hasLeaderboardProfile treats a real claimed name as a profile', () => {
    expect(hasLeaderboardProfile({ onboarded: true, nickname: 'Kay' })).toBe(true);
    expect(hasLeaderboardProfile({ onboarded: false, nickname: 'You' })).toBe(false);
    expect(hasLeaderboardProfile({ boardName: 'Player235774' })).toBe(false);
  });

  test('first finished game still counts a High/Low play', () => {
    expect(isFirstFinishedGame({ runs: 0, holPlays: 1 })).toBe(true);
    expect(finishedGameCount({ runs: 1, holPlays: 0 })).toBe(1);
  });
});

describe('push prompt gate', () => {
  test('never shows before the first finished game, and only on Home', () => {
    expect(canShowPushPrompt({ screen: 'map', finishedGames: 0 })).toBe(false);
    expect(canShowPushPrompt({ screen: 'title', finishedGames: 0 })).toBe(false);
    expect(canShowPushPrompt({ screen: 'summary', finishedGames: 1 })).toBe(false);
    expect(canShowPushPrompt({ screen: 'map', finishedGames: 1 })).toBe(true);
    expect(canShowPushPrompt({ screen: 'map', finishedGames: 3 })).toBe(true);
  });
});
