-- Daily Price Ladder: check as you go (David, Nov 22 2026 9:33 AM, t275u: "It needs to have a submit button, so you can
-- check as you're doing it, and each one thats wrong goes back and the right ones stay with the price revealed").
-- A submit may now leave steps empty (JSON null): only placed items are checked. Mirrors src/game/ladderRules.ts
-- scoreLadder + checkAttempts exactly:
--  * each submit = 6 entries (steps 1..6 bottom to top), each an id of the day's ladder or null; placed ids distinct
--  * locked steps keep their item; at least one item placed on an unlocked step; nothing after the game is over
--  * an item on its exact step locks on that submit; a submit with any placed item wrong costs 1 heart (per submit)
--  * 1..9 submits (each one locks a step or costs a heart: 6 steps + 3 hearts)
--  * points per step: locked on submit 1 / 2 / 3+ = 150 / 100 / 50; +100 only when all 6 locked on submit 1
-- Full 6-item submits (the previous rule, and app builds still cached) score exactly as before, except the fix below
-- (perfect bonus with unlocked steps). Same signature, so
-- leaderboard.submit_ladder / lb_ladder_submit and the grants are unchanged.
create or replace function leaderboard.ladder_score(p_answer text[], p_attempts jsonb, out steps int[], out bonus int, out lives int)
language plpgsql immutable set search_path = '' as $$
declare k int; i int; n int; a text[]; locked int[] := array[null, null, null, null, null, null]::int[]; wrong boolean; fresh boolean; over boolean := false;
  placed text[];
begin
  lives := 3;
  if p_answer is null or cardinality(p_answer) <> 6 then raise exception 'bad_run'; end if;
  if p_attempts is null or jsonb_typeof(p_attempts) <> 'array' then raise exception 'bad_run'; end if;
  n := jsonb_array_length(p_attempts);
  if n < 1 or n > 9 then raise exception 'bad_run'; end if;
  for k in 0 .. n - 1 loop
    if over then raise exception 'bad_run'; end if;
    if jsonb_typeof(p_attempts -> k) <> 'array' or jsonb_array_length(p_attempts -> k) <> 6
       or exists (select 1 from jsonb_array_elements(p_attempts -> k) e where jsonb_typeof(e) not in ('string', 'null')) then raise exception 'bad_run'; end if;
    a := array(select e #>> '{}' from jsonb_array_elements(p_attempts -> k) with ordinality u(e, o) order by o);
    placed := array(select x from unnest(a) x where x is not null);
    if exists (select 1 from unnest(placed) x where not (x = any (p_answer)))
       or (select count(distinct x) from unnest(placed) x) <> cardinality(placed) then raise exception 'bad_run'; end if;
    wrong := false; fresh := false;
    for i in 1 .. 6 loop
      if locked[i] is not null then
        if a[i] is distinct from p_answer[i] then raise exception 'bad_run'; end if;
      elsif a[i] is null then null;
      elsif a[i] = p_answer[i] then locked[i] := k + 1; fresh := true;
      else wrong := true; fresh := true;
      end if;
    end loop;
    if not fresh then raise exception 'bad_run'; end if; -- nothing placed on an open step
    if wrong then lives := lives - 1; end if;
    over := lives <= 0 or array_position(locked, null) is null;
  end loop;
  steps := array(select case when l is null then 0 when l = 1 then 150 when l = 2 then 100 else 50 end from unnest(locked) with ordinality u(l, o) order by o);
  -- coalesce inside: bool_and skips NULLs, so the old version paid +100 when the first submit locked some steps and the
  -- rest never locked (time ran out). The app never did; now the server matches.
  bonus := case when (select bool_and(coalesce(l = 1, false)) from unnest(locked) l) then 100 else 0 end;
end $$;
revoke all on function leaderboard.ladder_score(text[], jsonb) from public, anon, authenticated;
