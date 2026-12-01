/**
 * SHOWDOWN (David, Nov 20 2026 1:29-1:31 PM): real-time 1v1, invite links only (no random matchmaking, never a bot).
 * Both players get the same items in the same order with the same 6 price choices; 2 minutes on a shared,
 * server-anchored clock; most exact answers wins (cumulative closeness points break a tie). Server-scored.
 * Screens: hub + match history, invite landing (?vs=CODE), lobby (share / copy / ready), live play, result.
 */
import React, { useEffect, useRef, useState } from 'react';
import { View, Text, Pressable, Image, TextInput, ScrollView, Platform, Share, ActivityIndicator } from 'react-native';
import { useWindowDimensions } from '../ui/frame';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ScreenShell } from '../ui/Shell';
import { useBottomInset, BOTTOM_MARGIN } from '../ui/bottomInset';
import { useStore, go, toast, getStore, setGame, actions } from '../store/game';
import { noteChallengeEvent } from '../game/state';
import { now } from '../store/clock';
import { C, F } from '../ui/theme';
import { sfx, haptic } from '../ui/feedback';
import { BackButton } from '../ui/components';
import { Sky, TopBar, NeonCard, NeonButton, NeonText, hexA, boxGlow, textGlow, IconBadge } from '../ui/neon/kit';
import { Float, Pop, Rise, PulseRing, web } from '../ui/neon/motion';
import { HoverItem } from '../ui/neon/HoverItem';
import { CHAR_OUTFITS } from '../ui/neon/assets';
import { outfitFor } from '../ui/neon/player';
import { characterFor } from '../game/characters';
import { SD_IMG, SdItem } from '../showdown/catalog';
import { sdItemFor } from '../showdown/catalogV3';
import { ITEM_IMG } from '../ui/itemImages';
import { PRICE_PROMPT, AVG_LABEL } from '../game/prompt';
import { formatMoney } from '../game/format';
import { showdownShareCard, SITE_URL, ShowdownShareInput } from '../game/share';
import { shareOrCopy, downloadBlob, blobToFile, canShareFiles } from '../game/shareOut';
import { renderShowdownCardPng } from '../game/shareImage';
import { checkin } from '../analytics/checkin';
import { MatchState } from '../showdown/api';
import { useSd, getSd, sd, setIdentity, startPolling, stopPolling, closeLive, refresh, clearPendingInvite } from '../showdown/store';
import { serverNow } from '../showdown/api';
import { phaseAt, msLeft, clockText, accuracy, expiresIn, errorText, normalizeCode, MATCH_SECONDS } from '../showdown/logic';
import { RightBonusPop } from '../ui/RightBonusPop';
import { creditShowdownPayout, showdownRecordFor, SHOWDOWN_CAP_LINE } from '../showdown/payout';
import { hol1v1Points } from '../game/payouts';
import { RewardOffer } from '../revenue/RewardOffer';
import { noteFinishedMatch } from '../revenue/ads';
import { HolDuelPlay, ModePicker, HolModeTag, RideModeTag, HOL_LIVES } from './ShowdownHol';
import { RideDuelPlay } from './ShowdownRide';
import type { SdMode } from '../showdown/api';
import { t as tx } from '../i18n';

// ---------- shared bits ----------
function useIdentitySync() {
  const p = useStore((s) => s.game.profile);
  const outfit = useStore((s) => outfitFor(s.game));
  setIdentity(p.nickname || 'Player', `${characterFor(p.characterId).id}:${outfit}`);
  return p.onboarded;
}
function useTicker(ms = 250) {
  const [, set] = useState(0);
  useEffect(() => { const t = setInterval(() => set((x) => x + 1), ms); return () => clearInterval(t); }, [ms]);
  return serverNow();
}
function usePolling(ms = 3000) { useEffect(() => { startPolling(ms); return () => stopPolling(); }, [ms]); }

function portraitFor(character: string | null | undefined) {
  const [id, o] = String(character || 'char1').split(':');
  const imgs = CHAR_OUTFITS[characterFor(id).id];
  return imgs[Math.max(0, Math.min(3, Number(o) || 0))];
}
function Portrait({ character, size, color, online, testID }: { character: string | null | undefined; size: number; color: string; online?: boolean | null; testID?: string }) {
  return (
    <View testID={testID} style={[{ width: size, height: size, borderRadius: size * 0.28, borderWidth: 2, borderColor: color, overflow: 'hidden', backgroundColor: C.surface2 }, boxGlow(color, 8, 0.6)]}>
      <Image source={portraitFor(character)} resizeMode="cover" style={{ width: '100%', height: '100%' }} />
      {online != null && <View testID={testID ? testID + '-online' : undefined} accessibilityLabel={online ? 'online' : 'offline'} style={{ position: 'absolute', right: 3, bottom: 3, width: 10, height: 10, borderRadius: 5, backgroundColor: online ? C.win : '#777', borderWidth: 1.5, borderColor: '#0B1030' }} />}
    </View>
  );
}
function OfflineBanner() {
  const off = useSd((s) => s.offline);
  if (!off) return null;
  return <View testID="sd-offline" style={{ backgroundColor: hexA(C.lose, 0.92), paddingVertical: 6, paddingHorizontal: 12, borderRadius: 10, marginBottom: 8 }}><Text style={{ fontFamily: F.bodyHeavy, fontSize: 12, color: '#fff', textAlign: 'center' }}>{tx("You're offline. Reconnecting…")}</Text></View>;
}
async function shareInvite(code: string, host: string, mode?: SdMode) {
  const url = sd.linkFor(code);
  const text = mode === 'ride'
    ? tx('{name} challenges you to a PriceLife Road to Riches 1v1! 10 items, 15 seconds each, 3 lives. Who knows prices better? Code {code}', { name: host, code })
    : mode === 'hol'
    ? tx('{name} challenges you to a PriceLife Higher or Lower 1v1! Same items, 3 lives. Who gets more right? Code {code}', { name: host, code })
    : tx('{name} challenges you to a PriceLife Showdown! 2 minutes, same items, who knows prices better? Code {code}', { name: host, code });
  const nav: any = (globalThis as any).navigator;
  try {
    if (Platform.OS !== 'web') { await Share.share({ message: `${text}\n${url}` }); return; }
    if (nav?.share && !(globalThis as any).__pricelifeNoWebShare) { await nav.share({ title: 'PriceLife Showdown', text, url }); return; }
    await copyInvite(code);
  } catch { /* cancelled */ }
}
async function copyInvite(code: string) {
  const url = sd.linkFor(code);
  const nav: any = (globalThis as any).navigator;
  try { if (nav?.clipboard?.writeText) { await nav.clipboard.writeText(url); toast(tx('Invite link copied!')); return; } } catch {}
  if (Platform.OS !== 'web') { try { await Share.share({ message: url }); } catch {} return; }
  toast(tx('Copy the link below'));
}

function showdownShareInput(m: MatchState): ShowdownShareInput & { myName: string } {
  return {
    opponent: m.opp?.name || tx('a friend'),
    myPoints: m.me.score,
    theirPoints: m.opp?.score ?? 0,
    outcome: m.outcome === 'win' || m.outcome === 'loss' ? m.outcome : 'tie',
    myName: m.me.name,
    mode: m.mode === 'hol' || m.mode === 'ride' ? m.mode : 'price',
  };
}
async function shareShowdownText(m: MatchState): Promise<string> {
  const text = showdownShareCard(showdownShareInput(m));
  const result = await shareOrCopy(text, { title: 'PriceLife Showdown', url: SITE_URL });
  if (result === 'copied') toast(tx('Copied!'));
  else if (result === 'shown') toast(tx('Copy the text below'));
  if (result === 'shared' || result === 'copied') void checkin('share');
  return text;
}
async function shareShowdownImage(m: MatchState): Promise<string> {
  const input = showdownShareInput(m);
  const text = showdownShareCard(input);
  const blob = await renderShowdownCardPng(input);
  const file = blob ? blobToFile(blob, 'pricelife-showdown.png') : null;
  const withFile = canShareFiles(file);
  const result = await shareOrCopy(text, { title: 'PriceLife Showdown', url: SITE_URL, file: withFile ? file : null });
  if (result === 'cancelled') return text;
  // If the sheet could not take the PNG, download it so the player still has the card.
  if (blob && (result !== 'shared' || !withFile) && typeof document !== 'undefined') downloadBlob(blob, 'pricelife-showdown.png');
  if (result === 'copied') toast(tx('Copied!'));
  else if (result === 'shown') toast(tx('Copy the text below'));
  if (result === 'shared' || result === 'copied') void checkin('share');
  return text;
}

const OUTCOME_COPY = { win: { t: tx('You Win!'), c: '#39FF6A' }, loss: { t: tx('You Lose'), c: '#FF3B7A' }, tie: { t: tx("It's a Tie!"), c: '#FFD23F' } } as const;

// ---------- hub + match history ----------
export function ShowdownHubScreen() {
  const onboarded = useIdentitySync();
  const history = useSd((s) => s.history);
  const herr = useSd((s) => s.historyError);
  const busy = useSd((s) => s.busy);
  const err = useSd((s) => s.error);
  const [code, setCode] = useState('');
  const [mode, setMode] = useState<SdMode>('ride');
  useEffect(() => { if (!onboarded) { go('character'); return; } closeLive(); sd.clearError(); sd.loadHistory(); }, []);
  const create = async () => { sfx('whoosh'); if (await sd.create(mode)) go('sdLobby'); };
  const joinCode = async () => { const c = normalizeCode(code); if (!c) { toast(tx('Codes are 6 letters/numbers')); return; } go('sdInvite'); sd.openInvite(c); };
  const openRow = async (h: NonNullable<typeof history>[number]) => {
    if (!(await sd.resume(h.id))) return;
    const m = getSd().match!;
    go(m.status === 'done' ? 'sdResult' : m.status === 'live' ? 'sdPlay' : m.status === 'waiting' || m.status === 'ready' ? 'sdLobby' : 'sdResult');
  };
  return (
    <ScreenShell title={tx('Showdown')} titleColor={C.glowB} scroll testID="screen-showdown">
      <OfflineBanner />
      <Rise>
        <NeonCard color={C.glowB} style={{ alignItems: 'center' }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <IconBadge name="bolt" color={C.glowB} size={40} />
            <View style={{ flex: 1 }}>
              <Text style={{ fontFamily: F.display, fontSize: 18, color: '#fff' }}>{tx('1v1 vs a friend')}</Text>
              <Text testID="sd-mode-desc" style={{ fontFamily: F.body, fontSize: 12.5, lineHeight: 17, color: C.textDim }}>{mode === 'hol'
                ? tx('Higher or Lower: the same items in the same order for both of you. Keep going until your {n} lives are gone. Most right answers wins. Invite only.', { n: HOL_LIVES })
                : tx('Road to Riches: 10 items, same order for both of you. Type each average price. {s} seconds each, {n} lives. Highest points wins. Invite only.', { s: 15, n: 3 })}</Text>
            </View>
          </View>
          <ModePicker mode={mode} onChange={setMode} />
          <NeonButton testID="sd-create" title={busy ? 'Creating…' : tx('Invite a Friend')} icon="link" variant="magenta" pulse disabled={busy} style={{ alignSelf: 'stretch', marginTop: 12 }} onPress={create} />
          <View style={{ flexDirection: 'row', gap: 8, marginTop: 10, alignSelf: 'stretch' }}>
            <View style={{ flex: 1, minWidth: 0 }}><TextInput testID="sd-code-input" value={code} onChangeText={(t) => setCode(t.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6))} placeholder={tx('Have a code?')} placeholderTextColor="rgba(255,255,255,0.45)" autoCapitalize="characters" autoCorrect={false} maxLength={6} onSubmitEditing={joinCode} accessibilityLabel={tx('Invite code')}
              style={{ width: '100%', fontFamily: F.display, letterSpacing: 3, fontSize: 16, color: '#fff', backgroundColor: 'rgba(0,0,0,0.35)', borderRadius: 12, borderWidth: 1.5, borderColor: hexA(C.glowA, 0.6), paddingHorizontal: 12, minHeight: 44 }} /></View>
            <NeonButton testID="sd-join-code" title={tx('Join')} size="sm" variant="cyan" style={{ width: 92 }} disabled={code.length !== 6} onPress={joinCode} />
          </View>
          {err ? <Text testID="sd-error" style={{ fontFamily: F.bodyHeavy, fontSize: 12, color: C.lose, marginTop: 8, textAlign: 'center' }}>{err}</Text> : null}
        </NeonCard>
      </Rise>
      <Text style={[{ fontFamily: F.hud, fontSize: 13, letterSpacing: 1.5, color: C.glowA, marginTop: 18, marginBottom: 8 }, textGlow(C.glowA, 5, 0.6)]}>{tx('MATCH HISTORY')}</Text>
      <View testID="sd-history">
        {history == null ? (herr ? <Text style={{ fontFamily: F.body, color: C.textDim }}>{herr}</Text> : <ActivityIndicator color={C.glowA} />) : history.length === 0 ? (
          <Text testID="sd-history-empty" style={{ fontFamily: F.body, fontSize: 13, color: C.textDim }}>{tx('No Showdowns yet. Challenge a friend!')}</Text>
        ) : history.map((h) => {
          const oc = h.outcome ? OUTCOME_COPY[h.outcome] : null;
          const tag = oc ? (h.outcome === 'win' ? tx('WIN') : h.outcome === 'loss' ? tx('LOSS') : tx('TIE')) : h.status === 'expired' ? tx('EXPIRED') : h.status === 'live' ? tx('LIVE') : tx('WAITING');
          const col = oc ? oc.c : h.status === 'live' ? C.glowB : C.textDim;
          return (
            <Pressable key={h.id} testID={`sd-hist-${h.code}`} accessibilityRole="button" onPress={() => openRow(h)} style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: 10, padding: 10, marginBottom: 8, borderRadius: 14, backgroundColor: C.card, borderWidth: 1.2, borderColor: hexA(col, 0.6), transform: [{ scale: pressed ? 0.98 : 1 }] }]}>
              {h.opp_name ? <Portrait character={h.opp_character} size={40} color={col} /> : <View style={{ width: 40, height: 40, borderRadius: 11, borderWidth: 1.5, borderColor: hexA(C.textDim, 0.6), alignItems: 'center', justifyContent: 'center' }}><Text style={{ color: C.textDim, fontFamily: F.display, fontSize: 18 }}>?</Text></View>}
              <View style={{ flex: 1 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}><Text numberOfLines={1} style={{ fontFamily: F.bodyHeavy, fontSize: 14, color: '#fff', flexShrink: 1 }}>{h.opp_name ? tx('vs {name}', { name: h.opp_name }) : tx('Invite {code}', { code: h.code })}</Text>{h.mode === 'hol' ? <HolModeTag /> : h.mode === 'ride' ? <RideModeTag /> : null}</View>
                <Text style={{ fontFamily: F.body, fontSize: 11.5, color: C.textDim }}>{h.status === 'done' ? (h.mode === 'hol' ? `${h.score}–${h.opp_score} right` : tx('{a}–{b} pts · {c}–{d} right', { a: h.score ?? 0, b: h.opp_score ?? 0, c: h.correct ?? 0, d: h.opp_correct ?? 0 })) : h.status === 'expired' ? tx('No one joined in time') : h.status === 'live' ? tx('In progress: tap to rejoin') : tx('Expires in {time}', { time: expiresIn(h.expires_at, Date.now()) })} · {new Date(h.created_at).toLocaleDateString()}</Text>
              </View>
              <Text style={[{ fontFamily: F.hud, fontSize: 12, color: col }, oc ? textGlow(col, 5, 0.6) : null]}>{tag}</Text>
            </Pressable>
          );
        })}
      </View>
    </ScreenShell>
  );
}

// ---------- invite landing (?vs=CODE) ----------
export function ShowdownInviteScreen() {
  const onboarded = useIdentitySync();
  const inv = useSd((s) => s.invite);
  const busy = useSd((s) => s.busy);
  useEffect(() => { if (!onboarded) { go('character', { replace: true }); return; } clearPendingInvite(); if (inv && !inv.peek && !inv.error) sd.openInvite(inv.code); }, []);
  const p = inv?.peek;
  // our own invite, or already in it: straight back into the match
  useEffect(() => { if (p?.match_id) { sd.resume(p.match_id).then((ok) => { const m = getSd().match; if (ok && m) go(m.status === 'live' ? 'sdPlay' : m.status === 'done' ? 'sdResult' : 'sdLobby', { replace: true }); }); } }, [p?.match_id]);
  const accept = async () => { sfx('whoosh'); if (inv && (await sd.join(inv.code))) go('sdLobby', { replace: true }); };
  const errCode = inv?.error ?? (p && !p.joinable && !p.match_id ? (p.status === 'waiting' || p.status === 'ready' || p.status === 'live' || p.status === 'done' ? 'full' : p.status) : null);
  return (
    <ScreenShell title={tx('Showdown')} titleColor={C.glowB} onBack={() => go('showdown', { reset: true })} testID="screen-sd-invite">
      <OfflineBanner />
      <View style={{ flex: 1, justifyContent: 'center', paddingBottom: 40 }}>
        <Pop>
          <NeonCard color={C.glowB} style={{ alignItems: 'center', padding: 18 }}>
            {!inv || (!p && !inv.error) || p?.match_id ? <ActivityIndicator color={C.glowB} /> : errCode ? (
              <>
                <IconBadge name="cross" color={C.lose} size={52} />
                <NeonText size={20} color={C.lose} style={{ marginTop: 10 }} testID="sd-invite-error">{errorText(errCode)}</NeonText>
                <NeonButton testID="sd-invite-home" title={tx('Start your own')} variant="cyan" size="md" style={{ alignSelf: 'stretch', marginTop: 14 }} onPress={() => go('showdown', { reset: true })} />
              </>
            ) : (
              <>
                <Float amp={4}><Portrait character={p!.host_character} size={84} color={C.glowB} /></Float>
                <NeonText size={22} style={{ marginTop: 12 }} testID="sd-invite-headline">{tx('{name} challenges you!', { name: p!.host_name ?? tx('A friend') })}</NeonText>
                {p!.mode === 'hol' ? <View style={{ marginTop: 8 }}><HolModeTag big /></View> : p!.mode === 'ride' ? <View style={{ marginTop: 8 }}><RideModeTag big /></View> : null}
                <Text testID="sd-invite-desc" style={{ fontFamily: F.body, fontSize: 13.5, lineHeight: 19, color: C.text, textAlign: 'center', marginTop: 8 }}>{p!.mode === 'hol'
                  ? tx('A live Higher or Lower 1v1: the same items in the same order for both of you. Does the next one cost more or less? {n} lives each. Most right answers wins.', { n: HOL_LIVES })
                  : p!.mode === 'ride'
                  ? tx('A live Road to Riches 1v1: the same 10 items in the same order. Type each average price. {s} seconds each, {n} lives. Highest points wins.', { s: 15, n: 3 })
                  : tx('A live 1v1 Showdown: the same items and the same 6 prices for both of you. You have 2 minutes to get as many right as you can.')}</Text>
                {p!.expires_at ? <Text style={{ fontFamily: F.body, fontSize: 11.5, color: C.textDim, marginTop: 6 }}>{tx('Invite expires in {time}', { time: expiresIn(p!.expires_at, Date.now()) })}</Text> : null}
                <NeonButton testID="sd-accept" title={busy ? 'Joining…' : tx('Accept')} icon="play" pulse disabled={busy} style={{ alignSelf: 'stretch', marginTop: 16 }} onPress={accept} />
                <NeonButton testID="sd-decline" title={tx('Not now')} variant="ghost" size="sm" style={{ alignSelf: 'stretch', marginTop: 10 }} onPress={() => go(getStore().game.profile.onboarded ? 'map' : 'title', { reset: true })} />
              </>
            )}
          </NeonCard>
        </Pop>
      </View>
    </ScreenShell>
  );
}

// ---------- lobby ----------
export function ShowdownLobbyScreen() {
  useIdentitySync();
  const m = useSd((s) => s.match);
  const online = useSd((s) => s.oppOnline);
  const busy = useSd((s) => s.busy);
  const err = useSd((s) => s.error);
  const { height: H } = useWindowDimensions();
  const small = H < 700;
  usePolling(2500);
  useTicker(1000);
  useEffect(() => { if (!m) go('showdown', { replace: true }); }, [!m]);
  useEffect(() => { if (m?.status === 'live') { sfx('whoosh'); go('sdPlay', { replace: true }); } }, [m?.status]);
  useEffect(() => { if (m?.opp) { sfx('good'); haptic('success'); } }, [!!m?.opp]);
  if (!m) return <View style={{ flex: 1 }}><Sky /></View>;
  const closed = m.status === 'expired' || m.status === 'cancelled' || m.status === 'done';
  const host = m.me.role === 'host';
  return (
    <ScreenShell title={tx('Showdown')} titleColor={C.glowB} onBack={() => go('showdown', { reset: true })} testID="screen-sd-lobby">
      <OfflineBanner />
      {host && !m.opp && !closed ? (
        <Rise>
          <NeonCard color={C.glowA} style={{ alignItems: 'center' }} pad={small ? 12 : 14}>
            <Text style={{ fontFamily: F.hud, fontSize: 11, letterSpacing: 2, color: C.textDim }}>{tx('INVITE CODE')}</Text>
            <Text testID="sd-code" accessibilityLabel={m.code} style={[{ fontFamily: F.display, fontSize: small ? 34 : 40, letterSpacing: 6, color: '#fff', marginTop: 2 }, textGlow(C.glowA, 10, 0.9)]}>{m.code}</Text>
            <Text testID="sd-link" selectable numberOfLines={1} style={{ fontFamily: F.body, fontSize: 12, color: C.glowA, marginTop: 2 }}>{sd.linkFor(m.code).replace(/^https?:\/\//, '')}</Text>
            <View style={{ flexDirection: 'row', gap: 10, marginTop: 10, alignSelf: 'stretch' }}>
              <NeonButton testID="sd-share" title={tx('Share')} icon="share" size="md" variant="magenta" style={{ flex: 1 }} onPress={() => shareInvite(m.code, m.me.name, m.mode)} />
              <NeonButton testID="sd-copy" title={tx('Copy')} icon="link" size="md" variant="cyan" style={{ flex: 1 }} onPress={() => copyInvite(m.code)} />
            </View>
            <Text style={{ fontFamily: F.body, fontSize: 11.5, color: C.textDim, marginTop: 8, textAlign: 'center' }} testID="sd-expires">{tx('Only a friend with this link can join. Expires in {time}.', { time: expiresIn(m.expires_at, Date.now()) })}</Text>
          </NeonCard>
        </Rise>
      ) : null}
      {m.mode === 'hol' ? <View style={{ alignItems: 'center', marginTop: small ? 8 : 12 }} testID="sd-lobby-mode"><HolModeTag big /></View> : m.mode === 'ride' ? <View style={{ alignItems: 'center', marginTop: small ? 8 : 12 }} testID="sd-lobby-mode"><RideModeTag big /></View> : null}
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: small ? 12 : 18 }}>
        <LobbySeat name={m.me.name} character={m.me.character} ready={m.me.ready} color={C.glowA} testID="sd-seat-me" label={tx('YOU')} />
        <NeonText size={small ? 26 : 32} color={C.glowB} style={{ marginHorizontal: 6 }}>{tx('VS')}</NeonText>
        {m.opp ? <LobbySeat name={m.opp.name} character={m.opp.character} ready={m.opp.ready} color={C.glowB} online={online} testID="sd-seat-opp" label={host ? tx('GUEST') : tx('HOST')} /> : (
          <View testID="sd-seat-waiting" style={{ width: '40%', alignItems: 'center' }}>
            <View style={{ width: 76, height: 76, alignItems: 'center', justifyContent: 'center' }}><PulseRing size={76} color={C.glowB} /><Text style={{ fontFamily: F.display, fontSize: 30, color: hexA(C.glowB, 0.8) }}>?</Text></View>
            <Text style={{ fontFamily: F.bodyHeavy, fontSize: 12.5, color: C.textDim, marginTop: 6, textAlign: 'center' }}>{tx('Waiting for your friend…')}</Text>
          </View>
        )}
      </View>
      <View style={{ flex: 1 }} />
      {closed ? (
        <NeonCard color={C.lose} style={{ alignItems: 'center' }}>
          <Text testID="sd-lobby-closed" style={{ fontFamily: F.bodyHeavy, fontSize: 14, color: '#fff', textAlign: 'center' }}>{m.status === 'expired' ? tx('This invite expired. No one joined in 24 hours.') : m.status === 'cancelled' ? tx('This Showdown was cancelled.') : tx('This Showdown is over.')}</Text>
          <NeonButton testID="sd-new" title={tx('New Showdown')} size="md" style={{ alignSelf: 'stretch', marginTop: 10 }} onPress={async () => { if (await sd.create(m.mode === 'hol' || m.mode === 'ride' ? m.mode : 'ride')) go('sdLobby', { replace: true }); }} />
        </NeonCard>
      ) : m.opp ? (
        <View>
          <Text testID="sd-lobby-status" style={{ fontFamily: F.bodyHeavy, fontSize: 13, color: C.text, textAlign: 'center', marginBottom: 8 }}>
            {m.status === 'live' ? 'Starting…' : m.me.ready ? tx('Waiting for {name} to tap Ready…', { name: m.opp.name }) : m.opp.ready ? tx('{name} is ready! Tap Ready to start.', { name: m.opp.name }) : (m.mode === 'hol' ? tx('Both tap Ready. Then a 5-second countdown starts. {n} lives each.', { n: HOL_LIVES }) : m.mode === 'ride' ? tx('Both tap Ready. Then a 5-second countdown starts. {n} lives, {s} seconds per item.', { n: 3, s: 15 }) : tx('Both tap Ready. Then a 5-second countdown starts the 2-minute match.'))}
          </Text>
          {m.me.ready ? <NeonButton testID="sd-unready" title={tx('Not ready')} variant="ghost" size="md" onPress={() => sd.ready(false)} /> : <NeonButton testID="sd-ready" title={tx("I'm Ready")} icon="play" pulse disabled={busy} onPress={() => { sfx('tap'); sd.ready(true); }} />}
        </View>
      ) : (
        <Text style={{ fontFamily: F.body, fontSize: 12.5, color: C.textDim, textAlign: 'center' }}>{tx("Keep this screen open. You'll get a ding when your friend joins.")}</Text>
      )}
      {err ? <Text testID="sd-error" style={{ fontFamily: F.bodyHeavy, fontSize: 12, color: C.lose, marginTop: 6, textAlign: 'center' }}>{err}</Text> : null}
      {!closed && m.status !== 'live' ? <NeonButton testID="sd-leave" title={host ? tx('Cancel Invite') : tx('Leave')} variant="ghost" size="sm" style={{ marginTop: 10 }} onPress={async () => { await sd.leave(); go('showdown', { reset: true }); }} /> : null}
    </ScreenShell>
  );
}
function LobbySeat({ name, character, ready, color, online, testID, label }: { name: string; character: string; ready: boolean; color: string; online?: boolean; testID: string; label: string }) {
  return (
    <Pop style={{ width: '40%', alignItems: 'center' }}>
      <View testID={testID} style={{ alignItems: 'center' }} accessible accessibilityLabel={`${name}${ready ? ', ' + tx('ready') : ''}`}>
        <Text style={{ fontFamily: F.hud, fontSize: 10.5, letterSpacing: 1.5, color: C.textDim, marginBottom: 4 }}>{label}</Text>
        <Portrait character={character} size={76} color={color} online={online ?? null} testID={testID + '-portrait'} />
        <Text numberOfLines={1} style={[{ fontFamily: F.display, fontSize: 17, color: '#fff', marginTop: 6 }, textGlow(color, 6, 0.6)]}>{name}</Text>
        <Text testID={testID + '-ready'} style={{ fontFamily: F.hud, fontSize: 11, color: ready ? C.win : C.textDim, marginTop: 2 }}>{ready ? tx('✓ READY') : tx('NOT READY')}</Text>
      </View>
    </Pop>
  );
}

// ---------- live play ----------
export function ShowdownPlayScreen() {
  useIdentitySync();
  const m = useSd((s) => s.match);
  const rounds = useSd((s) => s.rounds);
  const reveal = useSd((s) => s.reveal);
  const picking = useSd((s) => s.picking);
  const online = useSd((s) => s.oppOnline);
  const ins = useSafeAreaInsets();
  const { height: H, width: W } = useWindowDimensions();
  const tiny = H < 600, small = H < 700;
  const bottomPad = useBottomInset();
  usePolling(3000);
  const now = useTicker(200);
  useEffect(() => { if (!m) go('showdown', { replace: true }); }, [!m]);
  const holRev = useSd((s) => s.holReveal);
  const rideRev = useSd((s) => s.rideReveal);
  // let the last answer's reveal play out before the result screen (ride / hol)
  useEffect(() => { if (m?.status === 'done' && !holRev && !rideRev) go('sdResult', { replace: true }); }, [m?.status, !holRev, !rideRev]);
  const ph = m ? phaseAt(m, now) : 'lobby';
  // once the window closes, ask the server to finalise (it does so ~2 s after the end)
  useEffect(() => { if (ph !== 'grace') return; const t = setInterval(() => refresh(), 1200); return () => clearInterval(t); }, [ph]);
  const lastBeep = useRef(-1);
  useEffect(() => { if (ph === 'countdown' && m?.start_at) { const s = Math.ceil((Date.parse(m.start_at) - now) / 1000); if (s !== lastBeep.current) { lastBeep.current = s; sfx('tick'); } } }, [ph, Math.ceil(m?.start_at ? (Date.parse(m.start_at) - now) / 1000 : 0)]);
  if (!m) return <View style={{ flex: 1 }}><Sky /></View>;
  if (m.mode === 'hol') return <HolDuelPlay m={m} ph={ph} now={now} />;
  if (m.mode === 'ride') return <RideDuelPlay m={m} ph={ph} now={now} />;
  const idx = m.me.answered;
  const showIdx = reveal ? reveal.idx : idx;
  const round = rounds?.[showIdx];
  const item: SdItem | null = round ? sdItemFor(round.item_id) : null;
  const left = msLeft(m, now);
  const playing = ph === 'playing';
  const done = idx >= m.item_count;
  const btnH = tiny ? 46 : small ? 50 : 58;
  const img = Math.round(Math.max(64, Math.min(W * 0.42, tiny ? 84 : small ? 110 : 160)));
  const pick = (i: number) => { if (!playing || reveal || picking != null || !round) return; sfx('tap'); haptic('tap'); sd.pick(i).then(() => { const r = getSd().reveal; if (r) { sfx(r.exact ? 'perfect' : r.points > 0 ? 'good' : 'miss'); } }); };
  const opp = m.opp;
  return (
    <View style={{ flex: 1 }} testID="screen-sd-play">
      <Sky />
      <View style={{ paddingTop: ins.top + 6, paddingHorizontal: 12 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          {ph === 'grace' || ph === 'over' ? <BackButton testID="sd-play-back" onPress={() => go('showdown', { reset: true })} /> : <View style={{ width: 8 }} />}
          <ScoreSide name="YOU" character={m.me.character} correct={m.me.correct} answered={m.me.answered} total={m.item_count} score={m.me.score} color={C.glowA} testID="sd-me" />
          <MatchClock ms={ph === 'countdown' ? MATCH_SECONDS * 1000 : left} urgent={(playing && left <= 10_000) || ph === 'grace'} size={tiny ? 32 : small ? 36 : 42} />
          <ScoreSide name={opp?.name ?? '…'} character={opp?.character} correct={opp?.correct ?? 0} answered={opp?.answered ?? 0} total={m.item_count} score={opp?.score ?? 0} color={C.glowB} online={online} right testID="sd-opp" />
        </View>
        <DuelBar me={m.me.score} opp={opp?.score ?? 0} />
      </View>
      <OfflineBannerInset />
      <View style={{ flex: 1, paddingHorizontal: 16, paddingBottom: bottomPad + BOTTOM_MARGIN }}>
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
          {item && playing ? (
            <>
              <Text testID="sd-qnum" style={{ fontFamily: F.hud, fontSize: 11, letterSpacing: 1.5, color: C.textDim }}>{tx('ITEM {i}/{n}', { i: showIdx + 1, n: m.item_count })}</Text>
              <View style={{ height: img, justifyContent: 'center' }}>
                <Pop key={showIdx} from={0.5} ms={380}><HoverItem size={img * 0.86} shadowGap={2}><Image source={SD_IMG[item.img] ?? ITEM_IMG[item.img] ?? SD_IMG.package} testID={`sd-item-${item.id}`} accessibilityLabel={item.name} style={[{ width: img * 0.86, height: img * 0.86 }, web ? { filter: `drop-shadow(0 8px 12px rgba(0,0,0,0.55)) drop-shadow(0 0 10px ${hexA(C.glowA, 0.35)})` } as any : null]} /></HoverItem></Pop>
              </View>
              <Text testID="sd-name" numberOfLines={2} style={[{ fontFamily: F.display, fontSize: tiny ? 17 : 20, color: C.glowA, textAlign: 'center', marginTop: 4 }, textGlow(C.glowA, 6, 0.5)]}>{item.name}</Text>
              <Text testID="sd-prompt" style={{ fontFamily: F.bodyHeavy, fontSize: tiny ? 13 : 14, color: '#fff', textAlign: 'center', marginTop: 4 }}>{PRICE_PROMPT}</Text>
              <View style={{ height: tiny ? 40 : 44, justifyContent: 'center', alignItems: 'center' }}>
                {reveal ? <>
                  <Text testID="sd-reveal" style={[{ fontFamily: F.display, fontSize: tiny ? 16 : 18, color: reveal.exact ? C.win : reveal.points > 0 ? C.gold : C.lose }, textGlow(reveal.exact ? C.win : C.lose, 6, 0.6)]}>{reveal.exact ? tx('Correct!') + ' ' : ''}{reveal.points > 0 ? '+' : ''}{reveal.points}</Text>
                  <Text testID="sd-reveal-price" numberOfLines={1} style={{ fontFamily: F.bodyHeavy, fontSize: 13, color: '#fff' }}>{AVG_LABEL}: {formatMoney(reveal.price)}</Text>
                </> : null}
              </View>
            </>
          ) : ph === 'countdown' ? (
            <View style={{ alignItems: 'center' }} testID="sd-countdown">
              <Text style={{ fontFamily: F.hud, fontSize: 13, letterSpacing: 2, color: C.textDim }}>{tx('GET READY')}</Text>
              <Pop key={Math.ceil((Date.parse(m.start_at!) - now) / 1000)} from={1.6} ms={400}><NeonText size={96} color={C.gold}>{Math.max(1, Math.ceil((Date.parse(m.start_at!) - now) / 1000))}</NeonText></Pop>
              <Text style={{ fontFamily: F.body, fontSize: 13, color: C.text, textAlign: 'center' }}>{tx('10 items, 2 minutes. Same items for both of you.')}{'\n'}{tx('Highest points wins!')}</Text>
            </View>
          ) : ph === 'grace' || ph === 'over' ? (
            <View style={{ alignItems: 'center' }} testID="sd-timeup"><NeonText size={40} color={C.lose}>{tx("Time's Up!")}</NeonText><Text style={{ fontFamily: F.body, fontSize: 13, color: C.textDim, marginTop: 6 }}>{tx('Tallying the results…')}</Text><ActivityIndicator color={C.glowA} style={{ marginTop: 10 }} /></View>
          ) : done ? (
            <View style={{ alignItems: 'center' }} testID="sd-all-done"><NeonText size={26} color={C.win}>{tx('All {n} done!', { n: m.item_count })}</NeonText><Text testID="sd-done-score" style={{ fontFamily: F.display, fontSize: 22, color: '#fff', marginTop: 6 }}>{tx('{n} pts', { n: m.me.score })}</Text><Text style={{ fontFamily: F.body, fontSize: 13, color: C.textDim, marginTop: 6, textAlign: 'center' }}>{tx('Waiting for {name}', { name: opp?.name ?? tx('your opponent') })} ({opp?.answered ?? 0}/{m.item_count})…</Text></View>
          ) : <ActivityIndicator color={C.glowA} />}
        </View>
        {playing && round && !done ? (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: tiny ? 8 : 10 }} testID="sd-choices">
            {(round.options ?? []).map((o, i) => {
              const state = reveal ? (i === reveal.correct_index ? 'right' : i === reveal.choice ? 'wrong' : 'dim') : picking != null ? (i === picking ? 'picked' : 'dim') : 'idle';
              return <SdChoice key={showIdx + ':' + i} value={o} index={i} h={btnH} state={state} onPress={() => pick(i)} />;
            })}
          </View>
        ) : null}
      </View>
    </View>
  );
}
/** The shared 2-minute clock: bigger than the Daily Run timer; neon red with a pulse in the last 10 seconds (David, Nov 20 2:19 PM). */
const CLOCK_RED = '#FF2D55';
function MatchClock({ ms, urgent, size }: { ms: number; urgent: boolean; size: number }) {
  const col = urgent ? CLOCK_RED : '#fff';
  const glow = urgent ? CLOCK_RED : C.glowB;
  const pulse = urgent && web ? { animationKeyframes: [{ '0%': { transform: [{ scale: 1 }] }, '50%': { transform: [{ scale: 1.08 }] }, '100%': { transform: [{ scale: 1 }] } }], animationDuration: '1000ms', animationIterationCount: 'infinite' } as any : null;
  return (
    <View testID={urgent ? 'sd-clock-urgent' : 'sd-clock-normal'} style={[{ alignItems: 'center', justifyContent: 'center', minWidth: size * 2.3, paddingHorizontal: 8, paddingVertical: 2, borderRadius: 14, borderWidth: 2, borderColor: hexA(glow, urgent ? 0.95 : 0.55), backgroundColor: urgent ? hexA(CLOCK_RED, 0.14) : 'rgba(10,14,42,0.7)' }, boxGlow(glow, urgent ? 16 : 8, urgent ? 1 : 0.5), pulse]}>
      <Text testID="sd-clock" accessibilityLabel={`${clockText(ms)} left`} style={[{ fontFamily: F.display, fontSize: size, lineHeight: Math.round(size * 1.15), color: col, fontVariant: ['tabular-nums'] }, textGlow(glow, urgent ? 14 : 8, 1)]}>{clockText(ms)}</Text>
    </View>
  );
}
function OfflineBannerInset() { return <View style={{ paddingHorizontal: 16, marginTop: 6 }}><OfflineBanner /></View>; }
function ScoreSide({ name, character, correct, answered, total, score, color, online, right, testID }: { name: string; character?: string | null; correct: number; answered: number; total: number; score: number; color: string; online?: boolean; right?: boolean; testID: string }) {
  // points decide the match (David, Nov 20 4:52 PM), so they're the big number; progress reads "3/10"
  return (
    <View style={{ flex: 1, flexDirection: right ? 'row-reverse' : 'row', alignItems: 'center', gap: 6 }} testID={testID} accessible accessibilityLabel={`${name}: ${score} points, ${answered} of ${total} answered, ${correct} right`}>
      <Portrait character={character} size={34} color={color} online={right ? online : null} />
      <View style={{ alignItems: right ? 'flex-end' : 'flex-start', flexShrink: 1 }}>
        <Text numberOfLines={1} style={{ fontFamily: F.hud, fontSize: 10.5, color: C.textDim, maxWidth: 76 }}>{name}</Text>
        <Text numberOfLines={1}><Text testID={testID + '-score'} style={[{ fontFamily: F.display, fontSize: score >= 1000 ? 15 : 18, color }, textGlow(color, 5, 0.7)]}>{score}</Text><Text style={{ fontFamily: F.bodyHeavy, fontSize: 10, color: C.textDim }}> {tx('pts')}</Text></Text>
        <Text numberOfLines={1} style={{ fontFamily: F.body, fontSize: 10.5, color: C.textDim }}><Text testID={testID + '-answered'} style={{ fontFamily: F.bodyHeavy, color: '#fff' }}>{answered}/{total}</Text>{'  '}<Text testID={testID + '-correct'}>✓{correct}</Text></Text>
      </View>
    </View>
  );
}
function DuelBar({ me, opp }: { me: number; opp: number }) {
  const t = me + opp; const f = t === 0 ? 0.5 : me / t;
  return (
    <View testID="sd-duelbar" style={{ flexDirection: 'row', height: 6, borderRadius: 3, overflow: 'hidden', marginTop: 6, backgroundColor: 'rgba(255,255,255,0.1)' }}>
      {/* smoothness pass: the split moves with a transform (compositor) instead of re-laying out flex every update */}
      <View style={{ flex: 1, backgroundColor: C.glowB }} />
      <View style={[{ position: 'absolute', left: 0, top: 0, bottom: 0, width: '100%', backgroundColor: C.glowA, transformOrigin: 'left', transform: [{ scaleX: f }] } as any, web ? { transition: 'transform 320ms cubic-bezier(.22,1,.36,1)' } as any : null]} />
    </View>
  );
}
function SdChoice({ value, index, h, state, onPress }: { value: number; index: number; h: number; state: 'idle' | 'picked' | 'dim' | 'right' | 'wrong'; onPress: () => void }) {
  const label = formatMoney(value);
  const { width: W } = useWindowDimensions();
  const bw = (Math.min(W, 480) - 32) * 0.484 - 16;
  const fs = Math.max(12, Math.min(h >= 58 ? 22 : 20, bw / (label.length * 0.66)));
  const col = state === 'right' ? C.win : state === 'wrong' ? C.lose : state === 'picked' ? C.gold : C.glowA;
  const lit = state === 'right' || state === 'wrong' || state === 'picked';
  return (
    <Pressable testID={`sd-choice-${index}`} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled: state !== 'idle', selected: lit }} disabled={state !== 'idle'} onPress={onPress}
      style={({ pressed }) => [{ width: '48.4%', height: h, borderRadius: 16, borderWidth: lit ? 2.5 : 2, borderColor: col, backgroundColor: lit ? hexA(col, 0.22) : 'rgba(10,14,42,0.94)', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 8, opacity: state === 'dim' ? 0.45 : 1, transform: [{ scale: pressed ? 0.97 : 1 }] },
        boxGlow(col, lit ? 16 : 8, lit ? 1 : 0.6), web ? { cursor: state === 'idle' ? 'pointer' : 'default', transition: 'transform 140ms cubic-bezier(.2,.8,.2,1), opacity 180ms ease, background-color 160ms ease, border-color 160ms ease', userSelect: 'none', touchAction: 'manipulation' } as any : null]}>
      <Text numberOfLines={1} style={[{ fontFamily: F.display, fontSize: fs, color: lit ? col : '#fff' }, textGlow(col, 6, 0.55)]}>{state === 'right' ? '✓ ' : ''}{label}</Text>
    </Pressable>
  );
}

// ---------- result ----------
export function ShowdownResultScreen() {
  useIdentitySync();
  const m = useSd((s) => s.match);
  const rematchCode = useSd((s) => s.rematchCode);
  const busy = useSd((s) => s.busy);
  const payout = useStore((s) => (m ? showdownRecordFor(s.game, m.id) : null));
  const [shared, setShared] = useState<string | null>(null);
  const { height: H } = useWindowDimensions();
  const small = H < 700;
  useEffect(() => { if (!m) go('showdown', { replace: true }); }, [!m]);
  useEffect(() => { if (m?.status === 'live') { const t = setInterval(() => refresh(), 1500); return () => clearInterval(t); } }, [m?.status]);
  useEffect(() => { if (m?.outcome) sfx(m.outcome === 'win' ? 'fanfare' : m.outcome === 'tie' ? 'good' : 'miss'); }, [m?.outcome]);
  useEffect(() => {
    if (!m || m.status !== 'done') return;
    const hol = m.mode === 'hol';
    noteFinishedMatch(m.id); // one game for the ad cadence (every 3 finished games)
    actions.queueMatchWealth(m.id); // the server pays it too, from the match itself (wealth ledger)
    setGame((g) => {
      // Higher or Lower 1v1 pays too (Nov 21 10:37 PM): the SERVER's count of my right answers x 15 x 0.5 (payouts.ts)
      const r = creditShowdownPayout(g, { matchId: m.id, status: m.status, points: hol ? hol1v1Points(m.me.correct) : m.me.score, correct: m.me.correct }, now());
      // first time this match is recorded: counts toward today's "Play a 1v1" / "Win a 1v1" challenges (once per match id)
      return r.reason === 'already' || r.reason === 'unfinished' ? r.state : noteChallengeEvent(r.state, { type: 'showdown', win: m.outcome === 'win' }, now());
    });
  }, [m?.id, m?.status, m?.me.score, m?.item_count]);
  if (!m) return <View style={{ flex: 1 }}><Sky /></View>;
  const oc = m.outcome ? OUTCOME_COPY[m.outcome] : null;
  const opp = m.opp;
  const isHol = m.mode === 'hol';
  return (
    <ScreenShell title={tx('Showdown')} titleColor={C.glowB} onBack={() => { void actions.leaveShowdownResult('showdown'); }} testID="screen-sd-result">
      <View style={{ alignItems: 'center', marginTop: small ? 0 : 6 }}>
        {oc ? <Pop from={0.5}><NeonText size={small ? 36 : 44} color={oc.c} testID="sd-outcome">{oc.t}</NeonText></Pop> : m.status === 'expired' || m.status === 'cancelled' ? <NeonText size={26} color={C.textDim} testID="sd-outcome">{tx('No match')}</NeonText> : <ActivityIndicator color={C.glowA} />}
        {oc && opp ? <Text testID="sd-winner" style={{ fontFamily: F.bodyHeavy, fontSize: 13, color: C.text, marginTop: 2 }}>{m.outcome === 'tie' ? tx('Dead even!') : `Winner: ${m.outcome === 'win' ? m.me.name : opp.name}`}</Text> : null}
      </View>
      <Rise delay={150}>
        <NeonCard style={{ marginTop: small ? 10 : 16 }} pad={small ? 10 : 14}>
          <View style={{ flexDirection: 'row', alignItems: 'flex-end' }}>
            <View style={{ flex: 1.1 }} />
            <ResultHead name={m.me.name} character={m.me.character} color={C.glowA} win={m.outcome === 'win'} />
            <ResultHead name={opp?.name ?? '—'} character={opp?.character} color={C.glowB} win={m.outcome === 'loss'} />
          </View>
          {isHol ? <>
            <StatRow label={tx('Right answers')} a={m.me.score} b={opp?.score ?? 0} testID="sd-stat-score" big />
            <StatRow label={tx('Answered')} a={m.me.answered} b={opp?.answered ?? 0} testID="sd-stat-answered" />
            <StatRow label={tx('Accuracy')} a={`${accuracy(m.me.correct, m.me.answered)}%`} b={`${accuracy(opp?.correct ?? 0, opp?.answered ?? 0)}%`} testID="sd-stat-accuracy" />
          </> : <>
          <StatRow label={tx('Points')} a={m.me.score} b={opp?.score ?? 0} testID="sd-stat-score" big />
          <StatRow label={tx('Right answers')} a={`${m.me.correct}/${m.item_count}`} b={`${opp?.correct ?? 0}/${m.item_count}`} testID="sd-stat-correct" />
          <StatRow label={tx('Answered')} a={`${m.me.answered}/${m.item_count}`} b={`${opp?.answered ?? 0}/${m.item_count}`} testID="sd-stat-answered" />
          <StatRow label={tx('Timed out')} a={m.me.timeouts ?? 0} b={opp?.timeouts ?? 0} testID="sd-stat-timeouts" lowerBetter />
          <StatRow label={tx('Accuracy')} a={`${accuracy(m.me.correct, m.me.answered)}%`} b={`${accuracy(opp?.correct ?? 0, opp?.answered ?? 0)}%`} testID="sd-stat-accuracy" />
          </>}
        </NeonCard>
      </Rise>
      <Text style={{ fontFamily: F.body, fontSize: 11, color: C.textDim, textAlign: 'center', marginTop: 6 }}>{isHol ? tx('Higher or Lower: most right answers wins ({n} lives each). Each right answer adds wealth.', { n: HOL_LIVES }) : m.mode === 'ride' ? tx('Road to Riches 1v1: highest points wins; more exact answers breaks a tie. A miss over 50% or a timeout costs a life.') : tx('Highest points wins; more right answers breaks a tie. Unanswered items count as timeouts (-25).')}</Text>
      {m.status === 'done' && payout ? (
        <View style={{ alignItems: 'center', marginTop: 8 }} testID="sd-fortune">
          <Text testID="sd-fortune-added" style={{ fontFamily: F.bodyHeavy, fontSize: 15, color: C.win, textAlign: 'center' }}>{tx('+{amount} added to your wealth', { amount: formatMoney(payout.earned + (payout.rewardBonusEarned ?? 0)) })}</Text>
          {payout.rightBonus ? <RightBonusPop mult={payout.rightBonus.mult} rights={payout.rightBonus.rights} earned={payout.rightBonus.earned} testID="sd-right-bonus" /> : null}
          {payout.reason === 'capped' ? <Text testID="sd-fortune-cap" style={{ fontFamily: F.body, fontSize: 11, color: C.textDim, textAlign: 'center', marginTop: 4, paddingHorizontal: 12 }}>{SHOWDOWN_CAP_LINE}</Text> : null}
        </View>
      ) : null}
      {m.status === 'done' && payout && !isHol ? (
        <RewardOffer
          placement="showdown_result"
          testID="btn-sd-reward-2x"
          available={!payout.rewardClaimed && payout.points > 0}
          claimed={!!payout.rewardClaimed}
          bonusPoints={payout.rewardBonusPoints}
          bonusEarned={payout.rewardBonusEarned}
          onViewed={() => actions.claimShowdownReward(m.id).applied}
        />
      ) : null}
      <View style={{ flex: 1 }} />
      {rematchCode ? (
        <NeonCard color={C.gold} style={{ marginBottom: 10, alignItems: 'center' }} pad={10}>
          <Text style={{ fontFamily: F.bodyHeavy, fontSize: 13, color: '#fff' }}>{tx('{name} wants a rematch!', { name: opp?.name ?? tx('Your opponent') })}</Text>
          <NeonButton testID="sd-accept-rematch" title={tx('Accept Rematch')} size="md" variant="gold" style={{ alignSelf: 'stretch', marginTop: 8 }} onPress={async () => { const c = rematchCode; if (await sd.join(c)) go('sdLobby', { replace: true }); }} />
        </NeonCard>
      ) : null}
      {m.outcome && opp ? (
        <View style={{ marginBottom: 10 }}>
          <NeonButton testID="sd-share-result" title={tx('Share')} icon="share" size="md" variant="green" style={{ alignSelf: 'stretch' }} onPress={async () => setShared(await shareShowdownText(m))} />
          <NeonButton testID="sd-share-image" title={tx('Share image')} icon="trophy" size="md" variant="cyan" style={{ alignSelf: 'stretch', marginTop: 10 }} onPress={async () => setShared(await shareShowdownImage(m))} />
          {shared ? <Text selectable testID="sd-share-text" style={{ fontFamily: F.body, fontSize: 12, color: C.text, marginTop: 10, backgroundColor: 'rgba(255,255,255,0.06)', padding: 10, borderRadius: 10 }}>{shared}</Text> : null}
        </View>
      ) : null}
      <NeonButton testID="sd-rematch" title={busy ? 'Creating…' : tx('Rematch')} icon="bolt" disabled={busy || !opp} onPress={() => { void actions.leaveShowdownResult('rematch'); }} />
      <View style={{ flexDirection: 'row', gap: 10, marginTop: 10 }}>
        <NeonButton testID="sd-to-history" title={tx('History')} icon="archive" size="sm" variant="cyan" style={{ flex: 1 }} onPress={() => { void actions.leaveShowdownResult('showdown'); }} />
        <NeonButton testID="sd-home" title={tx('Home')} icon="home" size="sm" variant="ghost" style={{ flex: 1 }} onPress={() => { void actions.leaveShowdownResult('map'); }} />
      </View>
    </ScreenShell>
  );
}
function ResultHead({ name, character, color, win }: { name: string; character?: string | null; color: string; win: boolean }) {
  return (
    <View style={{ flex: 1, alignItems: 'center' }}>
      {win ? <Text style={{ fontSize: 16, marginBottom: -2 }}>👑</Text> : null}
      <Portrait character={character} size={46} color={win ? C.gold : color} />
      <Text numberOfLines={1} style={{ fontFamily: F.bodyHeavy, fontSize: 12, color: '#fff', marginTop: 4, maxWidth: 100 }}>{name}</Text>
    </View>
  );
}
function StatRow({ label, a, b, testID, big, lowerBetter }: { label: string; a: number | string; b: number | string; testID: string; big?: boolean; lowerBetter?: boolean }) {
  const sg = lowerBetter ? -1 : 1;
  const na = sg * (typeof a === 'number' ? a : parseFloat(a)), nb = sg * (typeof b === 'number' ? b : parseFloat(b));
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: big ? 8 : 6, borderTopWidth: 1, borderTopColor: 'rgba(255,255,255,0.08)', marginTop: big ? 8 : 0 }} testID={testID}>
      <Text style={{ flex: 1.1, fontFamily: F.bodyHeavy, fontSize: 12.5, color: C.textDim }}>{label}</Text>
      <Text testID={testID + '-me'} style={{ flex: 1, textAlign: 'center', fontFamily: F.display, fontSize: big ? 24 : 17, color: na > nb ? C.win : '#fff' }}>{a}</Text>
      <Text testID={testID + '-opp'} style={{ flex: 1, textAlign: 'center', fontFamily: F.display, fontSize: big ? 24 : 17, color: nb > na ? C.win : '#fff' }}>{b}</Text>
    </View>
  );
}
