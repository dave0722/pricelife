/**
 * PRICELIFE WORLD 3D Cockpit Driving Rig (Shuto Edenfall style):
 * Framed cleanly for both 390x844 portrait phones and widescreen desktop.
 * Zero per-frame allocations.
 */
import * as THREE from 'three';

export interface CockpitRig {
  group: THREE.Group;
  update(opts: { visible: boolean; steer: number; speedMps: number; nightK: number; dt: number; boost?: boolean }): void;
  dispose(): void;
}

export function createCockpitRig(): CockpitRig {
  const group = new THREE.Group();
  group.name = 'cockpit-rig';
  group.visible = false;
  const disposables: { dispose(): void }[] = [];
  const track = <T extends { dispose(): void }>(o: T): T => { disposables.push(o); return o; };

  // Materials
  const dashMat = track(new THREE.MeshStandardMaterial({ color: '#11141c', roughness: 0.82, metalness: 0.12 }));
  const leatherMat = track(new THREE.MeshStandardMaterial({ color: '#171922', roughness: 0.65, metalness: 0.14 }));
  const trimMat = track(new THREE.MeshStandardMaterial({ color: '#303648', roughness: 0.34, metalness: 0.68 }));
  const pillarMat = track(new THREE.MeshStandardMaterial({ color: '#0a0c12', roughness: 0.88, metalness: 0.08 }));
  const orangeMat = track(new THREE.MeshStandardMaterial({ color: '#ff5e00', emissive: new THREE.Color('#cc3800'), emissiveIntensity: 0.25, roughness: 0.4, metalness: 0.05 }));
  const hoodMat = track(new THREE.MeshStandardMaterial({ color: '#182238', roughness: 0.18, metalness: 0.72, envMapIntensity: 1.35 }));
  const mirrorGlassMat = track(new THREE.MeshStandardMaterial({ color: '#162440', emissive: new THREE.Color('#10203c'), emissiveIntensity: 0.35, roughness: 0.08, metalness: 0.9, envMapIntensity: 1.5 }));
  const ambientStripMat = track(new THREE.MeshBasicMaterial({ color: new THREE.Color('#22e6ff'), toneMapped: false }));
  const purpleStripMat = track(new THREE.MeshBasicMaterial({ color: new THREE.Color('#b05cff'), toneMapped: false }));

  const addPart = (parent: THREE.Object3D, geo: THREE.BufferGeometry, mat: THREE.Material, pos?: [number, number, number], rot?: [number, number, number]) => {
    track(geo);
    const m = new THREE.Mesh(geo, mat);
    if (pos) m.position.set(pos[0], pos[1], pos[2]);
    if (rot) m.rotation.set(rot[0], rot[1], rot[2]);
    m.frustumCulled = false;
    parent.add(m);
    return m;
  };

  // ---- 1. Sculpted metallic Car Hood visible through the lower windshield
  const hood = addPart(group, new THREE.BoxGeometry(0.92, 0.04, 0.95), hoodMat, [0, -0.255, -1.28], [0.055, 0, 0]);
  addPart(hood, new THREE.BoxGeometry(0.035, 0.018, 0.88), hoodMat, [-0.24, 0.025, 0.02], [0, 0.06, 0]);
  addPart(hood, new THREE.BoxGeometry(0.035, 0.018, 0.88), hoodMat, [0.24, 0.025, 0.02], [0, -0.06, 0]);

  // ---- 2. Sculpted Dashboard & Gauge Hood
  addPart(group, new THREE.BoxGeometry(1.1, 0.22, 0.36), dashMat, [0, -0.305, -0.82], [0.06, 0, 0]);
  addPart(group, new THREE.BoxGeometry(1.06, 0.038, 0.34), leatherMat, [0, -0.195, -0.80], [0.03, 0, 0]);
  // Sleek instrument binnacle arch over the glowing gauges
  addPart(group, new THREE.BoxGeometry(0.32, 0.095, 0.22), leatherMat, [0, -0.132, -0.74], [0.04, 0, 0]);
  // Ambient cyan & purple LED accent strips across the dash
  addPart(group, new THREE.BoxGeometry(0.96, 0.005, 0.008), ambientStripMat, [0, -0.205, -0.625]);
  addPart(group, new THREE.BoxGeometry(0.28, 0.004, 0.008), purpleStripMat, [0, -0.086, -0.635]);

  // ---- 3. Illuminated Digital/Analog Gauge Cluster (clearly visible above & through the steering wheel!)
  const gC = document.createElement('canvas');
  gC.width = 512; gC.height = 192;
  const gx = gC.getContext('2d')!;
  const gaugeTex = track(new THREE.CanvasTexture(gC));
  gaugeTex.colorSpace = THREE.SRGBColorSpace;
  const gaugeMat = track(new THREE.MeshBasicMaterial({ map: gaugeTex, toneMapped: false }));
  addPart(group, new THREE.PlaneGeometry(0.28, 0.098), gaugeMat, [0, -0.134, -0.622], [-0.08, 0, 0]);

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

  // ---- 4. Sport Steering Wheel (framed cleanly below the gauges, rotates with steer!)
  const wheelPivot = new THREE.Group();
  wheelPivot.position.set(0, -0.235, -0.575);
  wheelPivot.rotation.set(-0.22, 0, 0);
  group.add(wheelPivot);

  addPart(wheelPivot, new THREE.TorusGeometry(0.118, 0.013, 12, 36), leatherMat);
  // Crisp orange 12-o'clock sport marker
  addPart(wheelPivot, new THREE.BoxGeometry(0.015, 0.028, 0.028), orangeMat, [0, 0.118, 0]);
  // 3 metallic sport spokes
  addPart(wheelPivot, new THREE.BoxGeometry(0.205, 0.022, 0.012), trimMat, [0, -0.008, -0.004]);
  addPart(wheelPivot, new THREE.BoxGeometry(0.028, 0.105, 0.012), trimMat, [0, -0.062, -0.004]);
  // Center hub + subtle crown ring
  addPart(wheelPivot, new THREE.CylinderGeometry(0.036, 0.040, 0.018, 20), leatherMat, [0, 0, 0.004], [Math.PI / 2, 0, 0]);
  addPart(wheelPivot, new THREE.TorusGeometry(0.026, 0.003, 8, 24), trimMat, [0, 0, 0.014]);
  addPart(wheelPivot, new THREE.CircleGeometry(0.011, 12), purpleStripMat, [0, 0, 0.015]);
  // Steering column
  addPart(group, new THREE.CylinderGeometry(0.028, 0.036, 0.18, 12), pillarMat, [0, -0.25, -0.66], [Math.PI / 2 - 0.2, 0, 0]);

  // ---- 5. Windshield Frame, A-Pillars & Top Visor (visible at edges of 390x844 portrait view!)
  addPart(group, new THREE.BoxGeometry(1.1, 0.065, 0.22), pillarMat, [0, 0.34, -0.64], [0.16, 0, 0]);
  addPart(group, new THREE.BoxGeometry(0.042, 0.72, 0.075), pillarMat, [-0.265, 0.04, -0.62], [0.22, 0, -0.16]);
  addPart(group, new THREE.BoxGeometry(0.042, 0.72, 0.075), pillarMat, [0.265, 0.04, -0.62], [0.22, 0, 0.16]);

  // ---- 6. Rearview Mirror (top center) & Left/Right Side Mirrors
  addPart(group, new THREE.CylinderGeometry(0.006, 0.006, 0.06, 8), pillarMat, [0, 0.285, -0.58], [0.2, 0, 0]);
  addPart(group, new THREE.BoxGeometry(0.165, 0.044, 0.018), pillarMat, [0, 0.25, -0.56], [0.06, 0, 0]);
  addPart(group, new THREE.PlaneGeometry(0.15, 0.034), mirrorGlassMat, [0, 0.25, -0.55], [0.06, 0, 0]);

  for (const s of [-1, 1] as const) {
    addPart(group, new THREE.BoxGeometry(0.095, 0.056, 0.032), hoodMat, [s * 0.32, -0.105, -0.74], [0, -s * 0.24, 0]);
    addPart(group, new THREE.PlaneGeometry(0.082, 0.044), mirrorGlassMat, [s * 0.315, -0.105, -0.723], [0, -s * 0.24, 0]);
  }

  const cabinLight = new THREE.PointLight('#6890ff', 0.4, 2.0, 1.5);
  cabinLight.position.set(0, 0.04, -0.32);
  group.add(cabinLight);

  let smoothWheel = 0;

  return {
    group,
    update({ visible, steer, speedMps, nightK, dt, boost }) {
      group.visible = visible;
      if (!visible) return;
      const targetWheel = THREE.MathUtils.clamp(steer * 2.1, -1.65, 1.65);
      smoothWheel += (targetWheel - smoothWheel) * Math.min(1, dt * 12);
      wheelPivot.rotation.z = smoothWheel;
      drawGauges(Math.abs(speedMps) * 2.237, !!boost);
      cabinLight.intensity = 0.25 + 0.48 * nightK;
      ambientStripMat.color.set(boost ? '#ff3fd0' : '#22e6ff');
    },
    dispose() {
      for (const d of disposables) d.dispose();
    },
  };
}
