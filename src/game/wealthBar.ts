import { nextTier, tierFor, tierProgress } from './tiers';

/** Fortune before this run's already-applied cash was added. Display only. */
export function fortuneBefore(fortune: number, earned: number): number {
  const f = Math.max(0, Math.round(Number(fortune) || 0));
  const e = Math.max(0, Math.round(Number(earned) || 0));
  return Math.max(0, f - e);
}

export function easeOutCubic(u: number): number {
  const t = Math.max(0, Math.min(1, u));
  return 1 - (1 - t) ** 3;
}

/** Fortune along the bar at unit time 0..1, with ease-out cubic. */
export function wealthAt(from: number, to: number, u: number): number {
  return from + (to - from) * easeOutCubic(u);
}

export type WealthBarView = {
  tier: string;
  next: string | null;
  progress: number;
  color: string;
};

/** Labels + 0..1 fill for a fortune. Crossing a tier threshold jumps progress back to 0 and switches names. */
export function wealthBarView(fortune: number): WealthBarView {
  const t = tierFor(fortune);
  const n = nextTier(fortune);
  return { tier: t.name, next: n?.name ?? null, progress: n ? tierProgress(fortune) : 1, color: t.color };
}

export const WEALTH_BAR_DELAY_MS = 420;
export const WEALTH_BAR_DURATION_MS = 1000;
export const WEALTH_BAR_HOL_DELAY_MS = 800;
