import { PLAYERS, medianRun, SIM_WORLD } from '../sim/pacing';
import { TIERS, earningsFor } from '../../src/game/tiers';
import { payFor } from '../../src/world/economy';
// World add-on pacing: a strong every-other-day player who ALSO maxes the World every play day. WSWEEP="rate:cap,..." to explore.
test('world pacing report', () => {
  const pl = PLAYERS.find((p) => /^strong every other day/.test(p.name))!; const out: string[] = [];
  const sweep = (process.env.WSWEEP ?? '0:0,1:1500').split(',').map((x) => x.split(':').map(Number));
  for (const [rate, cap] of sweep) { SIM_WORLD.rate = rate; SIM_WORLD.cap = cap; SIM_WORLD.points = cap; const r = medianRun(pl, 3);
    out.push(`rate ${rate} cap ${cap}: top day ${r.tierDay[r.tierDay.length - 1]} | max World day at $0 = $${payFor(cap, 0, rate)}, at $1M = $${payFor(cap, 1e6, rate)} | ${TIERS.map((t, i) => `${t.name}=${r.tierDay[i]}`).join(' ')}`); }
  out.push(`price game: 1000 pts at $0 = $${earningsFor(1000, 0, false)}`);
  SIM_WORLD.points = 0; require('fs').writeFileSync('/workspace/world-proof/v3/world-pacing.txt', out.join('\n')); console.log(out.join('\n'));
});
