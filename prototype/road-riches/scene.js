// Road to Riches v2 — real 3D PBR car composited over painted plates (same art pipeline as PriceLife's home map).
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

const texLoader = new THREE.TextureLoader();
const loadTex = (url, srgb = true) => new Promise((res, rej) => texLoader.load(url, (t) => { if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; res(t); }, undefined, rej));
function canvasTex(w, h, draw) { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; }

export async function createWorld(canvas, opts = {}) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: !!opts.still, powerPreference: 'high-performance' });
  const dpr = Math.min(window.devicePixelRatio || 1, 2); renderer.setPixelRatio(dpr);
  renderer.toneMapping = THREE.NeutralToneMapping; renderer.toneMappingExposure = 1.0;
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(44, 1, 0.1, 500);

  // HDRI environment (Poly Haven, CC0) -> reflections on paint, glass, chrome
  const pmrem = new THREE.PMREMGenerator(renderer);
  const hdr = await new HDRLoader().loadAsync('./assets/3d/shanghai_bund_1k.hdr'); hdr.mapping = THREE.EquirectangularReflectionMapping;
  scene.environment = pmrem.fromEquirectangular(hdr).texture; scene.environmentIntensity = 0.75;
  scene.environmentRotation = new THREE.Euler(0, 1.2, 0);

  // Painted plate as background (cover-fit)
  const plates = {};
  async function plate(name) { if (!plates[name]) plates[name] = await loadTex(`./assets/plates/${name}.jpg`); return plates[name]; }
  function fitBackground() {
    const t = scene.background; if (!t || !t.image) return; const ia = t.image.width / t.image.height, sa = canvas.clientWidth / canvas.clientHeight;
    if (sa < ia) { t.repeat.set(sa / ia, 1); t.offset.set((1 - sa / ia) / 2, 0); } else { t.repeat.set(1, ia / sa); t.offset.set(0, (1 - ia / sa) / 2); }
  }

  // ---- Car: Ferrari 458 glTF (credited model used in three.js examples), repainted PriceLife purple
  const draco = new DRACOLoader(); draco.setDecoderPath('/node_modules/three/examples/jsm/libs/draco/gltf/');
  const gltf = await new GLTFLoader().setDRACOLoader(draco).loadAsync('./assets/3d/ferrari.glb') /* REMOVED (license): load public/road/models/supercar.glb via src/road/scene.ts instead */;
  const car = gltf.scene.children[0];
  const paint = new THREE.MeshPhysicalMaterial({ color: 0x4a0fb4, metalness: 0.85, roughness: 0.34, clearcoat: 1, clearcoatRoughness: 0.03, sheen: 0.4, sheenColor: new THREE.Color(0xff3fd0) });
  const chrome = new THREE.MeshStandardMaterial({ color: 0xffffff, metalness: 1, roughness: 0.12 });
  const glass = new THREE.MeshPhysicalMaterial({ color: 0x0a0418, metalness: 0.25, roughness: 0, transmission: 0, clearcoat: 1, opacity: 0.92, transparent: true });
  car.getObjectByName('body').material = paint;
  ['rim_fl', 'rim_fr', 'rim_rr', 'rim_rl', 'trim'].forEach((n) => { const o = car.getObjectByName(n); if (o) o.material = chrome; });
  const g = car.getObjectByName('glass'); if (g) g.material = glass;
  const wheels = ['wheel_fl', 'wheel_fr', 'wheel_rl', 'wheel_rr'].map((n) => car.getObjectByName(n)).filter(Boolean);
  // contact shadow (AO map that ships with the model)
  const ao = await loadTex('./assets/3d/ferrari_ao.png', false);
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(0.655 * 4, 1.3 * 4), new THREE.MeshBasicMaterial({ map: ao, blending: THREE.MultiplyBlending, toneMapped: false, transparent: true, premultipliedAlpha: true }));
  shadow.rotation.x = -Math.PI / 2; shadow.renderOrder = 2; car.add(shadow);
  const softTex = canvasTex(128, 128, (c) => { const r = c.createRadialGradient(64, 64, 10, 64, 64, 64); r.addColorStop(0, 'rgba(0,0,0,0.95)'); r.addColorStop(0.6, 'rgba(0,0,0,0.6)'); r.addColorStop(1, 'rgba(0,0,0,0)'); c.fillStyle = r; c.fillRect(0, 0, 128, 128); });
  const soft = new THREE.Mesh(new THREE.PlaneGeometry(3.0, 5.6), new THREE.MeshBasicMaterial({ map: softTex, transparent: true, depthWrite: false, toneMapped: false })); soft.rotation.x = -Math.PI / 2; soft.position.y = 0.005; soft.renderOrder = 1; car.add(soft);
  // taillight / headlight glows (bloom) — positions in the model's local space (car faces +z)
  const glowTex = canvasTex(128, 128, (c) => { const r = c.createRadialGradient(64, 64, 0, 64, 64, 64); r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.18, 'rgba(255,255,255,0.9)'); r.addColorStop(0.45, 'rgba(255,255,255,0.25)'); r.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = r; c.fillRect(0, 0, 128, 128); });
  const glowMat = (col) => new THREE.SpriteMaterial({ map: glowTex, color: col, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, transparent: true });
  const tails = [], heads = [];
  for (const x of [-0.62, 0.62]) {
    const t = new THREE.Sprite(glowMat(new THREE.Color(3, 0.15, 0.25))); t.position.set(x * 1.05, 0.72, 2.12); t.scale.set(0.55, 0.3, 1); car.add(t); tails.push(t);
    const h = new THREE.Sprite(glowMat(new THREE.Color(1.3, 1.4, 1.8))); h.position.set(x * 1.12, 0.62, -2.05); h.scale.set(0.32, 0.18, 1); car.add(h); heads.push(h);
  }
  // gold 3D crown on the roof
  const gold = new THREE.MeshPhysicalMaterial({ color: 0xffc23a, metalness: 1, roughness: 0.28, clearcoat: 0.3, envMapIntensity: 0.4 });
  const crown = new THREE.Group();
  { // classic crown: open cylinder whose upper rim is cut into 5 triangular points
    const cg = new THREE.CylinderGeometry(0.2, 0.17, 0.24, 120, 12, true); const p = cg.attributes.position;
    for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i); const th = Math.atan2(z, x); const tri = 1 - Math.abs(((th / (Math.PI * 2)) * 5 + 10) % 1 * 2 - 1); // 0..1
      const k = (y + 0.12) / 0.24; const top = -0.03 + 0.15 * tri; p.setY(i, -0.12 + k * (top + 0.12)); }
    cg.computeVertexNormals(); const shell = new THREE.Mesh(cg, gold); gold.side = THREE.DoubleSide; crown.add(shell);
    const band = new THREE.Mesh(new THREE.TorusGeometry(0.175, 0.016, 10, 60), gold); band.rotation.x = Math.PI / 2; band.position.y = -0.11; crown.add(band);
    for (let i = 0; i < 5; i++) { const th = ((i + 0.5) / 5) * Math.PI * 2; const ball = new THREE.Mesh(new THREE.SphereGeometry(0.022, 14, 10), gold); ball.position.set(Math.cos(th) * 0.197, 0.135, Math.sin(th) * 0.197); crown.add(ball); }
  }
  const gemM = (c) => new THREE.MeshPhysicalMaterial({ color: c, metalness: 0, roughness: 0.05, transmission: 0.2, clearcoat: 1, emissive: c, emissiveIntensity: 0.25 });
  [0xff2a6a, 0x22e6ff, 0x39ff6a].forEach((c, i) => { const gm = new THREE.Mesh(new THREE.OctahedronGeometry(0.035), gemM(c)); const a = i * 2.1 + 0.5; gm.position.set(Math.cos(a) * 0.19, -0.06, Math.sin(a) * 0.19); crown.add(gm); });
  crown.position.set(0, 1.33, -0.32); crown.scale.setScalar(1.1); car.add(crown);
  // PRICELIFE$ plate
  await document.fonts.load('40px MBI');
  const plateTex = canvasTex(256, 64, (c, w, h) => { c.fillStyle = '#f6f2ff'; c.beginPath(); c.roundRect(2, 2, w - 4, h - 4, 8); c.fill(); c.lineWidth = 4; c.strokeStyle = '#5b16c9'; c.stroke(); c.fillStyle = '#3a0d86'; c.font = '38px MBI'; c.textAlign = 'center'; c.fillText('PRICELIFE$', w / 2, 46); });
  const plateMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.52, 0.13), new THREE.MeshStandardMaterial({ map: plateTex, roughness: 0.4, metalness: 0.1 }));
  plateMesh.position.set(0, 0.6, 2.27); plateMesh.rotation.y = 0; car.add(plateMesh);
  const frontPlate = plateMesh.clone(); frontPlate.position.set(0, 0.36, -2.24); frontPlate.rotation.y = Math.PI; car.add(frontPlate);
  // light trails
  const trailTex = canvasTex(16, 256, (c, w, h) => { const gr = c.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = gr; c.fillRect(0, 0, w, h); });
  const trails = new THREE.Group(); car.add(trails); trails.visible = false;
  for (const x of [-0.62, 0.62]) for (const [w, col] of [[0.05, new THREE.Color(3, 0.25, 0.45)], [0.14, new THREE.Color(0.8, 0.03, 0.25)]]) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, 9), new THREE.MeshBasicMaterial({ map: trailTex, color: col, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, toneMapped: false, side: THREE.DoubleSide }));
    m.rotation.x = -Math.PI / 2; m.position.set(x * 1.05, 0.72, 2.2 + 4.5); trails.add(m);
  }
  const root = new THREE.Group(); root.add(car); scene.add(root);
  const ringTex = canvasTex(256, 256, (c) => { const r = c.createRadialGradient(128, 128, 60, 128, 128, 128); r.addColorStop(0, 'rgba(255,63,208,0)'); r.addColorStop(0.75, 'rgba(255,63,208,0.25)'); r.addColorStop(0.9, 'rgba(160,255,255,1)'); r.addColorStop(1, 'rgba(34,230,255,0)'); c.fillStyle = r; c.fillRect(0, 0, 256, 256); });
  const turntable = new THREE.Group(); root.add(turntable); turntable.visible = false;
  const disc = new THREE.Mesh(new THREE.CircleGeometry(3.0, 64), new THREE.MeshPhysicalMaterial({ color: 0x07040f, metalness: 0.3, roughness: 0.35, clearcoat: 0.6, envMapIntensity: 0.25 })); disc.rotation.x = -Math.PI / 2; disc.position.y = -0.005; turntable.add(disc);
  const ring = new THREE.Mesh(new THREE.PlaneGeometry(6.8, 6.8), new THREE.MeshBasicMaterial({ map: ringTex, color: new THREE.Color(1.6, 1.6, 1.6), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false })); ring.rotation.x = -Math.PI / 2; ring.position.y = 0.002; turntable.add(ring);
  // wet-road reflections: long soft streaks under the lights + a faint dark body reflection
  const streakTex = canvasTex(32, 256, (c, w, h) => { const gr = c.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, 'rgba(255,255,255,0.9)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = gr; c.fillRect(0, 0, w, h); const g2 = c.createLinearGradient(0, 0, w, 0); g2.addColorStop(0, 'rgba(0,0,0,1)'); g2.addColorStop(0.5, 'rgba(0,0,0,0)'); g2.addColorStop(1, 'rgba(0,0,0,1)'); c.globalCompositeOperation = 'destination-out'; c.fillStyle = g2; c.fillRect(0, 0, w, h); });
  const reflGroup = new THREE.Group(); car.add(reflGroup);
  const streak = (x, z, col, len) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(0.2, len), new THREE.MeshBasicMaterial({ map: streakTex, color: col, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, toneMapped: false })); m.rotation.x = -Math.PI / 2; m.position.set(x, 0.012, z + len / 2 * Math.sign(z)); reflGroup.add(m); return m; };
  const tailStreaks = [-0.65, 0.65].map((x) => streak(x, 2.0, new THREE.Color(0.9, 0.03, 0.12), 1.5));
  const headStreaks = [-0.7, 0.7].map((x) => streak(x, -2.1, new THREE.Color(0.9, 0.95, 1.3), 2.6));
  // soft neon bounce lights on the paint
  const magenta = new THREE.PointLight(0xff3fd0, 6, 8); magenta.position.set(-2.5, 1.2, 0); root.add(magenta);
  const cyan = new THREE.PointLight(0x22e6ff, 6, 8); cyan.position.set(2.5, 1.2, 0); root.add(cyan);
  scene.add(new THREE.HemisphereLight(0x8a6bff, 0x10051e, 0.6));

  // ---- coins (PBR gold)
  const coinGeo = new THREE.CylinderGeometry(0.28, 0.28, 0.05, 48).rotateX(Math.PI / 2);
  const coinTex = await loadTex('./assets/coin.png');
  const coinMat = [new THREE.MeshPhysicalMaterial({ color: 0xffc23a, metalness: 1, roughness: 0.25, emissive: 0x7a4a00, emissiveIntensity: 0.6 }), new THREE.MeshPhysicalMaterial({ map: coinTex, color: 0xffffff, metalness: 0.6, roughness: 0.3, emissive: 0x6a3a00, emissiveIntensity: 0.5 }), new THREE.MeshPhysicalMaterial({ map: coinTex, color: 0xffffff, metalness: 0.6, roughness: 0.3, emissive: 0x6a3a00, emissiveIntensity: 0.5 })];
  const coins = new THREE.Group(); scene.add(coins);
  function setCoins(list) { coins.clear(); for (const [x, y, z, r] of list) { const c = new THREE.Mesh(coinGeo, coinMat); c.position.set(x, y, z); c.rotation.y = r; coins.add(c); } }

  // ---- post FX
  const composer = new EffectComposer(renderer); composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.32, 0.45, 0.95); composer.addPass(bloom); composer.addPass(new OutputPass());
  function resize() { const w = canvas.clientWidth, h = canvas.clientHeight; renderer.setSize(w, h, false); composer.setSize(w, h); camera.aspect = w / h; camera.updateProjectionMatrix(); fitBackground(); }
  resize(); window.addEventListener('resize', resize);

  let t = 0, spin = 0;
  const api = {
    THREE, scene, camera, car, root, turntable, trails, tails, heads, tailStreaks, headStreaks, coins, setCoins, bloom,
    async setPlate(name) { scene.background = await plate(name); scene.background.colorSpace = THREE.SRGBColorSpace; fitBackground(); },
    /** Place camera: height h, distance d behind the car, horizon at fraction hy of the screen from the top. */
    chase({ h = 1.75, d = 7.4, hy = 0.42, fov = 44, x = 0, yaw = 0, carX = 0, carYaw = 0 } = {}) {
      camera.fov = fov; camera.updateProjectionMatrix();
      root.position.set(carX, 0, 0); car.rotation.y = carYaw; // model's front faces -z (away from camera)
      camera.position.set(x, h, d); const pitch = Math.atan((0.5 - hy) * 2 * Math.tan((fov * Math.PI) / 360));
      camera.rotation.set(-0 + pitch * 0, 0, 0); camera.rotation.order = 'YXZ'; camera.rotation.y = yaw; camera.rotation.x = -pitch;
    },
    setSpeed(v) { spin = v; },
    frame(dt) { t += dt; wheels.forEach((w) => (w.rotation.x -= spin * dt)); composer.render(dt); },
  };
  return api;
}
