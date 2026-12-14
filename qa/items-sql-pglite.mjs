// Local-only PGlite (in-memory Postgres) check of the NOT-APPLIED item migrations. Never touches Supabase.
import { PGlite } from '@electric-sql/pglite';
import fs from 'node:fs';
const dir = process.argv[2];
const files = ['20261205224500_road_extra2_items.sql', '20261206230000_road_extra3_items.sql', '20261212180000_hol_extra3_items.sql'];
const db = new PGlite();
// the live showdown.items shape + the item_pools.sql constraints (20261121235000)
await db.exec(`
create schema showdown;
create table showdown.items (id text primary key, name text not null, price numeric not null, listing text, seller text, url text, checked_on date, active boolean not null default true, hol_weight int not null default 0, pool text not null default 'price');
alter table showdown.items add constraint items_pool_check check (pool in ('price', 'hol'));
alter table showdown.items add constraint items_pool_hol_not_active check (pool <> 'hol' or not active);
alter table showdown.items add constraint items_pool_price_no_hol check (pool <> 'price' or hol_weight = 0);
`);
const out = {};
for (const pass of [1, 2]) for (const f of files) await db.exec(fs.readFileSync(dir + '/' + f, 'utf8')); // twice = idempotent
const q = async (s) => (await db.query(s)).rows;
out.price = (await q("select count(*)::int n from showdown.items where pool='price' and active and hol_weight=0"))[0].n;
out.hol = (await q("select count(*)::int n from showdown.items where pool='hol' and not active and hol_weight=2"))[0].n;
out.total = (await q("select count(*)::int n from showdown.items"))[0].n;
// what lb_road_submit / submit_run(practice) does for a run of price items, and what the hol path does for hol items
out.roadJoinOk = (await q("select count(*)::int n from showdown.items i where i.pool='price' and i.active and i.id in ('v3-honeycrisp-apples-lb','v3-pound-of-ground-chuck','v3-apple-macbook-air')"))[0].n;
out.holJoinOk = (await q("select count(*)::int n from showdown.items i where i.pool='hol' and i.hol_weight>0 and i.id in ('v3-postcard-stamp','v3-senior-lifetime-pass','v3-registered-mail')"))[0].n;
out.holNotInRoad = (await q("select count(*)::int n from showdown.items i where i.pool='price' and i.id in ('v3-postcard-stamp','v3-senior-lifetime-pass')"))[0].n;
// the assertion block must fire if a hol row is missing
await db.exec("update showdown.items set pool='price', hol_weight=0 where id='v3-postcard-stamp'");
try { await db.exec(fs.readFileSync(dir + '/' + files[2], 'utf8')); out.assertFires = false; } catch (e) { out.assertFires = String(e.message).slice(0, 80); }
console.log(JSON.stringify(out));
