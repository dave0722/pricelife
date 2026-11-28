/**
 * Leaderboard: REAL players only (David, Nov 21 2026). There are no computer rivals or generated entries anywhere;
 * every row comes from the Supabase leaderboard (src/leaderboard, supabase/migrations/*_leaderboard_schema.sql).
 */
import { lbApi, Board, Period } from '../leaderboard/api';
export type { Period, Board, BoardRow, BoardMe, LbProfile } from '../leaderboard/api';

export interface LeaderboardProvider {
  getBoard(period: Period, limit?: number): Promise<Board>;
}

export const onlineLeaderboard: LeaderboardProvider = {
  getBoard: (period, limit = 50) => lbApi.board(period, limit),
};
