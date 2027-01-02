/**
 * PRICELIFE WORLD (David, Dec 3 2026 t905u), first playable milestone: drive the Starter Neighborhood, see Suburban
 * Heights behind its security gate (and Downtown's skyline beyond), read your net worth vs. the gate's requirement, and
 * unlock it for good once you are rich enough (server-validated: src/world/server.ts). 12 World vehicles, 2 per district.
 * Preview-only entry (Mini Games > PriceLife World) until David approves it for pricelife.app.
 * HUD (t928u-t932u): minimap top-left, objective, small top-centre buttons + menu, clock / cash / wealth stars top-right,
 * joystick bottom-left, Use (contextual pop-up) / Run / JUMP bottom-right. Activities (t926u): worldActivities.ts.
 * iPad (t1014u): the 3D view fills the window; HUD, controls, wallet and other sheets sit in a centred column like Road.
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { View, Text, Pressable, Platform, ScrollView, StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useStore, go, back, toast, actions } from '../store/game';
import { WORLD_MONEY_LIVE } from '../world/economy';
import { formatMoney, formatShort } from '../game/format';
import { C, F } from '../ui/theme';
import { useFrame } from '../ui/frame';
import { hexA, boxGlow, textGlow, Sky } from '../ui/neon/kit';
import { sfx, haptic } from '../ui/feedback';
import { IS_PREVIEW, UNLOCK_ALL, UNLOCK_ALL_NET_WORTH, setPreviewUnlockAll } from '../config/preview';
import { DISTRICTS, DISTRICT_BY_ID, gateInfo, wealthRank, nextDistrict, canClaim, netWorthOf, type NetWorth } from '../world/districts';
import { MOUNTAIN_DISCOVERIES, MOUNTAIN_ACTIVITIES, MOUNTAIN_COLLECTIBLES, MOUNTAIN_SUMMIT, inMountainRegion, mountainZoneName, loadMountainSet, saveMountainSet, type MountainActivity } from '../world/mountainData';
import { WORLD_VEHICLE_BY_ID, DEFAULT_WORLD_VEHICLE, vehicleUnlocked, statBars, tierTable, vehiclesFor, WORLD_VEHICLES as ALL_WV } from '../world/vehicles';
import { isExtra, extraPrice, loadOwnedExtras, saveOwnedExtra } from '../world/vehicleExtras';
import { WorldMap } from './WorldMap';
import { Minimap, SmallBtn, RoundBtn, CashPopView, HuntSheet, JobBoard, WalletSheet, Menu, PauseMenu, HC } from './WorldHud';
import { useWorldActivities } from './worldActivities';
import { useWorldRace } from './worldRace';
import { useWorldRunner } from '../runner/useWorldRunner';
import { STATIONS, AIRPORT_GATE, MILITARY_GATE, MILITARY_CARD_SPOT, inAirport, curveNameAt } from '../world/layout';
import { MILITARY_MISSIONS, MILITARY_COMMAND_SPOT, type MilitaryMission } from '../world/militaryAccess';
import { POLICE_MISSIONS, type PoliceMission } from '../world/policeSystem';
import { loadGarageSlots, saveGarageSlot, clearGarageSlot, type GarageSlotEntry } from '../world/garageStorage';
import type { ShowroomCar } from '../world/exoticDealership';
import { FOUNTAIN } from '../world/fountainSpec';
import { loadGraphicsSettings, saveGraphicsSettings, GFX_PRESETS, GFX_PROFILE_SPECS, presetToWorldQuality, resolveGfxTier, type GraphicsSettings, type GfxPreset, type TextureQuality } from '../world/graphicsSettings';
import { DEALERS, SPAWN, GARAGE_APRON, SUMMIT, BRIDGE_POI, TUNNEL_POI, PARK, RUNWAY_POI, MARINA, districtAt } from '../world/layout';
import { route as roadRoute } from '../world/route';
import { fmtDist, type MapState, type Poi } from '../world/mapDraw';
import { HUNTS, RARITY } from '../world/hunts';
import { BOARD_SPOT } from '../world/spots';
import { repairCost, wealthRepairCost, componentLevels, componentCost, componentMinutes, groupCost, REPAIR_GROUPS, type RepairKind } from '../world/damage';
import { WORLD_VEHICLES } from '../world/vehicles';
import { loadWorld, claimDistrict, claimPlace, localPrefs, saveLocalPrefs, WORLD_SERVER_READY } from '../world/server';
import { normalizeWorldQuality, type WorldScene, type WorldHud, type WorldQuality, type TimeOfDay, type CamMode } from '../world/scene';
import { PAINT_SWATCHES, FINISH_SWATCHES, RIM_SWATCHES, UNDERGLOW_SWATCHES, loadVehicleCustom, saveVehicleCustom, type VehicleCustom } from '../world/customization';
import { roadConfigFor } from '../road/quality';
import { detectProfile } from '../world/netProfile';
import { t as tx } from '../i18n';

const web = Platform.OS === 'web';
const CYAN = '#22E6FF', MAG = '#FF3FD0', GOLD = '#FFD23F', PURPLE = '#B07BFF', GREEN = '#4CD07D';
const money = (v: number) => (v >= 1_000_000 ? formatShort(v) : formatMoney(v, { cents: false }));

function Glass({ children, color = PURPLE, style, testID }: { children: React.ReactNode; color?: string; style?: any; testID?: string }) {
  return <View testID={testID} style={[{ borderRadius: 16, borderWidth: 1.5, borderColor: hexA(color, 0.85), backgroundColor: 'rgba(12,6,34,0.84)', overflow: 'hidden' }, boxGlow(color, 12, 0.5), style]}>{children}</View>;
}
function Btn({ title, onPress, color = MAG, testID, small, disabled }: { title: string; onPress: () => void; color?: string; testID?: string; small?: boolean; disabled?: boolean }) {
  return <Pressable testID={testID} accessibilityRole="button" disabled={disabled} onPress={onPress} style={({ pressed }) => [{ paddingHorizontal: small ? 12 : 18, paddingVertical: small ? 7 : 12, borderRadius: 999, borderWidth: 1.5, borderColor: color, backgroundColor: hexA(color, pressed ? 0.45 : 0.22), opacity: disabled ? 0.45 : 1, alignItems: 'center' }, boxGlow(color, 8, 0.45)]}>
    <Text style={[{ fontFamily: F.black, fontSize: small ? 12 : 15, color: '#fff', letterSpacing: 0.6 }, textGlow(color, 6)]}>{title}</Text></Pressable>;
}
/** hold-to-drive pad (touch); writes straight into the scene's input object, no React state per touch */
function Pad({ label, onDown, onUp, testID, color = CYAN, w = 64 }: { label: string; onDown: () => void; onUp: () => void; testID: string; color?: string; w?: number }) {
  return <Pressable testID={testID} onPressIn={onDown} onPressOut={onUp} accessibilityRole="button" accessibilityLabel={label}
    style={({ pressed }) => [{ width: w, height: 64, borderRadius: 20, borderWidth: 1.5, borderColor: hexA(color, 0.9), backgroundColor: hexA(color, pressed ? 0.5 : 0.18), alignItems: 'center', justifyContent: 'center' }, web ? ({ userSelect: 'none', touchAction: 'none' } as any) : null]}>
    <Text style={{ fontFamily: F.black, fontSize: 20, color: '#fff' }}>{label}</Text></Pressable>;
}
/** Virtual joystick (bottom-left): writes throttle/steer onto the scene input, no React state per move. */
/** t967u: one joystick component for both sticks. `kind` 'move' = left stick (throttle / steer, unchanged for ground and
 * on foot); 'lift' = right stick while flying (vertical only: up = climb, down = descend, proportional; centre = hold).
 * Each stick tracks ITS OWN pointer id (true multitouch: both at once), releases on up / cancel / lost capture. */
function Stick({ getInput, kind = 'move', size = 128, testID = 'world-joystick' }: { getInput: () => { throttle: number; steer: number; climb: number } | undefined; kind?: 'move' | 'lift'; size?: number; testID?: string }) {
  const root = React.useRef<any>(null);
  const knob = React.useRef<any>(null); const pid = React.useRef<number | null>(null);
  const max = Math.round(size * 0.41); const kn = Math.round(size * 0.375);
  const apply = (cx: number, cy: number, x: number, y: number, reset = false) => {
    const inp = getInput(); if (!inp) return;
    if (reset) { if (kind === 'lift') inp.climb = 0; else { inp.throttle = 0; inp.steer = 0; } if (knob.current?.style) knob.current.style.transform = 'translate(0px, 0px)'; return; }
    let dx = x - cx, dy = y - cy; if (kind === 'lift') dx = 0; const d = Math.hypot(dx, dy) || 1; const k = d > max ? max / d : 1; dx *= k; dy *= k;
    if (kind === 'lift') { const c = -dy / max; inp.climb = Math.abs(c) < 0.1 ? 0 : (c - Math.sign(c) * 0.1) / 0.9; }
    else { inp.steer = -dx / max; const th = -dy / max; inp.throttle = Math.abs(th) < 0.12 ? 0 : th; } // t966u: small deadzone so a sideways steer never reads as pulling back
    if (knob.current?.style) knob.current.style.transform = `translate(${dx}px, ${dy}px)`;
  };
  const pos = (el: any) => el?.getBoundingClientRect?.() as DOMRect | undefined;
  const down = (e: any) => { if (pid.current !== null && pid.current !== e.pointerId) return; pid.current = e.pointerId; const r = pos(root.current) ?? pos(e.currentTarget); if (!r) return; e.currentTarget.setPointerCapture?.(e.pointerId); e.preventDefault?.(); apply(r.left + r.width / 2, r.top + r.height / 2, e.clientX, e.clientY); };
  const move = (e: any) => { if (pid.current !== e.pointerId) return; const r = pos(root.current) ?? pos(e.currentTarget); if (!r) return; e.preventDefault?.(); apply(r.left + r.width / 2, r.top + r.height / 2, e.clientX, e.clientY); };
  const up = (e: any) => { if (pid.current !== null && e?.pointerId !== undefined && e.pointerId !== pid.current) return; pid.current = null; apply(0, 0, 0, 0, true); };
  React.useEffect(() => () => { const inp = getInput(); if (inp) { if (kind === 'lift') inp.climb = 0; } }, []); // hidden (landed in a car / exited): never leave a stuck climb
  const col = kind === 'lift' ? '#7CF0FF' : CYAN;
  return <View testID={testID} ref={root} {...{ onPointerDown: down, onPointerMove: move, onPointerUp: up, onPointerCancel: up, onLostPointerCapture: up } as any}
    style={[{ width: kind === 'lift' ? Math.round(size * 0.72) : size, height: size, borderRadius: size / 2, borderWidth: 1.5, borderColor: hexA(col, 0.85), backgroundColor: 'rgba(12,6,34,0.45)', alignItems: 'center', justifyContent: 'center' }, boxGlow(col, 10, 0.35), web ? ({ touchAction: 'none', userSelect: 'none', WebkitUserSelect: 'none', WebkitTouchCallout: 'none' } as any) : null]}>
    {kind === 'lift' ? <Text pointerEvents="none" style={{ position: 'absolute', top: 6, fontFamily: F.black, fontSize: 11, color: hexA(col, 0.9) }}>▲</Text> : null}
    {kind === 'lift' ? <Text pointerEvents="none" style={{ position: 'absolute', bottom: 6, fontFamily: F.black, fontSize: 11, color: hexA(col, 0.9) }}>▼</Text> : null}
    <View ref={knob} pointerEvents="none" style={{ width: kn, height: kn, borderRadius: kn / 2, backgroundColor: hexA(col, 0.85), borderWidth: 1, borderColor: '#fff' }} />
  </View>;
}


const TIPS = ['Your net worth opens the district gates. Grow it in price rounds.', 'Press E (or tap Exit) to hop out and walk. Lamborfeeties are always free.', 'Hold Boost to sprint past traffic, but red lights still matter.', 'Open the Map to see locked districts and what they cost.', 'Dealerships along the roads show every car you can drive at your wealth level.', 'Press T to switch between day, sunset and night.'];
function VehicleTier({ t, nw, vehicle, pick, owned, cash, buy, shop }: { t: ReturnType<typeof tierTable>[number]; nw: number; vehicle: string; pick: (id: string) => void; owned: ReadonlySet<string>; cash: number; buy: (id: string) => void; shop: boolean }) {
  const open = nw >= t.threshold;
  return <View style={{ marginBottom: 10 }}>
    <Text style={{ fontFamily: F.black, fontSize: 12, color: open ? GOLD : '#a89fc8', letterSpacing: 1 }}>{t.name.toUpperCase()} · {t.threshold ? money(t.threshold) : tx('Free')}</Text>
    {vehiclesFor(t.tier).map((v) => { const ok = vehicleUnlocked(v, nw, owned); const b = statBars(v); const on = v.id === vehicle; const forSale = isExtra(v) && !owned.has(v.id); const price = forSale ? extraPrice(v) : 0;
      return <View key={v.id}><Pressable key={v.id} testID={`world-veh-${v.id}`} disabled={!ok} onPress={() => pick(v.id)} style={{ flexDirection: 'row', alignItems: 'center', marginTop: 6, padding: 8, borderRadius: 12, borderWidth: 1, borderColor: on ? GOLD : 'rgba(255,255,255,0.12)', backgroundColor: on ? 'rgba(255,210,63,0.12)' : 'rgba(255,255,255,0.04)', opacity: ok ? 1 : 0.5 }}>
        <View style={{ flex: 1 }}><Text style={{ fontFamily: F.black, fontSize: 14, color: '#fff' }}>{v.name}{ok ? '' : '  🔒'}{v.source === 'new' ? '  ✦' : ''}</Text><Text style={{ fontFamily: F.body, fontSize: 11, color: '#CFC4F2' }}>{v.blurb}</Text></View>
        <Text style={{ fontFamily: F.body, fontSize: 10, color: '#E6DCFF', textAlign: 'right' }}>{tx('Speed')} {b.speed} · {tx('Accel')} {b.accel}{'\n'}{tx('Handling')} {b.handling} · {tx('Brakes')} {b.braking}</Text>
      </Pressable>
      {forSale ? <View testID={`world-price-${v.id}`} style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 4, paddingHorizontal: 6 }}>
        <Text style={{ fontFamily: F.black, fontSize: 12, color: GOLD }}>🔒 {tx('Unlock price')} {money(price)}{nw < v.threshold ? `  ·  ${tx('needs {tier}', { tier: t.name })}` : ''}</Text>
        {shop && nw >= v.threshold ? <Btn small testID={`world-buy-${v.id}`} title={tx('UNLOCK · {amount}', { amount: money(price) })} color={GREEN} disabled={cash < price} onPress={() => buy(v.id)} /> : !shop ? <Text style={{ fontFamily: F.body, fontSize: 10, color: '#CFC4F2' }}>{tx('Sold at dealerships')}</Text> : null}
      </View> : null}</View>; })}
  </View>;
}


const STAR_OF = (idx: number) => Math.min(5, Math.floor(idx / 2) + 1);
const USE_GLYPH: Record<string, string> = { car: '🚗', garage: '🏠', dealer: '🏬', repair: '🔧', hunt: '🔍', board: '📋', pickup: '📦', drop: '📍', race: '🏁', kiosk: '🏁' };
const REPAIR_LABEL: Record<RepairKind, string> = { body: 'Body panels & paint', glass: 'Glass', lights: 'Lights', parts: 'Mirrors, doors, hood', engine: 'Engine', tires: 'Tires', wheels: 'Wheels & alignment', suspension: 'Suspension' };
const DMG_KEY = 'pricelife.world.dmgmode.v2'; // t947u: realistic damage (handling effects) is the default; the setting can switch to cosmetic
function streetAt(x: number, z: number): string { if (inAirport(x, z, 0)) return 'Private Airport'; return curveNameAt(x, z) ?? ''; }

export function WorldScreen() {
  const ins = useSafeAreaInsets();
  const fortune = useStore((s) => s.game.fortune);
  const quality = useStore((s) => s.game.settings.quality);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [scene, setScene] = useState<WorldScene | null>(null);
  const [customOpen, setCustomOpen] = useState(false);
  const [vehCustom, setVehCustom] = useState<VehicleCustom>(() => loadVehicleCustom(DEFAULT_WORLD_VEHICLE));
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [fatal, setFatal] = useState<string | null>(null);
  const [load, setLoad] = useState(0);
  const [loadLabel, setLoadLabel] = useState('');
  const [cam, setCam] = useState<CamMode>((localPrefs().cam as CamMode) || 'regular');
  const [tod, setTod] = useState<TimeOfDay>('day');
  const [tip] = useState(() => TIPS[Math.floor(Math.random() * TIPS.length)]);
  const [hud, setHud] = useState<WorldHud | null>(null);
  const [previewUnlocked, setPreviewUnlocked] = useState<boolean>(UNLOCK_ALL);
  const qaNW = (IS_PREVIEW && previewUnlocked) ? UNLOCK_ALL_NET_WORTH : IS_PREVIEW ? Number((globalThis as any).__worldNetWorth) : NaN; // preview QA only (t964u/t1146u)
  const baseCash = Number.isFinite(qaNW) ? qaNW : fortune;
  const [nwBase, setNw] = useState<NetWorth>(() => netWorthOf(baseCash, 0));
  const [unlocked, setUnlocked] = useState<Set<string>>(() => new Set([...DISTRICTS.map((d) => d.id), 'airport']));
  const [mtnDisc, setMtnDisc] = useState<Set<string>>(() => loadMountainSet('disc'));
  const [mtnColl, setMtnColl] = useState<Set<string>>(() => loadMountainSet('coll'));
  const [mtnBonus, setMtnBonus] = useState<number>(0);
  const [mtnAct, setMtnAct] = useState<{ act: MountainActivity; idx: number; left: number } | null>(null);
  const [milOpsOpen, setMilOpsOpen] = useState(false);
  const [milMission, setMilMission] = useState<{ m: MilitaryMission; idx: number } | null>(null);
  const [policeOpsOpen, setPoliceOpsOpen] = useState(false);
  const [garageSlots, setGarageSlots] = useState<(GarageSlotEntry | null)[]>(() => loadGarageSlots());
  const [inspectCar, setInspectCar] = useState<ShowroomCar | null>(null);
  const [nearMtnAct, setNearMtnAct] = useState<MountainActivity | null>(null);
  const [server, setServer] = useState<'live' | 'off' | 'error'>('off');
  const prefs = useMemo(() => localPrefs(), []);
  const [ownedExtras, setOwnedExtras] = useState<Set<string>>(() => loadOwnedExtras(ALL_WV));
  // t974u: a ✦ extra you have not bought is never your car: fall back to the free starter ride (kick scooter / on foot)
  const [vehicle, setVehicle] = useState<string>(() => { const id = prefs.vehicle && WORLD_VEHICLE_BY_ID[prefs.vehicle] ? prefs.vehicle : DEFAULT_WORLD_VEHICLE; const v = WORLD_VEHICLE_BY_ID[id];
    return isExtra(v) && !ownedExtras.has(id) ? (ALL_WV.find((w) => w.source === 'rr' && !w.foot && w.threshold <= 0)?.id ?? ALL_WV.find((w) => w.foot)?.id ?? id) : id; });
  const [q, setQ] = useState<WorldQuality>(() => {
    if (prefs.qualityManual && prefs.quality) return normalizeWorldQuality(prefs.quality);
    const nav = typeof navigator !== 'undefined' ? (navigator as any) : null;
    const mem: number | undefined = nav?.deviceMemory;
    const isCoarse = typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches;
    if (isCoarse || (mem != null && mem <= 6) || detectProfile().maxQuality !== 'ultra') return 'optimized-high';
    return 'high';
  });
  const [sheet, setSheet] = useState<'none' | 'garage' | 'map' | 'wallet' | 'menu' | 'pause' | 'graphics'>('none');
  const [gfx, setGfx] = useState<GraphicsSettings>(() => loadGraphicsSettings());
  const updateGfx = (next: GraphicsSettings) => {
    setGfx(next);
    saveGraphicsSettings(next);
    const resolved = scene?.getResolvedTier?.() ?? 'medium';
    const wq = presetToWorldQuality(next.preset, resolved);
    setQ(wq);
    saveLocalPrefs({ quality: wq, qualityManual: next.preset !== 'auto' });
    scene?.setGraphics(next);
  };
  const [atShop, setAtShop] = useState(false); const [, setRepTick] = useState(0); const [dealerOpen, setDealerOpen] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [banner, setBanner] = useState<string | null>(null);
  const [northUp, setNorthUp] = useState(false);
  const [dmgMode, setDmgMode] = useState<'cosmetic' | 'performance'>(() => { try { return (globalThis as any).localStorage?.getItem(DMG_KEY) === 'cosmetic' ? 'cosmetic' : 'performance'; } catch { return 'performance'; } });
  const [wp, setWp] = useState<{ x: number; z: number } | null>(null);
  const [routes, setRoutes] = useState<{ my: [number, number][] | null; myLen: number; mission: [number, number][] | null; missionLen: number }>({ my: null, myLen: 0, mission: null, missionLen: 0 });

  const act = useWorldActivities(scene, baseCash, unlocked, (m) => toast(tx(m)));
  const actRef = useRef(act); actRef.current = act;
  // t1025u Speedway (own modules: src/world/race*.ts, src/world/track*.ts, src/screens/worldRace.tsx)
  const race = useWorldRace({ scene, hud, quality: q, unlocked, toast: (m) => toast(m), top: ins.top + 10, tablet: useFrame().tablet, ins: ins.bottom, ledger: act.ledger, cash: act.wallet.cash, bookRace: act.bookRace });
  // t1076u Road to Riches runner (src/runner/*): one long run on the real World roads; started from Road to Riches or ?runner=1
  const runner = useWorldRunner({ scene, unlocked, top: ins.top + 10, bottom: ins.bottom, onExit: (to) => { if (to === 'road') go('road'); else if (to === 'map') go('map'); } });
  const runnerAuto = useRef(false);
  useEffect(() => { if (!scene || runnerAuto.current) return; const g = globalThis as any; const want = IS_PREVIEW && (g.__worldRunnerStart || (typeof location !== 'undefined' && /[?&]worldrunner=1/.test(location.search))); /* the shipped runner is RR (rrRunner.tsx); this World prototype is preview QA only */ if (!want) return; runnerAuto.current = true; g.__rrRunnerStart = false; setTimeout(() => runner.start(), 400); }, [scene]);
  const raceRef = useRef(race); raceRef.current = race;
  // the World ledger is part of cash, so it counts toward net worth (and the district gates) like any other cash
  const nw: NetWorth = useMemo(() => ({ ...nwBase, spendable: nwBase.spendable + act.ledger.balance + mtnBonus, netWorth: Math.max(0, nwBase.netWorth + act.ledger.balance + mtnBonus) }), [nwBase, act.ledger.balance, mtnBonus]);
  const wallet = useMemo(() => ({ ...act.wallet, assets: nwBase.assets, netWorth: nw.netWorth }), [act.wallet, nwBase.assets, nw.netWorth]);

  // server sync (net worth + permanent unlocks), graceful when the World RPCs are not live
  useEffect(() => { let alive = true; loadWorld(baseCash).then((w) => { if (!alive) return; setNw(Number.isFinite(qaNW) ? netWorthOf(qaNW, 0) : w.nw); setUnlocked(new Set([...w.unlocked, ...DISTRICTS.map((d) => d.id), 'airport'])); /* t1159u: Open World unlocked for all wealths */ setServer(w.server); }); return () => { alive = false; }; }, [fortune]);

  // minimap: painted from the scene's own frame hook (every 3rd frame), from refs - no React state per frame
  const painter = useRef<((st: MapState) => void) | null>(null);
  const mapPois = useMemo<Poi[]>(() => {
    const o: Poi[] = [{ x: GARAGE_APRON.x, z: GARAGE_APRON.z, glyph: '🔧', color: '#22E6FF', label: tx('Auto Mechanic · Garage'), kind: 'garage', pill: true }];
    for (const d of DEALERS) o.push({ x: d.x, z: d.z, glyph: '🏬', color: '#B07BFF', label: d.name, kind: 'dealer' });
    for (const st of STATIONS) o.push({ x: st.x, z: st.z, glyph: st.kind === 'fire' ? '🚒' : st.kind === 'police' ? '🚓' : '🏥', color: st.kind === 'police' ? '#3a66ff' : '#ff3344', label: st.name, kind: 'station' });
    o.push({ x: SUMMIT.x, z: SUMMIT.z, glyph: '🗼', color: '#22A6FF', label: tx('Observation tower'), kind: 'sight' }, { x: BRIDGE_POI.x, z: BRIDGE_POI.z, glyph: '🌉', color: '#FF6B4A', label: tx('Crown Bridge'), kind: 'sight' },
      { x: TUNNEL_POI.x, z: TUNNEL_POI.z, glyph: '🚇', color: '#666C80', label: tx('Ridge tunnel'), kind: 'sight' }, { x: (PARK.x0 + PARK.x1) / 2, z: (PARK.z0 + PARK.z1) / 2, glyph: '🌳', color: '#3FAF5F', label: PARK.name, kind: 'sight' },
      { x: -22, z: -760, glyph: '🛫', color: '#38BDF8', label: tx('International Airport Terminal'), kind: 'sight', pill: true },
      { x: -22, z: -665, glyph: '📡', color: '#60A5FA', label: tx('ATC Control Tower'), kind: 'sight' },
      { x: RUNWAY_POI.x, z: RUNWAY_POI.z, glyph: '✈️', color: '#8890a8', label: tx('Runways 18L / 18R'), kind: 'sight' },
      { x: MILITARY_GATE.x, z: MILITARY_GATE.z, glyph: '🎖️', color: '#EF4444', label: tx('Fort Price Military Base'), kind: 'sight', pill: true },
      { x: MILITARY_COMMAND_SPOT.x, z: MILITARY_COMMAND_SPOT.z, glyph: '🏛️', color: '#F59E0B', label: tx('Fort Price Command Center'), kind: 'sight' },
      { x: MILITARY_CARD_SPOT.x, z: MILITARY_CARD_SPOT.z, glyph: '🔑', color: '#FFD23F', label: tx('Abandoned Radar Bunker'), kind: 'sight' }, { x: FOUNTAIN.x, z: FOUNTAIN.z, glyph: '⛲', color: '#4FC3F7', label: tx('Meridian Fountain'), kind: 'sight' }, { x: MARINA.x, z: MARINA.z, glyph: '⚓', color: '#3a7bd5', label: tx('Marina'), kind: 'sight' });
    for (const h of HUNTS) { const open = DISTRICT_BY_ID[h.district].ord === 0 || unlocked.has(h.district); if (!open) continue; const got = !!act.ledger.claimed[`price_hunt:${h.id}`];
      o.push({ x: h.spot.x, z: h.spot.z, glyph: got ? '✓' : '🔍', color: RARITY[h.rarity].color, kind: 'hunt', dim: got }); }
    for (const d of DISTRICTS) if (d.ord === 0 || unlocked.has(d.id)) { const b = BOARD_SPOT(d.id); o.push({ x: b.x, z: b.z, glyph: '📋', color: '#C9A100', label: tx('Delivery jobs'), kind: 'board', pill: true }); }
    return o; }, [unlocked, act.ledger]);
  const sceneP = useRef<{ x: number; z: number; heading: number }>({ x: SPAWN.x, z: SPAWN.z, heading: 0 });
  const frameState = useRef<() => MapState>(() => ({ player: sceneP.current, unlocked, netWorth: 0, pois: [] }));
  frameState.current = () => { const p = scene?.pose(); if (p) sceneP.current = { x: p.x, z: p.z, heading: p.heading };
    const t = act.target; const jobPoi: Poi[] = t && act.job ? [{ x: t.x, z: t.z, glyph: act.job.stage === 'pickup' ? '📦' : '📍', color: act.job.stage === 'pickup' ? '#4CD07D' : '#FF3FD0', label: act.job.stage === 'pickup' ? tx('Pickup') : tx('Drop-off'), kind: 'job', pill: true }] : [];
    return { player: sceneP.current, car: hud?.car ?? null, unlocked, netWorth: nw.netWorth, pois: [...mapPois, ...race.pois, ...jobPoi, ...race.upcoming()], route: routes.my, mission: routes.mission,
      target: wp ? { x: wp.x, z: wp.z, color: '#FF4FD8' } : race.target ? race.target : t ? { x: t.x, z: t.z, color: '#FFC93C' } : null }; };
  const frameFn = useRef<() => void>(() => {}); frameFn.current = () => { if (painter.current) painter.current(frameState.current()); };

  // the 3D scene: created once; quality / vehicle / gate changes go through its API (one loop, no remount)
  useEffect(() => {
    if (!web || !canvasRef.current) { setFailed(true); return; }
    let alive = true; let made: WorldScene | null = null;
    import('../world/scene').then(({ createWorldScene }) => createWorldScene({ canvas: canvasRef.current!, quality: q, vehicle, unlocked, camera: (prefs.cam as CamMode) || 'regular', onCamera: (m) => { setCam(m); saveLocalPrefs({ cam: m }); }, soundOn: () => (globalThis as any).__sound !== false, onPoliceComplete: (m) => { actions.roadCreditCoins(m.reward, 0, true); sfx('fanfare'); haptic('success'); toast(`🚔 ${m.title} Complete! +${money(m.reward)}`); },
      onHud: (h) => setHud(h), onLoad: (p, l) => { setLoad(p); setLoadLabel(l); }, onFatal: (r) => { if (alive) setFatal(r); }, onBump: () => haptic('tap'), onTreasure: (reward, name) => { setMtnBonus((b) => b + reward); sfx('fanfare'); haptic('success'); toast(`💎 ${name} · +${money(reward)}`); }, onFrame: () => frameFn.current(), onImpact: (lv) => actRef.current.impact(lv),
      onInteract: (k, id) => { if (k === 'kiosk') { raceRef.current.openKiosk(true); return; } if (actRef.current.onInteract(k, id)) { haptic('tap'); return; } if (k === 'dealer') { setDealerOpen(id ?? null); haptic('tap'); return; } if (k === 'garage' || k === 'repair') { setAtShop(true); setSheet('garage'); haptic('tap'); } } }))
      .then((s) => { if (!alive) { s.dispose(); return; } made = s; setScene(s); (globalThis as any).__worldStats = () => s.stats(); (globalThis as any).__worldScene = s; })
      .catch((e) => { console.warn('world', e); if (alive) { setFailed(true); setFatal(String((e && e.message) || e).slice(0, 160)); } });
    return () => { alive = false; made?.dispose(); delete (globalThis as any).__worldStats; delete (globalThis as any).__worldScene; };
  }, [attempt]);
  const retry3d = (lower: boolean) => { if (lower) { setQ('optimized-high'); saveLocalPrefs({ quality: 'optimized-high' }); } setFatal(null); setFailed(false); setScene(null); setLoad(0); setLoadLabel(''); (globalThis as any).__worldLoaded = false; (globalThis as any).__worldPlayable = false; setAttempt((a) => a + 1); };
  useEffect(() => { if (IS_PREVIEW) { (globalThis as any).__worldAct = actRef; (globalThis as any).__worldData = { hunts: HUNTS, contracts: act.contracts, board: BOARD_SPOT }; } }, []);
  useEffect(() => { if (scene) for (const d of DISTRICTS) scene.setDistrictOpen(d.id, d.ord === 0 || unlocked.has(d.id), false); }, [scene, unlocked]);
  // t946u: the airport gate opens for good once net worth reaches $20B (server-validated in production once the pending migration is applied)
  const apAsk = useRef(false);
  useEffect(() => { scene?.setAirportOpen(unlocked.has('airport'), false); }, [scene, unlocked]);
  useEffect(() => { scene?.setMountainCollected?.(mtnColl); }, [scene, mtnColl]);
  useEffect(() => {
    if (!hud) return;
    const px = hud.x, pz = hud.z;
    if (!inMountainRegion(px, pz)) { if (nearMtnAct) setNearMtnAct(null); return; }
    // Discover hidden mountain locations (including the $250,000 Summit Discovery Reward!)
    for (const d of MOUNTAIN_DISCOVERIES) {
      if (mtnDisc.has(d.id)) continue;
      if (Math.hypot(px - d.x, pz - d.z) <= d.radius) {
        const next = new Set(mtnDisc); next.add(d.id); setMtnDisc(next); saveMountainSet('disc', next);
        setMtnBonus((b) => b + d.reward);
        sfx('fanfare'); haptic('success');
        setBanner(d.isSummit ? `🏔 SUMMIT REACHED! +${money(d.reward)} Summit Discovery Reward!` : `${d.glyph} Discovered ${d.name}! +${money(d.reward)}`);
        setTimeout(() => setBanner(null), 4600);
        break;
      }
    }
    // Collect golden mountain collectibles
    for (const c of MOUNTAIN_COLLECTIBLES) {
      if (mtnColl.has(c.id)) continue;
      if (Math.hypot(px - c.x, pz - c.z) <= 8) {
        const next = new Set(mtnColl); next.add(c.id); setMtnColl(next); saveMountainSet('coll', next);
        setMtnBonus((b) => b + c.reward);
        sfx('fanfare'); toast(`★ ${c.name} +${money(c.reward)}`);
        break;
      }
    }
    // Proximity to Mountain Activity start markers
    if (!mtnAct) {
      const found = MOUNTAIN_ACTIVITIES.find((a) => Math.hypot(px - a.start.x, pz - a.start.z) <= 18) ?? null;
      if (found?.id !== nearMtnAct?.id) setNearMtnAct(found);
    } else {
      const cp = mtnAct.act.checkpoints[mtnAct.idx];
      if (cp && Math.hypot(px - cp.x, pz - cp.z) <= cp.r) {
        if (mtnAct.idx + 1 >= mtnAct.act.checkpoints.length) {
          const rew = mtnAct.act.reward;
          setMtnBonus((b) => b + rew);
          setMtnAct(null); scene?.setMountainCheckpoint?.(null);
          sfx('fanfare'); haptic('success');
          setBanner(`🏁 ${mtnAct.act.name} Complete! +${money(rew)}`);
          setTimeout(() => setBanner(null), 4500);
        } else {
          const ni = mtnAct.idx + 1;
          setMtnAct({ ...mtnAct, idx: ni });
          const ncp = mtnAct.act.checkpoints[ni];
          scene?.setMountainCheckpoint?.({ x: ncp.x, z: ncp.z, r: ncp.r, color: mtnAct.act.color });
          sfx('tap');
        }
      }
    }
  }, [hud?.x, hud?.z]);
  useEffect(() => {
    if (!mtnAct) return;
    const id = setInterval(() => {
      setMtnAct((cur) => {
        if (!cur) return null;
        if (cur.left <= 1) { scene?.setMountainCheckpoint?.(null); toast(`${cur.act.name} timed out — try again!`); return null; }
        return { ...cur, left: cur.left - 1 };
      });
    }, 1000);
    return () => clearInterval(id);
  }, [mtnAct?.act.id]);
  useEffect(() => { if (!scene || unlocked.has('airport') || apAsk.current || nw.netWorth < AIRPORT_GATE.required) return; apAsk.current = true;
    claimPlace('airport', AIRPORT_GATE.required, nw.netWorth).then((r) => { if (!r.ok) { apAsk.current = false; return; } const u = new Set(unlocked); u.add('airport'); setUnlocked(u); scene.setAirportOpen(true, true); sfx('fanfare');
      setBanner(r.preview ? tx('Private airport cleared (preview: not saved to your account)') : tx('Private airport cleared for good!')); setTimeout(() => setBanner(null), 4200); }); }, [scene, nw.netWorth, unlocked]);
  const todClicked = useRef(false); useEffect(() => { if (todClicked.current) scene?.setTimeOfDay(tod); }, [tod, scene]);
  useEffect(() => { saveLocalPrefs({ quality: q }); }, [q]);
  useEffect(() => { saveLocalPrefs({ vehicle }); }, [vehicle]);
  const pickVehicle = (id: string) => { setVehicle(id); saveLocalPrefs({ vehicle: id }); void scene?.setVehicle(id); sfx('tap'); };
  useEffect(() => { scene?.setPaused(sheet === 'pause'); }, [sheet, scene]);
  const leavingWorldRef = useRef(false);
  const leave = (fn: () => void) => { leavingWorldRef.current = true; scene?.savePose(); setSheet('none'); fn(); };
  useEffect(() => { scene?.setDamageMode(dmgMode); try { (globalThis as any).localStorage?.setItem(DMG_KEY, dmgMode); } catch {} }, [dmgMode, scene]);
  useEffect(() => { if (!act.jobMsg) return; const id = setTimeout(() => act.setJobMsg(null), 4500); return () => clearTimeout(id); }, [act.jobMsg]);

  // routes: waypoint ("My route") + the active job's target ("Mission route"), along the road graph; refreshed as you move
  const bucket = hud ? `${Math.round(hud.x / 30)}:${Math.round(hud.z / 30)}` : '';
  const tgt = act.target ? `${act.target.x}:${act.target.z}` : '';
  useEffect(() => { const p = sceneP.current; const my = wp ? roadRoute(p.x, p.z, wp.x, wp.z) : null; const t = act.target; const td = t ? districtAt(t.z, t.x) : null; const mi = t ? roadRoute(p.x, p.z, t.x, t.z, td && td === districtAt(p.z, p.x) ? td : undefined) : null; // same district: guide along its own roads (never through a locked one)
    setRoutes({ my: my?.pts ?? null, myLen: my?.length ?? 0, mission: mi?.pts ?? null, missionLen: mi?.length ?? 0 }); }, [wp, bucket, tgt]);
  useEffect(() => { if (wp && hud && Math.hypot(hud.x - wp.x, hud.z - wp.z) < 14) { setWp(null); toast(tx('Waypoint reached')); } }, [bucket]);

  const sub = DISTRICT_BY_ID[hud?.gate?.district ?? 'suburban']; const gi = gateInfo(sub, nw.netWorth);
  const rank = wealthRank(nw.netWorth); const next = nextDistrict(unlocked);
  const claimable = canClaim(sub, unlocked, nw.netWorth);
  // t980u: the dealer panel opens only when you tap DEALERSHIP on the pad, never just by walking / driving past
  const dealer = hud?.dealer && dealerOpen === hud.dealer.id ? hud.dealer : null;
  useEffect(() => { if (dealerOpen && hud?.dealer?.id !== dealerOpen) setDealerOpen(null); }, [hud?.dealer?.id]);
  async function unlock() {
    if (busy) return; setBusy(true);
    const r = await claimDistrict(sub.id, nw.netWorth); setBusy(false);
    if (r.ok) { const u = new Set(unlocked); u.add(sub.id); setUnlocked(u); scene?.setDistrictOpen(sub.id, true, true); scene?.celebrate(sub.id); sfx('fanfare'); haptic('success');
      setBanner(r.preview ? tx('{place} unlocked (preview: not saved to your account)', { place: sub.name }) : tx('{place} unlocked for good!', { place: sub.name })); setTimeout(() => setBanner(null), 4200); }
    else if (r.reason === 'soon') toast(tx('District unlocks open soon. Your net worth already qualifies.'));
    else if (r.reason === 'short') toast(tx('{amount} to go', { amount: money(r.remaining ?? gi.remaining) }));
    else toast(tx('Could not reach the server. Try again.'));
  }
  useEffect(() => {
    if (!web || typeof document === 'undefined' || typeof window === 'undefined') return;
    const b = document.body.style, h = document.documentElement.style;
    const ob = b.overscrollBehavior, obx = b.overscrollBehaviorX, ota = b.touchAction, ov = b.overflow;
    const oh = h.overscrollBehavior, ohx = h.overscrollBehaviorX, hta = h.touchAction;
    b.overscrollBehavior = 'none'; b.overscrollBehaviorX = 'none'; b.touchAction = 'none'; b.overflow = 'hidden';
    h.overscrollBehavior = 'none'; h.overscrollBehaviorX = 'none'; h.touchAction = 'none';
    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length !== 1) return;
      const x = e.touches[0].clientX;
      const edge = 28;
      if (x <= edge || x >= window.innerWidth - edge) {
        const t = e.target as HTMLElement | null;
        if (t && /^(INPUT|TEXTAREA|SELECT|A)$/.test(t.tagName)) return;
        e.preventDefault();
      }
    };
    document.addEventListener('touchstart', onTouchStart, { passive: false });
    try { window.history.pushState({ pricelifeWorldGuard: true }, '', window.location.href); } catch {}
    const onPopState = () => {
      if (leavingWorldRef.current) return;
      try { window.history.pushState({ pricelifeWorldGuard: true }, '', window.location.href); } catch {}
      setSheet((cur) => (cur === 'none' ? 'pause' : cur));
    };
    window.addEventListener('popstate', onPopState);
    return () => {
      document.removeEventListener('touchstart', onTouchStart);
      window.removeEventListener('popstate', onPopState);
      b.overscrollBehavior = ob; b.overscrollBehaviorX = obx; b.touchAction = ota; b.overflow = ov;
      h.overscrollBehavior = oh; h.overscrollBehaviorX = ohx; h.touchAction = hta;
    };
  }, []);
  const inp = scene?.input;
  const frame = useFrame(); // iPad: the 3D view fills the window, every panel sits in the centred column
  const top = ins.top + 10;
  const stickSize = frame.tablet ? 148 : 128;
  const liftSize = frame.tablet ? 128 : 112;
  const host = web ? React.createElement('canvas', { key: attempt, ref: canvasRef, 'data-testid': 'world-canvas', style: { position: 'absolute', left: 0, top: 0, width: '100%', height: '100%', display: 'block', touchAction: 'none' } }) : null;
  const district = DISTRICT_BY_ID[hud?.district ?? districtAt(SPAWN.z, SPAWN.x)];
  const street = hud ? streetAt(hud.x, hud.z) : '';
  const tgtDist = hud ? (wp ? Math.hypot(hud.x - wp.x, hud.z - wp.z) : race.target ? Math.hypot(hud.x - race.target.x, hud.z - race.target.z) : act.target ? Math.hypot(hud.x - act.target.x, hud.z - act.target.z) : null) : null;
  const timeLeft = act.job && act.contract?.timeLimit ? Math.max(0, Math.ceil(act.contract.timeLimit - (Date.now() - act.job.startedAt) / 1000)) : null;
  const objective = race.objective ?? act.jobMsg ?? act.objective ?? (wp ? tx('Follow your route') : tx('Find a Price Hunt beam or a Delivery board'));
  const activeVehId = hud?.vehicle ?? vehicle;
  const vNow = WORLD_VEHICLE_BY_ID[activeVehId] ?? WORLD_VEHICLE_BY_ID[vehicle];
  useEffect(() => { setVehCustom(loadVehicleCustom(activeVehId)); }, [activeVehId]);
  const applyAndSaveCustom = (next: VehicleCustom) => {
    setVehCustom(next);
    saveVehicleCustom(activeVehId, next);
    scene?.applyCustom(next);
  };
  const dmg = scene && sheet === 'garage' ? scene.damage() : null;
  const repairPrice = dmg ? repairCost(dmg, vNow?.tier ?? 0) : 0;
  const quickRepairCost = hud && (hud.dead || hud.condition < 100) ? wealthRepairCost(hud.condition, Math.max(nw.netWorth, wallet.netWorth), !!hud.dead) : 0;
  const doQuickRepair = async () => {
    if (!vNow || !quickRepairCost) return;
    if (wallet.cash < quickRepairCost) {
      haptic('tap');
      toast(tx('Need {amount} to repair', { amount: money(quickRepairCost) }));
      return;
    }
    const ok = await act.spend(quickRepairCost, `${vNow.id}:quick:${Date.now()}`, tx('Repair: {v}', { v: vNow.name }));
    if (ok) {
      scene?.repair();
      sfx('coin');
      haptic('success');
      toast(tx('Repaired to 100%!'));
      setRepTick((n) => n + 1);
    } else {
      toast(tx('Not enough cash'));
    }
  };
  useEffect(() => { if (act.serverVehicles.length) setOwnedExtras((o) => new Set([...o, ...act.serverVehicles])); }, [act.serverVehicles]);
  const doRepair = async (kinds: RepairKind[] | null, cost: number, what: string) => { if (!vNow) return; if (await act.spend(cost, `${vNow.id}:${kinds ? kinds.join('+') : 'full'}:${Date.now()}`, tx('Repair: {v}', { v: `${vNow.name} (${what})` }))) { scene?.repair(kinds ?? undefined); sfx('coin'); toast(tx('Repaired!')); setRepTick((n) => n + 1); if (!kinds) { setSheet('none'); setAtShop(false); } } };
  const ownedVehicles = WORLD_VEHICLES.filter((v) => vehicleUnlocked(v, nw.netWorth, ownedExtras));
  const unlockAllPreview = () => {
    if (!IS_PREVIEW) return;
    const on = setPreviewUnlockAll(true);
    setPreviewUnlocked(on);
    if (!on) return;
    const allDistricts = new Set([...Object.keys(DISTRICT_BY_ID), 'airport']);
    setUnlocked(allDistricts);
    setOwnedExtras(new Set(ALL_WV.filter(isExtra).map((v) => v.id)));
    setNw(netWorthOf(UNLOCK_ALL_NET_WORTH, 0));
    if (scene) {
      for (const id of Object.keys(DISTRICT_BY_ID)) scene.setDistrictOpen(id as any, true, false);
      scene.setAirportOpen(true, false);
    }
    sfx('fanfare');
    toast(tx('Preview: All districts & vehicles unlocked!'));
  };
  const buyExtra = (id: string) => { const v = WORLD_VEHICLE_BY_ID[id]; if (!v || !isExtra(v) || ownedExtras.has(id) || nw.netWorth < v.threshold) return; const price = extraPrice(v);
    void act.buyVehicle(id, price, tx('Unlocked: {v}', { v: v.name })).then((r) => { if (r === 'ok') { saveOwnedExtra(id); setOwnedExtras((o) => new Set([...o, id])); sfx('coin'); haptic('success'); toast(tx('{v} is yours!', { v: v.name })); } else toast(r === 'error' ? tx('Could not reach the server. Try again.') : tx('Not enough cash')); }); };
  const stars = STAR_OF(rank.index);
  const drive = hud?.mode === 'drive';
  const btnBoost = frame.tablet ? (drive ? 88 : 72) : (drive ? 78 : 64);
  const btnJump = frame.tablet ? 88 : 78;
  const btnExit = frame.tablet ? 60 : 52;
  const ik = hud?.interact?.kind;


  useEffect(() => {
    if (!milMission || !hud || !scene) return;
    const wpCur = milMission.m.waypoints[milMission.idx];
    if (!wpCur) return;
    const d = Math.hypot(hud.x - wpCur.x, hud.z - wpCur.z);
    if (d < (milMission.m.airborne ? 36 : 18)) {
      const next = milMission.idx + 1;
      if (next >= milMission.m.waypoints.length) {
        const reward = milMission.m.reward;
        const title = milMission.m.title;
        setMilMission(null);
        scene.setExtraPois([]);
        actions.roadCreditCoins(reward, 0, true);
        toast(`🎖️ ${title} COMPLETE! +${money(reward)}`);
      } else {
        const nwp = milMission.m.waypoints[next];
        setMilMission({ m: milMission.m, idx: next });
        scene.setExtraPois([{ id: 'mil-wp', kind: 'drop', x: nwp.x, z: nwp.z, color: '#F59E0B', label: nwp.label, r: 16, beam: 48 }]);
        toast(`Checkpoint ${next}/${milMission.m.waypoints.length}: ${nwp.label}`);
      }
    }
  }, [hud?.x, hud?.z, milMission, scene]);

  const startMilitaryMission = (m: MilitaryMission) => {
    if (!scene) return;
    setMilOpsOpen(false);
    setMilMission({ m, idx: 0 });
    const first = m.waypoints[0];
    scene.setExtraPois([{ id: 'mil-wp', kind: 'drop', x: first.x, z: first.z, color: '#F59E0B', label: first.label, r: 16, beam: 48 }]);
    toast(`🎖️ Mission Started: ${m.title}`);
  };

  const startPoliceMission = (m: PoliceMission) => {
    if (!scene) return;
    setPoliceOpsOpen(false);
    scene.startPoliceMission(m);
    toast(`🚔 Pursuit Active: ${m.title}`);
  };

  const handleStoreGarageSlot = (slotIdx: number) => {
    const curId = hud?.vehicle || vehicle;
    const curCust = loadVehicleCustom(curId);
    const next = saveGarageSlot(slotIdx, curId, curCust);
    setGarageSlots(next);
    toast(`Stored ${WORLD_VEHICLE_BY_ID[curId]?.name ?? curId} in Slot ${slotIdx + 1}`);
  };

  const handleRetrieveGarageSlot = (entry: GarageSlotEntry) => {
    if (entry.custom) {
      saveVehicleCustom(entry.vehicleId, entry.custom);
      setVehCustom(entry.custom);
    }
    pickVehicle(entry.vehicleId);
    if (entry.custom) scene?.applyCustom(entry.custom);
    setSheet('none');
    setAtShop(false);
    toast(`Retrieved ${WORLD_VEHICLE_BY_ID[entry.vehicleId]?.name ?? entry.vehicleId} from Slot ${entry.slot + 1}`);
  };

  const handleDriveOutShowroom = (car: ShowroomCar) => {
    if (!scene) return;
    const freePreview = IS_PREVIEW && previewUnlocked;
    if (!freePreview && wallet.cash < car.price && !ownedExtras.has(car.vehicleId)) {
      toast(`Need ${money(car.price)} to purchase ${car.label}`);
      return;
    }
    if (!freePreview && !ownedExtras.has(car.vehicleId)) {
      actions.roadCreditCoins(-car.price, 0, true);
    }
    setInspectCar(null);
    setVehicle(car.vehicleId);
    scene.driveOutShowroom(car.vehicleId);
    sfx('fanfare');
    haptic('success');
  };

  const isLandscapeTablet = frame.width >= 768 && frame.width > frame.height;
  return (
    <View testID="screen-world" style={{ flex: 1, backgroundColor: '#0b0618' }}>
      {failed || fatal ? <Sky /> : host}
      {runner.view /* t1076u: the runner HUD replaces the World HUD while a run is on */}

      <View testID="world-ui" pointerEvents="box-none" style={runner.active ? { display: 'none' } : isLandscapeTablet ? { position: 'absolute', top: 0, bottom: 0, left: 10, right: 10 } : frame.tablet ? { position: 'absolute', top: 0, bottom: 0, left: Math.round((frame.width - frame.col) / 2), width: frame.col } : StyleSheet.absoluteFill}>
      {/* top-left: circular minimap (+ distance pill, condition bar) and the objective line */}
      <View pointerEvents="box-none" style={{ position: 'absolute', top, left: 10, width: 150 }}>
        <Minimap painter={painter} northUp={northUp} distance={tgtDist != null ? fmtDist(tgtDist) : null} condition={hud?.condition ?? 100} onPress={() => setSheet('map')} size={isLandscapeTablet ? 142 : frame.tablet ? 134 : 118} />
      </View>
      <View pointerEvents="none" style={{ position: 'absolute', top: top + 140, left: 10, right: 110 }}>
        <Text testID="world-objective" numberOfLines={2} style={{ fontFamily: F.black, fontSize: 12.5, color: '#fff', textShadowColor: '#000', textShadowRadius: 5 }}>{objective}{timeLeft != null ? `  ⏱ ${timeLeft}s` : ''}{act.job && act.job.stage === 'drop' && act.contract && act.contract.type !== 'standard' ? `  · ${tx('Cargo')} ${Math.round(act.job.condition)}%` : ''}</Text>
        <Text style={{ fontFamily: F.body, fontSize: 11, color: '#C9D2EA', textShadowColor: '#000', textShadowRadius: 4 }}>{district.name}{street ? ` · ${street}` : ''}</Text>
      </View>

      {/* top-centre small buttons */}
      <View pointerEvents="box-none" style={{ position: 'absolute', top, left: 0, right: 0, alignItems: 'center' }}>
        <View style={{ flexDirection: 'row', gap: 4, marginLeft: 12 }}>
          <SmallBtn testID="world-back" glyph="🏠" label={tx('Home / Pause')} onPress={() => setSheet('pause')} />
          <SmallBtn testID="world-map" glyph="🗺" label={tx('Map')} onPress={() => setSheet(sheet === 'map' ? 'none' : 'map')} />
          <SmallBtn testID="world-cam" glyph={cam === 'regular' ? '🎥' : cam === 'far' ? '🔭' : (hud?.mode === 'drive' ? '🏎' : '👁')} label={cam === 'first' && hud?.mode === 'drive' ? tx('Cockpit') : tx('Camera')} onPress={() => { scene?.cycleCamera(); }} />
          <SmallBtn testID="world-weather" glyph={hud?.weather === 'storm' ? '⛈️' : hud?.weather === 'rain' ? '🌧️' : hud?.weather === 'fog' ? '🌫️' : '☀️'} label={tx('Weather')} onPress={() => { scene?.cycleWeather(); }} />
          <SmallBtn testID="world-menu-btn" glyph="☰" label={tx('Menu')} active={sheet === 'menu'} onPress={() => setSheet(sheet === 'menu' ? 'none' : 'menu')} />
        </View>
      </View>

      {/* top-right: clock, big cash, net worth, wealth stars */}
      <Pressable testID="world-cash-box" onPress={() => setSheet('wallet')} hitSlop={frame.tablet ? 12 : 0} style={{ position: 'absolute', top: frame.tablet ? top : top + 46, right: 10, alignItems: 'flex-end' }}>
        <Text testID="world-clock" style={{ fontFamily: F.black, fontSize: 13, color: '#fff', textShadowColor: '#000', textShadowRadius: 4 }}>{hud?.clock ?? ''} {hud ? (hud.phase === 'Night' || hud.phase === 'Pre-dawn' ? '🌙' : hud.phase === 'Dusk' || hud.phase === 'Sunset' || hud.phase === 'Sunrise' ? '🌇' : '☀') : ''}</Text>
        <Text testID="world-cash" style={{ fontFamily: F.black, fontSize: 24, color: '#5BE38A', textShadowColor: '#000', textShadowRadius: 6 }}>{money(wallet.cash)}</Text>
        <Text testID="world-networth-value" style={{ fontFamily: F.black, fontSize: 11, color: HC.gold, textShadowColor: '#000', textShadowRadius: 4 }}>{tx('Net worth')} {money(nw.netWorth)}</Text>
        <Text testID="world-stars" accessibilityLabel={tx('Wealth level {n} of 5: {rank}', { n: stars, rank: rank.name })} style={{ fontSize: 13, color: HC.gold, letterSpacing: 1 }}>{'★'.repeat(stars)}<Text style={{ color: 'rgba(255,255,255,0.3)' }}>{'★'.repeat(5 - stars)}</Text></Text>
        <Text style={{ fontFamily: F.body, fontSize: 10, color: rank.color, textShadowColor: '#000', textShadowRadius: 3 }}>{rank.name}</Text>
      </Pressable>
      {(IS_PREVIEW && previewUnlocked) ? <View pointerEvents="none" testID="world-preview-unlockall" style={{ position: 'absolute', top: top + 52, left: 0, right: 0, alignItems: 'center' }}><Text style={{ fontFamily: F.black, fontSize: 10, color: '#111', backgroundColor: '#FFD23F', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6, overflow: 'hidden', letterSpacing: 0.5 }}>PREVIEW: ALL UNLOCKED</Text></View> : null}

      {banner ? <View pointerEvents="none" testID="world-unlock-banner" style={{ position: 'absolute', top: top + 120, left: 20, right: 20, alignItems: 'center' }}><Glass color={GOLD} style={{ paddingHorizontal: 16, paddingVertical: 12 }}><Text style={[{ fontFamily: F.black, fontSize: 16, color: GOLD, textAlign: 'center' }, textGlow(GOLD, 10)]}>{banner}</Text></Glass></View> : null}
      <CashPopView pop={act.pop} />
      {race.view}

      {/* the gate panel: district, required, yours, remaining, progress %, preview, unlock */}
      {hud?.gate && !unlocked.has(hud.gate.district) ? (
        <View pointerEvents="box-none" style={{ position: 'absolute', left: 12, right: 12, bottom: ins.bottom + 170, alignItems: 'center' }}>
          <Glass testID="world-gate-panel" color={gi.eligible ? GOLD : PURPLE} style={{ width: '100%', maxWidth: 420, padding: 14 }}>
            <Text style={[{ fontFamily: F.black, fontSize: 20, color: '#fff', letterSpacing: 1 }, textGlow(sub.color, 8)]}>{sub.name.toUpperCase()}</Text>
            <Text style={{ fontFamily: F.body, fontSize: 11.5, color: '#CFC4F2', marginTop: 2 }}>{sub.preview}</Text>
            {[[tx('Required net worth'), money(gi.required), '#fff'], [tx('Your net worth'), money(gi.current), GOLD], [tx('Remaining'), money(gi.remaining), gi.remaining ? MAG : GREEN]].map(([k, v, c]) => (
              <View key={k} style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 6 }}><Text style={{ fontFamily: F.body, fontSize: 13, color: '#E6DCFF' }}>{k}</Text><Text style={{ fontFamily: F.black, fontSize: 14, color: c }}>{v}</Text></View>))}
            <View style={{ height: 10, borderRadius: 6, backgroundColor: 'rgba(255,255,255,0.1)', marginTop: 10, overflow: 'hidden' }}><View testID="world-gate-progress" style={{ width: `${gi.pct}%`, height: '100%', backgroundColor: gi.eligible ? GOLD : CYAN }} /></View>
            <Text testID="world-gate-pct" style={{ fontFamily: F.black, fontSize: 12, color: '#fff', marginTop: 4 }}>{tx('{n}% unlocked progress', { n: gi.pct })}</Text>
            {nw.source === 'local' ? <Text style={{ fontFamily: F.body, fontSize: 10, color: '#9f94c8', marginTop: 2 }}>{tx('Upgrade value syncs when you are online.')}</Text> : null}
            <View style={{ marginTop: 10 }}>{claimable
              ? <Btn testID="world-unlock" title={busy ? '…' : (WORLD_SERVER_READY || IS_PREVIEW) ? tx('UNLOCK {place}', { place: sub.name.toUpperCase() }) : tx('UNLOCKS OPEN SOON')} color={GOLD} disabled={busy || (!WORLD_SERVER_READY && !IS_PREVIEW)} onPress={unlock} />
              : <Text style={{ fontFamily: F.body, fontSize: 12, color: '#E6DCFF', textAlign: 'center' }}>{tx('Play price rounds, Price Hunts and deliveries to grow your net worth.')}</Text>}</View>
            {IS_PREVIEW ? <Text style={{ fontFamily: F.body, fontSize: 9.5, color: '#9f94c8', marginTop: 6, textAlign: 'center' }}>{tx('Preview build: unlocks here are not saved to your account.')}</Text> : null}
          </Glass>
        </View>) : null}

      {/* t1180u: All-Altitude 3D Restricted Military Airspace / Authorized Clearance Banner */}
      {hud?.airspace ? (
        <View
          pointerEvents="none"
          testID="world-airspace-banner"
          style={{
            position: 'absolute',
            top: top + 54,
            left: 16,
            right: 16,
            alignItems: 'center',
            zIndex: 35,
          }}
        >
          <View
            style={{
              maxWidth: 360,
              paddingHorizontal: 14,
              paddingVertical: 8,
              borderRadius: 12,
              backgroundColor: hud.airspace.zone === 'authorized' ? 'rgba(10, 48, 28, 0.9)' : 'rgba(92, 10, 18, 0.92)',
              borderWidth: 2,
              borderColor: hud.airspace.zone === 'authorized' ? '#4CD07D' : '#FF3B5C',
              alignItems: 'center',
            }}
          >
            <Text style={{ fontFamily: F.black, fontSize: 12.5, color: hud.airspace.zone === 'authorized' ? '#86EFAC' : '#FFD23F', letterSpacing: 0.7, textAlign: 'center' }}>
              {hud.airspace.zone === 'authorized' ? '✓ ' : '⚠ '}
              {hud.airspace.title}
            </Text>
            <Text style={{ fontFamily: F.body, fontSize: 10.5, color: '#ffffff', marginTop: 2, textAlign: 'center' }}>
              {hud.airspace.detail}
            </Text>
          </View>
        </View>
      ) : null}

      {/* t1180u: Active Military Mission tracker or Command Center OPS button */}
      {milMission ? (
        <View pointerEvents="box-none" style={{ position: 'absolute', top: top + (hud?.airspace ? 116 : 58), alignSelf: 'center', zIndex: 30, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, paddingVertical: 6, borderRadius: 12, backgroundColor: 'rgba(18, 22, 34, 0.9)', borderWidth: 1.5, borderColor: '#F59E0B' }}>
          <Text style={{ fontFamily: F.black, fontSize: 11, color: '#FFD23F' }}>
            🎖️ {milMission.m.title} · {milMission.idx + 1}/{milMission.m.waypoints.length} ({milMission.m.waypoints[milMission.idx]?.label})
          </Text>
          <Pressable onPress={() => { setMilMission(null); scene?.setExtraPois([]); }} style={{ paddingHorizontal: 6, paddingVertical: 2, borderRadius: 6, backgroundColor: 'rgba(255,59,92,0.28)' }}>
            <Text style={{ fontFamily: F.black, fontSize: 10, color: '#FF99AA' }}>✕</Text>
          </Pressable>
        </View>
      ) : hud?.nearMilitaryCommand ? (
        <View pointerEvents="box-none" style={{ position: 'absolute', top: top + 58, alignSelf: 'center', zIndex: 30 }}>
          <Pressable testID="world-military-ops-btn" onPress={() => setMilOpsOpen(true)} style={{ paddingHorizontal: 14, paddingVertical: 7, borderRadius: 12, backgroundColor: 'rgba(20, 32, 22, 0.92)', borderWidth: 1.5, borderColor: '#4CD07D' }}>
            <Text style={{ fontFamily: F.black, fontSize: 11.5, color: '#86EFAC' }}>🎖️ FORT PRICE OPERATIONS TERMINAL</Text>
          </Pressable>
        </View>
      ) : null}

      {(hud?.nearC130Ramp || hud?.nearC130Cockpit) ? (
        <View pointerEvents="box-none" style={{ position: 'absolute', bottom: ins.bottom + 150, left: 16, right: 16, alignItems: 'center', zIndex: 34 }}>
          <View style={{ flexDirection: 'row', gap: 10, flexWrap: 'wrap', justifyContent: 'center' }}>
            {hud?.nearC130Ramp ? (
              <Pressable testID="world-c130-ramp-btn" onPress={() => scene?.toggleC130Ramp()} style={{ paddingHorizontal: 16, paddingVertical: 10, borderRadius: 14, backgroundColor: 'rgba(14, 24, 38, 0.94)', borderWidth: 1.5, borderColor: '#38BDF8' }}>
                <Text style={{ fontFamily: F.black, fontSize: 12.5, color: '#BAE6FD', letterSpacing: 0.4 }}>
                  {hud.c130RampOpen ? '✈️ CLOSE CARGO RAMP' : '✈️ OPEN CARGO RAMP'}
                </Text>
              </Pressable>
            ) : null}
            {hud?.nearC130Cockpit ? (
              <Pressable testID="world-c130-fly-btn" onPress={() => void scene?.flyC130()} style={{ paddingHorizontal: 16, paddingVertical: 10, borderRadius: 14, backgroundColor: 'rgba(16, 42, 24, 0.94)', borderWidth: 1.5, borderColor: '#4CD07D' }}>
                <Text style={{ fontFamily: F.black, fontSize: 12.5, color: '#86EFAC', letterSpacing: 0.4 }}>
                  🛫 FLY C-130J
                </Text>
              </Pressable>
            ) : null}
          </View>
        </View>
      ) : null}

      {milOpsOpen ? (
        <View style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(6,10,18,0.78)', paddingTop: top + 44, paddingHorizontal: 14, paddingBottom: ins.bottom + 14, zIndex: 45 }]}>
          <Glass testID="world-military-ops-sheet" color={GOLD} style={{ flex: 1, width: '100%', maxWidth: 680, alignSelf: 'center', padding: 14 }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
              <Text style={{ fontFamily: F.black, fontSize: 17, color: '#FFD23F', letterSpacing: 0.8 }}>🎖️ FORT PRICE MILITARY OPS</Text>
              <Pressable onPress={() => setMilOpsOpen(false)} style={{ paddingHorizontal: 10, paddingVertical: 4, borderRadius: 8, backgroundColor: 'rgba(255,255,255,0.12)' }}>
                <Text style={{ fontFamily: F.black, fontSize: 12, color: '#fff' }}>CLOSE</Text>
              </Pressable>
            </View>
            <ScrollView contentContainerStyle={{ gap: 10 }}>
              {MILITARY_MISSIONS.map((m) => (
                <View key={m.id} style={{ padding: 12, borderRadius: 12, backgroundColor: 'rgba(15, 23, 38, 0.88)', borderWidth: 1, borderColor: 'rgba(255,210,63,0.35)' }}>
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                    <Text style={{ fontFamily: F.black, fontSize: 14, color: '#fff' }}>{m.title}</Text>
                    <Text style={{ fontFamily: F.black, fontSize: 13, color: '#4CD07D' }}>+{money(m.reward)}</Text>
                  </View>
                  <Text style={{ fontFamily: F.body, fontSize: 11.5, color: '#cbd5e1', marginTop: 4 }}>{m.subtitle}</Text>
                  <View style={{ marginTop: 8 }}>
                    <Btn small testID={`mil-start-${m.id}`} title="START MISSION" color={GOLD} onPress={() => startMilitaryMission(m)} />
                  </View>
                </View>
              ))}
            </ScrollView>
          </Glass>
        </View>
      ) : null}

      {/* Active Police Pursuit HUD OR Police Chase Ops trigger (at Police HQ Mission Board or inside a Police vehicle) */}
      {hud?.policePursuit ? (
        <View pointerEvents="box-none" style={{ position: 'absolute', top: top + (hud?.airspace ? 116 : 58), alignSelf: 'center', zIndex: 32, maxWidth: 420, paddingHorizontal: 14, paddingVertical: 8, borderRadius: 14, backgroundColor: 'rgba(12, 20, 42, 0.94)', borderWidth: 1.5, borderColor: '#38BDF8', gap: 4 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
            <Text style={{ fontFamily: F.black, fontSize: 12, color: '#38BDF8' }}>🚔 {hud.policePursuit.title} · {hud.policePursuit.distM}m · {hud.policePursuit.timeLeft}s</Text>
            <Pressable onPress={() => scene?.stopPoliceMission()} style={{ paddingHorizontal: 6, paddingVertical: 2, borderRadius: 6, backgroundColor: 'rgba(255,59,92,0.28)' }}>
              <Text style={{ fontFamily: F.black, fontSize: 10, color: '#FF99AA' }}>✕</Text>
            </Pressable>
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Text style={{ fontFamily: F.hud, fontSize: 10.5, color: '#e2e8f0' }}>{hud.policePursuit.suspectName}</Text>
            <View style={{ flex: 1, height: 7, borderRadius: 4, backgroundColor: 'rgba(255,255,255,0.14)', overflow: 'hidden' }}>
              <View style={{ width: `${hud.policePursuit.progress}%` as any, height: '100%', backgroundColor: '#38BDF8' }} />
            </View>
            <Text style={{ fontFamily: F.black, fontSize: 10.5, color: '#4CD07D' }}>{hud.policePursuit.progress}%</Text>
          </View>
        </View>
      ) : (hud?.nearPoliceBoard || hud?.emergency === 'police') ? (
        <View pointerEvents="box-none" style={{ position: 'absolute', top: top + 58, alignSelf: 'center', zIndex: 31 }}>
          <Pressable testID="world-police-ops-btn" onPress={() => setPoliceOpsOpen(true)} style={{ paddingHorizontal: 14, paddingVertical: 7, borderRadius: 12, backgroundColor: 'rgba(12, 24, 52, 0.94)', borderWidth: 1.5, borderColor: '#38BDF8' }}>
            <Text style={{ fontFamily: F.black, fontSize: 11.5, color: '#7DD3FC' }}>🚔 POLICE CHASE OPS (10 MISSIONS)</Text>
          </Pressable>
        </View>
      ) : null}

      {/* Walk-up Exotic Showroom Pedestal Prompt */}
      {hud?.nearShowroomCar && !inspectCar && sheet === 'none' ? (
        <View pointerEvents="box-none" style={{ position: 'absolute', bottom: ins.bottom + 150, alignSelf: 'center', zIndex: 33 }}>
          <Pressable testID="world-showroom-inspect-btn" onPress={() => setInspectCar(hud.nearShowroomCar ?? null)} style={{ paddingHorizontal: 16, paddingVertical: 10, borderRadius: 14, backgroundColor: 'rgba(15, 23, 42, 0.95)', borderWidth: 1.5, borderColor: GOLD }}>
            <Text style={{ fontFamily: F.black, fontSize: 12.5, color: GOLD }}>✨ INSPECT / BUY · {hud.nearShowroomCar.label.toUpperCase()}</Text>
          </Pressable>
        </View>
      ) : null}

      {/* 10-Mission Police Chase Ops Modal */}
      {policeOpsOpen ? (
        <View style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(6,10,18,0.8)', paddingTop: top + 36, paddingHorizontal: 14, paddingBottom: ins.bottom + 14, zIndex: 46, alignItems: 'center' }]}>
          <Glass testID="world-police-ops-sheet" color={CYAN} style={{ flex: 1, width: '100%', maxWidth: 680, padding: 14 }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
              <Text style={{ fontFamily: F.black, fontSize: 17, color: '#38BDF8', letterSpacing: 0.8 }}>🚔 POLICE HQ · 10 CHASE MISSIONS</Text>
              <Pressable onPress={() => setPoliceOpsOpen(false)} style={{ paddingHorizontal: 10, paddingVertical: 4, borderRadius: 8, backgroundColor: 'rgba(255,255,255,0.12)' }}>
                <Text style={{ fontFamily: F.black, fontSize: 12, color: '#fff' }}>CLOSE</Text>
              </Pressable>
            </View>
            <ScrollView contentContainerStyle={{ gap: 10 }}>
              {POLICE_MISSIONS.map((m) => (
                <View key={m.id} style={{ padding: 12, borderRadius: 12, backgroundColor: 'rgba(15, 23, 42, 0.9)', borderWidth: 1, borderColor: 'rgba(56,189,248,0.38)' }}>
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                    <Text style={{ fontFamily: F.black, fontSize: 14, color: '#fff' }}>#{m.num} {m.title}</Text>
                    <Text style={{ fontFamily: F.black, fontSize: 13, color: '#4CD07D' }}>+{money(m.reward)}</Text>
                  </View>
                  <Text style={{ fontFamily: F.body, fontSize: 11.5, color: '#cbd5e1', marginTop: 4 }}>{m.subtitle}</Text>
                  <View style={{ marginTop: 8 }}>
                    <Btn small testID={`police-start-${m.id}`} title="START PURSUIT" color={CYAN} onPress={() => startPoliceMission(m)} />
                  </View>
                </View>
              ))}
            </ScrollView>
          </Glass>
        </View>
      ) : null}

      {/* Enterable Exotic Showroom Inspect / Buy / Drive-Out Modal */}
      {inspectCar ? (
        <View style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(6,10,18,0.8)', justifyContent: 'center', alignItems: 'center', padding: 16, zIndex: 47 }]}>
          <Glass testID="world-showroom-modal" color={GOLD} style={{ width: '100%', maxWidth: 440, padding: 18 }}>
            <Text style={{ fontFamily: F.hud, fontSize: 11, color: GOLD, letterSpacing: 1 }}>SKYLINE EXOTICS SHOWROOM</Text>
            <Text style={{ fontFamily: F.black, fontSize: 21, color: '#fff', marginTop: 4 }}>{inspectCar.label}</Text>
            <Text style={{ fontFamily: F.body, fontSize: 12.5, color: '#cbd5e1', marginTop: 6 }}>{inspectCar.tagline}</Text>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 14, padding: 10, borderRadius: 10, backgroundColor: 'rgba(255,255,255,0.06)' }}>
              <Text style={{ fontFamily: F.hud, fontSize: 12, color: '#94a3b8' }}>SHOWROOM PRICE</Text>
              <Text style={{ fontFamily: F.black, fontSize: 16, color: IS_PREVIEW && previewUnlocked ? GREEN : GOLD }}>
                {IS_PREVIEW && previewUnlocked ? 'UNLOCKED (PREVIEW)' : money(inspectCar.price)}
              </Text>
            </View>
            <View style={{ flexDirection: 'row', gap: 10, marginTop: 16 }}>
              <View style={{ flex: 1 }}>
                <Btn testID="showroom-buy-drive" title="BUY & DRIVE OUT" color={GREEN} onPress={() => handleDriveOutShowroom(inspectCar)} />
              </View>
              <Btn title="CLOSE" color={PURPLE} onPress={() => setInspectCar(null)} />
            </View>
          </Glass>
        </View>
      ) : null}

            {/* Phase B: Underwater teal caustic vignette + O2 breath indicator */}
      {hud?.underwater ? (
        <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(6, 78, 108, 0.28)', borderWidth: 6, borderColor: 'rgba(34, 211, 238, 0.22)' }]}>
          <View style={{ position: 'absolute', top: top + 88, alignSelf: 'center', paddingHorizontal: 12, paddingVertical: 5, borderRadius: 12, backgroundColor: 'rgba(6,24,42,0.82)', borderWidth: 1, borderColor: (hud.oxygen ?? 1) < 0.28 ? '#ff5566' : '#38e8ff', flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Text style={{ fontFamily: F.black, fontSize: 11, color: '#8ef7ff' }}>🫧 O₂ {Math.round((hud.oxygen ?? 1) * 100)}%</Text>
            <View style={{ width: 72, height: 6, borderRadius: 3, backgroundColor: 'rgba(255,255,255,0.16)', overflow: 'hidden' }}>
              <View style={{ width: `${Math.round((hud.oxygen ?? 1) * 100)}%` as any, height: 6, backgroundColor: (hud.oxygen ?? 1) < 0.28 ? '#ff5566' : '#38e8ff' }} />
            </View>
            <Text style={{ fontFamily: F.hud, fontSize: 10, color: '#bceeff' }}>{(hud.waterDepth ?? 0).toFixed(1)}m</Text>
          </View>
        </View>
      ) : null}
      {/* bottom-left joystick (+ climb pads when flying); bottom-right Use / Run / JUMP / EXIT / BOOST independently anchored so nothing ever clips on 390px phones */}
      <View pointerEvents="box-none" style={{ position: 'absolute', left: 12, bottom: ins.bottom + 16, alignItems: 'flex-start', gap: 8, maxWidth: 190 }}>
        {hud?.flying ? <View testID="world-flight-mode" style={{ paddingHorizontal: 8, paddingVertical: 2, borderRadius: 8, backgroundColor: 'rgba(10,14,30,0.6)', borderWidth: 1, borderColor: hexA('#7CF0FF', 0.5) }}><Text style={{ fontFamily: F.black, fontSize: 10, color: '#7CF0FF', letterSpacing: 0.6 }}>{tx('FLIGHT')} · {hud.alt ?? 0} m</Text></View> : null}
        {!drive && hud?.waterPosture && hud.waterPosture !== 'dry' ? (
          <View testID="world-water-mode" style={{ paddingHorizontal: 8, paddingVertical: 2, borderRadius: 8, backgroundColor: 'rgba(6,28,48,0.78)', borderWidth: 1, borderColor: hexA('#38E8FF', 0.65) }}>
            <Text style={{ fontFamily: F.black, fontSize: 10, color: '#7CF0FF', letterSpacing: 0.6 }}>
              🌊 {hud.underwater ? 'DIVING' : hud.swimming ? 'SWIMMING' : hud.waterPosture.toUpperCase() + ' WADE'} · {(hud.waterDepth ?? 0).toFixed(1)}m
            </Text>
          </View>
        ) : null}
        {drive && hud?.inBoat ? (
          <View testID="world-boat-mode" style={{ paddingHorizontal: 8, paddingVertical: 2, borderRadius: 8, backgroundColor: 'rgba(6,28,48,0.78)', borderWidth: 1, borderColor: hexA('#38E8FF', 0.65) }}>
            <Text style={{ fontFamily: F.black, fontSize: 10, color: '#7CF0FF', letterSpacing: 0.6 }}>🚤 WATERCRAFT</Text>
          </View>
        ) : null}
        {mtnAct ? <View style={{ paddingHorizontal: 10, paddingVertical: 4, borderRadius: 10, backgroundColor: 'rgba(16,12,32,0.88)', marginBottom: 4, borderWidth: 1, borderColor: mtnAct.act.color }}><Text style={{ fontFamily: F.black, fontSize: 11.5, color: '#FFD23F' }}>🏁 {mtnAct.act.name} · CP {mtnAct.idx + 1}/{mtnAct.act.checkpoints.length} · {mtnAct.left}s</Text></View> : nearMtnAct ? <Pressable onPress={() => { setMtnAct({ act: nearMtnAct, idx: 0, left: nearMtnAct.timeLimitSec }); const cp = nearMtnAct.checkpoints[0]; scene?.setMountainCheckpoint?.({ x: cp.x, z: cp.z, r: cp.r, color: nearMtnAct.color }); toast(`Started ${nearMtnAct.name}!`); }} style={{ paddingHorizontal: 10, paddingVertical: 5, borderRadius: 12, backgroundColor: 'rgba(16,28,22,0.92)', marginBottom: 4, borderWidth: 1.5, borderColor: nearMtnAct.color }}><Text style={{ fontFamily: F.black, fontSize: 11, color: '#fff' }}>🏁 START {nearMtnAct.name.toUpperCase()} (+{money(nearMtnAct.reward)})</Text></Pressable> : null}
        {drive ? <View style={{ paddingHorizontal: 10, paddingVertical: 3, borderRadius: 10, backgroundColor: 'rgba(10,14,30,0.7)', alignSelf: 'center' }}><Text testID="world-speed" style={{ fontFamily: F.black, fontSize: 15, color: '#fff' }}>{hud?.speedKmh ?? 0} km/h</Text></View> : null}
        <Stick getInput={() => scene?.input} size={stickSize} />
      </View>
      <View pointerEvents="box-none" style={{ position: 'absolute', right: 12, bottom: ins.bottom + 16, width: 172, height: 190 }}>
          {/* t967u: right stick (vertical) only while flying: replaces the old up / down buttons; left of BOOST, clear of EXIT */}
          {hud?.flying ? <View style={{ position: 'absolute', right: 88, bottom: 0 }}><Stick kind="lift" size={liftSize} testID="world-lift-stick" getInput={() => scene?.input} /></View> : null}
          {hud?.msg ? <View style={{ position: 'absolute', right: 0, top: -34, paddingHorizontal: 10, paddingVertical: 4, borderRadius: 10, backgroundColor: 'rgba(10,14,30,0.85)' }}><Text testID="world-msg" style={{ fontFamily: F.body, fontSize: 12, color: '#fff' }}>{tx(hud.msg)}</Text></View> : null}
          {/* Use: pops up only next to something you can use, labelled for it */}
          {hud?.interact && !(hud.flying && (hud.alt ?? 0) > 3.5) ? <View style={{ position: 'absolute', right: drive ? 84 : 150, bottom: drive ? (frame.tablet ? 102 : 92) : 0, alignItems: 'flex-end' }}><RoundBtn testID="world-interact" glyph={USE_GLYPH[ik ?? 'car'] ?? '✋'} label={tx(hud.interact.label)} glow={ik === 'hunt' ? '#FFD23F' : ik === 'pickup' || ik === 'drop' || ik === 'board' ? '#FF3FD0' : '#4CD07D'} size={70} wide={118} onPress={() => { scene?.interact(); haptic('tap'); }} /></View> : null}
          <View style={{ position: 'absolute', right: drive ? 0 : 84, bottom: 0 }}>
            <RoundBtn testID="world-boost" glyph={drive ? '🔥' : '🏃'} label={drive && (hud?.coolLeft ?? 0) > 0 ? `${Math.ceil(hud!.coolLeft)}s` : drive ? tx('BOOST') : hud?.swimming ? tx('SWIM+') : tx('RUN')} size={btnBoost} glow={(hud?.boostLeft ?? 0) > 0 ? GOLD : undefined}
              onDown={() => { if (inp) inp.boost = true; }} onUp={() => { if (inp) inp.boost = false; }} /></View>
          <View style={{ position: 'absolute', right: 0, bottom: 0 }}>
            {/* t943u: no BRAKE button: letting go of the stick (or pulling it back) slows the car */}
            {drive ? null : hud?.swimming ? (
              hud.underwater ? (
                <RoundBtn testID="world-surface" glyph="⬆" label={tx('SURFACE')} size={btnJump} glow="#38E8FF" onDown={() => { if (inp) inp.surface = true; }} onUp={() => { if (inp) inp.surface = false; }} />
              ) : hud.canDive ? (
                <RoundBtn testID="world-dive" glyph="🤿" label={tx('DIVE')} size={btnJump} glow="#00D4FF" onDown={() => { if (inp) inp.dive = true; }} onUp={() => { if (inp) inp.dive = false; }} />
              ) : null
            ) : <RoundBtn testID="world-jump" glyph="⤒" label={tx('JUMP')} size={btnJump} glow={CYAN} onDown={() => { if (inp) inp.jump = true; }} />}</View>
          {!drive && hud?.underwater ? <View style={{ position: 'absolute', right: 4, bottom: frame.tablet ? 102 : 92 }}><RoundBtn testID="world-dive-deeper" glyph="⬇" label={tx('DIVE')} size={btnExit} glow="#00B8FF" onDown={() => { if (inp) inp.dive = true; }} onUp={() => { if (inp) inp.dive = false; }} /></View> : null}
          {!drive && hud?.canClimbOut && !hud.underwater ? <View style={{ position: 'absolute', right: 4, bottom: frame.tablet ? 102 : 92 }}><RoundBtn testID="world-climb-out" glyph="🪜" label={tx('CLIMB')} size={btnExit} glow={GREEN} onPress={() => { scene?.climbOut(); haptic('tap'); }} /></View> : null}
          {drive ? <View style={{ position: 'absolute', right: 4, bottom: frame.tablet ? 102 : 92 }}><RoundBtn testID="world-exit" glyph="🚪" label={tx('EXIT')} size={btnExit} onPress={() => scene?.exitVehicle()} /></View> : null}
          {drive && hud?.police ? <View style={{ position: 'absolute', right: 4, bottom: frame.tablet ? 172 : 158 }}><RoundBtn testID="world-siren" glyph={hud.siren === 1 ? '🚨' : hud.siren === 2 ? '🔇' : hud.emergency === 'fire' ? '🚒' : hud.emergency === 'ambulance' ? '🚑' : '🚓'} label={hud.siren === 1 ? tx('ON') : hud.siren === 2 ? tx('MUTED') : tx('SIREN')} size={52} glow={hud.siren ? '#ff3344' : undefined} onPress={() => scene?.toggleSiren()} /></View> : null}
      </View>
      {drive && quickRepairCost > 0 ? <View pointerEvents="box-none" style={{ position: 'absolute', left: 16, right: 16, bottom: ins.bottom + (hud?.dead ? 268 : hud?.interact ? 206 : 168), alignItems: 'center' }}><Btn small testID="world-quick-repair" title={`🔧 REPAIR · ${money(quickRepairCost)}`} color={wallet.cash >= quickRepairCost ? GREEN : GOLD} onPress={() => { void doQuickRepair(); }} /></View> : null}
      {drive && hud?.dead ? <View pointerEvents="box-none" style={{ position: 'absolute', left: 16, right: 16, bottom: ins.bottom + 216, alignItems: 'center' }}><Btn testID="world-tow" title={tx('ENGINE WRECKED · TOW TO GARAGE')} color={MAG} onPress={() => { scene?.tow(); haptic('tap'); }} /></View> : null}

      {sheet === 'garage' ? (
        <View style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(6,3,18,0.72)', paddingTop: top + 40, paddingHorizontal: 12, paddingBottom: ins.bottom + 12, zIndex: 40 }]}>
          <Glass testID="world-garage-sheet" color={CYAN} style={{ flex: 1, width: '100%', maxWidth: 680, alignSelf: 'center', padding: 12 }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}><View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}><Text style={{ fontFamily: F.black, fontSize: 18, color: '#fff' }}>{tx('World Garage')}</Text><Pressable testID="world-customize-toggle" onPress={() => { setVehCustom(loadVehicleCustom(activeVehId)); setCustomOpen((v) => !v); }} style={{ paddingHorizontal: 9, paddingVertical: 4, borderRadius: 10, backgroundColor: customOpen ? 'rgba(34,230,255,0.28)' : 'rgba(255,255,255,0.1)', borderWidth: 1, borderColor: HC.cyan }}><Text style={{ fontFamily: F.hud, fontSize: 10.5, color: '#fff' }}>🎨 {customOpen ? tx('Vehicles') : tx('Customize 3D')}</Text></Pressable></View><View style={{ flexDirection: 'row', gap: 8 }}>{IS_PREVIEW && !previewUnlocked ? <Btn small testID="world-garage-unlockall" title={tx('🔓 Unlock All')} color={GOLD} onPress={unlockAllPreview} /> : null}<Btn small title={tx('Close')} color={PURPLE} onPress={() => { setSheet('none'); setAtShop(false); }} /></View></View>
            {dmg && vNow && drive ? <View testID="world-condition" style={{ marginTop: 8, padding: 10, borderRadius: 12, backgroundColor: 'rgba(255,255,255,0.05)' }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}><Text style={{ fontFamily: F.black, fontSize: 13, color: '#fff' }}>{vNow.name} · {tx('Condition')}</Text><Text testID="world-condition-value" style={{ fontFamily: F.black, fontSize: 14, color: dmg.condition > 60 ? GREEN : dmg.condition > 30 ? GOLD : MAG }}>{Math.round(dmg.condition)}%</Text></View>
              <View style={{ height: 8, borderRadius: 4, backgroundColor: 'rgba(255,255,255,0.12)', marginTop: 6, overflow: 'hidden' }}><View style={{ width: `${dmg.condition}%`, height: '100%', backgroundColor: dmg.condition > 60 ? GREEN : dmg.condition > 30 ? GOLD : MAG }} /></View>
              <Text style={{ fontFamily: F.body, fontSize: 11, color: '#CFC4F2', marginTop: 4 }}>{dmgMode === 'performance' ? tx('Damage affects handling') : tx('Cosmetic damage only')}</Text>
              {(Object.keys(REPAIR_LABEL) as RepairKind[]).filter((k) => componentLevels(dmg)[k] > 0.001).map((k) => { const c = componentCost(dmg, k, vNow.tier ?? 0), m = componentMinutes(dmg, k), l = componentLevels(dmg)[k];
                return <View key={k} testID={`world-dmg-${k}`} style={{ flexDirection: 'row', alignItems: 'center', marginTop: 6 }}>
                  <Text style={{ flex: 1, fontFamily: F.body, fontSize: 11.5, color: '#fff' }}>{tx(REPAIR_LABEL[k])} <Text style={{ color: l > 0.6 ? MAG : l > 0.25 ? GOLD : '#CFC4F2' }}>{Math.round(l * 100)}%</Text> <Text style={{ color: '#9C92C4' }}>· {money(c)} · {m} {tx('min')}</Text></Text>
                  {atShop ? <Btn small testID={`world-repair-${k}`} title={tx('FIX')} color={CYAN} disabled={wallet.cash < c} onPress={() => doRepair([k], c, tx(REPAIR_LABEL[k]))} /> : null}</View>; })}
              {repairPrice > 0 ? (atShop ? <View style={{ marginTop: 8, flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                  {(['cosmetic', 'mechanical'] as const).map((g) => { const c = groupCost(dmg, g, vNow.tier ?? 0); return c > 0 ? <Btn key={g} small testID={`world-repair-${g}`} title={tx(g === 'cosmetic' ? 'COSMETIC · {amount}' : 'MECHANICAL · {amount}', { amount: money(c) })} color={PURPLE} disabled={wallet.cash < c} onPress={() => doRepair(REPAIR_GROUPS[g], c, tx(g === 'cosmetic' ? 'Cosmetic repair' : 'Mechanical repair'))} /> : null; })}
                  <Btn testID="world-repair" title={tx('FULL FACTORY REPAIR · {amount}', { amount: money(repairPrice) })} color={GREEN} disabled={wallet.cash < repairPrice} onPress={() => doRepair(null, repairPrice, tx('Full repair'))} /></View>
                : <Text style={{ fontFamily: F.body, fontSize: 11, color: GOLD, marginTop: 6 }}>{tx('Drive to your garage or a repair shop to fix it (full repair {amount}).', { amount: money(repairPrice) })}</Text>) : <Text style={{ fontFamily: F.body, fontSize: 11, color: GREEN, marginTop: 6 }}>{tx('Showroom fresh')}</Text>}
            </View> : null}
            {customOpen ? (
              <ScrollView style={{ marginTop: 10 }}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                  <Text style={{ fontFamily: F.hud, fontSize: 11, color: '#9EE8FF' }}>PAINT COLOR · {vNow?.name ?? activeVehId}</Text>
                  <Text style={{ fontFamily: F.hud, fontSize: 10, color: GREEN }}>✓ Auto-saved</Text>
                </View>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 12 }}>
                  {PAINT_SWATCHES.map((sw) => {
                    const on = vehCustom.paint === sw.hex;
                    return (
                      <Pressable key={sw.id} testID={'cust-paint-' + sw.id} onPress={() => applyAndSaveCustom({ ...vehCustom, paint: sw.hex })} style={{ paddingHorizontal: 10, paddingVertical: 6, borderRadius: 10, borderWidth: 1.5, borderColor: on ? HC.cyan : 'rgba(255,255,255,0.16)', backgroundColor: sw.hex ?? 'rgba(255,255,255,0.12)' }}>
                        <Text style={{ fontFamily: F.hud, fontSize: 10, color: sw.id === 'pearl' || sw.id === 'solar' ? '#111' : '#fff' }}>{sw.label}</Text>
                      </Pressable>
                    );
                  })}
                </View>
                <Text style={{ fontFamily: F.hud, fontSize: 11, color: '#9EE8FF', marginBottom: 6 }}>FINISH</Text>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 12 }}>
                  {FINISH_SWATCHES.map((sw) => {
                    const on = Math.abs(vehCustom.metallic - sw.metallic) < 0.08;
                    return (
                      <Pressable key={sw.id} testID={'cust-finish-' + sw.id} onPress={() => applyAndSaveCustom({ ...vehCustom, metallic: sw.metallic })} style={{ paddingHorizontal: 10, paddingVertical: 6, borderRadius: 10, borderWidth: 1.5, borderColor: on ? HC.cyan : 'rgba(255,255,255,0.16)', backgroundColor: on ? 'rgba(34,230,255,0.18)' : 'rgba(255,255,255,0.08)' }}>
                        <Text style={{ fontFamily: F.hud, fontSize: 10, color: '#fff' }}>{sw.label}</Text>
                      </Pressable>
                    );
                  })}
                </View>
                <Text style={{ fontFamily: F.hud, fontSize: 11, color: '#9EE8FF', marginBottom: 6 }}>RIM / ACCENT COLOR</Text>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 12 }}>
                  {RIM_SWATCHES.map((sw) => {
                    const on = vehCustom.rimColor === sw.hex;
                    return (
                      <Pressable key={sw.id} testID={'cust-rim-' + sw.id} onPress={() => applyAndSaveCustom({ ...vehCustom, rimColor: sw.hex })} style={{ paddingHorizontal: 10, paddingVertical: 6, borderRadius: 10, borderWidth: 1.5, borderColor: on ? HC.cyan : 'rgba(255,255,255,0.16)', backgroundColor: 'rgba(255,255,255,0.08)' }}>
                        <Text style={{ fontFamily: F.hud, fontSize: 10, color: '#fff' }}>{sw.label}</Text>
                      </Pressable>
                    );
                  })}
                </View>
                <Text style={{ fontFamily: F.hud, fontSize: 11, color: '#9EE8FF', marginBottom: 6 }}>UNDERGLOW &amp; AERO</Text>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 12 }}>
                  {UNDERGLOW_SWATCHES.map((sw) => {
                    const on = vehCustom.underglow === sw.hex;
                    return (
                      <Pressable key={sw.id} testID={'cust-glow-' + sw.id} onPress={() => applyAndSaveCustom({ ...vehCustom, underglow: sw.hex })} style={{ paddingHorizontal: 10, paddingVertical: 6, borderRadius: 10, borderWidth: 1.5, borderColor: on ? HC.gold : 'rgba(255,255,255,0.16)', backgroundColor: 'rgba(255,255,255,0.08)' }}>
                        <Text style={{ fontFamily: F.hud, fontSize: 10, color: sw.hex ?? '#fff' }}>{sw.label}</Text>
                      </Pressable>
                    );
                  })}
                  <Pressable testID="cust-spoiler" onPress={() => applyAndSaveCustom({ ...vehCustom, spoiler: !vehCustom.spoiler })} style={{ paddingHorizontal: 10, paddingVertical: 6, borderRadius: 10, borderWidth: 1.5, borderColor: vehCustom.spoiler ? HC.cyan : 'rgba(255,255,255,0.16)', backgroundColor: 'rgba(255,255,255,0.08)' }}>
                    <Text style={{ fontFamily: F.hud, fontSize: 10, color: '#fff' }}>GT Spoiler: {vehCustom.spoiler ? 'ON' : 'OFF'}</Text>
                  </Pressable>
                  <Pressable testID="cust-tint" onPress={() => applyAndSaveCustom({ ...vehCustom, windowTint: vehCustom.windowTint > 0.75 ? 0.42 : 0.88 })} style={{ paddingHorizontal: 10, paddingVertical: 6, borderRadius: 10, borderWidth: 1.5, borderColor: vehCustom.windowTint > 0.75 ? HC.cyan : 'rgba(255,255,255,0.16)', backgroundColor: 'rgba(255,255,255,0.08)' }}>
                    <Text style={{ fontFamily: F.hud, fontSize: 10, color: '#fff' }}>Tint: {vehCustom.windowTint > 0.75 ? 'Limo' : 'Light'}</Text>
                  </Pressable>
                </View>
              </ScrollView>
            ) : (
              <ScrollView style={{ marginTop: 8 }}>
                <View testID="world-garage-slots" style={{ marginBottom: 12, padding: 10, borderRadius: 12, backgroundColor: 'rgba(15, 23, 42, 0.72)', borderWidth: 1, borderColor: 'rgba(34,230,255,0.32)' }}>
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                    <Text style={{ fontFamily: F.black, fontSize: 12.5, color: '#7DD3FC', letterSpacing: 0.6 }}>🏠 SAVED GARAGE SLOTS (6 FAVORITES)</Text>
                    <Text style={{ fontFamily: F.hud, fontSize: 10, color: '#94a3b8' }}>Auto-saved</Text>
                  </View>
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                    {garageSlots.map((entry, idx) => (
                      <View key={idx} style={{ width: '48%', minWidth: 145, padding: 8, borderRadius: 10, backgroundColor: 'rgba(255,255,255,0.05)', borderWidth: 1, borderColor: entry ? 'rgba(76,208,125,0.45)' : 'rgba(255,255,255,0.12)', gap: 4 }}>
                        <Text style={{ fontFamily: F.black, fontSize: 11, color: entry ? '#fff' : '#94a3b8' }}>
                          Slot {idx + 1}: {entry ? (WORLD_VEHICLE_BY_ID[entry.vehicleId]?.name ?? entry.vehicleId) : 'Empty'}
                        </Text>
                        <View style={{ flexDirection: 'row', gap: 6, marginTop: 2 }}>
                          {entry ? (
                            <>
                              <Pressable onPress={() => handleRetrieveGarageSlot(entry)} style={{ flex: 1, alignItems: 'center', paddingVertical: 4, borderRadius: 6, backgroundColor: 'rgba(76,208,125,0.25)' }}>
                                <Text style={{ fontFamily: F.black, fontSize: 10, color: '#86EFAC' }}>DRIVE</Text>
                              </Pressable>
                              <Pressable onPress={() => setGarageSlots(clearGarageSlot(idx))} style={{ paddingHorizontal: 8, paddingVertical: 4, borderRadius: 6, backgroundColor: 'rgba(255,59,92,0.22)' }}>
                                <Text style={{ fontFamily: F.black, fontSize: 10, color: '#FF99AA' }}>✕</Text>
                              </Pressable>
                            </>
                          ) : (
                            <Pressable onPress={() => handleStoreGarageSlot(idx)} style={{ flex: 1, alignItems: 'center', paddingVertical: 4, borderRadius: 6, backgroundColor: 'rgba(34,230,255,0.2)' }}>
                              <Text style={{ fontFamily: F.black, fontSize: 10, color: '#7DD3FC' }}>+ STORE CURRENT</Text>
                            </Pressable>
                          )}
                        </View>
                      </View>
                    ))}
                  </View>
                </View>
                {tierTable().map((t) => <VehicleTier key={t.tier} t={t} nw={nw.netWorth} vehicle={vehicle} pick={pickVehicle} owned={ownedExtras} cash={wallet.cash} buy={buyExtra} shop={!!dealer} />)}
              </ScrollView>
            )}
          </Glass>
        </View>) : null}
      {dealer && sheet === 'none' ? (
        <View pointerEvents="box-none" style={{ position: 'absolute', left: 12, right: 12, bottom: ins.bottom + 210, alignItems: 'center' }}>
          <Glass testID="world-dealer-panel" color={GOLD} style={{ width: '100%', maxWidth: 440, padding: 12, maxHeight: 260 }}>
            <Text style={[{ fontFamily: F.black, fontSize: 17, color: GOLD }, textGlow(GOLD, 6)]}>{dealer.name.toUpperCase()}</Text>
            <Text style={{ fontFamily: F.body, fontSize: 11, color: '#CFC4F2', marginBottom: 4 }}>{tx('Showroom: inspect the cars, then take an unlocked one for a drive.')}</Text>
            <ScrollView>{dealer.tiers.map((ti) => tierTable().filter((t) => t.tier === ti).map((t) => <VehicleTier key={ti} t={t} nw={nw.netWorth} vehicle={vehicle} pick={pickVehicle} owned={ownedExtras} cash={wallet.cash} buy={buyExtra} shop />))}</ScrollView>
          </Glass>
        </View>) : null}
      {act.hunt ? <HuntSheet hunt={act.hunt} reveal={act.reveal} ledger={act.ledger} top={top} onGuess={(g) => act.guess(act.hunt!, g)} onClose={() => { act.setHunt(null); act.setReveal(null); }} /> : null}
      {act.board ? <JobBoard district={act.board} vehicle={vNow} owned={ownedVehicles} ledger={act.ledger} active={act.job?.id ?? null} top={top} onAccept={(c) => { if (act.accept(c)) sfx('tap'); }} onClose={() => act.setBoard(null)} /> : null}
      {sheet === 'wallet' ? <WalletSheet wallet={wallet} ledger={act.ledger} top={top} nwSource={WORLD_MONEY_LIVE ? tx('World earnings count on the leaderboard. Spending lowers your cash, never your lifetime earnings.') : IS_PREVIEW ? tx('Preview: World earnings are kept on this device and never sent to the live leaderboard.') : tx('World earnings are saved on this device.')} onClose={() => setSheet('none')} /> : null}
      {sheet === 'graphics' ? (
        <View style={{ position: 'absolute', left: 12, right: 12, top: top + 6, bottom: ins.bottom + 14, zIndex: 40 }}>
          <Glass testID="world-graphics-sheet" color={CYAN} style={{ flex: 1, width: '100%', maxWidth: 680, alignSelf: 'center', padding: 14 }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
              <Text style={{ fontFamily: F.black, fontSize: 18, color: '#fff' }}>🎨 {tx('Graphics Settings')}</Text>
              <Btn small testID="world-graphics-close" title={tx('Done')} color={PURPLE} onPress={() => setSheet('none')} />
            </View>
            <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ gap: 12, paddingBottom: 12 }}>
              <View>
                <Text style={{ fontFamily: F.hud, fontSize: 11, color: '#9BD6F2', marginBottom: 6 }}>{tx('PRESET')}</Text>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                  {(['auto', 'low', 'medium', 'high', 'ultra'] as GfxPreset[]).map((p) => {
                    const active = gfx.preset === p;
                    return (
                      <Pressable
                        key={p}
                        testID={`gfx-preset-${p}`}
                        onPress={() => updateGfx({ ...GFX_PRESETS[p] })}
                        style={{ paddingHorizontal: 11, paddingVertical: 8, borderRadius: 10, borderWidth: 1.5, borderColor: active ? CYAN : 'rgba(255,255,255,0.2)', backgroundColor: active ? 'rgba(34,230,255,0.25)' : 'rgba(255,255,255,0.06)' }}
                      >
                        <Text style={{ fontFamily: F.black, fontSize: 12, color: active ? '#fff' : '#CFC4F2' }}>{p.toUpperCase()}</Text>
                      </Pressable>
                    );
                  })}
                </View>
                {(() => {
                  const rt = scene?.getResolvedTier?.() ?? resolveGfxTier(gfx.preset, 'medium');
                  const sp = GFX_PROFILE_SPECS[rt];
                  return (
                    <Text style={{ fontFamily: F.body, fontSize: 10.5, color: '#9BD6F2', marginTop: 6 }}>
                      {gfx.preset === 'auto' ? `Auto → ${rt.toUpperCase()} · ` : ''}
                      {`DPR ${sp.dprCap}x · Shadow ${sp.shadowMapSize || 'Off'} · AO ${sp.aoQuality} · AA ${sp.aaMode.toUpperCase()} · Foliage ${Math.round(sp.foliageDensity * 100)}%`}
                    </Text>
                  );
                })()}
              </View>

              <View style={{ flexDirection: 'row', gap: 12, flexWrap: 'wrap' }}>
                <View style={{ flex: 1, minWidth: 140 }}>
                  <Text style={{ fontFamily: F.hud, fontSize: 11, color: '#9BD6F2', marginBottom: 6 }}>{tx('FPS TARGET')}</Text>
                  <View style={{ flexDirection: 'row', gap: 6 }}>
                    {([30, 60] as const).map((fps) => {
                      const active = gfx.fpsTarget === fps;
                      return (
                        <Pressable
                          key={fps}
                          testID={`gfx-fps-${fps}`}
                          onPress={() => updateGfx({ ...gfx, fpsTarget: fps })}
                          style={{ flex: 1, alignItems: 'center', paddingVertical: 8, borderRadius: 10, borderWidth: 1.5, borderColor: active ? GREEN : 'rgba(255,255,255,0.2)', backgroundColor: active ? 'rgba(34,197,94,0.25)' : 'rgba(255,255,255,0.06)' }}
                        >
                          <Text style={{ fontFamily: F.black, fontSize: 12, color: '#fff' }}>{fps} FPS</Text>
                        </Pressable>
                      );
                    })}
                  </View>
                </View>
                <View style={{ flex: 1, minWidth: 160 }}>
                  <Text style={{ fontFamily: F.hud, fontSize: 11, color: '#9BD6F2', marginBottom: 6 }}>{tx('TEXTURE QUALITY')}</Text>
                  <View style={{ flexDirection: 'row', gap: 6 }}>
                    {(['low', 'medium', 'high'] as TextureQuality[]).map((tq) => {
                      const active = gfx.textureQuality === tq;
                      return (
                        <Pressable
                          key={tq}
                          testID={`gfx-tex-${tq}`}
                          onPress={() => updateGfx({ ...gfx, textureQuality: tq })}
                          style={{ flex: 1, alignItems: 'center', paddingVertical: 8, borderRadius: 10, borderWidth: 1.5, borderColor: active ? GOLD : 'rgba(255,255,255,0.2)', backgroundColor: active ? 'rgba(245,158,11,0.25)' : 'rgba(255,255,255,0.06)' }}
                        >
                          <Text style={{ fontFamily: F.black, fontSize: 11, color: '#fff' }}>{tq.toUpperCase()}</Text>
                        </Pressable>
                      );
                    })}
                  </View>
                </View>
              </View>

              <View>
                <Text style={{ fontFamily: F.hud, fontSize: 11, color: '#9BD6F2', marginBottom: 6 }}>{tx('EFFECTS & RENDERING')}</Text>
                <View style={{ gap: 6 }}>
                  {([
                    ['shadows', 'Shadows', 'Real-time soft PCF sun & vehicle shadows'],
                    ['reflections', 'Reflections', 'PMREM skybox & wet-asphalt clearcoat sheen'],
                    ['bloom', 'Bloom', 'Selective HDR glow on neon signage & lights'],
                    ['ambientOcclusion', 'Ambient Occlusion', 'Contact depth shading & ground contrast'],
                    ['antiAliasing', 'Anti-Aliasing', 'Smooth MSAA edges across vehicles & skyline'],
                    ['weather', 'Weather', 'Dynamic rain, storm clouds & wet roads'],
                    ['particles', 'Particles', 'Tire smoke, sparks, exhaust & rain splash'],
                    ['dynamicLighting', 'Dynamic Lighting', 'Neon storefronts, pools & headlights'],
                  ] as const).map(([key, label, desc]) => {
                    const on = gfx[key];
                    return (
                      <Pressable
                        key={key}
                        testID={`gfx-toggle-${key}`}
                        onPress={() => updateGfx({ ...gfx, [key]: !on })}
                        style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 10, paddingVertical: 8, borderRadius: 10, backgroundColor: 'rgba(255,255,255,0.06)', borderWidth: 1, borderColor: on ? 'rgba(34,230,255,0.45)' : 'rgba(255,255,255,0.12)' }}
                      >
                        <View style={{ flex: 1, paddingRight: 8 }}>
                          <Text style={{ fontFamily: F.black, fontSize: 12.5, color: '#fff' }}>{tx(label)}</Text>
                          <Text style={{ fontFamily: F.body, fontSize: 10.5, color: '#B4AACF' }}>{tx(desc)}</Text>
                        </View>
                        <View style={{ paddingHorizontal: 10, paddingVertical: 4, borderRadius: 8, backgroundColor: on ? 'rgba(34,230,255,0.3)' : 'rgba(255,255,255,0.1)' }}>
                          <Text style={{ fontFamily: F.black, fontSize: 11, color: on ? CYAN : '#9C92C4' }}>{on ? 'ON' : 'OFF'}</Text>
                        </View>
                      </Pressable>
                    );
                  })}
                </View>
              </View>
            </ScrollView>
          </Glass>
        </View>
      ) : null}
      {sheet === 'menu' ? <Menu top={top - 40} onClose={() => setSheet('none')} items={[
        ...(IS_PREVIEW && !previewUnlocked ? [{ id: 'unlock-all', glyph: '🔓', label: tx('Unlock All (Preview)'), onPress: () => { unlockAllPreview(); setSheet('none'); } }] : []),
        { id: 'garage', glyph: '🚗', label: tx('Garage'), onPress: () => { setAtShop(false); setSheet('garage'); } },
        { id: 'map', glyph: '🗺', label: tx('Map'), onPress: () => setSheet('map') },
        { id: 'wallet', glyph: '💰', label: tx('Wallet & history'), onPress: () => setSheet('wallet') },
        { id: 'camera', glyph: '🎥', label: tx('Camera'), value: cam === 'regular' ? tx('Chase') : cam === 'far' ? tx('Far') : (hud?.mode === 'drive' ? tx('Cockpit') : tx('Close')), onPress: () => { scene?.cycleCamera(); } },
        { id: 'time', glyph: tod === 'day' ? '☀' : tod === 'sunset' ? '🌇' : '🌙', label: tx('Time of day'), value: tx(tod === 'day' ? 'Day' : tod === 'sunset' ? 'Sunset' : 'Night'), onPress: () => { todClicked.current = true; setTod(tod === 'day' ? 'sunset' : tod === 'sunset' ? 'night' : 'day'); } },
        { id: 'graphics', glyph: '🎨', label: tx('Graphics Settings'), value: (gfx.preset === 'auto' ? 'AUTO (' + (scene?.getResolvedTier?.() ?? 'MED').toUpperCase() + ')' : gfx.preset.toUpperCase()) + ' · ' + gfx.fpsTarget + ' FPS', onPress: () => setSheet('graphics') },
        { id: 'north', glyph: '🧭', label: tx('Minimap'), value: northUp ? tx('North up') : tx('Heading up'), onPress: () => setNorthUp(!northUp) },
        { id: 'damage', glyph: '🔧', label: tx('Damage'), value: dmgMode === 'performance' ? tx('Affects handling') : tx('Cosmetic'), onPress: () => setDmgMode(dmgMode === 'performance' ? 'cosmetic' : 'performance') },
        ...(race.active ? [] : [{ id: 'race', glyph: '🏁', label: tx('Speedway'), onPress: () => { setSheet('none'); race.openKiosk(false); } }]),
        ...(race.active || runner.active ? [] : [{ id: 'runner', glyph: '🏃', label: tx('Road to Riches Run'), onPress: () => { setSheet('none'); runner.start(); } }]),
        ...(act.job ? [{ id: 'cancel-job', glyph: '✖', label: tx('Cancel delivery job'), onPress: () => { act.cancel(); setSheet('none'); } }] : []),
      ]} /> : null}
      {sheet === 'pause' ? <PauseMenu top={top} onResume={() => setSheet('none')} items={[
        { id: 'home', glyph: '🏠', label: tx('Home'), sub: tx('Road map + all modes'), color: HC.purple, onPress: () => leave(() => go('map', { reset: true })) },
        { id: 'road', glyph: '🛣', label: tx('Road to Riches'), sub: tx('Type the price'), color: HC.mag, onPress: () => leave(() => go('road')) },
        { id: 'daily', glyph: '📅', label: tx('Daily Ladder'), sub: tx("Today's run"), color: HC.gold, onPress: () => leave(() => actions.startRun('daily')) },
        { id: 'hol', glyph: '↕', label: tx('Higher or Lower'), sub: tx('Mini game'), color: HC.green, onPress: () => leave(() => go('hol')) },
        { id: 'showdown', glyph: '⚡', label: tx('Showdown 1v1'), sub: tx('Play a friend'), color: HC.gold, onPress: () => leave(() => go('showdown')) },
        { id: 'challenges', glyph: '🏆', label: tx('Challenges'), sub: tx("Today's set"), color: HC.cyan, onPress: () => leave(() => go('challenges')) },
        { id: 'minigames', glyph: '🎲', label: tx('Mini Games'), sub: tx('Every other mode'), color: HC.cyan, onPress: () => leave(() => go('minigames')) },
        ...(IS_PREVIEW && !previewUnlocked ? [{ id: 'unlock-all', glyph: '🔓', label: tx('Unlock All'), sub: tx('Preview test mode'), color: HC.gold, onPress: () => { unlockAllPreview(); setSheet('none'); } }] : []),
        { id: 'garage', glyph: '🚗', label: tx('Garage'), sub: tx('Your World cars'), color: HC.cyan, onPress: () => { setAtShop(false); setSheet('garage'); } },
        { id: 'graphics', glyph: '🎨', label: tx('Graphics Settings'), sub: gfx.preset.toUpperCase() + ' · ' + gfx.fpsTarget + ' FPS', color: HC.cyan, onPress: () => setSheet('graphics') },
        { id: 'settings', glyph: '⚙', label: tx('Settings'), color: HC.purple, onPress: () => leave(() => go('settings')) },
      ]} /> : null}
      {sheet === 'map' ? <WorldMap top={top} title={district.name} street={street || tx('Off-road')} cash={money(wallet.cash)} state={() => frameState.current()} onClose={() => setSheet('none')}
        onWaypoint={(p) => setWp(p)} myRoute={wp ? { dist: routes.myLen || (hud ? Math.hypot(hud.x - wp.x, hud.z - wp.z) : 0) } : null}
        mission={act.target && act.objective ? { label: act.objective, dist: routes.missionLen } : null} onBackToMission={() => { setWp(null); setSheet('none'); }} /> : null}
      </View>
      {/* t983u: no in-game 'loading more of the city' bar: the loading screen holds until the spawn area is ready, far cells stream silently */}
      {fatal ? (
        <View testID="world-fatal" style={{ position: 'absolute', left: 0, top: 0, right: 0, bottom: 0, backgroundColor: 'rgba(7,3,26,0.92)', alignItems: 'center', justifyContent: 'center', padding: 28, zIndex: 90 }}>
          <Text style={[{ fontFamily: F.black, fontSize: 24, color: '#fff', textAlign: 'center' }, textGlow(PURPLE, 14)]}>{tx('The 3D view could not start')}</Text>
          <Text testID="world-fatal-reason" style={{ fontFamily: F.body, fontSize: 13, color: '#CFC4F2', textAlign: 'center', marginTop: 10, maxWidth: 360 }}>{fatal}</Text>
          <Text style={{ fontFamily: F.body, fontSize: 12.5, color: '#CFC4F2', textAlign: 'center', marginTop: 8, maxWidth: 360 }}>{tx('Your progress is safe. Try again, or use lower graphics (best for older phones and weak connections).')}</Text>
          <Pressable testID="world-fatal-retry" onPress={() => retry3d(false)} style={{ marginTop: 16, paddingVertical: 12, paddingHorizontal: 28, borderRadius: 16, borderWidth: 2, borderColor: HC.green, backgroundColor: hexA(HC.green, 0.25) }}><Text style={{ fontFamily: F.black, fontSize: 16, color: '#fff' }}>{tx('TRY AGAIN')}</Text></Pressable>
          <Pressable testID="world-fatal-low" onPress={() => retry3d(true)} style={{ marginTop: 10, paddingVertical: 12, paddingHorizontal: 28, borderRadius: 16, borderWidth: 2, borderColor: HC.cyan, backgroundColor: hexA(HC.cyan, 0.2) }}><Text style={{ fontFamily: F.black, fontSize: 16, color: '#fff' }}>{tx('LOWER GRAPHICS')}</Text></Pressable>
          <Pressable testID="world-fatal-home" onPress={() => { leavingWorldRef.current = true; go('map', { reset: true }); }} style={{ marginTop: 10, padding: 10 }}><Text style={{ fontFamily: F.black, fontSize: 13, color: '#CFC4F2' }}>{tx('Back to Home')}</Text></Pressable>
        </View>) : null}
      {!scene && !fatal ? (
        <View testID="world-loading" style={{ position: 'absolute', left: 0, top: 0, right: 0, bottom: 0, backgroundColor: '#07031a', alignItems: 'center', justifyContent: 'center', padding: 28, zIndex: 80 }}>
          <Text style={[{ fontFamily: F.black, fontSize: 38, color: '#fff', letterSpacing: 4 }, textGlow(PURPLE, 18)]}>PRICELIFE</Text>
          <Text style={[{ fontFamily: F.black, fontSize: 22, color: GOLD, letterSpacing: 6, marginBottom: 26 }, textGlow(GOLD, 10)]}>OPEN WORLD</Text>
          <View style={{ width: '100%', maxWidth: 420, height: 14, borderRadius: 8, backgroundColor: 'rgba(255,255,255,0.1)', overflow: 'hidden', borderWidth: 1, borderColor: hexA(PURPLE, 0.7) }}>
            <View testID="world-loading-bar" style={[{ width: `${Math.round(Math.min(1, load) * 100)}%`, height: '100%' }, { backgroundImage: 'linear-gradient(90deg,#B07BFF,#22A6FF,#FFD23F)' } as any]} />
          </View>
          <Text testID="world-loading-pct" style={{ fontFamily: F.black, fontSize: 14, color: '#fff', marginTop: 10 }}>{Math.round(Math.min(1, load) * 100)}%  ·  {loadLabel || tx('Starting…')}</Text>
          <Text style={{ fontFamily: F.body, fontSize: 12.5, color: '#CFC4F2', marginTop: 22, textAlign: 'center', maxWidth: 380 }}>{tx('Tip')}: {tx(tip)}</Text>
        </View>) : null}
    </View>
  );
}
