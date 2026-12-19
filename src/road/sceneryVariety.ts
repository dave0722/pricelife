import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/**
 * Sliding-window anti-repetition picker (per-side history window of 3–4 items)
 * so Road to Riches never stamps identical storefronts, awnings, or trees back-to-back.
 */
export class AntiRepeatPicker<T> {
  private histLeft: T[] = [];
  private histRight: T[] = [];
  constructor(private readonly pool: readonly T[], private readonly windowSize = 3) {}

  pick(side: -1 | 1, rng: () => number): T {
    const hist = side < 0 ? this.histLeft : this.histRight;
    const candidates = this.pool.filter((item) => !hist.includes(item));
    const list = candidates.length > 0 ? candidates : this.pool;
    const chosen = list[Math.floor(rng() * list.length) % list.length];
    hist.push(chosen);
    while (hist.length > this.windowSize) hist.shift();
    return chosen;
  }

  reset() {
    this.histLeft.length = 0;
    this.histRight.length = 0;
  }
}

export const SHOP_ARCHETYPES = [
  'vshop_brick',
  'vshop_sandstone',
  'vshop_stucco',
  'vshop_glass',
  'vshop_loft',
  'vshop_timber',
] as const;
export type ShopArchetype = (typeof SHOP_ARCHETYPES)[number];

function vcol(geo: THREE.BufferGeometry, hex: number): THREE.BufferGeometry {
  const g = geo.index ? geo.toNonIndexed() : geo;
  const n = g.attributes.position.count;
  const c = new THREE.Color(hex);
  const arr = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    arr[i * 3] = c.r;
    arr[i * 3 + 1] = c.g;
    arr[i * 3 + 2] = c.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  return g;
}

/**
 * Builds 6 distinct, vertex-colored, low-draw-call architectural storefront & building geometries
 * (varied facades, roofs, awning colors, window bays, balconies, and rooftop HVAC — ZERO repeated white+red boxes).
 * Oriented with front facade facing +Z so world.ts face(side) turns it cleanly toward the road.
 */
export function buildVariedShopGeometries(): Record<ShopArchetype, THREE.BufferGeometry> {
  const specs: Record<ShopArchetype, {
    w: number; h: number; d: number;
    facade: number; trim: number; awning: number; glass: number;
    roof: 'parapet' | 'gable' | 'stepped' | 'mansard';
    balcony?: boolean; hvac?: boolean;
  }> = {
    vshop_brick:     { w: 9.6,  h: 9.2,  d: 7.4, facade: 0x8f3f32, trim: 0xd8cec0, awning: 0x1d3b5c, glass: 0x1b2b3b, roof: 'parapet', balcony: true, hvac: true },
    vshop_sandstone: { w: 10.4, h: 11.4, d: 7.8, facade: 0xc9b38f, trim: 0x6f5e48, awning: 0x1f563e, glass: 0x203242, roof: 'stepped', hvac: true },
    vshop_stucco:    { w: 8.8,  h: 7.6,  d: 6.8, facade: 0xd9cbb8, trim: 0x4c5460, awning: 0x732334, glass: 0x1e2e3d, roof: 'gable',   balcony: true },
    vshop_glass:     { w: 11.2, h: 13.8, d: 8.2, facade: 0x3b4d63, trim: 0x8fa3b8, awning: 0x2d3a4b, glass: 0x4d7ca8, roof: 'parapet', hvac: true },
    vshop_loft:      { w: 10.0, h: 10.5, d: 7.6, facade: 0x5c626b, trim: 0x2e3238, awning: 0xb57c24, glass: 0x1b2836, roof: 'mansard', balcony: true, hvac: true },
    vshop_timber:    { w: 8.4,  h: 6.8,  d: 6.6, facade: 0x7d5c3e, trim: 0x3e2f22, awning: 0x235f6b, glass: 0x253746, roof: 'gable' },
  };

  const out = {} as Record<ShopArchetype, THREE.BufferGeometry>;
  for (const key of SHOP_ARCHETYPES) {
    const s = specs[key];
    const parts: THREE.BufferGeometry[] = [];
    // Main volume
    parts.push(vcol(new THREE.BoxGeometry(s.w, s.h, s.d).translate(0, s.h * 0.5, 0), s.facade));
    // Ground-floor storefront display window
    parts.push(vcol(new THREE.BoxGeometry(s.w * 0.76, 2.5, 0.16).translate(0, 1.65, s.d * 0.5 + 0.04), s.glass));
    // Storefront entry door recess
    parts.push(vcol(new THREE.BoxGeometry(1.35, 2.35, 0.22).translate(-s.w * 0.26, 1.2, s.d * 0.5 + 0.06), s.trim));
    // Sloped colored awning (never identical red!)
    const awn = new THREE.BoxGeometry(s.w * 0.84, 0.22, 1.35);
    awn.rotateX(0.32);
    awn.translate(0, 3.25, s.d * 0.5 + 0.56);
    parts.push(vcol(awn, s.awning));
    // Upper-floor individual recessed window bays
    const floors = Math.max(1, Math.floor((s.h - 4.0) / 3.1));
    const cols = Math.max(2, Math.floor(s.w / 3.0));
    for (let fl = 0; fl < floors; fl++) {
      const wy = 4.9 + fl * 3.0;
      if (wy > s.h - 1.1) continue;
      for (let c = 0; c < cols; c++) {
        const wx = ((c + 0.5) / cols - 0.5) * (s.w * 0.78);
        parts.push(vcol(new THREE.BoxGeometry(1.25, 1.65, 0.14).translate(wx, wy, s.d * 0.5 + 0.04), s.glass));
        parts.push(vcol(new THREE.BoxGeometry(1.45, 0.16, 0.22).translate(wx, wy - 0.88, s.d * 0.5 + 0.08), s.trim));
      }
      if (s.balcony && fl === 0) {
        parts.push(vcol(new THREE.BoxGeometry(s.w * 0.62, 0.18, 0.85).translate(0, wy - 0.95, s.d * 0.5 + 0.42), s.trim));
        parts.push(vcol(new THREE.BoxGeometry(s.w * 0.62, 0.72, 0.08).translate(0, wy - 0.52, s.d * 0.5 + 0.80), s.trim));
      }
    }
    // Distinct roof silhouette
    if (s.roof === 'parapet') {
      parts.push(vcol(new THREE.BoxGeometry(s.w + 0.3, 0.65, s.d + 0.3).translate(0, s.h + 0.28, 0), s.trim));
    } else if (s.roof === 'stepped') {
      parts.push(vcol(new THREE.BoxGeometry(s.w + 0.25, 0.55, s.d + 0.25).translate(0, s.h + 0.25, 0), s.trim));
      parts.push(vcol(new THREE.BoxGeometry(s.w * 0.65, 0.95, s.d * 0.65).translate(0, s.h + 0.9, 0), s.facade));
    } else if (s.roof === 'gable') {
      const gRoof = new THREE.ConeGeometry(Math.max(s.w, s.d) * 0.72, 2.5, 4);
      gRoof.rotateY(Math.PI / 4);
      gRoof.scale(s.w / Math.max(s.w, s.d), 1, s.d / Math.max(s.w, s.d));
      gRoof.translate(0, s.h + 1.25, 0);
      parts.push(vcol(gRoof, s.trim));
    } else if (s.roof === 'mansard') {
      const mRoof = new THREE.CylinderGeometry(s.w * 0.42, s.w * 0.56, 1.8, 4);
      mRoof.rotateY(Math.PI / 4);
      mRoof.scale(1, 1, s.d / s.w);
      mRoof.translate(0, s.h + 0.9, 0);
      parts.push(vcol(mRoof, s.trim));
    }
    // Rooftop HVAC unit
    if (s.hvac) {
      parts.push(vcol(new THREE.BoxGeometry(1.6, 0.95, 1.4).translate(s.w * 0.18, s.h + 0.85, -s.d * 0.12), 0x7b828c));
    }

    const merged = mergeGeometries(parts, false);
    for (const p of parts) p.dispose();
    out[key] = merged;
  }
  return out;
}
