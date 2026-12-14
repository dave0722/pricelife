
import shutil
root='/workspace/wt-rr-gfx/'
shutil.copy('/workspace/rr-assets/tevy/tandem-rotor-helicopter.lod1.glb', root+'public/road/models/tandem-rotor-helicopter.glb')
def patch(path,pairs):
    s=open(root+path).read()
    for a,b in pairs:
        if a not in s: print('MISSING',path,a[:70]); continue
        s=s.replace(a,b,1)
    open(root+path,'w').write(s)
patch('src/road/vehicles.ts',[
("heli: { mode: 'heli', file: 'proc:chinook', w: 6.9, h: 3.5, len: 13.2, air: 26, paint: ['paint_navy'], chaseFit: 1.35, pitch: 0.06, bank: 0.06, scale: 0.8,\n    spin: [{ name: 'rotor_front', axis: 'y', rate: 8 }, { name: 'rotor_rear', axis: 'y', rate: -8 }] },",
 "heli: { mode: 'heli', file: 'tandem-rotor-helicopter.glb', w: 6.9, h: 3.5, len: 13.2, air: 26, paint: ['paint_slate'], chaseFit: 1.35, pitch: 0.06, bank: 0.06, scale: 0.6, /* t1102u: real CC0 tandem-rotor GLB (tevy.dev, lod1) replaces the procedural chinook; same ride id / stats / collider dims */\n    spin: [{ name: 'front_rotor', axis: 'y', rate: 8 }, { name: 'rear_rotor', axis: 'y', rate: -8 }] },"),
])
patch('src/road/downtown/downtown.ts',[
("const NEAR_M = opts.lowTier ? 260 : 480;", "const NEAR_M = opts.lowTier ? 260 : opts.hd ? 480 : 320; const AHEAD_T = opts.hd ? AHEAD : opts.lowTier ? 700 : 900; // t1102u: Balanced / Performance draw less far city (same models)"),
("const ahead = Math.min(AHEAD_MAX, Math.max(AHEAD, vEst * 4));", "const ahead = Math.min(AHEAD_MAX, Math.max(AHEAD_T, vEst * 4));"),
("const HD_M = 220;", "const HD_M = 160;"),
("else { sm.color.multiplyScalar(0.2); sm.roughness = Math.max(sm.roughness, 0.78); sm.metalness = Math.min(sm.metalness, 0.1); }", "else { sm.color.multiplyScalar(0.16); sm.roughness = Math.max(sm.roughness, 0.82); sm.metalness = Math.min(sm.metalness, 0.1); sm.envMapIntensity = 0.45; } /* t1102u: night facades: darker albedo, less daylight-HDRI fill */"),
])
print('ok')
