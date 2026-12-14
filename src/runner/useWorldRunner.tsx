/**
 * ROAD TO RICHES RUNNER (t1076u) - Stage 4: the on-foot runner inside the REAL PriceLife World scene.
 * Movement is the World's own foot controller (physics.ts stepFoot via scene.input): this hook only sets the stick
 * (auto-run toward the route ahead + the chosen lane), jump, and the speed ramp. Progress, spawns, pickups and hits come
 * from the shared core (src/runner/engine.ts) using the player's real world-space pose; the route is src/runner/route.ts.
 * Question marks pause the whole scene (scene.setPaused) so position / lane / speed resume exactly.
 * District gates are opened VISUALLY for the run only (scene.setDistrictOpen) and restored on exit: nothing is unlocked.
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { View, Text, Pressable, Image } from 'react-native';
import * as THREE from 'three';
import { F } from '../ui/theme';
import { hexA, boxGlow, textGlow } from '../ui/neon/kit';
import { haptic } from '../ui/feedback';
import { t as tx } from '../i18n';
import { IS_PREVIEW } from '../config/preview';
import type { WorldScene } from '../world/scene';
import { DISTRICTS, DISTRICT_BY_ID, type DistrictId } from '../world/districts';
import { SPAWN } from '../world/layout';
import { contact } from '../world/physics';
import { buildRunnerRoute, projectOnRoute, sampleRoute, type RunnerRoute } from './route';
import * as E from './engine';
import { ROAD_POOL_ITEMS } from '../road/items';
import { readRecentItems, rememberRecentItems } from '../game/recentItems';
import { generateChoices } from '../game/choices';
import { ITEM_IMG } from '../ui/itemImages';
import { formatMoney } from '../game/format';
import { RUNNER_CONFIG, submitRunnerRun, type RunnerPayout } from './payout';

const PURPLE = '#B07BFF', CYAN = '#22E6FF', GOLD = '#FFD23F', MAG = '#FF3FD0', RED = '#FF4D6D';
const WALK = 9.2, SPRINT = 14.4;

interface Live extends E.Spawn { mesh: THREE.Object3D; coinKind?: 'std' | 'gold' | 'bonus'; power?: E.PowerId; alive: boolean }
export interface RunnerQ { itemId: string; name: string; image: string; options: number[]; correct: number; picked: number | null }
export interface RunnerHud { lives: number; coins: number; distance: number; answered: number; correct: number; district: DistrictId; score: number; powers: [E.PowerId, number][]; flash: number; banner: string | null; alt: number; mode: E.MoveMode }

let ROUTE: RunnerRoute | null = null;
export function runnerRoute(): RunnerRoute { return (ROUTE ??= buildRunnerRoute(1076, undefined, SPAWN)); }

// ------------------------------------------------------------------ shared, reused geometry + materials (one set per run)
function kit() {
  const m = (c: string, e = 0.35) => new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: e, roughness: 0.5 });
  const g = {
    cone: new THREE.ConeGeometry(0.32, 0.7, 10), barrier: new THREE.BoxGeometry(2.0, 0.7, 0.35), post: new THREE.BoxGeometry(0.15, 2.6, 0.15), bar: new THREE.BoxGeometry(2.2, 0.5, 0.2),
    block: new THREE.BoxGeometry(1.9, 2.3, 1.0), coin: new THREE.CylinderGeometry(0.42, 0.42, 0.1, 18), q: new THREE.TorusGeometry(0.55, 0.16, 10, 24, Math.PI * 1.5), dot: new THREE.SphereGeometry(0.18, 10, 8), orb: new THREE.IcosahedronGeometry(0.55, 1),
  };
  const mat = { cone: m('#FF7A1A', 0.25), stripe: m('#f2f2f2', 0.1), sign: m(MAG, 0.6), block: m('#3a3f55', 0.1), coin: m('#F5C542', 0.45), gold: m(GOLD, 0.8), bonus: m(CYAN, 0.9), q: m(PURPLE, 1.2), qd: m(GOLD, 1.0), power: m('#7CFF6B', 0.9) };
  return { g, mat, dispose() { Object.values(g).forEach((x) => x.dispose()); Object.values(mat).forEach((x) => x.dispose()); } };
}
type Kit = ReturnType<typeof kit>;
interface RunState { prev: { s: number; x: number; y: number; z: number }; qaSpawn?: (kind: 'obstacle' | 'power' | 'coin' | 'qmark', o: { ob?: E.ObKind; power?: E.PowerId; ahead: number; lane: number }) => void; dbg: { slow: Record<string, number>; minSpd: number; samples: number[] }; jumpT: number; R: E.Round; s: number; lane: number; slideT: number; jump: boolean; live: Live[]; nextOb: number; nextCoin: number; nextPow: number; rnd: () => number; kit: Kit; stop: () => void; hudT: number; flash: number; banner: { t: string; left: number } | null; lastD: DistrictId; used: Set<string>; runId: string }

function meshFor(k: Kit, sp: E.Spawn, extra?: { coin?: 'std' | 'gold' | 'bonus' }): THREE.Object3D {
  const grp = new THREE.Group();
  if (sp.kind === 'coin') { const c = new THREE.Mesh(k.g.coin, extra?.coin === 'bonus' ? k.mat.bonus : extra?.coin === 'gold' ? k.mat.gold : k.mat.coin); c.rotation.x = Math.PI / 2; grp.add(c); }
  else if (sp.kind === 'qmark') { const a = new THREE.Mesh(k.g.q, k.mat.q); a.position.y = 0.35; a.rotation.z = -Math.PI / 2; const d = new THREE.Mesh(k.g.dot, k.mat.qd); d.position.y = -0.75; const st = new THREE.Mesh(k.g.dot, k.mat.q); st.scale.set(0.9, 1.6, 0.9); st.position.y = -0.25; grp.add(a, st, d); grp.scale.setScalar(1.4); }
  else if (sp.kind === 'power') grp.add(new THREE.Mesh(k.g.orb, k.mat.power));
  else if (sp.ob === 'jump') { const b = new THREE.Mesh(k.g.barrier, k.mat.cone); b.position.y = 0.35; grp.add(b); const s2 = new THREE.Mesh(k.g.barrier, k.mat.stripe); s2.scale.set(1.01, 0.2, 1.05); s2.position.y = 0.45; grp.add(s2); }
  else if (sp.ob === 'slide') { for (const sx of [-1.05, 1.05]) { const p = new THREE.Mesh(k.g.post, k.mat.block); p.position.set(sx, 1.3, 0); grp.add(p); } const b = new THREE.Mesh(k.g.bar, k.mat.sign); b.position.y = 1.85; grp.add(b); }
  else { const b = new THREE.Mesh(k.g.block, k.mat.block); b.position.y = 1.15; grp.add(b); for (const sx of [-0.7, 0.7]) { const c = new THREE.Mesh(k.g.cone, k.mat.cone); c.position.set(sx, 0.35, 0.8); grp.add(c); } }
  return grp;
}

export function useWorldRunner(o: { scene: WorldScene | null; unlocked: ReadonlySet<string>; top: number; bottom: number; onExit: (to: 'road' | 'map' | 'world') => void }) {
  const { scene } = o;
  const [active, setActive] = useState(false);
  const [hud, setHud] = useState<RunnerHud | null>(null);
  const [q, setQ] = useState<RunnerQ | null>(null);
  const [end, setEnd] = useState<{ R: E.Round; pay: RunnerPayout | null; best: number } | null>(null);
  const st = useRef<RunState | null>(null);
  const unlockedRef = useRef(o.unlocked); unlockedRef.current = o.unlocked;

  const stopRun = useCallback(() => { const S = st.current; if (!S) return; S.stop(); st.current = null; setActive(false); setHud(null); setQ(null); }, []);

  const finish = useCallback((S: RunState) => {
    const R = S.R; const best = Math.max(Number((globalThis as any).localStorage?.getItem('rrRunnerBest') || 0), Math.round(R.distance));
    try { (globalThis as any).localStorage?.setItem('rrRunnerBest', String(best)); } catch {}
    setEnd({ R: { ...R }, pay: null, best });
    submitRunnerRun(S.runId, R).then((pay) => setEnd((e) => (e ? { ...e, pay } : e))).catch(() => {});
    scene?.setPaused(true);
  }, [scene]);

  const start = useCallback(() => {
    if (!scene || st.current) return;
    const route = runnerRoute(); const p0 = sampleRoute(route, 0);
    for (const d of DISTRICTS) scene.setDistrictOpen(d.id, true, false); // visual pass-through only
    scene.exitVehicle(); scene.teleport(p0.x, p0.z, Math.atan2(-p0.tx, -p0.tz));
    const seed = (Date.now() ^ Math.floor(Math.random() * 1e9)) >>> 0; const k = kit();
    const S: RunState = { R: E.newRound(seed), s: 0, lane: 0, slideT: 0, jump: false, live: [], nextOb: 45, nextCoin: 25, nextPow: 260, rnd: E.rngOf(seed ^ 0x9e37), kit: k, stop: () => {}, hudT: 0, flash: 0, banner: null, lastD: p0.d, used: new Set(), runId: uuid(), dbg: { slow: {}, minSpd: 99, samples: [] }, jumpT: 0, prev: { s: 0, x: p0.x, y: p0.y, z: p0.z } };
    const me = E.moverFor(null);
    const add = (sp: E.Spawn | null, extra?: { coin?: 'std' | 'gold' | 'bonus'; power?: E.PowerId }) => { if (!sp) return null; const mesh = meshFor(k, sp, extra); mesh.position.set(sp.x, sp.kind === 'obstacle' ? sp.h0 - (sp.ob === 'slide' ? 1.1 : 0) : sp.y, sp.z); const t = sampleRoute(route, sp.s); mesh.rotation.y = Math.atan2(t.tx, t.tz); scene.overlay.add(mesh); const L: Live = { ...sp, mesh, coinKind: extra?.coin, power: extra?.power, alive: true }; S.live.push(L); return L; };
    // preview QA: place a real spawn (same meshes, same collision path) a fixed distance ahead in a lane
    S.qaSpawn = (kind, q) => { const s = S.s + q.ahead; const p = sampleRoute(route, s); const off = E.LANES[q.lane + 1]; const g = p.y; const x = p.x - p.tz * off, z = p.z + p.tx * off;
      const ob = q.ob; const [h0, h1] = ob === 'jump' ? [0, 0.7] : ob === 'slide' ? [1.1, 2.6] : [0, 2.4];
      add({ kind, ob: kind === 'obstacle' ? (ob ?? 'lane') : undefined, x, z, y: kind === 'obstacle' ? g + (h0 + h1) / 2 : g + 0.9, s, off, r: kind === 'qmark' ? 1.3 : 1.2, hw: kind === 'obstacle' ? 1 : 0.6, hl: 0.5, h0: kind === 'obstacle' ? g + h0 : g, h1: kind === 'obstacle' ? g + h1 : g + 2 }, { power: q.power, coin: kind === 'coin' ? 'std' : undefined }); };
    const kill = (L: Live) => { L.alive = false; scene.overlay.remove(L.mesh); };
    const onKey = (e: KeyboardEvent) => {
      if (!st.current || q) return; const c = e.code; let used = true;
      if (c === 'KeyA' || c === 'ArrowLeft') S.lane = Math.max(-1, S.lane - 1); else if (c === 'KeyD' || c === 'ArrowRight') S.lane = Math.min(1, S.lane + 1);
      else if (c === 'KeyW' || c === 'ArrowUp' || c === 'Space') S.jump = true; else if (c === 'KeyS' || c === 'ArrowDown') S.slideT = 0.85; else used = false;
      if (used) { e.preventDefault(); e.stopImmediatePropagation(); }
    };
    const onKeyUp = (e: KeyboardEvent) => { if (['KeyA', 'KeyD', 'KeyW', 'KeyS', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Space'].includes(e.code)) { e.preventDefault(); e.stopImmediatePropagation(); } };
    if (typeof window !== 'undefined') { window.addEventListener('keydown', onKey, true); window.addEventListener('keyup', onKeyUp, true); }
    const remove = scene.addTicker((dt) => {
      const R = S.R; if (R.state === 'question' || R.state === 'over' || R.state === 'done') return;
      const pose = scene.pose(); const pr = projectOnRoute(route, pose.x, pose.z, S.s); const sPrev = S.s; S.s = Math.max(S.s, pr.s); const pv = S.prev;
      const here = sampleRoute(route, S.s); const district = here.d;
      // ---- speed ramp (difficulty 15): 9.2 -> 14.4 m/s over ~6 min of ACTIVE time; Speed Boost adds 15%
      const want = Math.min(SPRINT, WALK + R.active * 0.0145) * (R.powers.speed != null ? 1.15 : 1);
      const ahead = sampleRoute(route, S.s + 6); const nx = -ahead.tz, nz = ahead.tx; const off = E.LANES[S.lane + 1];
      let dx = ahead.x + nx * off - pose.x, dz = ahead.z + nz * off - pose.z; const L0 = Math.hypot(dx, dz) || 1; dx /= L0; dz /= L0;
      const mag = Math.min(1, want / SPRINT); const inp = scene.input; inp.mx = dx * mag; inp.mz = dz * mag; inp.boosting = true; if (S.jump) { S.jumpT = 0.18; S.jump = false; } inp.jump = S.jumpT > 0; S.jumpT -= dt; // held 0.18 s of game time: stepFoot fires it on the first grounded physics step at any FPS; airtime (~0.6 s) is longer, so it cannot double-jump
      scene.setRunner(true, S.slideT > 0 ? 1 : 0);
      if (R.active > 3) { if (pose.speed < 6) { const k = contact.id || 'none'; S.dbg.slow[k] = (S.dbg.slow[k] ?? 0) + dt; } S.dbg.minSpd = Math.min(S.dbg.minSpd, pose.speed); }
      if (S.slideT > 0) S.slideT -= dt;
      E.tickRound(R, dt, S.s, district, 'foot');
      if (district !== S.lastD) { S.lastD = district; S.banner = { t: DISTRICT_BY_ID[district].name, left: 3 }; }
      if (S.banner) { S.banner.left -= dt; if (S.banner.left <= 0) S.banner = null; }
      // ---- spawning: obstacles every 26-42 m (tighter with time), coin trails, power-ups, the question mark when due
      const c: E.Corridor = { mode: 'foot', ground: here.y, alt: pose.y, roadHalf: 5, speed: pose.speed };
      const gap = Math.max(22, 42 - R.active * 0.03);
      if (S.s + 30 > S.nextOb) { const sp = E.placeAhead(route, c, me, S.s, S.rnd, 'obstacle'); if (sp && E.avoidable(sp, me, S.live.filter((l) => l.alive)) && !S.live.some((l) => l.alive && l.kind !== 'coin' && Math.abs(l.s - sp.s) < 8)) add(sp); S.nextOb = S.s + 30 + gap * (0.7 + S.rnd() * 0.6); }
      if (S.s + 30 > S.nextCoin) { const sp = E.placeAhead(route, c, me, S.s, S.rnd, 'coin'); if (sp) { const kind: 'std' | 'gold' | 'bonus' = S.rnd() < 0.05 ? 'bonus' : S.rnd() < 0.25 ? 'gold' : 'std'; const n = kind === 'bonus' ? 1 : 6;
          for (let i = 0; i < n; i++) { const t = sampleRoute(route, sp.s + i * 2.6); const tn = { x: -t.tz, z: t.tx }; const cs: E.Spawn = { ...sp, s: sp.s + i * 2.6, x: t.x + tn.x * sp.off, z: t.z + tn.z * sp.off, y: t.y + (sp.y - here.y > 1.5 ? 2.0 : 0.9) };
            if (!S.live.some((l) => l.alive && l.kind === 'obstacle' && Math.abs(l.s - cs.s) < 1.5 && l.off === cs.off && l.ob !== 'jump')) add(cs, { coin: kind }); } }
        S.nextCoin = S.s + 30 + 18 + S.rnd() * 20; }
      if (S.s + 30 > S.nextPow) { const ids: E.PowerId[] = ['magnet', 'shield', 'mult', 'speed', 'second']; const p = ids[Math.floor(S.rnd() * ids.length)]; add(E.placeAhead(route, c, me, S.s, S.rnd, 'power'), { power: p }); S.nextPow = S.s + 30 + 300 + S.rnd() * 250; }
      if (E.questionDue(R)) { const sp = E.placeAhead(route, c, me, S.s + 10, S.rnd, 'qmark'); if (sp && !S.live.some((l) => l.alive && l.kind !== 'coin' && Math.abs(l.s - sp.s) < 10)) { add(sp); E.markSpawned(R); } }
      // ---- pickups + hits (world space)
      const magnet = R.powers.magnet != null ? 4 : 0; const t = performance.now() / 1000;
      for (const L of S.live) { if (!L.alive) continue;
        if (L.kind === 'coin') { L.mesh.rotation.y += dt * 3; if (magnet && Math.abs(L.s - S.s) < 10) { L.mesh.position.lerp(new THREE.Vector3(pose.x, pose.y + 0.9, pose.z), Math.min(1, dt * 6)); L.x = L.mesh.position.x; L.y = L.mesh.position.y; L.z = L.mesh.position.z; } }
        if (L.kind === 'qmark') { L.mesh.rotation.y += dt * 1.6; L.mesh.position.y = L.y + Math.sin(t * 2.2) * 0.25; }
        if (L.kind === 'power') L.mesh.rotation.y += dt * 2;
        if (L.s < S.s - 12) { if (L.kind === 'qmark') E.markMissed(R); kill(L); continue; }
        if (L.s > S.s + 4 || L.s < sPrev - 4) continue;
        if (L.kind === 'obstacle') { if (E.collides(L, S.s, pr.off, pose.y, me, S.slideT > 0, sPrev)) { kill(L); const r = E.hitObstacle(R); S.flash = 0.5; haptic(r === 'over' ? 'heavy' : 'warning'); if (r === 'over') { finish(S); return; } } continue; }
        if (!E.touchesSwept(L, pv.x, pv.y + 0.9, pv.z, pose.x, pose.y + 0.9, pose.z, me, 0)) continue;
        kill(L);
        if (L.kind === 'coin') { E.addCoin(R, L.coinKind === 'bonus' ? 10 : L.coinKind === 'gold' ? 3 : 1); haptic('tap'); }
        else if (L.kind === 'power' && L.power) { E.givePower(R, L.power); S.banner = { t: tx('Power-up: {p}', { p: POWER_LABEL[L.power] }), left: 1.6 }; haptic('success'); }
        else if (L.kind === 'qmark') { E.openQuestion(R); scene.setPaused(true); setQ(makeQuestion(S.used, S.rnd)); haptic('success'); return; }
      }
      S.prev = { s: S.s, x: pose.x, y: pose.y, z: pose.z };
      if (S.live.length > 80) S.live = S.live.filter((l) => l.alive);
      if ((R.state as string) === 'done') { finish(S); return; }
      S.flash = Math.max(0, S.flash - dt); S.hudT -= dt;
      if (S.hudT <= 0) { S.hudT = 0.15; setHud({ lives: R.lives, coins: R.coinValue, distance: R.distance, answered: R.answered, correct: R.correct, district, score: Math.round(R.distance) + R.coinValue * 10 + R.correct * 500, powers: (Object.entries(R.powers) as [E.PowerId, number][]), flash: S.flash, banner: S.banner?.t ?? null, alt: pose.y - here.y, mode: 'foot' }); }
    });
    S.stop = () => { remove(); if (typeof window !== 'undefined') { window.removeEventListener('keydown', onKey, true); window.removeEventListener('keyup', onKeyUp, true); }
      for (const L of S.live) if (L.alive) scene.overlay.remove(L.mesh); k.dispose(); const inp = scene.input; inp.mx = inp.mz = 0; inp.boosting = false; inp.jump = false; scene.setRunner(false, 0);
      for (const d of DISTRICTS) scene.setDistrictOpen(d.id, d.ord === 0 || unlockedRef.current.has(d.id), false); scene.setPaused(false); };
    st.current = S; setEnd(null); setActive(true);
    if (IS_PREVIEW) (globalThis as any).__runner = () => ({ S: st.current, route });
  }, [scene, finish]);

  useEffect(() => () => { st.current?.stop(); st.current = null; }, [scene]);

  const answer = (i: number) => { const S = st.current; if (!S || !q || q.picked != null) return; const ok = E.answerQuestion(S.R, q.itemId, q.options[i], q.options[q.correct]); setQ({ ...q, picked: i }); haptic(ok ? 'success' : 'warning');
    setTimeout(() => { setQ(null); if (!st.current) return; if (st.current.R.state === 'done') { finish(st.current); return; } scene?.setPaused(false); }, 1300); };
  const swipe = useRef<{ x: number; y: number } | null>(null);
  const onSwipe = (dx: number, dy: number) => { const S = st.current; if (!S) return; if (Math.max(Math.abs(dx), Math.abs(dy)) < 24) return;
    if (Math.abs(dx) > Math.abs(dy)) S.lane = Math.max(-1, Math.min(1, S.lane + (dx > 0 ? 1 : -1))); else if (dy < 0) S.jump = true; else S.slideT = 0.85; };

  const view = !active ? null : (
    <View style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 }} pointerEvents="box-none" testID="runner">
      <View testID="runner-swipe" style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 }}
        onStartShouldSetResponder={() => true} onResponderGrant={(e) => { swipe.current = { x: e.nativeEvent.pageX, y: e.nativeEvent.pageY }; }}
        onResponderMove={(e) => { const s0 = swipe.current; if (!s0) return; const dx = e.nativeEvent.pageX - s0.x, dy = e.nativeEvent.pageY - s0.y; if (Math.max(Math.abs(dx), Math.abs(dy)) > 36) { onSwipe(dx, dy); swipe.current = null; } }}
        onResponderRelease={() => { swipe.current = null; }} />
      {hud ? <View pointerEvents="none" style={{ position: 'absolute', top: o.top, left: 10, right: 10, flexDirection: 'row', justifyContent: 'space-between' }}>
        <View style={pill}><Text style={[txt, { color: RED }]}>{'♥'.repeat(hud.lives) + '♡'.repeat(Math.max(0, 3 - hud.lives))}</Text></View>
        <View style={pill}><Text style={[txt, { color: GOLD }]}>{'🪙 ' + hud.coins}</Text></View>
        <View style={pill}><Text style={[txt, { color: CYAN }]}>{Math.round(hud.distance) + ' m'}</Text></View>
        <View style={pill}><Text style={[txt, { color: PURPLE }]}>{'? ' + hud.answered + '/10'}</Text></View>
      </View> : null}
      {hud ? <View pointerEvents="none" style={{ position: 'absolute', top: o.top + 40, left: 10, right: 10, alignItems: 'center' }}>
        <Text style={[txt, { fontSize: 11, color: '#cfc6ff' }]}>{DISTRICT_BY_ID[hud.district].name + '  ·  ' + tx('Score') + ' ' + hud.score.toLocaleString('en-US')}</Text>
        {hud.powers.length ? <Text style={[txt, { fontSize: 11, color: '#7CFF6B', marginTop: 2 }]}>{hud.powers.map(([p, s]) => POWER_LABEL[p] + (E.POWER_S[p] > 0 ? ' ' + Math.ceil(s) + 's' : '')).join('  ')}</Text> : null}
        {hud.banner ? <Text style={[txt, { fontSize: 22, color: GOLD, marginTop: 18, ...textGlow(GOLD) }]}>{hud.banner}</Text> : null}
      </View> : null}
      {hud && hud.flash > 0 ? <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, backgroundColor: hexA(RED, 0.25) }} /> : null}
      {hud && !q && !end ? <Text pointerEvents="none" style={[txt, { position: 'absolute', bottom: o.bottom + 14, left: 0, right: 0, textAlign: 'center', fontSize: 11, color: '#9f94c8' }]}>{tx('Swipe or A/D: lanes · W/Space: jump · S: slide')}</Text> : null}
      {hud && !end ? <Pressable testID="runner-quit" onPress={() => { stopRun(); }} style={[pill, { position: 'absolute', top: o.top + 70, right: 10 }]}><Text style={[txt, { fontSize: 11 }]}>{tx('Quit run')}</Text></Pressable> : null}
      {q ? <QuestionCard q={q} onPick={answer} /> : null}
      {end ? <Results end={end} onRetry={() => { stopRun(); setTimeout(() => start(), 50); }} onExit={(to) => { stopRun(); setEnd(null); o.onExit(to); }} /> : null}
    </View>
  );
  return { active, start, stop: stopRun, view };
}

const POWER_LABEL: Record<E.PowerId, string> = { magnet: 'Magnet', shield: 'Shield', mult: '2x Coins', speed: 'Speed', second: 'Second Chance', stab: 'Stabilizer', grip: 'Grip' };
const pill = { backgroundColor: 'rgba(10,6,30,0.72)', borderRadius: 14, paddingHorizontal: 10, paddingVertical: 5, borderWidth: 1, borderColor: hexA(PURPLE, 0.5) } as const;
const txt = { fontFamily: F.body, color: '#fff', fontSize: 14, fontWeight: '800' as const };
function uuid(): string { const c = (globalThis as any).crypto; if (c?.randomUUID) return c.randomUUID(); const h = () => Math.floor(Math.random() * 65536).toString(16).padStart(4, '0'); return h() + h() + '-' + h() + '-4' + h().slice(1) + '-a' + h().slice(1) + '-' + h() + h() + h(); }

/** a real item from the existing validated Road pool; 4 options = the exact price + 3 of generateChoices' distractors; no repeats in a run */
export function makeQuestion(used: Set<string>, rnd: () => number): RunnerQ {
  // t1099u: skip items this device saw recently (localStorage list) while the pool has fresh ones, and remember the pick
  const recent = new Set(readRecentItems()); const fresh = ROAD_POOL_ITEMS.filter((i) => !used.has(i.id) && !recent.has(i.id));
  const pool = fresh.length ? fresh : ROAD_POOL_ITEMS.filter((i) => !used.has(i.id)); const it = pool[Math.floor(rnd() * pool.length)] ?? ROAD_POOL_ITEMS[0]; used.add(it.id); rememberRecentItems([it.id]);
  const ch = generateChoices(it.price, 'runner:' + it.id + ':' + Math.floor(rnd() * 1e6)); const others = ch.options.filter((_, i) => i !== ch.correctIndex);
  for (let i = others.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [others[i], others[j]] = [others[j], others[i]]; }
  const opts = [it.price, ...others.slice(0, 3)]; for (let i = opts.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [opts[i], opts[j]] = [opts[j], opts[i]]; }
  return { itemId: it.id, name: it.name, image: it.image, options: opts, correct: opts.indexOf(it.price), picked: null };
}

function QuestionCard({ q, onPick }: { q: RunnerQ; onPick: (i: number) => void }) {
  const img = ITEM_IMG[q.image];
  return (
    <View testID="runner-question" style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(5,3,18,0.55)' }}>
      <View style={{ width: '88%', maxWidth: 420, backgroundColor: 'rgba(16,10,40,0.96)', borderRadius: 20, padding: 16, borderWidth: 1.5, borderColor: hexA(PURPLE, 0.8), ...boxGlow(PURPLE) }}>
        <Text style={[txt, { textAlign: 'center', color: GOLD, fontSize: 18, ...textGlow(GOLD) }]}>{tx('WHAT DOES THIS COST?')}</Text>
        {img ? <Image source={img} style={{ width: '100%', height: 150, marginVertical: 10 }} resizeMode="contain" /> : null}
        <Text style={[txt, { textAlign: 'center', marginBottom: 10 }]}>{q.name}</Text>
        {q.options.map((p, i) => { const show = q.picked != null; const good = i === q.correct; const mine = i === q.picked;
          const col = show ? (good ? '#4CD07D' : mine ? RED : '#3a3360') : CYAN;
          return <Pressable key={i} testID={'runner-opt-' + i} onPress={() => onPick(i)} style={{ borderRadius: 12, borderWidth: 1.5, borderColor: col, backgroundColor: hexA(col, show && (good || mine) ? 0.3 : 0.08), paddingVertical: 10, marginVertical: 4 }}>
            <Text style={[txt, { textAlign: 'center', fontSize: 16 }]}>{String.fromCharCode(65 + i) + '.  ' + formatMoney(p)}</Text></Pressable>; })}
        {q.picked != null ? <Text style={[txt, { textAlign: 'center', marginTop: 8, color: q.picked === q.correct ? '#4CD07D' : RED }]}>{q.picked === q.correct ? tx('Correct!') : tx('Real price: {p}', { p: formatMoney(q.options[q.correct]) })}</Text> : null}
      </View>
    </View>
  );
}

function Results({ end, onRetry, onExit }: { end: { R: E.Round; pay: RunnerPayout | null; best: number }; onRetry: () => void; onExit: (to: 'road' | 'map' | 'world') => void }) {
  const R = end.R; const done = R.answered >= E.RUN_QUESTIONS; const acc = R.answered ? Math.round((R.correct / R.answered) * 100) : 0;
  const rows: [string, string][] = [[tx('Questions answered'), R.answered + '/10'], [tx('Correct'), String(R.correct)], [tx('Incorrect'), String(R.answered - R.correct)], [tx('Accuracy'), acc + '%'], [tx('Coins'), String(R.coinValue)],
    [tx('Distance'), Math.round(R.distance) + ' m'], [tx('Districts'), R.districts.map((d) => DISTRICT_BY_ID[d].name).join(', ')], [tx('Lives left'), String(R.lives)], [tx('Obstacles hit'), String(R.hits)], [tx('Modes'), R.modes.join(', ')],
    [tx('Wealth earned'), end.pay ? (end.pay.status === 'ok' ? formatMoney(end.pay.earned) : end.pay.label) : tx('Booking…')], [tx('Personal best'), end.best + ' m']];
  return (
    <View testID="runner-results" style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(5,3,18,0.7)' }}>
      <View style={{ width: '90%', maxWidth: 440, backgroundColor: 'rgba(16,10,40,0.97)', borderRadius: 20, padding: 16, borderWidth: 1.5, borderColor: hexA(done ? GOLD : RED, 0.8) }}>
        <Text style={[txt, { textAlign: 'center', fontSize: 22, color: done ? GOLD : RED, marginBottom: 8 }]}>{done ? tx('ROAD COMPLETE!') : tx('GAME OVER')}</Text>
        {rows.map(([k, v]) => <View key={k} style={{ flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 2 }}><Text style={[txt, { fontSize: 12, color: '#bdb3ea', fontWeight: '600' }]}>{k}</Text><Text style={[txt, { fontSize: 12, flexShrink: 1, textAlign: 'right' }]}>{v}</Text></View>)}
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 12 }}>
          {[['runner-retry', tx('Retry'), onRetry], ['runner-back-road', tx('Road to Riches'), () => onExit('road')], ['runner-back-main', tx('Main game'), () => onExit('map')]].map(([id, label, fn]: any) =>
            <Pressable key={id} testID={id} onPress={fn} style={{ flex: 1, marginHorizontal: 3, borderRadius: 12, borderWidth: 1.5, borderColor: CYAN, paddingVertical: 9 }}><Text style={[txt, { textAlign: 'center', fontSize: 12 }]}>{label}</Text></Pressable>)}
        </View>
      </View>
    </View>
  );
}
void RUNNER_CONFIG;
