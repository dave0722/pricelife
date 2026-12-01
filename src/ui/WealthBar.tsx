/**
 * Slim end-of-game wealth bar (David, t433u / t435u).
 * One rAF loop writes transform + text into the DOM and STOPS when finished — no lingering
 * re-render loop (same lesson as the 5c500d5 PriceReels bug).
 */
import React, { useEffect, useRef } from 'react';
import { Text, View } from 'react-native';
import { formatShort } from '../game/format';
import { fortuneBefore, wealthAt, wealthBarView, WEALTH_BAR_DELAY_MS, WEALTH_BAR_DURATION_MS } from '../game/wealthBar';
import { C, F } from './theme';
import { hexA } from './neon/glow';
import { useReduced } from './neon/motion';
import { t } from '../i18n';

function setNodeText(ref: { current: any }, value: string) {
  const n = ref.current as any;
  if (!n) return;
  if (typeof n.textContent === 'string' || (n && 'textContent' in n)) n.textContent = value;
  else n.setNativeProps?.({ text: value });
}

function setFill(ref: { current: any }, p: number) {
  const n = ref.current as any;
  if (!n) return;
  const v = Math.max(0, Math.min(1, p));
  if (n.style) {
    n.style.transform = `scaleX(${v})`;
    n.style.transformOrigin = 'left center';
  } else {
    n.setNativeProps?.({ style: { transform: [{ scaleX: v }], transformOrigin: 'left center' } });
  }
}

export function WealthBar({
  fortune,
  earned,
  compact,
  delay = WEALTH_BAR_DELAY_MS,
  duration = WEALTH_BAR_DURATION_MS,
  potEmpty,
  hideEarned,
}: {
  fortune: number;
  earned: number;
  compact?: boolean;
  delay?: number;
  duration?: number;
  potEmpty?: boolean;
  /** Ladder results: keep the bar, hide the small +$ line (the big earned amount stays on the card). */
  hideEarned?: boolean;
}) {
  const reduced = useReduced();
  const from = fortuneBefore(fortune, earned);
  const to = Math.max(from, Math.max(0, Math.round(Number(fortune) || 0)));
  const gain = Math.max(0, to - from);
  const start = wealthBarView(from);
  const end = wealthBarView(to);
  const fillRef = useRef<any>(null);
  const earnedRef = useRef<any>(null);
  const tierRef = useRef<any>(null);
  const nextRef = useRef<any>(null);
  const earnedWrapRef = useRef<any>(null);

  const apply = (w: number, shownGain: number, fade = 1) => {
    const view = wealthBarView(w);
    setFill(fillRef, view.progress);
    setNodeText(tierRef, view.tier);
    setNodeText(nextRef, view.next ?? '');
    if (gain > 0) setNodeText(earnedRef, `+${formatShort(shownGain)}`);
    const wrap = earnedWrapRef.current as any;
    if (wrap?.style && gain > 0) wrap.style.opacity = String(Math.max(0, Math.min(1, fade)));
  };

  useEffect(() => {
    const finish = () => apply(to, gain, 1);
    if (reduced || gain <= 0 || duration <= 0) { finish(); return; }
    apply(from, 0, 0);
    let raf = 0;
    const t = setTimeout(() => {
      const t0 = performance.now();
      const step = (ts: number) => {
        const u = Math.min(1, (ts - t0) / duration);
        const w = wealthAt(from, to, u);
        const e = easeShown(u);
        apply(w, gain * e, Math.min(1, u / 0.2));
        if (u < 1) raf = requestAnimationFrame(step);
        else finish();
      };
      raf = requestAnimationFrame(step);
    }, Math.max(0, delay));
    if (typeof globalThis !== 'undefined') {
      (globalThis as any).__pricelifeWealthBar = {
        from, to, gain,
        seek: (u: number) => { const w = wealthAt(from, to, u); apply(w, gain * easeShown(u), u <= 0 ? 0 : 1); },
        finish,
      };
    }
    return () => {
      clearTimeout(t);
      if (raf) cancelAnimationFrame(raf);
      if ((globalThis as any).__pricelifeWealthBar) delete (globalThis as any).__pricelifeWealthBar;
    };
  }, [from, to, gain, reduced, delay, duration]);

  const fs = compact ? 10 : 11;
  return (
    <View testID="summary-wealth-bar" pointerEvents="none" accessibilityRole="progressbar"
      accessibilityValue={{ min: 0, max: 100, now: Math.round(end.progress * 100) }}
      accessibilityLabel={`${end.tier}${end.next ? ` → ${end.next}` : ''}${gain > 0 ? `, +${formatShort(gain)}` : potEmpty ? ', ' + t("Today's bonus cash is used up") : ''}`}
      style={{ alignSelf: 'stretch', marginTop: compact ? 8 : 12 }}>
      {gain > 0 && !hideEarned ? (
        <View ref={earnedWrapRef} style={{ alignItems: 'center', marginBottom: 2, opacity: reduced ? 1 : 0 }}>
          <Text ref={earnedRef} testID="summary-wealth-earned" style={{ fontFamily: F.bodyHeavy, fontSize: compact ? 11 : 12, color: C.win }}>
            {`+${formatShort(reduced ? gain : 0)}`}
          </Text>
        </View>
      ) : null}
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 4 }}>
        <Text ref={tierRef} testID="summary-wealth-tier" style={{ fontFamily: F.hud, fontSize: fs, letterSpacing: 0.6, color: C.glowA }}>{start.tier}</Text>
        <Text ref={nextRef} testID="summary-wealth-next" style={{ fontFamily: F.hud, fontSize: fs, letterSpacing: 0.6, color: C.textDim }}>{start.next ?? ''}</Text>
      </View>
      <View style={{ height: compact ? 5 : 6, borderRadius: 99, backgroundColor: 'rgba(255,255,255,0.08)', borderWidth: 1, borderColor: hexA(C.glowA, 0.35), overflow: 'hidden' }}>
        <View ref={fillRef} testID="summary-wealth-fill" style={{ width: '100%', height: '100%', borderRadius: 99, backgroundColor: C.glowA, transform: [{ scaleX: reduced ? end.progress : start.progress }], transformOrigin: 'left center' } as any} />
      </View>
      {potEmpty && gain <= 0 ? (
        <Text testID="summary-wealth-note" style={{ fontFamily: F.body, fontSize: 9, color: C.textDim, textAlign: 'center', marginTop: 4 }}>{t("Today's bonus cash is used up")}</Text>
      ) : null}
    </View>
  );
}

function easeShown(u: number) {
  const t = Math.max(0, Math.min(1, u));
  return 1 - (1 - t) ** 3;
}

