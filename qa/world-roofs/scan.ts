// t1041u roof scan: every building on the map has a wall collider and (flat roof) a walkable deck whose height equals the REAL mesh top.
// Usage: bun qa/world-roofs/scan.ts   (node/bun only, offline; exit 1 on any mismatch)
import '../world-rebuild/domstub';
import * as THREE from 'three';
import fs from 'node:fs';
import { loadScene } from './glbtops';
const root = new URL('../..', import.meta.url).pathname.replace(/\/$/, '');
const L = await import(`${root}/src/world/layout.ts`); const R = await import(`${root}/src/world/geo/roofs.ts`); const AG = await import(`${root}/src/world/archGen.ts`); const AS = await import(`${root}/src/world/archSpec.ts`); const { DIMS } = await import(`${root}/src/world/footprints.ts`);
const { buildStations } = await import(`${root}/src/world/stations.ts`);
/** world point -> a tier's local frame (centre of its rect) */
const lx0 = (u: any, q: { x: number; z: number }, p: { x: number; z: number; rotY: number }) => { const dx = q.x - p.x, dz = q.z - p.z, c = Math.cos(p.rotY), s = Math.sin(p.rotY); return { x: dx * c - dz * s - u.rect[0], z: dx * s + dz * c - u.rect[1] }; };
const ss = buildStations(); ss.group.updateMatrixWorld(true); (globalThis as any).document = undefined; // proc textures are skipped (geometry only), like qa/world-polish/proctris.ts
const TOL = 0.15; const bad: string[] = []; const note = (s: string) => { bad.push(s); };
const ray = new THREE.Raycaster(); const DOWN = new THREE.Vector3(0, -1, 0);
const topAt = (sc: THREE.Object3D, x: number, z: number, from: number): number | null => { ray.set(new THREE.Vector3(x, from, z), DOWN); const h = ray.intersectObject(sc, true); return h.length ? h[0].point.y : null; };
const loc = (p: { x: number; z: number; rotY: number; scale: number }, y: number, lx: number, lz: number) => { const c = Math.cos(p.rotY), s = Math.sin(p.rotY); return { x: p.x + (lx * c + lz * s) * p.scale, z: p.z + (-lx * s + lz * c) * p.scale, y }; };
/** sample a rectangle (local, unscaled model space) on a mesh: share of points within TOL of `y` */
function rectMatch(sc: THREE.Object3D, rect: number[], y: number): { share: number; med: number } { const hs: number[] = []; const [cx, cz, w, d] = rect; for (let i = 0; i <= 6; i++) for (let k = 0; k <= 6; k++) { const t = topAt(sc, cx - w / 2 + 0.8 + (w - 1.6) * (i / 6), cz - d / 2 + 0.8 + (d - 1.6) * (k / 6), y + 200); if (t !== null) hs.push(t); } hs.sort((a, b) => a - b); const ok = hs.filter((t) => Math.abs(t - y) <= TOL).length; return { share: hs.length ? ok / hs.length : 0, med: hs[hs.length >> 1] ?? NaN }; }
const lots = L.buildLots(); const stat = { buildings: 0, flat: 0, sloped: 0, decks: 0, models: 0 }; const verified = new Set<string>();
// ---- 1. procedural + GLB models: slug-level mesh check (the real mesh), then instance-level deck registration
const procLib = AG.createProcLib({}); const scenes = new Map<string, THREE.Object3D>(); const sceneOf = async (slug: string) => { let s = scenes.get(slug); if (!s) { s = slug.startsWith('proc-') ? procLib.build(slug) : await loadScene(slug); s.updateMatrixWorld(true); scenes.set(slug, s); } return s; };
for (const slug of new Set<string>(lots.map((l: any) => l.house.model).concat(L.LANDMARKS.map((l: any) => l.model)))) { if (slug === 'business-jet') continue; stat.models++; const sc = await sceneOf(slug);
  if (slug.startsWith('proc-')) { const ps = AS.PROC[slug]; if (ps.roof === undefined) continue; const rect = ps.roofRect ?? [0, ps.body[2], ps.body[0] - 0.4, ps.body[1] - 0.4]; const m = rectMatch(sc, rect, ps.roof); if (m.share < 0.7) note(`${slug}: spec roof ${ps.roof} but mesh top over the roof rect is ${m.med.toFixed(2)} (${(m.share * 100).toFixed(0)}% match)`); else verified.add(slug); continue; }
  const rec = R.GLB_ROOFS[slug]; if (!rec) { note(`${slug}: no roof record`); continue; } const top = new THREE.Box3().setFromObject(sc).max.y; if (Math.abs(top - rec.top) > 0.05) note(`${slug}: record top ${rec.top} != mesh top ${top.toFixed(2)}`);
  for (const t of rec.deck?.tiers ?? []) { const m = rectMatch(sc, t.rect, t.y); if (m.share < 0.85) note(`${slug}: deck ${t.y} @ ${t.rect.join(',')} but the mesh is ${m.med.toFixed(2)} there (${(m.share * 100).toFixed(0)}% match)`); else verified.add(slug); } }
// ---- 2. every lot: wall collider + deck registered at the true height
for (const l of lots) { stat.buildings++; const m = l.house.model; const y = l.house.y ?? 0; const sc = l.house.scale; const col: any = l.collider; if (!col?.air || col.maxY === undefined) note(`lot ${m}@${l.house.x.toFixed(0)},${l.house.z.toFixed(0)}: wall collider is not an air-blocking, roof-capped box`);
  const ps = AS.PROC[m]; const roofs = ps ? (ps.roof !== undefined ? [ps.roof] : []) : (R.GLB_ROOFS[m]?.deck?.tiers.map((t: any) => t.y) ?? []);
  if (!roofs.length) { stat.sloped++; if (col && col.maxY < y + (ps ? ps.lot[2] : (R.GLB_ROOFS[m]?.top ?? DIMS[m][2])) * sc - 0.1) note(`lot ${m}: sloped-roof wall stops under the mesh top`); continue; }
  stat.flat++; for (const r of roofs) { const want = y + r * sc; const d = (l.decks ?? []).find((q: any) => Math.abs(q.top - want) < TOL && q.obb); if (!d) note(`lot ${m}@${l.house.x.toFixed(0)},${l.house.z.toFixed(0)}: no deck at roof height ${want.toFixed(2)}`); else stat.decks++; }
  if (!ps && col.maxY > y + roofs[0] * sc) note(`lot ${m}: wall collider (${col.maxY.toFixed(2)}) reaches above the roof (${(y + roofs[0] * sc).toFixed(2)}): you could not stand on it`); }
// ---- 3. landmarks
const lp = L.landmarkPieces(); for (const l of L.LANDMARKS) { if (l.model === 'business-jet') continue; stat.buildings++; const rec = R.GLB_ROOFS[l.model]; const y = l.y ?? 0; const tiers = rec?.deck?.tiers ?? []; if (!tiers.length) { stat.sloped++; continue; } stat.flat++;
  for (const t of tiers) { const want = y + t.y * l.scale; if (!lp.decks.some((q: any) => Math.abs(q.top - want) < TOL && Math.hypot((q.minX + q.maxX) / 2 - loc(l, y, t.rect[0], t.rect[1]).x, (q.minZ + q.maxZ) / 2 - loc(l, y, t.rect[0], t.rect[1]).z) < 0.2)) note(`landmark ${l.model}@${l.x.toFixed(0)},${l.z.toFixed(0)}: no deck at ${want.toFixed(2)}`); else stat.decks++; } }
// ---- 4. stations: mesh from the real builder (world coordinates), deck tops by ray
for (const st of L.STATIONS) { stat.buildings++; stat.flat++; const y0 = L.stationLevel(st); const pc = R.stationPieces(st, y0); const tiers = R.stationRoofs(st.kind, st.w, st.d); const p = { x: st.x, z: st.z, rotY: st.rotY, scale: 1 };
  for (const t of tiers) { const want = y0 + t.top; const dk = pc.decks.find((q: any) => Math.abs(q.top - want) < 1e-6); if (!dk) { note(`station ${st.kind}: tier ${t.top} not registered`); continue; } stat.decks++; const hs: number[] = [];
    for (let i = 0; i <= 5; i++) for (let k = 0; k <= 5; k++) { const q = loc(p, 0, t.rect[0] - t.rect[2] / 2 + 0.3 + (t.rect[2] - 0.6) * (i / 5), t.rect[1] - t.rect[3] / 2 + 0.3 + (t.rect[3] - 0.6) * (k / 5)); const inUp = tiers.some((u: any) => u.top > t.top && Math.abs(lx0(u, q, p).x) <= u.rect[2] / 2 && Math.abs(lx0(u, q, p).z) <= u.rect[3] / 2); if (inUp) continue; const hit = topAt(ss.group, q.x, q.z, y0 + 300); if (hit !== null) hs.push(hit); }
    const ok = hs.filter((h) => Math.abs(h - want) <= TOL).length; if (ok / Math.max(1, hs.length) < 0.8) note(`station ${st.kind}: tier top ${want.toFixed(2)} vs mesh ${hs.sort((a, b) => a - b)[hs.length >> 1]?.toFixed(2)} (${ok}/${hs.length})`); }
  if (st.kind === 'hospital') { const c = R.hospitalCanopy(st.w, st.d); const q = loc(p, 0, c[0], c[1]); const hit = topAt(ss.group, q.x, q.z, y0 + 300); if (hit === null || Math.abs(hit - (y0 + R.HOSPITAL_CANOPY_TOP)) > TOL) note(`hospital canopy: mesh ${hit?.toFixed(2)} vs deck ${(y0 + R.HOSPITAL_CANOPY_TOP).toFixed(2)}`); } }
console.log(JSON.stringify({ ...stat, mismatches: bad.length, verifiedModels: verified.size }));
for (const b of bad.slice(0, 40)) console.log(' MISMATCH', b);
fs.writeFileSync('/tmp/roof-scan.json', JSON.stringify({ stat, bad })); process.exit(bad.length ? 1 : 0);
