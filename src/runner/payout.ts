/**
 * RR runner payouts through the EXISTING server path only (decision 2026-12-12): lb_road_submit scores every answered item
 * server-side (band points from the pick vs showdown.items price), applies the practice pay factor, the right-answer bonus,
 * the coin clamp (road.max_coins) and run-id anti-replay, and records the run in wealth_events. The client never writes wealth.
 * A run that ends early (out of lives) is still submitted for the answers already given (same as Classic) when
 * payIncomplete is on; there is no separate completion bonus on that path. Preview builds cannot call write RPCs (rpcAllowed).
 */
import { lbApi } from '../leaderboard/api';
import { rpcAllowed, IS_PREVIEW } from '../config/preview';
import type { Round } from './engine';

export const RUNNER_CONFIG = {
  /** pay the server-scored correct answers of a run that ended before question 10 (Classic does) */
  payIncomplete: true,
  /** ride id sent to lb_road_submit (on foot = Lamborfeeties); its road.max_coins caps the coin credit server-side */
  ride: 'walk',
};
export interface RunnerPayout { status: 'ok' | 'skipped' | 'offline' | 'error' | 'already'; earned: number; label: string }

export async function submitRunnerRun(runId: string, R: Round): Promise<RunnerPayout> {
  const done = R.answered >= 10;
  if (!R.items.length) return { status: 'skipped', earned: 0, label: 'No questions answered' };
  if (!done && !RUNNER_CONFIG.payIncomplete) return { status: 'skipped', earned: 0, label: 'Incomplete run' };
  // QA (preview builds only, folded away on prod): a local mock of lb_road_submit receives the exact RPC arguments; nothing reaches Supabase
  const qaMock = IS_PREVIEW ? (globalThis as any).__rrSubmitMock : null;
  if (qaMock) { try { const r: any = await qaMock({ p_run: runId, p_items: R.items.slice(0, 10), p_picks: R.picks.slice(0, 10), p_ride: RUNNER_CONFIG.ride, p_coins: Math.max(0, Math.floor(R.coins)) }); return { status: 'ok', earned: Number(r?.earned) || 0, label: 'QA mock' }; } catch (e: any) { return { status: 'error', earned: 0, label: String(e?.message || e).slice(0, 60) }; } }
  if (!rpcAllowed('lb_road_submit')) return { status: 'offline', earned: 0, label: 'Preview: not booked' };
  try {
    const r: any = await lbApi.roadSubmit(runId, R.items.slice(0, 10), R.picks.slice(0, 10), RUNNER_CONFIG.ride, R.coins);
    if (r?.status === 'already') return { status: 'already', earned: 0, label: 'Already booked' };
    return { status: 'ok', earned: Number(r?.earned) || 0, label: '' };
  } catch (e: any) { return { status: 'error', earned: 0, label: String(e?.message || e).slice(0, 60) }; }
}
