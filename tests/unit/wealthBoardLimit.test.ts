import { WEALTH_BOARD_LIMIT } from '../../src/leaderboard/limits';

describe('WEALTH_BOARD_LIMIT', () => {
  it('requests enough All Time wealth rows to list every non-hidden player, not just the top 50', () => {
    expect(WEALTH_BOARD_LIMIT).toBeGreaterThanOrEqual(1000);
  });
});
