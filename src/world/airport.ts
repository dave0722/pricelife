/**
 * t946u: the private airport's security perimeter (procedural, CC0 by construction): chain-link fence round the AIRPORT
 * plateau, a guard booth, an animated boom barrier, two guards and a lit sign with the $20B requirement, plus the parked
 * flyable aircraft on the apron (enterable like any street car; flight stays inside the 480 m ceiling and each craft's top
 * speed). Locked: the barrier is down (a collider) and the fence keeps cars out; flying in over it is refused by the scene.
 */
import * as THREE from 'three';
import { AIRPORT, AIRPORT_GATE, RUNWAY, APRON, surfaceY } from './layout';
import type { Collider } from './physics';

export interface AirportBuild { group: THREE.Group; colliders: Collider[]; gate: Collider; vehicles: { model: string; x: number; z: number; rotY: number; scale: number; y: number }[]; signs: THREE.MeshStandardMaterial[]; setOpen(open: boolean, animate: boolean): void; tick(dt: number): void }
const money = (n: number) => `$${+(n / 1e9).toFixed(0)}B`;
function signTex(open: boolean): THREE.CanvasTexture { const c = document.createElement('canvas'); c.width = 1024; c.height = 512; const x = c.getContext('2d')!;
  x.fillStyle = '#0d1630'; x.fillRect(0, 0, 1024, 512); x.fillStyle = open ? '#1f9d55' : '#c8102e'; x.fillRect(0, 0, 1024, 110); x.fillStyle = '#fff'; x.textAlign = 'center'; x.textBaseline = 'middle';
  x.font = '900 70px system-ui, sans-serif'; x.fillText(open ? 'CLEARED · WELCOME' : 'SECURITY CHECKPOINT', 512, 58);
  x.font = '900 92px system-ui, sans-serif'; x.fillText('✈ PRIVATE AIRPORT', 512, 205);
  x.font = '800 64px system-ui, sans-serif'; x.fillStyle = '#FFD23F'; x.fillText(open ? 'Billionaire access granted' : `🔒 Net worth ${money(AIRPORT_GATE.required)} required`, 512, 320);
  x.font = '600 44px system-ui, sans-serif'; x.fillStyle = '#cfd6ea'; x.fillText(open ? 'Hangars + apron open to you' : 'Authorized aircraft owners only', 512, 420);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; }
function fenceTex(): THREE.CanvasTexture { const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d')!; x.clearRect(0, 0, 64, 64); x.strokeStyle = 'rgba(200,205,210,0.95)'; x.lineWidth = 3;
  x.beginPath(); x.moveTo(0, 0); x.lineTo(64, 64); x.moveTo(64, 0); x.lineTo(0, 64); x.stroke(); const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; return t; }
const stripeTex = () => { const c = document.createElement('canvas'); c.width = 256; c.height = 16; const x = c.getContext('2d')!; for (let i = 0; i < 8; i++) { x.fillStyle = i % 2 ? '#ffffff' : '#d01020'; x.fillRect(i * 32, 0, 32, 16); } const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; };

export function buildAirport(): AirportBuild {
  const group = new THREE.Group(); group.name = 'airport-security'; const colliders: Collider[] = []; const signs: THREE.MeshStandardMaterial[] = [];
  const std = (c: number, r = 0.8, e: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: r, ...e });
  const box = (g: THREE.Object3D, w: number, h: number, d: number, x: number, y: number, z: number, m: THREE.Material) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); b.position.set(x, y + h / 2, z); b.castShadow = true; b.receiveShadow = true; g.add(b); return b; };
  const Y = (x: number, z: number) => surfaceY(x, z);
  // ---- fence: posts + one chain-link plane per run (4 sides, the east side split by the gate opening)
  const ft = fenceTex(); const post = std(0x8a8f96, 0.5, { metalness: 0.6 }); const H = 3.2;
  const x0 = AIRPORT.x0 + 4, x1 = AIRPORT.x1 - 2, zN = AIRPORT.z0 - 4, zS = AIRPORT.z1 + 4; const gz0 = AIRPORT_GATE.z - AIRPORT_GATE.half, gz1 = AIRPORT_GATE.z + AIRPORT_GATE.half;
  const runs: [number, number, number, number][] = [[x0, zN, x1, zN], [x0, zS, x1, zS], [x0, zS, x0, zN], [x1, zS, x1, gz0], [x1, gz1, x1, zN]];
  const postGeo = new THREE.CylinderGeometry(0.06, 0.06, H, 6); let nPosts = 0; for (const [ax, az, bx, bz] of runs) nPosts += Math.ceil(Math.hypot(bx - ax, bz - az) / 6) + 1;
  const posts = new THREE.InstancedMesh(postGeo, post, nPosts); let pi = 0; const M = new THREE.Matrix4();
  for (const [ax, az, bx, bz] of runs) { const L = Math.hypot(bx - ax, bz - az), n = Math.ceil(L / 6); const y = Y((ax + bx) / 2, (az + bz) / 2);
    for (let i = 0; i <= n; i++) { const t = i / n, px = ax + (bx - ax) * t, pz = az + (bz - az) * t; M.makeTranslation(px, Y(px, pz) + H / 2, pz); posts.setMatrixAt(pi++, M); }
    const tex = ft.clone(); tex.repeat.set(L / 0.9, H / 0.9); tex.needsUpdate = true; const m = new THREE.MeshStandardMaterial({ map: tex, transparent: true, alphaTest: 0.35, side: THREE.DoubleSide, roughness: 0.6, metalness: 0.4 });
    const pl = new THREE.Mesh(new THREE.PlaneGeometry(L, H), m); pl.position.set((ax + bx) / 2, y + H / 2, (az + bz) / 2); pl.rotation.y = Math.atan2(-(bz - az), bx - ax); group.add(pl);
    const hx = Math.abs(bx - ax) / 2 + 0.25, hz = Math.abs(bz - az) / 2 + 0.25; colliders.push({ kind: 'box', minX: (ax + bx) / 2 - hx, maxX: (ax + bx) / 2 + hx, minZ: (az + bz) / 2 - hz, maxZ: (az + bz) / 2 + hz, id: 'airport-fence', minY: y - 4, maxY: y + H + 0.5 }); }
  posts.castShadow = true; group.add(posts);
  // ---- gatehouse: booth (south of the opening, outside the fence line), boom barrier across the opening, guards, sign
  const gx = AIRPORT_GATE.x, gy = Y(gx + 4, AIRPORT_GATE.z); const booth = new THREE.Group(); booth.position.set(gx + 4.2, gy, gz0 - 3.2); group.add(booth);
  const white = std(0xf2f2ee, 0.6), dark = std(0x1d2733, 0.3, { metalness: 0.3 }), glass = std(0x9fc7e6, 0.1, { metalness: 0.2, transparent: true, opacity: 0.55 });
  box(booth, 3.2, 0.25, 3.2, 0, 0, 0, std(0x7c7f86, 0.9)); box(booth, 2.6, 1.0, 2.6, 0, 0.25, 0, white); box(booth, 2.62, 1.2, 2.62, 0, 1.25, 0, glass); for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) box(booth, 0.16, 1.2, 0.16, sx * 1.23, 1.25, sz * 1.23, white);
  box(booth, 3.3, 0.35, 3.3, 0, 2.45, 0, dark); const lampMat = std(0xffb400, 0.4, { emissive: 0xffb400, emissiveIntensity: 1.2 }); box(booth, 0.35, 0.3, 0.35, 0, 2.8, 0, lampMat); signs.push(lampMat);
  colliders.push({ kind: 'box', minX: booth.position.x - 1.7, maxX: booth.position.x + 1.7, minZ: booth.position.z - 1.7, maxZ: booth.position.z + 1.7, id: 'airport-booth', minY: gy - 3, maxY: gy + 4 });
  // boom: post at the south edge of the opening, arm spans north across it; it pivots up to open
  const bp = new THREE.Group(); bp.position.set(gx + 0.6, gy, gz0 - 0.6); group.add(bp); box(bp, 0.5, 1.1, 0.5, 0, 0, 0, std(0xd01020, 0.5)); box(bp, 0.7, 0.3, 0.7, 0, 1.1, 0, dark);
  const pivot = new THREE.Group(); pivot.position.set(0, 1.0, 0); bp.add(pivot); const armMat = new THREE.MeshStandardMaterial({ map: stripeTex(), roughness: 0.5 });
  const arm = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.16, AIRPORT_GATE.half * 2 + 0.4), armMat); arm.position.set(0, 0, AIRPORT_GATE.half + 0.6); arm.castShadow = true; pivot.add(arm);
  const tip = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.9, 0.3), std(0x9aa0a6, 0.6)); tip.position.set(gx + 0.6, gy + 0.45, gz1 + 0.6); group.add(tip);
  const gate: Collider = { kind: 'box', minX: gx - 0.6, maxX: gx + 1.8, minZ: gz0, maxZ: gz1, id: 'gate:airport', minY: gy - 3, maxY: gy + 4 };
  // guards: hi-vis vests, caps; one at the booth door, one by the barrier
  const skin = std(0xc48a64, 0.7), navy = std(0x1e2a44, 0.8), vest = std(0xd8f000, 0.5, { emissive: 0x405000, emissiveIntensity: 0.4 }), boots = std(0x111111, 0.9);
  const guard = (x: number, z: number, rot: number) => { const g = new THREE.Group(); g.position.set(x, Y(x, z), z); g.rotation.y = rot; group.add(g);
    for (const sx of [-0.11, 0.11]) { box(g, 0.16, 0.85, 0.2, sx, 0.05, 0, navy); box(g, 0.18, 0.08, 0.28, sx, 0, 0.04, boots); }
    box(g, 0.5, 0.62, 0.3, 0, 0.9, 0, navy); box(g, 0.53, 0.5, 0.32, 0, 0.98, 0, vest); for (const sx of [-0.33, 0.33]) box(g, 0.13, 0.6, 0.15, sx, 0.92, 0, navy);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.15, 12, 10), skin); head.position.set(0, 1.72, 0); g.add(head); box(g, 0.34, 0.08, 0.36, 0, 1.83, 0.03, navy); box(g, 0.32, 0.03, 0.14, 0, 1.83, 0.2, navy); };
  guard(gx + 2.0, gz0 - 1.4, Math.PI / 2 + 0.4); guard(gx + 3.2, gz1 + 1.6, Math.PI / 2 - 0.3);
  // sign on two posts, facing traffic arriving from the east (2nd Elite Street)
  let signOpen = false; const sm = new THREE.MeshStandardMaterial({ map: signTex(false), emissive: 0xffffff, emissiveMap: null, emissiveIntensity: 0.0, roughness: 0.5 }); sm.emissiveMap = sm.map; sm.emissiveIntensity = 0.55; signs.push(sm);
  const sg = new THREE.Group(); const sx = gx + 9, sz = gz1 + 5.5; sg.position.set(sx, Y(sx, sz), sz); sg.rotation.y = Math.PI / 2; group.add(sg);
  for (const px of [-2.1, 2.1]) box(sg, 0.18, 4.2, 0.18, px, 0, 0, post); const board = new THREE.Mesh(new THREE.BoxGeometry(4.8, 2.4, 0.15), [dark, dark, dark, dark, sm, dark]); board.position.set(0, 3.0, 0.05); board.castShadow = true; sg.add(board);
  // ---- parked flyable vehicles on the apron (enterable; borrowed like street cars)
  // spots on the open apron (APRON), clear of the jet line and the gate lane
  const vehicles: AirportBuild['vehicles'] = [];
  ([['utility-helicopter', APRON.x + 10, APRON.z - 40], ['hover-car', APRON.x + 35, APRON.z - 40], ['vintage-prop-fighter', APRON.x - 30, APRON.z - 10], ['delta-fighter', APRON.x - 30, APRON.z + 30], ['scifi-shuttle', APRON.x + 15, APRON.z + 40]]as const).forEach(([m, x, z]) => vehicles.push({ model: m, x, z, rotY: Math.PI / 2, scale: 1, y: Y(x, z) + 0.07 }));
  let open = false, k = 0;
  return { group, colliders, gate, vehicles, signs,
    setOpen(o, animate) { open = o; if (!animate) { k = o ? 1 : 0; pivot.rotation.x = -k * Math.PI * 0.47; } gate.minY = o ? 1e9 : gy - 3; gate.maxY = o ? -1e9 : gy + 4; if (o !== signOpen) { signOpen = o; sm.map?.dispose(); sm.map = signTex(o); sm.emissiveMap = sm.map; sm.needsUpdate = true; } },
    tick(dt) { const t = open ? 1 : 0; if (k !== t) { k += Math.sign(t - k) * Math.min(Math.abs(t - k), dt * 0.7); const e = k * k * (3 - 2 * k); pivot.rotation.x = -e * Math.PI * 0.47; } } };
}
