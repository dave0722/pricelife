import type { SaveState } from '../../game/state';
/**
 * Character upgrades (ripped white tee -> collared shirt -> suit -> king: cape + crown) unlock with WEALTH: the fortune shown
 * in the header (David, Nov 21 2026 8:01 PM: "Make outfits unlock with wealth instead of points").
 * Thresholds keep the old points pace (tests/sim/pacing.ts, real game code): a strong player gets outfit 2 in ~2 weeks,
 * the Suit in ~1 month and the crown in ~3 months; an average player takes longer.
 * Outfits a save had already unlocked under the old Daily-points rule are kept for good (stats.outfitFloor, raised once in
 * hydrate() when stats.outfitByWealth is first set).
 */
export const OUTFIT_WEALTH = [0, 750_000, 50_000_000, 10_000_000_000];
/** The old Daily-points thresholds (Nov 20 11:43 AM), used only to grandfather outfits on older saves. */
export const OUTFIT_POINTS = [0, 9_000, 27_000, 82_000];
/** The pre-Nov-20 11:43 AM thresholds, used only to grandfather outfits on older saves. */
export const LEGACY_OUTFIT_POINTS = [0, 7_000, 21_000, 63_000];
export const OUTFIT_NAMES = ['Ripped White Tee', 'Collared Shirt', 'Suit', 'King'];
export function outfitForPoints(dailyPoints: number, table: readonly number[] = OUTFIT_POINTS) { let o = 0; table.forEach((p, i) => { if (dailyPoints >= p) o = i; }); return o; }
export function outfitForWealth(fortune: number) { const f = Number.isFinite(fortune) ? fortune : 0; let o = 0; OUTFIT_WEALTH.forEach((w, i) => { if (f >= w) o = i; }); return o; }
/** Outfit for a save: by its wealth (fortune), never below an outfit it already earned (stats.outfitFloor). */
export function outfitFor(s: { stats: { outfitFloor?: number }; fortune?: number }) { return Math.max(s.stats.outfitFloor ?? 0, outfitForWealth(s.fortune ?? 0)); }
/** Progress toward the next outfit: { next index | null, have, need, frac } in dollars of wealth. `floor` = an outfit already earned (kept). */
export function outfitProgress(fortune: number, floor = 0) {
  const o = Math.max(floor, outfitForWealth(fortune)); const next = o + 1 < OUTFIT_WEALTH.length ? o + 1 : null;
  if (next == null) return { current: o, next: null, have: fortune, need: OUTFIT_WEALTH[o], frac: 1 };
  const lo = Math.max(1, OUTFIT_WEALTH[o]), hi = OUTFIT_WEALTH[next];
  // log scale, like the Journey bar: each outfit is a 50-100x jump in wealth
  const frac = Math.max(0, Math.min(1, (Math.log10(Math.max(1, fortune)) - Math.log10(lo)) / (Math.log10(hi) - Math.log10(lo))));
  return { current: o, next, have: fortune, need: hi, frac };
}
/** Player level from lifetime points: level L needs 400 * L * (L + 1) / 2 points in total. */
export function levelInfo(points: number) {
  let L = 1; const need = (l: number) => 200 * l * (l + 1);
  while (points >= need(L)) L++;
  const lo = L > 1 ? need(L - 1) : 0, hi = need(L);
  return { level: L, xp: points, lo, hi, frac: (points - lo) / (hi - lo) };
}
export function dailyWins(s: SaveState) { return Object.values(s.daily.history).filter((r) => r.points > 0).length; }
