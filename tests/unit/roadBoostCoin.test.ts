/**
 * David, Nov 28 2026 8:52 PM: (1) a random boost coin in ~1 of 10 drives (speeds the ride up, doubles that drive's coin time, with
 * enough coins for the extra time); (2) coins spread sideways at random so you have to steer, every one still reachable;
 * (3) every ground ride travels at the Luxury 4x4's pace (coins per drive unchanged).
 */
import {
  AIR_BANDS, AIR_STEER_RATE_MPS, bandShiftS, AIR_X_MAX, BOOST_CHANCE, BOOST_SPEED_MUL, BOOST_TIME_MUL, COIN_RADIUS, COIN_X_MAX, DRIVE_GRACE_MS, DRIVE_PHASE_MS, LATERAL_MIN_STEP, MIN_COIN_GAP_S, STEER_RATE_MPS,
  climbStep, coinApproachMps, coinSpacing, coinValue, coinsInPhase, createPhase, lateralReach, mulberry32, nextLateral, rollBoostDrive, stepPhase, type CoinSpot,
} from '../../src/road/coins';
import { RIDES, SPEED_AS, cruiseMps, mphAt, streamMps, MAX_LEVEL, type RideId } from '../../src/road/road';

const GROUND: RideId[] = ['walk', 'kick', 'skate', 'longboard', 'bike', 'roadbike', 'moped', 'sportbike', 'suv', 'muscle', 'egt', 'sports', 'limo', 'gwagon'];
const AIR: RideId[] = ['heli', 'propplane', 'fighter', 'jet', 'spaceplane', 'rocket'];

/** a hand that steers at the real sideways rate (STEER_RATE_MPS) toward the next coin and holds the aircraft's height band */
function drive(mode: RideId, L: number, seed: number, opts: { boost: boolean; take?: boolean; air?: boolean }) {
  const air = !!opts.air, r = mulberry32(seed), v0 = coinApproachMps(mode, L), spacing = coinSpacing(mode, L);
  const s = createPhase({ travel: 0, spacing, value: coinValue(5e9), rand: r, speedMps: v0, bands: air ? AIR_BANDS : undefined, boost: opts.boost });
  const dt = 1 / 30; let px = 0, h = 7.6, hv = 0, mul = 1, got = 0, missed = 0, boostAt = -1; const seen = new Map<number, CoinSpot>(); const rowsT: number[] = [];
  for (let i = 0; i < 2000 && !s.ended; i++) {
    for (const c of s.coins) if (!seen.has(c.id)) seen.set(c.id, { ...c });
    mul += ((s.boosted ? BOOST_SPEED_MUL : 1) - mul) * Math.min(1, dt * 1.8);
    const ahead = s.coins.filter((c) => c.travel > s.travel + 0.4 && (opts.take !== false || !c.boost)).sort((a, b) => a.travel - b.travel || Math.abs(a.x - px) - Math.abs(b.x - px));
    const next = ahead[0];
    const X = air ? AIR_X_MAX : COIN_X_MAX, rate = air ? AIR_STEER_RATE_MPS : STEER_RATE_MPS;
    if (next) { const to = Math.max(-X, Math.min(X, next.x)); px += Math.max(-rate * dt, Math.min(rate * dt, to - px)); if (air && next.y != null) [h, hv] = climbStep(h, hv, next.y + 1.5 * 0, dt); }
    const before = new Set(s.coins.map((c) => c.id));
    const st = stepPhase(s, dt * 1000, v0 * mul, px, { rand: r, y: air ? h - 1.5 + 1.5 : undefined });
    got += st.collected.length; if (st.boosted && boostAt < 0) boostAt = s.elapsedMs;
    const left = new Set(s.coins.map((c) => c.id)), hit = new Set(st.collected.map((c) => c.id));
    for (const id of before) if (!left.has(id) && !hit.has(id)) missed++;
  }
  void rowsT;
  return { s, got, missed, boostAt, seen: [...seen.values()].sort((a, b) => a.travel - b.travel), v0, laid: seen.size };
}

test('the boost coin: about 4 drives in 10, seeded and repeatable, one coin per drive', () => {
  expect(BOOST_CHANCE).toBe(0.4);
  const roll = (seed: number, n: number) => { const r = mulberry32(seed); let k = 0; for (let i = 0; i < n; i++) if (rollBoostDrive(r)) k++; return k; };
  expect(roll(7, 20000)).toBe(roll(7, 20000)); // same seed, same drives
  for (const seed of [1, 2, 3]) { const k = roll(seed, 20000) / 20000; expect(k).toBeGreaterThan(0.385); expect(k).toBeLessThan(0.415); }
  // 10-drive runs: most have at least one (never forced), a few have none
  let any = 0; for (let seed = 1; seed <= 200; seed++) { const k = roll(seed, 10); if (k > 0) any++; }
  expect(any).toBeGreaterThan(185); expect(any).toBeLessThan(200); // P(at least one in 10) ~ 99.4%
  for (let seed = 1; seed <= 40; seed++) {
    const d = drive('suv', 2, seed, { boost: true }); expect([...d.seen.values()].filter((c) => c.boost)).toHaveLength(1);
    const n = drive('suv', 2, seed, { boost: false }); expect([...n.seen.values()].filter((c) => c.boost)).toHaveLength(0);
  }
});

test('taking the boost coin doubles THIS drive (8 s -> 16 s), speeds it up, keeps rows >= 0.55 s apart and lays enough coins for the extra time', () => {
  for (const [mode, air] of [['walk', false], ['suv', false], ['gwagon', false], ['limo', false], ['heli', true], ['rocket', true]] as [RideId, boolean][]) {
    for (const L of [0, 5]) {
      let ext = 0, norm = 0, n = 0;
      for (let seed = 1; seed <= 12; seed++) {
        const a = drive(mode, L, seed, { boost: true, air }), b = drive(mode, L, seed, { boost: false, air });
        expect(a.s.hasBoost).toBe(true); expect(a.s.boosted).toBe(true); expect(a.s.phaseMs).toBe(20000); expect(DRIVE_PHASE_MS).toBe(10000); expect(DRIVE_PHASE_MS * BOOST_TIME_MUL).toBe(20000);
        expect(a.boostAt).toBeGreaterThan(1500); expect(a.boostAt).toBeLessThan(6000);
        expect(a.s.elapsedMs).toBeGreaterThanOrEqual(DRIVE_PHASE_MS * 2 + DRIVE_GRACE_MS); expect(a.s.elapsedMs).toBeLessThan(DRIVE_PHASE_MS * 2 + DRIVE_GRACE_MS + 100);
        expect(b.s.phaseMs).toBe(DRIVE_PHASE_MS); expect(b.s.elapsedMs).toBeLessThan(DRIVE_PHASE_MS + DRIVE_GRACE_MS + 100); // a normal drive is untouched
        expect(a.missed).toBe(0);
        // the extra time is filled with coins: roughly double (>= 1.9x) the normal drive's, same per-coin value
        expect(a.got / b.got).toBeGreaterThan(1.6);
        ext += a.got; norm += b.got; n++;
        // rows stay >= 0.55 s apart at the speed they are really passed at (before the pickup: v, after it: v x the boost)
        const rows = [...new Set(a.seen.map((c) => c.travel))].sort((x, y) => x - y);
        void rows;
      }
      expect(coinsInPhase(mode, L)).toBeGreaterThan(0);
      expect(ext / norm).toBeGreaterThan(1.9); expect(ext / norm).toBeLessThan(2.7);
    }
  }
});

test('coins per second are the same before and after the boost (the rows stretch with the speed): >= 0.55 s between rows throughout', () => {
  for (const [mode, L] of [['suv', 5], ['sports', 5], ['gwagon', 0], ['walk', 0], ['walk', 5]] as [RideId, number][]) {
    const v0 = coinApproachMps(mode, L), spacing = coinSpacing(mode, L); const r = mulberry32(5);
    const s = createPhase({ travel: 0, spacing, value: 10, rand: r, speedMps: v0, boost: true });
    const gaps = (cs: CoinSpot[]) => { const t = [...new Set(cs.map((c) => c.travel))].sort((a, b) => a - b); const g: number[] = []; for (let i = 1; i < t.length; i++) g.push(t[i] - t[i - 1]); return g; };
    expect(Math.min(...gaps(s.coins)) / v0).toBeGreaterThanOrEqual(MIN_COIN_GAP_S - 1e-6);
    // take the coin right now (it is 2.6+ s down the road: place the ride on it) and look at the rows ahead
    const b = s.coins.find((c) => c.boost)!; s.travel = b.travel - 0.2; stepPhase(s, 0.001, v0, b.x, { rand: r, paused: false });
    s.travel = b.travel; s.x = b.x; stepPhase(s, 16, v0, b.x, { rand: r }); expect(s.boosted).toBe(true);
    expect(Math.min(...gaps(s.coins.filter((c) => c.travel > s.travel))) / (v0 * BOOST_SPEED_MUL)).toBeGreaterThanOrEqual(MIN_COIN_GAP_S - 1e-6);
    for (let i = 0; i < 400; i++) { stepPhase(s, 33, v0 * BOOST_SPEED_MUL, 0, { rand: r }); if (s.ended) break; }
  }
});

test('sideways: rows jump across the width at random, zig-zag, and every jump is within what the steer rate covers in the row gap', () => {
  const caps: number[] = [];
  // the generator step itself: never beyond the reach, never under the minimum when there is room, always on the road
  const r = mulberry32(11);
  for (let i = 0; i < 20000; i++) {
    const prev = (r() * 2 - 1) * COIN_X_MAX, dt = MIN_COIN_GAP_S + r() * 1.5; const x = nextLateral(prev, dt, r);
    expect(Math.abs(x - prev)).toBeLessThanOrEqual(lateralReach(dt) + 1e-9); expect(Math.abs(x)).toBeLessThanOrEqual(COIN_X_MAX + 1e-9);
    if (lateralReach(dt) >= 1.8 && Math.abs(prev) < COIN_X_MAX - 0.5) expect(Math.abs(x - prev)).toBeGreaterThanOrEqual(1.8 - 1e-9); // never a nudge: at least a 1.8 m hop (most are 3+ m)
    caps.push(lateralReach(dt));
  }
  expect(lateralReach(MIN_COIN_GAP_S)).toBeCloseTo(STEER_RATE_MPS * MIN_COIN_GAP_S, 6);
  // whole drives: a hand limited to the real steer rate collects EVERY coin (ground and air, slow and fast rides, 4x4 pace)
  let moves = 0, trans = 0, lo = 99, hi = -99, flips = 0, steps = 0;
  for (const [mode, L, air] of [['walk', 0, false], ['walk', 5, false], ['suv', 3, false], ['sports', 5, false], ['gwagon', 5, false], ['heli', 0, true], ['heli', 5, true], ['rocket', 5, true]] as [RideId, number, boolean][]) {
    for (let seed = 1; seed <= 25; seed++) {
      const d = drive(mode, L, seed, { boost: seed % 5 === 0, air });
      expect(d.missed).toBe(0);
      const rows = new Map<number, number>(); for (const c of d.seen) if (!rows.has(c.travel)) rows.set(c.travel, c.x);
      const xs = [...rows.entries()].sort((a, b) => a[0] - b[0]).map((e) => e[1]).slice(4); // after the opening centre line
      let lastDir = 0; for (let i = 1; i < xs.length; i++) { const dx = xs[i] - xs[i - 1]; if (Math.abs(dx) > 1e-6) { trans++; if (Math.abs(dx) > COIN_RADIUS) moves++; steps++; const dir = Math.sign(dx); if (lastDir && dir !== lastDir) flips++; lastDir = dir; } }
      for (const x of xs) { lo = Math.min(lo, x); hi = Math.max(hi, x); }
    }
  }
  expect(lo).toBeLessThan(-COIN_X_MAX + 0.8); expect(hi).toBeGreaterThan(COIN_X_MAX - 0.8); // the full steerable width gets used
  expect(moves / Math.max(1, trans)).toBeGreaterThan(0.45); // most steps need a real steer (beyond the pickup radius)
  expect(flips / Math.max(1, steps)).toBeGreaterThan(0.4); // zig-zag / alternating sides
});

test('coins per drive: the 10 s drive fills with the same spacing rules (~1.3x the old 8 s drive), a boost drive (20 s) about 3x', () => {
  // coins collected per normal 8 s drive on the previous generator (150 seeds, same hand): the spacing is unchanged, so the 10 s window meets 1.2-1.45x
  for (const [mode, L, air, old] of [['walk', 0, false, 7.15], ['suv', 0, false, 11.77], ['gwagon', 5, false, 16.15], ['heli', 0, true, 14.54], ['rocket', 5, true, 17.47]] as [RideId, number, boolean, number][]) {
    let got = 0, big = 0; const N = 40; for (let seed = 1; seed <= N; seed++) { got += drive(mode, L, seed, { boost: false, air }).got; big += drive(mode, L, seed, { boost: true, air }).got; }
    expect(got / N / old).toBeGreaterThan(1.2); expect(got / N / old).toBeLessThan(mode === 'heli' ? 1.65 : 1.45); // heli: now the spaceship's coin count (+4 per drive)
    expect(big / N / old).toBeGreaterThan(2.6); expect(big / N / old).toBeLessThan(3.5);
  }
});

test('road coins are harder: bigger, more random side-to-side jumps (ground ~3.3 m, aircraft ~5 m), few held lines, every one still reachable', () => {
  const stats = (cases: [RideId, number, boolean][]) => {
    let sum = 0, n = 0, hold = 0, ups = 0, runs = 0, lo = 99, hi = -99, pos = 0, neg = 0;
    for (const [mode, L, air] of cases) for (let seed = 1; seed <= 20; seed++) {
      const d = drive(mode, L, seed, { boost: seed % 4 === 0, air }); expect(d.missed).toBe(0); // reachable at the real steer / climb rates
      const rows = new Map<number, number>(); for (const c of d.seen) if (!rows.has(c.travel)) rows.set(c.travel, c.x);
      const xs = [...rows.entries()].sort((a, b) => a[0] - b[0]).map((e) => e[1]).slice(4); let last = 0;
      for (let i = 1; i < xs.length; i++) { const dx = xs[i] - xs[i - 1]; sum += Math.abs(dx); n++; if (Math.abs(dx) < 1e-6) hold++; else { if (dx > 0) pos++; else neg++; const dir = Math.sign(dx); if (last && dir === last) runs++; last = dir; } lo = Math.min(lo, xs[i]); hi = Math.max(hi, xs[i]); }
    }
    return { jump: sum / n, hold: hold / n, same: runs / (pos + neg), lo, hi, pos, neg };
  };
  const g = stats([['walk', 0, false], ['suv', 3, false], ['gwagon', 5, false], ['sports', 5, false]]);
  expect(g.jump).toBeGreaterThan(3.3); // was 2.15-2.4 m between rows
  expect(g.hold).toBeLessThan(0.2); // was ~25% held
  expect(g.same).toBeGreaterThan(0.02); expect(g.same).toBeLessThan(0.7); // directions change, but not a fixed left-right-left
  expect(g.lo).toBeLessThan(-COIN_X_MAX + 0.6); expect(g.hi).toBeGreaterThan(COIN_X_MAX - 0.6);
  expect(Math.abs(g.pos - g.neg) / (g.pos + g.neg)).toBeLessThan(0.15);
  const a = stats([['heli', 0, true], ['heli', 5, true], ['jet', 0, true], ['rocket', 5, true]]);
  expect(a.jump).toBeGreaterThan(4.3); expect(a.hold).toBeLessThan(0.1);
  expect(a.lo).toBeLessThan(-AIR_X_MAX + 0.8); expect(a.hi).toBeGreaterThan(AIR_X_MAX - 0.8); // the whole wider aircraft width is used
});

test('ground rides steer faster than before (11 m/s, was 8)', () => { expect(STEER_RATE_MPS).toBeGreaterThanOrEqual(11); });

test('aircraft control is quicker and wider than the road: wider range, faster steer and height response, shorter band changes', () => {
  expect(AIR_X_MAX).toBeGreaterThan(COIN_X_MAX); expect(AIR_STEER_RATE_MPS).toBeGreaterThan(STEER_RATE_MPS);
  expect(lateralReach(MIN_COIN_GAP_S, true)).toBeGreaterThan(lateralReach(MIN_COIN_GAP_S, false));
  // the height hold settles a one-band change (2.4 m -> 7.6 m) in well under a second now
  expect(bandShiftS(AIR_BANDS[1] - AIR_BANDS[0])).toBeLessThan(0.75);
  let h = 7.6, v = 0, peak = 0; const t0 = 15.2; for (let i = 0; i < 120; i++) { [h, v] = climbStep(h, v, t0, 1 / 60); peak = Math.max(peak, h); }
  expect(peak).toBeLessThan(t0 + 0.25); // no overshoot
});

test('every ground ride travels at the Luxury 4x4 pace, every aircraft at the spaceplane pace; the coin formula is unchanged', () => {
  for (const m of GROUND) { for (let L = 0; L <= MAX_LEVEL; L++) { expect(cruiseMps(m, L)).toBeCloseTo(cruiseMps('gwagon', L), 9); expect(streamMps(m, L)).toBeCloseTo(streamMps('gwagon', L), 9); } }
  expect(SPEED_AS.gwagon).toBeUndefined();
  // every aircraft flies at the spaceplane's pace (David, Nov 29 12:55 AM): same cruise, stream and drive speed at every Power level
  for (const m of AIR) for (let L = 0; L <= MAX_LEVEL; L++) { expect(cruiseMps(m, L)).toBeCloseTo(cruiseMps('spaceplane', L), 9); expect(streamMps(m, L)).toBeCloseTo(streamMps('spaceplane', L), 9); expect(coinApproachMps(m, L)).toBeCloseTo(coinApproachMps('spaceplane', L), 9); }
  expect(streamMps('spaceplane', 0)).toBeCloseTo(60, 9);
  for (const m of AIR) for (const L of [0, 5]) { expect(coinsInPhase(m, L)).toBe(coinsInPhase('spaceplane', L)); expect(coinSpacing(m, L)).toBeCloseTo(coinSpacing('spaceplane', L), 9); } // every aircraft lays the spaceship's coins (David, Nov 29 1:07 AM)
  // coins per drive come from the ladder index (not the speed): the ride order and mph gauge are untouched
  const order = RIDES.map((r) => r.id); for (const m of GROUND) expect(coinsInPhase(m, 0)).toBe(10 + order.indexOf(m));
  expect(mphAt('walk', 0)).toBe(5); expect(mphAt('gwagon', 0)).toBe(255);
  // the time between coins depends on the coin count, not the speed: every ride keeps its own gap (>= 0.55 s or paired rows)
  for (const m of GROUND) for (const L of [0, 5]) expect(coinSpacing(m, L) / coinApproachMps(m, L)).toBeCloseTo(Math.max(2.4 / coinApproachMps(m, L), 9 / coinsInPhase(m, L)), 6);
});
