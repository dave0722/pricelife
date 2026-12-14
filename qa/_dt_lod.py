
p='/workspace/wt-rr-gfx/src/road/downtown/downtown.ts'; s=open(p).read()
pairs=[
("    const entries = Object.entries(MODELS);\n", "    const entries = Object.entries(MODELS); if (opts.hd && !opts.lowTier) for (const n of HD_SET) if (MODELS[n]) entries.push([n + '@hd', MODELS[n]]); // t1102u: distance LOD: lod2 everywhere, lod0/lod1 of the same model only for the nearest blocks\n"),
("const g = await load(base + (opts.hd && !opts.lowTier && HD_SET.has(name) ? 'gfx-hd/' : 'gfx/') + name + '.glb');", "const g = await load(base + (name.endsWith('@hd') ? 'gfx-hd/' + name.slice(0, -3) : 'gfx/' + name) + '.glb');"),
("for (let k = k0; k <= k1; k++) layBlock(k, puts, k * L - travel < NEAR_M);", "for (let k = k0; k <= k1; k++) { const n0 = puts.length; layBlock(k, puts, k * L - travel < NEAR_M); if (k * L - travel < HD_M) for (let i = n0; i < puts.length; i++) { const hk = puts[i].k + '@hd'; if (kinds[hk]) puts[i].k = hk; } }"),
("const HD_SET = new Set<string>([", "const HD_M = 220; // blocks starting within this distance use the @hd kinds\nconst HD_SET = new Set<string>(["),
]
for a,b in pairs:
    if a not in s: print('MISSING',a[:60]); continue
    s=s.replace(a,b,1)
open(p,'w').write(s); print('ok')
