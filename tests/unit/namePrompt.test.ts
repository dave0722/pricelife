import * as fs from 'fs';
import * as path from 'path';
import {
  NAME_PROMPT_ADD, NAME_PROMPT_COOLDOWN_MS, NAME_PROMPT_HEADLINE, NAME_PROMPT_KEY, NAME_PROMPT_LATER,
  FIRST_NAME_PROMPT_CLAIM, FIRST_NAME_PROMPT_JOIN, FIRST_NAME_PROMPT_KEY, FIRST_NAME_PROMPT_SKIP,
  dismissNamePrompt, isPlaceholderName, markNamePromptShown, needsBoardName,
  resetNamePromptSession, shouldShowNamePrompt,
  firstNamePromptFlag, firstNamePromptHeadline, finishedGameCount, isFirstFinishedGame,
  markFirstNamePrompt, resetFirstNamePrompt, shouldShowFirstNamePrompt, todayBeatPercentile,
} from '../../src/leaderboard/namePrompt';

const ALLTIME_SQL = fs.readFileSync(path.join(__dirname, '../../supabase/migrations/20261123050000_alltime_all_players.sql'), 'utf8');

describe('name prompt', () => {
  const store: Record<string, string> = {};
  beforeEach(() => {
    resetNamePromptSession();
    for (const k of Object.keys(store)) delete store[k];
    resetFirstNamePrompt();
    (globalThis as any).localStorage = {
      getItem: (k: string) => store[k] ?? null,
      setItem: (k: string, v: string) => { store[k] = String(v); },
      removeItem: (k: string) => { delete store[k]; },
    };
  });

  test('headline and buttons are the copy David asked for', () => {
    expect(NAME_PROMPT_HEADLINE).toBe('Add a profile name to keep track of your spot on the leaderboard?');
    expect(NAME_PROMPT_ADD).toBe('Add Name');
    expect(NAME_PROMPT_LATER).toBe('Later');
  });

  test('placeholder names: missing, You, and Player######', () => {
    expect(isPlaceholderName(null)).toBe(true);
    expect(isPlaceholderName('')).toBe(true);
    expect(isPlaceholderName('You')).toBe(true);
    expect(isPlaceholderName('Player235774')).toBe(true);
    expect(isPlaceholderName('Player353964')).toBe(true);
    expect(isPlaceholderName('Dave')).toBe(false);
    expect(isPlaceholderName('El Wumbo')).toBe(false);
    expect(isPlaceholderName('Player12')).toBe(false);
  });

  test('needs a board name only when the public name is missing or a placeholder', () => {
    expect(needsBoardName(null)).toBe(true);
    expect(needsBoardName('Player140587')).toBe(true);
    expect(needsBoardName('Amanda')).toBe(false);
  });

  test('shows for unnamed or placeholder players, not for a real name or a hidden/opted-out player', () => {
    expect(shouldShowNamePrompt({ boardName: null })).toBe(true);
    expect(shouldShowNamePrompt({ boardName: 'Player235774' })).toBe(true);
    expect(shouldShowNamePrompt({ boardName: 'Kay' })).toBe(false);
    expect(shouldShowNamePrompt({ boardName: null, hidden: true })).toBe(false);
    expect(shouldShowNamePrompt({ boardName: null, optOut: true })).toBe(false);
    expect(shouldShowNamePrompt({ boardName: 'Player235774', nameTakenOpen: true })).toBe(false);
  });

  test('Later writes a local cooldown and does not show again until it ends', () => {
    const now = 1_000_000;
    dismissNamePrompt(now);
    expect(Number(store[NAME_PROMPT_KEY])).toBe(now + NAME_PROMPT_COOLDOWN_MS);
    resetNamePromptSession();
    expect(shouldShowNamePrompt({ boardName: null, now: now + 1000 })).toBe(false);
    resetNamePromptSession();
    expect(shouldShowNamePrompt({ boardName: null, now: now + NAME_PROMPT_COOLDOWN_MS + 1 })).toBe(true);
  });

  test('Add Name hides the prompt for the rest of the session without requiring a new cooldown read', () => {
    markNamePromptShown();
    expect(shouldShowNamePrompt({ boardName: null })).toBe(false);
  });
});

describe('first-result name prompt (t430u)', () => {
  const store: Record<string, string> = {};
  beforeEach(() => {
    for (const k of Object.keys(store)) delete store[k];
    (globalThis as any).localStorage = {
      getItem: (k: string) => store[k] ?? null,
      setItem: (k: string, v: string) => { store[k] = String(v); },
      removeItem: (k: string) => { delete store[k]; },
    };
    resetFirstNamePrompt();
  });

  test('copy: claim / not now, and headline with a real percentile or the join line', () => {
    expect(FIRST_NAME_PROMPT_CLAIM).toBe('Claim');
    expect(FIRST_NAME_PROMPT_SKIP).toBe('Not now');
    expect(firstNamePromptHeadline(87)).toBe('You beat 87% today. Pick a name to claim your rank.');
    expect(firstNamePromptHeadline(null)).toBe(FIRST_NAME_PROMPT_JOIN);
    expect(firstNamePromptHeadline(0)).toBe(FIRST_NAME_PROMPT_JOIN);
    expect(firstNamePromptHeadline(undefined)).toBe(FIRST_NAME_PROMPT_JOIN);
  });

  test('today percentile uses real ranks only: hide under 20, unranked, or 0%', () => {
    expect(todayBeatPercentile(3, 24)).toBe(87);
    expect(todayBeatPercentile(1, 20)).toBe(95);
    expect(todayBeatPercentile(20, 20)).toBeNull();
    expect(todayBeatPercentile(3, 19)).toBeNull();
    expect(todayBeatPercentile(null, 24)).toBeNull();
    expect(todayBeatPercentile(0, 24)).toBeNull();
    expect(todayBeatPercentile(1, null)).toBeNull();
  });

  test('first finished game is runs + High/Low plays === 1 (this result already counted)', () => {
    expect(finishedGameCount({ runs: 0, holPlays: 0 })).toBe(0);
    expect(isFirstFinishedGame({ runs: 1 })).toBe(true);
    expect(isFirstFinishedGame({ runs: 0, holPlays: 1 })).toBe(true);
    expect(isFirstFinishedGame({ runs: 1, holPlays: 0 })).toBe(true);
    expect(isFirstFinishedGame({ runs: 2 })).toBe(false);
    expect(isFirstFinishedGame({ runs: 1, holPlays: 1 })).toBe(false);
    expect(isFirstFinishedGame({ runs: 0, holPlays: 0 })).toBe(false);
  });

  test('shows after the first game when there is no public board name, even if a local name was never claimed', () => {
    expect(shouldShowFirstNamePrompt({ runs: 1, boardName: null })).toBe(true);
    expect(shouldShowFirstNamePrompt({ runs: 1, boardName: 'You' })).toBe(true);
    expect(shouldShowFirstNamePrompt({ runs: 1, boardName: 'Player235774' })).toBe(true);
    expect(shouldShowFirstNamePrompt({ runs: 0, holPlays: 1, boardName: null })).toBe(true);
  });

  test('does not show when a real board name is already listed, or registered under a real name', () => {
    expect(shouldShowFirstNamePrompt({ runs: 1, boardName: 'Kay' })).toBe(false);
    expect(shouldShowFirstNamePrompt({ runs: 1, boardName: null, registeredName: 'Dana' })).toBe(false);
    expect(shouldShowFirstNamePrompt({ runs: 1, boardName: 'Player140587', registeredName: 'Dana' })).toBe(false);
  });

  test('does not invent a show for a second game, a hidden player, or an opted-out player', () => {
    expect(shouldShowFirstNamePrompt({ runs: 2, boardName: null })).toBe(false);
    expect(shouldShowFirstNamePrompt({ runs: 0, holPlays: 0, boardName: null })).toBe(false);
    expect(shouldShowFirstNamePrompt({ runs: 1, boardName: null, hidden: true })).toBe(false);
    expect(shouldShowFirstNamePrompt({ runs: 1, boardName: null, optOut: true })).toBe(false);
  });

  test('skip is remembered locally and the prompt does not auto-show again', () => {
    expect(shouldShowFirstNamePrompt({ runs: 1, boardName: null })).toBe(true);
    markFirstNamePrompt('skipped');
    expect(store[FIRST_NAME_PROMPT_KEY]).toBe('skipped');
    expect(firstNamePromptFlag()).toBe('skipped');
    expect(shouldShowFirstNamePrompt({ runs: 1, boardName: null })).toBe(false);
  });

  test('shown or saved flags also stop auto-showing', () => {
    markFirstNamePrompt('shown');
    expect(shouldShowFirstNamePrompt({ runs: 1, boardName: null })).toBe(false);
    resetFirstNamePrompt();
    markFirstNamePrompt('saved');
    expect(shouldShowFirstNamePrompt({ runs: 1, boardName: null })).toBe(false);
  });
});

describe('all-time wealth board migration', () => {
  test('lists every non-hidden player, including $0 and unnamed, and keeps a display-name fallback', () => {
    expect(ALLTIME_SQL).toContain('from leaderboard.players p');
    expect(ALLTIME_SQL).toContain('left join leaderboard.wealth w');
    expect(ALLTIME_SQL).toContain("p_period = 'all'");
    expect(ALLTIME_SQL).toContain('not p.hidden');
    expect(ALLTIME_SQL).toContain('leaderboard.board_name');
    expect(ALLTIME_SQL).toContain("'Player'");
    expect(ALLTIME_SQL).not.toMatch(/where s\.val > 0 and p\.nickname is not null/);
  });
});
