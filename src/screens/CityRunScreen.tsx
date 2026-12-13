import React, { useCallback, useEffect, useRef, useState } from 'react';
import { View, Text, Pressable, StyleSheet, Platform, useWindowDimensions } from 'react-native';
import { actions, go, useStore } from '../store/game';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import * as Haptics from 'expo-haptics';

type Kind = 'coin' | 'crate' | 'gate' | 'pit';
type Entity = { mesh: THREE.Group; kind: Kind; lane: number; z: number; hit: boolean };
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

function createCityRunScene(canvas: HTMLCanvasElement, onHit: () => void, onCoin: () => void, onProgress: (meters: number) => void) {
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
  const modelLoader = new GLTFLoader();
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
  const entities:Entity[]=[];
  const coinGeo=new THREE.TorusGeometry(.34,.105,10,22);
  const addEntity=(kind:Kind,lane:number,z:number)=>{
    const group=new THREE.Group(); group.position.set(LANES[lane],0,z);
    if(kind==='coin'){const coin=new THREE.Mesh(coinGeo,goldMat);coin.rotation.x=Math.PI/2;coin.position.y=1.15;coin.castShadow=true;group.add(coin);
      const crown=new THREE.Mesh(crownGeo,new THREE.MeshBasicMaterial({color:0xfff0a6,side:THREE.DoubleSide}));crown.position.set(.071,1.15,0);crown.rotation.set(0,0,0);crown.scale.set(.72,.72,1);group.add(crown);
      const glow=new THREE.PointLight(GOLD,2.2,3);glow.position.y=1.15;group.add(glow);}
    if(kind==='crate'){const box=new THREE.Mesh(new THREE.BoxGeometry(1.15,1.05,1),mat(0xb97832,.72,.08,0x281006));box.position.y=.58;box.castShadow=true;group.add(box);for(let y of [.2,.9]){const band=new THREE.Mesh(new THREE.BoxGeometry(1.2,.09,1.05),goldMat);band.position.y=y;group.add(band);}}
    if(kind==='gate'){const beam=new THREE.Mesh(new THREE.BoxGeometry(2.15,.32,.42),red);beam.position.y=1.55;group.add(beam);for(let x of [-.96,.96]){const post=new THREE.Mesh(new THREE.BoxGeometry(.18,1.8,.22),concrete);post.position.set(x,.9,0);group.add(post);}for(let x=-.7;x<.8;x+=.48){const stripe=new THREE.Mesh(new THREE.BoxGeometry(.2,.35,.45),windowOn);stripe.position.set(x,1.55,.02);group.add(stripe);}}
    if(kind==='pit'){const hole=new THREE.Mesh(new THREE.BoxGeometry(1.95,.05,3.3),new THREE.MeshBasicMaterial({color:0x070b12}));hole.position.y=-.09;group.add(hole);for(let x of [-.96,.96]){const edge=new THREE.Mesh(new THREE.BoxGeometry(.12,.12,3.45),red);edge.position.set(x,-.02,0);group.add(edge);}}
    scene.add(group);entities.push({mesh:group,kind,lane,z,hit:false});
  };
  let lane=1, jump=0, slide=0, speed=17, spawn=0, distance=0, dead=false, last=performance.now(), raf=0, hitCooldown=0, progressTick=0, hitFlash=0, cameraShake=0;
  const resize=()=>{const w=canvas.clientWidth||window.innerWidth,h=canvas.clientHeight||window.innerHeight;renderer.setSize(w,h,false);camera.aspect=w/h;camera.updateProjectionMatrix();};
  const resizeObs = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(resize) : null;
  resizeObs?.observe(canvas);
  window.addEventListener('resize', resize);
  const animate=(now:number)=>{
    raf=requestAnimationFrame(animate);const dt=Math.min((now-last)/1000,.04);last=now;if(dead){renderer.render(scene,camera);return;}
    distance+=speed*dt;speed=Math.min(27,17+distance*.0025);progressTick+=dt;if(progressTick>=.25){progressTick=0;onProgress(Math.floor(distance));}
    spawn-=dt;
    if(spawn<=0){
      // Every obstacle wave leaves at least one clear lane and places a readable coin trail.
      const obstacleLane=Math.floor(Math.random()*3);
      const roll=Math.random();
      const kind:Kind=roll<.43?'coin':roll<.66?'crate':roll<.84?'gate':'pit';
      if(kind==='coin'){
        const trailLane=Math.floor(Math.random()*3);
        for(let k=0;k<5;k++) addEntity('coin',trailLane,-78-k*2.45);
        if(Math.random()>.45){const second=(trailLane+1+Math.floor(Math.random()*2))%3;for(let k=0;k<3;k++)addEntity('coin',second,-81-k*2.45);}
      } else {
        addEntity(kind,obstacleLane,-82);
        const safeLane=(obstacleLane+1+Math.floor(Math.random()*2))%3;
        for(let k=0;k<4;k++) addEntity('coin',safeLane,-88-k*2.1);
        if(Math.random()>.62){const other=(obstacleLane+2)%3;addEntity('coin',other,-91);}
      }
      spawn=Math.max(.58,1.12-distance*.00042);
    }
    const p=runner.position; p.x=THREE.MathUtils.damp(p.x,LANES[lane],12,dt);
    if (runnerMixer) runnerMixer.update(dt);
    if (!runnerModelReady) {
      const swing=Math.sin(now*.014);
      const parts=(runner as THREE.Group).userData.parts;
      parts.leftLeg.rotation.x=swing*.72;parts.rightLeg.rotation.x=-swing*.72;
      parts.leftArm.rotation.x=-swing*.55;parts.rightArm.rotation.x=swing*.55;
    }
    runner.position.y=jump>0?Math.sin((1-jump/0.72)*Math.PI)*1.65:0;
    if(jump>0)jump=Math.max(0,jump-dt);if(slide>0)slide=Math.max(0,slide-dt);
    runner.scale.y=slide>0?.62:1;runner.rotation.z=THREE.MathUtils.damp(runner.rotation.z,(LANES[lane]-p.x)*-.08,8,dt);
    shadow.position.x=p.x;shadow.material.opacity=jump>0?.22:.55;
    for(let i=entities.length-1;i>=0;i--){const e=entities[i];e.z+=speed*dt;e.mesh.position.z=e.z;if(e.kind==='coin'){e.mesh.rotation.y+=dt*3.4;e.mesh.rotation.z=Math.sin(now*.006)*.12;}
      if(!e.hit&&Math.abs(e.z-3.6)<1.05&&e.lane===lane){
        e.hit=true;
        if(e.kind==='coin'){onCoin();scene.remove(e.mesh);entities.splice(i,1);continue;}
        const safe=e.kind==='gate'?slide>0:(e.kind==='pit'||e.kind==='crate')?jump>0:false;
        if(!safe&&hitCooldown<=0){hitCooldown=1.05;hitFlash=.34;cameraShake=.28;onHit();runner.traverse(o=>{if(o instanceof THREE.Mesh && o.material instanceof THREE.MeshStandardMaterial){o.material.emissive.setHex(0x8b092c);o.material.emissiveIntensity=.8;}});}
      }
      if(e.z>9){scene.remove(e.mesh);entities.splice(i,1);}
    }
    hitCooldown=Math.max(0,hitCooldown-dt);
    hitFlash=Math.max(0,hitFlash-dt);cameraShake=Math.max(0,cameraShake-dt);
    if(hitFlash===0){runner.traverse((o:any)=>{if(o instanceof THREE.Mesh && o.material instanceof THREE.MeshStandardMaterial){o.material.emissive.setHex(0x000000);o.material.emissiveIntensity=0;}});}
    world.position.z=(distance%11);
    camera.position.x=THREE.MathUtils.damp(camera.position.x,p.x*.18,2,dt)+(cameraShake>0?(Math.random()-.5)*cameraShake*.8:0);camera.position.y=4.15+(cameraShake>0?(Math.random()-.5)*cameraShake*.45:0);camera.lookAt(p.x*.12,1.25,-8.5);
    renderer.render(scene,camera);
  };
  raf=requestAnimationFrame(animate);
  return {
    setLane:(n:number)=>{lane=Math.max(0,Math.min(2,n));},
    jump:()=>{if(jump<=0&&slide<=0)jump=.78;},
    slide:()=>{if(jump<=0)slide=.78;},
    reset:()=>{distance=0;speed=17;spawn=.75;jump=0;slide=0;lane=1;hitCooldown=0;progressTick=0;hitFlash=0;cameraShake=0;for(const e of entities){scene.remove(e.mesh);}entities.length=0;runner.position.set(0,0,3.6);runner.scale.set(1,1,1);runner.rotation.set(0,0,0);shadow.position.x=0;},
    dispose:()=>{disposed=true;dead=true;cancelAnimationFrame(raf);resizeObs?.disconnect();window.removeEventListener('resize',resize);runnerMixer?.stopAllAction();renderer.dispose();roadMaps.color.dispose();roadMaps.normal.dispose();skylineTexture.dispose();priceSign.dispose();runnerBrand.dispose();cyanSign.dispose();scene.traverse(o=>{if(o instanceof THREE.Mesh){o.geometry.dispose();if(Array.isArray(o.material))o.material.forEach(m=>m.dispose());else o.material.dispose();}});},
    stop:()=>{dead=true;},
    resume:()=>{dead=false;last=performance.now();}
  };
}
function CylinderGeometrySafe(top:number,bottom:number,height:number,radial:number){return new THREE.CylinderGeometry(top,bottom,height,radial);}

export function CityRunScreen(){
  const insets=useSafeAreaInsets();const fortune=useStore(s=>s.game.fortune);const canvasRef=useRef<HTMLCanvasElement|null>(null);const gameRef=useRef<ReturnType<typeof createCityRunScene>|null>(null);
  const [started,setStarted]=useState(false),[paused,setPaused]=useState(false),[over,setOver]=useState(false),[score,setScore]=useState(0),[coins,setCoins]=useState(0),[lives,setLives]=useState(3),[distance,setDistance]=useState(0);
  const [lane,setLane]=useState(1);const touch=useRef({x:0,y:0});const banked=useRef(false);
  const bankRewards=useCallback(()=>{if(banked.current)return;banked.current=true;actions.roadCreditCoins(coins,coins,true);},[coins]);
  const hit=useCallback(()=>{void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(()=>{});setLives(v=>{const n=Math.max(0,v-1);if(n===0){setOver(true);setStarted(false);gameRef.current?.stop();}return n;});},[]);
  const coin=useCallback(()=>{void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(()=>{});setCoins(v=>v+1);setScore(v=>v+125);},[]);
  useEffect(()=>{if(Platform.OS!=='web'||!canvasRef.current)return;let alive=true;const start=()=>{if(!alive||!canvasRef.current)return;try{gameRef.current?.dispose();gameRef.current=createCityRunScene(canvasRef.current,hit,coin,(meters)=>{setDistance(meters);setScore(v=>Math.max(v,Math.floor(meters*2)));});if(!started||paused)gameRef.current.stop();}catch(e){console.warn('City Run 3D initialization failed',e);}};start();return()=>{alive=false;gameRef.current?.dispose();gameRef.current=null;};},[hit,coin]);
  useEffect(()=>{if(started&&!paused&&!over){gameRef.current?.resume();}else{gameRef.current?.stop();}if(over)bankRewards();},[started,paused,over,bankRewards]);
  const start=()=>{banked.current=false;setScore(0);setCoins(0);setLives(3);setDistance(0);setLane(1);setOver(false);setPaused(false);gameRef.current?.reset();gameRef.current?.resume();setStarted(true);};
  const move=(d:number)=>{const n=Math.max(0,Math.min(2,lane+d));setLane(n);gameRef.current?.setLane(n);};
  const jump=()=>gameRef.current?.jump();const slide=()=>gameRef.current?.slide();
  const onStart=(e:any)=>{touch.current={x:e.nativeEvent.pageX,y:e.nativeEvent.pageY};};
  const onEnd=(e:any)=>{const dx=e.nativeEvent.pageX-touch.current.x,dy=e.nativeEvent.pageY-touch.current.y;if(Math.abs(dx)>Math.abs(dy)&&Math.abs(dx)>38)move(dx>0?1:-1);else if(dy<-38)jump();else if(dy>38)slide();};
  useEffect(()=>{if(Platform.OS!=='web')return;const key=(e:KeyboardEvent)=>{if(e.key==='ArrowLeft'||e.key==='a')move(-1);else if(e.key==='ArrowRight'||e.key==='d')move(1);else if(e.key==='ArrowUp'||e.key===' ')jump();else if(e.key==='ArrowDown'||e.key==='s')slide();else if(e.key==='Escape'&&started)setPaused(v=>!v);};window.addEventListener('keydown',key);return()=>window.removeEventListener('keydown',key);},[lane,started]);
  const btn=(label:string,fn:()=>void)=><Pressable onPress={fn} style={styles.btn}><Text style={styles.btnText}>{label}</Text></Pressable>;
  const canvas=Platform.OS==='web'?React.createElement('canvas',{ref:canvasRef,'data-testid':'pricelife-city-run-canvas',style:{position:'absolute',left:0,top:0,width:'100%',height:'100%',display:'block',touchAction:'none'}}):null;
  return <View style={styles.root} onTouchStart={onStart} onTouchEnd={onEnd}>
    {canvas}
    <View style={[styles.hud,{paddingTop:insets.top+8}]}>
      <Pressable onPress={()=>{gameRef.current?.stop();bankRewards();go('road');}} style={styles.back}><Text style={styles.white}>‹ ROAD TO RICHES</Text></Pressable>
      <View style={styles.brandRow}>
        <Text style={styles.logo}>♛ PriceLife <Text style={{color:'#FFD34E'}}>RUN</Text></Text>
        <View style={[styles.pill,{borderColor:'#ffc84a'}]}><Text style={styles.stat}>🪙 ${Math.round(fortune).toLocaleString()}</Text></View>
        <View style={[styles.pill,{borderColor:'#ec4e9b'}]}><Text style={styles.stat}>{'♥ '.repeat(lives).trim() || '♡ ♡ ♡'}</Text></View>
      </View>
      <View style={styles.stats}><Text style={styles.stat}>{distance.toLocaleString()} m</Text><Text style={styles.stat}>SCORE {score.toLocaleString()}</Text><Text style={styles.stat}>🪙 +{coins}</Text></View>
    </View>
    {!started&&!over&&<View style={styles.panel}><Text style={styles.title}>CITY RUN</Text><Text style={styles.subtitle}>RUN THE NIGHT CITY</Text><Text style={styles.copy}>Sprint through a neon-lit PriceLife city. Dodge traffic barriers, jump road gaps, slide under construction beams and collect gold crowns.</Text>{btn('▶  START RUN',start)}<Text style={styles.hint}>SWIPE TO STEER  •  UP TO JUMP  •  DOWN TO SLIDE</Text></View>}
    {paused&&<View style={styles.panel}><Text style={styles.title}>PAUSED</Text>{btn('▶  RESUME',()=>setPaused(false))}{btn('↻  RESTART',start)}</View>}
    {over&&<View style={styles.panel}><Text style={styles.title}>RUN OVER</Text><Text style={styles.subtitle}>{distance} METERS  •  {coins} COINS</Text><Text style={styles.copy}>Final score: {score.toLocaleString()}</Text>{btn('↻  RUN AGAIN',start)}{btn('⌂  ROAD TO RICHES',()=>go('road'))}</View>}
    {started&&!over&&!paused&&<Pressable style={[styles.pauseTop,{top:insets.top+66}]} onPress={()=>setPaused(true)}><Text style={styles.white}>Ⅱ</Text></Pressable>}
    {started&&!over&&!paused&&<View style={[styles.controls,{bottom:insets.bottom+14}]}><View style={styles.row}>{btn('◀',()=>move(-1))}{btn('JUMP ▲',jump)}{btn('SLIDE ▼',slide)}{btn('▶',()=>move(1))}</View><Pressable style={styles.pause} onPress={()=>setPaused(true)}><Text style={styles.white}>Ⅱ PAUSE</Text></Pressable></View>}
    {Platform.OS!=='web'&&<View style={styles.nativeNotice}><Text style={styles.copy}>3D runner mode currently requires the web build. Native WebGL support is not wired in this screen yet.</Text></View>}
  </View>;
}
const styles=StyleSheet.create({
 root:{flex:1,backgroundColor:'#080d20',overflow:'hidden'},hud:{position:'absolute',top:0,left:0,right:0,zIndex:5,alignItems:'center',paddingHorizontal:12},back:{position:'absolute',left:10,top:10,padding:8},white:{color:'#fff',fontWeight:'900',fontSize:12},logo:{fontSize:20,fontWeight:'900',letterSpacing:1.6,color:'#fff',textShadowColor:'#9b45ff',textShadowRadius:14},brandRow:{width:'100%',flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:6},
 pill:{paddingHorizontal:10,paddingVertical:7,borderRadius:20,backgroundColor:'rgba(8,10,24,.9)',borderWidth:1.4,shadowColor:'#9d4dff',shadowOpacity:.35,shadowRadius:10},
 stats:{alignSelf:'flex-end',marginTop:7,flexDirection:'row',gap:10,paddingHorizontal:13,paddingVertical:8,borderRadius:18,backgroundColor:'rgba(8,10,24,.88)',borderColor:'#a64fff',borderWidth:1.2,shadowColor:'#9d4dff',shadowOpacity:.3,shadowRadius:10},stat:{color:'#fff',fontWeight:'900',fontSize:12},panel:{position:'absolute',zIndex:8,left:22,right:22,top:'34%',alignItems:'center',padding:22,borderRadius:24,borderWidth:1.5,borderColor:'#7b62a9',backgroundColor:'rgba(8,14,27,.94)'},title:{color:'#fff',fontSize:31,fontWeight:'900',letterSpacing:2,textShadowColor:'#a855f7',textShadowRadius:14},subtitle:{color:'#ffd34e',fontWeight:'900',letterSpacing:1.5,marginTop:8,fontSize:11},copy:{color:'#e7ddf7',textAlign:'center',lineHeight:21,marginVertical:14,fontSize:13},hint:{color:'#b6c4d9',fontSize:9,letterSpacing:1.2,marginTop:12,textAlign:'center'},btn:{backgroundColor:'rgba(22,31,51,.94)',borderWidth:1.2,borderColor:'#9bb6df',borderRadius:15,paddingHorizontal:16,paddingVertical:14,margin:4,minWidth:76,alignItems:'center',shadowColor:'#000',shadowOpacity:.35,shadowRadius:8},btnText:{color:'#fff',fontWeight:'900',fontSize:12},pauseTop:{position:'absolute',left:12,zIndex:7,width:48,height:48,borderRadius:14,borderWidth:1.5,borderColor:'#31d5ff',backgroundColor:'rgba(7,16,32,.88)',alignItems:'center',justifyContent:'center'},controls:{position:'absolute',left:6,right:6,zIndex:6,alignItems:'center'},row:{flexDirection:'row',justifyContent:'center',flexWrap:'wrap'},pause:{marginTop:5,padding:9,borderRadius:12,borderWidth:1,borderColor:'#9964cb',backgroundColor:'#17263a'},nativeNotice:{position:'absolute',bottom:90,left:18,right:18,backgroundColor:'#20132e',padding:12,borderRadius:12}
});
