/**
 * t949u: procedural emergency-service landmarks (fire station, police HQ, hospital), CC0 by construction: boxes + canvas signs,
 * a handful of draw calls each. Returns the group, oriented-box colliders, and the parked vehicle places on each apron.
 */
import * as THREE from 'three';
import { STATIONS, STATION_APRON, stationLevel, type Station } from './layout';
import type { Collider } from './physics';
import { stationPieces, type Deck } from './geo/roofs';

export interface StationVehicle { model: string; x: number; z: number; rotY: number; scale: number; y: number }
const sign = (text: string, bg: string, fg: string, w = 1024, h = 160) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d')!;
  x.fillStyle = bg; x.fillRect(0, 0, w, h); x.fillStyle = fg; x.font = `900 ${Math.round(h * 0.62)}px system-ui, sans-serif`; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(text, w / 2, h / 2 + 4);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; };
const crossTex = () => { const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d')!; x.fillStyle = '#ffffff'; x.fillRect(0, 0, 128, 128); x.fillStyle = '#e0202a'; x.fillRect(46, 14, 36, 100); x.fillRect(14, 46, 100, 36);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; };

export function buildStations(): { group: THREE.Group; colliders: Collider[]; vehicles: StationVehicle[]; signs: THREE.MeshStandardMaterial[]; decks: Deck[] } {
  const group = new THREE.Group(); group.name = 'stations'; const colliders: Collider[] = []; const decks: Deck[] = []; const vehicles: StationVehicle[] = []; const signs: THREE.MeshStandardMaterial[] = [];
  const box = (g: THREE.Group, w: number, h: number, d: number, x: number, y: number, z: number, m: THREE.Material) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); b.position.set(x, y + h / 2, z); b.castShadow = true; b.receiveShadow = true; g.add(b); return b; };
  const std = (c: number, r = 0.8, extra: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: r, ...extra });
  const glass = std(0x1c2a38, 0.15, { metalness: 0.4 }); const concrete = std(0x9a9a96, 0.95); const white = std(0xf1f1ee, 0.7);
  const signMat = (t: THREE.Texture) => { const m = new THREE.MeshStandardMaterial({ map: t, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: 0.6, roughness: 0.5 }); signs.push(m); return m; };
  for (const st of STATIONS) {
    const g = new THREE.Group(); const y0 = padTop(st); g.position.set(st.x, y0, st.z); g.rotation.y = st.rotY; const W = st.w, D = st.d, F = D / 2; // front face at local z = +F
    box(g, W + 4, 3.12, D + STATION_APRON, 0, -3.0, STATION_APRON / 2, concrete); // forecourt / apron slab: a level pad at the highest ground point, skirt hides slopes
    if (st.kind === 'fire') {
      const brick = std(0x9b2f25, 0.9); box(g, W, 9, D, 0, 0, 0, brick); box(g, W + 0.4, 0.8, D + 0.4, 0, 9, 0, white); box(g, 4.5, 15, 4.5, -W / 2 + 2.25, 0, -F + 2.25, brick); // hose tower
      const door = std(0xe8e3d8, 0.6); for (const dx of [-8, 0, 8]) { box(g, 6.2, 5.6, 0.25, dx, 0, F + 0.05, door); box(g, 6.2, 0.18, 0.3, dx, 2.4, F + 0.12, std(0xb9b2a5)); }
      box(g, W * 0.8, 1.5, 0.2, 0, 6.4, F + 0.12, signMat(sign('FIRE STATION 1', '#7d1d16', '#ffffff')));
      for (const dx of [-8, 0]) vehicles.push(place(st, y0, dx, 'fire-truck'));
    } else if (st.kind === 'police') {
      const navy = std(0x24375e, 0.7); box(g, W, 4, D, 0, 0, 0, navy); box(g, W, 6, D, 0, 4, 0, std(0xc9ccd1, 0.8)); box(g, W + 0.3, 0.6, D + 0.3, 0, 10, 0, navy);
      box(g, 6, 3.2, 0.25, 0, 0, F + 0.05, glass); for (let i = -2; i <= 2; i++) if (i) box(g, 3.6, 2, 0.2, i * 5.2, 5.5, F + 0.06, glass);
      box(g, W * 0.6, 1.4, 0.2, 0, 8.2, F + 0.12, signMat(sign('POLICE', '#14254a', '#ffffff', 768)));
      const lamp = new THREE.MeshStandardMaterial({ color: 0x2a5cff, emissive: 0x2a5cff, emissiveIntensity: 1.4 }); signs.push(lamp); for (const dx of [-3.6, 3.6]) { box(g, 0.25, 3, 0.25, dx, 0, F + 0.6, std(0x222222)); box(g, 0.6, 0.6, 0.6, dx, 3, F + 0.6, lamp); }
      for (const dx of [-9, -3, 3]) vehicles.push(place(st, y0, dx, 'police-car'));
    } else {
      box(g, W, 15, D, 0, 0, 0, white); box(g, W * 0.45, 6, D + 0.2, W * 0.22, 15, 0, white); for (let fl = 0; fl < 4; fl++) box(g, W - 2, 1.4, 0.2, 0, 2.6 + fl * 3.4, F + 0.05, glass);
      box(g, W * 0.55, 1.6, 0.2, -W * 0.18, 15.6, F + 0.12, signMat(sign('CITY HOSPITAL', '#ffffff', '#c8141e')));
      const cross = new THREE.Mesh(new THREE.PlaneGeometry(4, 4), signMat(crossTex())); cross.position.set(W * 0.22, 18, F + 0.12); g.add(cross);
      // EMERGENCY canopy on the side of the apron (ambulance bay), on two posts
      box(g, 9, 0.4, 6, W / 2 - 5, 4.2, F + 3.2, white); for (const dx of [W / 2 - 9, W / 2 - 1]) box(g, 0.3, 4.2, 0.3, dx, 0, F + 6, std(0x888888));
      box(g, 8, 0.8, 0.2, W / 2 - 5, 4.6, F + 6.25, signMat(sign('EMERGENCY', '#c8141e', '#ffffff', 768, 128)));
      for (const dx of [-8, -1.5]) vehicles.push(place(st, y0, dx, 'ambulance'));
    }
    group.add(g);
    const sp = stationPieces(st, y0); colliders.push(...sp.cols); decks.push(...sp.decks); // t1041u: walls up to the true roof, walkable roof tiers (+ the EMERGENCY canopy)
  }
  return { group, colliders, vehicles, signs, decks };
}
/** a vehicle on the apron, nose to the street (model +Z = building front) */
/** t949u: the ground under building + apron is graded level (layout.ts STATION_PADS), so the slab sits flush on it */
function padTop(st: Station): number { return stationLevel(st); }
function place(st: Station, y0: number, dx: number, model: string): StationVehicle {
  const lz = st.d / 2 + STATION_APRON * 0.5; const c = Math.cos(st.rotY), s = Math.sin(st.rotY); const x = st.x + dx * c + lz * s, z = st.z - dx * s + lz * c;
  return { model, x, z, rotY: st.rotY, scale: 1, y: y0 + 0.12 + 0.07 };
}
