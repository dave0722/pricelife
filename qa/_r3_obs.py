
p='/workspace/wt-rr-gfx/src/road/gfx/obstacles.ts'; s=open(p).read()
pairs=[
("police: 'police-car' } as const;", "police: 'police-car', barrel: 'traffic-barrel', roadb: 'road-barrier', fence: 'temporary-mesh-fence-panel', hatch: 'hatchback', pickup: 'pickup-truck', van: 'family-minivan' } as const; // t1102u r3: more real CC0 (tevy) obstacle models"),
("        if (r < 0.6 && tpl.sawhorse) {", "        if (r >= 0.4 && r < 0.62 && tpl.roadb) { const g = new THREE.Group(); const n = Math.max(1, Math.round(w / 2.2)), uw = w / n; for (let i = 0; i < n; i++) { const u = fit(tpl.roadb, uw - 0.08, 0.78, 0.45, 0); u.position.x = -hw + uw * (i + 0.5); g.add(u); } lamp(g, -hw + 0.12, 0.8); lamp(g, hw - 0.12, 0.8); return g; } // plastic road-barrier row\n        if (r < 0.4 && tpl.sawhorse) {"),
("const c = fit(tpl.cone, 0.44, 0.78, 0.4, 0);", "const c = (i % 3 === 1 && tpl.barrel) ? fit(tpl.barrel, 0.6, 0.78, 0.6, 0) : fit(tpl.cone, 0.44, 0.78, 0.4, 0);"),
("      if (ob === 'block' && tpl.jersey) {", "      if (ob === 'block' && r >= 0.55 && tpl.fence && tpl.barrel) { const g = new THREE.Group(); const n = Math.max(1, Math.round(w / 2.2)), uw = w / n; for (let i = 0; i < n; i++) { const f = fit(tpl.fence, uw - 0.02, 2.2, 0.5, 0); f.position.set(-hw + uw * (i + 0.5), 0, -0.2); g.add(f); const b = fit(tpl.barrel, 0.6, 0.95, 0.6, 0); b.position.set(-hw + uw * (i + 0.5), 0, 0.2); g.add(b); } lamp(g, -hw + 0.25, 2.13); lamp(g, hw - 0.25, 2.13); return g; } // construction fence + barrels closing the lane\n      if (ob === 'block' && tpl.jersey) {"),
("const t = r < 0.45 ? tpl.suv : r < 0.85 ? tpl.taxi : tpl.police;", "const t = (r < 0.22 ? tpl.suv : r < 0.42 ? tpl.taxi : r < 0.58 ? tpl.hatch : r < 0.72 ? tpl.pickup : r < 0.88 ? tpl.van : tpl.police) ?? tpl.suv;"),
]
for a,b in pairs:
    if a not in s: print('MISSING',a[:60]); continue
    s=s.replace(a,b,1)
open(p,'w').write(s); print('ok')
