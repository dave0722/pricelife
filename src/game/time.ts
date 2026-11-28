/**
 * America/New_York calendar helpers implemented from the US DST rule
 * (2nd Sunday of March 02:00 local -> 1st Sunday of November 02:00 local, in force since 2007).
 * We avoid relying on Intl time-zone data because some JS engines ship without it.
 * Unit tests cross-check these against Intl where available.
 */
const DAY = 86_400_000;

function nthSundayUtc(year: number, month: number, n: number): number {
  // returns UTC ms of 00:00 UTC on the nth Sunday of month (0-based month)
  const first = Date.UTC(year, month, 1);
  const dow = new Date(first).getUTCDay();
  const firstSunday = 1 + ((7 - dow) % 7);
  return Date.UTC(year, month, firstSunday + (n - 1) * 7);
}

/** Offset of New York local time from UTC, in minutes (-240 in EDT, -300 in EST). */
export function nyOffsetMinutes(utcMs: number): number {
  const y = new Date(utcMs).getUTCFullYear();
  const dstStart = nthSundayUtc(y, 2, 2) + 7 * 3_600_000; // 02:00 EST = 07:00 UTC
  const dstEnd = nthSundayUtc(y, 10, 1) + 6 * 3_600_000; // 02:00 EDT = 06:00 UTC
  return utcMs >= dstStart && utcMs < dstEnd ? -240 : -300;
}

function nyParts(utcMs: number) {
  const local = new Date(utcMs + nyOffsetMinutes(utcMs) * 60_000);
  return { y: local.getUTCFullYear(), m: local.getUTCMonth() + 1, d: local.getUTCDate(), dow: local.getUTCDay(), h: local.getUTCHours(), min: local.getUTCMinutes() };
}

const pad = (n: number) => (n < 10 ? '0' + n : '' + n);

/** Calendar date in New York, e.g. "2026-11-19". */
export function nyDateKey(utcMs: number): string {
  const p = nyParts(utcMs);
  return `${p.y}-${pad(p.m)}-${pad(p.d)}`;
}

/** Day number for a YYYY-MM-DD key (days since 1970-01-01, calendar arithmetic only). */
export function dayNumber(key: string): number {
  const [y, m, d] = key.split('-').map(Number);
  return Math.round(Date.UTC(y, m - 1, d) / DAY);
}

export function keyFromDayNumber(n: number): string {
  const dt = new Date(n * DAY);
  return `${dt.getUTCFullYear()}-${pad(dt.getUTCMonth() + 1)}-${pad(dt.getUTCDate())}`;
}

export function addDays(key: string, n: number): string {
  return keyFromDayNumber(dayNumber(key) + n);
}

export function daysBetween(a: string, b: string): number {
  return dayNumber(b) - dayNumber(a);
}

/** Week key = the Monday (New York calendar) that starts the week containing utcMs. */
export function nyWeekKey(utcMs: number): string {
  const key = nyDateKey(utcMs);
  const dow = new Date(dayNumber(key) * DAY).getUTCDay(); // 0 = Sunday
  const back = (dow + 6) % 7;
  return addDays(key, -back);
}

/** Milliseconds until the next 00:00 in New York (handles 23h/25h DST days). */
export function msUntilNextNyMidnight(utcMs: number): number {
  const today = nyDateKey(utcMs);
  const tomorrow = addDays(today, 1);
  // Find the UTC instant of tomorrow 00:00 NY: try both offsets.
  const [y, m, d] = tomorrow.split('-').map(Number);
  for (const off of [-240, -300]) {
    const candidate = Date.UTC(y, m - 1, d) - off * 60_000;
    if (nyOffsetMinutes(candidate) === off && nyDateKey(candidate) === tomorrow && nyDateKey(candidate - 1) === today) {
      return candidate - utcMs;
    }
  }
  // Fallback (should not happen): approximate.
  return DAY - ((utcMs - Date.UTC(1970, 0, 1)) % DAY);
}

export function formatCountdown(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return `${h}h ${pad(m)}m`;
}
