/**
 * "Some coins arent collecting at higher speeds" (David, Nov 29 2026 2:00 AM). Fast rides (aircraft up to ~215 m/s on Power 5) lay
 * rows as pairs; the pickup must take every coin the ride flies / drives through, at any speed and on a 0.25 s catch-up frame,
 * without laying or paying any more coins.
 */
import {
  AIR_AGL, AIR_BANDS, AIR_COIN_RADIUS, AIR_PAIR_DX, AIR_STEER_K, AIR_STEER_RATE_MPS, AIR_LATERAL_MIN_STEP, BOOST_COIN_EXTRA, COIN_BODY_R,
  COIN_CLEAR_S, COIN_RADIUS, GROUND_STEER_K, PAIR_DX, STEER_RATE_MPS, airPickupRadius, climbStep, coinApproachMps, coinDrawScale,
  coinSight, coinSpacing, coinsInPhase, createPhase, mulberry32, pickupRadius, stepPhase, type CoinPhaseState, type CoinSpot,
} from '../../src/road/coins';
import { airHalfSpan } from '../../src/road/vehicles';
import type { RideId } from '../../src/road/road';

const H = 1 / 60;

/** an attentive player through the scene's own steer filter (exp damping + slew cap, 60 Hz) and altitude hold: aims at the FIRST coin of
 * the next row (not the middle of a pair), and in the air holds the band `dy` off (terrain hold / a loose thumb) */
function drive(o: { air: boolean; v: number; seed: number; L?: number; dy?: number; boost?: boolean }) {
  const mode = o.air ? 'jet' : 'sports'; const L = o.L ?? 5; const r = mulberry32(o.seed);
  const s = createPhase({ travel: 0, spacing: coinSpacing(mode, L), value: 1, rand: r, speedMps: o.v, bands: o.air ? AIR_BANDS : undefined, boost: o.boost });
  let x = 0, h: number = AIR_AGL.def, hv = 0; const laid = new Map<number, CoinSpot>(); const got = new Set<number>();
  const track: { t: number; x: number; y: number }[] = [];
  for (let i = 0; i < 4000 && !s.ended; i++) {
    for (const c of s.coins) laid.set(c.id, c);
    const next = s.coins.filter((c) => c.travel > s.travel).sort((a, b) => a.travel - b.travel || a.id - b.id)[0];
    const tx = next ? next.x : x, rate = o.air ? AIR_STEER_RATE_MPS : STEER_RATE_MPS, K = o.air ? AIR_STEER_K : GROUND_STEER_K;
    const want = (tx - x) * (1 - Math.exp(-H * K)), cap = rate * 1.35 * H; x += want > cap ? cap : want < -cap ? -cap : want;
    if (o.air && next?.y != null) [h, hv] = climbStep(h, hv, next.y, H);
    const st = stepPhase(s, H * 1000, o.v, x, { rand: r, y: o.air ? h + (o.dy ?? 0) : undefined });
    for (const c of st.collected) got.add(c.id);
    track.push({ t: s.travel, x: s.x, y: h + (o.dy ?? 0) });
  }
  return { s, laid, got, track };
}

test('pickup radius: air coins are drawn 1.45x, so their pickup grows by that size; still one row and one band per spot', () => {
  expect(pickupRadius(false)).toBe(COIN_RADIUS);
  expect(AIR_COIN_RADIUS).toBeCloseTo(COIN_RADIUS + 0.558 * 0.45, 1);
  expect(pickupRadius(true, true)).toBe(AIR_COIN_RADIUS + BOOST_COIN_EXTRA);
  // a pair is one grab with room to spare (was a 0.1 m margin at 2.4 m), on the ground and in the air
  expect(AIR_COIN_RADIUS - AIR_PAIR_DX).toBeGreaterThan(0.3); expect(COIN_RADIUS - PAIR_DX).toBeGreaterThan(0.3);
  // the 2.65 m floor stays under the 3.4 m row step and the 3.7 m band gap (wide-wing aircraft use a larger reach, on purpose)
  expect(AIR_COIN_RADIUS).toBeLessThan(AIR_LATERAL_MIN_STEP); expect(AIR_COIN_RADIUS).toBeLessThan(AIR_BANDS[1] - AIR_BANDS[0]);
});

test('one 0.25 s catch-up step at 215 m/s (54 m) still takes a coin it passes through, on the ground and in a climb', () => {
  for (const air of [false, true]) {
    const s: CoinPhaseState = createPhase({ travel: 0, spacing: 1e6, value: 1, rand: mulberry32(1), speedMps: 215, bands: air ? AIR_BANDS : undefined });
    s.spawning = false; s.coins = [{ id: 999, travel: 30, x: 2, ...(air ? { y: 8 } : {}) }]; s.x = 0; s.y = air ? 4 : undefined;
    const st = stepPhase(s, 250, 215, 4, { y: air ? 12 : undefined }); // x 0 -> 4, height 4 -> 12: the coin sits mid-sweep
    expect(st.collected.map((c) => c.id)).toEqual([999]);
  }
});

test('every coin on the path is collected at speed: 84 m/s, the air approach (101 / 215 m/s) and the ground (67 / 141 m/s)', () => {
  const cases: { air: boolean; v: number; L: number }[] = [
    { air: true, v: 84, L: 5 }, { air: true, v: coinApproachMps('jet', 0), L: 0 }, { air: true, v: coinApproachMps('jet', 5), L: 5 },
    { air: false, v: 84, L: 5 }, { air: false, v: coinApproachMps('sports', 0), L: 0 }, { air: false, v: coinApproachMps('sports', 5), L: 5 },
  ];
  for (const c of cases) for (let seed = 1; seed <= 12; seed++) for (const boost of [false, true]) {
    const d = drive({ ...c, seed, boost, dy: c.air ? 0.8 : 0 });
    const missed = [...d.laid.keys()].filter((id) => !d.got.has(id) && d.laid.get(id)!.travel <= d.s.travel);
    if (missed.length) throw new Error(`${c.air ? 'air' : 'ground'} v=${c.v.toFixed(0)} seed=${seed} boost=${boost}: missed ${JSON.stringify(missed.map((id) => d.laid.get(id)))} of ${d.laid.size}`);
  }
});

test('a 0.25 s frame collects exactly what 1/60 s steps collect along the same path (no tunnelling at speed)', () => {
  for (const air of [true, false]) for (let seed = 1; seed <= 8; seed++) {
    const v = air ? coinApproachMps('jet', 5) : coinApproachMps('sports', 5);
    const ref = drive({ air, v, seed, dy: air ? 0.8 : 0 });
    // replay the recorded path sampled every 0.25 s (15 steps), once in 60 Hz steps and once in single 250 ms steps; same coins laid (same seed)
    const replay = (bigStep: boolean) => {
      const r = mulberry32(seed); const s = createPhase({ travel: 0, spacing: coinSpacing(air ? 'jet' : 'sports', 5), value: 1, rand: r, speedMps: v, bands: air ? AIR_BANDS : undefined });
      const got = new Set<number>();
      for (let k = 15; k < ref.track.length && !s.ended; k += 15) {
        const a = ref.track[k - 15], b = ref.track[k];
        const n = bigStep ? 1 : 15;
        for (let j = 1; j <= n; j++) { const u = j / n; const st = stepPhase(s, (250 / n), v, a.x + (b.x - a.x) * u, { rand: r, y: air ? a.y + (b.y - a.y) * u : undefined }); for (const c of st.collected) got.add(c.id); }
      }
      return got;
    };
    const fine = replay(false), big = replay(true);
    expect([...big].sort()).toEqual([...fine].sort());
    expect(big.size).toBeGreaterThan(0);
  }
});

test('the pickup lays and pays nothing extra: coins per drive and the laid layout are unchanged', () => {
  // the layout depends only on the seed / speed / spacing (never on the pickup), so the per-drive figures the economy uses stand
  for (const m of ['jet', 'rocket', 'heli', 'sports', 'suv'] as const) for (const L of [0, 5]) expect(coinsInPhase(m, L)).toBeGreaterThan(0);
  const a = drive({ air: true, v: 215, seed: 3 }), b = drive({ air: true, v: 215, seed: 3, dy: 0.8 });
  expect([...a.laid.keys()]).toEqual([...b.laid.keys()]);
  expect(a.got.size).toBeLessThanOrEqual(a.laid.size);
});

/**
 * The start of an air drive (David, Nov 29 9:00 AM: "Some of the coins can't collect the first couple of sec flying at faster speeds").
 * The scene starts every drive at cruise height (climb 0 = 18 ft, the middle band) at x = 0, and eases from the question cruise
 * speed up to the drive speed x DRIVE_RUSH (speed 2/s, rush 4/s). Played here exactly that way at Power 0 and 5 for every aircraft.
 */
import { DRIVE_RUSH, driveMps } from '../../src/road/coins';
import { streamMps } from '../../src/road/road';
function airStart(mode: 'jet' | 'rocket' | 'heli' | 'fighter', L: number, seed: number, pilot: 'idle' | 'attentive') {
  const va = coinApproachMps(mode, L), vd = driveMps(mode, L), r = mulberry32(seed);
  const s = createPhase({ travel: 0, spacing: coinSpacing(mode, L), value: 1, rand: r, speedMps: va, bands: AIR_BANDS, boost: seed % 2 === 0 });
  let speed = streamMps(mode, L), rush = 1, x = 0, h: number = AIR_AGL.def, hv = 0, t = 0, firstAt = -1;
  const passed: { id: number; t: number; got: boolean; c: CoinSpot }[] = [];
  const first = s.coins.slice();
  while (t < 6.5 && !s.ended) {
    speed += (vd - speed) * (1 - Math.exp(-H * 2)); rush += (DRIVE_RUSH - rush) * Math.min(1, H * 4); const v = speed * rush;
    if (pilot === 'attentive') {
      const next = s.coins.filter((c) => c.travel > s.travel).sort((a, b) => a.travel - b.travel)[0];
      if (next) { const want = (next.x - x) * (1 - Math.exp(-H * AIR_STEER_K)), cap = AIR_STEER_RATE_MPS * 1.35 * H; x += want > cap ? cap : want < -cap ? -cap : want; if (next.y != null) [h, hv] = climbStep(h, hv, next.y, H); }
    }
    const before = s.coins.slice();
    const st = stepPhase(s, H * 1000, v, x, { rand: r, y: h }); t += H;
    const got = new Set(st.collected.map((c) => c.id)); const left = new Set(s.coins.map((c) => c.id));
    for (const c of before) if (!left.has(c.id)) { if (firstAt < 0) firstAt = t; passed.push({ id: c.id, t, got: got.has(c.id), c }); }
  }
  return { passed, firstAt, first };
}

test('air drive start: nothing is laid at, behind or just ahead of the ride; the first rows sit at the starting height', () => {
  for (const mode of ['jet', 'rocket', 'heli', 'fighter'] as const) for (const L of [0, 5]) for (let seed = 1; seed <= 10; seed++) {
    const d = airStart(mode, L, seed, 'idle');
    expect(d.firstAt).toBeGreaterThan(2); // the first 2 s of a drive carry no coin at all: every coin is still ahead, coming in
    const line = d.first.slice(0, 4); for (const c of line) { expect(c.x).toBe(0); expect(c.y).toBe(AIR_AGL.def); } // straight ahead, at cruise
  }
});

test('air drive start, Power 0 and 5, jet / rocket / heli / fighter: an idle pilot takes the whole opening line, an attentive one every coin of the first 2 s of coins', () => {
  for (const mode of ['jet', 'rocket', 'heli', 'fighter'] as const) for (const L of [0, 5]) for (let seed = 1; seed <= 10; seed++) {
    const idle = airStart(mode, L, seed, 'idle');
    const lineIds = new Set(idle.first.slice(0, 4).map((c) => c.id));
    for (const p of idle.passed.filter((q) => lineIds.has(q.id))) if (!p.got) throw new Error(`${mode} P${L} seed ${seed}: idle pilot missed opening coin ${JSON.stringify(p.c)} at ${p.t.toFixed(2)} s`);
    const att = airStart(mode, L, seed, 'attentive');
    const early = att.passed.filter((q) => q.t <= att.firstAt + 2);
    expect(early.length).toBeGreaterThanOrEqual(3);
    for (const p of early) if (!p.got) throw new Error(`${mode} P${L} seed ${seed}: missed ${JSON.stringify(p.c)} at ${p.t.toFixed(2)} s`);
  }
});

test('the pickup is live from the very first step of a drive (no start flag gates it)', () => {
  const s = createPhase({ travel: 0, spacing: 1e6, value: 1, rand: mulberry32(1), speedMps: 100, bands: AIR_BANDS });
  s.coins = [{ id: 7, travel: 1, x: 0, y: AIR_AGL.def }];
  expect(stepPhase(s, H * 1000, 100, 0, { y: AIR_AGL.def }).collected.map((c) => c.id)).toEqual([7]);
});

test('aircraft pickup reaches each model\'s visible half-span, never below 2.65 m, and not a lane far outside the wing', () => {
  const spans: Record<string, number> = {
    jet: 18.43 / 2,
    fighter: 11.7 / 2,
    propplane: 11.28 / 2,
    spaceplane: 6.88 / 2,
    rocket: 8.96 * 0.2 / 2,
    heli: (4.3 + 0.08 + 0.35 / 2) * 0.8,
  };
  for (const [ride, span] of Object.entries(spans)) {
    expect(airHalfSpan(ride as RideId)).toBeCloseTo(span, 5);
    const r = airPickupRadius(ride as RideId);
    expect(r).toBeCloseTo(Math.max(AIR_COIN_RADIUS, span), 5);
    expect(r).toBeGreaterThanOrEqual(AIR_COIN_RADIUS);
  }
  expect(airPickupRadius('rocket')).toBe(AIR_COIN_RADIUS);
  expect(pickupRadius(false, false, 'jet')).toBe(COIN_RADIUS); // ground rides stay at 2.4 m
  expect(pickupRadius(false, true)).toBe(COIN_RADIUS + BOOST_COIN_EXTRA);
  expect(pickupRadius(true, true, 'rocket')).toBe(AIR_COIN_RADIUS + BOOST_COIN_EXTRA);
  expect(pickupRadius(true, true, 'jet')).toBe(airPickupRadius('jet') + BOOST_COIN_EXTRA);

  const hit = (ride: RideId, x: number, rideX = 0) => {
    const s = createPhase({ travel: 0, spacing: 1e6, value: 1, rand: mulberry32(1), speedMps: 100, bands: AIR_BANDS, ride });
    s.spawning = false; s.coins = [{ id: 1, travel: 2, x, y: AIR_AGL.def }]; s.x = rideX;
    return stepPhase(s, 50, 100, rideX, { y: AIR_AGL.def }).collected.map((c) => c.id);
  };
  for (const ride of ['jet', 'fighter', 'propplane', 'spaceplane', 'heli'] as const) {
    expect(hit(ride, airHalfSpan(ride) - 0.05)).toEqual([1]);
    expect(hit(ride, airHalfSpan(ride) + 1.5)).toEqual([]);
  }
  expect(hit('rocket', AIR_COIN_RADIUS - 0.05)).toEqual([1]);
  expect(hit('rocket', AIR_COIN_RADIUS + 1)).toEqual([]);
  // ground: a coin 3 m off is still a miss at 2.4 m
  const g = createPhase({ travel: 0, spacing: 1e6, value: 1, rand: mulberry32(1), speedMps: 50 });
  g.spawning = false; g.coins = [{ id: 2, travel: 2, x: 3 }];
  expect(stepPhase(g, 50, 50, 0).collected.map((c) => c.id)).toEqual([]);
});

test('at 215 m/s a coin is already at a readable full size 1.2 s before contact; pairs never overlap', () => {
  const v = 215;
  const { see } = coinSight(v);
  expect(see).toBeCloseTo(v * 2.4);
  const atClear = coinDrawScale(v * COIN_CLEAR_S, v, true);
  const atRide = coinDrawScale(0, v, true);
  expect(atClear).toBeGreaterThan(0);
  expect(atClear).toBeCloseTo(atRide, 5); // fade is already 1 at 1.2 s
  expect(atClear).toBeGreaterThanOrEqual(1.05 * 1.45 - 1e-6); // at least the previous full air size, usually a bit larger
  expect(coinDrawScale(see + 1, v, true)).toBe(0);
  expect(coinDrawScale(see - 1, v, true)).toBeGreaterThan(0);
  expect(coinSight(30).see).toBe(160); // low-speed floor unchanged
  for (const speed of [30, 84, 141, 215]) {
    for (const ahead of [0, 40, 80, 129, 215, 258, 400, 600, 800]) {
      const a = coinDrawScale(ahead, speed, true);
      expect(2 * COIN_BODY_R * a).toBeLessThanOrEqual(AIR_PAIR_DX - 0.24);
      const g = coinDrawScale(ahead, speed, false);
      expect(2 * COIN_BODY_R * g).toBeLessThanOrEqual(PAIR_DX - 0.24);
    }
  }
});
