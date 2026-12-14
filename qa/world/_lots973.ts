import { buildLots } from '../../src/world/layout';
const L = buildLots(); const by: Record<string, Record<string, number>> = {};
for (const l of L) { (by[l.district] ??= {})[l.house.model] = ((by[l.district] ??= {})[l.house.model] ?? 0) + 1; }
console.log(JSON.stringify(by, null, 1)); const ex = L.find((l) => l.house.model === 'proc-lx-medit'); console.log(JSON.stringify(ex)); console.log(JSON.stringify(L.find((l) => l.house.model === 'proc-st-shotgun')));
