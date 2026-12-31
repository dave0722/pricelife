/**
 * t949u / Phase 3 HD architectural pass: procedural emergency-service landmarks (fire station, police HQ, hospital),
 * CC0 by construction with procSurface normal/roughness detail, framed windows & mullions, cornice/plinth trim,
 * rooftop HVAC & comms masts, bay sconces, and safety bollards.
 */
import * as THREE from 'three';
import { STATIONS, STATION_APRON, stationLevel, type Station } from './layout';
import type { Collider } from './physics';
import { stationPieces, type Deck } from './geo/roofs';
import { buildEnterablePoliceHQ, type PoliceStationInterior } from './policeSystem';
import { applyDetail } from '../gfx/procSurface';

export interface StationVehicle { model: string; x: number; z: number; rotY: number; scale: number; y: number }
const sign = (text: string, bg: string, fg: string, w = 1024, h = 160) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d')!;
  x.fillStyle = bg; x.fillRect(0, 0, w, h); x.fillStyle = fg; x.font = `900 ${Math.round(h * 0.62)}px system-ui, sans-serif`; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(text, w / 2, h / 2 + 4);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; };
const crossTex = () => { const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d')!; x.fillStyle = '#ffffff'; x.fillRect(0, 0, 128, 128); x.fillStyle = '#e0202a'; x.fillRect(46, 14, 36, 100); x.fillRect(14, 46, 100, 36);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; };
const helipadTex = () => { const c = document.createElement('canvas'); c.width = c.height = 256; const x = c.getContext('2d')!;
  x.fillStyle = '#3d4550'; x.fillRect(0, 0, 256, 256);
  x.strokeStyle = '#facc15'; x.lineWidth = 14; x.beginPath(); x.arc(128, 128, 106, 0, Math.PI * 2); x.stroke();
  x.fillStyle = '#ffffff'; x.font = '900 130px system-ui, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('H', 128, 134);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; };

export function buildStations(): { group: THREE.Group; colliders: Collider[]; vehicles: StationVehicle[]; signs: THREE.MeshStandardMaterial[]; decks: Deck[]; policeInterior: PoliceStationInterior | null } {
  const group = new THREE.Group(); group.name = 'stations'; let policeInterior: PoliceStationInterior | null = null; const colliders: Collider[] = []; const decks: Deck[] = []; const vehicles: StationVehicle[] = []; const signs: THREE.MeshStandardMaterial[] = [];
  const box = (g: THREE.Group, w: number, h: number, d: number, x: number, y: number, z: number, m: THREE.Material) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); b.position.set(x, y + h / 2, z); b.castShadow = true; b.receiveShadow = true; g.add(b); return b; };
  const std = (c: number, r = 0.8, extra: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: r, ...extra });
  const glass = std(0x182838, 0.12, { metalness: 0.55, envMapIntensity: 1.5 });
  const concrete = applyDetail(std(0x9a9a96, 0.92), 'asphalt');
  const white = applyDetail(std(0xeeefec, 0.72), 'wall');
  const stoneTrim = applyDetail(std(0xd6d2c8, 0.78), 'wall');
  const darkMetal = std(0x2b313a, 0.42, { metalness: 0.65 });
  const hvacMat = applyDetail(std(0x88929b, 0.55, { metalness: 0.35 }), 'wall');
  const redBollard = std(0xc81e1e, 0.45, { metalness: 0.2 });
  const warmLamp = new THREE.MeshStandardMaterial({ color: 0xffe4a8, emissive: 0xffc864, emissiveIntensity: 1.2, roughness: 0.2 });
  signs.push(warmLamp);
  const signMat = (t: THREE.Texture) => { const m = new THREE.MeshStandardMaterial({ map: t, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: 0.6, roughness: 0.5 }); signs.push(m); return m; };

  for (const st of STATIONS) {
    const g = new THREE.Group(); const y0 = padTop(st); g.position.set(st.x, y0, st.z); g.rotation.y = st.rotY; const W = st.w, D = st.d, F = D / 2;
    box(g, W + 4, 3.12, D + STATION_APRON, 0, -3.0, STATION_APRON / 2, concrete);

    if (st.kind === 'fire') {
      const brick = applyDetail(std(0x9b2f25, 0.88), 'wall');
      // Main brick hall + stone plinth + cornice parapet coping
      box(g, W, 9, D, 0, 0, 0, brick);
      box(g, W + 0.35, 0.85, D + 0.35, 0, 0, 0, stoneTrim);
      box(g, W + 0.6, 0.65, D + 0.6, 0, 8.9, 0, stoneTrim);
      box(g, W + 0.2, 0.45, 0.45, 0, 9.55, F - 0.1, brick);
      box(g, W + 0.2, 0.45, 0.45, 0, 9.55, -F + 0.1, brick);
      // Hose tower with cornice, louvered vents, comms mast & red beacon
      const tx = -W / 2 + 2.25, tz = -F + 2.25;
      box(g, 4.5, 15, 4.5, tx, 0, tz, brick);
      box(g, 4.9, 0.55, 4.9, tx, 14.8, tz, stoneTrim);
      for (const lz of [tz + 2.28, tz - 2.28]) box(g, 2.2, 1.4, 0.16, tx, 12.2, lz, darkMetal);
      box(g, 0.16, 3.4, 0.16, tx, 15.35, tz, darkMetal);
      const beacon = new THREE.MeshStandardMaterial({ color: 0xff2b2b, emissive: 0xff2020, emissiveIntensity: 1.6, roughness: 0.2 }); signs.push(beacon);
      box(g, 0.36, 0.36, 0.36, tx, 18.75, tz, beacon);
      // Sectional garage bay doors with steel frames, transom windows, ribs & safety bollards
      const door = applyDetail(std(0xe8e3d8, 0.55, { metalness: 0.15 }), 'wall');
      for (const dx of [-8, 0, 8]) {
        box(g, 6.65, 5.9, 0.28, dx, 0, F + 0.04, darkMetal);
        box(g, 6.2, 5.6, 0.25, dx, 0, F + 0.12, door);
        for (const ry of [1.2, 2.4, 3.6]) box(g, 6.2, 0.14, 0.3, dx, ry, F + 0.16, darkMetal);
        box(g, 5.7, 0.85, 0.28, dx, 4.4, F + 0.16, glass);
        // Warm overhead sconce & flanking bollards
        box(g, 0.55, 0.24, 0.35, dx, 6.0, F + 0.22, warmLamp);
        for (const bs of [-3.55, 3.55]) box(g, 0.22, 1.05, 0.22, dx + bs, 0.12, F + 0.85, redBollard);
      }
      // Side framed windows + rooftop HVAC units
      for (const sz of [-F * 0.45, 0, F * 0.45]) {
        for (const sx of [-W / 2 - 0.06, W / 2 + 0.06]) {
          box(g, 0.22, 2.2, 2.6, sx, 4.8, sz, darkMetal);
          box(g, 0.26, 1.9, 2.3, sx, 4.95, sz, glass);
          box(g, 0.35, 0.2, 2.8, sx, 4.65, sz, stoneTrim);
        }
      }
      for (const hx of [2.5, 6.5]) {
        box(g, 2.4, 1.25, 1.8, hx, 9.55, -1.5, hvacMat);
        box(g, 1.8, 0.18, 1.2, hx, 10.8, -1.5, darkMetal);
      }
      box(g, W * 0.8, 1.5, 0.24, 0, 6.65, F + 0.16, signMat(sign('FIRE STATION 1', '#7d1d16', '#ffffff')));
      for (const dx of [-8, 0]) vehicles.push(place(st, y0, dx, 'fire-truck'));

    } else if (st.kind === 'police') {
      policeInterior = buildEnterablePoliceHQ(g, st, y0, colliders, signs);
      const lamp = new THREE.MeshStandardMaterial({ color: 0x2a5cff, emissive: 0x2a5cff, emissiveIntensity: 1.4 }); signs.push(lamp); for (const dx of [-4.2, 4.2]) { box(g, 0.25, 3, 0.25, dx, 0, F + 0.6, darkMetal); box(g, 0.6, 0.6, 0.6, dx, 3, F + 0.6, lamp); }
      for (const dx of [-9, -3, 3]) vehicles.push(place(st, y0, dx, 'police-car'));

    } else {
      // City Hospital: granite plinth, precast white tower, curtain-wall windows with vertical mullions, rooftop helipad & chillers
      box(g, W + 0.4, 1.1, D + 0.4, 0, 0, 0, darkMetal);
      box(g, W, 15, D, 0, 0, 0, white);
      box(g, W + 0.5, 0.55, D + 0.5, 0, 14.8, 0, stoneTrim);
      box(g, W * 0.45, 6, D + 0.2, W * 0.22, 15, 0, white);
      box(g, W * 0.45 + 0.4, 0.45, D + 0.6, W * 0.22, 20.85, 0, stoneTrim);
      for (let fl = 0; fl < 4; fl++) {
        const wy = 2.6 + fl * 3.35;
        box(g, W - 1.6, 1.55, 0.24, 0, wy, F + 0.05, glass);
        box(g, W - 1.2, 0.22, 0.34, 0, wy - 0.16, F + 0.08, stoneTrim);
        // Side windows
        for (const sx of [-W / 2 - 0.05, W / 2 + 0.05]) box(g, 0.22, 1.5, D - 3.6, sx, wy, 0, glass);
      }
      // Vertical curtain-wall mullions across front facade
      for (let mx = -W / 2 + 2.4; mx <= W / 2 - 2.4; mx += 3.2) {
        box(g, 0.22, 13.6, 0.28, mx, 1.2, F + 0.12, darkMetal);
      }
      // Rooftop helipad & HVAC chillers on main deck
      const hpad = new THREE.Mesh(new THREE.PlaneGeometry(8.5, 8.5), new THREE.MeshStandardMaterial({ map: helipadTex(), roughness: 0.78 }));
      hpad.rotation.x = -Math.PI / 2; hpad.position.set(-W * 0.22, 15.38, 0); g.add(hpad);
      for (const hx of [W * 0.12, W * 0.32]) box(g, 2.8, 1.5, 2.2, hx, 21.3, -1.2, hvacMat);
      box(g, W * 0.55, 1.6, 0.24, -W * 0.18, 15.6, F + 0.14, signMat(sign('CITY HOSPITAL', '#ffffff', '#c8141e')));
      box(g, 4.35, 4.35, 0.18, W * 0.22, 15.82, F + 0.06, darkMetal);
      const cross = new THREE.Mesh(new THREE.PlaneGeometry(4, 4), signMat(crossTex())); cross.position.set(W * 0.22, 18, F + 0.18); g.add(cross);
      // EMERGENCY canopy with soffit lighting & steel columns
      box(g, 9.4, 0.55, 6.4, W / 2 - 5, 4.2, F + 3.2, white);
      box(g, 9.6, 0.18, 6.6, W / 2 - 5, 4.72, F + 3.2, darkMetal);
      box(g, 6.4, 0.12, 0.6, W / 2 - 5, 4.12, F + 3.2, warmLamp);
      for (const dx of [W / 2 - 9, W / 2 - 1]) {
        box(g, 0.38, 4.2, 0.38, dx, 0, F + 6, darkMetal);
        box(g, 0.58, 0.55, 0.58, dx, 0, F + 6, concrete);
      }
      box(g, 8, 0.85, 0.22, W / 2 - 5, 4.65, F + 6.32, signMat(sign('EMERGENCY', '#c8141e', '#ffffff', 768, 128)));
      for (const dx of [-8, -1.5]) vehicles.push(place(st, y0, dx, 'ambulance'));
    }
    group.add(g);
    const sp = stationPieces(st, y0); if (st.kind !== 'police') colliders.push(...sp.cols); decks.push(...sp.decks);
  }
  return { group, colliders, vehicles, signs, decks, policeInterior };
}
function padTop(st: Station): number { return stationLevel(st); }
function place(st: Station, y0: number, dx: number, model: string): StationVehicle {
  const lz = st.d / 2 + STATION_APRON * 0.5; const c = Math.cos(st.rotY), s = Math.sin(st.rotY); const x = st.x + dx * c + lz * s, z = st.z - dx * s + lz * c;
  return { model, x, z, rotY: st.rotY, scale: 1, y: y0 + 0.12 + 0.07 };
}
