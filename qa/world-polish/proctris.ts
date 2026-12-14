// tris per proc building (current tree vs a git ref is done by running this in two worktrees)
import '../world-rebuild/domstub';
const root = new URL('../..', import.meta.url).pathname.replace(/\/$/, '');
const A = await import(`${root}/src/world/archGen.ts`); const P = await import(`${root}/src/world/procSpecs.ts`).catch(() => null);
(globalThis as any).document = undefined; const lib = A.createProcLib({ lite: !!process.env.LITE }); const slugs = process.argv.slice(2);
for (const s of slugs) { const g = lib.build(s); let t = 0, m = 0; g.traverse((o: any) => { if (o.isMesh) { m++; const gg = o.geometry; t += (gg.index ? gg.index.count : gg.getAttribute('position').count) / 3; } }); console.log(s, 'tris', t, 'meshes', m); }
