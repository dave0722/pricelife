/**
 * Opt-in profile form on a result screen (David, first-visit steering 9:38 AM /
 * t619u–t620u). Opens only when a new player taps "Make Profile". Character +
 * unique name, then the existing lb_claim_name path. The score is already on
 * the board. Cancel closes it and never blocks play; they can try again later.
 */
import React, { useState } from 'react';
import { View, Text, TextInput, Pressable, Image } from 'react-native';
import { useStore, actions } from '../store/game';
import { C, F } from '../ui/theme';
import { NeonButton, NeonCard, hexA, textGlow, boxGlow } from '../ui/neon/kit';
import { sfx, haptic } from '../ui/feedback';
import { CHARACTERS, characterFor, DEFAULT_CHARACTER } from '../game/characters';
import { CHAR_OUTFITS, OUTFIT_ASPECT } from '../ui/neon/assets';
import { cleanNickname, nicknameProblem, NICK_MESSAGES, NICK_MAX } from '../leaderboard/nickname';
import { checkProfileName, registerProfile, syncNow } from '../leaderboard/sync';
import { isPlaceholderName, markFirstNamePrompt } from '../leaderboard/namePrompt';
import { SAVE_SCORE_CANCEL, SAVE_SCORE_CLAIM, SAVE_SCORE_HEADLINE } from '../game/firstVisit';
import { firstNamePromptHeadline } from '../leaderboard/namePrompt';
import { t as tx } from '../i18n';

export function FirstNamePrompt({
  percentile,
  compact,
  onClose,
  onSaved,
}: {
  /** Real today-board percentile only; used in the headline when we have one. */
  percentile: number | null;
  compact?: boolean;
  onClose: () => void;
  onSaved?: () => void;
}) {
  const g = useStore((s) => s.game);
  const local = g.profile.nickname;
  const prefill = !isPlaceholderName(local) ? local : '';
  const [sel, setSel] = useState(characterFor(g.profile.characterId ?? DEFAULT_CHARACTER).id);
  const [nick, setNick] = useState(prefill);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [sug, setSug] = useState<string | null>(null);

  const problem = nick.trim() ? nicknameProblem(nick) : 'short';
  const headline = percentile != null && percentile > 0 ? firstNamePromptHeadline(percentile) : SAVE_SCORE_HEADLINE;
  const hint = err ?? (problem && nick.trim() ? NICK_MESSAGES[problem] : tx('Names are unique. Don’t use your real full name.'));
  const bad = !!(err || (problem && nick.trim()));
  const thumb = compact ? 44 : 52;

  const cancel = () => {
    sfx('tap');
    onClose();
  };
  const claim = async () => {
    if (problem || busy) return;
    const clean = cleanNickname(nick);
    setBusy(true); setErr(null); setSug(null);
    try {
      const checked = await checkProfileName(clean);
      if (!checked.ok) {
        const msg = checked.reason && checked.reason !== 'name_taken' && NICK_MESSAGES[checked.reason as keyof typeof NICK_MESSAGES]
          ? NICK_MESSAGES[checked.reason as keyof typeof NICK_MESSAGES]
          : (checked.suggestion ? tx('That name is taken. Try {name}.', { name: checked.suggestion }) : NICK_MESSAGES.name_taken);
        setErr(msg);
        if (checked.suggestion) setSug(checked.suggestion);
        return;
      }
      actions.selectCharacter(sel, clean);
      const reg = await registerProfile();
      if (!reg.ok && reg.reason !== 'offline' && reg.reason !== 'server') {
        setErr(reg.error);
        if (reg.reason === 'name_taken') setSug(reg.suggestion ?? null);
        return;
      }
      sfx('whoosh'); haptic('success');
      markFirstNamePrompt('saved');
      void syncNow();
      onSaved?.();
      onClose();
    } catch {
      setErr(tx('Something went wrong. Please try again.'));
    } finally { setBusy(false); }
  };

  const pad = compact ? 10 : 14;
  return (
    <NeonCard color={C.gold} pad={pad} radius={compact ? 16 : 18} style={{ alignSelf: 'stretch', marginTop: compact ? 10 : 14 }} testID="first-name-prompt">
      <Text
        testID="first-name-prompt-headline"
        style={[{ fontFamily: F.display, fontSize: compact ? 15 : 17, color: '#fff', textAlign: 'center', lineHeight: compact ? 19 : 22 }, textGlow(C.gold, 8, 0.7)]}
      >
        {headline}
      </Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, justifyContent: 'center', marginTop: compact ? 8 : 10 }} testID="save-char-grid" accessibilityRole="radiogroup">
        {CHARACTERS.map((c) => {
          const on = c.id === sel;
          const w = thumb;
          const h = Math.round(w * 1.15);
          return (
            <Pressable
              key={c.id}
              testID={`save-char-${c.id}`}
              accessibilityRole="radio"
              accessibilityLabel={c.a11y}
              accessibilityState={{ checked: on, selected: on }}
              onPress={() => { if (c.id !== sel) { sfx('tick'); haptic('tap'); } setSel(c.id); }}
              style={[{ width: w, height: h, borderRadius: 12, overflow: 'hidden', borderWidth: on ? 2.5 : 1.5, borderColor: on ? c.color : hexA(c.color, 0.45) }, on ? boxGlow(c.color, 10, 0.8) : null]}
            >
              <Image source={CHAR_OUTFITS[c.id][0]} style={{ width: w, height: w / OUTFIT_ASPECT }} resizeMode="cover" />
            </Pressable>
          );
        })}
      </View>
      <TextInput
        testID="input-first-name"
        value={nick}
        onChangeText={(t) => { setNick(t.slice(0, NICK_MAX + 4)); setErr(null); setSug(null); }}
        maxLength={NICK_MAX + 4}
        autoCorrect={false}
        autoCapitalize="none"
        placeholder={tx('Choose a name')}
        placeholderTextColor="rgba(255,255,255,0.45)"
        accessibilityLabel={tx('Leaderboard name')}
        returnKeyType="done"
        onSubmitEditing={() => { if (!problem && !busy) void claim(); }}
        style={{ fontFamily: F.bodyHeavy, fontSize: compact ? 15 : 16, color: '#fff', backgroundColor: 'rgba(0,0,0,0.35)', borderRadius: 12, borderWidth: 1.5, borderColor: bad ? C.lose : hexA(C.glowA, 0.6), paddingHorizontal: 12, paddingVertical: compact ? 7 : 9, minHeight: compact ? 40 : 44, marginTop: compact ? 8 : 10 }}
      />
      <Text testID="first-name-hint" style={{ fontFamily: F.body, fontSize: compact ? 11 : 11.5, color: bad ? C.lose : C.textDim, marginTop: 4, textAlign: 'center' }}>{hint}</Text>
      {sug && sug !== cleanNickname(nick) ? (
        <Pressable testID="btn-first-name-suggestion" accessibilityRole="button" onPress={() => { setNick(sug); setErr(null); }} style={{ minHeight: 36, alignItems: 'center', justifyContent: 'center' }}>
          <Text style={{ fontFamily: F.body, fontSize: 13, color: C.textDim }}>{tx('Try')} <Text style={{ fontFamily: F.bodyHeavy, color: C.glowA }}>{sug}</Text> {tx('(available)')}</Text>
        </Pressable>
      ) : null}
      <View style={{ flexDirection: 'row', gap: 8, marginTop: compact ? 8 : 10, alignSelf: 'stretch', alignItems: 'center' }}>
        <NeonButton testID="btn-first-name-claim" size={compact ? 'sm' : 'md'} variant="gold" title={busy ? tx('Saving…') : SAVE_SCORE_CLAIM} disabled={!!problem || busy} style={{ flex: 1 }} onPress={() => void claim()} />
        <Pressable testID="btn-first-name-cancel" accessibilityRole="button" onPress={cancel} style={{ flex: 1, minHeight: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 12, borderWidth: 1, borderColor: hexA(C.glowA, 0.35) }}>
          <Text style={{ fontFamily: F.bodyHeavy, fontSize: 14, color: C.textDim }}>{SAVE_SCORE_CANCEL}</Text>
        </Pressable>
      </View>
    </NeonCard>
  );
}

