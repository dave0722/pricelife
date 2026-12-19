/**
 * PRICELIFE WORLD 3D Cockpit Driving Rig (Shuto Edenfall premium edition):
 * - Procedural carbon-fiber & stitched-leather dashboard textures (pre-allocated at init)
 * - Metallic trim rings around illuminated cyan/amber RPM & MPH gauge cluster
 * - Sport steering wheel with orange 12-o'clock marker (rotates with steer)
 * - Sleek A-pillars, roof liner, rearview & angled side mirrors, metallic car hood
 * - Pre-allocated windshield rain droplets & animated sweeping wiper blade during Rain/Storm
 * Zero per-frame allocations; 100% pre-compiled before gameplay starts.
 */
import * as THREE from 'three';

export interface CockpitRig {
  group: THREE.Group;
  update(opts: { visible: boolean; steer: number; speedMps: number; nightK: number; rainK: number; dt: number; boost?: boolean }): void;
  dispose(): void;
}

function makeCarbonTex(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128; c.height = 128;
  const x = c.getContext('2d')!;
  x.fillStyle = '#141720';
  x.fillRect(0, 0, 128, 128);
  for (let y = 0; y < 128; y += 8) {
    for (let i = 0; i < 128; i += 8) {
      const alt = ((i / 8) + (y / 8)) % 2 === 0;
      x.fillStyle = alt ? '#1f2432' : '#0f121a';
      x.fillRect(i, y, 4, 8);
      x.fillStyle = alt ? '#272e40' : '#161b26';
      x.fillRect(i + 4, y, 4, 4);
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(6, 2);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function makeLeatherTex(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128; c.height = 128;
  const x = c.getContext('2d')!;
  x.fillStyle = '#151822';
  x.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 900; i++) {
    const px = (i * 73) % 128, py = (i * 41) % 128;
    x.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.035)' : 'rgba(0,0,0,0.08)';
    x.fillRect(px, py, 2, 2);
  }
  // Subtle sport stitching line
  x.strokeStyle = 'rgba(255, 106, 26, 0.55)';
  x.lineWidth = 1.5;
  x.setLineDash([5, 4]);
  x.beginPath(); x.moveTo(0, 118); x.lineTo(128, 118); x.stroke();
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(4, 2);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function makeWindshieldRainTex(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512; c.height = 256;
  const x = c.getContext('2d')!;
  x.clearRect(0, 0, 512, 256);
  for (let i = 0; i < 160; i++) {
    const px = ((i * 137 + 19) % 496) + 8;
    const py = ((i * 71 + 31) % 240) + 8;
    const r = 1.1 + (i % 4) * 0.55;
    // Subtle dark refractive rim + crisp tiny specular crescent
    x.fillStyle = 'rgba(20, 35, 55, 0.22)';
    x.beginPath(); x.arc(px + 0.5, py + 0.6, r * 1.1, 0, Math.PI * 2); x.fill();
    const g = x.createRadialGradient(px - r * 0.3, py - r * 0.3, 0.1, px, py, r);
    g.addColorStop(0, 'rgba(220, 240, 255, 0.62)');
    g.addColorStop(0.55, 'rgba(155, 200, 240, 0.22)');
    g.addColorStop(1, 'rgba(130, 180, 230, 0)');
    x.fillStyle = g;
    x.beginPath(); x.arc(px, py, r, 0, Math.PI * 2); x.fill();
    if (i % 3 === 0) {
      x.strokeStyle = 'rgba(200, 230, 255, 0.20)';
      x.lineWidth = 0.85;
      x.beginPath(); x.moveTo(px, py); x.lineTo(px - 1.5, py + 10 + (i % 14)); x.stroke();
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(2, 2);
  return t;
}

export function createCockpitRig(): CockpitRig {
  const group = new THREE.Group();
  group.name = 'cockpit-rig';
  group.visible = false;
  const disposables: { dispose(): void }[] = [];
  const track = <T extends { dispose(): void }>(o: T): T => { disposables.push(o); return o; };

  const carbonTex = track(makeCarbonTex());
  const leatherTex = track(makeLeatherTex());
  const glassRainTex = track(makeWindshieldRainTex());

  const dashMat = track(new THREE.MeshStandardMaterial({ map: carbonTex, color: '#ffffff', roughness: 0.46, metalness: 0.28 }));
  const leatherMat = track(new THREE.MeshStandardMaterial({ map: leatherTex, color: '#ffffff', roughness: 0.64, metalness: 0.12 }));
  const trimMat = track(new THREE.MeshStandardMaterial({ color: '#465068', roughness: 0.24, metalness: 0.82 }));
  const pillarMat = track(new THREE.MeshStandardMaterial({ color: '#0a0c12', roughness: 0.85, metalness: 0.08 }));
  const orangeMat = track(new THREE.MeshStandardMaterial({ color: '#ff5e00', emissive: new THREE.Color('#cc3800'), emissiveIntensity: 0.28, roughness: 0.36, metalness: 0.08 }));
  const hoodMat = track(new THREE.MeshStandardMaterial({ color: '#1a253d', roughness: 0.16, metalness: 0.78, envMapIntensity: 1.45 }));
  const mirrorGlassMat = track(new THREE.MeshStandardMaterial({ color: '#162440', emissive: new THREE.Color('#10203c'), emissiveIntensity: 0.35, roughness: 0.08, metalness: 0.9, envMapIntensity: 1.5 }));
  const ambientStripMat = track(new THREE.MeshBasicMaterial({ color: new THREE.Color('#22e6ff'), toneMapped: false }));
  const purpleStripMat = track(new THREE.MeshBasicMaterial({ color: new THREE.Color('#b05cff'), toneMapped: false }));
  const glassRainMat = track(new THREE.MeshBasicMaterial({ map: glassRainTex, transparent: true, opacity: 0, depthWrite: false }));

  const addPart = (parent: THREE.Object3D, geo: THREE.BufferGeometry, mat: THREE.Material, pos?: [number, number, number], rot?: [number, number, number]) => {
    track(geo);
    const m = new THREE.Mesh(geo, mat);
    if (pos) m.position.set(pos[0], pos[1], pos[2]);
    if (rot) m.rotation.set(rot[0], rot[1], rot[2]);
    m.frustumCulled = false;
    parent.add(m);
    return m;
  };

  // ---- 1. Sculpted metallic Car Hood ahead
  const hood = addPart(group, new THREE.BoxGeometry(0.92, 0.04, 0.95), hoodMat, [0, -0.255, -1.28], [0.055, 0, 0]);
  addPart(hood, new THREE.BoxGeometry(0.035, 0.018, 0.88), hoodMat, [-0.24, 0.025, 0.02], [0, 0.06, 0]);
  addPart(hood, new THREE.BoxGeometry(0.035, 0.018, 0.88), hoodMat, [0.24, 0.025, 0.02], [0, -0.06, 0]);

  // ---- 2. Carbon-Fiber & Stitched-Leather Dashboard + Gauge Binnacle
  addPart(group, new THREE.BoxGeometry(1.1, 0.22, 0.36), dashMat, [0, -0.305, -0.82], [0.06, 0, 0]);
  addPart(group, new THREE.BoxGeometry(1.06, 0.038, 0.34), leatherMat, [0, -0.195, -0.80], [0.03, 0, 0]);
  addPart(group, new THREE.BoxGeometry(0.32, 0.095, 0.22), leatherMat, [0, -0.132, -0.74], [0.04, 0, 0]);
  // Speed-reactive ambient LED strips
  addPart(group, new THREE.BoxGeometry(0.96, 0.005, 0.008), ambientStripMat, [0, -0.205, -0.625]);
  addPart(group, new THREE.BoxGeometry(0.28, 0.004, 0.008), purpleStripMat, [0, -0.086, -0.635]);

  // ---- 3. Illuminated Digital/Analog Gauge Cluster + Metallic Trim Rings
  const gC = document.createElement('canvas');
  gC.width = 512; gC.height = 192;
  const gx = gC.getContext('2d')!;
  const gaugeTex = track(new THREE.CanvasTexture(gC));
  gaugeTex.colorSpace = THREE.SRGBColorSpace;
  const gaugeMat = track(new THREE.MeshBasicMaterial({ map: gaugeTex, toneMapped: false }));
  addPart(group, new THREE.PlaneGeometry(0.28, 0.098), gaugeMat, [0, -0.134, -0.622], [-0.08, 0, 0]);
  // Metallic bezel rings around left & right dials
  addPart(group, new THREE.TorusGeometry(0.036, 0.0025, 8, 24), trimMat, [-0.083, -0.134, -0.619], [-0.08, 0, 0]);
  addPart(group, new THREE.TorusGeometry(0.036, 0.0025, 8, 24), trimMat, [0.083, -0.134, -0.619], [-0.08, 0, 0]);

  let lastMph = -1;
  let lastBoost = false;
  const drawGauges = (mph: number, boost: boolean) => {
    const m = Math.max(0, Math.min(240, Math.round(mph)));
    if (m === lastMph && boost === lastBoost) return;
    lastMph = m; lastBoost = boost;
    gx.fillStyle = '#050811';
    gx.fillRect(0, 0, 512, 192);
    gx.strokeStyle = boost ? '#ff3fd0' : '#22e6ff';
    gx.lineWidth = 4;
    gx.strokeRect(4, 4, 504, 184);

    const drawDial = (cx: number, cy: number, r: number, frac: number, label: string, accent: string) => {
      gx.beginPath(); gx.arc(cx, cy, r, Math.PI * 0.75, Math.PI * 2.25);
      gx.strokeStyle = '#1b2740'; gx.lineWidth = 11; gx.stroke();
      const endA = Math.PI * 0.75 + Math.PI * 1.5 * Math.max(0, Math.min(1, frac));
      gx.beginPath(); gx.arc(cx, cy, r, Math.PI * 0.75, endA);
      gx.strokeStyle = accent; gx.lineWidth = 11; gx.stroke();
      for (let i = 0; i <= 8; i++) {
        const a = Math.PI * 0.75 + (i / 8) * Math.PI * 1.5;
        gx.beginPath();
        gx.moveTo(cx + Math.cos(a) * (r - 14), cy + Math.sin(a) * (r - 14));
        gx.lineTo(cx + Math.cos(a) * (r - 4), cy + Math.sin(a) * (r - 4));
        gx.strokeStyle = i >= 7 ? '#ff3b5c' : '#96b4de'; gx.lineWidth = 3; gx.stroke();
      }
      gx.beginPath(); gx.moveTo(cx, cy);
      gx.lineTo(cx + Math.cos(endA) * (r - 15), cy + Math.sin(endA) * (r - 15));
      gx.strokeStyle = '#ff6a1a'; gx.lineWidth = 5; gx.stroke();
      gx.beginPath(); gx.arc(cx, cy, 7, 0, Math.PI * 2); gx.fillStyle = '#e6f0ff'; gx.fill();
      gx.fillStyle = '#96b4de'; gx.font = 'bold 16px sans-serif'; gx.textAlign = 'center';
      gx.fillText(label, cx, cy + 40);
    };

    const gear = m < 1 ? 'N' : m < 28 ? '1' : m < 52 ? '2' : m < 78 ? '3' : m < 108 ? '4' : m < 142 ? '5' : '6';
    const rpmFrac = m < 1 ? 0.16 : Math.min(0.96, 0.24 + ((m % 32) / 32) * 0.66 + (boost ? 0.15 : 0));
    drawDial(104, 102, 66, rpmFrac, 'RPM', boost ? '#ff3fd0' : '#ffb020');
    drawDial(408, 102, 66, Math.min(1, m / 180), 'MPH', '#22e6ff');

    gx.fillStyle = '#ffffff'; gx.font = 'bold 62px monospace'; gx.textAlign = 'center';
    gx.fillText(String(m), 256, 104);
    gx.fillStyle = '#22e6ff'; gx.font = 'bold 18px sans-serif';
    gx.fillText('MPH', 256, 130);
    gx.fillStyle = boost ? '#ff3fd0' : '#ffb020'; gx.font = 'bold 26px monospace';
    gx.fillText('G' + gear, 256, 166);
    gaugeTex.needsUpdate = true;
  };
  drawGauges(0, false);

  // ---- 4. Sport Steering Wheel
  const wheelPivot = new THREE.Group();
  wheelPivot.position.set(0, -0.235, -0.575);
  wheelPivot.rotation.set(-0.22, 0, 0);
  group.add(wheelPivot);

  addPart(wheelPivot, new THREE.TorusGeometry(0.118, 0.013, 12, 36), leatherMat);
  addPart(wheelPivot, new THREE.BoxGeometry(0.015, 0.028, 0.028), orangeMat, [0, 0.118, 0]);
  addPart(wheelPivot, new THREE.BoxGeometry(0.205, 0.022, 0.012), trimMat, [0, -0.008, -0.004]);
  addPart(wheelPivot, new THREE.BoxGeometry(0.028, 0.105, 0.012), trimMat, [0, -0.062, -0.004]);
  addPart(wheelPivot, new THREE.CylinderGeometry(0.036, 0.040, 0.018, 20), leatherMat, [0, 0, 0.004], [Math.PI / 2, 0, 0]);
  addPart(wheelPivot, new THREE.TorusGeometry(0.026, 0.003, 8, 24), trimMat, [0, 0, 0.014]);
  addPart(wheelPivot, new THREE.CircleGeometry(0.011, 12), purpleStripMat, [0, 0, 0.015]);
  addPart(group, new THREE.CylinderGeometry(0.028, 0.036, 0.18, 12), pillarMat, [0, -0.25, -0.66], [Math.PI / 2 - 0.2, 0, 0]);

  // ---- 5. Sleek A-Pillars, Roof Liner, Rearview & Angled Side Mirrors
  addPart(group, new THREE.BoxGeometry(1.1, 0.065, 0.22), pillarMat, [0, 0.34, -0.64], [0.16, 0, 0]);
  addPart(group, new THREE.BoxGeometry(0.038, 0.72, 0.075), pillarMat, [-0.265, 0.04, -0.62], [0.22, 0, -0.16]);
  addPart(group, new THREE.BoxGeometry(0.038, 0.72, 0.075), pillarMat, [0.265, 0.04, -0.62], [0.22, 0, 0.16]);
  addPart(group, new THREE.CylinderGeometry(0.006, 0.006, 0.06, 8), pillarMat, [0, 0.285, -0.58], [0.2, 0, 0]);
  addPart(group, new THREE.BoxGeometry(0.165, 0.044, 0.018), pillarMat, [0, 0.25, -0.56], [0.06, 0, 0]);
  addPart(group, new THREE.PlaneGeometry(0.15, 0.034), mirrorGlassMat, [0, 0.25, -0.55], [0.06, 0, 0]);

  for (const s of [-1, 1] as const) {
    addPart(group, new THREE.BoxGeometry(0.095, 0.056, 0.032), hoodMat, [s * 0.32, -0.105, -0.74], [0, -s * 0.24, 0]);
    addPart(group, new THREE.PlaneGeometry(0.082, 0.044), mirrorGlassMat, [s * 0.315, -0.105, -0.723], [0, -s * 0.24, 0]);
  }

  // ---- 6. Pre-allocated Windshield Rain Overlay & Animated Sweeping Wiper Blade
  const glassRainPlane = addPart(group, new THREE.PlaneGeometry(0.72, 0.56), glassRainMat, [0, 0.08, -0.68], [0.18, 0, 0]);
  glassRainPlane.visible = false;

  const wiperPivot = new THREE.Group();
  wiperPivot.position.set(-0.18, -0.19, -0.71);
  wiperPivot.visible = false;
  group.add(wiperPivot);
  addPart(wiperPivot, new THREE.BoxGeometry(0.008, 0.32, 0.008), pillarMat, [0, 0.16, 0]);
  addPart(wiperPivot, new THREE.BoxGeometry(0.014, 0.24, 0.012), trimMat, [0, 0.20, 0.002]);

  const cabinLight = new THREE.PointLight('#6890ff', 0.4, 2.0, 1.5);
  cabinLight.position.set(0, 0.04, -0.32);
  group.add(cabinLight);

  let smoothWheel = 0;
  let wiperT = 0;

  return {
    group,
    update({ visible, steer, speedMps, nightK, rainK, dt, boost }) {
      group.visible = visible;
      if (!visible) return;
      const targetWheel = THREE.MathUtils.clamp(steer * 2.1, -1.65, 1.65);
      smoothWheel += (targetWheel - smoothWheel) * Math.min(1, dt * 12);
      wheelPivot.rotation.z = smoothWheel;
      drawGauges(Math.abs(speedMps) * 2.237, !!boost);
      cabinLight.intensity = 0.25 + 0.50 * nightK;
      ambientStripMat.color.set(boost ? '#ff3fd0' : speedMps > 24 ? '#00f5ff' : '#22e6ff');

      // Windshield rain & animated wiper
      const wet = rainK > 0.08;
      glassRainPlane.visible = wet;
      wiperPivot.visible = wet;
      if (wet) {
        glassRainMat.opacity = Math.min(0.62, rainK * 0.65);
        glassRainTex.offset.y = (glassRainTex.offset.y + dt * (0.14 + rainK * 0.22)) % 1;
        wiperT += dt * (2.6 + rainK * 2.4);
        // Smooth arc sweep from resting right (-1.28 rad) across windshield to left (+0.15 rad)
        const s = 0.5 + 0.5 * Math.sin(wiperT);
        wiperPivot.rotation.z = -1.28 + s * 1.43;
      }
    },
    dispose() {
      for (const d of disposables) d.dispose();
    },
  };
}
