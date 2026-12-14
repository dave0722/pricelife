import { buildLots } from '../../src/world/layout';
const L = buildLots(); const o: any = {};
for (const l of L) if (l.house.model.startsWith('proc-') && !o[l.house.model]) o[l.house.model] = [l.house.x, l.house.y, l.house.z, l.house.rotY, l.house.scale];
console.log(JSON.stringify(o));
