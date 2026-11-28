/** Money formatting + parsing helpers. */
export function formatMoney(v: number, opts: { cents?: boolean } = {}): string {
  if (!isFinite(v)) return '$0';
  const neg = v < 0;
  const a = Math.abs(v);
  const showCents = opts.cents ?? (a < 100 && Math.round(a * 100) % 100 !== 0);
  const fixed = showCents ? a.toFixed(2) : Math.round(a).toString();
  const [int, dec] = fixed.split('.');
  const withCommas = int.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return (neg ? '-$' : '$') + withCommas + (dec ? '.' + dec : '');
}

/** Short form: $1.2K, $45.3M, $1B. */
export function formatShort(v: number): string {
  const a = Math.abs(v);
  const sign = v < 0 ? '-' : '';
  const units: [number, string][] = [[1e12, 'T'], [1e9, 'B'], [1e6, 'M'], [1e3, 'K']];
  for (const [n, u] of units) {
    if (a >= n) {
      const x = a / n;
      const s = x >= 100 ? Math.round(x).toString() : x >= 10 ? (Math.round(x * 10) / 10).toString() : (Math.round(x * 100) / 100).toString();
      return `${sign}$${s}${u}`;
    }
  }
  return sign + formatMoney(a);
}

/** Compact fortune for the header chip: 21,850 · 185K · 1.2M · 2.4B · 1T. Shared with Profile "Total Earned". */
export function compactCoins(v: number) {
  if (!Number.isFinite(v) || v <= 0) return '0';
  if (v >= 1e12) return (v / 1e12).toFixed(v >= 1e13 ? 0 : 1).replace(/\.0$/, '') + 'T';
  if (v >= 1e9) return (v / 1e9).toFixed(v >= 1e10 ? 0 : 1).replace(/\.0$/, '') + 'B';
  if (v >= 1e6) return (v / 1e6).toFixed(v >= 1e7 ? 0 : 1).replace(/\.0$/, '') + 'M';
  if (v >= 1e5) return Math.round(v / 1e3) + 'K';
  return Math.round(v).toLocaleString('en-US');
}

/** Same compact number as the header, with a $ prefix, e.g. "$0", "$21,850", "$185K". */
export function fortuneLabel(v: number) {
  const c = compactCoins(v);
  return c.startsWith('$') ? c : `$${c}`;
}
