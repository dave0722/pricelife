/**
 * Character picker. First launch (no saved profile): "Choose Your Character" right after the title, START MY CLIMB.
 * Later (Settings > Character, or tapping your Profile portrait): the same picker to switch. Outfit progress is shared,
 * so switching never resets anything. Characters are unnamed (portrait only); the player's name is the identity and is
 * required (1-16 chars, basic profanity filter). Cards (3 + 2 grid) show each starting portrait; the panel below shows
 * starting-tee -> crown portraits for the selected one (portraits only, no labels).
 */
import React, { useEffect, useState } from 'react';
import { View, Pressable, Image, TextInput, Text } from 'react-native';
import { useWindowDimensions } from '../ui/frame';
import { ScreenShell } from '../ui/Shell';
import { takePendingInvite } from '../showdown/store';
import { CHARACTERS, characterFor, outfitName, validName, cleanName } from '../game/characters';
import { useStore, actions, go, back, getStore } from '../store/game';
import { C, F, MAX_W } from '../ui/theme';
import { sfx, haptic } from '../ui/feedback';
import { NeonButton, NeonCard, Icon, hexA, boxGlow, textGlow } from '../ui/neon/kit';
import { CHAR_OUTFITS, OUTFIT_ASPECT } from '../ui/neon/assets';
import { Pop } from '../ui/neon/motion';
import { checkProfileName, registerProfile } from '../leaderboard/sync';
import { nameKey, nicknameProblem, NICK_MESSAGES } from '../leaderboard/nickname';
import { t as tx } from '../i18n';

export function CharacterScreen() {
  const profile = useStore((s) => s.game.profile);
  const firstRun = !profile.onboarded;
  const welcome = useStore((s) => s.ui.welcomeBack);
  const [sel, setSel] = useState(characterFor(profile.characterId).id);
  const [nick, setNick] = useState(profile.nickname === 'You' ? '' : profile.nickname);
  useEffect(() => {
    if (!firstRun || !welcome) return;
    if (!nick) setNick(welcome.nickname);
    if (welcome.character) setSel(characterFor(welcome.character).id);
  }, [welcome, firstRun]);
  const { width: W } = useWindowDimensions();
  const [gridW, setGridW] = useState(0);
  const GAP = 10; const cw = gridW > 0 ? gridW : W - 36; const cardW = Math.floor((cw - 2 * GAP) / 3); const picH = Math.round(cardW * 1.2);
  const pvW = Math.round(Math.min(84, cw * 0.22)); const pvH = Math.round(pvW * 1.12);
  const ch = characterFor(sel);
  const name = validName(nick); const ok = name != null; const problem = cleanName(nick).length > 0 ? nicknameProblem(nick) : null;
  const pick = (id: string) => { if (id !== sel) { sfx('tick'); haptic('tap'); } setSel(id); };
  const [taken, setTaken] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);
  const done = async () => {
    if (!name || checking) return;
    const sameWelcome = !!(welcome && nameKey(name) === nameKey(welcome.nickname));
    const sameCurrent = !firstRun && nameKey(name) === nameKey(profile.nickname);
    setChecking(true);
    if (!sameWelcome && !sameCurrent) {
      const r = await checkProfileName(name);
      if (!r.ok) {
        setChecking(false);
        const msg = r.reason && r.reason !== 'name_taken' && NICK_MESSAGES[r.reason as keyof typeof NICK_MESSAGES]
          ? NICK_MESSAGES[r.reason as keyof typeof NICK_MESSAGES]
          : (r.suggestion ? tx('That name is taken. Try {name}.', { name: r.suggestion }) : NICK_MESSAGES.name_taken);
        setTaken(msg);
        return;
      }
    }
    actions.selectCharacter(sel, name);
    const reg = await registerProfile();
    setChecking(false);
    // Offline: the name stays on this device and the sync queue will claim it later.
    // Taken / invalid: stay here and ask for another name — never silently use Player######.
    if (!reg.ok && reg.reason !== 'offline' && reg.reason !== 'server') { setTaken(reg.error); return; }
    sfx('whoosh');
    if (firstRun) { go('map', { reset: true }); if (takePendingInvite()) go('sdInvite'); else if (getStore().ui.challenge) actions.acceptChallenge(); } else { back() || go('settings', { reset: true }); }
  };
  return (
    <ScreenShell title={firstRun ? (welcome ? tx('Welcome Back') : tx('Choose Your Character')) : tx('Character')} onBack={firstRun ? () => go('title', { reset: true }) : undefined} testID="screen-character" scroll right={null}>
      <View style={{ height: 6 }} />
      {firstRun && welcome ? (
        <Text testID="welcome-back-note" style={{ fontFamily: F.body, fontSize: 13, color: C.textDim, textAlign: 'center', marginBottom: 10, lineHeight: 19 }}>
          {tx('Welcome back, {name}. Confirm your name to keep this leaderboard identity on this device. This does not restore a reset game — use a save code for that.', { name: welcome.nickname })}
        </Text>
      ) : null}
      {/* 5 characters: 3 + 2 grid of starting-tee cards; the selected one is previewed below (tee -> King / Queen) */}
      <View onLayout={(e) => { const w = Math.floor(e.nativeEvent.layout.width); if (Math.abs(w - gridW) > 1) setGridW(w); }} style={{ flexDirection: 'row', flexWrap: 'wrap', gap: GAP, justifyContent: 'center' }} testID="char-grid" accessibilityRole="radiogroup">
        {CHARACTERS.map((c) => {
          const on = c.id === sel;
          return (
            <Pressable key={c.id} testID={c.id} accessibilityRole="radio" accessibilityLabel={c.a11y} accessibilityState={{ checked: on, selected: on }} aria-checked={on} onPress={() => pick(c.id)}
              style={({ pressed }) => [{ width: cardW, borderRadius: 16, borderWidth: on ? 2.5 : 1.5, borderColor: on ? c.color : hexA(c.color, 0.45), backgroundColor: C.card, overflow: 'hidden', transform: [{ scale: pressed ? 0.96 : 1 }], opacity: on ? 1 : 0.82 }, on ? boxGlow(c.color, 14, 0.85) : null]}>
              <View style={{ width: '100%', height: picH, overflow: 'hidden' }}>
                <Image source={CHAR_OUTFITS[c.id][0]} style={{ width: cardW, height: cardW / OUTFIT_ASPECT }} resizeMode="cover" />
                {on ? <View style={{ position: 'absolute', left: 6, top: 6, width: 24, height: 24, borderRadius: 12, backgroundColor: c.color, alignItems: 'center', justifyContent: 'center' }}><Icon name="check" size={15} color="#120A2A" stroke={3} /></View> : null}
              </View>
            </Pressable>
          );
        })}
      </View>
      <Pop key={'pv' + sel} from={0.92}>
        <NeonCard color={ch.color} style={{ marginTop: 14, flexDirection: 'row', alignItems: 'center', gap: 8 }} pad={10} testID="char-preview">
          <View style={{ alignItems: 'center' }}>
            <View style={{ width: pvW, height: pvH, borderRadius: 12, overflow: 'hidden', borderWidth: 1.5, borderColor: hexA(ch.color, 0.8) }}>
              <Image source={CHAR_OUTFITS[ch.id][0]} style={{ width: pvW, height: pvW / OUTFIT_ASPECT }} resizeMode="cover" />
            </View>
          </View>
          <Icon name="chevron" size={22} color={C.gold} stroke={3} />
          <View style={{ alignItems: 'center' }}>
            <View testID={`char-preview-${ch.id}`} accessible accessibilityLabel={`${outfitName(ch.id, 3)} preview`}
              style={[{ width: pvW, height: pvH, borderRadius: 12, overflow: 'hidden', borderWidth: 2, borderColor: C.gold }, boxGlow(C.gold, 10, 0.7)]}>
              <Image source={CHAR_OUTFITS[ch.id][3]} style={{ width: pvW, height: pvW / OUTFIT_ASPECT }} resizeMode="cover" />
            </View>
          </View>
          <Text testID="char-preview-name" numberOfLines={1} style={[{ flex: 1, marginLeft: 6, fontFamily: F.display, fontSize: 22 }, name ? { color: '#fff' } : { color: hexA('#FFFFFF', 0.35) }, name ? textGlow(ch.color, 10, 0.8) : null]}>{cleanName(nick) || tx('Your name')}</Text>
        </NeonCard>
      </Pop>
      <NeonCard style={{ width: '100%', marginTop: 14 }} pad={12}>
        <Text style={{ fontFamily: F.hud, fontSize: 13, color: '#fff', marginBottom: 6 }} nativeID="name-label">{tx('Your name')}</Text>
        <TextInput testID="input-nickname" value={nick} onChangeText={(t) => { setNick(t.slice(0, 16)); setTaken(null); }} onSubmitEditing={() => { if (ok) done(); }} returnKeyType="done" placeholder={tx('Type your name')} accessibilityLabel={tx('Your name')} placeholderTextColor="rgba(255,255,255,0.45)" maxLength={16} autoCorrect={false}
          style={{ fontFamily: F.bodyHeavy, fontSize: 17, color: '#fff', backgroundColor: 'rgba(0,0,0,0.35)', borderRadius: 12, borderWidth: 1.5, borderColor: hexA(C.glowA, 0.6), paddingHorizontal: 14, paddingVertical: 10, minHeight: 44 }} />
        <Text testID="name-hint" style={{ fontFamily: F.body, fontSize: 11.5, color: problem || taken ? C.lose : C.textDim, marginTop: 6 }}>{taken ?? (problem ? NICK_MESSAGES[problem] : tx('Shown on the leaderboard with your character, and on your share card. Names are unique. 2–16 letters or numbers.'))}</Text>
      </NeonCard>
      <NeonButton testID="btn-continue" title={firstRun ? tx('Start My Climb') : tx('Save')} disabled={!ok || checking} iconRight="chevron" variant={firstRun ? 'magenta' : undefined} style={{ marginTop: 16, alignSelf: 'stretch' }} pulse={firstRun} onPress={done} />
    </ScreenShell>
  );
}
