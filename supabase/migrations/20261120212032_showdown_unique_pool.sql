-- Rule change (David, Nov 20 2026, 4:09 PM): items must NEVER repeat within a 1v1. This replaces the earlier
-- "repeat the items in a new order" rule (20261120210803_showdown_repeat_items).
-- * The pool is now several hundred real products priced from US retailer listings (source columns below).
-- * Each match draws SD_PER_MATCH = 300 DIFFERENT items (seeded order + seeded option variant), identical for both players.
--   300 > the most anyone can answer: the server enforces >= 0.5 s between answers (SERVER_PAUSE_MS.exact) and accepts
--   answers for 120 s + 1.5 s grace, i.e. at most floor(121.5 / 0.5) + 1 = 244 answers, so nobody runs out.
-- * A unique (match_id, item_id) index makes a repeat impossible at the database level.
-- * Items are deactivated, never deleted, so older matches keep their rounds.
alter table showdown.items add column if not exists active boolean not null default true;
alter table showdown.items add column if not exists listing text;
alter table showdown.items add column if not exists seller text;
alter table showdown.items add column if not exists url text;
alter table showdown.items add column if not exists checked_on date;

-- DB-level guarantee: an item can appear at most once per match. The only matches that ever held repeats are 10 test
-- matches made under the short-lived repeat rule (Nov 20, 4:09 PM ET); they are excluded by id and left untouched.
create unique index if not exists match_rounds_no_repeat on showdown.match_rounds (match_id, item_id)
  where match_id <> all ('{0c3c0545-5bdb-4613-b678-ac611ddcd314,2d293402-e12c-4672-9edd-85bdc8e5db6c,4299256c-2902-497e-9315-e2d1354a454b,4f8aa371-90dd-4615-a54f-3a7ea63dd1db,5a672854-b010-4983-87ea-7d4f12b8c258,5ee19270-a694-413a-ae69-157f5cf96329,6b79b637-6eab-4f51-872f-4a4d870e1e35,c22b2738-8539-4364-8b39-729396df8a49,d1c79085-19bb-44bb-8088-dfd772509d32,e0eac028-ebe8-4c64-8dc0-33a5ccac2cec}'::uuid[]);

create or replace function showdown.create_match(p_secret text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid := showdown.me(p_secret); pl showdown.players; v_code text; v_id uuid; v_seed bigint; nvar int; n int; i int;
  alphabet constant text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  per_match constant int := 300;
begin
  select * into pl from showdown.players where id = me;
  update showdown.matches set status = 'expired' where host_id = me and status in ('waiting', 'ready') and expires_at < now();
  if (select count(*) from showdown.matches where host_id = me and status in ('waiting', 'ready')) >= 5 then raise exception 'too_many_open'; end if;
  loop
    v_code := '';
    for i in 1..6 loop v_code := v_code || substr(alphabet, 1 + floor(random() * 31)::int, 1); end loop;
    exit when not exists (select 1 from showdown.matches where code = v_code);
  end loop;
  v_seed := floor(random() * 2147483647)::bigint;
  select least(per_match, count(*))::int into n from showdown.items where active;
  if n < 1 then raise exception 'no_items'; end if;
  insert into showdown.matches (code, seed, item_count, host_id) values (v_code, v_seed, n, me) returning id into v_id;
  -- identical questions for both players; each active item at most once (seeded shuffle, first n), seeded option variant
  insert into showdown.match_rounds (match_id, idx, item_id, options, correct_index)
  select v_id, s.idx, s.id, c.options, c.correct_index
  from (
    select it.id, (row_number() over (order by md5(v_seed::text || ':' || it.id)) - 1)::int as idx,
      (select count(*) from showdown.item_choices x where x.item_id = it.id)::int as nv
    from showdown.items it where it.active
  ) s
  join showdown.item_choices c on c.item_id = s.id
    and c.variant = (('x' || substr(md5(v_seed::text || '/' || s.id), 1, 7))::bit(28)::int % s.nv)
  where s.idx < n;
  insert into showdown.match_players (match_id, player_id, role, name, character_id)
  values (v_id, me, 'host', pl.name, pl.character_id);
  return showdown.state_json(v_id, me);
end $$;
