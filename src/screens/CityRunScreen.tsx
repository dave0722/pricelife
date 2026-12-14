import React, { useCallback, useEffect, useRef, useState } from 'react';
import { View, Text, Pressable, StyleSheet, Platform, useWindowDimensions } from 'react-native';
import { actions, go, useStore } from '../store/game';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import * as Haptics from 'expo-haptics';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { KTX2Loader } from '../road/vendor/KTX2Loader.js';
import { createObstacleModels, setObstacleLoader, obstacleWidth } from '../road/gfx/obstacles';
import { newRound, tickRound, hitObstacle, addCoin, givePower, FOOT_POWERS, POWER_S, POWER_LABEL, POWER_COL, OB_SPAN, OB_HL, type Round, type PowerId, type ObKind } from '../runner/cityRunCore';
import { IS_PREVIEW } from '../config/preview';

const LANES = [-2.15, 0, 2.15];
const GOLD = 0xffc84a;
const PURPLE = 0x9a45ff;

function makeRunner(): THREE.Group {
  const g = new THREE.Group();
  const mat = (color: number, roughness = .65, metalness = .05) => new THREE.MeshStandardMaterial({ color, roughness, metalness });
  const hoodie = mat(0x11151d), trim = mat(0x252b38, .48, .2), skin = mat(0x8b563c), pants = mat(0x090b16), shoe = mat(0xe7e9ff, .35), hair = mat(0x17100d);
  const sphere = (name: string, material: THREE.Material, x: number, y: number, z: number, sx: number, sy: number, sz: number) => {
    const m = new THREE.Mesh(new THREE.SphereGeometry(1, 18, 14), material); m.name = name; m.position.set(x,y,z); m.scale.set(sx,sy,sz); m.castShadow = true; g.add(m); return m;
  };
  const limb = (name: string, material: THREE.Material, x: number, y: number, z: number, r: number, len: number) => {
    const m = new THREE.Mesh(new THREE.CapsuleGeometry(r, len, 5, 10), material); m.name=name; m.position.set(x,y,z); m.castShadow=true; g.add(m); return m;
  };
  sphere('torso', hoodie, 0, 1.27, 0, .39, .54, .25);
  sphere('hood', trim, 0, 1.65, -.03, .39, .24, .28);
  sphere('head', skin, 0, 1.98, .01, .23, .28, .22);
  sphere('hair', hair, 0, 2.18, -.025, .25, .14, .24);
  sphere('crown-mark', new THREE.MeshStandardMaterial({color:GOLD, emissive:GOLD, emissiveIntensity:.55}), 0, 1.48, .255, .12, .065, .025);
  const leftArm = limb('left-arm', hoodie, -.43, 1.28, 0, .105, .48);
  const rightArm = limb('right-arm', hoodie, .43, 1.28, 0, .105, .48);
  const leftLeg = limb('left-leg', pants, -.19, .48, 0, .13, .55);
  const rightLeg = limb('right-leg', pants, .19, .48, 0, .13, .55);
  const leftFoot = sphere('left-shoe', shoe, -.19, .12, .08, .17, .10, .30);
  const rightFoot = sphere('right-shoe', shoe, .19, .12, .08, .17, .10, .30);
  leftLeg.userData.pivotY= .72; rightLeg.userData.pivotY=.72;
  leftArm.userData.pivotY=1.5; rightArm.userData.pivotY=1.5;
  leftFoot.userData.foot=true; rightFoot.userData.foot=true;
  g.userData.parts={leftArm,rightArm,leftLeg,rightLeg,leftFoot,rightFoot};
  return g;
}

export type CityHud = { lives: number; coins: number; coinValue: number; meters: number; powers: [PowerId, number][]; notice: { t: string; c: string } | null };
function createCityRunScene(canvas: HTMLCanvasElement, onHud: (h: CityHud) => void, onEvent: (e: 'coin' | 'power' | 'shield' | 'saved' | 'life' | 'over') => void) {
  const renderer = new THREE.WebGLRenderer({canvas, antialias:true, alpha:false, powerPreference:'high-performance'});
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
  renderer.setSize(canvas.clientWidth || window.innerWidth, canvas.clientHeight || window.innerHeight, false);
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap; renderer.shadowMap.autoUpdate = true;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure=1.18;
  const scene = new THREE.Scene(); scene.background = new THREE.Color(0x11172b); scene.fog = new THREE.FogExp2(0x18213a, .009);
  const camera = new THREE.PerspectiveCamera(57, 1, .1, 260); camera.position.set(0,4.15,11.6); camera.lookAt(0,1.35,-8);
  scene.add(new THREE.HemisphereLight(0xc6d8ff,0x292332,2.15));
  const moon = new THREE.DirectionalLight(0xc4d2ff,2.0); moon.position.set(-7,15,7); moon.castShadow=true; moon.shadow.mapSize.set(2048,2048); moon.shadow.camera.left=-22; moon.shadow.camera.right=22; moon.shadow.camera.top=24; moon.shadow.camera.bottom=-18; moon.shadow.bias=-0.00018; moon.shadow.normalBias=0.025; scene.add(moon);
  const goldLight = new THREE.PointLight(0xffb52e,28,32,2); goldLight.position.set(0,5,-12); scene.add(goldLight);
  const purpleLight = new THREE.PointLight(0x8d43ff,22,34,2); purpleLight.position.set(5,4,-23); scene.add(purpleLight);
  const cyanLight = new THREE.PointLight(0x32c9ff,15,26,2); cyanLight.position.set(-6,3,-33); scene.add(cyanLight);
  const mat=(color:number, rough=.8, metal=.05, emissive=0)=>new THREE.MeshStandardMaterial({color,roughness:rough,metalness:metal,emissive,emissiveIntensity:emissive?0.7:0});
  // Generate seamless high-frequency asphalt maps at runtime: aggregate grain, fine cracks and damp patches.
  const makeAsphaltMaps=()=>{
    const c=document.createElement('canvas'); c.width=512; c.height=512; const ctx=c.getContext('2d')!;
    ctx.fillStyle='#202630';ctx.fillRect(0,0,512,512);
    for(let i=0;i<26000;i++){const x=Math.random()*512,y=Math.random()*512,r=Math.random()*1.45;const v=24+Math.floor(Math.random()*42);ctx.fillStyle=`rgba(${v},${v+3},${v+8},${Math.random()*.22})`;ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);ctx.fill();}
    for(let i=0;i<45;i++){const x=Math.random()*512,y=Math.random()*512;ctx.strokeStyle=`rgba(5,9,15,${Math.random()*.18})`;ctx.lineWidth=.5+Math.random()*1.2;ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(x+(Math.random()-.5)*55,y+Math.random()*18);ctx.stroke();}
    const color=new THREE.CanvasTexture(c);color.wrapS=color.wrapT=THREE.RepeatWrapping;color.repeat.set(2,34);color.colorSpace=THREE.SRGBColorSpace;color.anisotropy=renderer.capabilities.getMaxAnisotropy();
    const n=document.createElement('canvas');n.width=256;n.height=256;const nx=n.getContext('2d')!;const id=nx.createImageData(256,256);for(let i=0;i<id.data.length;i+=4){const v=118+Math.random()*20;id.data[i]=v;id.data[i+1]=v;id.data[i+2]=255;id.data[i+3]=255;}nx.putImageData(id,0,0);const normal=new THREE.CanvasTexture(n);normal.wrapS=normal.wrapT=THREE.RepeatWrapping;normal.repeat.set(2,34);normal.anisotropy=renderer.capabilities.getMaxAnisotropy();return {color,normal};
  };
  const roadMaps=makeAsphaltMaps();
  const asphalt=new THREE.MeshStandardMaterial({color:0x777f8c,map:roadMaps.color,normalMap:roadMaps.normal,normalScale:new THREE.Vector2(.42,.42),roughness:.28,metalness:.24});
  const concrete=mat(0x4b515d,.85), dark=mat(0x101722,.8), glass=new THREE.MeshPhysicalMaterial({color:0x172c49,roughness:.18,metalness:.48,clearcoat:.8,clearcoatRoughness:.12}), goldMat=new THREE.MeshPhysicalMaterial({color:GOLD,roughness:.2,metalness:.72,emissive:0x9c5b08,emissiveIntensity:.7,clearcoat:1}), purple=mat(0x9b45ff,.3,.2,0x6318c4), cyan=mat(0x27caff,.3,.2,0x087ca5), whiteLine=mat(0xc5cbd0,.65,0,0x242b33), windowOn=new THREE.MeshBasicMaterial({color:0xffd58a}), windowOff=mat(0x172a42,.25,.4), red=mat(0xff4d42,.3,.1,0xb51d17);
  // Broad wet asphalt boulevard, sidewalks and curb edges.
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(100,230), mat(0x111722,.38,.25)); floor.rotation.x=-Math.PI/2; floor.position.set(0,-.2,-55); floor.receiveShadow=true; scene.add(floor);
  const track = new THREE.Mesh(new THREE.PlaneGeometry(10.4,220),asphalt); track.rotation.x=-Math.PI/2; track.position.set(0,-.075,-53); track.receiveShadow=true; scene.add(track);
  for(const side of [-1,1]){const walk=new THREE.Mesh(new THREE.BoxGeometry(3.0,.22,220),concrete);walk.position.set(side*6.65,-.04,-53);walk.receiveShadow=true;scene.add(walk);const curb=new THREE.Mesh(new THREE.BoxGeometry(.22,.34,220),mat(0x777d87));curb.position.set(side*5.15,.03,-53);scene.add(curb);}
  const laneMarks:THREE.Mesh[]=[];
  for(let z=8;z>-180;z-=8){for(const x of [-1.72,1.72]){const m=new THREE.Mesh(new THREE.BoxGeometry(.12,.018,3.2),whiteLine);m.position.set(x,-.055,z);scene.add(m);laneMarks.push(m);}}
  // Sidewalk slabs and puddle-like reflective patches add depth to the street.
  for(let z=5;z>-180;z-=6){for(const side of [-1,1]){const slab=new THREE.Mesh(new THREE.BoxGeometry(2.7,.025,5.8),mat(0x59616d,.25,.25));slab.position.set(side*6.65,.085,z);scene.add(slab);}}
  // Irregular shallow puddles catch neon and headlight reflections across the asphalt.
  const puddleMat=new THREE.MeshPhysicalMaterial({color:0x536276,roughness:.12,metalness:.58,transparent:true,opacity:.36,clearcoat:1,clearcoatRoughness:.04});
  for(let i=0;i<42;i++){const w=.35+Math.random()*1.25,h=.5+Math.random()*2.6;const puddle=new THREE.Mesh(new THREE.CircleGeometry(1,28),puddleMat);puddle.rotation.x=-Math.PI/2;puddle.scale.set(w,h,1);puddle.position.set((Math.random()-.5)*8.7,-.052,-Math.random()*170);scene.add(puddle);}
  const world = new THREE.Group(); scene.add(world);
  // The authored HD city plate supplies a rich, coherent skyline behind the realtime 3D street.
  // The foreground road, traffic, runner and obstacles remain fully 3D and interactive.
  const skylineTexture = new THREE.TextureLoader().load('/road/plates-hd/road-city.webp');
  skylineTexture.colorSpace = THREE.SRGBColorSpace;
  const skyline = new THREE.Mesh(
    new THREE.PlaneGeometry(86, 145),
    new THREE.MeshBasicMaterial({ map: skylineTexture, color: 0xffffff, transparent: false, fog: false })
  );
  skyline.position.set(0, 45, -188);
  skyline.renderOrder = -2;
  scene.add(skyline);
  const makeBrandTexture = (label: string, accent: string) => {
    const c = document.createElement('canvas'); c.width = 1024; c.height = 256;
    const ctx = c.getContext('2d')!;
    const grad = ctx.createLinearGradient(0,0,1024,256);
    grad.addColorStop(0,'#090d20'); grad.addColorStop(.55,'#17102f'); grad.addColorStop(1,'#080d1d');
    ctx.fillStyle=grad; ctx.fillRect(0,0,1024,256);
    ctx.strokeStyle=accent; ctx.lineWidth=12; ctx.strokeRect(12,12,1000,232);
    ctx.shadowColor=accent; ctx.shadowBlur=28; ctx.fillStyle='#ffd45b';
    ctx.font='bold 126px Arial'; ctx.fillText('♛',54,171);
    ctx.shadowColor=accent; ctx.shadowBlur=24; ctx.fillStyle='#ffffff';
    ctx.font='bold 112px Arial'; ctx.fillText(label,218,166);
    const tex=new THREE.CanvasTexture(c); tex.colorSpace=THREE.SRGBColorSpace; tex.anisotropy=renderer.capabilities.getMaxAnisotropy();
    return tex;
  };
  const priceSign = makeBrandTexture('PriceLife', '#b34cff');
  const runnerBrand = makeBrandTexture('PriceLife', '#b34cff');
  const cyanSign = makeBrandTexture('PRICE LIFE', '#25cfff');
  // Tall city blocks with lit window grids and rooftop silhouettes.
  for(let side of [-1,1]) for(let i=0;i<11;i++){
    const z=-8-i*16, x=side*(10.2+Math.random()*2.2), w=4.5+Math.random()*3.5, h=10+Math.random()*17, d=8+Math.random()*5;
    const building=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),glass);building.position.set(x,h/2-.1,z);building.castShadow=true;world.add(building);
    const facade=new THREE.Mesh(new THREE.BoxGeometry(w+.08,h+.08,.12),mat(0x29364b,.45,.35));facade.position.set(x,h/2,z+d/2+.07);world.add(facade);
    for(let yy=1.2;yy<h-1;yy+=1.65)for(let xx=-w/2+.55;xx<w/2-.3;xx+=.9){const lit=Math.random()>.43;const win=new THREE.Mesh(new THREE.BoxGeometry(.48,.78,.035),lit?windowOn:windowOff);win.position.set(x+xx,yy,z+d/2+.16);world.add(win);}
    const roof=new THREE.Mesh(new THREE.BoxGeometry(w*.42,1.3,d*.42),dark);roof.position.set(x,h+.6,z);world.add(roof);
  }
  // Storefronts, PriceLife neon signboards, street lamps, palms, parked cars and overhead bridges.
  for(let side of [-1,1])for(let z=-5;z>-150;z-=24){
    const shop=new THREE.Mesh(new THREE.BoxGeometry(3.7,4.4,7.2),mat(0x202a39,.55,.25));shop.position.set(side*8.25,2.1,z);world.add(shop);
    const awning=new THREE.Mesh(new THREE.BoxGeometry(3.9,.28,7.4),side===1?purple:cyan);awning.position.set(side*8.25,4.25,z);world.add(awning);
    const sign=new THREE.Mesh(new THREE.BoxGeometry(.12,1.1,4.5),side===1?purple:cyan);sign.position.set(side*6.35,3.25,z);world.add(sign);
    const signFace=new THREE.Mesh(new THREE.BoxGeometry(.08,.78,3.9),new THREE.MeshBasicMaterial({color:0x100d25}));signFace.position.set(side*6.29,3.25,z);world.add(signFace);
    if (Math.abs(z % 48) < 1) {
      const brand = new THREE.Mesh(new THREE.PlaneGeometry(3.5,.88), new THREE.MeshBasicMaterial({map:side===1?priceSign:cyanSign, transparent:false, toneMapped:false}));
      brand.position.set(side*6.18,3.25,z+.15); brand.rotation.y=side===1?Math.PI/2:-Math.PI/2; world.add(brand);
    }
    const signGlow=new THREE.Mesh(new THREE.BoxGeometry(.035,.06,3.55),side===1?purple:cyan);signGlow.position.set(side*6.23,3.64,z);world.add(signGlow);
    const shopGlass=new THREE.Mesh(new THREE.BoxGeometry(.045,2.55,6.4),new THREE.MeshPhysicalMaterial({color:0x263b52,roughness:.12,metalness:.45,transparent:true,opacity:.52,clearcoat:1}));shopGlass.position.set(side*6.36,1.9,z);world.add(shopGlass);
    const pole=new THREE.Mesh(new THREE.CylinderGeometry(.055,.08,5.6,8),mat(0x252c37,.45,.7));pole.position.set(side*5.85,2.8,z-6);world.add(pole);
    const lamp=new THREE.Mesh(new THREE.BoxGeometry(.8,.12,.32),windowOn);lamp.position.set(side*5.55,5.45,z-6);world.add(lamp);
    const glow=new THREE.PointLight(0xffd28a,8,9,2);glow.position.set(side*5.55,5.1,z-6);world.add(glow);
    const trunk=new THREE.Mesh(new THREE.CylinderGeometry(.16,.23,2.8,8),mat(0x49372b));trunk.position.set(side*8.8,1.3,z-9);world.add(trunk);
    for(let j=0;j<5;j++){const frond=new THREE.Mesh(new THREE.ConeGeometry(.22,2.2,5),mat(0x185a4a));frond.position.set(side*8.8+Math.cos(j*1.25)*.8,3.1,z-9+Math.sin(j*1.25)*.8);frond.rotation.z=Math.cos(j*1.25)*.8;frond.rotation.x=Math.sin(j*1.25)*.8;world.add(frond);}
    if(Math.random()>.45){const car=new THREE.Mesh(new THREE.BoxGeometry(1.8,.9,3.5),mat(Math.random()>.5?0x252b39:0x6b2736,.35,.55));car.position.set(side*4.15,.48,z-12);world.add(car);const roofCar=new THREE.Mesh(new THREE.BoxGeometry(1.45,.55,1.7),glass);roofCar.position.set(side*4.15,1.12,z-12);world.add(roofCar);}
    const planter = new THREE.Mesh(new THREE.BoxGeometry(1.05,.62,1.15),mat(0x454b56,.82,.08)); planter.position.set(side*7.0,.34,z-3); world.add(planter);
    for(let n=0;n<4;n++){const leaf=new THREE.Mesh(new THREE.SphereGeometry(.34,8,7),mat(0x23634a,.9));leaf.scale.set(.8,1.5,.8);leaf.position.set(side*7.0+(Math.random()-.5)*.45,.82+Math.random()*.35,z-3+(Math.random()-.5)*.45);world.add(leaf);}
    for(let n=0;n<3;n++){const bollard=new THREE.Mesh(new THREE.CylinderGeometry(.09,.12,.72,10),mat(0x68717e,.35,.65));bollard.position.set(side*(5.25+n*.42),.36,z-2.4);world.add(bollard);}
  }
  let disposed = false;
  // Detailed parked vehicles use the project's authored GLB assets rather than box stand-ins.
  const trafficLoader=new GLTFLoader();
  Promise.all(['/road/world/parked-family-sedan.glb','/road/world/parked-suv.glb'].map(url=>trafficLoader.loadAsync(url).catch(()=>null))).then(models=>{
    if(disposed)return;
    for(let i=0;i<18;i++){const asset=models[i%models.length];if(!asset)continue;const car=asset.scene.clone(true);car.traverse((o:any)=>{if(o.isMesh){o.castShadow=true;o.receiveShadow=true;}});car.scale.setScalar(.95+Math.random()*.18);car.position.set((i%2?1:-1)*(4.05+Math.random()*.35),0,-9-i*8.2);car.rotation.y=i%2?Math.PI:0;world.add(car);}
  });
  for(let z=-18;z>-160;z-=42){const bridge=new THREE.Mesh(new THREE.BoxGeometry(13,.42,1.1),mat(0x3b4657,.55,.55));bridge.position.set(0,6.6,z);bridge.castShadow=true;world.add(bridge);const rail=new THREE.Mesh(new THREE.BoxGeometry(13,.16,.16),cyan);rail.position.set(0,6.95,z);world.add(rail);for(let x=-5.5;x<=5.5;x+=1.1){const support=new THREE.Mesh(new THREE.BoxGeometry(.1,1.8,.1),concrete);support.position.set(x,5.75,z);world.add(support);}}
  // A distant skyline closes the boulevard perspective.
  for(let i=0;i<24;i++){const h=5+Math.random()*20;const b=new THREE.Mesh(new THREE.BoxGeometry(2+Math.random()*2,h,2),dark);b.position.set((Math.random()-.5)*65,h/2,-100-Math.random()*65);world.add(b);}
  let runner: THREE.Object3D = makeRunner(); runner.position.set(0,0,3.6); scene.add(runner);
  let runnerMixer: THREE.AnimationMixer | null = null;
  let runnerModelReady = false;
  // Use the project's licensed CC0 skinned character and animation pack; keep the procedural runner as a safe fallback.
  const modelLoader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder); // the runner GLBs are meshopt-compressed (without this the fallback runner always showed)
  Promise.all([modelLoader.loadAsync('/road/models/runner/body.gltf'), modelLoader.loadAsync('/road/models/runner/hair.gltf'), modelLoader.loadAsync('/road/models/runner/anims.glb')])
    .then(([body, hair, anims]) => {
      if (disposed) return;
      const model = SkeletonUtils.clone(body.scene) as THREE.Object3D;
      model.traverse((o: any) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; o.frustumCulled = false; } });
      const boneMap: Record<string, THREE.Bone> = {}; let hairHost: THREE.Object3D | null = null;
      model.traverse((o: any) => { if (o.isBone) boneMap[o.name] = o; if (!hairHost && o.isMesh) hairHost = o.parent; });
      hair.scene.traverse((o: any) => {
        if (!o.isSkinnedMesh || !hairHost) return;
        const source = o as THREE.SkinnedMesh;
        const fitted = new THREE.SkinnedMesh(source.geometry, (source.material as THREE.Material).clone());
        fitted.frustumCulled = false; fitted.castShadow = true; fitted.receiveShadow = true;
        source.updateMatrix(); fitted.matrix.copy(source.matrix); fitted.matrix.decompose(fitted.position, fitted.quaternion, fitted.scale);
        hairHost!.add(fitted);
        fitted.bind(new THREE.Skeleton(source.skeleton.bones.map(b => boneMap[b.name] ?? b), source.skeleton.boneInverses.map(m => m.clone())), source.bindMatrix.clone());
      });
      const bounds = new THREE.Box3().setFromObject(model);
      const height = Math.max(0.01, bounds.max.y - bounds.min.y);
      model.scale.setScalar(2.05 / height);
      model.position.y = -bounds.min.y * model.scale.y;
      model.rotation.y = Math.PI;
      const backMark = new THREE.Mesh(
        new THREE.PlaneGeometry(.58,.15),
        new THREE.MeshBasicMaterial({map:runnerBrand, transparent:true, toneMapped:false, depthWrite:false})
      );
      backMark.position.set(0,1.23,.145);
      backMark.rotation.y=Math.PI;
      model.add(backMark);
      model.position.z = 3.6;
      const clip = anims.animations.find(c => /sprint|jog|run/i.test(c.name)) || anims.animations[0];
      if (clip) { runnerMixer = new THREE.AnimationMixer(model); runnerMixer.clipAction(clip).reset().play(); }
      scene.remove(runner);
      runner = model;
      scene.add(runner);
      runnerModelReady = true;
    })
    .catch(error => console.warn('City Run character asset unavailable; using fallback runner.', error));
  const shadow=new THREE.Mesh(new THREE.CircleGeometry(.7,24),new THREE.MeshBasicMaterial({color:0x05030c,transparent:true,opacity:.55}));shadow.rotation.x=-Math.PI/2;shadow.position.set(0,-.045,3.6);scene.add(shadow);
  // ---------------------------------------------------------------- Road to Riches runner gameplay (rr-runner / rr-gfx)
  // RR's own obstacles (real CC0 tevy models fitted to RR's colliders, src/road/gfx/obstacles.ts), RR's row / coin / power-up
  // spawner and RR's swept 3D collision, played on City Run's night boulevard. Lanes stay City Run's (LANES).
  const ktx2 = new KTX2Loader().setTranscoderPath('/road/libs/').detectSupport(renderer);
  const gltfKtx = new GLTFLoader().setKTX2Loader(ktx2 as any).setMeshoptDecoder(MeshoptDecoder);
  setObstacleLoader((u) => gltfKtx.loadAsync(u), '/road/');
  const obModels = createObstacleModels('/road/');
  const LANE_W = LANES[2] - LANES[1];
  const glowTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d')!; const gr = x.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.35, 'rgba(255,255,255,0.45)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = gr; x.fillRect(0, 0, 64, 64); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; })();
  // crown coin (City Run look): gold ring + a crown inside it + additive glow (no per-coin point lights: they forced shader recompiles)
  const coinGeo = new THREE.TorusGeometry(.34, .105, 10, 22);
  const crownShape = new THREE.Shape(); crownShape.moveTo(-.2, -.13); crownShape.lineTo(.2, -.13); crownShape.lineTo(.25, .12); crownShape.lineTo(.11, .01); crownShape.lineTo(0, .18); crownShape.lineTo(-.11, .01); crownShape.lineTo(-.25, .12); crownShape.closePath();
  const crownGeo = new THREE.ShapeGeometry(crownShape);
  const crownMat = new THREE.MeshBasicMaterial({ color: 0xfff0a6, side: THREE.DoubleSide, toneMapped: false });
  const coinGlow = new THREE.SpriteMaterial({ map: glowTex, color: 0xffb800, transparent: true, opacity: .55, blending: THREE.AdditiveBlending, depthWrite: false });
  // RR power-up models (rrRunner.tsx powerGeos, t1080u stage 8)
  const ext = (sh: THREE.Shape, depth: number) => { const gg = new THREE.ExtrudeGeometry(sh, { depth, bevelEnabled: true, bevelThickness: .03, bevelSize: .03, bevelSegments: 2, curveSegments: 10 }); gg.center(); return gg; };
  const heart = new THREE.Shape(); heart.moveTo(0, -.38); heart.bezierCurveTo(-.08, -.28, -.42, -.08, -.42, .12); heart.bezierCurveTo(-.42, .34, -.16, .42, 0, .24); heart.bezierCurveTo(.16, .42, .42, .34, .42, .12); heart.bezierCurveTo(.42, -.08, .08, -.28, 0, -.38);
  const bolt = new THREE.Shape(); [[.1, .45], [-.22, 0], [-.02, 0], [-.12, -.45], [.22, .06], [.02, .06], [.1, .45]].forEach(([x, y], i) => (i ? bolt.lineTo(x, y) : bolt.moveTo(x, y)));
  const shieldS = new THREE.Shape(); shieldS.moveTo(0, .42); shieldS.quadraticCurveTo(.22, .36, .36, .38); shieldS.quadraticCurveTo(.36, -.12, 0, -.42); shieldS.quadraticCurveTo(-.36, -.12, -.36, .38); shieldS.quadraticCurveTo(-.22, .36, 0, .42);
  const pg = { heart: ext(heart, .16), bolt: ext(bolt, .14), shield: ext(shieldS, .12), magnet: new THREE.TorusGeometry(.28, .1, 12, 24, Math.PI), tip: new THREE.BoxGeometry(.21, .16, .21), coin: new THREE.CylinderGeometry(.3, .3, .07, 28).rotateX(Math.PI / 2), ball: new THREE.SphereGeometry(.12, 16, 12) };
  const pw = Object.fromEntries(FOOT_POWERS.map((p) => [p, new THREE.MeshStandardMaterial({ color: POWER_COL[p], emissive: POWER_COL[p], emissiveIntensity: .45, roughness: .35, metalness: .35 })])) as Record<PowerId, THREE.MeshStandardMaterial>;
  const powGlow = Object.fromEntries(FOOT_POWERS.map((p) => [p, new THREE.SpriteMaterial({ map: glowTex, color: POWER_COL[p], transparent: true, opacity: .7, blending: THREE.AdditiveBlending, depthWrite: false })])) as Record<PowerId, THREE.SpriteMaterial>;
  const silver = new THREE.MeshStandardMaterial({ color: '#d9dde6', roughness: .25, metalness: .9 });
  // procedural stand-ins with RR's collider sizes, used only until the GLB obstacle models have loaded
  const fbOrange = mat(0xff7a1a, .5, .1, 0x5a2000), fbWhite = mat(0xf4f4f8, .5), fbConcrete = mat(0x9a9ea6, .8), fbCar = mat(0x2b3550, .35, .55);
  type Item = { kind: 'coin' | 'power' | 'obstacle'; ob?: ObKind; power?: PowerId; d: number; lane: number; x: number; y: number; h0: number; h1: number; hl: number; hw: number; obj: THREE.Object3D; alive: boolean; pop: number };
  const build = (kind: Item['kind'], ob?: ObKind, power?: PowerId): THREE.Object3D => {
    const grp = new THREE.Group();
    if (kind === 'obstacle' && ob) {
      const o = obModels.build(ob, LANE_W); if (o) { grp.add(o); grp.userData.k = 'gfx:' + ob; return grp; }
      const w = obstacleWidth(ob, LANE_W); const [h0, h1] = OB_SPAN[ob]; const M = (g: THREE.BufferGeometry, m: THREE.Material, y: number) => { const o2 = new THREE.Mesh(g, m); o2.position.y = y; grp.add(o2); };
      if (ob === 'jump') { M(new THREE.BoxGeometry(w, .32, .3), fbOrange, .55); M(new THREE.BoxGeometry(w, .12, .32), fbWhite, .55); }
      else if (ob === 'slide') { M(new THREE.BoxGeometry(w, .42, .22), fbOrange, h0 + .21); for (const s of [-1, 1]) { const post = new THREE.Mesh(new THREE.BoxGeometry(.16, h1, .16), fbConcrete); post.position.set(s * (w / 2 - .08), h1 / 2, 0); grp.add(post); } }
      else if (ob === 'car') { M(new THREE.BoxGeometry(1.9, .9, 4.3), fbCar, .55); }
      else M(new THREE.BoxGeometry(w, h1, 1.0), fbConcrete, h1 / 2);
      grp.userData.k = 'fb:' + ob; return grp;
    }
    if (kind === 'coin') { const spin = new THREE.Group(); spin.name = 'spin'; const ring = new THREE.Mesh(coinGeo, goldMat); ring.castShadow = true; const crown = new THREE.Mesh(crownGeo, crownMat); crown.position.z = .02; spin.add(ring, crown); grp.add(spin); const s = new THREE.Sprite(coinGlow); s.scale.setScalar(1.5); grp.add(s); grp.userData.k = 'coin'; return grp; }
    if (kind === 'power' && power) { const mdl = new THREE.Group(); mdl.name = 'spin3d'; const add3 = (g: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0, rz = 0) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.rotation.z = rz; mdl.add(o); return o; }; const m = pw[power];
      if (power === 'magnet') { add3(pg.magnet, m, 0, -.05, 0, Math.PI); for (const x of [-.28, .28]) add3(pg.tip, silver, x, .1, 0); }
      else if (power === 'shield') { add3(pg.shield, m); const e = add3(pg.ball, silver, 0, .04, .1); e.scale.set(1, 1, .4); }
      else if (power === 'mult') { for (const [x, y, z] of [[-.12, -.12, -.05], [.12, .1, .05]]) add3(pg.coin, goldMat, x, y, z); }
      else if (power === 'speed') add3(pg.bolt, m);
      else add3(pg.heart, m);
      mdl.scale.setScalar(1.15); grp.add(mdl); const s = new THREE.Sprite(powGlow[power]); s.scale.setScalar(1.7); grp.add(s); grp.userData.k = 'pw:' + power; return grp; }
    return grp;
  };
  const items: Item[] = []; const pool: Record<string, THREE.Object3D[]> = {};
  const rnd = Math.random;
  let R: Round = newRound();
  let lane = 1, x = 0, y = 0, yp = 0, vy = 0, slideT = 0, speed = 17, D = 0, Dp = 0, nextOb = 55, nextCoin = 30, nextPow = 220, invuln = 0, notice: { t: string; c: string; left: number } | null = null, hudT = 0;
  let dead = false, last = performance.now(), raf = 0, hitFlash = 0, cameraShake = 0;
  const RUN_Z = 3.6, PLAYER_HW = .34, PLAYER_H = 1.8, G = 27, JUMP_V = 9.6, SLIDE_S = .8, ROW_DENSITY_K = .65, GAP_T = 1.95;
  const add = (kind: Item['kind'], d: number, ln: number, ex: { ob?: ObKind; power?: PowerId; y?: number } = {}): Item => {
    const fresh = build(kind, ex.ob, ex.power); const k = fresh.userData.k as string; const reuse = pool[k]?.pop(); const obj = reuse ?? fresh; obj.visible = true; obj.scale.setScalar(1); world.parent!.add(obj);
    let iy = 0, h0 = 0, h1 = 0, hl = .4, hw = .5; const ob = ex.ob;
    if (kind === 'obstacle' && ob) { [h0, h1] = OB_SPAN[ob]; hw = obstacleWidth(ob, LANE_W) / 2; hl = OB_HL[ob]; }
    else if (kind === 'coin') { iy = ex.y ?? .9; h0 = iy - .45; h1 = iy + .45; hw = .45; hl = .45; }
    else { iy = 1.1; h0 = .5; h1 = 1.7; hw = .55; hl = .45; }
    const L: Item = { kind, ob, power: ex.power, d, lane: ln, x: LANES[ln], y: iy, h0, h1, hl, hw, obj, alive: true, pop: 0 }; items.push(L); return L;
  };
  const release = (L: Item) => { L.alive = false; L.obj.parent?.remove(L.obj); const k = L.obj.userData.k as string; if (k && !k.startsWith('fb:')) (pool[k] ??= []).push(L.obj); };
  const busy = (d: number, ln: number | null, gap: number) => items.some((l) => l.alive && Math.abs(l.d - d) < gap && (ln == null || l.lane === ln || (l.kind === 'obstacle' && l.ob !== 'block' && l.ob !== 'car')));
  const shuf = <T,>(a: T[]) => a.map((v) => [rnd(), v] as [number, T]).sort((p, q) => p[0] - q[0]).map((p) => p[1]);
  const LN = [0, 1, 2];
  const pushHud = () => onHud({ lives: R.lives, coins: R.coins, coinValue: R.coinValue, meters: Math.floor(D), powers: Object.entries(R.powers).filter(([p]) => POWER_S[p as PowerId] > 0 || p === 'shield' || p === 'second') as [PowerId, number][], notice: notice ? { t: notice.t, c: notice.c } : null });
  const resize=()=>{const w=canvas.clientWidth||window.innerWidth,h=canvas.clientHeight||window.innerHeight;renderer.setSize(w,h,false);camera.aspect=w/h;camera.updateProjectionMatrix();};
  const resizeObs = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(resize) : null;
  resizeObs?.observe(canvas);
  window.addEventListener('resize', resize);
  const setTint = (on: boolean) => runner.traverse((o: any) => { if (o.isMesh && o.material instanceof THREE.MeshStandardMaterial) { o.material.emissive.setHex(on ? 0x8b092c : 0x000000); o.material.emissiveIntensity = on ? .8 : 0; } });
  const animate=(now:number)=>{
    raf=requestAnimationFrame(animate);const dt=Math.min((now-last)/1000,.04);last=now;if(dead){renderer.render(scene,camera);return;}
    tickRound(R, dt);
    speed = Math.min(27, 17 + D * .0025) * (R.powers.speed != null ? 1.15 : 1);
    Dp = D; D += speed * dt;
    // ---- player: lane steering, RR jump arc (9.6 m/s up, 27 m/s^2) and slide (0.8 s; down in the air = fast drop)
    x += (LANES[lane] - x) * (1 - Math.exp(-dt * 14)); yp = y;
    if (y > 0 || vy > 0) { y += vy * dt; vy -= G * dt; if (y <= 0) { y = 0; vy = 0; } }
    slideT = Math.max(0, slideT - dt);
    // ---- spawns (RR foot rules): rows always leave a lane open, coin formations, power-ups
    if (R.state === 'run') {
      const far = D + Math.min(150, Math.max(90, speed * 5.5));
      if (far > nextOb) { const r = rnd(); const free = !busy(far, null, 7);
        const ob: ObKind = r < .34 ? 'jump' : r < .6 ? 'slide' : 'block';
        if (ob === 'block') { const two = rnd() < Math.min(.65, .45 + R.active / 600); const lanes = shuf(LN).slice(0, two ? 2 : 1); if (free) lanes.forEach((l) => add('obstacle', far, l, { ob: rnd() < .35 ? 'car' : 'block' })); }
        else if (free) { const full = rnd() < .4; const w = full ? 3 : Math.min(3, 2 + Math.floor(rnd() * 3)); const s0 = full ? 0 : Math.floor(rnd() * (3 - w + 1)); LN.slice(s0, s0 + w).forEach((l) => add('obstacle', far, l, { ob })); }
        nextOb = !free ? far + 4 : far + ROW_DENSITY_K * Math.max(GAP_T * .75, GAP_T * 1.5 - R.active * .0025) * speed * (.8 + rnd() * .6); }
      if (far > nextCoin) { const l = LN[Math.floor(rnd() * 3)]; const fr = rnd(); const form = fr < .55 ? 'line' : fr < .8 ? 'zig' : 'arc'; const l2 = l === 0 ? 1 : l === 2 ? 1 : (rnd() < .5 ? 0 : 2);
        for (let i = 0; i < 6; i++) { const d = far + i * .32 * speed; const lc = form === 'zig' && i >= 3 ? l2 : l;
          const hit = items.find((it) => it.alive && it.kind === 'obstacle' && Math.abs(it.d - d) < (it.ob === 'car' ? 3 : 1.6) && (it.ob === 'jump' || it.ob === 'slide' || it.lane === lc));
          if (!hit) add('coin', d, lc, form === 'arc' ? { y: .9 + 1.25 * Math.sin((Math.PI * i) / 5) } : {}); else if (hit.ob === 'jump') add('coin', d, lc, { y: 1.9 }); }
        nextCoin = far + (3.85 + rnd() * 2.2) * speed; }
      if (far > nextPow) { const l = LN[Math.floor(rnd() * 3)];
        if (!busy(far, l, 8) && !busy(far, null, 4)) { add('power', far, l, { power: FOOT_POWERS[Math.floor(rnd() * FOOT_POWERS.length)] }); nextPow = far + (30 + rnd() * 18) * speed; } else nextPow = far + .25 * speed; }
    }
    // ---- place items + pickups / hits (swept along the road, real lane x, jump height)
    const tt = now / 1000; const magnet = R.powers.magnet != null;
    if (notice) { notice.left -= dt; if (notice.left <= 0) notice = null; }
    invuln = Math.max(0, invuln - dt);
    for (const L of items) { if (!L.alive) continue; const a = L.d - D;
      if (L.pop > 0) { L.pop -= dt; L.y += dt * 4; L.obj.scale.setScalar(1 + (.25 - Math.max(0, L.pop)) * 3); if (L.pop <= 0) { release(L); continue; } }
      if (L.kind === 'coin' && magnet && a < Math.max(14, speed * 1.7) && a > -1 && L.pop <= 0) L.x += (x - L.x) * Math.min(1, dt * 8);
      const bob = L.kind === 'power' ? Math.sin(tt * 2.6) * .1 : 0;
      L.obj.position.set(L.x, L.y + bob, RUN_Z - a);
      if (L.kind === 'coin') { const s = L.obj.getObjectByName('spin'); if (s) s.rotation.y = tt * 3.2 + L.d; }
      if (L.kind === 'power') { const s3 = L.obj.getObjectByName('spin3d'); if (s3) s3.rotation.y = Math.sin(tt * 1.6 + L.d) * .75; }
      if (L.pop > 0) continue;
      if (a < -(L.hl + 1.2) && L.d + L.hl + 3 < Dp) { release(L); continue; }
      const reach = L.hl + .3; if (L.d + reach < Dp || L.d - reach > D) continue;
      if (Math.abs(x - L.x) > L.hw + PLAYER_HW) continue;
      const yc = L.ob === 'jump' ? Math.max(yp, y) : y; const bot = yc, top = yc + (slideT > 0 ? 1.0 : PLAYER_H);
      if (!(bot < L.h1 && top > L.h0)) continue;
      if (L.kind === 'obstacle') { if (invuln > 0) { release(L); continue; }
        release(L); const res = hitObstacle(R); invuln = 1.0; hitFlash = .34; cameraShake = .28; setTint(true);
        notice = res === 'shield' ? { t: 'SHIELD SAVED YOU', c: POWER_COL.shield, left: 1.1 } : res === 'saved' ? { t: 'SECOND CHANCE!', c: POWER_COL.second, left: 1.2 } : { t: 'HIT!', c: '#ff4d6a', left: .8 };
        onEvent(res); if (res === 'over') { dead = true; pushHud(); renderer.render(scene, camera); return; } continue; }
      if (L.kind === 'coin') { addCoin(R, 1); L.pop = .25; onEvent('coin'); continue; }
      if (L.kind === 'power' && L.power) { givePower(R, L.power); L.pop = .25; notice = { t: POWER_LABEL[L.power], c: POWER_COL[L.power], left: .9 }; onEvent('power'); continue; }
    }
    if (items.length > 160) { const keep = items.filter((l) => l.alive); items.length = 0; items.push(...keep); }
    // ---- runner pose
    const p=runner.position; p.x=x; p.y=y;
    if (runnerMixer) runnerMixer.update(dt);
    if (!runnerModelReady) {
      const swing=Math.sin(now*.014);
      const parts=(runner as THREE.Group).userData.parts;
      parts.leftLeg.rotation.x=swing*.72;parts.rightLeg.rotation.x=-swing*.72;
      parts.leftArm.rotation.x=-swing*.55;parts.rightArm.rotation.x=swing*.55;
    }
    runner.scale.y=slideT>0?.62:1;runner.rotation.z=THREE.MathUtils.damp(runner.rotation.z,(LANES[lane]-x)*-.08,8,dt);
    shadow.position.x=x;shadow.material.opacity=y>.05?.22:.55;
    hitFlash=Math.max(0,hitFlash-dt);cameraShake=Math.max(0,cameraShake-dt);
    if(hitFlash===0 && invuln < .66) setTint(false); else if (invuln > 0) runner.visible = Math.floor(tt * 14) % 2 === 0 || invuln < .1; if (invuln === 0) runner.visible = true;
    world.position.z=(D%11);
    camera.position.x=THREE.MathUtils.damp(camera.position.x,x*.18,2,dt)+(cameraShake>0?(Math.random()-.5)*cameraShake*.8:0);camera.position.y=4.15+(cameraShake>0?(Math.random()-.5)*cameraShake*.45:0);camera.lookAt(x*.12,1.25,-8.5);
    hudT -= dt; if (hudT <= 0) { hudT = .12; pushHud(); }
    renderer.render(scene,camera);
  };
  raf=requestAnimationFrame(animate);
  const api = {
    setLane:(n:number)=>{lane=Math.max(0,Math.min(2,n));},
    jump:()=>{ if (dead) return; if (y <= 0 && vy <= 0) { vy = JUMP_V; y = .001; slideT = 0; } },
    slide:()=>{ if (dead) return; slideT = SLIDE_S; if (y > 0) vy = Math.min(vy, -15); },
    reset:()=>{ for (const L of items) if (L.alive) release(L); items.length = 0; R = newRound(); D = 0; Dp = 0; speed = 17; nextOb = 55; nextCoin = 30; nextPow = 220; x = 0; y = 0; yp = 0; vy = 0; slideT = 0; lane = 1; invuln = 0; notice = null; hitFlash = 0; cameraShake = 0; setTint(false); runner.visible = true; runner.position.set(0,0,RUN_Z); runner.scale.set(1,1,1); runner.rotation.z = 0; shadow.position.x = 0; pushHud(); },
    round: () => R,
    dispose:()=>{disposed=true;dead=true;cancelAnimationFrame(raf);resizeObs?.disconnect();window.removeEventListener('resize',resize);runnerMixer?.stopAllAction();obModels.dispose();ktx2.dispose();renderer.dispose();roadMaps.color.dispose();roadMaps.normal.dispose();skylineTexture.dispose();priceSign.dispose();runnerBrand.dispose();cyanSign.dispose();glowTex.dispose();scene.traverse(o=>{if(o instanceof THREE.Mesh){o.geometry.dispose();if(Array.isArray(o.material))o.material.forEach(m=>m.dispose());else o.material.dispose();}});},
    stop:()=>{dead=true;},
    resume:()=>{ if (R.state === 'over') return; dead=false;last=performance.now();}
  };
  if (IS_PREVIEW) (globalThis as any).__cityRun = { round: () => R, items: () => items.filter((l) => l.alive).map((l) => ({ kind: l.kind, ob: l.ob, power: l.power, lane: l.lane, ahead: +(l.d - D).toFixed(1) })), player: () => ({ lane, x: +x.toFixed(2), y: +y.toFixed(2), slide: slideT > 0, D: Math.floor(D) }), models: () => obModels.ready() };
  return api;
}
function CylinderGeometrySafe(top:number,bottom:number,height:number,radial:number){return new THREE.CylinderGeometry(top,bottom,height,radial);}

export function CityRunScreen(){
  const insets=useSafeAreaInsets();const fortune=useStore(s=>s.game.fortune);const canvasRef=useRef<HTMLCanvasElement|null>(null);const gameRef=useRef<ReturnType<typeof createCityRunScene>|null>(null);
  const [started,setStarted]=useState(false),[paused,setPaused]=useState(false),[over,setOver]=useState(false);
  const [hud,setHud]=useState<CityHud>({lives:3,coins:0,coinValue:0,meters:0,powers:[],notice:null});
  const [lane,setLane]=useState(1);const touch=useRef({x:0,y:0});const banked=useRef(false);const hudRef=useRef(hud);hudRef.current=hud;
  const score=hud.meters*2+hud.coinValue*125;
  // coins bank through the existing RR coin-credit path (actions.roadCreditCoins), unchanged from City Run
  const bankRewards=useCallback(()=>{if(banked.current)return;banked.current=true;const R=gameRef.current?.round();const c=R?R.coins:hudRef.current.coins;const v=R?R.coinValue:hudRef.current.coinValue;actions.roadCreditCoins(v,c,true);},[]);
  const onEvent=useCallback((e:'coin'|'power'|'shield'|'saved'|'life'|'over')=>{
    if(e==='coin'){void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(()=>{});return;}
    if(e==='power'||e==='shield'||e==='saved'){void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(()=>{});return;}
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(()=>{});
    if(e==='over'){setOver(true);setStarted(false);}
  },[]);
  useEffect(()=>{if(Platform.OS!=='web'||!canvasRef.current)return;let alive=true;const start=()=>{if(!alive||!canvasRef.current)return;try{gameRef.current?.dispose();gameRef.current=createCityRunScene(canvasRef.current,(h)=>{if(alive)setHud(h);},onEvent);gameRef.current.stop();}catch(e){console.warn('City Run 3D initialization failed',e);}};start();return()=>{alive=false;gameRef.current?.dispose();gameRef.current=null;};},[onEvent]);
  useEffect(()=>{if(started&&!paused&&!over){gameRef.current?.resume();}else{gameRef.current?.stop();}if(over)bankRewards();},[started,paused,over,bankRewards]);
  const start=()=>{banked.current=false;setLane(1);setOver(false);setPaused(false);gameRef.current?.reset();gameRef.current?.resume();setStarted(true);};
  const move=(d:number)=>{const n=Math.max(0,Math.min(2,lane+d));setLane(n);gameRef.current?.setLane(n);};
  const jump=()=>gameRef.current?.jump();const slide=()=>gameRef.current?.slide();
  const onStart=(e:any)=>{touch.current={x:e.nativeEvent.pageX,y:e.nativeEvent.pageY};};
  const onEnd=(e:any)=>{const dx=e.nativeEvent.pageX-touch.current.x,dy=e.nativeEvent.pageY-touch.current.y;if(Math.abs(dx)>Math.abs(dy)&&Math.abs(dx)>38)move(dx>0?1:-1);else if(dy<-38)jump();else if(dy>38)slide();};
  useEffect(()=>{if(Platform.OS!=='web')return;const key=(e:KeyboardEvent)=>{if(e.key==='ArrowLeft'||e.key==='a')move(-1);else if(e.key==='ArrowRight'||e.key==='d')move(1);else if(e.key==='ArrowUp'||e.key===' '||e.key==='w')jump();else if(e.key==='ArrowDown'||e.key==='s')slide();else if(e.key==='Escape'&&started)setPaused(v=>!v);};window.addEventListener('keydown',key);return()=>window.removeEventListener('keydown',key);},[lane,started]);
  const btn=(label:string,fn:()=>void)=><Pressable onPress={fn} style={styles.btn}><Text style={styles.btnText}>{label}</Text></Pressable>;
  const canvas=Platform.OS==='web'?React.createElement('canvas',{ref:canvasRef,'data-testid':'pricelife-city-run-canvas',style:{position:'absolute',left:0,top:0,width:'100%',height:'100%',display:'block',touchAction:'none'}}):null;
  const hearts='♥ '.repeat(Math.max(0,hud.lives)).trim()+(hud.lives<3?' '+'♡ '.repeat(3-Math.max(0,hud.lives)).trim():'');
  return <View style={styles.root} onTouchStart={onStart} onTouchEnd={onEnd}>
    {canvas}
    <View style={[styles.hud,{paddingTop:insets.top+8}]}>
      <Pressable onPress={()=>{gameRef.current?.stop();if(started)bankRewards();go('road');}} style={styles.back}><Text style={styles.white}>‹ ROAD TO RICHES</Text></Pressable>
      <View style={styles.brandRow}>
        <Text style={styles.logo}>♛ PriceLife <Text style={{color:'#FFD34E'}}>RUN</Text></Text>
        <View style={[styles.pill,{borderColor:'#ffc84a'}]}><Text style={styles.stat}>{'🪙 $'+Math.round(fortune).toLocaleString()}</Text></View>
        <View style={[styles.pill,{borderColor:'#ec4e9b'}]}><Text testID="cityrun-lives" style={styles.stat}>{hearts}</Text></View>
      </View>
      <View style={styles.stats}><Text style={styles.stat}>{hud.meters.toLocaleString()} m</Text><Text style={styles.stat}>SCORE {score.toLocaleString()}</Text><Text testID="cityrun-coins" style={styles.stat}>🪙 +{hud.coinValue}</Text></View>
    </View>
    {started&&!over&&hud.notice&&<View pointerEvents="none" style={styles.noticeWrap}><Text style={[styles.notice,{color:hud.notice.c,textShadowColor:hud.notice.c}]}>{hud.notice.t}</Text></View>}
    {started&&!over&&hud.powers.length>0&&<View pointerEvents="none" style={[styles.powers,{bottom:insets.bottom+150}]}>{hud.powers.map(([p,s])=><View key={p} style={[styles.powerChip,{borderColor:POWER_COL[p]}]}><Text style={[styles.stat,{color:POWER_COL[p]}]}>{POWER_LABEL[p]}{POWER_S[p]>0?' '+Math.ceil(s)+'s':''}</Text></View>)}</View>}
    {!started&&!over&&<View style={styles.panel}><Text style={styles.title}>CITY RUN</Text><Text style={styles.subtitle}>RUN THE NIGHT CITY</Text><Text style={styles.copy}>Sprint the Road to Riches obstacle course through a neon-lit PriceLife city. Jump road barriers, slide under LOW CLEARANCE beams, switch lanes around closures and stopped cars, grab gold crowns and power-ups.</Text>{btn('▶  START RUN',start)}<Text style={styles.hint}>SWIPE TO STEER  •  UP TO JUMP  •  DOWN TO SLIDE</Text></View>}
    {paused&&<View style={styles.panel}><Text style={styles.title}>PAUSED</Text>{btn('▶  RESUME',()=>setPaused(false))}{btn('↻  RESTART',start)}</View>}
    {over&&<View style={styles.panel}><Text style={styles.title}>RUN OVER</Text><Text style={styles.subtitle}>{hud.meters} METERS  •  {hud.coins} COINS</Text><Text style={styles.copy}>Final score: {score.toLocaleString()}</Text>{btn('↻  RUN AGAIN',start)}{btn('⌂  ROAD TO RICHES',()=>go('road'))}</View>}
    {started&&!over&&!paused&&<Pressable style={[styles.pauseTop,{top:insets.top+66}]} onPress={()=>setPaused(true)}><Text style={styles.white}>Ⅱ</Text></Pressable>}
    {started&&!over&&!paused&&<View style={[styles.controls,{bottom:insets.bottom+14}]}><View style={styles.row}>{btn('◀',()=>move(-1))}{btn('JUMP ▲',jump)}{btn('SLIDE ▼',slide)}{btn('▶',()=>move(1))}</View><Pressable style={styles.pause} onPress={()=>setPaused(true)}><Text style={styles.white}>Ⅱ PAUSE</Text></Pressable></View>}
    {Platform.OS!=='web'&&<View style={styles.nativeNotice}><Text style={styles.copy}>3D runner mode currently requires the web build. Native WebGL support is not wired in this screen yet.</Text></View>}
  </View>;
}
const styles=StyleSheet.create({
 root:{flex:1,backgroundColor:'#080d20',overflow:'hidden'},hud:{position:'absolute',top:0,left:0,right:0,zIndex:5,alignItems:'center',paddingHorizontal:12},back:{position:'absolute',left:10,top:10,padding:8},white:{color:'#fff',fontWeight:'900',fontSize:12},logo:{fontSize:20,fontWeight:'900',letterSpacing:1.6,color:'#fff',textShadowColor:'#9b45ff',textShadowRadius:14},brandRow:{width:'100%',flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:6},
 pill:{paddingHorizontal:10,paddingVertical:7,borderRadius:20,backgroundColor:'rgba(8,10,24,.9)',borderWidth:1.4,shadowColor:'#9d4dff',shadowOpacity:.35,shadowRadius:10},
 stats:{alignSelf:'flex-end',marginTop:7,flexDirection:'row',gap:10,paddingHorizontal:13,paddingVertical:8,borderRadius:18,backgroundColor:'rgba(8,10,24,.88)',borderColor:'#a64fff',borderWidth:1.2,shadowColor:'#9d4dff',shadowOpacity:.3,shadowRadius:10},stat:{color:'#fff',fontWeight:'900',fontSize:12},panel:{position:'absolute',zIndex:8,left:22,right:22,top:'34%',alignItems:'center',padding:22,borderRadius:24,borderWidth:1.5,borderColor:'#7b62a9',backgroundColor:'rgba(8,14,27,.94)'},title:{color:'#fff',fontSize:31,fontWeight:'900',letterSpacing:2,textShadowColor:'#a855f7',textShadowRadius:14},subtitle:{color:'#ffd34e',fontWeight:'900',letterSpacing:1.5,marginTop:8,fontSize:11},copy:{color:'#e7ddf7',textAlign:'center',lineHeight:21,marginVertical:14,fontSize:13},hint:{color:'#b6c4d9',fontSize:9,letterSpacing:1.2,marginTop:12,textAlign:'center'},btn:{backgroundColor:'rgba(22,31,51,.94)',borderWidth:1.2,borderColor:'#9bb6df',borderRadius:15,paddingHorizontal:16,paddingVertical:14,margin:4,minWidth:76,alignItems:'center',shadowColor:'#000',shadowOpacity:.35,shadowRadius:8},btnText:{color:'#fff',fontWeight:'900',fontSize:12},pauseTop:{position:'absolute',left:12,zIndex:7,width:48,height:48,borderRadius:14,borderWidth:1.5,borderColor:'#31d5ff',backgroundColor:'rgba(7,16,32,.88)',alignItems:'center',justifyContent:'center'},controls:{position:'absolute',left:6,right:6,zIndex:6,alignItems:'center'},row:{flexDirection:'row',justifyContent:'center',flexWrap:'wrap'},pause:{marginTop:5,padding:9,borderRadius:12,borderWidth:1,borderColor:'#9964cb',backgroundColor:'#17263a'},noticeWrap:{position:'absolute',top:'30%',left:0,right:0,alignItems:'center',zIndex:6},notice:{fontSize:24,fontWeight:'900',letterSpacing:2,textShadowRadius:14},powers:{position:'absolute',left:12,zIndex:6,gap:6},powerChip:{paddingHorizontal:9,paddingVertical:5,borderRadius:12,borderWidth:1.3,backgroundColor:'rgba(8,10,24,.88)'},nativeNotice:{position:'absolute',bottom:90,left:18,right:18,backgroundColor:'#20132e',padding:12,borderRadius:12}
});
