/** Air vs ground coin layout stats (David, Nov 28 11:47 PM: air coins lateral-first, height changes rarer). Prints a table; asserts the shape. */
import { AIR_BANDS, AIR_X_MAX, COIN_X_MAX, coinApproachMps, coinSpacing, createPhase, stepPhase, type CoinSpot } from '../../src/road/coins';
function rng(seed: number) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
function layout(mode: 'heli' | 'suv', seed: number) {
  const air = mode === 'heli'; const spacing = coinSpacing(mode, 0), v = coinApproachMps(mode, 0), r = rng(seed);
  const s = createPhase({ travel: 0, spacing, value: 1, rand: r, speedMps: v, bands: air ? AIR_BANDS : undefined });
  const seen = new Map<number, CoinSpot>(); for (let i = 0; i < 2000 && !s.ended; i++) { for (const c of s.coins) seen.set(c.id, c); stepPhase(s, 1000 / 30, v, 0, { rand: r }); }
  // rows: one coin per travel (paired coins share a row: keep the first)
  const rows: CoinSpot[] = []; for (const c of [...seen.values()].sort((a, b) => a.travel - b.travel || a.id - b.id)) if (!rows.length || Math.abs(rows[rows.length - 1].travel - c.travel) > 0.01) rows.push(c);
  let lat = 0, latMoves = 0, hMoves = 0, hSum = 0, mid = 0;
  for (let i = 1; i < rows.length; i++) { const dx = Math.abs(rows[i].x - rows[i - 1].x); lat += dx; if (dx > 1) latMoves++; const dy = Math.abs((rows[i].y ?? 0) - (rows[i - 1].y ?? 0)); if (dy > 0.01) { hMoves++; hSum += dy; } }
  for (const c of rows) if (c.y === AIR_BANDS[1]) mid++;
  return { coins: seen.size, rows: rows.length, latAvg: lat / Math.max(1, rows.length - 1), latMoveShare: latMoves / Math.max(1, rows.length - 1), hMoveShare: hMoves / Math.max(1, rows.length - 1), hAvg: hMoves ? hSum / hMoves : 0, midShare: mid / Math.max(1, rows.length) };
}
test('air layout stats vs ground', () => {
  const agg = (mode: 'heli' | 'suv') => { const xs = Array.from({ length: 60 }, (_, i) => layout(mode, 100 + i)); const k = Object.keys(xs[0]) as (keyof typeof xs[0])[]; return Object.fromEntries(k.map((n) => [n, +(xs.reduce((a, x) => a + x[n], 0) / xs.length).toFixed(3)])); };
  const g = agg('suv'), a = agg('heli');
  console.log(JSON.stringify({ ground: g, air: a, airLatScreen: +(a.latAvg / AIR_X_MAX).toFixed(3), groundLatScreen: +(g.latAvg / COIN_X_MAX).toFixed(3) }));
  expect(a.latMoveShare).toBeGreaterThan(0.6);
});
