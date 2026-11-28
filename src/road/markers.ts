import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/**
 * 3D distance markers (David, Nov 25 6:43 / 6:45 PM). After a right answer the scene lays them out ahead at the earned
 * distance and the ride bursts until it passes the goal (scene.travelTo) before the next question appears.
 *  - ground: real green highway mile-marker signs on galvanised posts at the roadside (retroreflective white legend
 *    and border: the legend glows in the lights, the green does not), a 1.2 x 1.5 m panel scaled 2.5x (3 x 3.75 m, David 7:43 PM: bigger, closer to the lane, phone-readable)
 *  - air: a cloud gate at flight level right in your path, the mile number floating on a sign above it; the
 *    aircraft flies through the ring
 * Placement math (markerLayout) is unit-tested; the meshes are a small pool (4 markers, a few draw calls each).
 */
import { markerLayout, type MarkerStop } from './markerLayout';
export { markerLayout, type MarkerStop };

/** a ring of puffy cloud lumps (unit radius, in the x/y plane: you fly through it along z) */
function cloudRingGeo(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = []; const n = 16;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2; const r = 0.2 + 0.07 * Math.sin(i * 2.3) + 0.04 * Math.cos(i * 5.1);
    for (let j = 0; j < 2; j++) { const g = new THREE.IcosahedronGeometry(r * (j ? 0.7 : 1), 1); g.translate(Math.cos(a + j * 0.18) * (1 + j * 0.06), Math.sin(a + j * 0.18) * (1 + j * 0.06), (j ? 0.12 : 0) * Math.sin(i)); parts.push(g.toNonIndexed()); }
  }
  return mergeGeometries(parts);
}

export function createMarkers(bendMat: <T extends THREE.Material>(m: T) => T) {
  const group = new THREE.Group(); group.name = 'markers';
  const postMat = bendMat(new THREE.MeshStandardMaterial({ color: 0xb4bac2, roughness: 0.35, metalness: 0.8 }));
  // two square galvanised posts, 2.1 m to the panel's bottom edge
  const postGeo = mergeGeometries([-0.38, 0.38].map((x) => new THREE.BoxGeometry(0.09, 2.95, 0.09).translate(x, 1.475, -0.05).toNonIndexed()));
  const backMat = bendMat(new THREE.MeshStandardMaterial({ color: 0x8c949c, roughness: 0.5, metalness: 0.7 }));
  const ringGeo = cloudRingGeo();
  const cloudMat = bendMat(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, emissive: 0x9aa8c0, emissiveIntensity: 0.35, flatShading: false }));
  const mkCanvas = () => { const c = typeof document !== 'undefined' ? document.createElement('canvas') : null; if (c) { c.width = 512; c.height = 640; } return c; };
  const mkTex = (c: HTMLCanvasElement | null) => { if (!c) return null; const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; t.generateMipmaps = true; return t; };
  const GROUND_SCALE = 2.5; // David 8:56 PM: ~2.5x, number clearly readable on a phone
  const pool = Array.from({ length: 4 }, () => {
    const canvas = mkCanvas(), glow = mkCanvas(); const tex = mkTex(canvas), glowTex = mkTex(glow);
    // the legend: colour map + an emissive map that is only the white text / border (retroreflective sheeting)
    const face = bendMat(new THREE.MeshStandardMaterial({ map: tex, roughness: 0.45, metalness: 0.0, emissive: 0xffffff, emissiveMap: glowTex, emissiveIntensity: 0.9 }));
    const plate = new THREE.Mesh(new THREE.BoxGeometry(1.2, 1.5, 0.04), [backMat, backMat, backMat, backMat, face, backMat]);
    plate.position.y = 2.1 + 0.75;
    const post = new THREE.Mesh(postGeo, postMat);
    const ring = new THREE.Mesh(ringGeo, cloudMat); ring.visible = false;
    const g = new THREE.Group(); g.add(post, plate, ring); g.visible = false; group.add(g);
    return { g, post, plate, ring, canvas, glow, tex, glowTex, label: '', goal: false };
  });
  function paint(p: (typeof pool)[number], label: string, goal: boolean) {
    if (p.label === label && p.goal === goal) return; p.label = label; p.goal = goal;
    const draw = (c: HTMLCanvasElement | null, glowOnly: boolean) => {
      const x = c?.getContext('2d'); if (!x) return;
      // highway green (MUTCD), rounded panel, white border inset, white legend
      x.save(); x.scale(2, 2); // drawn on a 256 x 320 grid, rasterised at 2x for phone screens
      x.fillStyle = glowOnly ? '#000000' : '#00664a'; x.fillRect(0, 0, 256, 320);
      x.strokeStyle = glowOnly ? '#ffffff' : '#f4f6f2'; x.lineWidth = 10; const r = 18;
      x.beginPath(); x.moveTo(12 + r, 12); x.arcTo(244, 12, 244, 308, r); x.arcTo(244, 308, 12, 308, r); x.arcTo(12, 308, 12, 12, r); x.arcTo(12, 12, 244, 12, r); x.closePath(); x.stroke();
      x.fillStyle = glowOnly ? '#ffffff' : '#f4f6f2'; x.textAlign = 'center'; x.textBaseline = 'middle';
      // next-town signage (David 9:04 PM: no miles): the town's name on top, the wealth still to go in big figures
      const [head, num] = label.includes('\n') ? label.split('\n') : ['MILE', label];
      const HW = '"Highway Gothic", "Roboto Condensed", Arial Narrow, Arial, sans-serif';
      const hs = head.length > 12 ? 34 : head.length > 9 ? 42 : 52; x.font = `bold ${hs}px ${HW}`; x.fillText(head, 128, 72, 224);
      const fs = num.length > 10 ? 50 : num.length > 7 ? 62 : num.length > 4 ? 84 : num.length > 3 ? 104 : 124; x.lineJoin = 'round';
      if (!glowOnly) { x.strokeStyle = 'rgba(0,40,28,0.9)'; x.lineWidth = 6; x.font = `bold ${fs}px ${HW}`; x.strokeText(num, 128, 172, 226); }
      x.font = `bold ${fs}px ${HW}`; x.fillText(num, 128, 172, 226);
      x.font = 'bold 30px Arial, sans-serif'; if (goal) x.fillStyle = glowOnly ? '#ffffff' : '#ffd23f'; x.fillText(goal ? 'YOU ARE HERE' : head === 'MILE' ? '' : 'TO GO', 128, 266, 224);
      x.restore();
    };
    draw(p.canvas, false); draw(p.glow, true); if (p.tex) p.tex.needsUpdate = true; if (p.glowTex) p.glowTex.needsUpdate = true;
  }
  let stops: MarkerStop[] = [];
  return {
    group,
    set(s: MarkerStop[]) { stops = s.slice(0, pool.length); pool.forEach((p, i) => { const st = stops[i]; p.g.visible = !!st; if (st) paint(p, st.label, !!st.goal); }); },
    clear() { stops = []; pool.forEach((p) => (p.g.visible = false)); },
    /**
     * travel: the world's distance so far; side: the roadside x (ground); air: cloud gates at flight level `alt`,
     * centred on your path, sized to the aircraft (`size` = its biggest dimension, m)
     */
    update(travel: number, air: boolean, alt: number, side: number, size = 10) {
      pool.forEach((p, i) => {
        const st = stops[i]; if (!st) return; const z = travel - st.at; // ahead = negative z, passes you at 0
        const R = Math.max(10, size * (st.goal ? 1.6 : 1.3));
        p.g.visible = z < (air ? 40 + R : 40) && z > -(air ? Math.max(1400, R * 80) : 1500); p.post.visible = !air; p.ring.visible = air;
        if (!air) { // on the shoulder right next to the lane, oversized (1.6x: a 1.9 x 2.4 m panel) and turned toward the ride
          p.g.scale.setScalar(GROUND_SCALE); p.g.position.set(side, -2.1 * (GROUND_SCALE - 1) * 0.75, z); /* posts sunk so the big panel stays at eye level */ p.g.rotation.y = side > 0 ? -0.5 : 0.5;
          p.plate.scale.setScalar(1); p.plate.position.set(0, 2.85, 0); (p.plate.material as THREE.MeshStandardMaterial[])[4].fog = true; return; }
        // you fly through it
        (p.plate.material as THREE.MeshStandardMaterial[])[4].fog = false; p.g.rotation.y = 0; p.g.scale.setScalar(1); p.g.position.set(0, alt, z); p.ring.scale.set(R, R * 0.8, R * 0.6);
        // the number floats above the gate, big enough to read from the chase camera
        // (0.55 R: the number reads from several hundred metres out; no fog on the legend so it shows as soon as the gate does)
        const s = R * 0.95; p.plate.scale.setScalar(s); p.plate.position.set(0, R * 0.8 + s * 0.8, 0);
      });
    },
    stops: () => stops,
  };
}
export type Markers = ReturnType<typeof createMarkers>;
