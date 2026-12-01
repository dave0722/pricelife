/**
 * Leaderboard: REAL players only (no generated players). Today / This Week / All Time boards from Supabase. All Time
 * wealth lists every non-hidden player (including $0 and unnamed, who show a Player###### label); the list scrolls.
 * Daily points boards request the top 50 plus the player's own rank. Names are unique and filtered server-side; a taken
 * or rejected name is refused and the player is asked for another, not given a silent Player######. EDIT has rename, hide, anonymous name and delete. There is no join step.
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { View, Image, Pressable, FlatList, Text, TextInput, ActivityIndicator } from 'react-native';
import { ScreenShell } from '../ui/Shell';
import { Body } from '../ui/components';
import { SlideUp } from '../ui/fx';
import { useStore, actions } from '../store/game';
import { outfitFor } from '../ui/neon/player';
import { Period, Board, BoardRow } from '../game/leaderboard';
import { social } from '../social';
import { nyDateKey } from '../game/time';
import { isLadderDay } from '../game/ladderRules';
import { now } from '../store/clock';
import { C, R, F } from '../ui/theme';
import { sfx } from '../ui/feedback';
import { hexA, boxGlow, NeonButton, NeonCard, textGlow } from '../ui/neon/kit';
import { CHAR_OUTFITS } from '../ui/neon/assets';
import { characterFor } from '../game/characters';
import { lbApi, LbError, LbProfile } from '../leaderboard/api';
import { WEALTH_BOARD_LIMIT } from '../leaderboard/limits';
import { syncNow, onSyncChange, resyncProfile, setOptOut, syncSnapshot } from '../leaderboard/sync';
import { wealthSyncNow } from '../leaderboard/wealthSync';
import { TIERS, tierFor } from '../game/tiers';
import { formatShort } from '../game/format';
import { tagForWealth } from '../game/wealthTags';
import { cleanNickname, nicknameProblem, NICK_MESSAGES, NICK_MAX } from '../leaderboard/nickname';
import { shouldShowNamePrompt } from '../leaderboard/namePrompt';
import { NamePromptModal } from './NamePromptModal';
import { t as tx } from '../i18n';

export type Metric = 'wealth' | 'points';
// From the first ladder day the Daily is the Price Ladder: the points boards rank ladder points (same 0-1000 day).
const RUN = () => (isLadderDay(nyDateKey(now())) ? tx('Daily Ladder') : tx('Daily Run'));
const METRICS = (): { id: Metric; label: string }[] => [{ id: 'wealth', label: tx('Wealth') }, { id: 'points', label: isLadderDay(nyDateKey(now())) ? tx('Daily') : tx('Daily Run') }];
/** Fortune used to pick the hashtag: row wealth if the board sent it, else the wealth-board value, else the local save for 'me'. */
function rowFortune(r: BoardRow, metric: Metric, localFortune: number): number | null {
  if (typeof r.wealth === 'number' && Number.isFinite(r.wealth)) return r.wealth;
  if (metric === 'wealth' && Number.isFinite(r.points)) return r.points;
  if (r.me) return localFortune;
  return null;
}
function NameTag({ fortune }: { fortune: number | null }) {
  if (fortune == null) return null;
  const h = tagForWealth(fortune);
  return <Text testID="lb-tag" style={[{ fontFamily: F.display, color: h.color }, textGlow(h.color, 6, 0.8)]}> #{h.tag}</Text>;
}
const SUB_W: Record<Period, string> = { today: tx('Wealth earned today'), week: tx('Wealth earned this week (Mon–Sun)'), all: tx('Total wealth') };
const EMPTY_W: Record<Period, string> = { today: tx('Nobody has earned wealth today yet'), week: tx('Nobody has earned wealth this week yet'), all: tx('Be the first on the wealth board') };
/** The wealth board (server ledger, supabase/migrations/20261122000000_wealth_ledger.sql) in the points board's shape. */
async function wealthBoard(p: Period): Promise<Board> {
  try { await Promise.race([wealthSyncNow(), new Promise((r) => setTimeout(r, 2500))]); } catch {}
  const w = await lbApi.wealthBoard(p, WEALTH_BOARD_LIMIT);
  return {
    period: w.period, day: w.day, week: w.week, server_now: '', count: Number(w.count) || 0,
    top: (w.top ?? []).map((r) => ({ rank: r.rank, name: r.name, tag: r.tag, character: r.character, outfit: r.outfit, points: Number(r.value) || 0, wealth: Number(r.wealth) || 0, tier: r.tier, me: r.me })),
    me: w.me ? { points: (w.period !== 'today' && w.period !== 'week') || Number(w.me.value) > 0 ? Number(w.me.value) || 0 : null, rank: w.me.rank, listed: !!w.me.listed, today_submitted: false } : null,
    profile: w.profile ?? null,
  };
}
const TABS: { id: Period; label: string }[] = [{ id: 'today', label: tx('Today') }, { id: 'week', label: tx('This Week') }, { id: 'all', label: tx('All Time') }];
const SUB = (): Record<Period, string> => ({ today: tx('Today: {run}', { run: RUN() }), week: tx('{run} · this week (Mon–Sun)', { run: RUN() }), all: tx('{run} · all time', { run: RUN() }) });
/** Boards rank server-checked Daily Run SCORES (points), not the fortune in the header (David, Nov 21 8:01 PM: the $ figure here
 *  was confusingly bigger than the header). Shown as points so the two never look like the same money. */
export const lbScore = (points: number) => tx('{n} pts', { n: Math.round(points).toLocaleString('en-US') });
const EMPTY: Record<Period, string> = { today: tx("Be the first on today's board"), week: tx("Be the first on this week's board"), all: tx('Be the first on the all-time board') };

type Load = { status: 'loading' | 'ok' | 'error'; board: Board | null; error?: string };
const cache: Record<string, Board> = {};

export function LeaderboardScreen() {
  const g = useStore((s) => s.game);
  const [tab, setTab] = useState<Period>('all');
  const [metric, setMetric] = useState<Metric>('wealth'); // David, Nov 21 11:26 PM: a wealth ranking alongside Daily Run points
  const ck = (m: Metric, p: Period) => `${m}:${p}`;
  const [st, setSt] = useState<Load>({ status: cache[ck('wealth', 'all')] ? 'ok' : 'loading', board: cache[ck('wealth', 'all')] ?? null });
  const [picker, setPicker] = useState(false);
  const [namePrompt, setNamePrompt] = useState(false);
  const reqId = useRef(0);
  const listRef = useRef<FlatList>(null);
  const load = useCallback(async (p: Period, m: Metric, force = false) => {
    const id = ++reqId.current; const k = ck(m, p);
    setSt(() => ({ status: cache[k] ? 'ok' : 'loading', board: cache[k] ?? null }));
    try { await Promise.race([syncNow(force), new Promise((r) => setTimeout(r, 2500))]); } catch {}
    try {
      const b = m === 'wealth' ? await wealthBoard(p) : await social().leaderboard.getBoard(p, 50);
      cache[k] = b;
      if (id === reqId.current) setSt({ status: 'ok', board: b });
    } catch (e) {
      if (id === reqId.current) setSt(() => ({ status: cache[k] ? 'ok' : 'error', board: cache[k] ?? null, error: e instanceof LbError ? e.code : 'server' }));
    }
  }, []);
  useEffect(() => { load(tab, metric); }, [tab, metric, load]);
  useEffect(() => onSyncChange(() => load(tab, metric)), [tab, metric, load]);
  const b = st.board && st.board.period === tab ? st.board : null;
  useEffect(() => {
    if (!b) return;
    const i = b.top.findIndex((r) => r.me);
    if (i < 0) return;
    const tmr = setTimeout(() => { listRef.current?.scrollToIndex({ index: i, viewPosition: 0.3, animated: true }); }, 400);
    return () => clearTimeout(tmr);
  }, [b, tab, metric]);
  const profile = b?.profile ?? null;
  const today = nyDateKey(now());
  const playedToday = !!g.daily.history[today];
  const onSaved = (p: LbProfile | null) => { for (const k of Object.keys(cache)) delete cache[k]; setPicker(false); load(tab, metric, true); void p; };
  // a taken / rejected profile name opens the name prompt once per status (no join step otherwise)
  const prompted = useRef<string | null>(null);
  const notice = nameNotice(profile, g.profile.nickname);
  useEffect(() => {
    const key = notice ? `${profile?.name_status}|${g.profile.nickname}` : null;
    if (key && prompted.current !== key) { prompted.current = key; setPicker(true); }
  }, [notice, profile?.name_status, g.profile.nickname]);
  const boardNameForPrompt = profile ? profile.nickname : (g.profile.nickname || null);
  const canPrompt = !picker && !notice && st.status === 'ok' && !!b;
  useEffect(() => {
    setNamePrompt(canPrompt && shouldShowNamePrompt({ boardName: boardNameForPrompt, hidden: profile?.hidden, nameTakenOpen: !!notice }));
  }, [canPrompt, boardNameForPrompt, notice, profile?.hidden]);

  return (
    <ScreenShell title={tx('Leaderboard')} titleIcon="trophy" testID="screen-leaderboard" tab="leaderboard">
      <View style={{ flexDirection: 'row', alignSelf: 'center', gap: 6, marginBottom: 8 }}>
        {METRICS().map((x) => (
          <Pressable key={x.id} testID={`metric-${x.id}`} accessibilityRole="tab" accessibilityState={{ selected: metric === x.id }} onPress={() => { sfx('tick'); setMetric(x.id); }}
            style={{ paddingVertical: 6, paddingHorizontal: 16, borderRadius: 999, borderWidth: 1.5, borderColor: metric === x.id ? C.gold : hexA(C.gold, 0.3), backgroundColor: metric === x.id ? hexA(C.gold, 0.16) : 'transparent' }}>
            <Body heavy size={13} style={{ color: metric === x.id ? C.text : C.textDim }}>{x.label}</Body>
          </Pressable>
        ))}
      </View>
      <View style={{ flexDirection: 'row', backgroundColor: C.card, borderRadius: 999, padding: 4, marginBottom: 8, borderWidth: 1, borderColor: hexA(C.glowA, 0.35) }}>
        {TABS.map((t) => (
          <Pressable key={t.id} testID={`tab-${t.id}`} accessibilityRole="tab" accessibilityState={{ selected: tab === t.id }} onPress={() => { sfx('tick'); setTab(t.id); }}
            style={[{ flex: 1, paddingVertical: 8, borderRadius: 999, backgroundColor: tab === t.id ? hexA(C.glowA, 0.18) : 'transparent', borderWidth: 1.5, borderColor: tab === t.id ? C.glowA : 'transparent', alignItems: 'center' }, tab === t.id ? boxGlow(C.glowA, 8, 0.6) : null]}>
            <Body heavy size={14} style={{ color: tab === t.id ? C.text : C.textDim }}>{t.label}</Body>
          </Pressable>
        ))}
      </View>
      <Body testID="lb-subtitle" size={12} style={{ textAlign: 'center', color: C.textDim, marginBottom: 8 }}>
        {(metric === 'wealth' ? SUB_W : SUB())[tab]}{b ? ' · ' + (b.count === 1 ? tx('1 player') : tx('{n} players', { n: b.count.toLocaleString('en-US') })) : ''}
      </Body>
      <Body testID="lb-score-note" size={11} style={{ textAlign: 'center', color: C.textDim, opacity: 0.85, marginTop: -4, marginBottom: 8 }}>{metric === 'wealth' ? tx('Server-checked wealth from every mode · tier shown on each row') : tx('Ranked by {run} score (points), not wealth', { run: RUN() })}</Body>
      {b && nameNotice(profile, g.profile.nickname) ? <NameCard text={nameNotice(profile, g.profile.nickname)!} onPress={() => setPicker(true)} /> : null}
      {b && profile?.hidden ? (
        <HiddenCard onShow={async () => { try { const p = await lbApi.setHidden(false); onSaved(p); } catch {} }} />
      ) : null}
      <View style={{ flex: 1 }}>
        {st.status === 'loading' && !b ? (
          <View testID="lb-loading" style={{ flex: 1, alignItems: 'center', paddingTop: 40 }}>
            <ActivityIndicator color={C.glowA} size="large" />
            <Body size={13} style={{ color: C.textDim, marginTop: 12 }}>{tx('Loading the board…')}</Body>
          </View>
        ) : st.status === 'error' && !b ? (
          <View testID="lb-error" style={{ flex: 1, alignItems: 'center', paddingTop: 30, paddingHorizontal: 12 }}>
            <Body heavy size={17} style={{ textAlign: 'center' }}>{st.error === 'offline' ? tx("You're offline") : tx("Can't reach the leaderboard")}</Body>
            <Body size={13} style={{ color: C.textDim, textAlign: 'center', marginTop: 6, marginBottom: 16 }}>{tx("Your {run} scores are saved and will be sent when you're back online.", { run: RUN() })}</Body>
            <NeonButton testID="btn-lb-retry" size="sm" style={{ width: 160 }} variant="cyan" title={tx('Try again')} onPress={() => load(tab, metric, true)} />
          </View>
        ) : b && b.top.length === 0 ? (
          <View testID="lb-empty" style={{ flex: 1, alignItems: 'center', paddingTop: 26, paddingHorizontal: 16 }}>
            <Text style={[{ fontFamily: F.display, fontSize: 24, color: '#fff', textAlign: 'center' }, textGlow(C.glowB, 12, 0.8)]}>{(metric === 'wealth' ? EMPTY_W : EMPTY)[tab]}</Text>
            <Body size={13} style={{ color: C.textDim, textAlign: 'center', marginTop: 8, marginBottom: 18 }}>
              {playedToday ? tx('Your run is on its way to the board.') : tx('Play the {run} and your score lands here under your profile name and avatar.', { run: RUN() })}
            </Body>
            {!playedToday ? <NeonButton testID="btn-lb-play" size="md" style={{ width: 230 }} icon="play" title={tx('Play {run}', { run: RUN() })} onPress={() => actions.startRun('daily')} /> : null}
          </View>
        ) : b ? (
          <FlatList ref={listRef} data={b.top} keyExtractor={(r) => `${r.rank}-${r.name}`} style={{ flex: 1 }} initialNumToRender={14}
            onScrollToIndexFailed={(info) => { setTimeout(() => listRef.current?.scrollToIndex({ index: info.index, viewPosition: 0.3, animated: true }), 250); }}
            renderItem={({ item, index }) => <Row r={item} index={index} metric={metric} earned={metric === 'wealth' && tab !== 'all'} />} testID="leaderboard-list" />
        ) : null}
      </View>
      {b ? <MeBar board={b} onEdit={() => setPicker(true)} playedToday={playedToday} tab={tab} metric={metric} /> : null}
      {picker ? <EditSheet profile={profile} onClose={() => setPicker(false)} onSaved={onSaved} /> : null}
      {namePrompt && !picker ? <NamePromptModal onAddName={() => { setNamePrompt(false); setPicker(true); }} onLater={() => setNamePrompt(false)} /> : null}
    </ScreenShell>
  );
}

function HiddenCard({ onShow }: { onShow: () => void }) {
  return (
    <NeonCard testID="lb-hidden" color={C.glowA} pad={12} style={{ marginBottom: 10 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        <Body size={13} style={{ flex: 1, color: C.textDim, marginRight: 10 }}>{tx("You're hidden from the board. Other players can't see your name or scores.")}</Body>
        <NeonButton testID="btn-lb-show" size="sm" style={{ width: 118 }} variant="cyan" title={tx('Show me')} onPress={onShow} />
      </View>
    </NeonCard>
  );
}

function PlayerFace({ character, outfit = 0, name, size, me }: { character: string; outfit?: number; name: string; size: number; me?: boolean }) {
  const src = CHAR_OUTFITS[characterFor(character).id]?.[Math.max(0, Math.min(3, outfit | 0))];
  return (
    <View style={[{ width: size, height: size, borderRadius: Math.round(size * 0.28), overflow: 'hidden', backgroundColor: C.surface2, borderWidth: me ? 2 : 1, borderColor: me ? C.gold : hexA(C.glowA, 0.35), marginHorizontal: 10 }, me ? boxGlow(C.gold, 8, 0.7) : null]}
      accessibilityLabel={name}>
      {src ? <Image source={src} resizeMode="cover" style={{ width: '100%', height: '135%' }} /> : null}
    </View>
  );
}

function Rank({ rank }: { rank: number | null }) {
  const medal = rank === 1 ? '#FFC53D' : rank === 2 ? '#DDE3F5' : rank === 3 ? '#E8955A' : null;
  return (
    <View style={{ minWidth: 34, alignItems: 'center' }}>
      {medal ? <View style={[{ width: 26, height: 26, borderRadius: 13, borderWidth: 2, borderColor: medal, alignItems: 'center', justifyContent: 'center', backgroundColor: hexA(medal, 0.18) }, boxGlow(medal, 8, 0.7)]}><Text style={{ fontFamily: F.hud, fontSize: 11, color: '#fff' }}>{rank}</Text></View>
        : <Body heavy size={rank != null && rank > 999 ? 11 : 14} style={{ color: C.textDim }}>{rank != null ? rank.toLocaleString('en-US') : '–'}</Body>}
    </View>
  );
}

/** Wealth board value + the player's status (tier) under it. */
function WealthCell({ value, wealth, tier, gold, earned }: { value: number; wealth?: number; tier?: number; gold: boolean; earned?: boolean }) {
  const t = TIERS[Math.max(0, Math.min(TIERS.length - 1, tier ?? tierFor(wealth ?? value).index))];
  return (
    <View style={{ alignItems: 'flex-end' }}>
      <Text testID="lb-wealth" style={{ fontFamily: F.hud, fontSize: 12, color: gold ? C.gold : C.text }}>{earned ? '+' : ''}{formatShort(value)}</Text>
      <Text testID="lb-tier" style={{ fontFamily: F.bodyHeavy, fontSize: 10.5, color: t.color, marginTop: 1 }}>{t.name}</Text>
    </View>
  );
}

/** Gold YOU pill so the current player can spot their row, including auto Player###### names. */
function YouTag() {
  return (
    <View testID="lb-you-tag" style={[{ marginLeft: 6, borderRadius: 6, borderWidth: 1.5, borderColor: C.gold, backgroundColor: hexA(C.gold, 0.22), paddingHorizontal: 6, paddingVertical: 1 }, boxGlow(C.gold, 8, 0.85)]}>
      <Text style={[{ fontFamily: F.hud, fontSize: 10, letterSpacing: 1.1, color: C.gold, textTransform: 'uppercase' }, textGlow(C.gold, 6, 0.85)]}>{tx('You')}</Text>
    </View>
  );
}

function Row({ r, index, metric = 'points', earned }: { r: BoardRow; index: number; metric?: Metric; earned?: boolean }) {
  const localFortune = useStore((s) => s.game.fortune);
  const fortune = rowFortune(r, metric, localFortune);
  const top3 = r.rank <= 3;
  const mine = !!r.me;
  const inner = (
    <View testID={mine ? 'lb-me' : 'lb-row'}
      style={[{ flexDirection: 'row', alignItems: 'center', paddingVertical: 8, paddingHorizontal: 10, borderRadius: R.card, marginBottom: 8,
        backgroundColor: mine ? hexA(C.gold, 0.14) : C.card, borderWidth: mine ? 2 : 1, borderColor: mine ? C.gold : 'rgba(34,230,255,0.22)' }, mine ? boxGlow(C.gold, 14, 0.9) : null]}>
      <Rank rank={r.rank} />
      <PlayerFace character={r.character} outfit={r.outfit} name={r.name} size={36} me={mine} />
      <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', minWidth: 0 }}>
        <Text numberOfLines={1} style={{ flexShrink: 1, fontFamily: F.bodyHeavy, fontSize: 15, color: '#fff' }}>
          {r.name}<NameTag fortune={fortune} />
        </Text>
        {mine ? <YouTag /> : null}
      </View>
      {metric === 'wealth' ? <WealthCell value={r.points} wealth={r.wealth} tier={r.tier} gold={top3 || mine} earned={earned} />
        : <Text style={{ fontFamily: F.hud, fontSize: 12, color: top3 || mine ? C.gold : C.text }}>{lbScore(r.points)}</Text>}
    </View>
  );
  return <SlideUp delay={Math.min(index, 10) * 40}>{inner}</SlideUp>;
}

function MeBar({ board, onEdit, playedToday, tab, metric = 'points' }: { board: Board; onEdit: () => void; playedToday: boolean; tab: Period; metric?: Metric }) {
  const fortune = useStore((s) => s.game.fortune);
  const me = board.me; const p = board.profile;
  const local = useStore((s) => s.game.profile);
  const localOutfit = useStore((s) => outfitFor(s.game));
  const listedRow = board.top.find((r) => r.me);
  const name = listedRow?.name ?? p?.nickname ?? (local.nickname || 'You');
  const has = me?.points != null || (metric === 'wealth' && tab === 'all' && !!me?.listed);
  const line = !has && metric === 'wealth' ? (tab === 'all' ? tx('Your wealth is on its way to the board') : tx('Play any mode to earn wealth here'))
    : !has ? (tab === 'today' && playedToday ? tx('Your run is being sent…') : tab === 'today' ? tx("Play today's {run} to get ranked", { run: RUN() }) : tx('Play a {run} to get ranked', { run: RUN() }))
    : p?.hidden ? tx('Hidden from other players') : me?.listed ? tx('Rank {rank} of {count}', { rank: me!.rank?.toLocaleString('en-US') ?? '', count: board.count.toLocaleString('en-US') }) : tx('Not on the board');
  return (
    <NeonCard testID="lb-me-pinned" color={C.glowB} pad={8} style={{ marginTop: 8 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        <Rank rank={has && me?.listed ? me.rank : null} />
        <PlayerFace character={p?.character ?? characterFor(local.characterId).id} outfit={p?.outfit ?? localOutfit} name={name} size={36} me />
        <View style={{ flex: 1 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', minWidth: 0 }}>
            <Text testID="lb-me-name" numberOfLines={1} style={{ flexShrink: 1, fontFamily: F.bodyHeavy, fontSize: 14, color: '#fff' }}>{name}<NameTag fortune={listedRow ? rowFortune(listedRow, metric, fortune) : (metric === 'wealth' ? (me?.points ?? fortune) : fortune)} /></Text>
            <YouTag />
          </View>
          <Text testID="lb-me-status" numberOfLines={1} style={{ fontFamily: F.body, fontSize: 11, color: C.textDim }}>{line}</Text>
        </View>
        {has && metric === 'wealth' ? <View style={{ marginRight: 8 }}><WealthCell value={me!.points!} wealth={tab === 'all' ? me!.points! : fortune} gold earned={tab !== 'all'} /></View>
          : has ? <Text style={{ fontFamily: F.hud, fontSize: 12, color: C.gold, marginRight: 8 }}>{lbScore(me!.points!)}</Text> : null}
        <Pressable testID="btn-lb-edit" accessibilityRole="button" accessibilityLabel={tx('Leaderboard name and privacy')} onPress={() => { sfx('tap'); onEdit(); }} hitSlop={6}
          style={{ minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 22, borderWidth: 1.5, borderColor: hexA(C.glowA, 0.6), paddingHorizontal: 10 }}>
          <Text style={{ fontFamily: F.hud, fontSize: 11, color: C.glowA }}>{tx('EDIT')}</Text>
        </Pressable>
      </View>
    </NeonCard>
  );
}

/** Why the board isn't showing the profile name (null when it is). */
export function nameNotice(p: LbProfile | null, localName: string): string | null {
  const st = p?.name_status ?? 'ok';
  if (!p?.nickname || st === 'ok' || st === 'custom') return null;
  if (st === 'taken') return tx("“{name}” is taken. You're showing as {board} until you choose a different name.", { name: localName, board: p.nickname });
  if (st === 'rate_limited') return tx('Too many name changes today. Your board name updates tomorrow.');
  const why = st.replace('fallback_', '');
  const msg = (NICK_MESSAGES as any)[why] ?? tx('Your profile name can’t be shown on the board.');
  return `${msg} ${tx("You're showing as {board} until you choose a different name.", { board: p.nickname })}`;
}

function NameCard({ text, onPress }: { text: string; onPress: () => void }) {
  return (
    <NeonCard testID="lb-name-card" color={C.gold} pad={12} style={{ marginBottom: 10 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        <Body size={12.5} style={{ flex: 1, color: C.text, marginRight: 10 }}>{text}</Body>
        <NeonButton testID="btn-lb-choose" size="sm" style={{ width: 120 }} variant="gold" title={tx('Choose')} onPress={onPress} />
      </View>
    </NeonCard>
  );
}

export function EditSheet({ profile, onClose, onSaved }: { profile: LbProfile | null; onClose: () => void; onSaved: (p: LbProfile | null) => void }) {
  const local = useStore((s) => s.game.profile);
  const outfit = useStore((s) => outfitFor(s.game));
  const charId = characterFor(local.characterId).id;
  const taken = profile?.name_status === 'taken';
  const notice = nameNotice(profile, local.nickname);
  const [nick, setNick] = useState(local.nickname === 'You' ? '' : (local.nickname || ''));
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [sug, setSug] = useState<string | null>(profile?.suggestion ?? null);
  const [hidden, setHidden] = useState(!!profile?.hidden);
  const [optOut, setOpt] = useState(false);
  useEffect(() => { syncSnapshot().then((s) => setOpt(!!s.optOut)).catch(() => {}); }, []);
  const clean = cleanNickname(nick);
  const problem = nick.trim() ? nicknameProblem(nick) : 'short';
  const same = !!profile?.nickname && clean === profile.nickname && profile.name_status !== 'custom';
  const fail = (e: unknown) => {
    const c = e instanceof LbError ? e.code : 'server';
    setErr((NICK_MESSAGES as any)[c] ?? (c === 'offline' ? tx("You're offline. Try again when connected.") : tx('Something went wrong. Please try again.')));
  };
  const saveName = async () => {
    setBusy(true); setErr(null);
    try {
      const p = await lbApi.claimName(clean, charId, outfit);
      actions.selectCharacter(charId, clean); // one name everywhere: the profile now matches the board
      await resyncProfile();
      onSaved(p);
    } catch (e) {
      fail(e);
      if (e instanceof LbError && e.code === 'name_taken') { try { const r = await lbApi.checkName(clean); setSug(r.suggestion ?? null); } catch {} }
    } finally { setBusy(false); }
  };
  const run = async (f: () => Promise<LbProfile | null>) => { setBusy(true); setErr(null); try { onSaved(await f()); } catch (e) { fail(e); } finally { setBusy(false); } };
  return (
    <View testID="lb-edit" style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, backgroundColor: 'rgba(3,4,20,0.82)', justifyContent: 'center', paddingHorizontal: 16, zIndex: 50 }}>
      <NeonCard color={taken || notice ? C.gold : C.glowB} pad={16}>
        <Text style={[{ fontFamily: F.display, fontSize: 24, color: '#fff', textAlign: 'center' }, textGlow(C.glowB, 10, 0.8)]}>{taken ? tx('That name is taken') : tx('Your leaderboard name')}</Text>
        <Body testID="lb-edit-notice" size={12.5} style={{ color: notice ? C.gold : C.textDim, textAlign: 'center', marginTop: 4, marginBottom: 12 }}>
          {notice ?? tx('Your profile name and avatar are shown publicly on the board. Names are unique. Don’t use your real full name.')}
        </Body>
        <TextInput testID="input-lb-nickname" value={nick} onChangeText={(t) => { setNick(t.slice(0, NICK_MAX + 4)); setErr(null); }} maxLength={NICK_MAX + 4} autoCorrect={false} autoCapitalize="none"
          placeholder={tx('Choose a name')} placeholderTextColor="rgba(255,255,255,0.45)" accessibilityLabel={tx('Leaderboard and profile name')} returnKeyType="done"
          onSubmitEditing={() => { if (!problem && !busy && !same) saveName(); }}
          style={{ fontFamily: F.bodyHeavy, fontSize: 17, color: '#fff', backgroundColor: 'rgba(0,0,0,0.35)', borderRadius: 12, borderWidth: 1.5, borderColor: err || (problem && nick.trim()) ? C.lose : hexA(C.glowA, 0.6), paddingHorizontal: 14, paddingVertical: 10, minHeight: 44 }} />
        <Text testID="lb-nick-hint" style={{ fontFamily: F.body, fontSize: 11.5, color: err || (problem && nick.trim()) ? C.lose : C.textDim, marginTop: 6 }}>
          {err ?? (problem && nick.trim() ? NICK_MESSAGES[problem] : tx('Also changes your profile name. Letters and numbers, up to 16.'))}
        </Text>
        {sug && sug !== clean ? (
          <Pressable testID="btn-lb-suggestion" accessibilityRole="button" onPress={() => { setNick(sug); setErr(null); }} style={{ minHeight: 44, flexDirection: 'row', alignItems: 'center' }}>
            <Body size={13} style={{ color: C.textDim }}>{tx('Try')} </Body><Body heavy size={14} style={{ color: C.glowA }}>{sug}</Body><Body size={13} style={{ color: C.textDim }}> {tx('(available)')}</Body>
          </Pressable>
        ) : null}
        <NeonButton testID="btn-lb-save" style={{ marginTop: 10 }} size="md" title={busy ? tx('Saving…') : same ? tx('Saved') : tx('Save name')} disabled={!!problem || busy || same} onPress={saveName} />
        {profile?.nickname && !optOut ? (
          <View style={{ marginTop: 14, borderTopWidth: 1, borderTopColor: hexA(C.glowA, 0.25), paddingTop: 10 }}>
            <Pressable testID="toggle-lb-hidden" accessibilityRole="switch" accessibilityState={{ checked: hidden }} disabled={busy}
              onPress={() => { const v = !hidden; setHidden(v); run(() => lbApi.setHidden(v)); }}
              style={{ flexDirection: 'row', alignItems: 'center', minHeight: 44 }}>
              <Body size={14} style={{ flex: 1 }}>{tx('Hide me from the board')}</Body>
              <View style={{ width: 46, height: 26, borderRadius: 13, backgroundColor: hidden ? hexA(C.glowA, 0.35) : 'rgba(255,255,255,0.12)', borderWidth: 1.5, borderColor: hidden ? C.glowA : 'rgba(255,255,255,0.3)', justifyContent: 'center', paddingHorizontal: 2 }}>
                <View style={{ width: 19, height: 19, borderRadius: 10, backgroundColor: '#fff', alignSelf: hidden ? 'flex-end' : 'flex-start' }} />
              </View>
            </Pressable>
            {profile.name_status === 'custom' ? (
              <Pressable testID="btn-lb-use-profile" accessibilityRole="button" disabled={busy} onPress={() => run(async () => { const p = await lbApi.useProfile(true); await resyncProfile(); return p; })} style={{ minHeight: 44, justifyContent: 'center' }}>
                <Body size={14} style={{ color: C.glowA }}>{tx('Show my profile name again')}</Body>
              </Pressable>
            ) : (
              <Pressable testID="btn-lb-reset" accessibilityRole="button" disabled={busy} onPress={() => run(() => lbApi.useProfile(false))} style={{ minHeight: 44, justifyContent: 'center' }}>
                <Body size={14} style={{ color: C.lose }}>{tx('Remove my name (show an anonymous Player name)')}</Body>
              </Pressable>
            )}
            <Pressable testID="btn-lb-delete" accessibilityRole="button" disabled={busy} onPress={() => run(async () => { await lbApi.deleteMe(); await setOptOut(true); return null; })} style={{ minHeight: 44, justifyContent: 'center' }}>
              <Body size={13} style={{ color: C.textDim }}>{tx('Delete my leaderboard data and stop sending scores')}</Body>
            </Pressable>
          </View>
        ) : optOut ? (
          <Pressable testID="btn-lb-optin" accessibilityRole="button" disabled={busy} onPress={() => run(async () => { await setOptOut(false); return null; })} style={{ minHeight: 44, justifyContent: 'center', marginTop: 10 }}>
            <Body size={14} style={{ color: C.glowA }}>{tx('Put me back on the leaderboard')}</Body>
          </Pressable>
        ) : null}
        <Pressable testID="btn-lb-close" accessibilityRole="button" onPress={onClose} style={{ minHeight: 44, alignItems: 'center', justifyContent: 'center', marginTop: 4 }}>
          <Body heavy size={14} style={{ color: C.textDim }}>{tx('Close')}</Body>
        </Pressable>
      </NeonCard>
    </View>
  );
}
