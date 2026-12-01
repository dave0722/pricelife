/** Low-altitude flight (David, Nov 28 7:08 / 7:09 PM): aircraft coins in height bands, same coins per drive, all reachable. */
import {
  AIR_AGL, AIR_BANDS, CLIMB_STOPS, DRIVE_PHASE_MS, DRIVE_GRACE_MS, MIN_COIN_GAP_S, bandShiftS, climbStep, climbToAgl,
  coinApproachMps, coinSpacing, coinsInPhase, createPhase, stepPhase, sweptHit3, type CoinSpot,
} from '../../src/road/coins';

function rng(seed: number) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const FT = 3.28084;

/** an attentive pilot: lines up on the next coin's lane and holds its band with the real altitude hold */
function fly(mode: 'heli' | 'jet' | 'rocket', L: number, seed: number, banded: boolean) {
  const spacing = coinSpacing(mode, L), v = coinApproachMps(mode, L), r = rng(seed);
  const s = createPhase({ travel: 0, spacing, value: 10, rand: r, speedMps: v, bands: banded ? AIR_BANDS : undefined });
  let h: number = AIR_AGL.def, hv = 0, px = 0; const dt = 1 / 30; let missed = 0, got = 0; const seen = new Map<number, CoinSpot>();
  for (let i = 0; i < 2000 && !s.ended; i++) {
    for (const c of s.coins) seen.set(c.id, c);
    const next = s.coins.filter((c) => c.travel > s.travel + 0.5).sort((a, b) => a.travel - b.travel)[0];
    if (next?.y != null) [h, hv] = climbStep(h, hv, next.y, dt); px += ((next ? next.x : px) - px) * Math.min(1, dt * 8);
    const before = new Set(s.coins.map((c) => c.id));
    const st = stepPhase(s, dt * 1000, v, px, { rand: r, y: banded ? h : undefined });
    got += st.collected.length;
    const left = new Set(s.coins.map((c) => c.id)); const hit = new Set(st.collected.map((c) => c.id));
    for (const id of before) if (!left.has(id) && !hit.has(id)) missed++;
  }
  return { got, missed, seen: [...seen.values()].sort((a, b) => a.travel - b.travel), v };
}

test('cruise ~25 ft, skim ~8 ft (down to 5 ft), climb above; the hold never overshoots below the floor', () => {
  expect(climbToAgl(0) * FT).toBeGreaterThan(15); expect(climbToAgl(0) * FT).toBeLessThan(40);
  expect(AIR_AGL.skim * FT).toBeCloseTo(6, 0); expect(AIR_AGL.min * FT).toBeGreaterThanOrEqual(4.9);
  for (let i = 1; i < CLIMB_STOPS.length; i++) expect(climbToAgl(CLIMB_STOPS[i])).toBeGreaterThan(climbToAgl(CLIMB_STOPS[i - 1]));
  let h = 30, v = 0; let lo = 99; for (let i = 0; i < 600; i++) { [h, v] = climbStep(h, v, AIR_AGL.min, 1 / 60); lo = Math.min(lo, h); }
  expect(lo).toBeGreaterThanOrEqual(AIR_AGL.min); expect(h).toBeCloseTo(AIR_AGL.min, 1);
});

test('3D pickup keeps the same radius: a coin one band away is missed, the same band is collected', () => {
  expect(sweptHit3(0, 0, 7.6, 0, 20, 7.6, 0, 10, 7.6)).toBe(true);
  expect(sweptHit3(0, 0, 7.6, 0, 20, 7.6, 0, 10, 2.4)).toBe(false);
  expect(sweptHit3(0, 0, 7.6, 0, 20, 7.6, 0, 10, 15.2)).toBe(false);
});

test('air coins sit in 2-3 bands, rows >= 0.55 s apart, band changes leave the real climb time, and every coin is reachable', () => {
  for (const mode of ['heli', 'jet', 'rocket'] as const) for (const L of [0, 5]) for (const seed of [1, 2, 3, 4, 5]) {
    const f = fly(mode, L, seed, true);
    expect(f.missed).toBe(0);
    const ys = new Set(f.seen.map((c) => c.y)); expect(ys.size).toBeGreaterThanOrEqual(2);
    const rows = [...new Map(f.seen.map((c) => [c.travel, c])).values()];
    for (let i = 1; i < rows.length; i++) {
      const gapS = (rows[i].travel - rows[i - 1].travel) / f.v; expect(gapS).toBeGreaterThanOrEqual(MIN_COIN_GAP_S * 0.99);
      if (rows[i].y !== rows[i - 1].y) { expect(Math.abs(rows[i].y! - rows[i - 1].y!)).toBeLessThan(AIR_AGL.high - AIR_AGL.skim); expect(gapS).toBeGreaterThanOrEqual(bandShiftS(rows[i].y! - rows[i - 1].y!) * 0.99); }
    }
  }
});

test('coins per drive are unchanged by the bands (only spread over heights)', () => {
  for (const mode of ['heli', 'jet', 'rocket'] as const) for (const L of [0, 5]) {
    let flat = 0, band = 0; const N = 60;
    for (let seed = 1; seed <= N; seed++) { flat += fly(mode, L, seed, false).got; band += fly(mode, L, seed, true).got; }
    expect(band / N).toBeGreaterThan((flat / N) * 0.96); expect(band / N).toBeLessThan((flat / N) * 1.04);
    expect(coinsInPhase(mode, L)).toBeGreaterThan(0); void DRIVE_PHASE_MS; void DRIVE_GRACE_MS;
  }
});
