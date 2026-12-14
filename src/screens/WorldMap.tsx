/**
 * PRICELIFE WORLD full-screen map (t914u, restyled t928u-t931u after David's reference - layout/style only):
 * dark navy ground + gray street grid (shared renderer src/world/mapDraw.ts, also used by the HUD minimap), district title +
 * current street top-left, cash + close top-right, colored label pills, POI badges, player arrow, bottom route cards
 * ("My route" + "Mission route"), +/- zoom + recenter bottom-right and the footer hint. Locked districts stay visible
 * (hatched, lock, name, net worth needed, progress). Tap anywhere to drop a waypoint: a road route is drawn on the map and
 * the minimap. Drag to pan, pinch / wheel to zoom. Draws only while open.
 */
import { canvasDpr } from '../ui/iosWeb';
import React, { useEffect, useRef, useState } from 'react';
import { View, Text, Pressable } from 'react-native';
import { drawMap, screenToWorld, fmtDist, mapHits, money, DISTRICT_LABEL, type MapState, type MapView } from '../world/mapDraw';
import { DISTRICTS, gateInfo, type DistrictId } from '../world/districts';
import { GATES } from '../world/layout';
import { route } from '../world/route';
/** t959u: map filters (POI kinds) */
const FILTERS: { id: string; label: string; kinds: string[] }[] = [{ id: 'missions', label: '🎯 Jobs', kinds: ['job', 'board'] }, { id: 'dealers', label: '🏬 Dealers', kinds: ['dealer'] },
  { id: 'services', label: '🚒 Services', kinds: ['station', 'garage'] }, { id: 'sights', label: '🗼 Sights', kinds: ['sight'] }, { id: 'hunts', label: '🔍 Hunts', kinds: ['hunt'] }];
import { F } from '../ui/theme';
import { t as tx } from '../i18n';

interface Props { state: () => MapState; title: string; street: string; cash: string; top: number; onClose: () => void;
  onWaypoint: (p: { x: number; z: number } | null) => void; myRoute: { dist: number } | null; mission: { label: string; dist: number } | null; onBackToMission: () => void }

export function WorldMap({ state, title, street, cash, top, onClose, onWaypoint, myRoute, mission, onBackToMission }: Props) {
  const cv = useRef<HTMLCanvasElement | null>(null); const st0 = state();
  const view = useRef<MapView>({ cx: st0.player.x * 0.45, cz: st0.player.z, s: 0.55, rot: 0, W: 1, H: 1 });
  const ptrs = useRef(new Map<number, { x: number; y: number; x0: number; y0: number; t: number }>()); const pinch = useRef<{ d: number; s: number } | null>(null);
  (globalThis as any).__worldMapView = view.current; // QA: set the map view directly
  const S = useRef(state); S.current = state; const [, force] = useState(0);
  const [off, setOff] = useState<Set<string>>(() => new Set()); const [me, setMe] = useState(true); const [sel, setSel] = useState<DistrictId | null>(null);
  const extra = useRef<{ hidden: Set<string>; showPlayer: boolean; selected: DistrictId | null }>({ hidden: new Set(), showPlayer: true, selected: null });
  extra.current = { hidden: new Set(FILTERS.filter((f) => off.has(f.id)).flatMap((f) => f.kinds)), showPlayer: me, selected: sel };
  useEffect(() => { let raf = 0; let last = 0; const loop = (t: number) => { raf = requestAnimationFrame(loop); if (t - last < 33) return; last = t; // 30 fps is plenty for a map
      const c = cv.current; if (!c) return; const dp = canvasDpr(2); const W = c.clientWidth, H = c.clientHeight; if (c.width !== Math.round(W * dp) || c.height !== Math.round(H * dp)) { c.width = Math.round(W * dp); c.height = Math.round(H * dp); }
      const g = c.getContext('2d'); if (!g) return; g.setTransform(dp, 0, 0, dp, 0, 0); view.current.W = W; view.current.H = H; drawMap(g, view.current, { ...S.current(), ...extra.current }, false); };
    raf = requestAnimationFrame(loop); return () => cancelAnimationFrame(raf); }, []);
  const zoom = (k: number, px?: number, py?: number) => { const v = view.current; const ns = Math.max(0.08, Math.min(3, v.s * k)); const mx = px ?? v.W / 2, my = py ?? v.H / 2;
    const w = screenToWorld(v, mx, my); v.s = ns; v.cx = w.x - (mx - v.W / 2) / ns; v.cz = w.z - (my - v.H / 2) / ns; };
  const rel = (e: any) => { const r = e.currentTarget.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
  const pd = (e: any) => { e.currentTarget.setPointerCapture?.(e.pointerId); ptrs.current.set(e.pointerId, { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, t: performance.now() });
    if (ptrs.current.size === 2) { const [a, b] = [...ptrs.current.values()]; pinch.current = { d: Math.hypot(a.x - b.x, a.y - b.y), s: view.current.s }; } };
  const pm = (e: any) => { const p = ptrs.current.get(e.pointerId); if (!p) return;
    if (ptrs.current.size === 2 && pinch.current) { p.x = e.clientX; p.y = e.clientY; const [a, b] = [...ptrs.current.values()]; const d = Math.hypot(a.x - b.x, a.y - b.y); const r = rel(e); zoom((pinch.current.s * d / pinch.current.d) / view.current.s, r.x, r.y); return; }
    view.current.cx -= (e.clientX - p.x) / view.current.s; view.current.cz -= (e.clientY - p.y) / view.current.s; p.x = e.clientX; p.y = e.clientY; };
  const pu = (e: any) => { const p = ptrs.current.get(e.pointerId); ptrs.current.delete(e.pointerId); const wasPinch = !!pinch.current; if (ptrs.current.size < 2) pinch.current = null;
    if (p && !wasPinch && Math.hypot(e.clientX - p.x0, e.clientY - p.y0) < 8 && performance.now() - p.t < 450) { const r = rel(e); const inR = (q: number[]) => r.x >= q[0] && r.x <= q[2] && r.y >= q[1] && r.y <= q[3];
      const d = mapHits.districts.find((h) => inR(h.r)); if (d) { setSel(d.id); return; }
      const c = mapHits.clusters.find((h) => inR(h.r)); if (c) { const v = view.current; v.cx = c.x; v.cz = c.z; v.s = Math.min(3, v.s * 2); force((n) => n + 1); return; }
      setSel(null); onWaypoint(screenToWorld(view.current, r.x, r.y)); force((n) => n + 1); } };
  useEffect(() => { const el = cv.current; if (!el) return; const wheel = (e: WheelEvent) => { e.preventDefault(); const r = el.getBoundingClientRect(); zoom(Math.exp(-e.deltaY * 0.0015), e.clientX - r.left, e.clientY - r.top); };
    el.addEventListener('wheel', wheel, { passive: false }); return () => el.removeEventListener('wheel', wheel); }, []);
  const recenter = () => { const p = S.current().player; view.current.cx = p.x; view.current.cz = p.z; };
  const sq = (label: string, onPress: () => void, testID: string) => <Pressable testID={testID} accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={({ pressed }) => ({ width: 46, height: 46, borderRadius: 12, backgroundColor: pressed ? 'rgba(60,70,110,0.95)' : 'rgba(16,22,44,0.92)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.2)', alignItems: 'center', justifyContent: 'center' })}><Text style={{ color: '#fff', fontSize: 22, fontFamily: F.black }}>{label}</Text></Pressable>;
  const card = (children: React.ReactNode, testID: string, accent: string) => <View testID={testID} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 12, paddingVertical: 9, borderRadius: 14, backgroundColor: 'rgba(14,20,40,0.94)', borderLeftWidth: 4, borderLeftColor: accent, marginTop: 8 }}>{children}</View>;
  return (
    <View testID="world-map-screen" style={{ position: 'absolute', left: 0, top: 0, right: 0, bottom: 0, backgroundColor: '#18324f', zIndex: 50 }}>
      {React.createElement('canvas', { ref: cv, 'data-testid': 'world-map-canvas', onPointerDown: pd, onPointerMove: pm, onPointerUp: pu, onPointerCancel: pu, style: { position: 'absolute', left: 0, top: 0, width: '100%', height: '100%', touchAction: 'none', cursor: 'crosshair' } })}
      <View pointerEvents="box-none" style={{ position: 'absolute', top: top + 4, left: 14, right: 12, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' }}>
        <View pointerEvents="none" style={{ flex: 1, marginRight: 8 }}>
          <Text testID="world-map-title" numberOfLines={1} style={{ fontFamily: F.black, fontSize: title.length > 18 ? 17 : title.length > 14 ? 20 : 24, color: '#fff', textShadowColor: '#000', textShadowRadius: 6 }}>{title}</Text>
          <Text style={{ fontFamily: F.body, fontSize: 13, color: '#C9D2EA', textShadowColor: '#000', textShadowRadius: 4 }}>{street}</Text></View>
        <View style={{ alignItems: 'flex-end', gap: 6 }}>
          <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
            <View style={{ paddingHorizontal: 12, height: 46, justifyContent: 'center', borderRadius: 12, backgroundColor: 'rgba(16,22,44,0.92)' }}><Text testID="world-map-cash" style={{ fontFamily: F.black, fontSize: 18, color: '#5BE38A' }}>{cash}</Text></View>
            {sq('✕', onClose, 'world-map-close')}</View></View>
      </View>
      <View pointerEvents="box-none" style={{ position: 'absolute', top: top + 58, left: 10, right: 10, flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
        {FILTERS.map((f) => { const on = !off.has(f.id); return <Pressable key={f.id} testID={`world-map-filter-${f.id}`} onPress={() => setOff((o) => { const n = new Set(o); if (n.has(f.id)) n.delete(f.id); else n.add(f.id); return n; })}
          style={{ paddingHorizontal: 10, height: 30, justifyContent: 'center', borderRadius: 15, backgroundColor: on ? 'rgba(40,44,52,0.94)' : 'rgba(20,22,26,0.7)', borderWidth: 1, borderColor: on ? 'rgba(255,255,255,0.35)' : 'rgba(255,255,255,0.1)' }}>
          <Text style={{ fontFamily: F.black, fontSize: 12, color: on ? '#fff' : 'rgba(255,255,255,0.4)' }}>{f.label}</Text></Pressable>; })}
        <Pressable testID="world-map-filter-player" onPress={() => setMe((m) => !m)} style={{ paddingHorizontal: 10, height: 30, justifyContent: 'center', borderRadius: 15, backgroundColor: me ? 'rgba(40,44,52,0.94)' : 'rgba(20,22,26,0.7)', borderWidth: 1, borderColor: me ? 'rgba(255,255,255,0.35)' : 'rgba(255,255,255,0.1)' }}>
          <Text style={{ fontFamily: F.black, fontSize: 12, color: me ? '#fff' : 'rgba(255,255,255,0.4)' }}>➤ {tx('Me')}</Text></Pressable>
      </View>
      <View pointerEvents="box-none" style={{ position: 'absolute', left: 12, right: 70, bottom: 34 }}>
        {sel ? (() => { const d = DISTRICTS.find((q) => q.id === sel)!; const st = S.current(); const locked = d.ord > 0 && !st.unlocked.has(sel); const gi = gateInfo(d, st.netWorth);
          const [lx, lz] = DISTRICT_LABEL[sel]; let gb: { x: number; z: number } | null = null, gd = 1e18; for (const g of GATES) if (g.district === sel) { const d = Math.hypot(g.x - st.player.x, g.z - st.player.z); if (d < gd) { gd = d; gb = { x: g.x, z: g.z }; } } const dest = gb ?? { x: lx, z: lz }; const rd = route(st.player.x, st.player.z, dest.x, dest.z).length;
          return card(<><Text style={{ fontSize: 18 }}>{locked ? '🔒' : '🗺️'}</Text><View style={{ flex: 1 }}><Text testID="world-map-district-name" style={{ fontFamily: F.black, fontSize: 14, color: d.color }}>{d.name}</Text>
            <Text testID="world-map-district-info" style={{ fontFamily: F.body, fontSize: 12, color: '#C9D2EA' }}>{locked ? `${tx('Locked')} · ${tx('needs')} ${money(d.required)} ${tx('net worth')} · ${gi.pct}% · ${d.gate}` : tx('Unlocked')}{'\n'}{tx('By road')}: {fmtDist(rd)} · {d.preview}</Text></View>
            <Pressable testID="world-map-district-route" onPress={() => { onWaypoint(dest); setSel(null); }} style={{ paddingHorizontal: 10, paddingVertical: 6, borderRadius: 10, backgroundColor: 'rgba(255,79,216,0.25)', borderWidth: 1, borderColor: '#FF4FD8' }}><Text style={{ fontFamily: F.black, color: '#fff', fontSize: 12 }}>{tx('Route')}</Text></Pressable></>, 'world-map-district-card', d.color); })() : null}
        {card(<><Text style={{ fontSize: 18 }}>📍</Text><View style={{ flex: 1 }}><Text style={{ fontFamily: F.black, fontSize: 13, color: '#fff' }}>{tx('My route')}</Text><Text testID="world-map-myroute" style={{ fontFamily: F.body, fontSize: 12, color: '#C9D2EA' }}>{myRoute ? fmtDist(myRoute.dist) : tx('Tap the map to set a waypoint')}</Text></View>
          {myRoute ? <Pressable testID="world-map-clear" onPress={() => onWaypoint(null)} style={{ paddingHorizontal: 12, paddingVertical: 6, borderRadius: 10, backgroundColor: 'rgba(255,79,216,0.25)', borderWidth: 1, borderColor: '#FF4FD8' }}><Text style={{ fontFamily: F.black, color: '#fff', fontSize: 12 }}>{tx('Clear')}</Text></Pressable> : null}</>, 'world-map-route-card', '#FF4FD8')}
        {mission ? card(<><Text style={{ fontSize: 18 }}>🎯</Text><View style={{ flex: 1 }}><Text style={{ fontFamily: F.black, fontSize: 13, color: '#fff' }}>{tx('Mission route')}</Text><Text numberOfLines={1} style={{ fontFamily: F.body, fontSize: 12, color: '#C9D2EA' }}>{mission.label} · {fmtDist(mission.dist)}</Text></View>
          <Pressable testID="world-map-mission" onPress={() => { onBackToMission(); }} style={{ paddingHorizontal: 10, paddingVertical: 6, borderRadius: 10, backgroundColor: 'rgba(255,201,60,0.22)', borderWidth: 1, borderColor: '#FFC93C' }}><Text style={{ fontFamily: F.black, color: '#fff', fontSize: 12 }}>{tx('Back to mission route')}</Text></Pressable></>, 'world-map-mission-card', '#FFC93C') : null}
      </View>
      <View pointerEvents="box-none" style={{ position: 'absolute', right: 12, bottom: 34, gap: 8 }}>{sq('+', () => zoom(1.4), 'world-map-zoom-in')}{sq('−', () => zoom(1 / 1.4), 'world-map-zoom-out')}{sq('◎', recenter, 'world-map-center')}</View>
      <Text pointerEvents="none" style={{ position: 'absolute', bottom: 10, left: 0, right: 0, textAlign: 'center', fontFamily: F.body, fontSize: 11, color: 'rgba(220,228,255,0.75)' }}>{tx('Drag to pan / Pinch to zoom / Tap to set a waypoint / Tap a district name for info')}</Text>
    </View>
  );
}
