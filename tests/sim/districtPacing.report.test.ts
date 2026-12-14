import { PLAYERS, medianTagDay } from './pacing';
const CAND = [10_000, 50_000, 100_000, 250_000, 600_000, 1_000_000, 5_000_000, 10_000_000, 40_000_000, 100_000_000, 300_000_000, 1_000_000_000, 2_500_000_000, 20_000_000_000, 150_000_000_000, 1_000_000_000_000];
test('district pacing report', () => {
  const who = PLAYERS.filter((p) => /^david|^5-min|^casual/.test(p.name));
  const out: string[] = [];
  for (const pl of who) out.push(pl.name.slice(0, 40) + ': ' + CAND.map((d) => `${d.toExponential(0)}=d${medianTagDay(pl, d, 3)}`).join(' '));
  require('fs').writeFileSync('/workspace/world-proof/district-pacing.txt', out.join('\n'));
});
