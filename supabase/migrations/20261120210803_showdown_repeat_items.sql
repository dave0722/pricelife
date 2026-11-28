-- Rule (David, Nov 20 4:07 PM): if a player runs out of items before the 2 minutes end, the items repeat in a new order.
-- Winner rule unchanged: most right answers, then points, then a draw.
create or replace function showdown.create_match(p_secret text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid := showdown.me(p_secret); pl showdown.players; v_code text; v_id uuid; v_seed bigint; nvar int; i int;
  alphabet constant text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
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
  select count(*) into nvar from showdown.item_choices where item_id = (select min(id) from showdown.items);
  insert into showdown.matches (code, seed, item_count, host_id)
  values (v_code, v_seed, (select count(*) from showdown.items) * 4, me) returning id into v_id;
  -- identical questions for both players: item order and each item's option variant come from the match seed.
  -- Out of items before the 2 minutes are up? The catalog REPEATS in a new order (David, Nov 20 4:07 PM): 4 cycles,
  -- each a fresh seeded shuffle with fresh option variants (more than anyone can answer in 120 s at the enforced pace).
  insert into showdown.match_rounds (match_id, idx, item_id, options, correct_index)
  select v_id,
    (cy.k * n.cnt + row_number() over (partition by cy.k order by md5(v_seed::text || ':' || cy.k || ':' || it.id)) - 1)::int,
    it.id, c.options, c.correct_index
  from generate_series(0, 3) as cy(k)
  cross join (select count(*)::int as cnt from showdown.items) n
  cross join showdown.items it
  join showdown.item_choices c on c.item_id = it.id
    and c.variant = (('x' || substr(md5(v_seed::text || '/' || cy.k || '/' || it.id), 1, 7))::bit(28)::int % nvar);
  insert into showdown.match_players (match_id, player_id, role, name, character_id)
  values (v_id, me, 'host', pl.name, pl.character_id);
  return showdown.state_json(v_id, me);
end $$;
