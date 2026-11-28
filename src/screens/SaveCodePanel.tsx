/**
 * Settings "Your save code" + a restore modal used from Settings and the title screen.
 * No account and no email: a short code moves nickname + progress to another device.
 */
import React, { useEffect, useState } from 'react';
import { View, Pressable, TextInput, Text, Platform } from 'react-native';
import { Body, GlossyButton, Panel, GameText } from '../ui/components';
import { C, F } from '../ui/theme';
import { sfx } from '../ui/feedback';
import { cachedSaveCode, issueSaveCode, restoreFromCode } from '../leaderboard/transfer';
import { formatSaveCode, isValidSaveCode, normalizeSaveCode } from '../leaderboard/saveCode';
import { setUi, toast } from '../store/game';
import { t } from '../i18n';

async function copyText(text: string): Promise<boolean> {
  try {
    const nav = typeof navigator !== 'undefined' ? navigator : (Platform as any);
    if (nav?.clipboard?.writeText) { await nav.clipboard.writeText(text); return true; }
  } catch {}
  return false;
}

export function SaveCodePanel() {
  const [code, setCode] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [confirmNew, setConfirmNew] = useState(false);

  useEffect(() => { void cachedSaveCode().then((c) => { if (c) setCode(c); }); }, []);

  const issue = async () => {
    if (busy) return;
    setBusy(true); setErr(null);
    const r = await issueSaveCode();
    setBusy(false);
    if ('error' in r) { setErr(r.error); return; }
    setCode(r.code);
    setConfirmNew(false);
    toast(t('Save code ready'));
  };

  const copy = async () => {
    if (!code) return;
    const shown = formatSaveCode(code);
    if (await copyText(shown)) { sfx('tick'); toast(t('Copied!')); }
    else toast(t('Copy the code below'));
  };

  return (
    <>
      <Panel style={{ marginTop: 12 }} testID="save-code-panel">
        <GameText size={20}>{t('Your save code')}</GameText>
        <Body size={13} style={{ textAlign: 'center', opacity: 0.85, marginVertical: 6, lineHeight: 19 }}>
          {t('No account needed. Copy this code, then enter it on another phone or browser to bring over your name, fortune, rides, outfits and streak.')}
        </Body>
        {code ? (
          <>
            <Pressable testID="save-code-value" accessibilityRole="button" accessibilityLabel={t('Save code {code}. Copy', { code: formatSaveCode(code) })} onPress={copy}
              style={{ marginTop: 4, marginBottom: 10, paddingVertical: 12, borderRadius: 14, borderWidth: 1.5, borderColor: 'rgba(34,230,255,0.55)', backgroundColor: 'rgba(0,0,0,0.35)', alignItems: 'center' }}>
              <Text selectable style={{ fontFamily: F.hud, fontSize: 22, letterSpacing: 2, color: '#fff' }}>{formatSaveCode(code)}</Text>
            </Pressable>
            <GlossyButton title={t('Copy')} color="gold" size="md" onPress={copy} testID="btn-copy-save-code" />
            <View style={{ height: 8 }} />
            {confirmNew ? (
              <View>
                <Body size={12} style={{ textAlign: 'center', opacity: 0.85, marginBottom: 8 }}>{t('A new code replaces this one. The old code will stop working.')}</Body>
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  <GlossyButton title={t('Cancel')} color="ghost" size="md" style={{ flex: 1 }} onPress={() => setConfirmNew(false)} testID="btn-new-code-cancel" />
                  <GlossyButton title={busy ? t('Working…') : t('New code')} color="purple" size="md" style={{ flex: 1 }} onPress={issue} testID="btn-new-code-confirm" />
                </View>
              </View>
            ) : (
              <GlossyButton title={t('New code')} color="ghost" size="sm" onPress={() => setConfirmNew(true)} testID="btn-new-code" />
            )}
          </>
        ) : (
          <GlossyButton title={busy ? t('Working…') : t('Get a save code')} color="gold" size="md" onPress={issue} testID="btn-get-save-code" />
        )}
        {err ? <Body size={12} style={{ color: C.lose, textAlign: 'center', marginTop: 8 }} testID="save-code-error">{err}</Body> : null}
        <View style={{ height: 10 }} />
        <GlossyButton title={t('Restore from code')} color="ghost" size="md" onPress={() => setUi({ restoreOpen: true })} testID="btn-restore-open" />
      </Panel>
    </>
  );
}

export function RestoreSaveModal({ visible, onClose, onIssued }: { visible: boolean; onClose: () => void; onIssued?: (code: string) => void }) {
  const [raw, setRaw] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const shown = formatSaveCode(normalizeSaveCode(raw).slice(0, 10));
  const ok = isValidSaveCode(raw);

  const go = async () => {
    if (busy) return;
    setBusy(true); setErr(null);
    const r = await restoreFromCode(raw);
    setBusy(false);
    if ('error' in r) { setErr(r.error); return; }
    onIssued?.(normalizeSaveCode(raw));
    setRaw('');
    onClose();
  };

  if (!visible) return null;
  return (
    <View testID="restore-modal" accessibilityViewIsModal style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, zIndex: 80, backgroundColor: 'rgba(4,6,20,0.88)', justifyContent: 'center', padding: 22 }}>
      <Pressable testID="restore-backdrop" onPress={onClose} style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 }} />
      <View style={{ borderRadius: 18, borderWidth: 1.5, borderColor: 'rgba(34,230,255,0.45)', backgroundColor: C.card, padding: 18 }} testID="restore-sheet">
          <GameText size={22} style={{ textAlign: 'center' }}>{t('Restore from code')}</GameText>
          <Body size={13} style={{ textAlign: 'center', opacity: 0.85, marginTop: 8, marginBottom: 12, lineHeight: 19 }}>
            {t('Enter the 10-character code from your other device. This brings over your name, fortune, rides, outfits and streak.')}
          </Body>
          <TextInput
            testID="input-save-code"
            value={shown}
            onChangeText={(t) => { setRaw(t); setErr(null); }}
            autoCapitalize="characters"
            autoCorrect={false}
            autoComplete="off"
            placeholder="XXXXX-XXXXX"
            placeholderTextColor="rgba(255,255,255,0.4)"
            accessibilityLabel={t('Save code')}
            maxLength={11}
            onSubmitEditing={() => { if (ok) void go(); }}
            style={{ fontFamily: F.hud, fontSize: 22, letterSpacing: 2, color: '#fff', textAlign: 'center', backgroundColor: 'rgba(0,0,0,0.35)', borderRadius: 12, borderWidth: 1.5, borderColor: 'rgba(34,230,255,0.55)', paddingVertical: 12, minHeight: 48 }}
          />
          {err ? <Body size={12} style={{ color: C.lose, textAlign: 'center', marginTop: 8 }} testID="restore-error">{err}</Body> : null}
          <View style={{ height: 12 }} />
          <GlossyButton title={busy ? t('Restoring…') : t('Restore')} color="gold" size="md" onPress={go} testID="btn-restore-confirm" disabled={!ok || busy} />
          <View style={{ height: 8 }} />
          <GlossyButton title={t('Cancel')} color="ghost" size="sm" onPress={onClose} testID="btn-restore-cancel" />
      </View>
    </View>
  );
}

export function RestoreFromCodeLink({ style }: { style?: object }) {
  return (
    <Pressable testID="btn-title-restore" accessibilityRole="button" accessibilityLabel={t('Restore from a save code')} onPress={() => { sfx('tick'); setUi({ restoreOpen: true }); }} style={style}>
      <Text style={{ fontFamily: F.body, fontSize: 13, color: C.glowA, textAlign: 'center', textDecorationLine: 'underline' }}>{t('Already play on another device? Restore from a save code')}</Text>
    </Pressable>
  );
}
