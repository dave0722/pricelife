-- PriceLife SERVER-AUTHORITATIVE WEALTH (David, Nov 21 2026 11:26 PM, option B: "the server keeps each player's wealth and
-- earnings so the leaderboard is always up to date"). Additive; everything lives in the private "leaderboard" schema
-- (RLS on, no policies, no table grants). Clients only call the public.lb_* wrappers below. Game stats only: no PII, no
-- analytics, no device data - rows are keyed to the existing anonymous leaderboard player (SHA-256 of the device secret).
--
-- The server recomputes every payout with the app's formulas (src/game/tiers.ts, payouts.ts, state.ts, showdown/payout.ts):
--   gain per answer = round(points x $1,000 x tier multiplier x (Daily ? 2 : 1) x combo), then the one-ride cap
--   (capFortuneGain: a gain never lifts wealth past the ride after next). Arithmetic is float8 (IEEE double, like JS) and
--   rounding is floor(x + 0.5) (= JS Math.round for positive values) so server and app agree to the dollar.
--   Daily      credited by a trigger when leaderboard.daily gets the (already server-checked) run; the 2x reward re-credits it.
--   Practice   server-scored from item ids + picked prices against showdown.items (price pool); x0.5 for the first 3
--              practice runs of the NY day, x0.15 after; drawn from the shared daily pot.
--   Archive    per-question points (same validation as the Daily), x1, from the pot.
--   High/Low   server-scored from the item chain + higher/lower picks against showdown.items (hol pool); each right
--              answer pays (10 + 2 per streak step, max 30) x 0.5 points, from the pot.
--   1v1        read from the finished showdown match itself (server-scored): price = my score, High/Low = round(right x 7.5);
--              at most 5 paid 1v1s per NY day.
--   Challenges today's 3 server-known challenges only, once each, with server checks of the metric where the server has the
--              data; reward = round(base x tier multiplier), capped.
--   Pot        practice + archive + solo High/Low share 1,200 paid points per NY day (BONUS_PLAY_CAP_POINTS).
-- Earned today / this week / all time count server credits (the one-time seed below is not "earned").
-- Seed: an existing player's local wealth is accepted ONCE, clamped to what their server-recorded Daily history (plus a
-- generous daily allowance for the capped modes) could have produced.

create table leaderboard.wealth (
  player_id uuid primary key references leaderboard.players(id) on delete cascade,
  wealth bigint not null default 0 check (wealth >= 0),
  earned bigint not null default 0 check (earned >= 0),
  seeded boolean not null default false,
  seed_local bigint,
  seed_applied bigint,
  seeded_at timestamptz,
  updated_at timestamptz not null default now()
);
create index wealth_board_idx on leaderboard.wealth (wealth desc, updated_at);

create table leaderboard.wealth_days (
  player_id uuid not null references leaderboard.players(id) on delete cascade,
  day date not null,
  earned bigint not null default 0,
  pot double precision not null default 0 check (pot >= 0 and pot <= 1200),
  sd_paid int not null default 0,
  practice_runs int not null default 0,
  updated_at timestamptz not null default now(),
  primary key (player_id, day)
);
create index wealth_days_board_idx on leaderboard.wealth_days (day, earned desc, updated_at);

create table leaderboard.wealth_weeks (
  player_id uuid not null references leaderboard.players(id) on delete cascade,
  week date not null,
  earned bigint not null default 0,
  updated_at timestamptz not null default now(),
  primary key (player_id, week)
);
create index wealth_weeks_board_idx on leaderboard.wealth_weeks (week, earned desc, updated_at);

-- One row per credited thing (idempotency + the day's run log the challenge checks read). detail holds game stats only.
create table leaderboard.wealth_events (
  player_id uuid not null references leaderboard.players(id) on delete cascade,
  kind text not null check (kind in ('daily', 'daily2x', 'practice', 'archive', 'hol', 'match', 'challenge', 'seed')),
  ref text not null check (char_length(ref) between 1 and 80),
  day date not null,
  points int not null default 0,
  earned bigint not null default 0,
  detail jsonb,
  at timestamptz not null default now(),
  primary key (player_id, kind, ref)
);
create index wealth_events_day_idx on leaderboard.wealth_events (player_id, day);

-- Server start stamps for practice / archive / High/Low runs (timing check when the run started online).
create table leaderboard.run_starts (
  player_id uuid not null references leaderboard.players(id) on delete cascade,
  run_id uuid not null,
  mode text not null check (mode in ('practice', 'archive', 'hol')),
  started_at timestamptz not null default now(),
  primary key (player_id, run_id)
);

-- Daily Challenges, generated from src/game/challenges.ts (tests/unit/wealthLedger.test.ts keeps them identical).
create table leaderboard.challenge_defs (
  id text primary key,
  tier text not null check (tier in ('easy', 'medium', 'hard')),
  metric text not null,
  target int not null,
  reward int not null check (reward > 0)
);
create table leaderboard.challenge_days (day date primary key, ids text[] not null);

alter table leaderboard.wealth enable row level security;
alter table leaderboard.wealth_days enable row level security;
alter table leaderboard.wealth_weeks enable row level security;
alter table leaderboard.wealth_events enable row level security;
alter table leaderboard.run_starts enable row level security;
alter table leaderboard.challenge_defs enable row level security;
alter table leaderboard.challenge_days enable row level security;
revoke all on leaderboard.wealth, leaderboard.wealth_days, leaderboard.wealth_weeks, leaderboard.wealth_events,
  leaderboard.run_starts, leaderboard.challenge_defs, leaderboard.challenge_days from public, anon, authenticated;

insert into leaderboard.challenge_defs (id, tier, metric, target, reward) values
  ('rounds5','easy','rounds',5,25000),
  ('rounds10','easy','rounds',10,30000),
  ('practice1','easy','practice',1,25000),
  ('daily1','easy','dailyDone',1,40000),
  ('share1','easy','shares',1,25000),
  ('sd1','easy','sdPlayed',1,40000),
  ('right3','easy','right',3,30000),
  ('easy3','easy','easy',3,25000),
  ('everyday3','easy','cat:everyday',3,30000),
  ('home2','easy','cat:home',2,30000),
  ('runs2','easy','runs',2,35000),
  ('quick1','easy','quick',1,30000),
  ('right8','medium','right',8,60000),
  ('streak3','medium','streak',3,50000),
  ('medium3','medium','medium',3,60000),
  ('hard2','medium','hard',2,75000),
  ('tech1','medium','cat:tech',1,50000),
  ('fashion1','medium','cat:fashion',1,50000),
  ('vehicles1','medium','cat:vehicles',1,60000),
  ('wild2','medium','cat:wild',2,70000),
  ('practice2','medium','practice',2,50000),
  ('score400','medium','bestRun',400,70000),
  ('quick3','medium','quick',3,70000),
  ('rounds20','medium','rounds',20,60000),
  ('score600','hard','bestRun',600,120000),
  ('score800','hard','bestRun',800,150000),
  ('ace','hard','aces',1,150000),
  ('streak5','hard','streak',5,100000),
  ('streak7','hard','streak',7,140000),
  ('hard4','hard','hard',4,120000),
  ('luxury1','hard','cat:luxury',1,100000),
  ('records1','hard','cat:records',1,100000),
  ('right15','hard','right',15,120000),
  ('sdWin1','hard','sdWins',1,120000),
  ('sd3','hard','sdPlayed',3,100000),
  ('vehicles2','hard','cat:vehicles',2,120000);
insert into leaderboard.challenge_days (day, ids) values
  ('2026-11-19','{practice1,rounds20,score800}'),
  ('2026-11-20','{sd1,right8,records1}'),
  ('2026-11-21','{easy3,quick3,right15}'),
  ('2026-11-22','{runs2,wild2,vehicles2}'),
  ('2026-11-23','{rounds5,hard2,score600}'),
  ('2026-11-24','{sd1,rounds20,records1}'),
  ('2026-11-25','{quick1,right8,score800}'),
  ('2026-11-26','{everyday3,medium3,streak5}'),
  ('2026-11-27','{right3,score400,streak7}'),
  ('2026-11-28','{home2,tech1,sdWin1}'),
  ('2026-11-29','{share1,streak3,ace}'),
  ('2026-11-30','{rounds10,fashion1,luxury1}'),
  ('2026-12-01','{daily1,vehicles1,hard4}'),
  ('2026-12-02','{practice1,practice2,sd3}'),
  ('2026-12-03','{everyday3,rounds20,streak5}'),
  ('2026-12-04','{quick1,wild2,sdWin1}'),
  ('2026-12-05','{sd1,score400,vehicles2}'),
  ('2026-12-06','{rounds10,fashion1,sd3}'),
  ('2026-12-07','{daily1,vehicles1,ace}'),
  ('2026-12-08','{easy3,practice2,right15}'),
  ('2026-12-09','{right3,hard2,hard4}'),
  ('2026-12-10','{home2,streak3,streak7}'),
  ('2026-12-11','{share1,tech1,luxury1}'),
  ('2026-12-12','{practice1,medium3,records1}'),
  ('2026-12-13','{runs2,right8,score600}'),
  ('2026-12-14','{rounds5,quick3,score800}'),
  ('2026-12-15','{right3,vehicles1,vehicles2}'),
  ('2026-12-16','{everyday3,streak3,streak5}'),
  ('2026-12-17','{sd1,score400,hard4}'),
  ('2026-12-18','{runs2,quick3,score800}'),
  ('2026-12-19','{rounds5,tech1,records1}'),
  ('2026-12-20','{rounds10,fashion1,score600}'),
  ('2026-12-21','{quick1,right8,sd3}'),
  ('2026-12-22','{daily1,hard2,streak7}'),
  ('2026-12-23','{share1,medium3,luxury1}'),
  ('2026-12-24','{easy3,wild2,ace}'),
  ('2026-12-25','{home2,rounds20,sdWin1}'),
  ('2026-12-26','{practice1,practice2,right15}'),
  ('2026-12-27','{rounds5,fashion1,score600}'),
  ('2026-12-28','{sd1,medium3,vehicles2}'),
  ('2026-12-29','{rounds10,vehicles1,score800}'),
  ('2026-12-30','{home2,practice2,right15}'),
  ('2026-12-31','{easy3,wild2,ace}'),
  ('2027-01-01','{runs2,tech1,records1}'),
  ('2027-01-02','{practice1,rounds20,hard4}'),
  ('2027-01-03','{share1,right8,sdWin1}'),
  ('2027-01-04','{daily1,hard2,sd3}'),
  ('2027-01-05','{quick1,quick3,luxury1}'),
  ('2027-01-06','{right3,streak3,streak7}'),
  ('2027-01-07','{everyday3,score400,streak5}'),
  ('2027-01-08','{rounds10,wild2,sd3}'),
  ('2027-01-09','{practice1,tech1,score600}'),
  ('2027-01-10','{home2,fashion1,right15}'),
  ('2027-01-11','{runs2,streak3,streak5}'),
  ('2027-01-12','{easy3,quick3,streak7}'),
  ('2027-01-13','{quick1,right8,sdWin1}'),
  ('2027-01-14','{right3,medium3,luxury1}'),
  ('2027-01-15','{daily1,vehicles1,vehicles2}'),
  ('2027-01-16','{sd1,hard2,records1}'),
  ('2027-01-17','{everyday3,score400,hard4}'),
  ('2027-01-18','{share1,rounds20,ace}'),
  ('2027-01-19','{rounds5,practice2,score800}'),
  ('2027-01-20','{easy3,streak3,score600}'),
  ('2027-01-21','{home2,right8,streak7}'),
  ('2027-01-22','{rounds10,medium3,luxury1}'),
  ('2027-01-23','{runs2,rounds20,vehicles2}'),
  ('2027-01-24','{right3,tech1,hard4}'),
  ('2027-01-25','{share1,fashion1,ace}'),
  ('2027-01-26','{quick1,practice2,score800}'),
  ('2027-01-27','{sd1,quick3,sdWin1}'),
  ('2027-01-28','{everyday3,hard2,streak5}'),
  ('2027-01-29','{practice1,vehicles1,sd3}'),
  ('2027-01-30','{daily1,score400,right15}'),
  ('2027-01-31','{rounds5,wild2,records1}'),
  ('2027-02-01','{everyday3,hard2,vehicles2}'),
  ('2027-02-02','{quick1,right8,sdWin1}'),
  ('2027-02-03','{rounds10,tech1,score600}'),
  ('2027-02-04','{rounds5,vehicles1,records1}'),
  ('2027-02-05','{right3,practice2,streak7}'),
  ('2027-02-06','{daily1,fashion1,hard4}'),
  ('2027-02-07','{share1,score400,score800}'),
  ('2027-02-08','{easy3,streak3,ace}'),
  ('2027-02-09','{home2,wild2,luxury1}'),
  ('2027-02-10','{sd1,rounds20,right15}'),
  ('2027-02-11','{practice1,quick3,streak5}'),
  ('2027-02-12','{runs2,medium3,sd3}'),
  ('2027-02-13','{quick1,vehicles1,score600}'),
  ('2027-02-14','{easy3,hard2,vehicles2}'),
  ('2027-02-15','{right3,fashion1,luxury1}'),
  ('2027-02-16','{rounds10,medium3,sdWin1}'),
  ('2027-02-17','{practice1,rounds20,ace}'),
  ('2027-02-18','{everyday3,quick3,streak5}'),
  ('2027-02-19','{sd1,streak3,streak7}'),
  ('2027-02-20','{daily1,right8,records1}'),
  ('2027-02-21','{share1,tech1,sd3}'),
  ('2027-02-22','{home2,practice2,score800}'),
  ('2027-02-23','{rounds5,wild2,right15}'),
  ('2027-02-24','{runs2,score400,hard4}'),
  ('2027-02-25','{right3,hard2,score600}'),
  ('2027-02-26','{everyday3,quick3,streak5}'),
  ('2027-02-27','{sd1,right8,luxury1}'),
  ('2027-02-28','{runs2,wild2,sd3}'),
  ('2027-03-01','{share1,streak3,ace}'),
  ('2027-03-02','{home2,score400,records1}'),
  ('2027-03-03','{daily1,practice2,streak7}'),
  ('2027-03-04','{rounds5,fashion1,score800}'),
  ('2027-03-05','{practice1,rounds20,vehicles2}'),
  ('2027-03-06','{easy3,vehicles1,sdWin1}'),
  ('2027-03-07','{quick1,tech1,hard4}'),
  ('2027-03-08','{rounds10,medium3,right15}'),
  ('2027-03-09','{everyday3,streak3,score800}'),
  ('2027-03-10','{sd1,practice2,vehicles2}'),
  ('2027-03-11','{daily1,hard2,sd3}'),
  ('2027-03-12','{easy3,fashion1,right15}'),
  ('2027-03-13','{practice1,rounds20,ace}'),
  ('2027-03-14','{share1,quick3,hard4}'),
  ('2027-03-15','{runs2,score400,streak5}'),
  ('2027-03-16','{quick1,vehicles1,score600}'),
  ('2027-03-17','{rounds5,right8,sdWin1}'),
  ('2027-03-18','{rounds10,tech1,luxury1}'),
  ('2027-03-19','{home2,medium3,records1}'),
  ('2027-03-20','{right3,wild2,streak7}'),
  ('2027-03-21','{everyday3,rounds20,sdWin1}'),
  ('2027-03-22','{share1,score400,right15}'),
  ('2027-03-23','{sd1,quick3,vehicles2}'),
  ('2027-03-24','{quick1,wild2,score800}'),
  ('2027-03-25','{easy3,vehicles1,score600}'),
  ('2027-03-26','{runs2,medium3,records1}'),
  ('2027-03-27','{rounds5,hard2,luxury1}'),
  ('2027-03-28','{home2,practice2,ace}'),
  ('2027-03-29','{practice1,tech1,sd3}'),
  ('2027-03-30','{rounds10,fashion1,streak7}'),
  ('2027-03-31','{right3,streak3,streak5}'),
  ('2027-04-01','{daily1,right8,hard4}'),
  ('2027-04-02','{rounds5,quick3,ace}'),
  ('2027-04-03','{sd1,vehicles1,score600}'),
  ('2027-04-04','{quick1,wild2,score800}'),
  ('2027-04-05','{right3,streak3,right15}'),
  ('2027-04-06','{everyday3,fashion1,sdWin1}'),
  ('2027-04-07','{runs2,right8,records1}'),
  ('2027-04-08','{daily1,practice2,hard4}'),
  ('2027-04-09','{home2,medium3,vehicles2}'),
  ('2027-04-10','{easy3,score400,sd3}'),
  ('2027-04-11','{practice1,hard2,streak5}'),
  ('2027-04-12','{rounds10,tech1,streak7}'),
  ('2027-04-13','{share1,rounds20,luxury1}'),
  ('2027-04-14','{runs2,score400,score800}'),
  ('2027-04-15','{easy3,right8,sdWin1}'),
  ('2027-04-16','{right3,vehicles1,right15}'),
  ('2027-04-17','{daily1,rounds20,streak7}'),
  ('2027-04-18','{rounds10,quick3,hard4}'),
  ('2027-04-19','{everyday3,practice2,ace}'),
  ('2027-04-20','{share1,medium3,records1}'),
  ('2027-04-21','{rounds5,streak3,luxury1}'),
  ('2027-04-22','{home2,fashion1,sd3}'),
  ('2027-04-23','{practice1,hard2,vehicles2}'),
  ('2027-04-24','{quick1,wild2,score600}'),
  ('2027-04-25','{sd1,tech1,streak5}'),
  ('2027-04-26','{rounds10,vehicles1,score800}'),
  ('2027-04-27','{right3,score400,ace}'),
  ('2027-04-28','{daily1,streak3,luxury1}'),
  ('2027-04-29','{practice1,wild2,score600}'),
  ('2027-04-30','{rounds5,tech1,right15}'),
  ('2027-05-01','{easy3,fashion1,vehicles2}'),
  ('2027-05-02','{everyday3,medium3,streak7}'),
  ('2027-05-03','{home2,right8,hard4}'),
  ('2027-05-04','{runs2,practice2,sd3}'),
  ('2027-05-05','{quick1,rounds20,sdWin1}'),
  ('2027-05-06','{share1,quick3,records1}'),
  ('2027-05-07','{sd1,hard2,streak5}'),
  ('2027-05-08','{practice1,tech1,score600}'),
  ('2027-05-09','{rounds10,vehicles1,streak7}'),
  ('2027-05-10','{right3,medium3,luxury1}'),
  ('2027-05-11','{sd1,fashion1,sdWin1}'),
  ('2027-05-12','{runs2,quick3,records1}'),
  ('2027-05-13','{share1,hard2,streak5}'),
  ('2027-05-14','{quick1,wild2,score800}'),
  ('2027-05-15','{easy3,streak3,hard4}'),
  ('2027-05-16','{rounds5,practice2,right15}'),
  ('2027-05-17','{everyday3,rounds20,vehicles2}'),
  ('2027-05-18','{home2,right8,sd3}'),
  ('2027-05-19','{daily1,score400,ace}'),
  ('2027-05-20','{practice1,practice2,score600}'),
  ('2027-05-21','{sd1,vehicles1,streak5}'),
  ('2027-05-22','{right3,medium3,luxury1}'),
  ('2027-05-23','{home2,rounds20,sdWin1}'),
  ('2027-05-24','{easy3,streak3,right15}'),
  ('2027-05-25','{runs2,hard2,hard4}'),
  ('2027-05-26','{daily1,fashion1,ace}'),
  ('2027-05-27','{rounds10,quick3,records1}'),
  ('2027-05-28','{rounds5,score400,score800}'),
  ('2027-05-29','{quick1,wild2,vehicles2}'),
  ('2027-05-30','{share1,tech1,sd3}'),
  ('2027-05-31','{everyday3,right8,streak7}'),
  ('2027-06-01','{easy3,fashion1,score800}'),
  ('2027-06-02','{sd1,vehicles1,hard4}'),
  ('2027-06-03','{right3,practice2,score600}'),
  ('2027-06-04','{everyday3,right8,sdWin1}'),
  ('2027-06-05','{rounds10,rounds20,luxury1}'),
  ('2027-06-06','{runs2,tech1,records1}'),
  ('2027-06-07','{daily1,wild2,streak7}'),
  ('2027-06-08','{rounds5,streak3,vehicles2}'),
  ('2027-06-09','{share1,hard2,right15}'),
  ('2027-06-10','{practice1,medium3,ace}'),
  ('2027-06-11','{home2,quick3,sd3}'),
  ('2027-06-12','{quick1,score400,streak5}'),
  ('2027-06-13','{rounds5,vehicles1,score600}'),
  ('2027-06-14','{daily1,rounds20,sdWin1}'),
  ('2027-06-15','{share1,wild2,luxury1}'),
  ('2027-06-16','{home2,quick3,ace}'),
  ('2027-06-17','{right3,fashion1,vehicles2}'),
  ('2027-06-18','{everyday3,score400,right15}'),
  ('2027-06-19','{sd1,right8,score800}'),
  ('2027-06-20','{rounds10,hard2,sd3}'),
  ('2027-06-21','{practice1,tech1,streak5}'),
  ('2027-06-22','{easy3,streak3,hard4}'),
  ('2027-06-23','{quick1,medium3,records1}'),
  ('2027-06-24','{runs2,practice2,streak7}'),
  ('2027-06-25','{home2,right8,score800}'),
  ('2027-06-26','{rounds10,fashion1,sd3}'),
  ('2027-06-27','{everyday3,score400,luxury1}'),
  ('2027-06-28','{quick1,medium3,streak7}'),
  ('2027-06-29','{daily1,rounds20,sdWin1}'),
  ('2027-06-30','{sd1,streak3,streak5}'),
  ('2027-07-01','{practice1,tech1,ace}'),
  ('2027-07-02','{runs2,hard2,records1}'),
  ('2027-07-03','{rounds5,quick3,right15}'),
  ('2027-07-04','{share1,vehicles1,hard4}'),
  ('2027-07-05','{easy3,practice2,score600}'),
  ('2027-07-06','{right3,wild2,vehicles2}'),
  ('2027-07-07','{daily1,quick3,records1}'),
  ('2027-07-08','{practice1,fashion1,ace}'),
  ('2027-07-09','{everyday3,medium3,right15}'),
  ('2027-07-10','{share1,vehicles1,sd3}'),
  ('2027-07-11','{right3,rounds20,luxury1}'),
  ('2027-07-12','{sd1,practice2,vehicles2}'),
  ('2027-07-13','{rounds5,streak3,sdWin1}'),
  ('2027-07-14','{rounds10,wild2,score600}'),
  ('2027-07-15','{easy3,right8,hard4}'),
  ('2027-07-16','{runs2,score400,streak5}'),
  ('2027-07-17','{quick1,hard2,score800}'),
  ('2027-07-18','{home2,tech1,streak7}'),
  ('2027-07-19','{everyday3,vehicles1,hard4}'),
  ('2027-07-20','{daily1,wild2,luxury1}'),
  ('2027-07-21','{rounds10,streak3,ace}'),
  ('2027-07-22','{home2,rounds20,score800}'),
  ('2027-07-23','{share1,hard2,vehicles2}'),
  ('2027-07-24','{rounds5,medium3,streak5}'),
  ('2027-07-25','{practice1,right8,sdWin1}'),
  ('2027-07-26','{quick1,practice2,score600}'),
  ('2027-07-27','{right3,score400,right15}'),
  ('2027-07-28','{sd1,quick3,sd3}'),
  ('2027-07-29','{easy3,fashion1,streak7}'),
  ('2027-07-30','{runs2,tech1,records1}'),
  ('2027-07-31','{practice1,rounds20,sdWin1}'),
  ('2027-08-01','{share1,streak3,score600}'),
  ('2027-08-02','{right3,wild2,vehicles2}'),
  ('2027-08-03','{runs2,tech1,score800}'),
  ('2027-08-04','{daily1,quick3,ace}'),
  ('2027-08-05','{everyday3,fashion1,records1}'),
  ('2027-08-06','{quick1,right8,right15}'),
  ('2027-08-07','{rounds10,vehicles1,sd3}'),
  ('2027-08-08','{easy3,score400,streak5}'),
  ('2027-08-09','{rounds5,hard2,streak7}'),
  ('2027-08-10','{home2,practice2,luxury1}'),
  ('2027-08-11','{sd1,medium3,hard4}'),
  ('2027-08-12','{everyday3,tech1,records1}'),
  ('2027-08-13','{right3,streak3,vehicles2}'),
  ('2027-08-14','{rounds10,fashion1,score800}'),
  ('2027-08-15','{daily1,practice2,streak7}'),
  ('2027-08-16','{runs2,hard2,score600}'),
  ('2027-08-17','{rounds5,rounds20,streak5}'),
  ('2027-08-18','{practice1,vehicles1,right15}'),
  ('2027-08-19','{share1,medium3,sd3}'),
  ('2027-08-20','{sd1,right8,luxury1}'),
  ('2027-08-21','{home2,wild2,ace}'),
  ('2027-08-22','{easy3,score400,hard4}'),
  ('2027-08-23','{quick1,quick3,sdWin1}'),
  ('2027-08-24','{runs2,practice2,score800}'),
  ('2027-08-25','{right3,medium3,records1}'),
  ('2027-08-26','{practice1,streak3,sd3}'),
  ('2027-08-27','{quick1,quick3,ace}'),
  ('2027-08-28','{daily1,wild2,streak7}'),
  ('2027-08-29','{home2,tech1,right15}'),
  ('2027-08-30','{rounds5,rounds20,vehicles2}'),
  ('2027-08-31','{easy3,vehicles1,score600}'),
  ('2027-09-01','{everyday3,score400,streak5}'),
  ('2027-09-02','{share1,fashion1,luxury1}'),
  ('2027-09-03','{rounds10,hard2,sdWin1}'),
  ('2027-09-04','{sd1,right8,hard4}'),
  ('2027-09-05','{easy3,rounds20,score600}'),
  ('2027-09-06','{runs2,quick3,streak5}'),
  ('2027-09-07','{home2,practice2,records1}'),
  ('2027-09-08','{share1,vehicles1,sdWin1}'),
  ('2027-09-09','{sd1,medium3,luxury1}'),
  ('2027-09-10','{rounds5,tech1,sd3}'),
  ('2027-09-11','{quick1,right8,vehicles2}'),
  ('2027-09-12','{daily1,streak3,score800}'),
  ('2027-09-13','{right3,score400,streak7}'),
  ('2027-09-14','{rounds10,hard2,right15}'),
  ('2027-09-15','{practice1,fashion1,ace}'),
  ('2027-09-16','{everyday3,wild2,hard4}'),
  ('2027-09-17','{home2,rounds20,records1}'),
  ('2027-09-18','{right3,medium3,sd3}'),
  ('2027-09-19','{sd1,right8,vehicles2}'),
  ('2027-09-20','{practice1,hard2,luxury1}'),
  ('2027-09-21','{rounds10,wild2,ace}'),
  ('2027-09-22','{daily1,score400,streak5}'),
  ('2027-09-23','{easy3,tech1,streak7}'),
  ('2027-09-24','{quick1,vehicles1,score800}'),
  ('2027-09-25','{rounds5,practice2,score600}'),
  ('2027-09-26','{share1,quick3,sdWin1}'),
  ('2027-09-27','{runs2,streak3,hard4}'),
  ('2027-09-28','{everyday3,fashion1,right15}'),
  ('2027-09-29','{easy3,medium3,score800}'),
  ('2027-09-30','{right3,practice2,streak7}'),
  ('2027-10-01','{practice1,rounds20,records1}'),
  ('2027-10-02','{home2,fashion1,sdWin1}'),
  ('2027-10-03','{runs2,streak3,hard4}'),
  ('2027-10-04','{everyday3,vehicles1,sd3}'),
  ('2027-10-05','{quick1,quick3,right15}'),
  ('2027-10-06','{daily1,score400,streak5}'),
  ('2027-10-07','{rounds5,wild2,vehicles2}'),
  ('2027-10-08','{sd1,right8,score600}'),
  ('2027-10-09','{rounds10,tech1,luxury1}'),
  ('2027-10-10','{share1,hard2,ace}'),
  ('2027-10-11','{daily1,fashion1,streak5}'),
  ('2027-10-12','{home2,medium3,records1}'),
  ('2027-10-13','{everyday3,vehicles1,sd3}'),
  ('2027-10-14','{sd1,hard2,ace}'),
  ('2027-10-15','{rounds10,tech1,score800}'),
  ('2027-10-16','{quick1,quick3,hard4}'),
  ('2027-10-17','{runs2,right8,score600}'),
  ('2027-10-18','{practice1,wild2,right15}'),
  ('2027-10-19','{rounds5,score400,vehicles2}'),
  ('2027-10-20','{right3,streak3,streak7}'),
  ('2027-10-21','{share1,practice2,luxury1}'),
  ('2027-10-22','{easy3,rounds20,sdWin1}'),
  ('2027-10-23','{runs2,right8,streak5}'),
  ('2027-10-24','{practice1,vehicles1,hard4}'),
  ('2027-10-25','{daily1,fashion1,right15}'),
  ('2027-10-26','{right3,streak3,records1}'),
  ('2027-10-27','{share1,hard2,vehicles2}'),
  ('2027-10-28','{sd1,tech1,score600}'),
  ('2027-10-29','{rounds10,score400,score800}'),
  ('2027-10-30','{quick1,practice2,sd3}'),
  ('2027-10-31','{rounds5,medium3,luxury1}'),
  ('2027-11-01','{easy3,wild2,streak7}'),
  ('2027-11-02','{everyday3,rounds20,ace}'),
  ('2027-11-03','{home2,quick3,sdWin1}'),
  ('2027-11-04','{share1,hard2,vehicles2}'),
  ('2027-11-05','{rounds10,tech1,luxury1}'),
  ('2027-11-06','{runs2,score400,right15}'),
  ('2027-11-07','{right3,wild2,sdWin1}'),
  ('2027-11-08','{everyday3,streak3,streak7}'),
  ('2027-11-09','{daily1,vehicles1,score600}'),
  ('2027-11-10','{home2,practice2,score800}'),
  ('2027-11-11','{quick1,right8,records1}'),
  ('2027-11-12','{easy3,quick3,hard4}'),
  ('2027-11-13','{practice1,rounds20,ace}'),
  ('2027-11-14','{sd1,medium3,sd3}'),
  ('2027-11-15','{rounds5,fashion1,streak5}'),
  ('2027-11-16','{right3,vehicles1,sdWin1}'),
  ('2027-11-17','{quick1,streak3,records1}'),
  ('2027-11-18','{daily1,tech1,hard4}'),
  ('2027-11-19','{practice1,wild2,streak5}'),
  ('2027-11-20','{rounds10,medium3,luxury1}'),
  ('2027-11-21','{share1,quick3,ace}'),
  ('2027-11-22','{rounds5,hard2,sd3}'),
  ('2027-11-23','{home2,score400,score800}'),
  ('2027-11-24','{runs2,right8,streak7}'),
  ('2027-11-25','{sd1,fashion1,score600}'),
  ('2027-11-26','{easy3,practice2,right15}'),
  ('2027-11-27','{everyday3,rounds20,vehicles2}'),
  ('2027-11-28','{right3,medium3,luxury1}'),
  ('2027-11-29','{daily1,right8,score800}'),
  ('2027-11-30','{runs2,vehicles1,hard4}'),
  ('2027-12-01','{sd1,rounds20,score600}'),
  ('2027-12-02','{practice1,hard2,sdWin1}'),
  ('2027-12-03','{quick1,quick3,streak5}'),
  ('2027-12-04','{easy3,score400,right15}'),
  ('2027-12-05','{home2,streak3,streak7}'),
  ('2027-12-06','{rounds5,tech1,records1}'),
  ('2027-12-07','{everyday3,practice2,vehicles2}'),
  ('2027-12-08','{share1,wild2,sd3}'),
  ('2027-12-09','{rounds10,fashion1,ace}'),
  ('2027-12-10','{practice1,rounds20,sdWin1}'),
  ('2027-12-11','{daily1,tech1,records1}'),
  ('2027-12-12','{sd1,quick3,score600}'),
  ('2027-12-13','{share1,wild2,hard4}'),
  ('2027-12-14','{quick1,score400,luxury1}'),
  ('2027-12-15','{everyday3,fashion1,vehicles2}'),
  ('2027-12-16','{right3,streak3,streak5}'),
  ('2027-12-17','{rounds5,practice2,streak7}'),
  ('2027-12-18','{runs2,right8,sd3}'),
  ('2027-12-19','{rounds10,hard2,ace}'),
  ('2027-12-20','{easy3,vehicles1,score800}'),
  ('2027-12-21','{home2,medium3,right15}'),
  ('2027-12-22','{practice1,tech1,streak7}'),
  ('2027-12-23','{everyday3,quick3,sdWin1}'),
  ('2027-12-24','{share1,rounds20,score600}'),
  ('2027-12-25','{easy3,vehicles1,right15}'),
  ('2027-12-26','{sd1,medium3,sd3}'),
  ('2027-12-27','{right3,hard2,ace}'),
  ('2027-12-28','{runs2,practice2,score800}'),
  ('2027-12-29','{rounds10,fashion1,records1}'),
  ('2027-12-30','{quick1,wild2,hard4}'),
  ('2027-12-31','{daily1,right8,luxury1}'),
  ('2028-01-01','{rounds5,score400,streak5}'),
  ('2028-01-02','{home2,streak3,vehicles2}'),
  ('2028-01-03','{runs2,practice2,score600}'),
  ('2028-01-04','{sd1,quick3,right15}'),
  ('2028-01-05','{quick1,medium3,sd3}'),
  ('2028-01-06','{daily1,right8,luxury1}'),
  ('2028-01-07','{rounds5,rounds20,streak5}'),
  ('2028-01-08','{right3,tech1,sdWin1}'),
  ('2028-01-09','{easy3,hard2,records1}'),
  ('2028-01-10','{practice1,streak3,vehicles2}'),
  ('2028-01-11','{share1,wild2,ace}'),
  ('2028-01-12','{rounds10,score400,streak7}'),
  ('2028-01-13','{everyday3,fashion1,hard4}'),
  ('2028-01-14','{home2,vehicles1,score800}'),
  ('2028-01-15','{sd1,practice2,sdWin1}'),
  ('2028-01-16','{quick1,quick3,right15}'),
  ('2028-01-17','{share1,streak3,streak5}'),
  ('2028-01-18','{right3,fashion1,score600}'),
  ('2028-01-19','{rounds5,vehicles1,streak7}'),
  ('2028-01-20','{daily1,score400,luxury1}'),
  ('2028-01-21','{rounds10,wild2,score800}'),
  ('2028-01-22','{home2,right8,vehicles2}'),
  ('2028-01-23','{practice1,medium3,records1}'),
  ('2028-01-24','{everyday3,tech1,sd3}'),
  ('2028-01-25','{easy3,hard2,ace}'),
  ('2028-01-26','{runs2,rounds20,hard4}'),
  ('2028-01-27','{home2,streak3,score800}'),
  ('2028-01-28','{quick1,quick3,right15}'),
  ('2028-01-29','{rounds10,fashion1,records1}'),
  ('2028-01-30','{easy3,rounds20,ace}'),
  ('2028-01-31','{right3,wild2,vehicles2}'),
  ('2028-02-01','{daily1,tech1,hard4}'),
  ('2028-02-02','{share1,vehicles1,sdWin1}'),
  ('2028-02-03','{sd1,score400,luxury1}'),
  ('2028-02-04','{rounds5,hard2,sd3}'),
  ('2028-02-05','{practice1,right8,score600}'),
  ('2028-02-06','{runs2,practice2,streak5}'),
  ('2028-02-07','{everyday3,medium3,streak7}'),
  ('2028-02-08','{right3,score400,score800}'),
  ('2028-02-09','{easy3,quick3,records1}'),
  ('2028-02-10','{rounds5,hard2,hard4}'),
  ('2028-02-11','{practice1,medium3,ace}'),
  ('2028-02-12','{sd1,vehicles1,streak7}'),
  ('2028-02-13','{runs2,fashion1,luxury1}'),
  ('2028-02-14','{quick1,streak3,streak5}'),
  ('2028-02-15','{share1,wild2,right15}'),
  ('2028-02-16','{daily1,tech1,vehicles2}'),
  ('2028-02-17','{home2,right8,sd3}'),
  ('2028-02-18','{everyday3,practice2,sdWin1}'),
  ('2028-02-19','{rounds10,rounds20,score600}'),
  ('2028-02-20','{quick1,score400,records1}'),
  ('2028-02-21','{easy3,quick3,streak5}'),
  ('2028-02-22','{share1,tech1,ace}'),
  ('2028-02-23','{practice1,practice2,sd3}'),
  ('2028-02-24','{rounds10,hard2,luxury1}'),
  ('2028-02-25','{right3,streak3,vehicles2}'),
  ('2028-02-26','{runs2,right8,right15}'),
  ('2028-02-27','{sd1,vehicles1,score600}'),
  ('2028-02-28','{rounds5,medium3,streak7}'),
  ('2028-02-29','{daily1,fashion1,hard4}'),
  ('2028-03-01','{everyday3,rounds20,sdWin1}'),
  ('2028-03-02','{home2,wild2,score800}'),
  ('2028-03-03','{runs2,quick3,vehicles2}'),
  ('2028-03-04','{right3,practice2,sd3}'),
  ('2028-03-05','{rounds10,medium3,streak5}'),
  ('2028-03-06','{everyday3,wild2,sdWin1}'),
  ('2028-03-07','{daily1,fashion1,score800}'),
  ('2028-03-08','{rounds5,rounds20,right15}'),
  ('2028-03-09','{easy3,hard2,hard4}'),
  ('2028-03-10','{home2,tech1,ace}'),
  ('2028-03-11','{sd1,vehicles1,score600}'),
  ('2028-03-12','{share1,score400,streak7}'),
  ('2028-03-13','{quick1,streak3,luxury1}'),
  ('2028-03-14','{practice1,right8,records1}'),
  ('2028-03-15','{rounds5,tech1,score800}'),
  ('2028-03-16','{sd1,practice2,streak5}'),
  ('2028-03-17','{home2,wild2,vehicles2}'),
  ('2028-03-18','{quick1,score400,records1}'),
  ('2028-03-19','{practice1,hard2,luxury1}'),
  ('2028-03-20','{share1,quick3,streak7}'),
  ('2028-03-21','{runs2,vehicles1,sd3}'),
  ('2028-03-22','{everyday3,rounds20,ace}'),
  ('2028-03-23','{right3,right8,score600}'),
  ('2028-03-24','{daily1,fashion1,sdWin1}'),
  ('2028-03-25','{easy3,medium3,hard4}'),
  ('2028-03-26','{rounds10,streak3,right15}'),
  ('2028-03-27','{runs2,tech1,score600}'),
  ('2028-03-28','{practice1,rounds20,vehicles2}'),
  ('2028-03-29','{sd1,hard2,sd3}'),
  ('2028-03-30','{daily1,streak3,hard4}'),
  ('2028-03-31','{easy3,practice2,sdWin1}'),
  ('2028-04-01','{rounds10,right8,score800}'),
  ('2028-04-02','{rounds5,score400,streak7}'),
  ('2028-04-03','{everyday3,medium3,ace}'),
  ('2028-04-04','{home2,quick3,streak5}'),
  ('2028-04-05','{quick1,vehicles1,records1}'),
  ('2028-04-06','{right3,wild2,right15}'),
  ('2028-04-07','{share1,fashion1,luxury1}'),
  ('2028-04-08','{home2,right8,streak7}'),
  ('2028-04-09','{rounds5,rounds20,vehicles2}'),
  ('2028-04-10','{runs2,streak3,score800}'),
  ('2028-04-11','{sd1,hard2,right15}'),
  ('2028-04-12','{share1,practice2,hard4}'),
  ('2028-04-13','{easy3,quick3,ace}'),
  ('2028-04-14','{right3,tech1,sdWin1}'),
  ('2028-04-15','{quick1,fashion1,luxury1}'),
  ('2028-04-16','{practice1,wild2,streak5}'),
  ('2028-04-17','{rounds10,medium3,sd3}'),
  ('2028-04-18','{everyday3,vehicles1,score600}'),
  ('2028-04-19','{daily1,score400,records1}'),
  ('2028-04-20','{sd1,practice2,right15}'),
  ('2028-04-21','{quick1,right8,streak7}'),
  ('2028-04-22','{runs2,rounds20,ace}'),
  ('2028-04-23','{everyday3,medium3,hard4}'),
  ('2028-04-24','{rounds10,vehicles1,score800}'),
  ('2028-04-25','{share1,streak3,vehicles2}'),
  ('2028-04-26','{rounds5,score400,sdWin1}'),
  ('2028-04-27','{daily1,wild2,score600}'),
  ('2028-04-28','{easy3,hard2,streak5}'),
  ('2028-04-29','{right3,fashion1,luxury1}'),
  ('2028-04-30','{practice1,quick3,sd3}'),
  ('2028-05-01','{home2,tech1,records1}'),
  ('2028-05-02','{sd1,wild2,right15}'),
  ('2028-05-03','{share1,rounds20,streak5}'),
  ('2028-05-04','{easy3,streak3,score800}'),
  ('2028-05-05','{rounds10,score400,luxury1}'),
  ('2028-05-06','{rounds5,medium3,sdWin1}'),
  ('2028-05-07','{runs2,right8,sd3}'),
  ('2028-05-08','{quick1,hard2,records1}'),
  ('2028-05-09','{practice1,vehicles1,ace}'),
  ('2028-05-10','{daily1,tech1,score600}'),
  ('2028-05-11','{everyday3,quick3,hard4}'),
  ('2028-05-12','{right3,fashion1,vehicles2}'),
  ('2028-05-13','{home2,practice2,streak7}'),
  ('2028-05-14','{daily1,right8,right15}'),
  ('2028-05-15','{share1,score400,ace}'),
  ('2028-05-16','{rounds10,streak3,score800}'),
  ('2028-05-17','{right3,quick3,hard4}'),
  ('2028-05-18','{quick1,wild2,records1}'),
  ('2028-05-19','{sd1,tech1,sd3}'),
  ('2028-05-20','{home2,rounds20,streak5}'),
  ('2028-05-21','{easy3,medium3,sdWin1}'),
  ('2028-05-22','{rounds5,practice2,luxury1}'),
  ('2028-05-23','{practice1,fashion1,vehicles2}'),
  ('2028-05-24','{runs2,vehicles1,score600}'),
  ('2028-05-25','{everyday3,hard2,streak7}'),
  ('2028-05-26','{sd1,medium3,hard4}'),
  ('2028-05-27','{daily1,score400,sdWin1}'),
  ('2028-05-28','{home2,right8,records1}'),
  ('2028-05-29','{runs2,streak3,score600}'),
  ('2028-05-30','{everyday3,fashion1,sd3}'),
  ('2028-05-31','{rounds10,vehicles1,right15}'),
  ('2028-06-01','{rounds5,wild2,vehicles2}'),
  ('2028-06-02','{share1,quick3,luxury1}'),
  ('2028-06-03','{quick1,tech1,score800}'),
  ('2028-06-04','{right3,rounds20,ace}'),
  ('2028-06-05','{practice1,hard2,streak5}'),
  ('2028-06-06','{easy3,practice2,streak7}'),
  ('2028-06-07','{quick1,quick3,right15}'),
  ('2028-06-08','{share1,vehicles1,score800}'),
  ('2028-06-09','{home2,score400,records1}'),
  ('2028-06-10','{practice1,hard2,luxury1}'),
  ('2028-06-11','{daily1,practice2,streak7}'),
  ('2028-06-12','{easy3,rounds20,score600}'),
  ('2028-06-13','{rounds10,wild2,sd3}'),
  ('2028-06-14','{sd1,streak3,vehicles2}'),
  ('2028-06-15','{runs2,medium3,streak5}'),
  ('2028-06-16','{everyday3,tech1,hard4}'),
  ('2028-06-17','{rounds5,right8,ace}'),
  ('2028-06-18','{right3,fashion1,sdWin1}'),
  ('2028-06-19','{runs2,wild2,streak5}'),
  ('2028-06-20','{daily1,vehicles1,score600}'),
  ('2028-06-21','{share1,medium3,luxury1}'),
  ('2028-06-22','{everyday3,rounds20,sdWin1}'),
  ('2028-06-23','{rounds5,right8,hard4}'),
  ('2028-06-24','{rounds10,streak3,streak7}'),
  ('2028-06-25','{right3,practice2,ace}'),
  ('2028-06-26','{home2,tech1,vehicles2}'),
  ('2028-06-27','{sd1,quick3,score800}'),
  ('2028-06-28','{quick1,fashion1,records1}'),
  ('2028-06-29','{easy3,hard2,right15}'),
  ('2028-06-30','{practice1,score400,sd3}'),
  ('2028-07-01','{runs2,right8,sdWin1}'),
  ('2028-07-02','{sd1,medium3,ace}'),
  ('2028-07-03','{share1,practice2,streak7}'),
  ('2028-07-04','{daily1,hard2,records1}'),
  ('2028-07-05','{rounds10,fashion1,score800}'),
  ('2028-07-06','{everyday3,rounds20,luxury1}'),
  ('2028-07-07','{rounds5,tech1,streak5}'),
  ('2028-07-08','{quick1,score400,vehicles2}'),
  ('2028-07-09','{right3,wild2,score600}'),
  ('2028-07-10','{easy3,quick3,hard4}'),
  ('2028-07-11','{practice1,vehicles1,right15}'),
  ('2028-07-12','{home2,streak3,sd3}'),
  ('2028-07-13','{quick1,practice2,score600}'),
  ('2028-07-14','{right3,right8,records1}'),
  ('2028-07-15','{runs2,hard2,score800}'),
  ('2028-07-16','{easy3,vehicles1,streak7}'),
  ('2028-07-17','{sd1,fashion1,ace}'),
  ('2028-07-18','{rounds5,rounds20,sd3}'),
  ('2028-07-19','{daily1,tech1,luxury1}'),
  ('2028-07-20','{rounds10,score400,right15}'),
  ('2028-07-21','{everyday3,streak3,hard4}'),
  ('2028-07-22','{home2,quick3,vehicles2}'),
  ('2028-07-23','{practice1,medium3,streak5}'),
  ('2028-07-24','{share1,wild2,sdWin1}'),
  ('2028-07-25','{quick1,tech1,right15}'),
  ('2028-07-26','{easy3,fashion1,streak7}'),
  ('2028-07-27','{daily1,hard2,hard4}'),
  ('2028-07-28','{home2,right8,vehicles2}'),
  ('2028-07-29','{everyday3,practice2,score600}'),
  ('2028-07-30','{rounds10,wild2,streak5}'),
  ('2028-07-31','{sd1,streak3,ace}'),
  ('2028-08-01','{rounds5,rounds20,score800}'),
  ('2028-08-02','{right3,medium3,sd3}'),
  ('2028-08-03','{runs2,vehicles1,sdWin1}'),
  ('2028-08-04','{practice1,score400,records1}'),
  ('2028-08-05','{share1,quick3,luxury1}'),
  ('2028-08-06','{rounds10,rounds20,streak7}'),
  ('2028-08-07','{sd1,tech1,score600}'),
  ('2028-08-08','{rounds5,fashion1,score800}'),
  ('2028-08-09','{runs2,medium3,records1}'),
  ('2028-08-10','{home2,quick3,sdWin1}'),
  ('2028-08-11','{everyday3,vehicles1,streak5}'),
  ('2028-08-12','{practice1,right8,vehicles2}'),
  ('2028-08-13','{quick1,wild2,sd3}'),
  ('2028-08-14','{easy3,streak3,hard4}'),
  ('2028-08-15','{share1,hard2,ace}'),
  ('2028-08-16','{daily1,score400,luxury1}'),
  ('2028-08-17','{right3,practice2,right15}'),
  ('2028-08-18','{quick1,fashion1,hard4}'),
  ('2028-08-19','{practice1,tech1,sdWin1}'),
  ('2028-08-20','{sd1,right8,records1}'),
  ('2028-08-21','{rounds5,hard2,luxury1}'),
  ('2028-08-22','{rounds10,practice2,score800}'),
  ('2028-08-23','{home2,medium3,streak7}'),
  ('2028-08-24','{share1,wild2,ace}'),
  ('2028-08-25','{right3,rounds20,vehicles2}'),
  ('2028-08-26','{daily1,streak3,streak5}'),
  ('2028-08-27','{everyday3,score400,sd3}'),
  ('2028-08-28','{runs2,vehicles1,right15}'),
  ('2028-08-29','{easy3,quick3,score600}'),
  ('2028-08-30','{rounds5,medium3,streak7}'),
  ('2028-08-31','{practice1,fashion1,luxury1}'),
  ('2028-09-01','{rounds10,right8,score800}'),
  ('2028-09-02','{everyday3,score400,right15}'),
  ('2028-09-03','{runs2,vehicles1,sd3}'),
  ('2028-09-04','{easy3,rounds20,ace}'),
  ('2028-09-05','{share1,wild2,vehicles2}'),
  ('2028-09-06','{sd1,streak3,hard4}'),
  ('2028-09-07','{daily1,hard2,records1}'),
  ('2028-09-08','{home2,tech1,sdWin1}'),
  ('2028-09-09','{right3,practice2,score600}'),
  ('2028-09-10','{quick1,quick3,streak5}'),
  ('2028-09-11','{daily1,rounds20,vehicles2}'),
  ('2028-09-12','{sd1,medium3,right15}'),
  ('2028-09-13','{everyday3,score400,streak7}'),
  ('2028-09-14','{share1,wild2,score600}'),
  ('2028-09-15','{easy3,streak3,sd3}'),
  ('2028-09-16','{rounds5,quick3,sdWin1}'),
  ('2028-09-17','{quick1,tech1,score800}'),
  ('2028-09-18','{home2,hard2,records1}'),
  ('2028-09-19','{right3,right8,hard4}'),
  ('2028-09-20','{rounds10,vehicles1,streak5}'),
  ('2028-09-21','{runs2,fashion1,luxury1}'),
  ('2028-09-22','{practice1,practice2,ace}'),
  ('2028-09-23','{rounds5,score400,records1}'),
  ('2028-09-24','{right3,wild2,sd3}'),
  ('2028-09-25','{quick1,right8,sdWin1}'),
  ('2028-09-26','{runs2,vehicles1,luxury1}'),
  ('2028-09-27','{easy3,practice2,streak5}'),
  ('2028-09-28','{rounds10,medium3,score600}'),
  ('2028-09-29','{practice1,tech1,streak7}'),
  ('2028-09-30','{home2,hard2,right15}'),
  ('2028-10-01','{sd1,quick3,vehicles2}'),
  ('2028-10-02','{share1,streak3,ace}'),
  ('2028-10-03','{everyday3,rounds20,score800}'),
  ('2028-10-04','{daily1,fashion1,hard4}'),
  ('2028-10-05','{runs2,score400,streak7}'),
  ('2028-10-06','{practice1,medium3,sd3}'),
  ('2028-10-07','{right3,wild2,records1}'),
  ('2028-10-08','{daily1,streak3,hard4}'),
  ('2028-10-09','{rounds10,rounds20,score600}'),
  ('2028-10-10','{quick1,hard2,score800}'),
  ('2028-10-11','{everyday3,vehicles1,streak5}'),
  ('2028-10-12','{share1,tech1,right15}'),
  ('2028-10-13','{home2,quick3,vehicles2}'),
  ('2028-10-14','{rounds5,right8,ace}'),
  ('2028-10-15','{sd1,fashion1,sdWin1}'),
  ('2028-10-16','{easy3,practice2,luxury1}'),
  ('2028-10-17','{quick1,quick3,hard4}'),
  ('2028-10-18','{share1,score400,sd3}'),
  ('2028-10-19','{practice1,streak3,score800}'),
  ('2028-10-20','{everyday3,right8,sdWin1}'),
  ('2028-10-21','{home2,practice2,streak7}'),
  ('2028-10-22','{sd1,rounds20,right15}'),
  ('2028-10-23','{rounds5,tech1,vehicles2}'),
  ('2028-10-24','{right3,hard2,streak5}'),
  ('2028-10-25','{runs2,vehicles1,records1}'),
  ('2028-10-26','{easy3,wild2,score600}'),
  ('2028-10-27','{daily1,fashion1,luxury1}'),
  ('2028-10-28','{rounds10,medium3,ace}'),
  ('2028-10-29','{practice1,quick3,vehicles2}'),
  ('2028-10-30','{quick1,right8,records1}'),
  ('2028-10-31','{right3,score400,sd3}'),
  ('2028-11-01','{daily1,fashion1,ace}'),
  ('2028-11-02','{easy3,vehicles1,score600}'),
  ('2028-11-03','{runs2,wild2,right15}'),
  ('2028-11-04','{sd1,tech1,luxury1}'),
  ('2028-11-05','{home2,streak3,score800}'),
  ('2028-11-06','{rounds10,hard2,sdWin1}'),
  ('2028-11-07','{rounds5,practice2,streak7}'),
  ('2028-11-08','{everyday3,rounds20,hard4}'),
  ('2028-11-09','{share1,medium3,streak5}'),
  ('2028-11-10','{practice1,quick3,vehicles2}'),
  ('2028-11-11','{quick1,hard2,sdWin1}'),
  ('2028-11-12','{daily1,tech1,luxury1}'),
  ('2028-11-13','{runs2,medium3,hard4}'),
  ('2028-11-14','{rounds5,vehicles1,streak5}'),
  ('2028-11-15','{right3,streak3,ace}'),
  ('2028-11-16','{everyday3,score400,score800}'),
  ('2028-11-17','{rounds10,wild2,streak7}'),
  ('2028-11-18','{home2,right8,records1}'),
  ('2028-11-19','{easy3,practice2,score600}'),
  ('2028-11-20','{sd1,fashion1,right15}'),
  ('2028-11-21','{share1,rounds20,sd3}'),
  ('2028-11-22','{daily1,streak3,streak7}'),
  ('2028-11-23','{everyday3,vehicles1,ace}'),
  ('2028-11-24','{rounds10,medium3,records1}'),
  ('2028-11-25','{sd1,practice2,right15}'),
  ('2028-11-26','{easy3,rounds20,score800}'),
  ('2028-11-27','{quick1,right8,sdWin1}'),
  ('2028-11-28','{runs2,score400,luxury1}'),
  ('2028-11-29','{home2,quick3,streak5}'),
  ('2028-11-30','{right3,fashion1,vehicles2}'),
  ('2028-12-01','{rounds5,tech1,sd3}'),
  ('2028-12-02','{share1,hard2,score600}'),
  ('2028-12-03','{practice1,wild2,hard4}'),
  ('2028-12-04','{quick1,right8,right15}'),
  ('2028-12-05','{sd1,fashion1,sdWin1}'),
  ('2028-12-06','{right3,rounds20,streak7}'),
  ('2028-12-07','{rounds5,tech1,hard4}'),
  ('2028-12-08','{home2,hard2,score600}'),
  ('2028-12-09','{runs2,medium3,streak5}'),
  ('2028-12-10','{easy3,vehicles1,vehicles2}'),
  ('2028-12-11','{daily1,score400,score800}'),
  ('2028-12-12','{practice1,wild2,sd3}'),
  ('2028-12-13','{rounds10,quick3,luxury1}'),
  ('2028-12-14','{everyday3,streak3,records1}'),
  ('2028-12-15','{share1,practice2,ace}'),
  ('2028-12-16','{easy3,medium3,score600}'),
  ('2028-12-17','{rounds5,tech1,vehicles2}'),
  ('2028-12-18','{sd1,fashion1,right15}'),
  ('2028-12-19','{share1,practice2,luxury1}'),
  ('2028-12-20','{daily1,hard2,records1}'),
  ('2028-12-21','{rounds10,vehicles1,ace}'),
  ('2028-12-22','{home2,wild2,streak5}'),
  ('2028-12-23','{everyday3,streak3,streak7}'),
  ('2028-12-24','{right3,rounds20,sdWin1}'),
  ('2028-12-25','{runs2,right8,score800}'),
  ('2028-12-26','{practice1,score400,hard4}'),
  ('2028-12-27','{quick1,quick3,sd3}'),
  ('2028-12-28','{rounds5,medium3,streak7}'),
  ('2028-12-29','{right3,streak3,luxury1}'),
  ('2028-12-30','{sd1,practice2,sdWin1}'),
  ('2028-12-31','{runs2,right8,streak5}');

-- ---------- formulas (mirrors of the app; tests/unit/wealthLedger.test.ts checks the constants) ----------
create function leaderboard.js_round(x double precision) returns double precision language sql immutable set search_path = '' as $$
  select floor(x + 0.5::float8)
$$;
-- tiers.ts TIERS multipliers by wealth threshold ($10K / $100K / $1M / $10M / $1B / $1T)
create function leaderboard.tier_mult(f bigint) returns double precision language sql immutable set search_path = '' as $$
  select case when f >= 1000000000000 then 2600::float8 when f >= 1000000000 then 2600::float8 when f >= 10000000 then 4.8::float8
    when f >= 1000000 then 0.20::float8 when f >= 100000 then 0.040::float8 when f >= 10000 then 0.011::float8 else 0.0027::float8 end
$$;
create function leaderboard.tier_index(f bigint) returns int language sql immutable set search_path = '' as $$
  select case when f >= 1000000000000 then 6 when f >= 1000000000 then 5 when f >= 10000000 then 4 when f >= 1000000 then 3
    when f >= 100000 then 2 when f >= 10000 then 1 else 0 end
$$;
-- tiers.ts TRAVEL_MODES thresholds; capFortuneGain: never past (ride after next) - 1
create function leaderboard.cap_gain(f bigint, earned double precision) returns bigint language plpgsql immutable set search_path = '' as $$
declare th bigint[] := array[0, 3000, 10000, 40000, 100000, 1000000, 10000000, 100000000, 1000000000, 1000000000000]::bigint[];
  i int := 1; k int; after bigint;
begin
  for k in 1..10 loop if f >= th[k] then i := k; end if; end loop;
  after := f + greatest(0, coalesce(earned, 0))::bigint;
  if i + 2 <= 10 then return least(after, th[i + 2] - 1); end if;
  return after;
end $$;
-- scoring.ts comboMultiplier
create function leaderboard.combo_mult(streak int) returns double precision language sql immutable set search_path = '' as $$
  select case when streak <= 1 then 1::float8 else least(2::float8, 1::float8 + 0.25::float8 * (streak - 1)) end
$$;
-- tiers.ts earningsFor (same operation order as JS)
create function leaderboard.earnings(points double precision, f bigint, daily boolean, combo double precision) returns double precision
language sql immutable set search_path = '' as $$
  select leaderboard.js_round((((points * 1000::float8) * leaderboard.tier_mult(f)) * (case when daily then 2::float8 else 1::float8 end)) * combo)
$$;
-- scoring.ts pointsForGuess (6-choice pick = a guessed price), with the run-total clip for negatives
create function leaderboard.band_points(pick double precision, price double precision, run_total int) returns int
language plpgsql immutable set search_path = '' as $$
declare pct double precision; raw int;
begin
  if pick is null or not (pick > 0) then raw := -25;
  else
    pct := abs(pick - price) / price * 100::float8;
    raw := case when pct > 50 + 1e-9 then -25 when pct <= 1 + 1e-9 then 100 when pct <= 5 + 1e-9 then 80 when pct <= 10 + 1e-9 then 60
      when pct <= 20 + 1e-9 then 40 when pct <= 35 + 1e-9 then 20 else 0 end;
  end if;
  if raw >= 0 then return raw; end if;
  return -least(-raw, greatest(0, run_total));
end $$;
-- payouts.ts holPointsForRight
create function leaderboard.hol_points(streak int) returns int language sql immutable set search_path = '' as $$
  select 10 + least(20, 2 * greatest(0, streak - 1))
$$;

-- ---------- ledger primitives ----------
create function leaderboard.wealth_of(p_player uuid) returns bigint language sql stable security definer set search_path = '' as $$
  select coalesce((select wealth from leaderboard.wealth where player_id = p_player), 0)
$$;
-- Apply one raw gain (already rounded) with the ride cap; books it to the day / week / all-time earned. Returns the gain.
create function leaderboard.gain(p_player uuid, p_raw double precision, p_day date) returns bigint
language plpgsql security definer set search_path = '' as $$
declare w bigint; nw bigint; d bigint;
begin
  if p_raw is null or p_raw <= 0 then return 0; end if;
  insert into leaderboard.wealth (player_id) values (p_player) on conflict do nothing;
  select wealth into w from leaderboard.wealth where player_id = p_player for update;
  nw := leaderboard.cap_gain(w, p_raw); d := nw - w;
  if d <= 0 then return 0; end if;
  update leaderboard.wealth set wealth = nw, earned = earned + d, updated_at = now() where player_id = p_player;
  insert into leaderboard.wealth_days as x (player_id, day, earned) values (p_player, p_day, d)
  on conflict (player_id, day) do update set earned = x.earned + d, updated_at = now();
  insert into leaderboard.wealth_weeks as x (player_id, week, earned) values (p_player, leaderboard.week_of(p_day), d)
  on conflict (player_id, week) do update set earned = x.earned + d, updated_at = now();
  return d;
end $$;
-- Take up to p_pts paid points from the day's shared 1,200-point pot (payouts.ts takeBonus).
create function leaderboard.take_pot(p_player uuid, p_day date, p_pts double precision) returns double precision
language plpgsql security definer set search_path = '' as $$
declare used double precision; got double precision;
begin
  if p_pts is null or p_pts <= 0 then return 0; end if;
  insert into leaderboard.wealth_days (player_id, day) values (p_player, p_day) on conflict do nothing;
  select pot into used from leaderboard.wealth_days where player_id = p_player and day = p_day for update;
  got := greatest(0::float8, least(p_pts, 1200::float8 - used));
  if got > 0 then update leaderboard.wealth_days set pot = used + got, updated_at = now() where player_id = p_player and day = p_day; end if;
  return got;
end $$;
-- Credit a price run answer by answer (state.ts record): combo from right picks (>= 60 pts = within 10%), x pay, pot for
-- non-Daily runs, the earnings at the wealth reached so far, the ride cap per answer.
create function leaderboard.credit_run(p_player uuid, p_per_q int[], p_daily boolean, p_pay double precision, p_day date) returns bigint
language plpgsql security definer set search_path = '' as $$
declare v int; combo int := 0; paid double precision; total bigint := 0;
begin
  foreach v in array p_per_q loop
    combo := case when v >= 60 then combo + 1 else 0 end;
    paid := greatest(0, v)::float8 * p_pay;
    if not p_daily and paid > 0 then paid := leaderboard.take_pot(p_player, p_day, paid); end if;
    if paid > 0 then
      total := total + leaderboard.gain(p_player, leaderboard.earnings(paid, leaderboard.wealth_of(p_player), p_daily, leaderboard.combo_mult(combo)), p_day);
    end if;
  end loop;
  return total;
end $$;
-- Pure replay (no writes) for the seed clamp.
create function leaderboard.sim_run(f bigint, p_per_q int[], p_daily boolean) returns bigint language plpgsql immutable set search_path = '' as $$
declare v int; combo int := 0;
begin
  foreach v in array p_per_q loop
    combo := case when v >= 60 then combo + 1 else 0 end;
    if v > 0 then f := leaderboard.cap_gain(f, leaderboard.earnings(v::float8, f, p_daily, leaderboard.combo_mult(combo))); end if;
  end loop;
  return f;
end $$;

-- Daily trigger: the server-checked Daily (leaderboard.submit_daily) pays its wealth right away; the 2x reward pays it again.
create function leaderboard.on_daily_wealth() returns trigger language plpgsql security definer set search_path = '' as $$
declare e bigint; d date := leaderboard.ny_today(); prev bigint;
begin
  if tg_op = 'INSERT' then
    if exists (select 1 from leaderboard.wealth_events where player_id = new.player_id and kind = 'daily' and ref = new.day::text) then return new; end if;
    e := leaderboard.credit_run(new.player_id, new.per_q::int[], true, 1, d);
    insert into leaderboard.wealth_events (player_id, kind, ref, day, points, earned, detail)
    values (new.player_id, 'daily', new.day::text, d, new.base_points, e, jsonb_build_object('per_q', new.per_q, 'run_day', new.day));
  elsif tg_op = 'UPDATE' and new.doubled and not old.doubled then
    if exists (select 1 from leaderboard.wealth_events where player_id = new.player_id and kind = 'daily2x' and ref = new.day::text) then return new; end if;
    select earned into prev from leaderboard.wealth_events where player_id = new.player_id and kind = 'daily' and ref = new.day::text;
    e := leaderboard.gain(new.player_id, coalesce(prev, 0)::float8, d); -- state.ts applyRunRewardDouble: the run's earnings again, capped
    insert into leaderboard.wealth_events (player_id, kind, ref, day, points, earned) values (new.player_id, 'daily2x', new.day::text, d, new.base_points, e);
  end if;
  return new;
end $$;
create trigger daily_wealth after insert or update of doubled on leaderboard.daily for each row execute function leaderboard.on_daily_wealth();

-- Plausible max wealth for the one-time seed: replay every server-recorded Daily (x2 if doubled), and for each active day
-- (Daily days, at least 1, plus 2 grace days for play before the board existed) allow a FULL day of the capped modes:
-- the 1,200-point pot at the best combo, 5 perfect 1v1s (1,000 pts) and the 3 biggest challenge rewards.
create function leaderboard.plausible_wealth(p_player uuid) returns bigint language plpgsql stable security definer set search_path = '' as $$
declare f bigint := 0; r record; n int; k int; j int; q int[] := array_fill(100, array[12]);
begin
  for r in select per_q, doubled from leaderboard.daily where player_id = p_player order by day loop
    declare before bigint := f; begin
      f := leaderboard.sim_run(f, r.per_q::int[], true);
      if r.doubled then f := leaderboard.cap_gain(f, (f - before)::float8); end if;
    end;
  end loop;
  select greatest(count(*), 1) + 2 into n from leaderboard.daily where player_id = p_player;
  for k in 1..n loop
    f := leaderboard.sim_run(f, q, false);
    for j in 1..5 loop f := leaderboard.cap_gain(f, leaderboard.earnings(1000, f, false, 1)); end loop;
    f := leaderboard.cap_gain(f, leaderboard.js_round(40000 * leaderboard.tier_mult(f)));
    f := leaderboard.cap_gain(f, leaderboard.js_round(75000 * leaderboard.tier_mult(f)));
    f := leaderboard.cap_gain(f, leaderboard.js_round(150000 * leaderboard.tier_mult(f)));
  end loop;
  return f;
end $$;

create function leaderboard.wealth_json(p_player uuid) returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'wealth', coalesce(w.wealth, 0), 'seeded', coalesce(w.seeded, false), 'all', coalesce(w.earned, 0),
    'today', coalesce((select earned from leaderboard.wealth_days where player_id = p_player and day = leaderboard.ny_today()), 0),
    'week', coalesce((select earned from leaderboard.wealth_weeks where player_id = p_player and week = leaderboard.week_of(leaderboard.ny_today())), 0),
    'pot_left', 1200 - coalesce((select pot from leaderboard.wealth_days where player_id = p_player and day = leaderboard.ny_today()), 0),
    'sd_paid_today', coalesce((select sd_paid from leaderboard.wealth_days where player_id = p_player and day = leaderboard.ny_today()), 0),
    'day', leaderboard.ny_today(), 'server_now', now())
  from (select 1) one left join leaderboard.wealth w on w.player_id = p_player
$$;

-- ---------- API ----------
-- Read my server wealth (never registers the device).
create function leaderboard.get_wealth(p_secret text) returns jsonb language plpgsql security definer set search_path = '' as $$
declare me uuid := leaderboard.me(p_secret, false);
begin
  if me is null then return jsonb_build_object('wealth', null, 'registered', false); end if;
  return leaderboard.wealth_json(me) || jsonb_build_object('registered', true);
end $$;

-- One-time seed of the wealth this device already has (clamped). Later calls change nothing.
create function leaderboard.seed_wealth(p_secret text, p_local bigint) returns jsonb language plpgsql security definer set search_path = '' as $$
declare me uuid; w leaderboard.wealth; cap bigint; applied bigint;
begin
  me := leaderboard.me(p_secret, true);
  perform leaderboard.check_rate(me, 'wealth_seed', 10, interval '1 hour');
  insert into leaderboard.wealth (player_id) values (me) on conflict do nothing;
  select * into w from leaderboard.wealth where player_id = me for update;
  if w.seeded then return leaderboard.wealth_json(me) || jsonb_build_object('status', 'already'); end if;
  cap := leaderboard.plausible_wealth(me);
  applied := least(greatest(coalesce(p_local, 0), 0), cap);
  update leaderboard.wealth set wealth = greatest(w.wealth, applied), seeded = true, seed_local = greatest(coalesce(p_local, 0), 0),
    seed_applied = applied, seeded_at = now(), updated_at = now() where player_id = me;
  insert into leaderboard.wealth_events (player_id, kind, ref, day, earned, detail)
  values (me, 'seed', 'seed', leaderboard.ny_today(), greatest(0, applied - w.wealth), jsonb_build_object('clamped', p_local > cap))
  on conflict do nothing;
  return leaderboard.wealth_json(me) || jsonb_build_object('status', case when p_local > cap then 'clamped' else 'ok' end);
end $$;

-- Server start time of a practice / archive / High/Low run (optional: offline runs are still accepted, see submit_run).
create function leaderboard.start_run(p_secret text, p_run uuid, p_mode text) returns jsonb language plpgsql security definer set search_path = '' as $$
declare me uuid; s timestamptz;
begin
  if p_run is null or p_mode is null or p_mode not in ('practice', 'archive', 'hol') then raise exception 'bad_run'; end if;
  me := leaderboard.me(p_secret, true);
  perform leaderboard.check_rate(me, 'run_start', 120, interval '1 hour');
  insert into leaderboard.run_starts (player_id, run_id, mode) values (me, p_run, p_mode) on conflict do nothing;
  select started_at into s from leaderboard.run_starts where player_id = me and run_id = p_run;
  return jsonb_build_object('run_id', p_run, 'started_at', s, 'server_now', now());
end $$;

-- Submit a finished practice / archive / High/Low run. The server scores it itself where it can and pays it with the caps.
--   practice: p_items = 10 distinct price-pool ids, p_picks = the picked price per item (null = timeout)
--   archive : p_day = the archive date, p_points = per-question points (validated like the Daily)
--   hol     : p_items = the item chain (answers + 1), p_dirs = 'higher' | 'lower' | null (timeout) per answer
create function leaderboard.submit_run(p_secret text, p_run uuid, p_mode text, p_day date, p_items text[], p_picks double precision[], p_dirs text[], p_points int[])
returns jsonb language plpgsql security definer set search_path = '' as $$
declare me uuid; t date := leaderboard.ny_today(); st timestamptz; n int; i int; total int := 0; pts int; prices double precision[];
  per_q int[] := '{}'; e bigint := 0; runs int; pay double precision; streak int := 0; rights int := 0; wrongs int := 0;
  paid double precision; v int; ok boolean;
begin
  if p_run is null or p_mode is null or p_mode not in ('practice', 'archive', 'hol') then raise exception 'bad_run'; end if;
  me := leaderboard.me(p_secret, false);
  if me is null then raise exception 'not_registered'; end if;
  perform leaderboard.check_rate(me, 'run_submit', 120, interval '1 hour');
  if exists (select 1 from leaderboard.wealth_events where player_id = me and kind = p_mode and ref = p_run::text) then
    return leaderboard.wealth_json(me) || jsonb_build_object('status', 'already', 'earned', (select earned from leaderboard.wealth_events where player_id = me and kind = p_mode and ref = p_run::text));
  end if;
  select started_at into st from leaderboard.run_starts where player_id = me and run_id = p_run and mode = p_mode;
  if st is not null and st < now() - interval '36 hours' then raise exception 'stale_run'; end if;

  if p_mode = 'practice' then
    n := coalesce(cardinality(p_items), 0);
    if n <> 10 or cardinality(p_picks) <> n or (select count(distinct x) from unnest(p_items) x) <> n then raise exception 'bad_run'; end if;
    select array_agg(i2.price::float8 order by u.ord) into prices
    from unnest(p_items) with ordinality u(id, ord) join showdown.items i2 on i2.id = u.id and i2.pool = 'price' and i2.active;
    if coalesce(cardinality(prices), 0) <> n then raise exception 'bad_items'; end if;
    if st is not null and now() < st + make_interval(secs => n * 2) then raise exception 'too_fast'; end if;
    for i in 1..n loop
      if p_picks[i] is not null and (p_picks[i] <= 0 or p_picks[i] > 1e13) then raise exception 'bad_run'; end if;
      pts := leaderboard.band_points(p_picks[i], prices[i], total);
      total := greatest(0, total + pts); per_q := per_q || pts;
    end loop;
    insert into leaderboard.wealth_days (player_id, day) values (me, t) on conflict do nothing;
    update leaderboard.wealth_days set practice_runs = practice_runs + 1 where player_id = me and day = t returning practice_runs into runs;
    pay := case when runs <= 3 then 0.5::float8 else 0.15::float8 end; -- payouts.ts practiceFactor
    e := leaderboard.credit_run(me, per_q, false, pay, t);
  elsif p_mode = 'archive' then
    if p_day is null or p_day < date '2026-11-19' or p_day > t then raise exception 'bad_date'; end if;
    n := leaderboard.questions_for(p_day);
    if p_points is null or cardinality(p_points) <> n or array_ndims(p_points) <> 1 then raise exception 'bad_run'; end if;
    foreach v in array p_points loop
      if v is null or v < -25 or (v >= 0 and v not in (100, 80, 60, 40, 20, 0)) then raise exception 'bad_run'; end if;
      total := greatest(0, total + v);
    end loop;
    if st is not null and now() < st + make_interval(secs => n * 2) then raise exception 'too_fast'; end if;
    per_q := p_points;
    e := leaderboard.credit_run(me, per_q, false, 1, t);
  else
    n := coalesce(cardinality(p_dirs), 0);
    if n < 1 or n > 300 or cardinality(p_items) not in (n, n + 1) or (select count(distinct x) from unnest(p_items) x) <> cardinality(p_items) then raise exception 'bad_run'; end if;
    select array_agg(i2.price::float8 order by u.ord) into prices
    from unnest(p_items) with ordinality u(id, ord) join showdown.items i2 on i2.id = u.id and i2.pool = 'hol' and i2.hol_weight > 0;
    if coalesce(cardinality(prices), 0) <> cardinality(p_items) then raise exception 'bad_items'; end if;
    if st is not null and now() < st + make_interval(secs => n * 1.2) then raise exception 'too_fast'; end if;
    for i in 1..n loop
      if wrongs >= 3 then raise exception 'bad_run'; end if; -- no answers after the third miss
      if p_dirs[i] is not null and p_dirs[i] not in ('higher', 'lower') then raise exception 'bad_run'; end if;
      if i + 1 > cardinality(prices) then raise exception 'bad_run'; end if;
      ok := p_dirs[i] is not null and ((p_dirs[i] = 'higher' and prices[i + 1] > prices[i]) or (p_dirs[i] = 'lower' and prices[i + 1] < prices[i]));
      if ok then
        streak := streak + 1; rights := rights + 1;
        paid := leaderboard.take_pot(me, t, leaderboard.hol_points(streak)::float8 * 0.5::float8);
        if paid > 0 then e := e + leaderboard.gain(me, leaderboard.earnings(paid, leaderboard.wealth_of(me), false, 1), t); end if;
      else streak := 0; wrongs := wrongs + 1; end if;
    end loop;
    total := rights;
  end if;
  insert into leaderboard.wealth_events (player_id, kind, ref, day, points, earned, detail)
  values (me, p_mode, p_run::text, t, total, e, case when p_mode = 'hol' then jsonb_build_object('right', rights, 'answered', n, 'online', st is not null)
    else jsonb_build_object('per_q', per_q, 'online', st is not null, 'run_day', p_day) end);
  delete from leaderboard.run_starts where player_id = me and run_id = p_run;
  return leaderboard.wealth_json(me) || jsonb_build_object('status', 'ok', 'earned', e, 'points', total);
end $$;

-- Pay a finished 1v1 from the match itself (server-scored). Same device secret as Showdown.
create function leaderboard.credit_match(p_secret text, p_match uuid) returns jsonb language plpgsql security definer set search_path = '' as $$
declare me uuid; t date := leaderboard.ny_today(); sp uuid; m showdown.matches; mp showdown.match_players; pts int; e bigint := 0; paidn int; reason text;
begin
  me := leaderboard.me(p_secret, true);
  perform leaderboard.check_rate(me, 'match_credit', 60, interval '1 hour');
  if exists (select 1 from leaderboard.wealth_events where player_id = me and kind = 'match' and ref = p_match::text) then
    return leaderboard.wealth_json(me) || jsonb_build_object('status', 'already');
  end if;
  select id into sp from showdown.players where secret_hash = extensions.digest(p_secret, 'sha256');
  select * into m from showdown.matches where id = p_match;
  if sp is null or m.id is null then raise exception 'not_found'; end if;
  select * into mp from showdown.match_players where match_id = p_match and player_id = sp;
  if mp.match_id is null then raise exception 'not_found'; end if;
  if m.status <> 'done' or m.guest_id is null then raise exception 'unfinished'; end if;
  if m.finished_at < now() - interval '3 days' then raise exception 'stale_run'; end if;
  pts := case when m.mode = 'hol' then leaderboard.js_round(mp.correct * 15 * 0.5::float8)::int else greatest(0, mp.score) end;
  insert into leaderboard.wealth_days (player_id, day) values (me, t) on conflict do nothing;
  select sd_paid into paidn from leaderboard.wealth_days where player_id = me and day = t for update;
  if paidn >= 5 then reason := 'capped';
  elsif pts <= 0 then reason := 'zero';
  else
    e := leaderboard.gain(me, leaderboard.earnings(pts, leaderboard.wealth_of(me), false, 1), t);
    reason := case when e > 0 then 'paid' else 'zero' end;
    if reason = 'paid' then update leaderboard.wealth_days set sd_paid = sd_paid + 1 where player_id = me and day = t; end if;
  end if;
  insert into leaderboard.wealth_events (player_id, kind, ref, day, points, earned, detail)
  values (me, 'match', p_match::text, t, pts, e, jsonb_build_object('mode', m.mode, 'reason', reason));
  return leaderboard.wealth_json(me) || jsonb_build_object('status', reason, 'earned', e, 'points', pts);
end $$;

-- Today's price runs on the server (Daily + practice + archive), for the challenge checks.
create function leaderboard.today_runs(p_player uuid, p_day date) returns table (kind text, per_q int[]) language sql stable security definer set search_path = '' as $$
  select e.kind, array(select jsonb_array_elements_text(e.detail->'per_q')::int)
  from leaderboard.wealth_events e where e.player_id = p_player and e.day = p_day and e.kind in ('daily', 'practice', 'archive') and e.detail ? 'per_q'
$$;
create function leaderboard.run_total(q int[]) returns int language plpgsql immutable set search_path = '' as $$
declare v int; t int := 0; begin foreach v in array q loop t := greatest(0, t + v); end loop; return t; end $$;
create function leaderboard.run_streak(q int[]) returns int language plpgsql immutable set search_path = '' as $$
declare v int; s int := 0; b int := 0; begin foreach v in array q loop s := case when v >= 60 then s + 1 else 0 end; b := greatest(b, s); end loop; return b; end $$;

-- Claim today's completed challenges. Metrics the server can see are checked against today's server records; the rest
-- (quick picks, item difficulty / category, shares) need at least one server-recorded price run today.
create function leaderboard.claim_challenges(p_secret text, p_day date, p_ids text[]) returns jsonb language plpgsql security definer set search_path = '' as $$
declare me uuid; t date := leaderboard.ny_today(); todays text[]; cid text; c leaderboard.challenge_defs; val int; e bigint; total bigint := 0;
  sp uuid; claimed text[] := '{}'; rejected text[] := '{}'; nruns int;
begin
  if p_day is null or p_day <> t then raise exception 'bad_date'; end if;
  if p_ids is null or cardinality(p_ids) > 3 then raise exception 'bad_run'; end if;
  me := leaderboard.me(p_secret, false);
  if me is null then raise exception 'not_registered'; end if;
  perform leaderboard.check_rate(me, 'challenge', 30, interval '1 hour');
  select ids into todays from leaderboard.challenge_days where day = t;
  select id into sp from showdown.players where secret_hash = extensions.digest(p_secret, 'sha256');
  select count(*) into nruns from leaderboard.today_runs(me, t);
  foreach cid in array p_ids loop
    if todays is null or not (cid = any(todays)) or exists (select 1 from leaderboard.wealth_events where player_id = me and kind = 'challenge' and ref = t::text || ':' || cid) then
      rejected := rejected || cid; continue;
    end if;
    select * into c from leaderboard.challenge_defs where id = cid;
    val := case c.metric
      when 'rounds' then (select coalesce(sum(cardinality(per_q)), 0) from leaderboard.today_runs(me, t))
      when 'right' then (select count(*) from leaderboard.today_runs(me, t) r, unnest(r.per_q) v where v >= 60)
      when 'streak' then (select coalesce(max(leaderboard.run_streak(per_q)), 0) from leaderboard.today_runs(me, t))
      when 'bestRun' then (select coalesce(max(leaderboard.run_total(per_q)), 0) from leaderboard.today_runs(me, t))
      when 'aces' then (select count(*) from leaderboard.today_runs(me, t) r where not exists (select 1 from unnest(r.per_q) v where v < 60))
      when 'runs' then nruns
      when 'practice' then (select count(*) from leaderboard.today_runs(me, t) r where r.kind = 'practice')
      when 'dailyDone' then (select count(*) from leaderboard.daily d where d.player_id = me and d.day = t)
      when 'sdPlayed' then (select count(*) from showdown.match_players mp join showdown.matches m on m.id = mp.match_id
        where mp.player_id = sp and m.status = 'done' and m.guest_id is not null and (m.finished_at at time zone 'America/New_York')::date = t)
      when 'sdWins' then (select count(*) from showdown.matches m where m.winner_id = sp and m.status = 'done' and (m.finished_at at time zone 'America/New_York')::date = t)
      else case when nruns > 0 then c.target else 0 end
    end;
    if coalesce(val, 0) < c.target then rejected := rejected || cid; continue; end if;
    e := leaderboard.gain(me, leaderboard.js_round(c.reward::float8 * leaderboard.tier_mult(leaderboard.wealth_of(me))), t);
    insert into leaderboard.wealth_events (player_id, kind, ref, day, points, earned) values (me, 'challenge', t::text || ':' || cid, t, c.reward, e);
    total := total + e; claimed := claimed || cid;
  end loop;
  return leaderboard.wealth_json(me) || jsonb_build_object('status', 'ok', 'earned', total, 'claimed', to_jsonb(claimed), 'rejected', to_jsonb(rejected));
end $$;

-- Wealth board: 'all' = total wealth; 'today' / 'week' = wealth earned in that period. Rows carry total wealth too (tier).
create function leaderboard.get_wealth_board(p_secret text, p_period text, p_limit int default 50) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid; t date := leaderboard.ny_today(); wk date := leaderboard.week_of(leaderboard.ny_today());
  lim int := least(greatest(coalesce(p_limit, 50), 1), 100); top jsonb; cnt int; my_val bigint; my_rank int; mine jsonb := null;
begin
  if p_period is null or p_period not in ('today', 'week', 'all') then raise exception 'bad_period'; end if;
  if p_secret is not null then me := leaderboard.me(p_secret, false); end if;
  with src as (
    select w.player_id, w.wealth, case p_period when 'all' then w.wealth when 'today' then coalesce(d.earned, 0) else coalesce(k.earned, 0) end as val,
      case p_period when 'all' then w.updated_at when 'today' then d.updated_at else k.updated_at end as upd
    from leaderboard.wealth w
    left join leaderboard.wealth_days d on d.player_id = w.player_id and d.day = t
    left join leaderboard.wealth_weeks k on k.player_id = w.player_id and k.week = wk
  ), vis as (
    select s.*, p.nickname, p.tag, p.character_id, p.outfit from src s join leaderboard.players p on p.id = s.player_id
    where s.val > 0 and p.nickname is not null and not p.hidden
  )
  select coalesce(jsonb_agg(jsonb_build_object('rank', r.rk, 'name', r.nickname, 'tag', r.tag, 'character', r.character_id, 'outfit', r.outfit,
      'value', r.val, 'wealth', r.wealth, 'tier', leaderboard.tier_index(r.wealth), 'me', r.player_id = me) order by r.ord), '[]'::jsonb),
    (select count(*) from vis)
  into top, cnt
  from (select v.*, rank() over (order by v.val desc) as rk, row_number() over (order by v.val desc, v.upd, v.player_id) as ord
        from vis v order by v.val desc, v.upd, v.player_id limit lim) r;
  if me is not null then
    select case p_period when 'all' then w.wealth when 'today' then coalesce(d.earned, 0) else coalesce(k.earned, 0) end into my_val
    from leaderboard.wealth w left join leaderboard.wealth_days d on d.player_id = w.player_id and d.day = t
      left join leaderboard.wealth_weeks k on k.player_id = w.player_id and k.week = wk where w.player_id = me;
    if coalesce(my_val, 0) > 0 then
      select 1 + count(*) into my_rank from leaderboard.wealth w join leaderboard.players p on p.id = w.player_id
        left join leaderboard.wealth_days d on d.player_id = w.player_id and d.day = t
        left join leaderboard.wealth_weeks k on k.player_id = w.player_id and k.week = wk
      where p.nickname is not null and not p.hidden and w.player_id <> me
        and (case p_period when 'all' then w.wealth when 'today' then coalesce(d.earned, 0) else coalesce(k.earned, 0) end) > my_val;
    end if;
    mine := jsonb_build_object('value', coalesce(my_val, 0), 'rank', my_rank, 'wealth', leaderboard.wealth_of(me),
      'listed', coalesce(my_val, 0) > 0 and exists (select 1 from leaderboard.players p where p.id = me and p.nickname is not null and not p.hidden));
  end if;
  return jsonb_build_object('period', p_period, 'day', t, 'week', wk, 'server_now', now(), 'count', cnt, 'top', top, 'me', mine,
    'profile', case when me is not null then leaderboard.profile_json(me) end);
end $$;

-- Housekeeping for the service role: stale run start stamps.
create function leaderboard.cleanup_wealth() returns jsonb language plpgsql security definer set search_path = '' as $$
declare a int;
begin
  delete from leaderboard.run_starts where started_at < now() - interval '2 days'; get diagnostics a = row_count;
  return jsonb_build_object('run_starts', a);
end $$;

-- Backfill: existing server-recorded Dailies pay their wealth now (booked on the day they were played), so the wealth
-- board is not empty before players update. The one-time seed later raises this to the clamped local wealth.
do $$
declare r record; e bigint; e2 bigint;
begin
  for r in select * from leaderboard.daily order by player_id, day loop
    continue when exists (select 1 from leaderboard.wealth_events where player_id = r.player_id and kind = 'daily' and ref = r.day::text);
    e := leaderboard.credit_run(r.player_id, r.per_q::int[], true, 1, r.day);
    insert into leaderboard.wealth_events (player_id, kind, ref, day, points, earned, detail)
    values (r.player_id, 'daily', r.day::text, r.day, r.base_points, e, jsonb_build_object('per_q', r.per_q, 'run_day', r.day, 'backfill', true));
    if r.doubled then
      e2 := leaderboard.gain(r.player_id, e::float8, r.day);
      insert into leaderboard.wealth_events (player_id, kind, ref, day, points, earned) values (r.player_id, 'daily2x', r.day::text, r.day, r.base_points, e2);
    end if;
  end loop;
end $$;

-- Lock every new internal function down, then open only the API ones (existing grants are untouched).
do $$
declare f regprocedure;
begin
  for f in select p.oid::regprocedure from pg_proc p where p.pronamespace = 'leaderboard'::regnamespace and p.proname = any(array[
    'js_round', 'tier_mult', 'tier_index', 'cap_gain', 'combo_mult', 'earnings', 'band_points', 'hol_points', 'wealth_of', 'gain', 'take_pot',
    'credit_run', 'sim_run', 'on_daily_wealth', 'plausible_wealth', 'wealth_json', 'get_wealth', 'seed_wealth', 'start_run', 'submit_run',
    'credit_match', 'today_runs', 'run_total', 'run_streak', 'claim_challenges', 'get_wealth_board', 'cleanup_wealth']) loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
  end loop;
end $$;
grant execute on function
  leaderboard.get_wealth(text), leaderboard.seed_wealth(text, bigint), leaderboard.start_run(text, uuid, text),
  leaderboard.submit_run(text, uuid, text, date, text[], double precision[], text[], int[]), leaderboard.credit_match(text, uuid),
  leaderboard.claim_challenges(text, date, text[]), leaderboard.get_wealth_board(text, text, int)
to anon, authenticated;
grant execute on function leaderboard.cleanup_wealth() to service_role;

-- ---------- public wrappers (the only PostgREST entry points) ----------
create function public.lb_wealth(p_secret text) returns jsonb language sql security invoker set search_path = '' as $$ select leaderboard.get_wealth(p_secret) $$;
create function public.lb_wealth_seed(p_secret text, p_local bigint) returns jsonb language sql security invoker set search_path = '' as $$ select leaderboard.seed_wealth(p_secret, p_local) $$;
create function public.lb_run_start(p_secret text, p_run uuid, p_mode text) returns jsonb language sql security invoker set search_path = '' as $$ select leaderboard.start_run(p_secret, p_run, p_mode) $$;
create function public.lb_run_submit(p_secret text, p_run uuid, p_mode text, p_day date default null, p_items text[] default null,
  p_picks double precision[] default null, p_dirs text[] default null, p_points int[] default null) returns jsonb language sql security invoker set search_path = '' as $$
  select leaderboard.submit_run(p_secret, p_run, p_mode, p_day, p_items, p_picks, p_dirs, p_points) $$;
create function public.lb_match_credit(p_secret text, p_match uuid) returns jsonb language sql security invoker set search_path = '' as $$ select leaderboard.credit_match(p_secret, p_match) $$;
create function public.lb_challenge_claim(p_secret text, p_day date, p_ids text[]) returns jsonb language sql security invoker set search_path = '' as $$ select leaderboard.claim_challenges(p_secret, p_day, p_ids) $$;
create function public.lb_wealth_board(p_period text, p_secret text default null, p_limit int default 50) returns jsonb language sql security invoker set search_path = '' as $$ select leaderboard.get_wealth_board(p_secret, p_period, p_limit) $$;

revoke all on function public.lb_wealth(text), public.lb_wealth_seed(text, bigint), public.lb_run_start(text, uuid, text),
  public.lb_run_submit(text, uuid, text, date, text[], double precision[], text[], int[]), public.lb_match_credit(text, uuid),
  public.lb_challenge_claim(text, date, text[]), public.lb_wealth_board(text, text, int) from public;
grant execute on function public.lb_wealth(text), public.lb_wealth_seed(text, bigint), public.lb_run_start(text, uuid, text),
  public.lb_run_submit(text, uuid, text, date, text[], double precision[], text[], int[]), public.lb_match_credit(text, uuid),
  public.lb_challenge_claim(text, date, text[]), public.lb_wealth_board(text, text, int) to anon, authenticated;
