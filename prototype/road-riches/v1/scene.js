// Road to Riches — procedural neon 3D world (three.js). All geometry is generated in code (CC0-style, ours).
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export const ROAD_W = 12, ROAD_END = -1500, ARCH_Z = -620, MANSION_Z = -1470;
// Winding centre line. Gentle near the start so the chase cam sees the road bend away.
export const cx = (z) => 26 * Math.sin(z / 95) + 9 * Math.sin(z / 41 + 1.3) - 9 * Math.sin(1.3);
const dcx = (z) => (26 / 95) * Math.cos(z / 95) + (9 / 41) * Math.cos(z / 41 + 1.3);
const rnd = (() => { let s = 7; return () => (s = (s * 16807) % 2147483647) / 2147483647; })();

function canvasTex(w, h, draw, repeat) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(...repeat); }
  return t;
}
const loadTex = (url) => new Promise((res) => new THREE.TextureLoader().load(url, (t) => { t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; res(t); }));

// Ribbon along the road at lateral offset [a,b] (metres from centre), height y.
function ribbon(a, b, y, z0, z1, step = 2, vRepeat = 1) {
  const pos = [], uv = [], idx = []; let i = 0;
  for (let z = z0; z >= z1; z -= step, i++) {
    const x = cx(z), d = dcx(z), len = Math.hypot(1, d), nx = 1 / len, nz = -d / len; // normal to tangent (d, -1)
    // tangent t = (-d,  -1) normalised -> normal = ( 1, -d)/len  (pointing +x)
    pos.push(x + a / len, y, z - d * a / len, x + b / len, y, z - d * b / len);
    const v = ((z0 - z) / (z0 - z1)) * vRepeat; uv.push(0, v, 1, v);
    if (i) { const k = (i - 1) * 2; idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
  return g;
}
// side point helper: lateral offset `o` at z
export function side(z, o) { const d = dcx(z), len = Math.hypot(1, d); return new THREE.Vector3(cx(z) + o / len, 0, z - (d * o) / len); }

export async function createWorld(canvas, opts = {}) {
  const lowPower = !!opts.lowPower;
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: !lowPower, powerPreference: 'high-performance', preserveDrawingBuffer: !!opts.still });
  const dpr = Math.min(window.devicePixelRatio || 1, opts.dprCap || 2);
  renderer.setPixelRatio(dpr);
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(0x2c0d5e, 0.0010);
  const camera = new THREE.PerspectiveCamera(58, 1, 0.3, 4000);
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.3;

  // ---- lights
  scene.add(new THREE.HemisphereLight(0x9a6bff, 0x12042a, 0.7));
  const sun = new THREE.DirectionalLight(0xff9a6a, 0.7); sun.position.set(-60, 40, -200); scene.add(sun);
  const rim = new THREE.DirectionalLight(0x22e6ff, 0.6); rim.position.set(80, 30, 60); scene.add(rim);

  // ---- sky dome (sunset -> night)
  const sky = new THREE.Mesh(new THREE.SphereGeometry(3000, 48, 24), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { sunDir: { value: new THREE.Vector3(-0.18, 0.035, -1).normalize() } },
    vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: `varying vec3 vP; uniform vec3 sunDir;
      float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
      void main(){ float y = vP.y;
        vec3 top=vec3(0.035,0.04,0.16), mid=vec3(0.20,0.07,0.46), low=vec3(0.85,0.18,0.62), hor=vec3(1.0,0.52,0.30);
        vec3 c = mix(low, hor, smoothstep(0.10, 0.0, y));
        c = mix(c, mid, smoothstep(0.06, 0.24, y)); c = mix(c, top, smoothstep(0.22, 0.65, y));
        float s = max(dot(vP, sunDir), 0.);
        c += vec3(1.0,0.55,0.35)*pow(s, 60.)*1.4 + vec3(1.,0.3,0.6)*pow(s,6.)*0.35;
        vec2 g = floor(vec2(atan(vP.z,vP.x)*400., y*400.));
        float st = step(0.9965, h(g)) * smoothstep(0.18, 0.5, y);
        c += vec3(st);
        // soft clouds band
        float cl = sin(vP.x*9.+sin(vP.z*7.)*2.)*0.5+0.5; c = mix(c, c*vec3(1.25,0.85,1.15), cl*smoothstep(0.03,0.12,y)*smoothstep(0.30,0.12,y)*0.35);
        gl_FragColor = vec4(c,1.); }`,
  }));
  scene.add(sky);

  // ---- ground
  const groundTex = canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = '#1a0a3a'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 900; i++) { g.fillStyle = `rgba(${60 + rnd() * 40},${20 + rnd() * 30},${110 + rnd() * 60},${rnd() * 0.35})`; g.fillRect(rnd() * w, rnd() * h, 2 + rnd() * 6, 2 + rnd() * 6); }
  }, [120, 120]);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(6000, 6000), new THREE.MeshStandardMaterial({ map: groundTex, color: 0x3a2466, roughness: 0.95 }));
  ground.rotation.x = -Math.PI / 2; ground.position.y = -0.05; scene.add(ground);

  // ---- road
  const asphalt = canvasTex(256, 512, (g, w, h) => {
    const gr = g.createLinearGradient(0, 0, w, 0);
    gr.addColorStop(0, '#24113f'); gr.addColorStop(0.5, '#170b2e'); gr.addColorStop(1, '#24113f');
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 2500; i++) { const v = 30 + rnd() * 50; g.fillStyle = `rgba(${v},${v * 0.7},${v * 1.4},${0.25})`; g.fillRect(rnd() * w, rnd() * h, 1.5, 1.5); }
    g.globalAlpha = 0.12; // wet sheen streaks
    for (let i = 0; i < 40; i++) { g.fillStyle = rnd() > 0.5 ? '#ff3fd0' : '#22e6ff'; g.fillRect(rnd() * w, rnd() * h, 2 + rnd() * 3, 30 + rnd() * 120); }
    g.globalAlpha = 1; g.fillStyle = 'rgba(255,255,255,0.55)'; g.fillRect(w * 0.31, 0, 3, h); g.fillRect(w * 0.69 - 3, 0, 3, h);
  });
  asphalt.wrapS = asphalt.wrapT = THREE.RepeatWrapping;
  const roadLen = 20 - ROAD_END;
  const road = new THREE.Mesh(ribbon(-ROAD_W / 2, ROAD_W / 2, 0.02, 20, ROAD_END, 2, roadLen / 26),
    new THREE.MeshStandardMaterial({ map: asphalt, roughness: 0.62, metalness: 0.1, color: 0x9a88d0 }));
  scene.add(road);
  // gold dashed centre line
  const dashes = [];
  for (let z = 18; z > ROAD_END; z -= 9) dashes.push(ribbon(-0.18, 0.18, 0.04, z, z - 4.5, 1.5));
  scene.add(new THREE.Mesh(mergeGeometries(dashes), new THREE.MeshBasicMaterial({ color: 0xffc933 })));
  // neon kerbs: magenta left, cyan right (bright -> bloom)
  const kerbL = new THREE.Mesh(ribbon(-ROAD_W / 2 - 0.55, -ROAD_W / 2 - 0.1, 0.06, 20, ROAD_END, 2), new THREE.MeshBasicMaterial({ color: new THREE.Color(0xff3fd0).multiplyScalar(1.5) }));
  const kerbR = new THREE.Mesh(ribbon(ROAD_W / 2 + 0.1, ROAD_W / 2 + 0.55, 0.06, 20, ROAD_END, 2), new THREE.MeshBasicMaterial({ color: new THREE.Color(0x22e6ff).multiplyScalar(1.3) }));
  scene.add(kerbL, kerbR);
  // low glowing barrier wall
  const glowStrip = (o, col) => new THREE.Mesh(ribbon(o - 0.05, o + 0.05, 0.9, 20, ROAD_END, 3), new THREE.MeshBasicMaterial({ color: new THREE.Color(col).multiplyScalar(1.6) }));
  scene.add(glowStrip(-ROAD_W / 2 - 2.2, 0xb07bff), glowStrip(ROAD_W / 2 + 2.2, 0xb07bff));

  // ---- palms (instanced)
  const trunkCurve = new THREE.QuadraticBezierCurve3(new THREE.Vector3(0, 0, 0), new THREE.Vector3(0.2, 5, 0), new THREE.Vector3(1.4, 10, 0));
  const trunkGeo = new THREE.TubeGeometry(trunkCurve, 10, 0.32, 6, false);
  const leaf = [];
  for (let k = 0; k < 9; k++) {
    const sh = new THREE.Shape(); sh.moveTo(0, 0); sh.quadraticCurveTo(2.4, 0.9, 5.4, 0); sh.quadraticCurveTo(2.4, -0.9, 0, 0);
    const g = new THREE.ShapeGeometry(sh, 8); const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) { const x = p.getX(i); p.setZ(i, -0.11 * x * x); } // droop
    g.rotateX(-Math.PI / 2 + 0.25); g.rotateY((k / 9) * Math.PI * 2 + 0.3); g.translate(1.4, 10, 0); leaf.push(g);
  }
  const frondGeo = mergeGeometries(leaf);
  const nP = lowPower ? 60 : 110;
  const trunks = new THREE.InstancedMesh(trunkGeo, new THREE.MeshStandardMaterial({ color: 0x4a2c5e, roughness: 0.8 }), nP);
  const fronds = new THREE.InstancedMesh(frondGeo, new THREE.MeshStandardMaterial({ color: 0x0f6a5a, emissive: 0x0a2a3a, roughness: 0.6, side: THREE.DoubleSide }), nP);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), e = new THREE.Euler();
  for (let i = 0; i < nP; i++) {
    const z = 10 - i * (1400 / nP) - rnd() * 6, s = i % 2 ? 1 : -1;
    const p = side(z, s * (ROAD_W / 2 + 4 + rnd() * 3) * (z < -1300 ? 1.8 : 1));
    e.set(0, s > 0 ? Math.PI + (rnd() - 0.5) : (rnd() - 0.5), 0); q.setFromEuler(e); const k = 0.9 + rnd() * 0.5; sc.set(k, k, k);
    m4.compose(p, q, sc); trunks.setMatrixAt(i, m4); fronds.setMatrixAt(i, m4);
  }
  scene.add(trunks, fronds);

  // ---- street lamps (pink glow orbs)
  const nL = 60, lampPole = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.08, 0.12, 7, 5).translate(0, 3.5, 0), new THREE.MeshStandardMaterial({ color: 0x2a1450, metalness: 0.6, roughness: 0.4 }), nL);
  const lampOrb = new THREE.InstancedMesh(new THREE.SphereGeometry(0.32, 10, 8).translate(0, 7.1, 0), new THREE.MeshBasicMaterial({ color: new THREE.Color(0xff7ae6).multiplyScalar(3) }), nL);
  for (let i = 0; i < nL; i++) { const z = 4 - i * 24, s = i % 2 ? 1 : -1; m4.makeTranslation(side(z, s * (ROAD_W / 2 + 1.6))); lampPole.setMatrixAt(i, m4); lampOrb.setMatrixAt(i, m4); }
  scene.add(lampPole, lampOrb);

  // ---- coins on the road (instanced, spinning)
  const nC = 70;
  const coinGeo = new THREE.CylinderGeometry(0.75, 0.75, 0.16, 28).rotateX(Math.PI / 2);
  const coins = new THREE.InstancedMesh(coinGeo, new THREE.MeshStandardMaterial({ color: 0xffc933, metalness: 1, roughness: 0.22, emissive: 0xb56a00, emissiveIntensity: 0.55 }), nC);
  const coinData = [];
  for (let i = 0; i < nC; i++) { const z = -14 - i * 7.5 - Math.floor(i / 6) * 20, lane = [-3, 0, 3][Math.floor(i / 6) % 3]; coinData.push({ p: side(z, lane).setY(1.1), ph: i * 0.7 }); }
  scene.add(coins);

  // ---- city skyline (instanced boxes with lit windows)
  const winTex = canvasTex(64, 128, (g, w, h) => {
    g.fillStyle = '#120830'; g.fillRect(0, 0, w, h);
    for (let y = 4; y < h; y += 8) for (let x = 4; x < w; x += 8) { const r = rnd(); g.fillStyle = r > 0.62 ? (r > 0.9 ? '#ff9ae8' : r > 0.8 ? '#7ff3ff' : '#ffd88a') : 'rgba(80,40,140,0.6)'; g.fillRect(x, y, 4, 5); }
  });
  const nB = lowPower ? 140 : 260;
  const bGeo = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
  const buildings = new THREE.InstancedMesh(bGeo, new THREE.MeshStandardMaterial({ map: winTex, emissiveMap: winTex, emissive: 0xffffff, emissiveIntensity: 1.1, color: 0x3a2070, roughness: 0.6 }), nB);
  const tops = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ color: 0xffffff }), nB);
  const topCols = [0xff3fd0, 0x22e6ff, 0xb07bff, 0xffc933].map((c) => new THREE.Color(c).multiplyScalar(2.2));
  for (let i = 0; i < nB; i++) {
    const ring = i < nB * 0.6; const ang = (rnd() - 0.5) * (ring ? 1.3 : 2.6);
    const dist = ring ? 700 + rnd() * 260 : 420 + rnd() * 500;
    const x = Math.sin(ang) * dist - 120, z = -Math.cos(ang) * dist - 240;
    const w = 14 + rnd() * 26, hgt = 30 + Math.pow(rnd(), 2.2) * (ring ? 240 : 140);
    m4.compose(new THREE.Vector3(x, 0, z), q.identity(), sc.set(w, hgt, w)); buildings.setMatrixAt(i, m4);
    m4.compose(new THREE.Vector3(x, hgt + 0.8, z), q, sc.set(w * 1.02, 1.6, w * 1.02)); tops.setMatrixAt(i, m4); tops.setColorAt(i, topCols[i % 4]);
  }
  scene.add(buildings, tops);
  // a few landmark spires
  for (let i = 0; i < 6; i++) { const sp = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 3, 70, 6), new THREE.MeshBasicMaterial({ color: new THREE.Color(i % 2 ? 0x22e6ff : 0xff3fd0).multiplyScalar(1.6) })); sp.position.set(-420 + i * 150, 230 + (i % 3) * 30, -900); scene.add(sp); }

  // ---- mountains silhouettes
  const mGeo = []; for (let k = 0; k < 2; k++) {
    const pts = [new THREE.Vector2(-4000, 0)]; for (let x = -4000; x <= 4000; x += 80) pts.push(new THREE.Vector2(x, (k ? 260 : 150) + Math.abs(Math.sin(x * 0.004 + k)) * (k ? 380 : 260) + rnd() * 30)); pts.push(new THREE.Vector2(4000, 0));
    const g = new THREE.ShapeGeometry(new THREE.Shape(pts)); g.translate(0, -5, k ? -2600 : -2300); mGeo.push({ g, k });
  }
  mGeo.forEach(({ g, k }) => scene.add(new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: k ? 0x3a1a6e : 0x22104a, fog: true }))));

  // ---- checkpoint arch: BILLIONAIRE BLVD
  const arch = new THREE.Group(); const ap = side(ARCH_Z, 0); arch.position.copy(ap); arch.rotation.y = Math.atan(dcx(ARCH_Z));
  const goldM = new THREE.MeshStandardMaterial({ color: 0xffc933, metalness: 1, roughness: 0.25, emissive: 0x6a3400, emissiveIntensity: 0.35 });
  for (const s of [-1, 1]) {
    const pil = new THREE.Mesh(new THREE.BoxGeometry(1.6, 13, 1.6).translate(0, 6.5, 0), goldM); pil.position.x = s * (ROAD_W / 2 + 1.4); arch.add(pil);
    const cap = new THREE.Mesh(new THREE.SphereGeometry(1.1, 16, 12), goldM); cap.position.set(s * (ROAD_W / 2 + 1.4), 13.8, 0); arch.add(cap);
  }
  const torus = new THREE.Mesh(new THREE.TorusGeometry(ROAD_W / 2 + 1.4, 0.55, 12, 48, Math.PI), goldM); torus.position.y = 12; arch.add(torus);
  const bulbs = new THREE.InstancedMesh(new THREE.SphereGeometry(0.22, 8, 6), new THREE.MeshBasicMaterial({ color: new THREE.Color(0xfff2b0).multiplyScalar(1.8) }), 26);
  for (let i = 0; i < 26; i++) { const a = (i / 25) * Math.PI, r = ROAD_W / 2 + 1.4; m4.makeTranslation(Math.cos(a) * r, 12 + Math.sin(a) * r, 0.62); bulbs.setMatrixAt(i, m4); } arch.add(bulbs);
  await Promise.all(['108px MBI', '64px MXB', '38px MBI'].map((f) => document.fonts.load(f))); await document.fonts.ready;
  const signTex = canvasTex(1024, 300, (g, w, h) => {
    const r = 46; g.beginPath(); g.roundRect(14, 14, w - 28, h - 28, r);
    const bg = g.createLinearGradient(0, 0, 0, h); bg.addColorStop(0, '#3b1590'); bg.addColorStop(1, '#14063a'); g.fillStyle = bg; g.fill();
    g.lineWidth = 14; g.strokeStyle = '#ffd23f'; g.stroke(); g.lineWidth = 4; g.strokeStyle = '#fff6c2'; g.stroke();
    g.textAlign = 'center'; g.fillStyle = '#22e6ff'; g.font = '64px MXB'; g.shadowColor = '#22e6ff'; g.shadowBlur = 18; g.fillText('CHECKPOINT', w / 2, 110);
    const gg = g.createLinearGradient(0, 140, 0, 260); gg.addColorStop(0, '#fff7c8'); gg.addColorStop(0.5, '#ffd23f'); gg.addColorStop(1, '#e08a00');
    g.shadowColor = '#ffb800'; g.shadowBlur = 20; g.font = '88px MBI'; g.lineWidth = 8; g.strokeStyle = '#6b3300'; g.strokeText('BILLIONAIRE BLVD', w / 2, 238); g.fillStyle = gg; g.fillText('BILLIONAIRE BLVD', w / 2, 238);
  });
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(13, 3.8), new THREE.MeshBasicMaterial({ map: signTex, transparent: true, toneMapped: false })); sign.position.set(0, 13.6, 0.7); arch.add(sign);
  const checker = canvasTex(128, 96, (g) => { for (let y = 0; y < 6; y++) for (let x = 0; x < 8; x++) { g.fillStyle = (x + y) % 2 ? '#111' : '#fff'; g.fillRect(x * 16, y * 16, 16, 16); } });
  for (const s of [-1, 1]) { const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 6), goldM); pole.position.set(s * (ROAD_W / 2 + 3.4), 3, 1.5); arch.add(pole);
    const fg = new THREE.PlaneGeometry(2.6, 1.8, 10, 1); const fp = fg.attributes.position; for (let i = 0; i < fp.count; i++) fp.setZ(i, Math.sin(fp.getX(i) * 2.2) * 0.25);
    const flag = new THREE.Mesh(fg, new THREE.MeshStandardMaterial({ map: checker, side: THREE.DoubleSide, roughness: 0.7 })); flag.position.set(s * (ROAD_W / 2 + 3.4) + s * 1.3, 5.1, 1.5); arch.add(flag); }
  // finish line strip
  { const fl = new THREE.Mesh(new THREE.PlaneGeometry(ROAD_W, 1.4), new THREE.MeshBasicMaterial({ map: checker })); fl.rotation.x = -Math.PI / 2; fl.position.y = 0.05; arch.add(fl); }
  scene.add(arch);

  // ---- mansion (billboard of PriceLife's own mansion art) on a hill + waterfall
  const mansionTex = await loadTex('../assets/mansion.png');
  const mp = side(MANSION_Z, 0);
  const hill = new THREE.Mesh(new THREE.CylinderGeometry(64, 90, 4, 32), new THREE.MeshStandardMaterial({ color: 0x1c0b40, roughness: 0.9 })); hill.position.set(mp.x, 0, mp.z - 60); scene.add(hill);
  const mansion = new THREE.Mesh(new THREE.PlaneGeometry(120, 63), new THREE.MeshBasicMaterial({ map: mansionTex, transparent: true, alphaTest: 0.05, toneMapped: false, color: 0xd9c8ff }));
  mansion.position.set(mp.x, 2 + 31, mp.z - 60); scene.add(mansion);
  const wfMat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { t: { value: 0 } },
    vertexShader: 'varying vec2 vUv; void main(){vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: `varying vec2 vUv; uniform float t; float h(float x){return fract(sin(x*91.7)*437.5);}
      void main(){ float col = floor(vUv.x*38.); float sp = 0.6+h(col)*0.8; float s = fract(vUv.y*3. + t*sp + h(col)*3.);
        float streak = smoothstep(0.0,0.4,s)*smoothstep(1.,0.6,s); vec3 c = mix(vec3(0.35,0.7,1.0), vec3(0.95,1.,1.), streak);
        float edge = smoothstep(0.,0.12,vUv.x)*smoothstep(1.,0.88,vUv.x); gl_FragColor = vec4(c*1.6, (0.55+0.45*streak)*edge); }` });
  const wf = new THREE.Mesh(new THREE.PlaneGeometry(14, 60), wfMat); wf.position.set(mp.x - 44, 30, mp.z - 92); scene.add(wf);
  const pool = new THREE.Mesh(new THREE.CircleGeometry(18, 32), new THREE.MeshBasicMaterial({ color: new THREE.Color(0x22e6ff).multiplyScalar(1.2), transparent: true, opacity: 0.7 })); pool.rotation.x = -Math.PI / 2; pool.position.set(mp.x - 44, 0.1, mp.z - 80); scene.add(pool);
  const cliff = new THREE.Mesh(new THREE.BoxGeometry(40, 62, 20), new THREE.MeshStandardMaterial({ color: 0x2a1458, roughness: 0.9 })); cliff.position.set(mp.x - 44, 31, mp.z - 104); scene.add(cliff);

  // ---- car (PriceLife's sports car art, recoloured purple) as camera-facing billboard + crown + plate + taillight glow
  const [rearTex, frontTex, crownTex] = await Promise.all([loadTex('../assets/car-rear-purple.png'), loadTex('../assets/car-front-purple.png'), loadTex('../assets/crown.png')]);
  const car = new THREE.Group(); scene.add(car);
  const carMat = new THREE.MeshBasicMaterial({ map: rearTex, transparent: true, alphaTest: 0.04, toneMapped: false, color: 0xe6dcff });
  const carW = 5.6, body = new THREE.Mesh(new THREE.PlaneGeometry(carW, carW * 316 / 720), carMat); body.position.y = (carW * 316 / 720) / 2 + 0.05; car.add(body);
  const shadow = new THREE.Mesh(new THREE.CircleGeometry(1, 24), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.55, depthWrite: false })); shadow.rotation.x = -Math.PI / 2; shadow.scale.set(3.1, 1.3, 1); shadow.position.y = 0.06; car.add(shadow);
  const crown = new THREE.Mesh(new THREE.PlaneGeometry(1.0, 1.0), new THREE.MeshBasicMaterial({ map: crownTex, transparent: true, alphaTest: 0.05, color: 0xb0a080 })); crown.position.set(-0.5, body.position.y + 1.3, 0.02); car.add(crown);
  const plateTex = canvasTex(256, 80, (g, w, h) => { g.fillStyle = '#ffe680'; g.beginPath(); g.roundRect(2, 2, w - 4, h - 4, 12); g.fill(); g.lineWidth = 5; g.strokeStyle = '#7a3e00'; g.stroke(); g.fillStyle = '#3B1C00'; g.font = '38px MBI'; g.textAlign = 'center'; g.fillText('PRICELIFE$', w / 2, 54); });
  const plate = new THREE.Mesh(new THREE.PlaneGeometry(1.0, 0.31), new THREE.MeshBasicMaterial({ map: plateTex, toneMapped: false })); plate.position.set(-0.96, body.position.y - 0.3, 0.03); car.add(plate);
  const glowTex = canvasTex(64, 64, (g) => { const r = g.createRadialGradient(32, 32, 0, 32, 32, 32); r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.25, 'rgba(255,60,60,0.9)'); r.addColorStop(1, 'rgba(255,0,40,0)'); g.fillStyle = r; g.fillRect(0, 0, 64, 64); });
  const tl = []; for (const x of [-2.25, 0.05]) { const s = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 0.6), new THREE.MeshBasicMaterial({ map: glowTex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, color: new THREE.Color(2.2, 0.35, 0.4) })); s.position.set(x + 0.62, body.position.y + 0.26, 0.04); car.add(s); tl.push(s); }
  // light trails (behind the car = toward camera, fading)
  const trailTex = canvasTex(16, 256, (g, w, h) => { const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, 'rgba(255,40,80,1)'); gr.addColorStop(1, 'rgba(255,40,140,0)'); g.fillStyle = gr; g.fillRect(0, 0, w, h); });
  const trails = new THREE.Group(); car.add(trails);
  for (const x of [-1.6, 0.7]) { const t = new THREE.Mesh(new THREE.PlaneGeometry(0.16, 13), new THREE.MeshBasicMaterial({ map: trailTex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, color: new THREE.Color(1.6, 0.35, 0.7), side: THREE.DoubleSide })); t.rotation.x = -Math.PI / 2; t.position.set(x, 0.75, 6.5); trails.add(t); }
  // front-facing showroom car for the menu
  const showCar = new THREE.Mesh(new THREE.PlaneGeometry(8.6, 8.6 * 429 / 784), new THREE.MeshBasicMaterial({ map: frontTex, transparent: true, alphaTest: 0.04, toneMapped: false, color: 0xeee6ff })); showCar.visible = false; scene.add(showCar);
  const showCrown = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 1.7), new THREE.MeshBasicMaterial({ map: crownTex, transparent: true, alphaTest: 0.05, toneMapped: false })); showCar.add(showCrown); showCrown.position.set(0, 2.6, 0.02);

  // ---- fireworks (points bursts)
  const fw = new THREE.Group(); scene.add(fw); fw.visible = false;
  const fwCols = [0xffd23f, 0xff3fd0, 0x22e6ff, 0x39ff6a, 0xffffff];
  const bursts = [];
  function addBurst(center, col, n = 260, r = 18) {
    const g = new THREE.BufferGeometry(); const dirs = new Float32Array(n * 3), pos = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { const u = rnd() * 2 - 1, a = rnd() * Math.PI * 2, s = Math.sqrt(1 - u * u), k = 0.75 + rnd() * 0.25; dirs.set([s * Math.cos(a) * k, u * k, s * Math.sin(a) * k], i * 3); }
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const m = new THREE.PointsMaterial({ color: new THREE.Color(col).multiplyScalar(2.6), size: 1.1, map: glowDot, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, sizeAttenuation: true });
    const p = new THREE.Points(g, m); p.position.copy(center); fw.add(p); bursts.push({ p, dirs, r, ph: rnd() });
  }
  const glowDot = canvasTex(32, 32, (g) => { const r = g.createRadialGradient(16, 16, 0, 16, 16, 16); r.addColorStop(0, '#fff'); r.addColorStop(0.3, 'rgba(255,255,255,.8)'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0, 0, 32, 32); });
  function setFireworksAt(z, spread = 1) {
    fw.clear(); bursts.length = 0; const c = side(z, 0);
    [[-18, 38, -10], [16, 46, -18], [-4, 58, -30], [30, 30, -6], [-34, 50, -26]].forEach(([x, y, dz], i) => addBurst(new THREE.Vector3(c.x + x * spread, y, c.z + dz), fwCols[i % fwCols.length], 240, 13 + (i % 3) * 4));
    fw.visible = true;
  }
  function updateFireworks(t) {
    for (const b of bursts) {
      const k = ((t * 0.32 + b.ph) % 1), e = 1 - Math.pow(1 - k, 3), pos = b.p.geometry.attributes.position.array;
      for (let i = 0; i < b.dirs.length; i += 3) { pos[i] = b.dirs[i] * b.r * e; pos[i + 1] = b.dirs[i + 1] * b.r * e - 9 * k * k; pos[i + 2] = b.dirs[i + 2] * b.r * e; }
      b.p.geometry.attributes.position.needsUpdate = true; b.p.material.opacity = Math.min(1, (1 - k) * 1.6);
    }
  }

  // ---- post FX
  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), lowPower ? 0.6 : 0.75, 0.55, 0.88); composer.addPass(bloom);
  composer.addPass(new OutputPass());

  function resize() {
    const w = canvas.clientWidth, h = canvas.clientHeight; renderer.setSize(w, h, false); composer.setSize(w, h);
    bloom.resolution.set(w * dpr * 0.5, h * dpr * 0.5); camera.aspect = w / h; camera.updateProjectionMatrix();
  }
  resize(); window.addEventListener('resize', resize);

  const state = { carZ: 0, carLane: 0, speed: 0, camMode: 'chase', trails: false, showroom: false, t: 0, fwZ: null, camOverride: null };
  const tmp = new THREE.Vector3(), look = new THREE.Vector3();
  function placeCar() {
    const p = side(state.carZ, state.carLane); car.position.copy(p);
    trails.visible = state.trails; tl.forEach((s) => (s.material.opacity = 1));
    car.visible = !state.showroom;
  }
  function placeCamera() {
    if (state.camOverride) { const o = state.camOverride; camera.position.copy(o.pos); camera.lookAt(o.look); camera.fov = o.fov || 58; camera.updateProjectionMatrix(); return; }
    const z = state.carZ, back = state.camMode === 'fast' ? 10.5 : 12, hgt = state.camMode === 'fast' ? 3.6 : 4.4;
    tmp.copy(side(z + back, state.carLane * 0.6)); tmp.y = hgt; camera.position.copy(tmp);
    look.copy(side(z - 26, 0)); look.y = 1.6; camera.lookAt(look); camera.fov = state.camMode === 'fast' ? 68 : 58; camera.updateProjectionMatrix();
  }
  function frame(dt) {
    state.t += dt; state.carZ -= state.speed * dt;
    placeCar(); placeCamera();
    // billboard the car towards the camera (yaw only)
    const yaw = Math.atan2(camera.position.x - car.position.x, camera.position.z - car.position.z); car.rotation.y = yaw;
    if (showCar.visible) showCar.lookAt(camera.position.x, showCar.position.y, camera.position.z);
    mansion.lookAt(camera.position.x, mansion.position.y, camera.position.z);
    for (let i = 0; i < nC; i++) { const d = coinData[i]; q.setFromEuler(e.set(0, state.t * 2.4 + d.ph, 0)); const k = d.p.z > state.carZ - 6 ? 0 : 1; m4.compose(d.p, q, sc.set(k, k, k)); coins.setMatrixAt(i, m4); }
    coins.instanceMatrix.needsUpdate = true; wfMat.uniforms.t.value = state.t; if (fw.visible) updateFireworks(state.t);
    composer.render(dt);
  }
  return { THREE, scene, camera, renderer, state, frame, setFireworksAt, fw, showCar, side, cx, resize, mansionPos: mansion.position, archPos: ap };
}
