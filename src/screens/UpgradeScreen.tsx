/** Tier unlock: camera push-in along the painted road to the new tier's node, then the new status + new ride. */
import React, { useEffect } from 'react';
import { View, Image, Text, StyleSheet } from 'react-native';
import { useWindowDimensions } from '../ui/frame';
import { LinearGradient } from 'expo-linear-gradient';
import { useStore, actions } from '../store/game';
import { TIERS, TRAVEL_BY_TIER, TRAVEL_LABEL, modesInTier, perPointLabel } from '../game/tiers';
import { formatMoney } from '../game/format';
import { C, F } from '../ui/theme';
import { sfx, haptic } from '../ui/feedback';
import { NeonButton, NeonCard, NeonText, TopBar, hexA, boxGlow } from '../ui/neon/kit';
import { NEON, MODE_IMG, MODE_ASPECT, OUTFIT_ASPECT } from '../ui/neon/assets';
import { usePlayerLook } from '../ui/neon/look';
import { NODES, MAP_W, MAP_H } from '../ui/neon/road';
import { CoinBurst, Pop, Rise, Float, PulseRing, kf, useReduced, SPRING } from '../ui/neon/motion';
import { RocketFlame } from './MapScreen';
import { useBottomInset } from '../ui/bottomInset';
import { t } from '../i18n';

export function UpgradeScreen() {
  const up = useStore((s) => s.game.pendingUpgrade);
  const bottom = useBottomInset(); // safe area / Netlify corner badge
  const reduced = useReduced();
  const look = usePlayerLook();
  const { width: W, height: H } = useWindowDimensions();
  const to = TIERS[up?.to ?? 0];
  const from = TIERS[up?.from ?? 0];
  useEffect(() => { sfx('fanfare'); haptic('heavy'); }, [up?.to]);
  const newMode = TRAVEL_BY_TIER[to.index];
  const modeChanged = !!up && TRAVEL_BY_TIER[up.from] !== newMode;
  // camera: start framed on the old node, push in + pan up the road to the new node
  const k = W / MAP_W; const mapH = MAP_H * k;
  const camY = (n: number) => H * 0.36 - NODES[n].y * k;
  const zoom = 1.9;
  const a = NODES[from.index], b = NODES[to.index];
  const cam = reduced ? { transform: [{ translateY: camY(to.index) }, { scale: 1 }] } : kf({
    '0%': { transform: [{ translateY: camY(from.index) }, { scale: 1 }] },
    '100%': { transform: [{ translateY: camY(to.index) }, { scale: zoom }] },
  }, 2200, { ease: SPRING.smooth });
  // portrait (outfit) + ride side by side: shrink both so the row always fits the screen width
  const h = Math.min(120, (W - 36 - 14 - 8) / (1.104 * OUTFIT_ASPECT + MODE_ASPECT[newMode])); const w = h * MODE_ASPECT[newMode];
  return (
    <View style={{ flex: 1, backgroundColor: C.sky0 }} testID="screen-upgrade">
      <View pointerEvents="none" style={[StyleSheet.absoluteFill, { overflow: 'hidden' }]}>
        <View style={[{ position: 'absolute', left: 0, top: 0, width: W, height: mapH, transformOrigin: `${b.x * k}px ${b.y * k}px` } as any, cam]}>
          <Image source={NEON.map} style={{ width: W, height: mapH }} />
          <View style={{ position: 'absolute', left: b.x * k - 8, top: b.y * k - 8, width: 16, height: 16, alignItems: 'center', justifyContent: 'center' }}>
            <PulseRing size={40} color={C.gold} />
            <View style={{ width: 12, height: 12, borderRadius: 6, backgroundColor: C.gold, borderWidth: 2, borderColor: '#fff' }} />
          </View>
        </View>
        <LinearGradient colors={[hexA(C.sky0, 0.7), hexA(C.sky0, 0.05), hexA('#070A1E', 0.85), '#070A1E']} locations={[0, 0.3, 0.62, 1]} style={StyleSheet.absoluteFill} />
      </View>
      <CoinBurst count={reduced ? 0 : 30} originY={0.4} delay={1500} testID="fx-confetti" />
      <TopBar left={<View />} />
      <View style={{ flex: 1, justifyContent: 'flex-end', paddingHorizontal: 18, paddingBottom: 22 + bottom }}>
        <Pop delay={reduced ? 0 : 1400} style={{ alignItems: 'center' }}>
          <View style={{ flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'center', gap: 14 }}>
            <View style={{ alignItems: 'center' }} testID="upgrade-outfit" accessible accessibilityLabel={t('Your outfit: {name}', { name: look.name })}>
              <View style={[{ width: 0.96 * h * OUTFIT_ASPECT * 1.15, height: h * 1.15 * 0.96, borderRadius: 16, overflow: 'hidden', borderWidth: 2, borderColor: C.gold, backgroundColor: C.surface2 }, boxGlow(C.gold, 12, 0.6)]}>
                <Image source={look.img} style={{ width: '100%', height: '100%' }} resizeMode="cover" />
              </View>
            </View>
            <Float amp={6} sway={6}>
              <View style={{ width: w, height: h }}>
                {newMode === 'rocket' && <RocketFlame w={w} h={h} reduced={reduced} />}
                <Image source={MODE_IMG[newMode]} style={{ width: w, height: h }} resizeMode="contain" />
              </View>
            </Float>
          </View>
          {modeChanged ? <NeonText size={17} color={C.gold} font="hud" style={{ marginTop: 6 }} testID="travel-unlock">{t('New ride: {ride}!', { ride: TRAVEL_LABEL[newMode] })}</NeonText> : null}
        </Pop>
        <Rise delay={reduced ? 0 : 1600}>
          <NeonCard color={C.gold} style={{ alignItems: 'center', marginTop: 12 }}>
            <Text style={{ fontFamily: F.hud, fontSize: 12, letterSpacing: 2, color: C.textDim }}>{t('NEW STATUS UNLOCKED')}</Text>
            <NeonText size={38} color={C.gold} font="display" upper testID="new-status">{to.name}</NeonText>
            <NeonText size={20} color="#fff" font="hud" glow={false}>{formatMoney(to.threshold)}</NeonText>
            <View style={{ flexDirection: 'row', gap: 8, marginTop: 10 }}>
              {to.home ? <Chip label={to.home} /> : null}
              <Chip label={t('{rate} wealth', { rate: perPointLabel(to) })} />
              <Chip label={modesInTier(to.index).length > 1 ? t('{n} rides', { n: modesInTier(to.index).length }) : t('1 ride')} />
            </View>
          </NeonCard>
        </Rise>
        <Rise delay={reduced ? 0 : 1800}>
          <NeonButton armDelay={450} testID="btn-upgrade-continue" title={t('Awesome!')} variant="green" pulse style={{ marginTop: 14 }} onPress={() => actions.afterUpgrade()} />
        </Rise>
      </View>
    </View>
  );
}

function Chip({ label }: { label: string }) {
  return <View style={{ borderRadius: 999, borderWidth: 1, borderColor: hexA(C.glowA, 0.5), paddingHorizontal: 10, paddingVertical: 4, backgroundColor: hexA(C.glowA, 0.08) }}><Text style={{ fontFamily: F.bold, fontSize: 11, color: '#fff' }}>{label}</Text></View>;
}
