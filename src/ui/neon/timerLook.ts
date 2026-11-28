/**
 * Look of the question clock (David, Nov 20 2:19 PM): the countdown pill is ~19% larger than before (40x26 -> 48x31,
 * 13 -> 15.5 px digits) and turns neon red/pink with an urgent pulse in the last 3 s (10 s clock since Nov 21 8:19 PM). Pure, so it is unit-tested (tests/unit/timer-look.test.ts).
 */
export const TIMER_WARN_SECS = 3;
export const TIMER_RED = '#FF2D55';
export const TIMER_NORMAL = '#22E6FF';
export const TIMER_PILL = { minWidth: 48, height: 31, radius: 15.5, font: 15.5, bar: 7 } as const;
export const TIMER_PILL_OLD = { minWidth: 40, height: 26, font: 13 } as const;
export function timerWarn(secs: number) { return secs <= TIMER_WARN_SECS; }
export function timerColor(secs: number) { return timerWarn(secs) ? TIMER_RED : TIMER_NORMAL; }
