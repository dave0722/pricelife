import React, { useState } from 'react';
import { View, Pressable, Platform } from 'react-native';
import Constants from 'expo-constants';
import { ScreenShell } from '../ui/Shell';
import { GameText, GlossyButton, Body, Panel, Toggle } from '../ui/components';
import { UI } from '../ui/assets';
import { useStore, actions, go, setUi, toast } from '../store/game';
import { THEMES } from '../ui/themes';
import { C } from '../ui/theme';
import { sfx } from '../ui/feedback';
import { Image, Text } from 'react-native';
import { usePlayerLook } from '../ui/neon/look';
import { Icon, hexA, boxGlow } from '../ui/neon/kit';
import { F } from '../ui/theme';
import { OUTFIT_WEALTH } from '../ui/neon/player';
import { formatShort } from '../game/format';
import { PRIVACY_STATS_NOTE } from '../legal/texts';
import { PushSettingsRow } from '../push/PushPrompt';
import { SaveCodePanel } from './SaveCodePanel';
import { t as tx, LANG_NAMES, LANGS, getLangPref, setLangPref, type LangPref } from '../i18n';

/** Language (David, Nov 26 2026): Auto follows the browser's language; a manual pick is kept on this device only. */
function LanguagePicker() {
  const [pref, setPref] = useState<LangPref>(getLangPref());
  const opts: LangPref[] = ['auto', ...LANGS];
  const pick = (p: LangPref) => {
    if (p === pref) return;
    sfx('tick'); setPref(p); setLangPref(p);
    // reload so every label (including ones built when the app started) switches language
    if (Platform.OS === 'web' && typeof location !== 'undefined') setTimeout(() => location.reload(), 120);
  };
  return (
    <Panel style={{ marginBottom: 14 }} testID="language-picker">
      <Body heavy size={16}>{tx('Language')}</Body>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 10 }}>
        {opts.map((p) => {
          const on = p === pref;
          return (
            <Pressable key={p} testID={`lang-${p}`} accessibilityRole="radio" accessibilityState={{ selected: on }} accessibilityLabel={p === 'auto' ? tx('Auto (device language)') : LANG_NAMES[p]} onPress={() => pick(p)}
              style={({ pressed }) => [{ paddingHorizontal: 12, paddingVertical: 7, borderRadius: 999, borderWidth: 1.5, borderColor: on ? C.glowA : 'rgba(185,192,224,0.25)', backgroundColor: on ? 'rgba(34,230,255,0.15)' : 'transparent', transform: [{ scale: pressed ? 0.96 : 1 }] }]}>
              <Body heavy size={13}>{p === 'auto' ? tx('Auto') : LANG_NAMES[p]}</Body>
            </Pressable>
          );
        })}
      </View>
      <Body size={11} style={{ opacity: 0.7, marginTop: 8, lineHeight: 16 }}>{tx('Auto uses your device language. Prices stay in US dollars.')}</Body>
    </Panel>
  );
}

/** Settings > Character: opens the character picker (progress is shared, switching never resets it). */
function CharacterRow() {
  const look = usePlayerLook(); const nick = useStore((s) => s.game.profile.nickname);
  return (
    <Pressable testID="btn-change-character" accessibilityRole="button" accessibilityLabel={tx('{name}. Change character or name', { name: nick })} onPress={() => { sfx('tick'); go('character'); }}
      style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', minHeight: 72, padding: 12, marginBottom: 14, borderRadius: 18, borderWidth: 1.5, borderColor: hexA(look.ch.color, 0.8), backgroundColor: C.card, transform: [{ scale: pressed ? 0.98 : 1 }] }, boxGlow(look.ch.color, 10, 0.5)]}>
      <View style={{ width: 52, height: 52, borderRadius: 12, overflow: 'hidden', borderWidth: 1.5, borderColor: look.ch.color }}>
        <Image source={look.img} style={{ width: 52, height: 74 }} resizeMode="cover" />
      </View>
      <Text numberOfLines={1} style={{ flex: 1, marginLeft: 12, fontFamily: F.display, fontSize: 21, color: '#fff' }} testID="settings-player-name">{nick}</Text>
      <Text style={{ fontFamily: F.hud, fontSize: 13, color: C.glowA, marginRight: 4 }}>{tx('Change')}</Text>
      <Icon name="chevron" size={20} color={C.glowA} stroke={2.6} />
    </Pressable>
  );
}

const SCORING_ROWS: [string, string][] = [[tx('Within {n}%', { n: 1 }), '+100'], [tx('{range}% off', { range: '1-5' }), '+80'], [tx('{range}% off', { range: '5-10' }), '+60'], [tx('{range}% off', { range: '10-20' }), '+40'], [tx('{range}% off', { range: '20-35' }), '+20'], [tx('{range}% off', { range: '35-50' }), '0'], [tx('More than 50% off or no pick'), '-25']];

const Q = [{ id: 'auto', label: tx('Auto') }, { id: 'ultra', label: tx('Ultra') }, { id: 'high', label: tx('High') }, { id: 'medium', label: tx('Medium') }, { id: 'low', label: tx('Low') }, { id: 'off', label: tx('Off') }] as const;

export function SettingsScreen() {
  const st = useStore((s) => s.game.settings);
  const lowAuto = useStore((s) => s.ui.runtimeQualityLow);
  const [confirm, setConfirm] = useState(0);
  return (
    <ScreenShell title={tx('Settings')} titleIcon="gear" testID="screen-settings" scroll tab="settings">
      <CharacterRow />
      <LanguagePicker />
      <Panel style={{ marginBottom: 14 }} testID="how-to-play">
        <Body heavy size={16}>{tx('How to play')}</Body>
        <Body size={13} style={{ marginTop: 6, lineHeight: 19 }}>{tx('Pick the price you think is right from 6 choices. One is the exact price; the others are a few percent to more than 50% off, and the exact price can be anywhere in the list. You have 10 seconds per question. Score by how close your pick is:')}</Body>
        <View style={{ marginTop: 8 }} testID="scoring-table">
          {SCORING_ROWS.map(([band, pts]) => (
            <View key={band} style={{ flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 3, borderBottomWidth: 1, borderBottomColor: 'rgba(255,255,255,0.08)' }}>
              <Body size={13}>{band}</Body>
              <Body heavy size={13} style={{ color: pts.startsWith('-') ? C.lose : pts === '0' ? C.textDim : C.win }}>{tx('{n} pts', { n: pts })}</Body>
            </View>
          ))}
        </View>
        <Body size={12} style={{ marginTop: 8, opacity: 0.8, lineHeight: 17 }}>{tx('Run and lifetime totals never go below 0. Within 10% keeps your combo going. Outfits unlock with wealth: {list}. Outfits you have unlocked stay unlocked.', { list: OUTFIT_WEALTH.slice(1).map((w) => formatShort(w)).join(' / ') })}</Body>
        <Body size={11} style={{ marginTop: 8, opacity: 0.7, lineHeight: 16 }} testID="price-note">{tx('Prices are demo data: typical U.S. prices (estimates), not verified quotes.')}</Body>
      </Panel>
      <Panel style={{ marginBottom: 14 }}>
        <Body heavy size={16}>{tx('Color theme')}</Body>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 12 }} testID="theme-picker">
          {THEMES.map((t) => {
            const on = st.theme === t.id;
            return (
              <Pressable key={t.id} testID={`theme-${t.id}`} accessibilityRole="radio" accessibilityState={{ selected: on }} accessibilityLabel={tx('{name} theme', { name: tx(t.name) })}
                onPress={() => { sfx('tick'); actions.settings({ theme: t.id }); }}
                style={({ pressed }) => [{ width: '30.5%', borderRadius: 14, padding: 8, backgroundColor: on ? 'rgba(34,230,255,0.12)' : 'transparent', borderWidth: 1.5, borderColor: on ? C.glowA : 'rgba(185,192,224,0.25)', transform: [{ scale: pressed ? 0.96 : 1 }] }]}>
                <View style={{ height: 34, borderRadius: 10, overflow: 'hidden', flexDirection: 'row' }}>
                  {[t.ui.bg, t.ui.surface, t.ui.accent, t.ui.gold].map((c, i) => <View key={i} style={{ flex: 1, backgroundColor: c }} />)}
                </View>
                <Body size={12} heavy style={{ marginTop: 6, textAlign: 'center' }}>{tx(t.name)}</Body>
              </Pressable>
            );
          })}
        </View>
      </Panel>
      <Panel>
        <Toggle label={tx('Sound effects')} value={st.sound} onChange={(v) => actions.settings({ sound: v })} testID="toggle-sound" />
        {Platform.OS !== 'web' && <Toggle label={tx('Haptics (vibration)')} value={st.haptics} onChange={(v) => actions.settings({ haptics: v })} testID="toggle-haptics" />}
        <Toggle label={tx('Reduce motion')} value={st.reducedMotion} onChange={(v) => actions.settings({ reducedMotion: v })} testID="toggle-motion" />
        <Toggle label={tx('Camera shake')} value={st.cameraShake !== false} onChange={(v) => actions.settings({ cameraShake: v })} testID="toggle-shake" />
        <PushSettingsRow />
        <Body heavy size={16} style={{ marginTop: 8 }}>{tx('Effects quality')}</Body>
        <View style={{ flexDirection: 'row', backgroundColor: 'rgba(0,0,0,0.3)', borderRadius: 999, padding: 4, marginTop: 6, borderWidth: 1, borderColor: 'rgba(34,230,255,0.3)' }}>
          {Q.map((q) => (
            <Pressable key={q.id} testID={`quality-${q.id}`} accessibilityRole="radio" accessibilityState={{ selected: st.quality === q.id }} onPress={() => { sfx('tick'); actions.settings({ quality: q.id }); if (q.id === 'auto') setUi({ runtimeQualityLow: false }); }}
              style={{ flex: 1, paddingVertical: 7, borderRadius: 999, alignItems: 'center', backgroundColor: st.quality === q.id ? 'rgba(34,230,255,0.18)' : 'transparent', borderWidth: 1.5, borderColor: st.quality === q.id ? C.glowA : 'transparent' }}>
              <Body heavy size={12}>{q.label}</Body>
            </Pressable>
          ))}
        </View>
        <Body size={12} style={{ opacity: 0.75, marginTop: 4 }}>{st.quality === 'auto' ? (lowAuto ? tx('Auto switched to Low for smoother play on this device.') : tx('Auto lowers detail if the game runs slowly.')) : st.quality === 'off' ? tx('Light pulses and particle bursts are off (best battery life).') : ' '}</Body>
      </Panel>

      <Panel style={{ marginTop: 12 }}>
        <Body size={12} style={{ textAlign: 'center', opacity: 0.75, marginBottom: 10, lineHeight: 17 }} testID="privacy-stats-note">{PRIVACY_STATS_NOTE}</Body>
        <GlossyButton title={tx('Privacy Policy')} color="ghost" size="sm" onPress={() => { setUi({ legalDoc: 'privacy' }); go('legal'); }} testID="btn-privacy" />
        <View style={{ height: 8 }} />
        <GlossyButton title={tx('Terms of Use')} color="ghost" size="sm" onPress={() => { setUi({ legalDoc: 'terms' }); go('legal'); }} testID="btn-terms" />
        <View style={{ height: 8 }} />
        <GlossyButton title={tx('Credits & Licenses')} color="ghost" size="sm" onPress={() => { setUi({ legalDoc: 'credits' }); go('legal'); }} testID="btn-credits" />
      </Panel>

      <SaveCodePanel />

      <Panel style={{ marginTop: 12 }}>
        <GameText size={20} color={C.lose}>{tx('Reset Progress')}</GameText>
        <Body size={13} style={{ textAlign: 'center', opacity: 0.85, marginVertical: 6 }}>{tx('Permanently deletes all game data on this device: wealth, streaks, scores, character and settings. This does not delete a save code you already wrote down.')}</Body>
        {confirm === 0 ? (
          <GlossyButton title={tx('Reset Progress')} color="red" size="md" onPress={() => setConfirm(1)} testID="btn-reset" />
        ) : (
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <GlossyButton title={tx('Cancel')} color="ghost" size="md" style={{ flex: 1 }} onPress={() => setConfirm(0)} testID="btn-reset-cancel" />
            <GlossyButton title={tx('Delete All')} color="red" size="md" style={{ flex: 1 }} onPress={async () => { await actions.resetAll(); toast(tx('All game data deleted')); }} testID="btn-reset-confirm" />
          </View>
        )}
      </Panel>
      <Body size={11} style={{ textAlign: 'center', opacity: 0.6, marginTop: 12 }} testID="app-version">PriceLife v{Constants.expoConfig?.version ?? '1.0.0'} · {tx('Free · No ads · No account · Prices are demo data')}</Body>
    </ScreenShell>
  );
}
