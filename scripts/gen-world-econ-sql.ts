// Generates the seed block of supabase/pending/20261203190000_world_economy.sql from src/world/hunts.ts + deliveries.ts
// (one source of truth). Run: npx esbuild scripts/gen-world-econ-sql.ts --bundle --platform=node --outfile=/tmp/gen.js && node /tmp/gen.js
import fs from 'fs';
import { HUNTS, RARITY, HUNT_TIERS, COLLECTION_BONUS_POINTS } from '../src/world/hunts';
import { CONTRACTS } from '../src/world/deliveries';
import { DISTRICT_BY_ID } from '../src/world/districts';
const q = (s: string) => `'${s.replace(/'/g, "''")}'`;
const hunts = HUNTS.map((h) => `(${q(h.id)}, ${q(h.district)}, ${h.price}, ${RARITY[h.rarity].mult})`).join(',\n  ');
const jobs = CONTRACTS.map((c) => `(${q(c.id)}, ${q(c.district)}, ${q(c.type)}, ${c.points}, ${c.timeLimit ?? 'null'}, ${c.minSeconds})`).join(',\n  ');
const tiers = HUNT_TIERS.map((t) => `(${t.maxPct === Infinity ? 'null' : t.maxPct}, ${t.points})`).join(', ');
const coll = Object.values(DISTRICT_BY_ID).map((d) => `(${q(d.id)}, ${COLLECTION_BONUS_POINTS(d.ord)})`).join(', ');
const block = `-- BEGIN GENERATED (scripts/gen-world-econ-sql.ts)
insert into world.hunt_items (id, district, price, rarity_mult) values
  ${hunts}
on conflict (id) do update set district = excluded.district, price = excluded.price, rarity_mult = excluded.rarity_mult, active = true;
insert into world.contracts (id, district, kind, points, time_limit, min_seconds) values
  ${jobs}
on conflict (id) do update set district = excluded.district, kind = excluded.kind, points = excluded.points, time_limit = excluded.time_limit, min_seconds = excluded.min_seconds, active = true;
delete from world.hunt_tiers; insert into world.hunt_tiers (max_pct, points) values ${tiers};
insert into world.collection_bonus (district, points) values ${coll} on conflict (district) do update set points = excluded.points;
-- END GENERATED`;
const f = 'supabase/pending/20261203190000_world_economy.sql'; const s = fs.readFileSync(f, 'utf8');
fs.writeFileSync(f, s.replace(/-- BEGIN GENERATED[\s\S]*-- END GENERATED/, block)); console.log('seeded', HUNTS.length, 'hunts', CONTRACTS.length, 'contracts');
