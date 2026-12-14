// Local-only (PGlite, in memory): base world migration + the pending price update. Never touches live Supabase.
import { PGlite } from '@electric-sql/pglite';
import fs from 'fs';
const src = fs.readFileSync(new URL('./world-districts-pglite.mjs', import.meta.url), 'utf8');
const stubs = src.slice(src.indexOf('const stubs = `') + 15, src.indexOf('`;', src.indexOf('const stubs = `')));
const base = fs.readFileSync(new URL('../../supabase/pending/20261203150000_world_districts.sql', import.meta.url), 'utf8');
const mig = fs.readFileSync(new URL('../../supabase/pending/20261203170000_world_district_prices_pace6mo.sql', import.meta.url), 'utf8');
const db = new PGlite(); await db.exec(stubs); await db.exec(base);
await db.exec(`insert into leaderboard.players values ('00000000-0000-0000-0000-000000000001','s1'); insert into leaderboard.wealth values ('00000000-0000-0000-0000-000000000001', 2000000, 2000000);`);
await db.query(`select public.lb_world_unlock('s1','suburban')`); // unlocked under the old $100K price
await db.exec(mig); await db.exec(mig); // idempotent
const rows = (await db.query('select id, required::text from world.districts order by ord')).rows; console.log(rows);
const want = { starter: '0', suburban: '1000000', downtown: '500000000', hills: '5000000000', island: '75000000000', elite: '1000000000000' };
let fail = 0; for (const r of rows) if (want[r.id] !== r.required) { fail++; console.log('FAIL', r.id); }
const keep = (await db.query(`select count(*)::int n from world.unlocks where district='suburban'`)).rows[0].n; console.log(keep === 1 ? 'PASS earlier unlock kept' : 'FAIL unlock lost'); if (keep !== 1) fail++;
console.log(fail ? 'FAILED' : 'ALL PASS'); process.exit(fail ? 1 : 0);
