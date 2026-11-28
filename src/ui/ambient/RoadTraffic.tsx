/**
 * Home road traffic: a regular car, a limo and a sports car drive up the painted road at random times (roadTraffic.ts
 * has the traced road, perspective sizes, timing and the occluder outlines). One transform + opacity write per car per
 * animation frame (no layout), pointerEvents none, nothing at all with reduced motion, paused while the tab is hidden.
 * The foreground cut-outs (RoadOccluders) are exact pieces of the same painted map drawn over the cars, so a car goes
 * behind the cabin roof, the pines and the Comfortable house where the road does, and in front of everything else.
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { View, Image } from 'react-native';
import { NEON } from '../neon/assets';
import { MAP_W } from '../neon/road';
import { web } from '../neon/motion';
import { buildRoute, poseAt, planTrip, nextCarKind, nextRoadDelay, OCCLUDERS, CarKind, Trip } from './roadTraffic';
import { readAmbientFlag } from './schedule';

export const ROAD_CAR_IMG: Record<CarKind, any> = {
  car: require('../../../assets/neon/road-car-rear.webp'),
  limo: require('../../../assets/neon/road-limo-rear.webp'),
  sports: require('../../../assets/neon/road-sports-rear.webp'),
};
/** height / width of the rear-view art (360 px wide sheets: 196 / 145 / 158 px tall) */
export const ROAD_CAR_ASPECT: Record<CarKind, number> = { car: 196 / 360, limo: 145 / 360, sports: 158 / 360 };

/** Taillight centres (fractions of the art box): a soft red glow keeps a far-away car readable at night. */
const TAIL: Record<CarKind, { y: number; xs: [number, number] }> = { car: { y: 0.36, xs: [0.08, 0.33] }, limo: { y: 0.33, xs: [0.03, 0.31] }, sports: { y: 0.35, xs: [0.06, 0.41] } };
function Taillights({ kind }: { kind: CarKind }) {
  const t = TAIL[kind];
  return <>{t.xs.map((x, i) => <View key={i} style={{ position: 'absolute', left: `${x * 100 - 2.5}%`, top: `${t.y * 100 - 3.5}%`, width: '5%', height: '7%', borderRadius: 999, backgroundColor: 'rgba(255,80,90,0.85)', boxShadow: '0 0 3px 1px rgba(255,40,60,0.55)' } as any} />)}</>;
}

type Live = Trip & { id: number };
declare global { var __pricelifeRoadCars: any }

function safeGet(key: string): string | null { try { return (globalThis as any).localStorage?.getItem(key) ?? null; } catch { return null; } }

export function RoadTraffic({ W, mapH, reduced, paused }: { W: number; mapH: number; reduced: boolean; paused: boolean }) {
  const k = W / MAP_W;
  const route = useMemo(() => buildRoute(), []);
  const fast = useMemo(() => (web && typeof window !== 'undefined' ? readAmbientFlag(window.location.search, safeGet('pricelife.ambient')).fast : false), []);
  const active = web && !reduced && !paused;
  const [cars, setCars] = useState<Live[]>([]);
  const els = useRef<Record<number, any>>({});
  const st = useRef({ cars: [] as Live[], ids: 0, history: [] as CarKind[], first: true, frozen: null as null | { kind: CarKind; u: number }, k, active });
  st.current.k = k; st.current.active = active;

  // scheduler: random gaps, at most two cars, never one catching another
  useEffect(() => {
    if (!active) return;
    let timer: any;
    const tick = () => {
      const S = st.current;
      if (!S.frozen) {
        const kind = nextCarKind(Math.random, S.history);
        const trip = planTrip(Math.random, performance.now(), S.cars, kind);
        if (trip) {
          S.history.push(kind); if (S.history.length > 6) S.history.shift();
          S.cars = [...S.cars, { ...trip, id: ++S.ids }]; setCars(S.cars);
        }
      }
      timer = setTimeout(tick, trip0(S.first)); S.first = false;
    };
    const trip0 = (first: boolean) => nextRoadDelay(Math.random, first, fast);
    timer = setTimeout(tick, trip0(st.current.first)); st.current.first = false;
    return () => clearTimeout(timer);
  }, [active]);

  // animation: one transform per car per frame
  useEffect(() => {
    if (!active) return;
    let raf = 0;
    const frame = () => {
      const S = st.current; const now = performance.now();
      let changed = false;
      for (const c of S.cars) {
        const el = els.current[c.id]; if (!el?.style) continue;
        const u = S.frozen && S.frozen.kind === c.kind ? S.frozen.u : (now - c.start) / c.ms;
        if (u >= 1 && !S.frozen) { changed = true; continue; }
        const p = poseAt(route, u, c.kind);
        const w = p.w * S.k, h = w * ROAD_CAR_ASPECT[c.kind];
        el.style.transform = `translate3d(${(p.x * S.k - w / 2).toFixed(1)}px, ${(p.y * S.k - h * 0.93).toFixed(1)}px, 0) rotate(${p.tilt.toFixed(2)}deg) scaleX(${p.flip ? -1 : 1})`;
        el.style.width = `${w.toFixed(1)}px`; el.style.height = `${h.toFixed(1)}px`;
        el.style.opacity = p.opacity.toFixed(3);
      }
      if (changed) { S.cars = S.cars.filter((c) => S.frozen || now < c.start + c.ms); setCars(S.cars); }
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [active, route]);

  // a hidden tab pauses the cars where they are (their clocks shift by the time away)
  const hiddenAt = useRef(0);
  useEffect(() => {
    if (!web) return;
    if (paused) { hiddenAt.current = performance.now(); return; }
    if (hiddenAt.current) { const d = performance.now() - hiddenAt.current; st.current.cars = st.current.cars.map((c) => ({ ...c, start: c.start + d })); hiddenAt.current = 0; }
  }, [paused]);

  // debug / e2e hook: freeze one car at a travel fraction (frame captures of the occlusion points), or list the cars
  useEffect(() => {
    if (!web) return;
    globalThis.__pricelifeRoadCars = {
      cars: () => st.current.cars.map((c) => ({ kind: c.kind, u: (performance.now() - c.start) / c.ms })),
      freeze: (kind: CarKind, u: number) => {
        const S = st.current; S.frozen = { kind, u };
        if (!S.cars.some((c) => c.kind === kind)) { S.cars = [{ kind, start: performance.now(), ms: 20_000, id: ++S.ids }]; setCars(S.cars); }
        else { S.cars = S.cars.filter((c) => c.kind === kind).slice(0, 1); setCars(S.cars); }
      },
      /** travel fraction where the car is closest to a map point (non-hidden stretch) */
      uNear: (x: number, y: number) => { let best = 0, bd = 1e9; for (const s of route) { const d = Math.hypot(s.x - x, s.y - y); if (d < bd && !s.hidden) { bd = d; best = s.t; } } return best; },
      unfreeze: () => { st.current.frozen = null; },
      occluders: OCCLUDERS.map((o) => o.id),
    };
  }, [route]);

  if (!active) return null;
  return (
    <View pointerEvents="none" testID="road-traffic" style={{ position: 'absolute', left: 0, top: 0, width: W, height: mapH, overflow: 'hidden' }}>
      {cars.map((c) => (
        <View key={c.id} ref={(r) => { if (r) els.current[c.id] = r; else delete els.current[c.id]; }} testID={`road-car-${c.kind}`} accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
          style={{ position: 'absolute', left: 0, top: 0, width: 1, height: 1, opacity: 0, transformOrigin: '50% 90%', willChange: 'transform, opacity' } as any}>
          <Image source={ROAD_CAR_IMG[c.kind]} style={{ width: '100%', height: '100%' }} resizeMode="contain" />
          <Taillights kind={c.kind} />
        </View>
      ))}
    </View>
  );
}

/** Pieces of the painted map (cabin roof, pines, Comfortable house roof, mansion hedge) drawn over the road cars. */
export function RoadOccluders({ W, mapH, reduced }: { W: number; mapH: number; reduced: boolean }) {
  if (!web || reduced) return null;
  const k = W / MAP_W;
  return (
    <View pointerEvents="none" testID="road-occluders" style={{ position: 'absolute', left: 0, top: 0, width: W, height: mapH }}>
      {OCCLUDERS.map((o) => {
        const xs = o.poly.map((p) => p[0]), ys = o.poly.map((p) => p[1]);
        const x0 = Math.min(...xs), y0 = Math.min(...ys), x1 = Math.max(...xs), y1 = Math.max(...ys);
        const clip = `polygon(${o.poly.map(([x, y]) => `${((x - x0) * k).toFixed(1)}px ${((y - y0) * k).toFixed(1)}px`).join(', ')})`;
        return (
          <View key={o.id} testID={`road-occluder-${o.id}`} style={{ position: 'absolute', left: x0 * k, top: y0 * k, width: (x1 - x0) * k, height: (y1 - y0) * k, overflow: 'hidden', clipPath: clip } as any}>
            <Image source={NEON.map} style={{ position: 'absolute', left: -x0 * k, top: -y0 * k, width: W, height: mapH }} resizeMode="cover" />
          </View>
        );
      })}
    </View>
  );
}
