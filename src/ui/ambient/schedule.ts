/**
 * Home sky traffic scheduler (David, Nov 21: "plane flying above the city ... helicopter passing by ... randomly cross
 * the screen at random times and not all at once"). Pure logic so it is unit-tested: one crosser at a time, a random
 * gap between passes, random direction / height / speed, and a lane that never covers the character.
 */
export type CrosserKind = 'plane' | 'heli';
export type Rng = () => number;

/** Gap between the end of one pass and the start of the next. */
export const GAP_MS: [number, number] = [15_000, 45_000];
/** Delay before the first pass after Home opens. */
export const FIRST_MS: [number, number] = [6_000, 16_000];
/** Debug (?ambient=fast): crossers come quickly so motion can be recorded / checked. */
export const FAST_GAP_MS: [number, number] = [1_200, 2_500];
export const FAST_FIRST_MS: [number, number] = [800, 1_400];
/** Time to cross the whole screen (distant, unhurried traffic). */
export const CROSS_MS: Record<CrosserKind, [number, number]> = { plane: [10_000, 14_000], heli: [12_000, 17_000] };
/** Art size in css px. */
export const CROSSER_SIZE: Record<CrosserKind, { w: number; h: number }> = { plane: { w: 40, h: 16 }, heli: { w: 36, h: 20 } };

export const between = (rng: Rng, [a, b]: [number, number]) => a + (b - a) * rng();

export function nextDelay(rng: Rng, first: boolean, fast = false): number {
  if (fast) return Math.round(between(rng, first ? FAST_FIRST_MS : FAST_GAP_MS));
  return Math.round(between(rng, first ? FIRST_MS : GAP_MS));
}

/** Mostly alternate plane / helicopter so it does not feel repetitive (never three of a kind in a row). */
export function nextKind(rng: Rng, history: CrosserKind[], force?: CrosserKind | null): CrosserKind {
  if (force) return force;
  const n = history.length;
  if (n >= 2 && history[n - 1] === history[n - 2]) return history[n - 1] === 'plane' ? 'heli' : 'plane';
  if (n === 0) return rng() < 0.5 ? 'plane' : 'heli';
  const last = history[n - 1];
  return rng() < 0.7 ? (last === 'plane' ? 'heli' : 'plane') : last;
}

export type Band = { top: number; bottom: number };
export type Rect = { top: number; bottom: number };

/**
 * Pick a lane (top y of the crosser art). Prefer the sky just above the city skyline when it is on screen; otherwise a
 * strip just under the header. Lanes that would overlap the character (plus a margin) are rejected; null = skip.
 */
export function pickLane(rng: Rng, opts: { sky: Band | null; fallback: Band; visible: Band; avoid: Rect[]; h: number; margin?: number }): number | null {
  const m = opts.margin ?? 14;
  const clip = (b: Band): Band | null => {
    const top = Math.max(b.top, opts.visible.top), bottom = Math.min(b.bottom, opts.visible.bottom);
    return bottom - top >= opts.h ? { top, bottom } : null;
  };
  const bands = [opts.sky && clip(opts.sky), clip(opts.fallback)].filter(Boolean) as Band[];
  const ok = (y: number) => opts.avoid.every((r) => y + opts.h + m <= r.top || y - m >= r.bottom);
  for (const b of bands) {
    const span = b.bottom - b.top - opts.h;
    const start = rng();
    for (let i = 0; i < 8; i++) {
      const y = b.top + span * ((start + i / 8) % 1);
      if (ok(y)) return Math.round(y);
    }
  }
  return null;
}

export type Pass = { kind: CrosserKind; fromLeft: boolean; y: number; ms: number; drift: number };

/** Debug fast mode also crosses quicker so a short recording shows several passes. */
export const FAST_CROSS_SCALE = 0.55;

export function planPass(rng: Rng, kind: CrosserKind, y: number, fast = false): Pass {
  const fromLeft = rng() < 0.5;
  const ms = Math.round(between(rng, CROSS_MS[kind]) * (fast ? FAST_CROSS_SCALE : 1));
  // planes climb a touch, helicopters wander a few px either way
  const drift = kind === 'plane' ? -Math.round(between(rng, [4, 14])) : Math.round(between(rng, [-8, 8]));
  return { kind, fromLeft, y, ms, drift };
}

/** Seeded PRNG (mulberry32) for stable star / window-light layouts. */
export function seeded(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Debug flag: ?ambient=fast | plane | heli (or localStorage pricelife.ambient = same). */
export function readAmbientFlag(search: string, stored: string | null): { fast: boolean; force: CrosserKind | null } {
  const m = /[?&]ambient=([a-z,]+)/i.exec(search || '');
  const v = ((m && m[1]) || stored || '').toLowerCase();
  const parts = v.split(',');
  const force = parts.includes('plane') ? 'plane' : parts.includes('heli') ? 'heli' : null;
  return { fast: parts.includes('fast') || !!force, force };
}
