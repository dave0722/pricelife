-- PriceLife push follow-up (David, Nov 23 2026, t402u).
-- Do NOT apply until David says OK.
--
-- Live diagnosis (read-only): push.subscriptions has 0 rows, the 10:05 AM ET
-- morning dispatch sent 0, and edge logs show 0 calls to /rest/v1/rpc/push_subscribe.
-- The prompt only appeared after a finished game (plus a Settings toggle), so most
-- phones never opted in. Separately, the public wrappers were SECURITY INVOKER
-- while schema "push" has no USAGE for anon/authenticated. Any future subscribe
-- would fail with "permission denied for schema push" and be swallowed by the
-- client. Leaderboard wrappers work because schema leaderboard grants USAGE;
-- push deliberately does not. Fix: make the three client wrappers SECURITY
-- DEFINER (owner postgres, empty search_path), like public.push_config.
-- Also revoke client execute on the dispatch wrappers (Supabase may re-grant
-- new public functions to anon after CREATE).

alter function public.push_subscribe(text, text, text, text, text) security definer;
alter function public.push_unsubscribe(text, text) security definer;
alter function public.push_played_daily(text) security definer;

alter function public.push_subscribe(text, text, text, text, text) set search_path = '';
alter function public.push_unsubscribe(text, text) set search_path = '';
alter function public.push_played_daily(text) set search_path = '';

revoke all on function
  push.subscribe(text, text, text, text, text),
  push.unsubscribe(text, text),
  push.played_daily(text)
from public, anon, authenticated;

revoke all on function
  public.push_due(text, text, integer),
  public.push_gone(text),
  public.push_dispatch_begin(text),
  public.push_dispatch_finish(text, integer, integer, integer)
from public, anon, authenticated;

grant execute on function
  public.push_subscribe(text, text, text, text, text),
  public.push_unsubscribe(text, text),
  public.push_played_daily(text)
to anon, authenticated;

grant execute on function
  public.push_due(text, text, integer),
  public.push_gone(text),
  public.push_dispatch_begin(text),
  public.push_dispatch_finish(text, integer, integer, integer)
to service_role;
