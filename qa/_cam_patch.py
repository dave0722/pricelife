
p='/workspace/wt-rr-gfx/src/road/scene.ts'; s=open(p).read()
pairs=[("foot: { dd: 6.6, h: 4.3, pitch: 0.34 }","foot: { dd: 4.2, h: 2.63, pitch: 0.088, fov: 58 } as { dd: number; h: number; pitch: number; fov?: number } /* t1102u: low shoulder-height chase, horizon ~42%, runner ~27% of the screen, no 80-degree portrait widening */"),
("const runFov = () => Math.min(80,","const runFov = () => (RUN_CAM.foot.fov && ((def as any)?.rider || mode === 'walk') ? RUN_CAM.foot.fov : Math.min(80,"),
("Math.max(0.3, camera.aspect)) * 180) / Math.PI));","Math.max(0.3, camera.aspect)) * 180) / Math.PI)));")]
for a,b in pairs:
    assert a in s, a[:50]; s=s.replace(a,b,1)
open(p,'w').write(s); print('ok')
