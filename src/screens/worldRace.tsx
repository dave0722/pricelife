/**
 * PRICELIFE WORLD Speedway (David t1025u): controller hook + all race UI. Logic lives in src/world/race*.ts (pure engine: raceSim,
 * config: raceConfig, records: raceRecords), 3D in trackScene.ts / raceRig.ts. WorldScreen only calls `useWorldRace`, renders `race.view`, merges
 * `race.pois` / `race.target` / `race.upcoming()` into the minimap and routes the 'kiosk' interaction to `race.openKiosk`.
 *
 * Flow: drive to the kiosk -> pick format -> REGISTER -> drive to your glowing grid slot (no teleport) -> hold still -> 5 lights
 * -> green -> race (5 AI on the same physics) -> results, prize, records. Money: preview = the local ledger; live = only the server
 * (raceConfig.WORLD_RACE_SERVER), otherwise "prize money coming soon". The client never writes wealth.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { View, Text, Pressable, ScrollView } from 'react-native';
import { F } from '../ui/theme';
import { hexA, boxGlow, textGlow } from '../ui/neon/kit';
import { sfx, haptic } from '../ui/feedback';
import { IS_PREVIEW } from '../config/preview';
import { t as tx } from '../i18n';
import type { WorldScene, WorldHud, WorldQuality } from '../world/scene';
import type { Poi } from '../world/mapDraw';
import type { Collider } from '../world/physics';
import { WORLD_VEHICLE_BY_ID } from '../world/vehicles';
import { track, HALF_W, WALL_OFF } from '../world/track';
import { trackSiteLabel } from '../world/trackSite';
import { RaceSim, raceVehicleProblem, type RCar } from '../world/raceSim';
import { createRig, pickModels, type Rig } from '../world/raceRig';
import type { TrackScene } from '../world/trackScene';
import { raceSound } from '../world/raceAudio';
import { RACE_FORMATS, RACE_FORMAT_ORDER, RACE_POINTS, AI_COUNT, WORLD_RACE_SERVER, payoutFor, unlocksChampionship, fmtRaceTime, ordinal, FULL_PER_DAY, HALF_PER_DAY, type RaceFormat } from '../world/raceConfig';
import { loadRaces, saveRaces, recordRace, championshipOpen, type RaceSave } from '../world/raceRecords';
import { WORLD_MONEY_LIVE, racesPaidToday, payFor, type Ledger } from '../world/economy';

const PURPLE = '#B07BFF', CYAN = '#22E6FF', MAG = '#FF3FD0', GOLD = '#FFD23F', LIME = '#9BFF3D', RACE_COLOR = '#B07BFF';
const headingOf = (dx: number, dz: number) => Math.atan2(-dx, -dz);
const fmt$ = (n: number) => `$${Math.round(n).toLocaleString('en-US')}`;

export type BookRace = (a: { ref: string; points: number; label: string; detail?: any; claim: { format: string; difficulty?: string; place: number; seconds: number; bestLap: number | null; expectPoints?: number } }) => Promise<{ ok: boolean; paid: number; reason?: string; capped?: boolean }>;
interface Row { id: string; name: string; color: string; isPlayer: boolean; place: number; lap: number; gap: number; best: number | null }
interface Result { place: number; time: number; penalty: number; total: number; bestLap: number | null; valid: boolean; order: { id: string; name: string; place: number; time: number | null }[]; prizePoints: number; prizeBase: number; prizeFactor: number; prizeAmount: number; paid: number | null; reward: 'paid' | 'soon' | 'duplicate' | 'none' | 'error' | 'stale' | 'pending'; newBest: boolean; previousBest: number | null; newBestLap: boolean; unlockedChamp: boolean; reason: string | null; capped?: boolean }
export interface RaceUi {
  stage: 'menu' | 'grid' | 'countdown' | 'racing' | 'results'; format: RaceFormat; laps: number;
  place: number; lap: number; seconds: number; speed: number; lights: number; slot: number; staged: boolean; stagedHint: string; slotDist: number; slotRel: number;
  gateDist: number; gateRel: number; gateNo: number; gateTotal: number; rows: Row[]; lastLap: number | null; bestLap: number | null; warn: 'wrong' | 'missed' | 'off' | null; penalty: number; finished: boolean; result: Result | null; go: number; kiosk: boolean;
}
const blankUi = (format: RaceFormat): RaceUi => ({ stage: 'menu', format, laps: RACE_FORMATS[format].laps, place: 0, lap: 0, seconds: 0, speed: 0, lights: 0, slot: 0, staged: false, stagedHint: '', slotDist: 0, slotRel: 0, gateDist: 0, gateRel: 0, gateNo: 0, gateTotal: 0, rows: [], lastLap: null, bestLap: null, warn: null, penalty: 0, finished: false, result: null, go: 0, kiosk: false });

export function useWorldRace(o: { scene: WorldScene | null; hud: WorldHud | null; quality: WorldQuality; unlocked: ReadonlySet<string>; toast: (m: string) => void; top: number; tablet: boolean; ins: number; ledger: Ledger; cash: number; bookRace: BookRace }) {
  const { scene, hud, toast, quality } = o;
  const cashRef = useRef(o.cash); cashRef.current = o.cash; const hudRef = useRef(hud); hudRef.current = hud; const ledgerRef = useRef(o.ledger); ledgerRef.current = o.ledger; const bookRef = useRef(o.bookRace); bookRef.current = o.bookRace;
  const sim = useRef<RaceSim | null>(null); const rig = useRef<Rig | null>(null); const stop = useRef<(() => void) | null>(null); const trk = useRef<TrackScene | null>(null);
  const [trkReady, setTrkReady] = useState(0);
  const [ui, setUi] = useState<RaceUi | null>(null); const uiRef = useRef<RaceUi | null>(null); uiRef.current = ui;
  const [save, setSaveS] = useState<RaceSave>(loadRaces); const saveRef = useRef(save); const setSave = (s: RaceSave) => { saveRef.current = s; setSaveS(s); saveRaces(s); };
  const pref = useRef<{ format: RaceFormat }>({ format: 'sprint' });
  const T = useMemo(() => track(), []);
  const kioskPt = useMemo(() => ({ x: T.kiosk.x - Math.sin(T.kiosk.h) * 7.2, z: T.kiosk.z - Math.cos(T.kiosk.h) * 7.2 }), [T]);
  useEffect(() => { if (IS_PREVIEW) (globalThis as any).__worldRace = () => ({ sim: sim.current, ui: uiRef.current, save: saveRef.current, trk: trk.current, T }); }); // preview QA only

  // the speedway itself: built once with the scene (re-built when quality changes), hidden when far away
  useEffect(() => { if (!scene) return; let off = false; let t: TrackScene | null = null;
    import('../world/trackScene').then(({ buildTrackScene }) => { if (off) return; t = buildTrackScene(scene, quality); trk.current = t; t.setBoard('SPEEDWAY TIMING', boardLines(saveRef.current, 'sprint')); setTrkReady((n) => n + 1); });
    return () => { off = true; t?.dispose(); if (trk.current === t) trk.current = null; }; }, [scene, quality]);
  // the kiosk beam (interaction point) in the city
  useEffect(() => { scene?.setExtraPois([{ id: 'kiosk-speedway', kind: 'kiosk' as const, x: kioskPt.x, z: kioskPt.z, color: GOLD, label: 'SPEEDWAY', r: 7, beam: 28 }]); }, [scene, kioskPt]);

  const cleanup = useCallback(() => { stop.current?.(); stop.current = null; rig.current?.dispose(); rig.current = null; sim.current = null; (globalThis as any).__raceCheer = false; trk.current?.showGate(null); trk.current?.highlightSlot(null); trk.current?.setLights(0); scene?.setRaceSafe(false); }, [scene]);
  useEffect(() => cleanup, [cleanup]);
  const exit = useCallback((why?: string) => { cleanup(); setUi(null); if (why) toast(why); trk.current?.setBoard('SPEEDWAY TIMING', boardLines(saveRef.current, pref.current.format)); }, [cleanup, toast]);

  const openKiosk = useCallback((here = true) => { if (sim.current) return; setUi({ ...blankUi(pref.current.format), kiosk: here }); haptic('tap'); }, []);
  const setChoice = (format: RaceFormat) => { pref.current = { format }; setUi((u) => (u && u.stage === 'menu' ? { ...u, format, laps: RACE_FORMATS[format].laps } : u)); };

  function problem(): string | null { const h = hudRef.current; return raceVehicleProblem(h ? WORLD_VEHICLE_BY_ID[h.vehicle] : undefined, h?.mode ?? 'foot', !!h?.dead); }
  const begin = useCallback((format: RaceFormat, teleportToSlot = false) => {
    const s = scene; const h = hudRef.current; if (!s || !h) return false;
    const pb = problem(); if (pb) { toast(tx(pb)); return false; }
    if (RACE_FORMATS[format].locked && !championshipOpen(saveRef.current)) { toast(tx('Finish on the podium in a Circuit Race to unlock the Championship')); return false; }
    cleanup(); s.setRaceSafe(true); const dm = s.dims(); const seed = (Date.now() ^ (Math.random() * 1e9)) >>> 0;
    const rs = new RaceSim({ format, vehicle: dm.vehicle, seed, hw: dm.hw, hl: dm.hl, models: pickModels(dm.vehicle.id, dm.vehicle.top, seed), statics: (x, z, r) => s.collidersNear(x, z, r) as Collider[] });
    sim.current = rs; rig.current = createRig(s, rs, trk.current); trk.current?.highlightSlot(rs.player.slot);
    const slot = T.grid[rs.player.slot]; if (teleportToSlot) s.teleport(slot.x, slot.z, slot.h);
    const raceId = `${Date.now().toString(36)}-${seed.toString(36)}`; let settled = false; let stagedT = 0, acc = 0, boardAcc = 0, prevSpeed = 0, offT = 0, goT = 0, finishCheer = 0;
    const snap = (stage: RaceUi['stage'], p: { x: number; z: number; heading: number; speed: number }, extra: Partial<RaceUi> = {}): RaceUi => {
      const pl = rs.player; const st = rs.stageCheck(p); const stand = rs.standings(); const lead = stand[0];
      const rows: Row[] = stand.map((c, i) => ({ id: c.id, name: c.name, color: c.color, isPlayer: c.isPlayer, place: i + 1, lap: Math.min(c.lap + 1, rs.laps), gap: i === 0 ? 0 : Math.max(0, (lead.cum - c.cum) / Math.max(12, lead.car.speed)), best: c.bestLap }));
      const ng = T.gates.length; const gi = ((pl.gateSeq) % ng) + 1; const gt = gi === ng ? T.pts[0] : T.gates[gi]; const gdx = gt.x - p.x, gdz = gt.z - p.z;
      const wasWarn: RaceUi['warn'] = pl.wrongT > 1.2 ? 'wrong' : pl.missed ? 'missed' : offT > 1.5 ? 'off' : null;
      return { ...(uiRef.current ?? blankUi(format)), stage, format, laps: rs.laps, place: rows.find((r) => r.isPlayer)!.place, lap: Math.min(pl.lap + 1, rs.laps), seconds: rs.t, speed: Math.round(Math.abs(p.speed) * 3.6), lights: rs.lights, slot: pl.slot, staged: st.ok, stagedHint: st.ok ? '' : st.dist > 3.2 ? 'Drive to the glowing slot' : Math.abs(p.speed) >= 3.5 ? 'Slow down and stop' : 'Line up with the track',
        slotDist: Math.round(st.dist), slotRel: headingOf(st.slot.x - p.x, st.slot.z - p.z) - p.heading, gateDist: Math.round(Math.hypot(gdx, gdz)), gateRel: headingOf(gdx, gdz) - p.heading, gateNo: Math.min(pl.gateSeq + 1, rs.gateTotal), gateTotal: rs.gateTotal, rows,
        lastLap: pl.lapTimes.length ? pl.lapTimes[pl.lapTimes.length - 1] : null, bestLap: pl.bestLap, warn: wasWarn, penalty: pl.penalty, finished: pl.finished, go: goT, kiosk: false, ...extra };
    };
    setUi(snap('grid', { x: h.x, z: h.z, heading: h.heading, speed: 0 })); haptic('tap');
    const off = s.addTicker((dt) => {
      if (sim.current !== rs) return; const p = s.pose();
      if (rs.phase === 'grid') { const st = rs.stageCheck(p); stagedT = st.ok ? stagedT + dt : 0; if (stagedT >= 1.0) { rs.beginCountdown(); haptic('tap'); } }
      rs.step(dt, { x: p.x, z: p.z, y: p.y, heading: p.heading, speed: p.speed }); rig.current?.update(dt);
      for (const e of rs.events) {
        if (e.e === 'light') { raceSound.light(); haptic('tap'); } else if (e.e === 'go') { raceSound.go(); haptic('success'); goT = 1.4; }
        else if (e.e === 'gate' && e.id === 'player') { raceSound.gate(); }
        else if (e.e === 'lap' && e.id === 'player') { raceSound.lap(); haptic('tap'); }
        else if (e.e === 'finish' && e.id === 'player') { raceSound.fanfare(rs.placeOf(rs.player) <= 3); haptic('success'); (globalThis as any).__raceCheer = true; finishCheer = 9; trk.current?.showGate(null); }
        else if ((e.e === 'missed' && e.id === 'player') || (e.e === 'wrongway' && e.on)) { raceSound.warn(); haptic('warning'); } }
      if (goT > 0) goT -= dt; if (finishCheer > 0) { finishCheer -= dt; if (finishCheer <= 0) (globalThis as any).__raceCheer = false; }
      // wall thump (player): a sudden loss of speed
      if (prevSpeed - p.speed > 5 && rs.phase === 'racing') { raceSound.thud(Math.min(4, Math.round((prevSpeed - p.speed) / 5))); haptic('heavy'); } prevSpeed = p.speed;
      // off the paved track (or stuck) -> offer "return to track"
      if (rs.phase === 'racing' && !rs.player.finished) { const bad = Math.abs(rs.player.lat) > WALL_OFF + 0.5 || (Math.abs(p.speed) < 1.2 && rs.t > 6); offT = bad ? offT + dt : 0; } else offT = 0;
      // checkpoint arches (t1032u): the next one + a faint preview of the one after, from the grid on (not only once the race is running)
      if ((rs.phase === 'grid' || rs.phase === 'countdown' || rs.phase === 'racing') && !rs.player.finished) {
        const ng = T.gates.length; const at = (seq: number) => { const gi = (seq % ng) + 1; const g = gi === ng ? T.pts[0] : T.gates[gi]; return { x: g.x, z: g.z, h: T.pts[(g as any).i ?? 0].h, final: gi === ng && Math.floor(seq / ng) === rs.laps - 1 }; };
        const n1 = at(rs.player.gateSeq); const n2 = n1.final ? null : at(rs.player.gateSeq + 1); trk.current?.showGate(n1, n1.final, n2, !!n2?.final);
      } else if (rs.phase === 'finished') trk.current?.showGate(null);
      boardAcc += dt; if (boardAcc > 1) { boardAcc = 0; if (rs.phase !== 'grid') trk.current?.setBoard(`LIVE · LAP ${Math.min(rs.player.lap + 1, rs.laps)}/${rs.laps}`, rs.standings().slice(0, 6).map((c, i) => ({ l: `${i + 1}. ${c.name}`, r: c.finished ? fmtRaceTime(c.finishT as number) : `L${Math.min(c.lap + 1, rs.laps)}`, c: c.isPlayer ? '#9BFF3D' : '#fff' }))); }
      acc += dt; const stage: RaceUi['stage'] = rs.phase === 'grid' ? 'grid' : rs.phase === 'countdown' ? 'countdown' : rs.phase === 'racing' ? 'racing' : 'results';
      if (rs.phase === 'finished' && rs.result && !settled) { settled = true; void settle(rs, raceId, p); return; }
      if (acc >= 0.12 && stage !== 'results') { acc = 0; setUi(snap(stage, p)); }
    });
    stop.current = off; return true;
  }, [scene, cleanup, toast, T]);

  async function settle(rs: RaceSim, raceId: string, p: { x: number; z: number; heading: number; speed: number }) {
    const res = rs.result!; const f = rs.setup.format; const pay = payoutFor(f, res.place, racesPaidToday(ledgerRef.current), cashRef.current);
    const base: Result = { place: res.place, time: res.time, penalty: res.penalty, total: res.total, bestLap: res.bestLap, valid: res.valid, order: res.order, prizePoints: pay.points, prizeBase: pay.base, prizeFactor: pay.factor, prizeAmount: pay.amount, paid: null, reward: res.valid ? 'pending' : 'none', newBest: false, previousBest: null, newBestLap: false, unlockedChamp: false, reason: res.valid ? null : tx('Too fast to be a valid run: no prize'), capped: false };
    const show = (r: Result) => setUi((u) => ({ ...(u ?? blankUi(f)), stage: 'results', result: r, place: r.place, finished: true, rows: u?.rows ?? [] }));
    show(base);
    let paid = 0, reward: Result['reward'] = res.valid ? 'pending' : 'none';
    if (res.valid) {
      const out = await bookRef.current({ ref: `speedway:${raceId}`, points: pay.points, label: `Speedway ${RACE_FORMATS[f].name} · ${ordinal(res.place)}`, detail: { format: f, place: res.place, seconds: Math.round(res.total * 100) / 100, factor: pay.factor }, claim: { format: f, place: res.place, seconds: res.total, bestLap: res.bestLap, expectPoints: pay.basePoints } });
      paid = out.paid; reward = out.ok ? 'paid' : out.reason === 'soon' ? 'soon' : out.reason === 'duplicate' ? 'duplicate' : out.reason === 'stale' ? 'stale' : 'error';
      if (out.capped) base.capped = true;
    }
    const rec = { id: raceId, at: Date.now(), format: f, place: res.place, total: res.total, bestLap: res.bestLap, prize: paid, vehicle: rs.setup.vehicle.id };
    const rr = recordRace(saveRef.current, rec, res.valid, unlocksChampionship(f, res.place)); setSave(rr.save);
    trk.current?.setBoard('YOUR BEST TIMES', boardLines(rr.save, f));
    show({ ...base, paid: reward === 'paid' ? paid : null, reward, newBest: rr.newBest, previousBest: rr.previousBest, newBestLap: rr.newBestLap, unlockedChamp: rr.unlockedChampionship, capped: base.capped });
    if (rr.unlockedChampionship) toast(tx('Championship unlocked!')); void p;
  }

  const restart = useCallback(() => { const u = uiRef.current; if (!u || !scene) return; stop.current?.(); if (!begin(u.format, true)) exit(); }, [begin, scene, exit]);
  const resetToTrack = useCallback(() => { const rs = sim.current; if (!rs || !scene || rs.phase !== 'racing' || rs.player.finished) return; const sp = rs.resetSpot(); scene.teleport(sp.x, sp.z, sp.heading); rs.player.car.x = sp.x; rs.player.car.z = sp.z; rs.player.car.heading = sp.heading; rs.addPenalty(); rs.realign(); toast(tx('Back on track: +3 s penalty')); haptic('warning'); }, [scene, toast]);
  // leaving the car (or it breaking) ends the race
  useEffect(() => { if (sim.current && hud && (hud.mode !== 'drive' || hud.dead) && sim.current.phase !== 'finished') exit(tx('Race cancelled')); }, [hud?.mode, hud?.dead]);
  useEffect(() => { if (sim.current && hud && hud.vehicle !== sim.current.setup.vehicle.id && sim.current.phase !== 'finished') exit(tx('Race cancelled: you changed vehicle')); }, [hud?.vehicle]);

  const active = !!ui && ui.stage !== 'menu';
  const nextGate = ui && ui.stage === 'racing' && sim.current ? (() => { const ng = T.gates.length; const gi = (sim.current!.player.gateSeq % ng) + 1; const g = gi === ng ? T.pts[0] : T.gates[gi]; return { x: g.x, z: g.z, color: gi === ng ? GOLD : CYAN }; })() : null;
  const slotT = ui && (ui.stage === 'grid' || ui.stage === 'countdown') ? { x: T.grid[ui.slot].x, z: T.grid[ui.slot].z, color: LIME } : null;
  const target = nextGate ?? slotT;
  const cx = (T.bbox.minX + T.bbox.maxX) / 2, cz = (T.bbox.minZ + T.bbox.maxZ) / 2;
  const pois = useMemo<Poi[]>(() => [{ x: cx, z: cz, glyph: '🏁', color: GOLD, label: tx('Speedway'), kind: 'race', pill: true }, { x: kioskPt.x, z: kioskPt.z, glyph: '📝', color: PURPLE, kind: 'race-kiosk' }], [cx, cz, kioskPt]);
  const upcoming = (): Poi[] => (ui && ui.stage === 'racing' && sim.current ? (() => { const ng = T.gates.length; const out: Poi[] = []; for (let k = 1; k <= 3; k++) { const gi = ((sim.current!.player.gateSeq + k) % ng) + 1; const g = gi === ng ? T.pts[0] : T.gates[gi]; out.push({ x: g.x, z: g.z, glyph: '•', color: CYAN, kind: 'race-cp' }); } return out; })() : []);
  const nearKiosk = !!hud && Math.hypot(hud.x - kioskPt.x, hud.z - kioskPt.z) < 40;

  const view = ui ? (ui.stage === 'menu'
    ? <KioskSheet ui={ui} save={save} ledger={o.ledger} cash={o.cash} vehicleProblem={problem()} nearKiosk={nearKiosk || ui.kiosk} top={o.top} tablet={o.tablet} onChoose={setChoice} onStart={() => { if (!begin(ui.format)) return; }} onClose={() => setUi(null)} />
    : <RaceHud ui={ui} top={o.top} tablet={o.tablet} onReset={resetToTrack} onRestart={restart} onExit={() => exit(ui.stage === 'results' ? undefined : tx('Race ended: no prize'))} onAgain={restart} />) : null;
  const objective = ui && ui.stage !== 'menu' ? (ui.stage === 'grid' ? `🏁 ${tx('Drive to your grid slot')}` : ui.stage === 'countdown' ? `🏁 ${tx('Get ready')}` : ui.stage === 'racing' ? `🏁 ${tx(RACE_FORMATS[ui.format].name)} · ${tx('lap')} ${ui.lap}/${ui.laps} · P${ui.place}` : `🏁 ${tx('Race finished')}`) : null;
  return { active, view, target, pois, upcoming, objective, openKiosk, trkReady, save, kioskPt };
}

function boardLines(s: RaceSave, f: RaceFormat) {
  const b = s.board[f] ?? []; const out: { l: string; r: string; c?: string }[] = [{ l: RACE_FORMATS[f].name.toUpperCase(), r: 'TOTAL', c: '#FFD23F' }];
  for (let i = 0; i < 4; i++) out.push({ l: `${i + 1}. ${b[i] ? `best lap ${b[i].bestLap ? fmtRaceTime(b[i].bestLap as number) : '--'}` : '--'}`, r: b[i] ? fmtRaceTime(b[i].total) : '--' });
  out.push({ l: `Best lap ever`, r: s.bestLap ? fmtRaceTime(s.bestLap.time) : '--', c: '#22E6FF' }); out.push({ l: `Races ${s.stats.races} · wins ${s.stats.wins}`, r: `podiums ${s.stats.podiums}`, c: '#B07BFF' });
  return out;
}

function Pill({ title, color, onPress, testID, big, disabled }: { title: string; color: string; onPress: () => void; testID: string; big?: boolean; disabled?: boolean }) {
  return <Pressable testID={testID} accessibilityRole="button" disabled={disabled} onPress={onPress} style={({ pressed }) => [{ paddingHorizontal: big ? 22 : 12, paddingVertical: big ? 13 : 6, minWidth: big ? 110 : 0, borderRadius: 999, borderWidth: 1.5, borderColor: color, backgroundColor: hexA(color, pressed ? 0.45 : 0.22), alignItems: 'center', opacity: disabled ? 0.4 : 1 }, !disabled && boxGlow(color, 8, 0.45)]}>
    <Text style={[{ fontFamily: F.black, fontSize: big ? 15 : 12, color: '#fff', letterSpacing: 0.6 }, textGlow(color, 6)]}>{title}</Text></Pressable>;
}
const Chip = ({ label, on, color, onPress, testID, disabled, sub }: { label: string; on: boolean; color: string; onPress: () => void; testID: string; disabled?: boolean; sub?: string }) => (
  <Pressable testID={testID} onPress={onPress} disabled={disabled} style={{ flex: 1, paddingVertical: 8, paddingHorizontal: 6, borderRadius: 14, borderWidth: 1.5, borderColor: on ? color : hexA(color, 0.35), backgroundColor: on ? hexA(color, 0.28) : 'rgba(255,255,255,0.04)', alignItems: 'center', opacity: disabled ? 0.45 : 1 }}>
    <Text style={[{ fontFamily: F.black, fontSize: 13, color: '#fff' }, on ? textGlow(color, 6) : null]}>{label}</Text>{sub ? <Text style={{ fontFamily: F.body, fontSize: 10, color: '#CFC4F2', marginTop: 1 }}>{sub}</Text> : null}</Pressable>);

function KioskSheet({ ui, save, ledger, cash, vehicleProblem, nearKiosk, top, tablet, onChoose, onStart, onClose }: { ui: RaceUi; save: RaceSave; ledger: Ledger; cash: number; vehicleProblem: string | null; nearKiosk: boolean; top: number; tablet: boolean; onChoose: (f: RaceFormat) => void; onStart: () => void; onClose: () => void }) {
  const [tab, setTab] = useState<'race' | 'records'>('race'); const f = RACE_FORMATS[ui.format]; const open = championshipOpen(save) || !f.locked;
  const pay = RACE_POINTS[ui.format].map((p) => payFor(p, cash)); const paid = racesPaidToday(ledger); const best = save.best[ui.format]; const soon = WORLD_MONEY_LIVE && !WORLD_RACE_SERVER;
  const can = nearKiosk && !vehicleProblem && open;
  return <View style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, alignItems: 'center', justifyContent: 'center', padding: 12, backgroundColor: 'rgba(6,3,18,0.72)', zIndex: 60 }}>
    <View testID="race-kiosk" style={[{ width: '100%', maxWidth: 460, maxHeight: '96%', borderRadius: 22, borderWidth: 2, borderColor: hexA(PURPLE, 0.9), backgroundColor: 'rgba(14,7,38,0.97)', overflow: 'hidden' }, boxGlow(PURPLE, 18, 0.6)]}>
      <View style={{ paddingTop: 12, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center' }}>
        <View style={{ flex: 1 }}><Text style={[{ fontFamily: F.black, fontSize: 11, color: GOLD, letterSpacing: 3 }, textGlow(GOLD, 6)]}>🏁 {tx('PRICELIFE SPEEDWAY')}</Text>
          <Text style={[{ fontFamily: F.black, fontSize: tablet ? 24 : 21, color: '#fff' }, textGlow(PURPLE, 10)]}>{tx('Race registration')}</Text></View>
        <Pill testID="race-close" title="✕" color={MAG} onPress={onClose} />
      </View>
      <View style={{ flexDirection: 'row', gap: 8, paddingHorizontal: 16, paddingTop: 8 }}>
        <Chip testID="race-tab-race" label={tx('Race')} on={tab === 'race'} color={PURPLE} onPress={() => setTab('race')} />
        <Chip testID="race-tab-records" label={tx('Records')} on={tab === 'records'} color={CYAN} onPress={() => setTab('records')} />
      </View>
      <ScrollView style={{ flexGrow: 0 }} contentContainerStyle={{ padding: 16, gap: 10 }}>
        {tab === 'race' ? <>
          <Text style={{ fontFamily: F.black, fontSize: 12, color: '#CFC4F2', letterSpacing: 1 }}>{tx('FORMAT')}</Text>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            {RACE_FORMAT_ORDER.map((id) => { const ff = RACE_FORMATS[id]; const lk = ff.locked && !championshipOpen(save); return <Chip key={id} testID={`race-format-${id}`} label={`${lk ? '🔒 ' : ''}${tx(ff.name)}`} sub={`${ff.laps} ${ff.laps === 1 ? tx('lap') : tx('laps')}`} on={ui.format === id} color={id === 'championship' ? GOLD : PURPLE} onPress={() => onChoose(id)} />; })}
          </View>
          <Text style={{ fontFamily: F.body, fontSize: 12, color: '#CFC4F2' }}>{tx(f.blurb)} · {AI_COUNT} {tx('rivals')} · {tx('same physics as you')}{f.locked && !championshipOpen(save) ? ` ${tx('Unlock it with a podium in a Circuit Race.')}` : ''}</Text>
          <View style={{ borderRadius: 14, borderWidth: 1, borderColor: hexA(GOLD, 0.5), backgroundColor: hexA(GOLD, 0.08), padding: 10, gap: 4 }}>
            <Text style={{ fontFamily: F.black, fontSize: 12, color: GOLD, letterSpacing: 1 }}>{tx('PRIZES')}</Text>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>{(['🥇', '🥈', '🥉', '🏁'] as const).map((g, i) => <View key={i} style={{ alignItems: 'center', flex: 1 }}><Text style={{ fontSize: 15 }}>{g}</Text><Text testID={`race-prize-${i}`} style={{ fontFamily: F.black, fontSize: 13, color: '#fff' }}>{fmt$(pay[i])}</Text></View>)}</View>
            <Text style={{ fontFamily: F.body, fontSize: 10.5, color: '#CFC4F2' }}>{soon ? tx('Prize money is coming soon in the live game. Racing and records work now.') : `${tx('Full prizes for your first')} ${FULL_PER_DAY} ${tx('paid races each day, half for the next')} ${HALF_PER_DAY}, ${tx('then a quarter')}. ${tx('Prizes grow with your wealth')}. {tx('They count toward your 600 World points each day')}. ${tx('Paid today')}: ${paid}.`}</Text>
          </View>
          <Text style={{ fontFamily: F.body, fontSize: 12, color: best ? GOLD : '#9f94c8' }}>{best ? `${tx('Your best')} ${fmtRaceTime(best.total)}` : tx('No finish yet: set your first time!')}</Text>
          <Text testID="race-req" style={{ fontFamily: F.body, fontSize: 11.5, color: vehicleProblem ? '#FF8A8A' : '#7BE0A0' }}>{vehicleProblem ? `⚠ ${tx(vehicleProblem)}` : `✓ ${tx('Your ride is race-ready (no entry fee, borrowed rides are fine and never become yours)')}`}</Text>
          {!nearKiosk ? <Text style={{ fontFamily: F.body, fontSize: 11.5, color: '#FFB86B' }}>📍 {tx('Drive to the Speedway kiosk to register:')} {trackSiteLabel()}</Text> : null}
          <Pill big testID="race-register" title={tx('REGISTER & GO TO GRID')} color={PURPLE} disabled={!can} onPress={onStart} />
        </> : <Records save={save} />}
      </ScrollView>
    </View></View>;
}

function Records({ save }: { save: RaceSave }) {
  const st = save.stats; const row = (l: string, r: string, c = '#fff') => <View key={l} style={{ flexDirection: 'row', justifyContent: 'space-between' }}><Text style={{ fontFamily: F.body, fontSize: 12.5, color: '#CFC4F2' }}>{l}</Text><Text style={{ fontFamily: F.black, fontSize: 12.5, color: c }}>{r}</Text></View>;
  return <View style={{ gap: 6 }}>
    {row(tx('Races finished'), String(st.races))}{row(tx('Wins'), String(st.wins), GOLD)}{row(tx('Championship victories'), String(st.champWins ?? 0), GOLD)}{row(tx('Podiums'), String(st.podiums))}{row(tx('Best finish'), st.bestPlace ? ordinal(st.bestPlace) : '--')}{row(tx('Prize money won'), fmt$(st.earned), '#5BE38A')}{row(tx('Best lap'), save.bestLap ? fmtRaceTime(save.bestLap.time) : '--', CYAN)}
    {RACE_FORMAT_ORDER.map((id) => { const b = save.board[id] ?? []; return <View key={id} style={{ marginTop: 8 }}><Text style={{ fontFamily: F.black, fontSize: 12, color: PURPLE, letterSpacing: 1 }}>{tx(RACE_FORMATS[id].name).toUpperCase()} · {tx('YOUR FASTEST ON THIS DEVICE')}</Text>
      {b.length ? b.slice(0, 5).map((r, i) => <Text key={r.id} style={{ fontFamily: F.body, fontSize: 12, color: '#fff' }}>{i + 1}. {fmtRaceTime(r.total)} · {ordinal(r.place)}</Text>) : <Text style={{ fontFamily: F.body, fontSize: 12, color: '#9f94c8' }}>{tx('No finishes yet')}</Text>}</View>; })}
    <Text style={{ fontFamily: F.body, fontSize: 10.5, color: '#9f94c8', marginTop: 6 }}>{tx('Records are saved on this device only. Global leaderboards are separate and unchanged.')}</Text>
  </View>;
}

function Arrow({ rel, color, size = 28 }: { rel: number; color: string; size?: number }) { return <View style={{ transform: [{ rotate: `${-rel}rad` }] as any }}><Text style={[{ fontSize: size, color, lineHeight: size + 2 }, textGlow(color, 8)]}>▲</Text></View>; }

function RaceHud({ ui, top, tablet, onReset, onRestart, onExit, onAgain }: { ui: RaceUi; top: number; tablet: boolean; onReset: () => void; onRestart: () => void; onExit: () => void; onAgain: () => void }) {
  const racing = ui.stage === 'racing'; const pre = ui.stage === 'grid' || ui.stage === 'countdown'; const shown = ui.rows.slice(0, 6);
  return <>
    {ui.stage !== 'results' ? <View pointerEvents="box-none" testID="race-hud" style={{ position: 'absolute', top: top + 58, left: 0, right: 0, alignItems: 'center', zIndex: 20 }}>
      <View style={[{ alignItems: 'center', paddingHorizontal: 14, paddingVertical: 6, borderRadius: 16, borderWidth: 1.5, borderColor: hexA(RACE_COLOR, 0.85), backgroundColor: 'rgba(12,6,34,0.86)', minWidth: 150 }, boxGlow(RACE_COLOR, 12, 0.5)]}>
        {racing ? <>
          <Text testID="race-timer" style={[{ fontFamily: F.black, fontSize: tablet ? 30 : 26, color: '#fff' }, textGlow(RACE_COLOR, 8)]}>{fmtRaceTime(ui.seconds)}</Text>
          <Text testID="race-lap" style={{ fontFamily: F.black, fontSize: 12.5, color: GOLD, letterSpacing: 0.8 }}>{tx('LAP')} {ui.lap}/{ui.laps} · <Text testID="race-pos" style={{ color: LIME }}>P{ui.place}/{ui.rows.length || 6}</Text></Text>
          {ui.lastLap != null ? <Text style={{ fontFamily: F.body, fontSize: 10.5, color: '#CFC4F2' }}>{tx('Last')} {fmtRaceTime(ui.lastLap)}{ui.bestLap != null ? ` · ${tx('Best')} ${fmtRaceTime(ui.bestLap)}` : ''}</Text> : null}
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 2 }}><Arrow rel={ui.gateRel} color={CYAN} size={22} /><Text testID="race-gate" style={{ fontFamily: F.black, fontSize: 11, color: '#CFC4F2' }}>{tx('CHECKPOINT')} {ui.gateNo}/{ui.gateTotal} · {ui.gateDist} m</Text></View>
          <Text style={{ fontFamily: F.black, fontSize: 11, color: '#fff' }}>{ui.speed} km/h</Text>
        </> : <>
          <Text style={{ fontFamily: F.black, fontSize: 13, color: GOLD, letterSpacing: 1.2 }}>{ui.stage === 'countdown' ? tx('HOLD YOUR SLOT') : tx('GRID SLOT')} · P{ui.slot + 1}</Text>
          {ui.stage === 'grid' ? <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 2 }}><Arrow rel={ui.slotRel} color={LIME} size={26} /><View><Text testID="race-grid-dist" style={{ fontFamily: F.black, fontSize: 13, color: '#fff' }}>{ui.slotDist} m</Text><Text testID="race-grid-hint" style={{ fontFamily: F.body, fontSize: 11, color: ui.staged ? LIME : '#CFC4F2' }}>{ui.staged ? tx('Perfect: hold still…') : tx(ui.stagedHint)}</Text></View></View> : <Text style={{ fontFamily: F.body, fontSize: 11, color: '#CFC4F2' }}>{tx('Wait for the green light')}</Text>}
        </>}
        {ui.penalty > 0 ? <Text style={{ fontFamily: F.black, fontSize: 11, color: '#FFB86B' }}>+{ui.penalty.toFixed(0)} s {tx('penalty')}</Text> : null}
      </View>
      <View style={{ flexDirection: 'row', gap: 8, marginTop: 6 }}>
        {racing && !ui.finished ? <Pill testID="race-reset" title={tx('↩ TRACK +3s')} color={ui.warn ? '#FFB86B' : CYAN} onPress={onReset} /> : null}
        <Pill testID="race-restart" title={tx('↻ RESTART')} color={PURPLE} onPress={onRestart} />
        <Pill testID="race-exit" title={tx('EXIT')} color={MAG} onPress={onExit} />
      </View>
      {ui.warn ? <View testID="race-warn" style={{ marginTop: 6, paddingHorizontal: 14, paddingVertical: 5, borderRadius: 12, backgroundColor: 'rgba(120,20,30,0.85)', borderWidth: 1.5, borderColor: '#FF6B6B' }}><Text style={{ fontFamily: F.black, fontSize: 13, color: '#fff' }}>{ui.warn === 'wrong' ? tx('⚠ WRONG WAY: turn around') : ui.warn === 'missed' ? tx('⚠ MISSED A CHECKPOINT: go back through it') : tx('⚠ OFF TRACK: tap ↩ TRACK to rejoin (+3 s)')}</Text></View> : null}
    </View> : null}
    {racing || pre ? <View pointerEvents="none" testID="race-board" style={{ position: 'absolute', right: 8, top: top + 98, zIndex: 19, minWidth: 118, padding: 6, borderRadius: 12, borderWidth: 1, borderColor: hexA(PURPLE, 0.6), backgroundColor: 'rgba(12,6,34,0.72)' }}>
      {shown.map((r) => <View key={r.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 5, paddingVertical: 1 }}><Text style={{ width: 16, fontFamily: F.black, fontSize: 11, color: r.isPlayer ? LIME : '#fff' }}>{r.place}</Text><View style={{ width: 6, height: 12, borderRadius: 2, backgroundColor: r.color }} /><Text numberOfLines={1} style={{ flex: 1, fontFamily: r.isPlayer ? F.black : F.body, fontSize: 10.5, color: r.isPlayer ? LIME : '#fff' }}>{r.name}</Text>{racing && r.place > 1 ? <Text style={{ fontFamily: F.body, fontSize: 9.5, color: '#CFC4F2' }}>+{r.gap.toFixed(1)}</Text> : null}</View>)}
    </View> : null}
    {ui.stage === 'countdown' ? <View pointerEvents="none" testID="race-lights" style={{ position: 'absolute', left: 0, right: 0, top: '42%', alignItems: 'center', zIndex: 21 }}>
      <View style={{ flexDirection: 'row', gap: 10, padding: 10, borderRadius: 18, backgroundColor: 'rgba(8,4,22,0.7)' }}>{[1, 2, 3, 4, 5].map((n) => <View key={n} style={[{ width: 34, height: 34, borderRadius: 17, backgroundColor: ui.lights >= 6 ? '#27ff6a' : ui.lights >= n ? '#ff2438' : '#3a1018', borderWidth: 2, borderColor: 'rgba(255,255,255,0.3)' }, ui.lights >= n ? boxGlow(ui.lights >= 6 ? '#27ff6a' : '#ff2438', 14, 0.9) : null]} />)}</View></View> : null}
    {racing && ui.go > 0 ? <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, top: '34%', alignItems: 'center', zIndex: 21 }}><Text style={[{ fontFamily: F.black, fontSize: 72, color: '#27ff6a' }, textGlow('#27ff6a', 22)]}>{tx('GO!')}</Text></View> : null}
    {racing && ui.finished ? <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, top: '34%', alignItems: 'center', zIndex: 21 }}><Text style={[{ fontFamily: F.black, fontSize: 48, color: GOLD }, textGlow(GOLD, 18)]}>🏁 {tx('FINISH')}</Text></View> : null}
    {ui.stage === 'results' && ui.result ? <Results ui={ui} r={ui.result} onAgain={onAgain} onExit={onExit} /> : null}
  </>;
}

function Results({ ui, r, onAgain, onExit }: { ui: RaceUi; r: Result; onAgain: () => void; onExit: () => void }) {
  const podium = r.place <= 3; const col = r.place === 1 ? GOLD : r.place === 2 ? '#D8DEEA' : r.place === 3 ? '#E0955A' : PURPLE; const medal = r.place === 1 ? '🥇' : r.place === 2 ? '🥈' : r.place === 3 ? '🥉' : '🏁';
  const [shown, setShown] = useState(0); const target = r.paid ?? 0;
  useEffect(() => { if (!target) { setShown(0); return; } let k = 0; const id = setInterval(() => { k++; setShown(Math.round(target * Math.min(1, k / 18))); if (k >= 18) clearInterval(id); }, 45); return () => clearInterval(id); }, [target]);
  return <View style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, alignItems: 'center', justifyContent: 'center', padding: 12, backgroundColor: 'rgba(6,3,18,0.7)', zIndex: 60 }}>
    <View testID="race-results" style={[{ width: '100%', maxWidth: 400, maxHeight: '96%', padding: 14, borderRadius: 22, borderWidth: 2, borderColor: hexA(col, 0.95), backgroundColor: 'rgba(14,7,38,0.97)', alignItems: 'center' }, boxGlow(col, 18, 0.6)]}>
      <ScrollView style={{ flexShrink: 1, width: '100%' }} contentContainerStyle={{ alignItems: 'center' }}>
      <Text style={{ fontSize: 40 }}>{medal}</Text>
      <Text testID="race-place" style={[{ fontFamily: F.black, fontSize: 34, color: col }, textGlow(col, 12)]}>{ordinal(r.place)} {tx('PLACE')}</Text>
      <Text style={{ fontFamily: F.body, fontSize: 11.5, color: '#CFC4F2' }}>{tx(RACE_FORMATS[ui.format].name)} · {RACE_FORMATS[ui.format].laps} {tx(RACE_FORMATS[ui.format].laps === 1 ? 'lap' : 'laps')}</Text>
      <Text testID="race-final-time" style={[{ fontFamily: F.black, fontSize: 38, color: '#fff', marginTop: 6 }, textGlow(CYAN, 10)]}>{fmtRaceTime(r.total)}</Text>
      {r.penalty > 0 ? <Text style={{ fontFamily: F.body, fontSize: 11, color: '#FFB86B' }}>{fmtRaceTime(r.time)} + {r.penalty.toFixed(0)} s {tx('penalty')}</Text> : null}
      <Text style={{ fontFamily: F.black, fontSize: 12, color: r.newBestLap ? GOLD : '#CFC4F2' }}>{tx('Best lap')} {r.bestLap != null ? fmtRaceTime(r.bestLap) : '--'}{r.newBestLap ? ` · ${tx('NEW RECORD')}` : ''}</Text>
      {r.newBest ? <Text testID="race-newbest" style={[{ fontFamily: F.black, fontSize: 14, color: GOLD }, textGlow(GOLD, 8)]}>{r.previousBest == null ? tx('FIRST TIME SET!') : `${tx('NEW PERSONAL BEST')} (−${(r.previousBest - r.total).toFixed(2)}s)`}</Text> : null}
      {r.reward === 'paid' ? <Text testID="race-prize" style={[{ fontFamily: F.black, fontSize: 24, color: '#5BE38A', marginTop: 6 }, textGlow('#5BE38A', 10)]}>+{fmt$(shown)}</Text>
        : r.reward === 'pending' ? <Text style={{ fontFamily: F.black, fontSize: 13, color: '#CFC4F2', marginTop: 6 }}>{tx('Paying your prize…')}</Text>
        : r.reward === 'soon' ? <Text testID="race-prize-soon" style={{ fontFamily: F.black, fontSize: 13, color: GOLD, marginTop: 6, textAlign: 'center' }}>{tx('Prize money coming soon')} ({fmt$(r.prizeAmount)})</Text>
        : r.reward === 'duplicate' ? <Text style={{ fontFamily: F.body, fontSize: 12, color: '#FFB86B', marginTop: 6 }}>{tx('This race was already paid')}</Text>
        : r.reward === 'stale' ? <Text style={{ fontFamily: F.body, fontSize: 12, color: '#FFB86B', marginTop: 6, textAlign: 'center' }}>{tx('The prize table was updated. Reload the game, then race again.')}</Text>
        : r.reward === 'error' ? <Text style={{ fontFamily: F.body, fontSize: 12, color: '#FFB86B', marginTop: 6 }}>{tx('Could not pay the prize. Check your connection.')}</Text>
        : <Text style={{ fontFamily: F.body, fontSize: 12, color: '#FFB86B', marginTop: 6 }}>{r.reason ?? tx('No prize for this run')}</Text>}
      {r.reward === 'paid' && r.prizeFactor < 1 ? <Text style={{ fontFamily: F.body, fontSize: 10.5, color: '#CFC4F2' }}>{tx('Daily prize schedule')}: {Math.round(r.prizeFactor * 100)}% {tx('of')} {fmt$(r.prizeBase)}</Text> : null}
      {r.capped ? <Text testID="race-cap" style={{ fontFamily: F.body, fontSize: 12, color: '#FFB86B', marginTop: 4, textAlign: 'center' }}>{tx('Daily World earning limit reached')}{r.paid != null ? ` · ${tx('Paid')} ${fmt$(r.paid)}${r.prizeAmount ? ` ${tx('of')} ${fmt$(r.prizeAmount)}` : ''}` : ''}</Text> : null}
      {r.unlockedChamp ? <Text style={[{ fontFamily: F.black, fontSize: 13, color: GOLD, marginTop: 4 }, textGlow(GOLD, 8)]}>🏆 {tx('CHAMPIONSHIP UNLOCKED')}</Text> : null}
      <View style={{ width: '100%', marginTop: 10, padding: 8, borderRadius: 12, backgroundColor: 'rgba(255,255,255,0.05)' }}>
        {r.order.map((o) => <View key={o.id} style={{ flexDirection: 'row', gap: 6, paddingVertical: 1 }}><Text style={{ width: 20, fontFamily: F.black, fontSize: 12, color: o.id === 'player' ? LIME : '#fff' }}>{o.place}</Text><Text style={{ flex: 1, fontFamily: o.id === 'player' ? F.black : F.body, fontSize: 12, color: o.id === 'player' ? LIME : '#fff' }}>{o.name}</Text><Text style={{ fontFamily: F.body, fontSize: 12, color: '#CFC4F2' }}>{o.time != null ? fmtRaceTime(o.time) : tx('racing')}</Text></View>)}
      </View>
      </ScrollView>
      <View style={{ flexDirection: 'row', gap: 10, marginTop: 10 }}><Pill big testID="race-again" title={tx('RACE AGAIN')} color={PURPLE} onPress={onAgain} /><Pill big testID="race-done" title={tx('EXIT')} color={MAG} onPress={onExit} /></View>
    </View></View>;
}
