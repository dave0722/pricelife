/** Profile (NEON-SPEC screen 6): avatar card with level + XP, stat tiles, character upgrades (4 outfits), footer. */
import React from 'react';
import { View, Image, Text, Pressable } from 'react-native';
import { useWindowDimensions } from '../ui/frame';
import { ScreenShell } from '../ui/Shell';
import { useStore, go } from '../store/game';
import { playerStatus } from '../game/progress';
import { MODE_IMG, MODE_ASPECT } from '../ui/neon/assets';
import { C, F } from '../ui/theme';
import { NeonCard, NeonProgress, Icon, hexA, boxGlow, textGlow } from '../ui/neon/kit';
import { usePlayerLook } from '../ui/neon/look';
import { dailyWins, OUTFIT_WEALTH } from '../ui/neon/player';
import { formatShort } from '../game/format';
import { tagProgress, tagBarLabel } from '../game/wealthTags';
import { Rise, Pop, Float } from '../ui/neon/motion';
import { t } from '../i18n';

export function ProfileScreen() {
  const g = useStore((s) => s.game);
  const look = usePlayerLook(); const ch = look.ch; const OUTFITS = look.imgs;
  const st = playerStatus(g);
  const tag = tagProgress(g.fortune);
  const cur = st.outfit;
  const { width: W } = useWindowDimensions();
  const cardW = Math.floor(Math.min(96, (Math.min(W, 520) - 36 - 3 * 18) / 4)); const cardH = Math.round(cardW * 1.3);
  const mode = st.mode;
  const acc = g.stats.rounds ? Math.round((g.stats.correct / g.stats.rounds) * 100) : 0;
  return (
    <ScreenShell testID="screen-profile" scroll footer={150}
      right={<Pressable testID="btn-profile-settings" accessibilityRole="button" accessibilityLabel={t('Settings')} onPress={() => go('settings')} hitSlop={8} style={{ width: 40, height: 40, alignItems: 'center', justifyContent: 'center' }}><Icon name="gear" size={24} color={C.glowA} stroke={2.2} /></Pressable>}
      title={t('Profile')}>
      <Rise>
        <NeonCard pad={14} style={{ flexDirection: 'row', alignItems: 'center' }}>
          <Pressable testID="btn-profile" accessibilityRole="button" accessibilityLabel={t('Edit player')} onPress={() => go('character')}>
            <View style={[{ width: 92, height: 92, borderRadius: 16, borderWidth: 2.5, borderColor: C.glowB, overflow: 'hidden', backgroundColor: C.surface2 }, boxGlow(C.glowB, 12, 0.9)]}>
              <Image source={OUTFITS[cur]} style={{ width: '100%', height: '130%' }} resizeMode="cover" />
            </View>
          </Pressable>
          <View style={{ flex: 1, marginLeft: 14 }}>
            <Text numberOfLines={1} style={{ fontFamily: F.display, fontSize: 22, color: '#fff' }} testID="profile-name">{g.profile.nickname}</Text>
            <Text style={[{ fontFamily: F.hud, fontSize: 14, color: tag.cur.color, letterSpacing: 1 }, textGlow(tag.cur.color, 6, 0.7)]} testID="profile-tag">#{tag.cur.tag}</Text>
            <View style={{ marginTop: 8 }}><NeonProgress value={tag.frac} height={8} color={tag.next?.color ?? tag.cur.color} testID="profile-tag-bar" /></View>
            <Text style={{ fontFamily: F.bold, fontSize: 11.5, color: C.textDim, marginTop: 4 }} testID="profile-tag-progress">{tagBarLabel(g.fortune)}</Text>
          </View>
        </NeonCard>
      </Rise>
      <Rise delay={80}>
        <View style={{ flexDirection: 'row', gap: 10, marginTop: 12 }}>
          <Tile icon="trophy" label={t('Daily Wins')} value={`${dailyWins(g)}`} color={C.gold} />
          <Tile icon="target" label={t('Accuracy')} value={`${acc}%`} color={C.glowA} />
          <Tile icon="bolt" label={t('Total Earned')} value={st.coinsLabel} color={C.win} testID="profile-fortune" />
        </View>
      </Rise>
      <Rise delay={140}>
        <Text style={[{ fontFamily: F.display, fontSize: 18, color: C.glowA, textAlign: 'center', marginTop: 18, textTransform: 'uppercase' }, textGlow(C.glowA, 10, 0.8)]}>{t('Character Upgrades')}</Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 10 }}>
          {OUTFITS.map((src, i) => {
            const got = i <= cur; const last = i === OUTFITS.length - 1;
            const col = last ? C.gold : i === cur ? C.glowB : C.glowA;
            return (
              <React.Fragment key={i}>
                {i > 0 && <Icon name="chevron" size={14} color={got ? C.glowA : 'rgba(185,192,224,0.4)'} stroke={2.6} />}
                <Pop delay={200 + i * 90}>
                  <View testID={`outfit-${i + 1}`} {...({ dataSet: { got: got ? 'true' : 'false' } } as any)} style={{ alignItems: 'center' }}>
                    <View style={[{ width: cardW, height: cardH, borderRadius: 12, borderWidth: 2, borderColor: hexA(col, got ? 1 : 0.5), overflow: 'hidden', backgroundColor: C.surface2, opacity: got ? 1 : 0.55 }, got || last ? boxGlow(col, 10, got ? 0.8 : 0.4) : null]}>
                      <Image source={src} style={{ width: '100%', height: '100%' }} resizeMode="cover" />
                      {!got && <View style={{ position: 'absolute', right: 4, top: 4 }}><Icon name="lock" size={14} color="#fff" /></View>}
                    </View>
                    <Text testID={`outfit-${i + 1}-need`} numberOfLines={1} style={{ fontFamily: F.hud, fontSize: 10, marginTop: 4, color: got ? C.textDim : last ? C.gold : '#fff', opacity: got ? 0.7 : 1 }}>{got ? t('UNLOCKED') : formatShort(OUTFIT_WEALTH[i])}</Text>
                  </View>
                </Pop>
              </React.Fragment>
            );
          })}
        </View>
        <Text style={{ fontFamily: F.body, fontSize: 11, color: C.textDim, textAlign: 'center', marginTop: 8 }}>{t('Outfits unlock with your wealth. Outfits you already have stay unlocked.')}</Text>
      </Rise>
      <Rise delay={200}>
        <NeonCard color={C.glowB} pad={12} style={{ marginTop: 14, flexDirection: 'row', alignItems: 'center' }} testID="profile-ride">
          <View style={{ width: 84, height: 52, alignItems: 'center', justifyContent: 'center' }}>
            <Float amp={3} ms={2200}><Image source={MODE_IMG[mode]} style={{ height: 50, width: Math.min(84, 50 * MODE_ASPECT[mode]) }} resizeMode="contain" /></Float>
          </View>
          <View style={{ flex: 1, marginLeft: 10 }}>
            <Text style={{ fontFamily: F.hud, fontSize: 10.5, letterSpacing: 1.2, color: C.glowB }}>{t('YOUR RIDE')}</Text>
            <Text testID="profile-ride-name" numberOfLines={1} style={{ fontFamily: F.display, fontSize: 17, color: '#fff' }}>{st.rideLabel}</Text>
            <View style={{ marginTop: 6 }}><NeonProgress value={st.rideFrac} height={6} color={C.glowB} /></View>
            <Text testID="profile-next-ride" numberOfLines={1} style={{ fontFamily: F.bold, fontSize: 11, color: C.textDim, marginTop: 3 }}>{st.nextRideText}</Text>
          </View>
        </NeonCard>
      </Rise>
      <Rise delay={240}>
        <NeonCard color={C.gold} pad={12} style={{ marginTop: 14 }} testID="profile-records">
          <Text style={{ fontFamily: F.hud, fontSize: 10.5, letterSpacing: 1.2, color: C.gold, marginBottom: 6 }}>{t('LIFETIME RECORDS')}</Text>
          <View style={{ flexDirection: 'row' }}>
            <Record label={t('Best daily')} value={t('{n} pts', { n: g.stats.bestDaily })} testID="record-best-daily" />
            <Record label={t('Longest streak')} value={g.daily.bestStreak === 1 ? t('1 day') : t('{n} days', { n: g.daily.bestStreak })} testID="record-best-streak" />
            <Record label={t('Top milestone')} value={st.topMilestone} testID="record-top-tier" />
          </View>
        </NeonCard>
      </Rise>
    </ScreenShell>
  );
}

function Record({ label, value, testID }: { label: string; value: string; testID: string }) {
  return (
    <View style={{ flex: 1, alignItems: 'center', paddingHorizontal: 2 }} testID={testID} accessible accessibilityLabel={`${label}: ${value}`}>
      <Text numberOfLines={1} style={{ fontFamily: F.display, fontSize: value.length > 10 ? 12.5 : 15, color: '#fff' }}>{value}</Text>
      <Text numberOfLines={1} style={{ fontFamily: F.body, fontSize: 10.5, color: C.textDim, marginTop: 2 }}>{label}</Text>
    </View>
  );
}

function Tile({ icon, label, value, color, testID }: { icon: any; label: string; value: string; color: string; testID?: string }) {
  return (
    <NeonCard pad={10} style={{ flex: 1, alignItems: 'center' }} color={color}>
      <Icon name={icon} size={20} color={color} stroke={2.2} />
      <Text testID={testID} numberOfLines={1} adjustsFontSizeToFit style={{ fontFamily: F.display, fontSize: 18, color: '#fff', marginTop: 4 }}>{value}</Text>
      <Text numberOfLines={1} style={{ fontFamily: F.body, fontSize: 10.5, color: C.textDim }}>{label}</Text>
    </NeonCard>
  );
}
