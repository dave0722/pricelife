/**
 * Timing and helpers for the Guess Game slot-machine price reveal.
 * Pure (no React Native) so unit tests can pin the beat without rendering.
 */
import { formatMoney } from '../../game/format';

/** All reels are spinning before the first digit begins to settle. */
export const SLOT_SPIN_MS = 240;
/** Last digit finishes its ease-out. */
export const SLOT_LAST_DIGIT_MS = 1280;
/** Deceleration window for each digit. */
export const SLOT_LAND_DECEL_MS = 220;
/** Grade / "SO CLOSE!" reaction starts; total beat is ~1.8 s. */
export const SLOT_REACTION_MS = 1400;
export const SLOT_REVEAL_MS = 1800;
/** Unlock the result actions if onDone never fires (paused rAF, backgrounded tab). */
export const SLOT_FAILSAFE_MS = 1500;
export function slotRevealUnlocked(elapsedMs: number, done: boolean): boolean {
  return done || elapsedMs >= SLOT_FAILSAFE_MS;
}
/** Special neon burst when the locked guess is this close (and not exact). */
export const SLOT_CLOSE_PCT = 5;

export function priceSymbols(price: number): string[] {
  return formatMoney(price).split('');
}
export function isDigit(ch: string): boolean {
  return ch >= '0' && ch <= '9';
}
/** When digit `i` of `n` (0-based, left to right) finishes landing. */
export function slotLandAt(i: number, n: number): number {
  if (n <= 1) return SLOT_LAST_DIGIT_MS;
  return SLOT_SPIN_MS + ((SLOT_LAST_DIGIT_MS - SLOT_SPIN_MS) * i) / (n - 1);
}

export function soClose(pctOff: number | null | undefined, timedOut = false): boolean {
  if (timedOut || pctOff == null || !Number.isFinite(pctOff)) return false;
  return pctOff > 0 && pctOff <= SLOT_CLOSE_PCT + 1e-9;
}

const SPEED = 16; // digits / second while spinning (floor; short-window reels go faster)
/** Every reel travels at least this many full 0–9 revolutions during its cruise, including leading digits. */
const MIN_CYCLES = 2;
/** Keep some constant-speed cruise even when landAt is only SLOT_SPIN_MS (otherwise decel ate all but ~20ms). */
const MIN_CRUISE_MS = 80;

function easeOutCubic(u: number) {
  const x = Math.max(0, Math.min(1, u));
  return 1 - (1 - x) ** 3;
}
function destDigitOf(target: number): number {
  return ((target % 10) + 10) % 10;
}
/** Start 3–9 steps away from the target so a reel never opens on its final digit. */
export function reelStartDigit(target: number, salt: number): number {
  return (destDigitOf(target) + 3 + (Math.abs(Math.trunc(salt)) % 7)) % 10;
}
function cruiseDecel(landAt: number): { decel: number; spinEnd: number } {
  const room = Math.max(1, landAt);
  const decel = Math.min(SLOT_LAND_DECEL_MS, Math.max(90, room - MIN_CRUISE_MS));
  const spinEnd = Math.max(MIN_CRUISE_MS, room - decel);
  return { decel, spinEnd };
}
/** Tape offset (in digits) at time `t` for a reel that must land on `target` at `landAt`. */
export function reelOffset(t: number, target: number, landAt: number, salt: number): { offset: number; spinning: boolean } {
  const destDigit = destDigitOf(target);
  const { decel, spinEnd } = cruiseDecel(landAt);
  const phase0 = reelStartDigit(destDigit, salt);
  const speed = Math.max(SPEED, (MIN_CYCLES * 10 * 1000) / spinEnd);
  const distAt = (ms: number) => phase0 + speed * (Math.max(0, ms) / 1000);
  const landed = (from: number) => {
    const k = Math.ceil((from - destDigit) / 10);
    const v = k * 10 + destDigit;
    return v < from + 0.001 ? v + 10 : v;
  };
  if (t >= landAt) return { offset: landed(distAt(spinEnd)), spinning: false };
  if (t <= spinEnd) return { offset: distAt(t), spinning: true };
  const from = distAt(spinEnd);
  const to = landed(from);
  return { offset: from + (to - from) * easeOutCubic((t - spinEnd) / decel), spinning: true };
}
