/**
 * PRICELIFE WORLD speedway <-> scene glue (David t1025u): the opponents' 3D cars (the same vehicle models and wheel animation as
 * the player's), name tags, the player's grid hold and car-to-car collisions, the start lights. The sim (raceSim.ts) is pure; this file is
 * the only place that talks to the scene. Everything it adds is removed again by dispose().
 */
import * as THREE from 'three';
import type { WorldScene, Racer } from './scene';
import type { RaceSim } from './raceSim';
import type { TrackScene } from './trackScene';
import { WORLD_VEHICLES } from './vehicles';
import { track } from './track';

/** the five opponents' cars: ground vehicles close to the player's speed, never the player's own model */
export function pickModels(playerId: string, playerTop: number, seed: number, n = 5): string[] {
  const pool = WORLD_VEHICLES.filter((v) => !v.foot && !v.fly && !v.hover && !v.emergency && v.top >= 20 && v.id !== playerId && v.source === 'new' && !/bus|motorhome|shuttle|van|truck|tractor|limo/i.test(v.id) || (v.source === 'rr' && !v.foot && !v.fly && !v.hover && v.top >= 24 && v.id !== playerId && !/bus|truck|tractor/i.test(v.id)));
  const sorted = [...pool].sort((a, b) => Math.abs(a.top - playerTop) - Math.abs(b.top - playerTop)).slice(0, Math.max(n + 3, 8));
  let s = seed >>> 0 || 1; const r = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
  for (let i = sorted.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [sorted[i], sorted[j]] = [sorted[j], sorted[i]]; }
  const out = sorted.slice(0, n).map((v) => v.id); while (out.length < n) out.push(sorted[out.length % Math.max(1, sorted.length)]?.id ?? playerId); return out;
}
function tagSprite(name: string, color: string): THREE.Sprite {
  const c = document.createElement('canvas'); c.width = 256; c.height = 64; const g = c.getContext('2d')!; g.fillStyle = 'rgba(10,6,28,0.78)'; g.beginPath(); (g as any).roundRect?.(2, 6, 252, 52, 26); g.fill(); g.strokeStyle = color; g.lineWidth = 4; g.stroke();
  g.font = '800 30px system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#fff'; g.shadowColor = color; g.shadowBlur = 8; g.fillText(name, 128, 34);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; const m = new THREE.SpriteMaterial({ map: t, transparent: true, depthWrite: false, depthTest: false }); const sp = new THREE.Sprite(m); sp.scale.set(4.2, 1.05, 1); sp.renderOrder = 20; return sp;
}
export interface Rig { update(dt: number): void; ready(): boolean; dispose(): void }
export function createRig(scene: WorldScene, sim: RaceSim, trk: TrackScene | null): Rig {
  const racers = new Map<string, Racer>(); const tags = new Map<string, THREE.Sprite>(); let dead = false; let loaded = 0; const ai = sim.cars.filter((c) => !c.isPlayer);
  for (const c of ai) {
    const sp = tagSprite(c.name, c.color); sp.visible = false; scene.overlay.add(sp); tags.set(c.id, sp);
    scene.createRacer(c.model).then((r) => { if (dead) { r.dispose(); return; } racers.set(c.id, r); scene.overlay.add(r.group); r.hw = Math.max(r.hw, 0.8); loaded++; })
      .catch(() => { loaded++; });
  }
  scene.setDynamicColliders((x, z) => { const hold = sim.holdColliders(); const cars = sim.carColliders(sim.player, { x, z, r: 14 }); return hold ? [...cars, ...hold] : cars.length ? cars : null; });
  let lastLights = -1; let f = 0;
  return {
    ready: () => loaded >= ai.length,
    update() {
      f++; const p = scene.pose();
      for (const c of ai) { const r = racers.get(c.id); if (r) r.setPose(c.car.x, c.car.y, c.car.z, c.car.heading, c.car.steer, c.car.speed);
        const sp = tags.get(c.id)!; const d = Math.hypot(c.car.x - p.x, c.car.z - p.z); sp.visible = d < 70 && d > 4; if (sp.visible) sp.position.set(c.car.x, c.car.y + 2.7, c.car.z); }
      if (trk && sim.lights !== lastLights) { lastLights = sim.lights; trk.setLights(sim.lights); }
    },
    dispose() { dead = true; scene.setDynamicColliders(null); for (const r of racers.values()) { scene.overlay.remove(r.group); r.dispose(); } racers.clear(); for (const s of tags.values()) { scene.overlay.remove(s); (s.material as THREE.SpriteMaterial).map?.dispose(); s.material.dispose(); } tags.clear(); trk?.setLights(0); trk?.highlightSlot(null); void track; },
  };
}
