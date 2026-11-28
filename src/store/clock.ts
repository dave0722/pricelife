/**
 * Game clock. Production builds always use the device clock.
 * E2E builds (EXPO_PUBLIC_E2E=1) allow tests to time-travel via localStorage "pricelife.e2e.offsetMs".
 */
const E2E = process.env.EXPO_PUBLIC_E2E === '1';
export function now(): number {
  if (E2E && typeof localStorage !== 'undefined') {
    const off = Number(localStorage.getItem('pricelife.e2e.offsetMs') || 0);
    const abs = localStorage.getItem('pricelife.e2e.nowMs');
    if (abs) return Number(abs) + (Date.now() - Number(localStorage.getItem('pricelife.e2e.setAt') || Date.now()));
    return Date.now() + (isFinite(off) ? off : 0);
  }
  return Date.now();
}
export const IS_E2E = E2E;
