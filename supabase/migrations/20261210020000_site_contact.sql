-- Contact form for pricelife.app/contact (AdSense overhaul, Dec 9 2026). Isolated schema; anon can only call the RPC.

create schema if not exists site;
revoke all on schema site from public, anon, authenticated;
create table if not exists site.contact_messages (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  topic text not null,
  name text,
  email text,
  message text not null,
  page text
);
alter table site.contact_messages enable row level security;
revoke all on site.contact_messages from public, anon, authenticated;
create or replace function public.site_contact_submit(p_topic text, p_name text, p_email text, p_message text, p_elapsed_ms integer, p_hp text, p_page text default null)
returns json language plpgsql security definer set search_path = site, pg_temp as $$
declare v_topic text := lower(coalesce(trim(p_topic), 'other')); v_msg text := trim(coalesce(p_message, '')); v_email text := nullif(trim(coalesce(p_email, '')), ''); v_name text := nullif(trim(coalesce(p_name, '')), '');
begin
  -- honeypot or too-fast: pretend success so bots learn nothing, store nothing
  if coalesce(p_hp, '') <> '' or coalesce(p_elapsed_ms, 0) < 4000 then return json_build_object('ok', true); end if;
  if v_topic not in ('bug','price','leaderboard','privacy','feedback','other') then v_topic := 'other'; end if;
  if length(v_msg) < 10 then return json_build_object('ok', false, 'error', 'too_short'); end if;
  if length(v_msg) > 4000 or length(coalesce(v_name,'')) > 80 or length(coalesce(v_email,'')) > 200 or length(coalesce(p_page,'')) > 200 then return json_build_object('ok', false, 'error', 'too_long'); end if;
  if v_email is not null and v_email !~* '^[^@\s]+@[^@\s]+\.[^@\s]+$' then return json_build_object('ok', false, 'error', 'bad_email'); end if;
  -- server-side rate limits (no IP is stored): 15 messages per 10 minutes site-wide, 200 per day, 3 per hour per email
  if (select count(*) from site.contact_messages where created_at > now() - interval '10 minutes') >= 15
     or (select count(*) from site.contact_messages where created_at > now() - interval '1 day') >= 200
     or (v_email is not null and (select count(*) from site.contact_messages where lower(email) = lower(v_email) and created_at > now() - interval '1 hour') >= 3)
  then return json_build_object('ok', false, 'error', 'rate_limited'); end if;
  if exists (select 1 from site.contact_messages where message = v_msg and created_at > now() - interval '1 day') then return json_build_object('ok', true); end if;
  -- retention: messages are deleted after 180 days
  delete from site.contact_messages where created_at < now() - interval '180 days';
  insert into site.contact_messages(topic, name, email, message, page) values (v_topic, v_name, v_email, v_msg, left(p_page, 200));
  return json_build_object('ok', true);
end $$;
revoke all on function public.site_contact_submit(text,text,text,text,integer,text,text) from public;
grant execute on function public.site_contact_submit(text,text,text,text,integer,text,text) to anon, authenticated;
