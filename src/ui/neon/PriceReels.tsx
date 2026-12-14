/**
 * Guess Game price reveal: the real price lands on slot-machine reels, left to right, in ~1.5–2 s.
 * Punctuation stays put; only the digits spin. Reduced motion (and default E2E) shows the final price at once
 * so regular tests stay fast. A preview / e2e hook can seek and pause the animation.
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Text, View } from 'react-native';
import { useWindowDimensions } from '../frame';
import { formatMoney } from '../../game/format';
import { IS_E2E } from '../../store/clock';
import { C, F } from '../theme';
import { sfx } from '../feedback';
import { boxGlow, hexA, textGlow } from './kit';
import { useReduced, web } from './motion';
import { isIosWeb } from '../iosWeb';
export {
  SLOT_SPIN_MS, SLOT_LAST_DIGIT_MS, SLOT_LAND_DECEL_MS, SLOT_REACTION_MS, SLOT_REVEAL_MS, SLOT_CLOSE_PCT,
  priceSymbols, isDigit, slotLandAt, soClose, reelOffset,
} from './slotReveal';
import { SLOT_REVEAL_MS, SLOT_REACTION_MS, SLOT_FAILSAFE_MS, priceSymbols, isDigit, slotLandAt, reelOffset } from './slotReveal';

export type SlotRevealApi = {
  duration: number;
  seek: (ms: number) => void;
  pause: () => void;
  play: () => void;
  t: () => number;
  done: () => boolean;
  landed: () => number;
};

const DIGITS = '0123456789';
const STRIP = 12; // cycles of 0-9 on the tape

/** Preview / e2e capture hold: the reels (and the failsafe) wait while it is set. */
function hold() {
  return !!(typeof globalThis !== 'undefined' && (globalThis as any).__pricelifeSlotHold);
}

function forceAnimate() {
  return !!(typeof globalThis !== 'undefined' && (globalThis as any).__pricelifeSlotForce);
}

export function PriceReels({
  price,
  onLand,
  onDone,
  sound = true,
}: {
  price: number;
  onLand?: (index: number) => void;
  onDone?: () => void;
  /** Subtle tick as each digit lands, using the existing sfx helper (honours Settings > Sound). */
  sound?: boolean;
}) {
  const reduced = useReduced();
  // Preview / e2e hook forces a real spin even under reduced motion or the default E2E skip-to-end path.
  const skip = forceAnimate() ? false : (reduced || IS_E2E);
  const symbols = useMemo(() => priceSymbols(price), [price]);
  const digitIdx = useMemo(() => symbols.map((ch, i) => (isDigit(ch) ? i : -1)).filter((i) => i >= 0), [symbols]);
  const n = digitIdx.length;
  const lands = useMemo(() => digitIdx.map((_, i) => slotLandAt(i, n)), [n, digitIdx]);
  const { width: W } = useWindowDimensions();
  const chars = symbols.length;
  const cell = Math.max(18, Math.min(46, Math.floor((Math.min(W, 430) - 56) / Math.max(8, chars + 0.6))));
  const digitH = Math.round(cell * 1.28);
  const digitW = Math.round(cell * 0.84);

  const tRef = useRef(skip ? SLOT_REVEAL_MS : 0);
  const pausedRef = useRef(!!skip);
  const startRef = useRef(0);
  const landedRef = useRef(skip ? n : 0);
  const doneRef = useRef(!!skip);
  const priceRef = useRef(price);
  if (priceRef.current !== price) {
    priceRef.current = price;
    tRef.current = skip ? SLOT_REVEAL_MS : 0;
    pausedRef.current = !!skip;
    landedRef.current = skip ? n : 0;
    doneRef.current = !!skip;
  }
  const [, setRev] = useState(0);
  const bump = () => setRev((x) => x + 1);

  const apply = (ms: number, opts?: { silent?: boolean }) => {
    const t = Math.max(0, Math.min(SLOT_REVEAL_MS, ms));
    tRef.current = t;
    let landed = 0;
    for (let i = 0; i < n; i++) if (t >= lands[i]) landed++;
    if (landed > landedRef.current) {
      if (!opts?.silent && sound) {
        for (let i = landedRef.current; i < landed; i++) {
          sfx('tick');
          onLand?.(i);
        }
      }
      landedRef.current = landed;
    } else {
      landedRef.current = landed;
    }
    if (t >= SLOT_REACTION_MS && !doneRef.current) {
      doneRef.current = true;
      onDone?.();
    }
    if (t < SLOT_REACTION_MS) doneRef.current = false;
    bump();
  };

  useEffect(() => {
    landedRef.current = skip ? n : 0;
    doneRef.current = !!skip;
    tRef.current = skip ? SLOT_REVEAL_MS : 0;
    pausedRef.current = !!skip;
    const clock = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
    startRef.current = clock() - tRef.current;
    if (skip) {
      onDone?.();
      bump();
      return;
    }
    if (sound) sfx('whoosh');
    let raf = 0;
    const loop = (now: number) => {
      if (hold()) startRef.current = now - tRef.current; // preview / e2e hold: the reels wait where they are
      else if (!pausedRef.current) apply(now - startRef.current);
      // Stop once the tape has settled so we don't re-render the digit strips every frame forever
      // (that starved taps / the swipe on phones after the 076af39 all-reels spin).
      if (tRef.current >= SLOT_REVEAL_MS && doneRef.current && !pausedRef.current) { raf = 0; return; }
      raf = requestAnimationFrame(loop);
    };
    const startLoop = () => { if (!raf) raf = requestAnimationFrame(loop); };
    startLoop();
    const failSafe = setTimeout(() => {
      if (!doneRef.current && !hold()) apply(Math.max(tRef.current, SLOT_REACTION_MS));
    }, SLOT_FAILSAFE_MS);
    const api: SlotRevealApi = {
      duration: SLOT_REVEAL_MS,
      seek: (ms) => {
        pausedRef.current = true;
        const t = Math.max(0, Math.min(SLOT_REVEAL_MS, ms));
        startRef.current = clock() - t;
        apply(t, { silent: true });
      },
      pause: () => { pausedRef.current = true; },
      play: () => {
        pausedRef.current = false;
        startRef.current = clock() - tRef.current;
        startLoop();
      },
      t: () => tRef.current,
      done: () => doneRef.current,
      landed: () => landedRef.current,
    };
    if (typeof globalThis !== 'undefined') (globalThis as any).__pricelifeSlot = api;
    return () => {
      cancelAnimationFrame(raf);
      clearTimeout(failSafe);
      if (typeof globalThis !== 'undefined' && (globalThis as any).__pricelifeSlot === api) (globalThis as any).__pricelifeSlot = undefined;
    };
    // price identity only: a new item remounts via key
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [price, skip]);

  const t = tRef.current;
  const label = formatMoney(price);
  let d = 0;

  return (
    <View
      testID="actual-price"
      accessible
      accessibilityLabel={label}
      pointerEvents="none"
      style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', alignSelf: 'center', paddingHorizontal: 2, paddingVertical: 4 }}
    >
      {symbols.map((ch, i) => {
        if (!isDigit(ch)) {
          const mid = ch === ',' || ch === '.';
          const slotW = mid ? Math.round(digitW * 0.5) : Math.round(digitW * 0.62);
          const fs = mid ? Math.round(digitH * 0.42) : Math.round(digitH * 0.62);
          return (
            <View key={i} style={{ width: slotW, height: digitH, alignItems: 'center', justifyContent: mid ? 'flex-end' : 'center', paddingBottom: mid ? Math.round(digitH * 0.16) : 0 }}>
              <Text style={[{ fontFamily: mid ? F.hud : F.display, fontSize: fs, lineHeight: fs, color: C.gold, textAlign: 'center' }, textGlow(C.gold, 6, 0.7)]}>{ch}</Text>
            </View>
          );
        }
        const idx = d++;
        const target = Number(ch);
        const landAt = lands[idx];
        const { offset, spinning } = reelOffset(t, target, landAt, idx * 3 + 1);
        const landed = !spinning && t >= landAt;
        const col = landed ? C.gold : C.glowA;
        const y = -(offset * digitH);
        const blur = spinning ? Math.min(5, 1.8 + Math.max(0, landAt - t) / 140) : 0;
        return (
          <View
            key={i}
            testID={`slot-digit-${idx}`}
            {...({ dataSet: { landed: landed ? 'true' : 'false', spinning: spinning ? 'true' : 'false' } } as any)}
            style={[{ width: digitW, height: digitH, borderRadius: 8, borderWidth: landed ? 2 : 1.5, borderColor: col, backgroundColor: 'rgba(8,10,32,0.94)', overflow: 'hidden', marginHorizontal: 2, alignItems: 'center' }, boxGlow(col, landed ? 12 : 7, landed ? 0.95 : 0.55)]}
          >
            <View
              pointerEvents="none"
              style={[
                { position: 'absolute', left: 0, right: 0, top: 0, height: digitH * STRIP * 10, transform: [{ translateY: y }] },
                web && blur && !isIosWeb() ? ({ filter: `blur(${blur}px)` } as any) : null,
              ]}
            >
              {Array.from({ length: STRIP * 10 }, (_, k) => (
                <View key={k} style={{ height: digitH, alignItems: 'center', justifyContent: 'center' }}>
                  <Text style={[{ fontFamily: F.hud, fontSize: Math.round(digitH * 0.72), lineHeight: digitH, color: landed ? C.gold : '#fff' }, textGlow(col, 5, 0.55)]}>{DIGITS[k % 10]}</Text>
                </View>
              ))}
            </View>
            {web ? <View pointerEvents="none" style={{ position: 'absolute', inset: 0, zIndex: 3, backgroundImage: `linear-gradient(180deg, ${hexA('#05071A', 0.88)} 0%, transparent 22%, transparent 78%, ${hexA('#05071A', 0.88)} 100%)` } as any} /> : null}
          </View>
        );
      })}
    </View>
  );
}

