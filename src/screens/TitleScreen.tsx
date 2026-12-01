/** Title: the painted road at night with the parallax layers and pulses, big glowing PRICELIFE wordmark, PLAY NOW. */
import React, { useRef } from 'react';
import { View, Image, Text } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { go, actions } from '../store/game';
import { C, F } from '../ui/theme';
import { sfx } from '../ui/feedback';
import { Wordmark, NeonButton, hexA, textGlow } from '../ui/neon/kit';
import { NEON, MODE_IMG, MODE_ASPECT } from '../ui/neon/assets';
import { MAP_W, MAP_H } from '../ui/neon/road';
import { Parallax, RoadPulses, Pop, Rise, Float, useCssMask, PreloadImages } from '../ui/neon/motion';
import { ITEM_IMG } from '../ui/itemImages';
import { useBottomInset, BOTTOM_MARGIN } from '../ui/bottomInset';
import { RestoreFromCodeLink } from './SaveCodePanel';
import { useStableViewport } from '../ui/viewport';
import { t } from '../i18n';

export function Logo({ size = 60 }: { size?: number }) {
  return (
    <View style={{ alignItems: 'center' }}>
      <Wordmark height={size} />
      <Text style={[{ fontFamily: F.hud, fontSize: Math.max(11, size * 0.22), letterSpacing: 1.6, color: C.glowA, marginTop: 6 }, textGlow(C.glowA, 6, 0.7)]}>{t('GUESS THE PRICE. UPGRADE YOUR LIFE.')}</Text>
    </View>
  );
}

export function TitleScreen() {
  const ins = useSafeAreaInsets();
  const bottom = useBottomInset();
  const { width: W, height: H } = useStableViewport();
  const k = Math.max(W / MAP_W, H / MAP_H); const mw = MAP_W * k, mh = MAP_H * k;
  const fg = useRef<any>(null);
  useCssMask(fg, 'linear-gradient(to bottom, transparent 25%, #000 31%)');
  const img = { position: 'absolute' as const, left: (W - mw) / 2, top: H - mh, width: mw, height: mh };
  return (
    <View style={{ flex: 1, backgroundColor: C.sky0, overflow: 'hidden', overscrollBehavior: 'none' } as any} testID="screen-title-main">
      <PreloadImages sources={[NEON.footer, NEON.chest, ...Object.values(MODE_IMG).slice(0, 4)]} />
      <View pointerEvents="none" testID="title-bg" style={{ position: 'absolute', left: 0, top: 0, right: 0, bottom: 0, overflow: 'hidden' }}>
        <Parallax depth={5} drift={0}><Image testID="title-bg-map" source={NEON.map} style={img} /></Parallax>
        <Parallax depth={14} drift={0}>
          <View ref={fg} style={{ position: 'absolute', left: 0, top: 0, right: 0, bottom: 0 }}><Image source={NEON.map} style={img} /></View>
          <View style={img}><RoadPulses mask={NEON.mapNeon} /></View>
        </Parallax>
      </View>
      <LinearGradient pointerEvents="none" colors={[hexA(C.sky0, 0.92), hexA(C.sky0, 0.2), hexA('#070A1E', 0), hexA('#070A1E', 0.92)]} locations={[0, 0.32, 0.6, 0.92]} style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 }} />
      <View style={{ paddingTop: ins.top + Math.min(70, H * 0.08), alignItems: 'center' }}>
        <Pop from={0.7} ms={900}><Float amp={5} ms={3200}><Logo size={Math.min(54, W * 0.13)} /></Float></Pop>
      </View>
      <View style={{ flex: 1 }} />
      <View style={{ paddingBottom: Math.max(ins.bottom, bottom) + 28, paddingHorizontal: 24, width: '100%', maxWidth: 520, alignSelf: 'center' }}>
        <Rise delay={350}>
          <NeonButton testID="btn-play" title={t('Play Now')} icon="play" variant="magenta" pulse onPress={() => { sfx('whoosh'); actions.titlePlay(); }} />
        </Rise>
        <Text style={{ fontFamily: F.body, fontSize: 12, color: C.textDim, marginTop: 12, textAlign: 'center' }}>{t('Free to play · No account · Virtual money only')}</Text>
        <RestoreFromCodeLink style={{ marginTop: 14 }} />
      </View>
    </View>
  );
}
