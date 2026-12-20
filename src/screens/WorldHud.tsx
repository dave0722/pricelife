/**
 * PRICELIFE WORLD HUD pieces (t918u #3/#7, t926u, t928u-t932u; layout after David's reference: minimap top-left with a ring,
 * objective line, small top-centre buttons, clock + big cash top-right, joystick bottom-left, Use / Run / JUMP bottom-right).
 * Price Hunt guess + reveal, delivery job board, cash pop, wallet (transaction history) and the top-right menu.
 */
import { canvasDpr } from '../ui/iosWeb';
import React, { useEffect, useRef, useState } from 'react';
import { View, Text, Pressable, ScrollView, TextInput, Image, Platform } from 'react-native';
import { F } from '../ui/theme';
import { useFrame } from '../ui/frame';
import { hexA, boxGlow, textGlow } from '../ui/neon/kit';
import { formatMoney, formatShort } from '../game/format';
import { ITEM_IMG } from '../ui/itemImages';
import { drawMap, fmtDist, type MapState } from '../world/mapDraw';
import { RARITY, priceLabel, huntsIn, COLLECTION_NAMES, type HuntItem } from '../world/hunts';
import { JOB_TYPE, contractsAt, suitability, suitableNames, type Contract } from '../world/deliveries';
import { DISTRICT_BY_ID, type DistrictId } from '../world/districts';
import { SOURCE_LABEL, isClaimed, WORLD_DAY_POINTS, dayPoints, type Ledger, type Wallet } from '../world/economy';
import type { WorldVehicle } from '../world/vehicles';
import type { Reveal, CashPop } from './worldActivities';
import { nyDateKey } from '../game/time';
import { t as tx } from '../i18n';

const web = Platform.OS === 'web';
export const HC = { cyan: '#22E6FF', mag: '#FF3FD0', gold: '#FFD23F', purple: '#B07BFF', green: '#4CD07D', red: '#FF3B5C', navy: 'rgba(10,14,30,0.82)' };
export const money = (v: number) => (v >= 1_000_000 ? formatShort(v) : formatMoney(v, { cents: false }));
const priceFmt = (v: number) => (v >= 1000 ? formatMoney(Math.round(v), { cents: false }) : formatMoney(v, { cents: v % 1 !== 0 }));

/** circular minimap: the canvas is redrawn by `paint()`, which the screen calls from the scene's own frame hook */
export function Minimap({ painter, distance, condition, northUp, onPress, size = 128 }: { painter: React.MutableRefObject<((st: MapState) => void) | null>; distance: string | null; condition: number; northUp: boolean; onPress: () => void; size?: number }) {
  const cv = useRef<HTMLCanvasElement | null>(null);
  useEffect(() => { painter.current = (st) => { const c = cv.current; if (!c) return; const dp = canvasDpr(2); const S = size; if (c.width !== Math.round(S * dp)) { c.width = c.height = Math.round(S * dp); }
      const g = c.getContext('2d'); if (!g) return; g.setTransform(dp, 0, 0, dp, 0, 0); g.save(); g.beginPath(); g.arc(S / 2, S / 2, S / 2, 0, 7); g.clip();
      drawMap(g, { cx: st.player.x, cz: st.player.z, s: 0.62, rot: northUp ? 0 : st.player.heading, W: S, H: S }, st, true); g.restore();
      // north marker on the ring
      const a = northUp ? 0 : st.player.heading; const nx = S / 2 - Math.sin(-a) * (S / 2 - 11) * -1, ny = S / 2 - Math.cos(a) * (S / 2 - 11);
      g.beginPath(); g.arc(nx, ny, 8, 0, 7); g.fillStyle = 'rgba(10,14,30,0.95)'; g.fill(); g.font = '800 10px system-ui, sans-serif'; g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('N', nx, ny + 0.5); };
    return () => { painter.current = null; }; }, [northUp, size]);
  return <Pressable testID="world-minimap" accessibilityRole="button" accessibilityLabel={tx('Open map')} onPress={onPress} style={{ width: size, alignItems: 'center' }}>
    <View style={[{ width: size, height: size, borderRadius: size / 2, borderWidth: 3, borderColor: HC.red, overflow: 'hidden', backgroundColor: '#0a1322' }, boxGlow(HC.red, 10, 0.6)]}>
      {web ? React.createElement('canvas', { ref: cv, 'data-testid': 'world-minimap-canvas', style: { width: '100%', height: '100%', display: 'block' } }) : null}
    </View>
    {distance ? <View style={{ position: 'absolute', top: size - 22, paddingHorizontal: 9, paddingVertical: 2, borderRadius: 10, backgroundColor: HC.gold }}><Text testID="world-minimap-dist" style={{ fontFamily: F.black, fontSize: 11.5, color: '#1a1030' }}>{distance}</Text></View> : null}
    <View accessibilityLabel={tx('Vehicle condition')} style={{ width: size * 0.84, height: 6, borderRadius: 3, backgroundColor: 'rgba(255,255,255,0.18)', marginTop: 8, overflow: 'hidden' }}>
      <View testID="world-condition-bar" style={{ width: `${Math.max(4, condition)}%`, height: '100%', backgroundColor: condition > 60 ? HC.green : condition > 30 ? HC.gold : HC.red }} />
    </View>
  </Pressable>;
}

export function SmallBtn({ glyph, label, onPress, testID, active }: { glyph: string; label: string; onPress: () => void; testID: string; active?: boolean }) {
  const tablet = useFrame().tablet; // iPad: 44pt+ tap targets
  const w = tablet ? 48 : 40, h = tablet ? 46 : 36;
  return <Pressable testID={testID} accessibilityRole="button" accessibilityLabel={label} onPress={onPress} hitSlop={tablet ? 6 : 4}
    style={({ pressed }) => ({ width: w, height: h, borderRadius: 10, backgroundColor: pressed || active ? 'rgba(60,70,110,0.9)' : HC.navy, borderWidth: 1, borderColor: 'rgba(255,255,255,0.14)', alignItems: 'center', justifyContent: 'center' })}>
    <Text style={{ fontSize: tablet ? 17 : 15, color: '#fff' }}>{glyph}</Text></Pressable>;
}

/** round action button (bottom-right cluster) */
export function RoundBtn({ glyph, label, onPress, onDown, onUp, testID, size = 66, color = '#fff', glow, wide }: { glyph: string; label: string; onPress?: () => void; onDown?: () => void; onUp?: () => void; testID: string; size?: number; color?: string; glow?: string; wide?: number }) {
  return <Pressable testID={testID} accessibilityRole="button" accessibilityLabel={label} onPress={onPress} onPressIn={onDown} onPressOut={onUp}
    style={({ pressed }) => [{ width: wide ?? size, height: size, borderRadius: size / 2, paddingHorizontal: 4, borderWidth: 2, borderColor: glow ?? 'rgba(255,255,255,0.85)', backgroundColor: pressed ? 'rgba(255,255,255,0.22)' : 'rgba(10,14,30,0.45)', alignItems: 'center', justifyContent: 'center' }, glow ? boxGlow(glow, 12, 0.6) : null, web ? ({ userSelect: 'none', touchAction: 'none' } as any) : null]}>
    <Text style={{ fontSize: size * 0.3, color }}>{glyph}</Text>
    <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7} style={{ fontFamily: F.black, fontSize: Math.max(9.5, size * 0.15), color: '#fff', marginTop: 1 }}>{label}</Text></Pressable>;
}

export function CashPopView({ pop }: { pop: CashPop | null }) {
  if (!pop) return null;
  const anim = web ? ({ animationKeyframes: [{ '0%': { transform: [{ translateY: 30 }, { scale: 0.6 }], opacity: 0 }, '15%': { transform: [{ translateY: 0 }, { scale: 1.12 }], opacity: 1 }, '30%': { transform: [{ scale: 1 }] }, '85%': { opacity: 1 }, '100%': { transform: [{ translateY: -40 }], opacity: 0 } }], animationDuration: '2500ms', animationFillMode: 'both' } as any) : null;
  return <View pointerEvents="none" style={{ position: 'absolute', top: '30%', left: 0, right: 0, alignItems: 'center', zIndex: 60 }}>
    <View key={pop.id} testID="world-cash-pop" style={[{ alignItems: 'center' }, anim]}>
      <Text style={[{ fontFamily: F.black, fontSize: 38, color: HC.gold }, textGlow(HC.gold, 14)]}>+{money(pop.amount)}</Text>
      <Text style={{ fontFamily: F.black, fontSize: 13, color: '#fff' }}>{tx(pop.label)}</Text>
      <Text style={{ fontSize: 26, marginTop: 2 }}>💵 💵 💵</Text>
    </View></View>;
}

const Card = ({ children, color = HC.purple, testID, style }: { children: React.ReactNode; color?: string; testID?: string; style?: any }) =>
  <View testID={testID} style={[{ borderRadius: 18, borderWidth: 1.5, borderColor: hexA(color, 0.85), backgroundColor: 'rgba(10,8,28,0.95)', padding: 14 }, boxGlow(color, 12, 0.45), style]}>{children}</View>;
const Btn2 = ({ title, onPress, color = HC.mag, testID, disabled }: { title: string; onPress: () => void; color?: string; testID?: string; disabled?: boolean }) =>
  <Pressable testID={testID} disabled={disabled} accessibilityRole="button" onPress={onPress} style={({ pressed }) => ({ paddingVertical: 11, paddingHorizontal: 14, borderRadius: 14, backgroundColor: hexA(color, pressed ? 0.6 : 0.3), borderWidth: 1.5, borderColor: color, alignItems: 'center', opacity: disabled ? 0.45 : 1 })}>
    <Text style={{ fontFamily: F.black, fontSize: 14, color: '#fff' }}>{title}</Text></Pressable>;

/** Price Hunt: inspect the item, type a price, reveal */
export function HuntSheet({ hunt, reveal, ledger, onGuess, onClose, top }: { hunt: HuntItem; reveal: Reveal | null; ledger: Ledger; onGuess: (g: number) => void; onClose: () => void; top: number }) {
  const [txt, setTxt] = useState(''); const r = RARITY[hunt.rarity]; const v = Number(txt.replace(/[^0-9.]/g, ''));
  const all = huntsIn(hunt.district); const img = ITEM_IMG[hunt.image];
  const rv = reveal && reveal.hunt.id === hunt.id ? reveal : null;
  return <View style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, backgroundColor: 'rgba(4,3,14,0.74)', paddingTop: top + 40, paddingHorizontal: 14, zIndex: 40 }}>
    <Card color={r.color} testID="world-hunt-sheet">
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        <Text style={[{ fontFamily: F.black, fontSize: 12, letterSpacing: 2, color: r.color }, textGlow(r.color, 6)]}>🔍 {tx('PRICE HUNT')} · {tx(r.label).toUpperCase()}</Text>
        <Pressable testID="world-hunt-close" onPress={onClose} hitSlop={10}><Text style={{ color: '#fff', fontSize: 20 }}>✕</Text></Pressable></View>
      <View style={{ alignItems: 'center', marginVertical: 8 }}>
        <View style={[{ width: 132, height: 132, borderRadius: 24, borderWidth: 2, borderColor: r.color, backgroundColor: hexA(r.color, 0.12), alignItems: 'center', justifyContent: 'center' }, boxGlow(r.color, 10 + 10 * r.glow, 0.6)]}>
          {img ? <Image source={img} style={{ width: 112, height: 112 }} resizeMode="contain" /> : <Text style={{ fontSize: 60 }}>📦</Text>}</View>
        <Text testID="world-hunt-name" style={{ fontFamily: F.black, fontSize: 22, color: '#fff', marginTop: 8, textAlign: 'center' }}>{hunt.name}</Text>
        <Text style={{ fontFamily: F.body, fontSize: 11.5, color: '#CFC4F2' }}>{DISTRICT_BY_ID[hunt.district].name} {tx('collection')} · {all.filter((h) => isClaimed(ledger, 'price_hunt', h.id)).length}/{all.length}</Text>
      </View>
      {!rv ? <>
        <Text style={{ fontFamily: F.body, fontSize: 12.5, color: '#E6DCFF', textAlign: 'center' }}>{tx('What does it cost? Within 1% = Legendary pay.')}</Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 10, borderRadius: 14, borderWidth: 1.5, borderColor: HC.cyan, paddingHorizontal: 12 }}>
          <Text style={{ fontFamily: F.black, fontSize: 24, color: HC.gold }}>$</Text>
          <TextInput testID="world-hunt-input" value={txt} onChangeText={setTxt} keyboardType="decimal-pad" placeholder="0" placeholderTextColor="#776c9c" autoFocus
            style={{ flex: 1, fontFamily: F.black, fontSize: 26, color: '#fff', paddingVertical: 10, paddingHorizontal: 6, ...(web ? { outlineStyle: 'none' } as any : {}) }} onSubmitEditing={() => { if (v > 0) onGuess(v); }} />
        </View>
        <View style={{ marginTop: 12 }}><Btn2 testID="world-hunt-submit" title={tx('LOCK IN GUESS')} color={HC.gold} disabled={!(v > 0)} onPress={() => onGuess(v)} /></View>
      </> : <RevealView rv={rv} onClose={onClose} />}
    </Card></View>;
}
function RevealView({ rv, onClose }: { rv: Reveal; onClose: () => void }) {
  const [k, setK] = useState(0); useEffect(() => { let raf = 0; const t0 = performance.now(); const f = () => { const p = Math.min(1, (performance.now() - t0) / 1100); setK(1 - Math.pow(1 - p, 3)); if (p < 1) raf = requestAnimationFrame(f); }; raf = requestAnimationFrame(f); return () => cancelAnimationFrame(raf); }, [rv.hunt.id]);
  const shown = rv.hunt.price * k; const pctTxt = rv.pct < 0.05 ? '0%' : rv.pct < 10 ? `${rv.pct.toFixed(1)}%` : `${Math.round(rv.pct)}%`;
  return <View testID="world-hunt-reveal">
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 4 }}>
      <View><Text style={{ fontFamily: F.body, fontSize: 11, color: '#CFC4F2' }}>{tx('Your guess')}</Text><Text testID="world-hunt-guess" style={{ fontFamily: F.black, fontSize: 20, color: '#fff' }}>{priceFmt(rv.guess)}</Text></View>
      <View style={{ alignItems: 'flex-end' }}><Text style={{ fontFamily: F.body, fontSize: 11, color: '#CFC4F2' }}>{tx('Actual price')}</Text><Text testID="world-hunt-actual" style={[{ fontFamily: F.black, fontSize: 24, color: HC.gold }, textGlow(HC.gold, 8)]}>{priceFmt(k >= 1 ? rv.hunt.price : shown)}</Text></View>
    </View>
    <Text style={{ fontFamily: F.body, fontSize: 10, color: '#9f94c8', textAlign: 'right' }}>{tx(priceLabel(rv.hunt))} · {rv.hunt.basis}</Text>
    {k >= 1 ? <View style={{ alignItems: 'center', marginTop: 10 }}>
      <Text testID="world-hunt-pct" style={{ fontFamily: F.black, fontSize: 15, color: '#fff' }}>{pctTxt} {tx('off')}</Text>
      <Text testID="world-hunt-tier" style={[{ fontFamily: F.black, fontSize: 26, color: rv.tier.color, letterSpacing: 1 }, textGlow(rv.tier.color, 12)]}>{tx(rv.tier.label)}</Text>
      <Text testID="world-hunt-cash" style={{ fontFamily: F.black, fontSize: 20, color: rv.earned > 0 ? HC.green : '#a89fc8', marginTop: 2 }}>{rv.status === 'paid' ? `+${money(rv.earned)}` : rv.status === 'duplicate' ? tx('Already collected: no second payout') : tx('Daily World earnings limit reached')}</Text>
      {rv.collectionEarned > 0 ? <Text style={[{ fontFamily: F.black, fontSize: 14, color: HC.gold, marginTop: 2 }, textGlow(HC.gold, 6)]}>{tx('COLLECTION COMPLETE')} +{money(rv.collectionEarned)}</Text> : null}
      <Text testID="world-hunt-collection" style={{ fontFamily: F.body, fontSize: 12, color: '#E6DCFF', marginTop: 4 }}>{DISTRICT_BY_ID[rv.hunt.district].name} {tx('collection')}: {rv.found}/{rv.total}</Text>
      <View style={{ flexDirection: 'row', gap: 4, marginTop: 6 }}>{Array.from({ length: rv.total }, (_, i) => <View key={i} style={{ width: 18, height: 6, borderRadius: 3, backgroundColor: i < rv.found ? HC.gold : 'rgba(255,255,255,0.18)' }} />)}</View>
      <View style={{ marginTop: 12, alignSelf: 'stretch' }}><Btn2 testID="world-hunt-done" title={tx('CONTINUE')} color={HC.cyan} onPress={onClose} /></View>
    </View> : null}
  </View>;
}

/** job board: the district's contracts */
export function JobBoard({ district, vehicle, owned, ledger, active, onAccept, onClose, top }: { district: DistrictId; vehicle: WorldVehicle; owned: WorldVehicle[]; ledger: Ledger; active: string | null; onAccept: (c: Contract) => void; onClose: () => void; top: number }) {
  const day = nyDateKey(Date.now());
  return <View style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, backgroundColor: 'rgba(4,3,14,0.74)', paddingTop: top + 30, paddingHorizontal: 12, paddingBottom: 24, zIndex: 40 }}>
    <Card color={HC.gold} testID="world-job-board" style={{ flex: 1 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        <View><Text style={[{ fontFamily: F.black, fontSize: 18, color: HC.gold }, textGlow(HC.gold, 6)]}>📋 {tx('DELIVERY JOBS')}</Text><Text style={{ fontFamily: F.body, fontSize: 11, color: '#CFC4F2' }}>{DISTRICT_BY_ID[district].name} · {tx('new contracts every day')}</Text></View>
        <Pressable testID="world-board-close" onPress={onClose} hitSlop={10}><Text style={{ color: '#fff', fontSize: 20 }}>✕</Text></Pressable></View>
      <ScrollView style={{ marginTop: 8 }}>{contractsAt(district).map((c) => { const jt = JOB_TYPE[c.type]; const done = isClaimed(ledger, 'delivery', `${c.id}:${day}`); const s = suitability(c, vehicle); const names = suitableNames(c, owned);
        return <View key={c.id} testID={`world-job-${c.id}`} style={{ borderRadius: 14, borderWidth: 1, borderColor: hexA(jt.color, 0.7), backgroundColor: hexA(jt.color, 0.08), padding: 10, marginBottom: 10, opacity: done ? 0.55 : 1 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}><Text style={{ fontFamily: F.black, fontSize: 15, color: '#fff', flex: 1 }}>{jt.icon} {c.title}</Text><Text style={{ fontFamily: F.black, fontSize: 11, color: jt.color }}>{tx(jt.label).toUpperCase()}</Text></View>
          {c.crossDistrict && c.destDistrict ? (
            <View style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 6, marginTop: 4 }}>
              <View style={{ paddingHorizontal: 7, paddingVertical: 2, borderRadius: 8, backgroundColor: 'rgba(34,230,255,0.18)', borderWidth: 1, borderColor: HC.cyan, maxWidth: '100%' }}>
                <Text style={{ fontFamily: F.hud, fontSize: 9.5, color: HC.cyan, flexShrink: 1 }}>🌐 {DISTRICT_BY_ID[c.district].name} → {DISTRICT_BY_ID[c.destDistrict].name}</Text>
              </View>
              <View style={{ paddingHorizontal: 6, paddingVertical: 2, borderRadius: 8, backgroundColor: 'rgba(176,123,255,0.2)', borderWidth: 1, borderColor: '#B07BFF' }}>
                <Text style={{ fontFamily: F.hud, fontSize: 9.5, color: '#E6DCFF' }}>CROSS-DISTRICT</Text>
              </View>
              <View style={{ paddingHorizontal: 7, paddingVertical: 2, borderRadius: 8, backgroundColor: c.difficultyLabel === 'EXPERT' ? 'rgba(255,59,122,0.24)' : 'rgba(255,210,63,0.22)', borderWidth: 1, borderColor: c.difficultyLabel === 'EXPERT' ? HC.red : HC.gold }}>
                <Text style={{ fontFamily: F.black, fontSize: 10, color: c.difficultyLabel === 'EXPERT' ? HC.red : HC.gold }}>{c.difficultyLabel ?? 'HARD'}</Text>
              </View>
            </View>
          ) : null}
          <Text style={{ fontFamily: F.body, fontSize: 12, color: '#E6DCFF', marginTop: 3 }}>{tx('Cargo')}: {c.cargo} · {tx('value')} {priceFmt(c.cargoValue)} <Text style={{ color: '#9f94c8' }}>({tx('approx.')})</Text>{c.large ? ` · ${tx('large')}` : ''}</Text>
          <Text style={{ fontFamily: F.body, fontSize: 12, color: '#E6DCFF' }}>{tx('Pickup')}: {c.pickup.street} → {c.stops.length > 1 ? tx('{n} stops', { n: c.stops.length }) : c.stops[0].street} · {fmtDist(c.distance)}</Text>
          <Text style={{ fontFamily: F.body, fontSize: 12, color: '#E6DCFF' }}>{tx('Difficulty')}: {'★'.repeat(c.difficulty)}{'☆'.repeat(5 - c.difficulty)}{c.timeLimit ? ` · ⏱ ${c.timeLimit}s` : ''} · {tx('Pays about')} {c.points} {tx('pts')}{c.crossDistrict ? ' (Cross-District Bonus)' : ''}</Text>
          <Text style={{ fontFamily: F.body, fontSize: 11, color: '#CFC4F2', marginTop: 2 }}>{tx(jt.how)}</Text>
          <Text style={{ fontFamily: F.body, fontSize: 11, color: s.ok ? HC.green : HC.red, marginTop: 2 }}>{s.ok ? `✓ ${tx('Your {v} works', { v: vehicle.name })}${s.bonus ? ` (+${Math.round(s.bonus * 100)}%)` : ''}` : `✗ ${tx(s.reason ?? '')}`}{!s.ok && names.length ? ` ${tx('You own')}: ${names.slice(0, 3).join(', ')}` : ''}</Text>
          <View style={{ marginTop: 8 }}>{done ? <Text style={{ fontFamily: F.black, color: HC.green, textAlign: 'center' }}>✓ {tx('Delivered today')}</Text>
            : active === c.id ? <Text style={{ fontFamily: F.black, color: HC.gold, textAlign: 'center' }}>{tx('In progress')}</Text>
            : <Btn2 testID={`world-job-accept-${c.id}`} title={tx('ACCEPT JOB')} color={jt.color} disabled={!!active} onPress={() => onAccept(c)} />}</View>
        </View>; })}</ScrollView>
    </Card></View>;
}

/** wallet: cash / lifetime / net worth / today, plus the transaction + mission history */
export function WalletSheet({ wallet, ledger, nwSource, onClose, top }: { wallet: Wallet; ledger: Ledger; nwSource: string; onClose: () => void; top: number }) {
  const row = (k: string, v: string, c = '#fff') => <View key={k} style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 5 }}><Text style={{ fontFamily: F.body, fontSize: 13, color: '#CFC4F2' }}>{k}</Text><Text style={{ fontFamily: F.black, fontSize: 14, color: c }}>{v}</Text></View>;
  const today = nyDateKey(Date.now());
  return <View style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, backgroundColor: 'rgba(4,3,14,0.74)', paddingTop: top + 30, paddingHorizontal: 12, paddingBottom: 24, zIndex: 40 }}>
    <Card color={HC.green} testID="world-wallet" style={{ flex: 1 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}><Text style={[{ fontFamily: F.black, fontSize: 18, color: HC.green }, textGlow(HC.green, 6)]}>💰 {tx('WALLET')}</Text>
        <Pressable testID="world-wallet-close" onPress={onClose} hitSlop={10}><Text style={{ color: '#fff', fontSize: 20 }}>✕</Text></Pressable></View>
      {row(tx('Cash (spendable)'), money(wallet.cash), HC.gold)}{row(tx('Assets (garage upgrades)'), money(wallet.assets))}{row(tx('Net worth'), money(wallet.netWorth), HC.green)}
      {row(tx('Earned today (World)'), money(wallet.today))}{row(tx('Price Hunts, lifetime'), money(wallet.hunts))}{row(tx('Deliveries, lifetime'), money(wallet.deliveries))}{row(tx('Collection bonuses'), money(wallet.collections))}
      {row(tx('World lifetime earnings'), money(wallet.worldLifetime))}{row(tx('Spent (repairs)'), money(wallet.worldSpent))}{row(tx('Missions completed'), String(wallet.missions))}
      {row(tx('World points today'), `${dayPoints(ledger, today)} / ${WORLD_DAY_POINTS}`)}
      <Text style={{ fontFamily: F.body, fontSize: 10, color: '#9f94c8', marginTop: 4 }}>{nwSource}</Text>
      <Text style={{ fontFamily: F.black, fontSize: 13, color: '#fff', marginTop: 10 }}>{tx('History')}</Text>
      <ScrollView style={{ marginTop: 4 }}>{ledger.tx.length ? ledger.tx.map((t) => <View key={t.id} style={{ flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 5, borderBottomWidth: 1, borderBottomColor: 'rgba(255,255,255,0.07)' }}>
        <View style={{ flex: 1 }}><Text style={{ fontFamily: F.body, fontSize: 12, color: '#fff' }} numberOfLines={1}>{t.label}</Text><Text style={{ fontFamily: F.body, fontSize: 10, color: '#9f94c8' }}>{tx(SOURCE_LABEL[t.source])} · {new Date(t.at).toLocaleString()}</Text></View>
        <Text style={{ fontFamily: F.black, fontSize: 13, color: t.amount >= 0 ? HC.green : HC.red }}>{t.amount >= 0 ? '+' : '−'}{money(Math.abs(t.amount))}</Text></View>)
        : <Text style={{ fontFamily: F.body, color: '#CFC4F2', fontSize: 12 }}>{tx('Nothing yet: find a Price Hunt (light beams) or take a delivery job.')}</Text>}</ScrollView>
    </Card></View>;
}

/** top-right dropdown menu */
export function Menu({ items, onClose, top }: { items: { id: string; label: string; glyph: string; onPress: () => void; value?: string }[]; onClose: () => void; top: number }) {
  const tablet = useFrame().tablet;
  const menuW = tablet ? 280 : 220;
  return <Pressable style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, zIndex: 45 }} onPress={onClose}>
    <View testID="world-menu" style={[{ position: 'absolute', right: 10, top: top + 96, width: menuW, borderRadius: 16, backgroundColor: 'rgba(10,12,28,0.97)', borderWidth: 1.5, borderColor: hexA(HC.cyan, 0.8), paddingVertical: 6 }, boxGlow(HC.cyan, 10, 0.4)]}>
      {items.map((m) => <Pressable key={m.id} testID={`world-menu-${m.id}`} onPress={() => { m.onPress(); }} style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 14, paddingVertical: tablet ? 14 : 11, minHeight: tablet ? 48 : undefined, backgroundColor: pressed ? 'rgba(255,255,255,0.08)' : 'transparent' })}>
        <Text style={{ fontSize: 16, width: 28 }}>{m.glyph}</Text><Text style={{ fontFamily: F.black, fontSize: 14, color: '#fff', flex: 1 }}>{m.label}</Text>{m.value ? <Text style={{ fontFamily: F.body, fontSize: 12, color: HC.cyan }}>{m.value}</Text> : null}</Pressable>)}
    </View></Pressable>;
}
export { COLLECTION_NAMES };

/** t937u: the pause menu (top ⏸): resume, home, every game mode, garage, settings. The World sim is frozen while it is open. */
export function PauseMenu({ items, onResume, top }: { items: { id: string; label: string; sub?: string; glyph: string; color: string; onPress: () => void }[]; onResume: () => void; top: number }) {
  return <View testID="world-pause" style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, backgroundColor: 'rgba(4,3,14,0.82)', zIndex: 70, paddingTop: top + 16, paddingHorizontal: 18 }}>
    <Text style={[{ fontFamily: F.black, fontSize: 30, color: '#fff', textAlign: 'center', letterSpacing: 3 }, textGlow(HC.mag, 14)]}>{tx('PAUSED')}</Text>
    <Text style={{ fontFamily: F.body, fontSize: 12, color: '#CFC4F2', textAlign: 'center', marginBottom: 10 }}>{tx('Your car and progress are saved. Pick up where you left off any time.')}</Text>
    <Pressable testID="world-pause-resume" onPress={onResume} style={({ pressed }) => [{ paddingVertical: 14, borderRadius: 18, borderWidth: 2, borderColor: HC.green, backgroundColor: hexA(HC.green, pressed ? 0.5 : 0.25), alignItems: 'center', marginBottom: 10 }, boxGlow(HC.green, 14, 0.6)]}>
      <Text style={[{ fontFamily: F.black, fontSize: 20, color: '#fff' }, textGlow(HC.green, 8)]}>▶  {tx('RESUME')}</Text></Pressable>
    <ScrollView contentContainerStyle={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10, paddingBottom: 30 }}>
      {items.map((m) => <Pressable key={m.id} testID={`world-pause-${m.id}`} onPress={m.onPress} style={({ pressed }) => [{ width: '48%', flexGrow: 1, minHeight: 74, padding: 10, borderRadius: 16, borderWidth: 1.5, borderColor: hexA(m.color, 0.9), backgroundColor: hexA(m.color, pressed ? 0.35 : 0.12), justifyContent: 'center' }, boxGlow(m.color, 8, 0.35)]}>
        <Text style={{ fontSize: 20 }}>{m.glyph}</Text>
        <Text numberOfLines={1} style={{ fontFamily: F.black, fontSize: 14, color: '#fff', marginTop: 2 }}>{m.label}</Text>
        {m.sub ? <Text numberOfLines={1} style={{ fontFamily: F.body, fontSize: 10.5, color: '#CFC4F2' }}>{m.sub}</Text> : null}</Pressable>)}
    </ScrollView></View>;
}
