/**
 * What the three ride upgrades DO, as pure functions (unit-tested; scene.ts and RoadScreen.tsx use them):
 * POWER raises the cruise / top speed, BOOST is a visible burst on Rare+ answers, GOLD (glow / wheels / rims / trim)
 * turns the ride more gold every level with a real glow (David, Nov 25 2026 4:29 PM: "I need the gold glow to work").
 */
export const GOLD_MAX = 5;
/** materials that are wheels / rims / trim on the CC0 ride models (gold first, before the body turns gold) */
export const GOLD_TRIM_RE = /rim_paint|rim_machined|hub|alloy|^rim$|chrome|anod|bolt|spoke/;
export interface GoldPlan {
  /** how far the body paint is mixed toward gold (0..1) */ body: number;
  /** wheels / rims / trim (or the runner's sneakers) are gold */ trim: boolean;
  /** strength of the gold glow: aura, light, emissive and rim light (0..1) */ glow: number;
  /** orbiting gold sparkles */ sparkles: number;
  /** solid gold metal at the top level */ solid: boolean;
}
/** one clear visible step per level; level 1 is always visible (gold trim + a soft glow), even on rides whose trim is hidden */
export function goldPlan(level: number, hasTrim: boolean): GoldPlan {
  const l = Math.max(0, Math.min(GOLD_MAX, Math.floor(level || 0)));
  const body = (hasTrim ? [0, 0, 0.2, 0.4, 0.65, 1] : [0, 0.22, 0.38, 0.55, 0.75, 1])[l];
  return { body, trim: l >= 1, glow: [0, 0.3, 0.45, 0.6, 0.8, 1][l], sparkles: [0, 0, 0, 6, 10, 14][l], solid: l >= GOLD_MAX };
}
/** Boost strength on a Rare+ answer per boost level (0 = none). */
export function boostFor(turbo: number): number { return turbo > 0 ? Math.min(1, 0.4 + turbo * 0.12) : 0; }
/** how much faster you travel while boosting (the world, the wheels and the runner's stride all use it) */
export function boostSpeedMul(boost: number): number { return 1 + 0.6 * Math.max(0, Math.min(1, boost)); }
