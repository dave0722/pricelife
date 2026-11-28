-- PriceLife save codes + multi-device identity (David, Nov 22 2026, 9:27–9:28 PM).
-- Do NOT apply until David says OK. Does not set secrets or deploy anything.
--
-- Why: a real player had to create a new leaderboard name after already creating one.
-- The anonymous device secret and the game save live in this origin's local storage.
-- www.pricelife.app, pricelife.app, *.workers.dev, and an iPhone Home Screen PWA vs a
-- Safari tab are different storage, so the app mints a new secret and asks for a new name.
-- If they retry their old name, the server marks it taken (name_status = 'taken').
--
-- This migration:
--   1. Lets more than one device secret belong to the same player (leaderboard.device_keys).
--   2. Adds a no-account save code (hash only; 10 unguessable chars) plus a progress snapshot
--      so Settings can restore name, fortune, rides, outfits and streak on another device.
--   3. Restore adopts the official server wealth (same seed clamp as lb_wealth_seed when the
--      target is unseeded; already-seeded wealth is never overwritten by the snapshot).
--
-- Client entry points (anon): public.lb_whoami, lb_save_code_issue, lb_save_publish, lb_save_restore.

-- ---------- 1. Several device secrets can be the same player ----------
create table if not exists leaderboard.device_keys (
  secret_hash bytea primary key check (octet_length(secret_hash) = 32),
  player_id uuid not null references leaderboard.players(id) on delete cascade,
  created_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now()
);
create index if not exists device_keys_player_idx on leaderboard.device_keys (player_id);

insert into leaderboard.device_keys (secret_hash, player_id, created_at, last_seen_at)
select secret_hash, id, created_at, last_seen_at from leaderboard.players
on conflict (secret_hash) do nothing;

alter table leaderboard.device_keys enable row level security;
revoke all on table leaderboard.device_keys from public, anon, authenticated;
grant all on table leaderboard.device_keys to service_role;

create or replace function leaderboard.me(p_secret text, p_create boolean default false) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare v uuid; h bytea; c int;
begin
  if p_secret is null or char_length(p_secret) < 32 or char_length(p_secret) > 128 then
    raise exception 'bad_identity';
  end if;
  h := extensions.digest(p_secret, 'sha256');

  select player_id into v from leaderboard.device_keys where secret_hash = h;
  if v is not null then
    update leaderboard.players set last_seen_at = now() where id = v and last_seen_at < now() - interval '10 minutes';
    update leaderboard.device_keys set last_seen_at = now() where secret_hash = h and last_seen_at < now() - interval '10 minutes';
    return v;
  end if;

  -- Older rows (secret_hash only on players) are linked on first sight.
  select id into v from leaderboard.players where secret_hash = h;
  if v is not null then
    insert into leaderboard.device_keys (secret_hash, player_id, created_at, last_seen_at)
    values (h, v, now(), now())
    on conflict (secret_hash) do update set last_seen_at = now();
    update leaderboard.players set last_seen_at = now() where id = v and last_seen_at < now() - interval '10 minutes';
    return v;
  end if;

  if not p_create then return null; end if;
  insert into leaderboard.signups as s (hour, n) values (date_trunc('hour', now()), 1)
  on conflict (hour) do update set n = s.n + 1 returning n into c;
  if c > 20000 then raise exception 'busy'; end if;
  insert into leaderboard.players (secret_hash) values (h)
  on conflict (secret_hash) do update set last_seen_at = now() returning id into v;
  insert into leaderboard.device_keys (secret_hash, player_id)
  values (h, v)
  on conflict (secret_hash) do update set last_seen_at = now();
  return v;
end $$;

-- ---------- 2. Save codes (hash only) + snapshot ----------
create table if not exists leaderboard.save_codes (
  player_id uuid primary key references leaderboard.players(id) on delete cascade,
  code_hash bytea not null unique check (octet_length(code_hash) = 32),
  created_at timestamptz not null default now(),
  snapshot jsonb,
  snapshot_at timestamptz
);

-- Failed / successful restore attempts, keyed by a hash (device secret or code), never an IP or name.
create table if not exists leaderboard.restore_rate (
  kind text not null check (kind in ('secret_fail', 'code_fail', 'secret_ok', 'code_ok', 'issue')),
  key_hash bytea not null check (octet_length(key_hash) = 32),
  window_start timestamptz not null default now(),
  n int not null default 0,
  primary key (kind, key_hash)
);

alter table leaderboard.save_codes enable row level security;
alter table leaderboard.restore_rate enable row level security;
revoke all on table leaderboard.save_codes from public, anon, authenticated;
revoke all on table leaderboard.restore_rate from public, anon, authenticated;
grant all on table leaderboard.save_codes to service_role;
grant all on table leaderboard.restore_rate to service_role;

create or replace function leaderboard.check_restore_rate(p_kind text, p_key bytea, p_max int, p_window interval) returns void
language plpgsql security definer set search_path = ''
as $$
declare r leaderboard.restore_rate;
begin
  insert into leaderboard.restore_rate as x (kind, key_hash, window_start, n) values (p_kind, p_key, now(), 1)
  on conflict (kind, key_hash) do update set
    n = case when x.window_start < now() - p_window then 1 else x.n + 1 end,
    window_start = case when x.window_start < now() - p_window then now() else x.window_start end
  returning * into r;
  if r.n > p_max then raise exception 'rate_limited'; end if;
end $$;

-- Alphabet: 32 chars, no 0/O/1/I (hard to misread). 10 chars ≈ 50 bits.
create or replace function leaderboard.normalize_code(p text) returns text
language sql immutable set search_path = ''
as $$
  select upper(regexp_replace(coalesce(p, ''), '[^A-Za-z0-9]', '', 'g'))
$$;

create or replace function leaderboard.code_hash(p text) returns bytea
language plpgsql immutable security definer set search_path = ''
as $$
declare n text := leaderboard.normalize_code(p);
begin
  if n is null or char_length(n) <> 10 or n !~ '^[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{10}$' then
    raise exception 'bad_code';
  end if;
  return extensions.digest(n, 'sha256');
end $$;

create or replace function leaderboard.new_save_code() returns text
language plpgsql security definer set search_path = ''
as $$
declare alphabet text := '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
declare raw bytea;
declare out text := '';
declare i int;
begin
  raw := extensions.gen_random_bytes(10);
  for i in 0..9 loop
    out := out || substr(alphabet, (get_byte(raw, i) % 32) + 1, 1);
  end loop;
  return out;
end $$;

create or replace function leaderboard.snapshot_ok(p jsonb) returns boolean
language sql immutable set search_path = ''
as $$
  select p is null
    or (jsonb_typeof(p) = 'object' and char_length(p::text) <= 24000)
$$;

-- Read-only: if this device secret already has a player, return their public profile + official wealth.
-- Never creates a row (so a first open does not register).
create or replace function leaderboard.whoami(p_secret text) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare me uuid;
begin
  me := leaderboard.me(p_secret, false);
  if me is null then return jsonb_build_object('registered', false); end if;
  return jsonb_build_object('registered', true, 'profile', leaderboard.profile_json(me))
    || coalesce(leaderboard.wealth_json(me), '{}'::jsonb);
end $$;

-- Publish (or refresh) the progress snapshot for this player's current save code. No new code is minted.
create or replace function leaderboard.publish_save(p_secret text, p_snapshot jsonb)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare me uuid;
begin
  me := leaderboard.me(p_secret, false);
  if me is null then raise exception 'not_registered'; end if;
  if not leaderboard.snapshot_ok(p_snapshot) then raise exception 'bad_snapshot'; end if;
  perform leaderboard.check_rate(me, 'save_publish', 30, interval '1 hour');
  update leaderboard.save_codes
     set snapshot = p_snapshot, snapshot_at = now()
   where player_id = me;
  if not found then
    return jsonb_build_object('ok', false, 'has_code', false);
  end if;
  return jsonb_build_object('ok', true, 'has_code', true, 'snapshot_at', now());
end $$;

-- Mint a new 10-character code (invalidates any previous one) and store the snapshot. Returns the plaintext once.
create or replace function leaderboard.issue_save_code(p_secret text, p_snapshot jsonb default null)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare me uuid;
declare code text;
declare h bytea;
declare i int;
begin
  me := leaderboard.me(p_secret, true);
  perform leaderboard.check_rate(me, 'save_issue', 8, interval '1 day');
  if p_snapshot is not null and not leaderboard.snapshot_ok(p_snapshot) then raise exception 'bad_snapshot'; end if;

  -- 8 tries in the unlikely event of a hash collision
  for i in 1..8 loop
    code := leaderboard.new_save_code();
    h := extensions.digest(code, 'sha256');
    begin
      insert into leaderboard.save_codes (player_id, code_hash, snapshot, snapshot_at)
      values (me, h, p_snapshot, case when p_snapshot is null then null else now() end)
      on conflict (player_id) do update
        set code_hash = excluded.code_hash,
            created_at = now(),
            snapshot = coalesce(excluded.snapshot, leaderboard.save_codes.snapshot),
            snapshot_at = case when excluded.snapshot is null then leaderboard.save_codes.snapshot_at else now() end;
      -- unique code_hash may still collide with another player
      exit;
    exception when unique_violation then
      if i = 8 then raise exception 'busy'; end if;
    end;
  end loop;

  return jsonb_build_object('code', code, 'has_code', true, 'created_at', now());
end $$;

-- Attach this device secret to the player who owns the code, and return profile + snapshot + official wealth.
create or replace function leaderboard.restore_save(p_secret text, p_code text)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  h bytea;
  ch bytea;
  me uuid;
  target uuid;
  n_dev int;
  prior uuid;
  w jsonb;
  prof jsonb;
  snap jsonb;
  seeded boolean;
  cap bigint;
  local_fortune bigint;
begin
  if p_secret is null or char_length(p_secret) < 32 or char_length(p_secret) > 128 then
    raise exception 'bad_identity';
  end if;
  h := extensions.digest(p_secret, 'sha256');

  -- Fail closed and don't leak whether a typo is a real code: same error, tight caps.
  -- Count only actual failures so a valid restore is not burned by the fail window.
  begin
    ch := leaderboard.code_hash(p_code);
  exception when others then
    perform leaderboard.check_restore_rate('secret_fail', h, 5, interval '1 hour');
    raise exception 'bad_code';
  end;

  select player_id, snapshot into target, snap from leaderboard.save_codes where code_hash = ch;
  if target is null then
    perform leaderboard.check_restore_rate('secret_fail', h, 5, interval '1 hour');
    perform leaderboard.check_restore_rate('code_fail', ch, 8, interval '1 hour');
    raise exception 'bad_code';
  end if;

  -- Successful restores: 8 / day / device and / code (stops a leaked code being used widely).
  perform leaderboard.check_restore_rate('secret_ok', h, 8, interval '1 day');
  perform leaderboard.check_restore_rate('code_ok', ch, 8, interval '1 day');

  select player_id into prior from leaderboard.device_keys where secret_hash = h;
  if prior is null then
    select id into prior from leaderboard.players where secret_hash = h;
  end if;

  if prior is not null and prior <> target then
    -- This browser already minted a new empty (or light) player; point it at the restored one.
    delete from leaderboard.device_keys where secret_hash = h;
  end if;

  if prior is null or prior <> target then
    select count(*) into n_dev from leaderboard.device_keys where player_id = target;
    if n_dev >= 8 then raise exception 'too_many'; end if;
    insert into leaderboard.device_keys (secret_hash, player_id)
    values (h, target)
    on conflict (secret_hash) do update set player_id = excluded.player_id, last_seen_at = now();
  end if;

  me := target;
  update leaderboard.players set last_seen_at = now() where id = me;

  -- Official wealth: never let the snapshot raise a seeded balance. If this player has not
  -- been seeded, apply the snapshot fortune once through the same clamp as lb_wealth_seed.
  insert into leaderboard.wealth (player_id) values (me) on conflict do nothing;
  select leaderboard.wealth_json(me), w.seeded into w, seeded
    from leaderboard.wealth w where w.player_id = me;
  if not coalesce(seeded, false) then
    local_fortune := 0;
    if snap is not null and (snap ? 'fortune') then
      begin local_fortune := greatest(0, floor((snap->>'fortune')::numeric)); exception when others then local_fortune := 0; end;
    end if;
    cap := leaderboard.plausible_wealth(me);
    update leaderboard.wealth
       set wealth = greatest(wealth, least(local_fortune, cap)),
           seeded = true,
           seed_local = local_fortune,
           seed_applied = least(local_fortune, cap),
           seeded_at = now(),
           updated_at = now()
     where player_id = me and seeded is not true;
    w := leaderboard.wealth_json(me);
  end if;

  prof := leaderboard.profile_json(me);
  return jsonb_build_object(
    'status', 'ok',
    'profile', prof,
    'snapshot', snap,
    'wealth', coalesce((w->>'wealth')::bigint, 0),
    'wealth_status', case when coalesce(seeded, false) then 'already' else 'seeded' end
  ) || coalesce(w, '{}'::jsonb);
end $$;

-- ---------- public wrappers ----------
create or replace function public.lb_whoami(p_secret text)
returns jsonb language sql security invoker set search_path = ''
as $$ select leaderboard.whoami(p_secret) $$;

create or replace function public.lb_save_code_issue(p_secret text, p_snapshot jsonb default null)
returns jsonb language sql security invoker set search_path = ''
as $$ select leaderboard.issue_save_code(p_secret, p_snapshot) $$;

create or replace function public.lb_save_publish(p_secret text, p_snapshot jsonb)
returns jsonb language sql security invoker set search_path = ''
as $$ select leaderboard.publish_save(p_secret, p_snapshot) $$;

create or replace function public.lb_save_restore(p_secret text, p_code text)
returns jsonb language sql security invoker set search_path = ''
as $$ select leaderboard.restore_save(p_secret, p_code) $$;

revoke all on function
  public.lb_whoami(text),
  public.lb_save_code_issue(text, jsonb),
  public.lb_save_publish(text, jsonb),
  public.lb_save_restore(text, text)
from public;
grant execute on function
  public.lb_whoami(text),
  public.lb_save_code_issue(text, jsonb),
  public.lb_save_publish(text, jsonb),
  public.lb_save_restore(text, text)
to anon, authenticated;
