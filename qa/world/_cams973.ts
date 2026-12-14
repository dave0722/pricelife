import { buildLots } from '../../src/world/layout';
const L = buildLots(); const out: any = {};
for (const d of ['starter', 'suburban', 'downtown', 'hills', 'island', 'elite']) { const ls = L.filter((l) => l.district === d); let best = ls[0], bn = -1;
  for (const a of ls) { const n = ls.filter((b) => Math.hypot(a.house.x - b.house.x, a.house.z - b.house.z) < 90).length; if (n > bn) { bn = n; best = a; } }
  const pick = (re: RegExp) => ls.filter((l) => re.test(l.house.model)).sort((a, b) => Math.hypot(a.house.x - best.house.x, a.house.z - best.house.z) - Math.hypot(b.house.x - best.house.x, b.house.z - best.house.z))[0];
  const close = pick(d === 'starter' ? /proc-st-(shotgun|duplex|boarded)/ : d === 'hills' ? /proc-lx-medit/ : d === 'elite' ? /proc-el-spire/ : d === 'downtown' ? /proc-dt-glass/ : d === 'suburban' ? /proc-sb-colonial/ : d === 'island' ? /proc-is-compound/ : /./);
  out[d] = { c: [best.house.x, best.house.y, best.house.z], n: bn, close: close && { m: close.house.model, x: close.house.x, y: close.house.y, z: close.house.z, rot: close.house.rotY, sc: close.house.scale } }; }
console.log(JSON.stringify(out));
