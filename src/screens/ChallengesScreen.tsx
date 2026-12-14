/** Daily Challenges (NEON-SPEC screen 5): 3 neon cards (icon circle, title, progress, reward), scene with car + chest, CLAIM REWARDS!. */
import React, { useEffect, useState } from 'react';
import { View, Image, Text } from 'react-native';
import { ScreenShell } from '../ui/Shell';
import { useStore, actions, go, toast, getStore } from '../store/game';
import { challengesForDate, isComplete, challengeProgress, challengeStateFor, ChallengeTier } from '../game/challenges';
import { challengeReward, claimableChallenges } from '../game/state';
import { playerStatus } from '../game/progress';
import { formatShort } from '../game/format';
import { msUntilNextNyMidnight, formatCountdown, nyDateKey } from '../game/time';
import { now } from '../store/clock';
import { C, F } from '../ui/theme';
import { sfx, haptic } from '../ui/feedback';
import { NeonCard, NeonButton, NeonProgress, IconBadge, Coin, Icon, textGlow } from '../ui/neon/kit';
import type { IconName } from '../ui/neon/icons';
import { NEON, MODE_IMG, MODE_ASPECT } from '../ui/neon/assets';
import { Rise, Pop, Float, CoinBurst, useReduced, web } from '../ui/neon/motion';
import { ensureHoverCss, hoverAnim, hoverShadowAnim } from '../ui/neon/hover';
import { t as tx } from '../i18n';

const TIER_COLOR: Record<ChallengeTier, string> = { easy: C.glowA, medium: C.glowB, hard: C.gold };
/** Re-render (and roll the day) this often while the screen is open, so the countdown ticks and midnight swaps the set. */
const TICK_MS = 15_000;
const TALL: Record<string, boolean> = { walk: true, skate: true, bike: true, moped: true, rocket: true };
export function ChallengesScreen() {
  const g = useStore((s) => s.game);
  const st = playerStatus(g);
  const mode = st.mode;
  const reduced = useReduced();
  const [burst, setBurst] = useState(0);
  const [, force] = useState(0);
  useEffect(() => {
    actions.tick(); ensureHoverCss();
    const t = setInterval(() => { actions.tick(); force((x) => x + 1); }, TICK_MS);
    const onVis = () => { if (typeof document !== 'undefined' && document.visibilityState === 'visible') { actions.tick(); force((x) => x + 1); } };
    if (web && typeof document !== 'undefined') document.addEventListener('visibilitychange', onVis);
    return () => { clearInterval(t); if (web && typeof document !== 'undefined') document.removeEventListener('visibilitychange', onVis); };
  }, []);
  const t = now();
  const today = nyDateKey(t);
  const cs = challengeStateFor(g.challenges, today); // today's set even if the save hasn't rolled yet (open across midnight)
  const list = challengesForDate(today);
  const claimable = claimableChallenges(g, t);
  const rewardAt = g.fortune;
  const total = claimable.reduce((a, c) => a + challengeReward(c, rewardAt), 0);
  const air = mode === 'heli' || mode === 'jet' || mode === 'rocket';
  const h = (TALL[mode] ? 62 : 50);
  const w = h * MODE_ASPECT[mode];
  const bob = reduced ? null : hoverAnim as any;
  const shadowBob = reduced ? null : hoverShadowAnim as any;
  return (
    <ScreenShell title={tx('Daily Challenges')} titleColor={C.glowB} titleIcon="calendar" testID="screen-challenges" scroll tab="challenges">
      {burst > 0 && <CoinBurst key={burst} count={36} originY={0.6} testID="fx-confetti" />}
      <Text style={{ fontFamily: F.bodyHeavy, fontSize: 14, color: '#fff', textAlign: 'center' }}>{tx('Complete challenges for bonus rewards!')}</Text>
      <View style={{ alignItems: 'center', marginTop: 6, marginBottom: 10 }}>
        <View testID="challenge-reset" accessibilityLabel={tx('New challenges in {time}, at midnight New York time', { time: formatCountdown(msUntilNextNyMidnight(t)) })} {...({ dataSet: { day: today } } as any)} style={[{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, paddingVertical: 4, borderRadius: 999, borderWidth: 1.5, borderColor: C.glowB, backgroundColor: 'rgba(10,6,30,0.55)' }, web ? { boxShadow: `0 0 10px ${C.glowB}66, inset 0 0 6px ${C.glowB}33` } as any : null]}>
          <Icon name="calendar" size={13} color={C.glowB} stroke={2.4} />
          <Text style={[{ fontFamily: F.hud, fontSize: 11.5, color: '#fff', marginLeft: 6, letterSpacing: 0.3 }, textGlow(C.glowB, 6, 0.6)]}>{tx('New challenges in {time}', { time: formatCountdown(msUntilNextNyMidnight(t)) })}</Text>
        </View>
      </View>
      {list.map((c, i) => {
        const prog = challengeProgress(cs, c);
        const done = isComplete(cs, c);
        const claimed = cs.claimed.includes(c.id);
        const col = done ? C.win : C.glowA;
        return (
          <Rise key={today + c.id} delay={i * 90} style={{ marginBottom: 10 }}>
            <View testID={`challenge-slot-${i}`} {...({ dataSet: { challenge: c.id, tier: c.tier } } as any)}>
            <NeonCard color={done && !claimed ? C.win : C.cardLine} testID={`challenge-${c.id}`} pad={12}>
              <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                <IconBadge name={c.icon as IconName} color={done ? C.win : TIER_COLOR[c.tier]} size={42} />
                <View style={{ flex: 1, marginLeft: 12 }}>
                  <Text numberOfLines={2} style={{ fontFamily: F.hud, fontSize: 14, color: '#fff' }}>{c.title}</Text>
                  <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 7 }}>
                    <View style={{ flex: 1 }}><NeonProgress value={prog / c.target} height={8} color={col} /></View>
                    <Text testID={`challenge-${c.id}-progress`} style={{ fontFamily: F.hud, fontSize: 12, color: '#fff', marginLeft: 8, minWidth: 34, textAlign: 'right' }}>{prog}/{c.target}</Text>
                  </View>
                </View>
                <View style={{ marginLeft: 10, alignItems: 'center', minWidth: 84 }}>
                  {claimed ? <Icon name="check" size={22} color={C.win} stroke={3} /> : <Coin size={20} />}
                  <Text numberOfLines={1} adjustsFontSizeToFit style={[{ fontFamily: F.hud, fontSize: 12, color: claimed ? C.win : C.gold, marginTop: 2 }, claimed ? null : textGlow(C.gold, 5, 0.5)]}>{claimed ? tx('Claimed') : '+' + formatShort(challengeReward(c, rewardAt))}</Text>
                </View>
              </View>
            </NeonCard>
            </View>
          </Rise>
        );
      })}
      <View testID="challenges-scene" style={{ height: 150, marginTop: 4, marginHorizontal: -18 }}>
        <Image source={NEON.footer} style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: 150, width: '100%' }} resizeMode="cover" />
        <View style={{ position: 'absolute', left: 0, right: 0, top: 0, height: 50, backgroundImage: `linear-gradient(${C.sky1}, transparent)` } as any} />
        <View
          testID="challenges-hero"
          accessibilityLabel={st.rideLabel}
          pointerEvents="none"
          {...({ dataSet: { mode, outfit: String(st.outfit) } } as any)}
          style={{ position: 'absolute', left: 0, right: 0, bottom: 10, alignItems: 'center' }}
        >
          <View style={{ width: w, height: h, alignItems: 'center' }}>
            {air ? null : (
              <View
                testID="challenges-hero-shadow"
                pointerEvents="none"
                style={[{
                  position: 'absolute', left: w * 0.14, right: w * 0.14, bottom: -2,
                  height: Math.max(8, h * 0.12), borderRadius: 999, backgroundColor: 'rgba(0,0,0,0.42)',
                }, web ? { boxShadow: '0 0 8px 3px rgba(0,0,0,0.28)' } as any : null, shadowBob]}
              />
            )}
            <View testID="challenges-hero-bob" style={bob}>
              <Image source={MODE_IMG[mode]} style={{ width: w, height: h }} resizeMode="contain" accessibilityLabel={st.rideLabel} />
            </View>
          </View>
        </View>
        <Pop delay={350} style={{ position: 'absolute', right: '2%', bottom: 8 }}>
          <Float amp={5} sway={0}>
            <Image testID="challenges-chest" source={NEON.chest} style={{ width: 86, height: 69 }} resizeMode="contain" />
          </Float>
        </Pop>
      </View>
      <NeonButton testID="btn-claim" style={{ marginTop: 12 }} title={claimable.length ? tx('Claim {amount}!', { amount: formatShort(total) }) : tx('Claim Rewards!')} disabled={!claimable.length} pulse={claimable.length > 0} variant="magenta"
        onPress={() => {
          const t = actions.claim();
          if (t > 0) {
            sfx('claim'); haptic('success'); setBurst((b) => b + 1); toast(tx('+{amount} added to your wealth!', { amount: formatShort(t) }));
            setTimeout(() => { if (getStore().game.pendingUpgrade) go('upgrade'); }, 900);
          }
        }} />
      {!claimable.length && <Text style={{ fontFamily: F.body, fontSize: 11.5, color: C.textDim, textAlign: 'center', marginTop: 6 }}>{tx("Complete a challenge to claim its reward. A full day's set pays about one session's earnings, and the dollar amount grows with your wealth.")}</Text>}
    </ScreenShell>
  );
}
