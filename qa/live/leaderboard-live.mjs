// Live check of the real-player leaderboard RPCs against the production Supabase project, with two throwaway
// identities. Every row they create is removed with lb_delete_me at the end (also on failure).
// Run: node qa/live/leaderboard-live.mjs            (KEEP=1 keeps the rows, e.g. for screenshots; delete afterwards)
import crypto from 'node:crypto';
const URL = process.env.EXPO_PUBLIC_SUPABASE_URL || 'https://gsbijqcjykwrrwqmeevp.supabase.co';
const KEY = process.env.EXPO_PUBLIC_SUPABASE_KEY || 'sb_publishable_zmbx9JiDjKS6rIzFv0pZ7A_Mui38Pnt';
const A = process.env.LB_SECRET_A || 'qa-lb-a-' + crypto.randomBytes(16).toString('hex');
const B = process.env.LB_SECRET_B || 'qa-lb-b-' + crypto.randomBytes(16).toString('hex');
async function rpc(fn, body) {
  const r = await fetch(`${URL}/rest/v1/rpc/${fn}`, { method: 'POST', headers: { apikey: KEY, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const t = await r.text(); let d = null; try { d = JSON.parse(t); } catch {}
  return { ok: r.ok, status: r.status, data: d, err: r.ok ? null : d?.message };
}
const nyToday = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }).format(new Date());
let fails = 0;
function check(name, cond, extra) { console.log((cond ? 'PASS ' : 'FAIL ') + name + (extra !== undefined ? ' ' + JSON.stringify(extra) : '')); if (!cond) fails++; }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const day = nyToday();
try {
  // direct table access must be impossible
  const direct = await fetch(`${URL}/rest/v1/daily?select=*`, { headers: { apikey: KEY, 'Accept-Profile': 'leaderboard' } });
  check('no direct table read via Data API', !direct.ok, direct.status);
  let r = await rpc('lb_board', { p_period: 'today' });
  check('anonymous board read works', r.ok && Array.isArray(r.data.top), r.err ?? { day: r.data.day, count: r.data.count });
  const before = r.data.count;
  // a fresh device with only a board read is never registered
  r = await rpc('lb_board', { p_period: 'today', p_secret: A }); check('board read does not register', r.ok && r.data.me === null && r.data.profile === null, r.data?.me);
  check('board starts with no rows for these identities', !r.data.top.some((x) => /^QaTest/.test(x.name)));

  // profile auto-registration: bad / reserved / blank names fall back to a unique Player###### and flag the reason
  r = await rpc('lb_profile', { p_secret: A, p_name: 'f u c k', p_character: 'char2', p_outfit: 1 });
  check('offensive profile name -> unique Player default + fallback_offensive', r.ok && /^Player\d{6}$/.test(r.data.nickname) && r.data.name_status === 'fallback_offensive', r.data ?? r.err);
  r = await rpc('lb_profile', { p_secret: A, p_name: 'Sh1tLord', p_character: 'char2', p_outfit: 1 }); check('leet offensive -> fallback', r.data?.name_status === 'fallback_offensive', r.data ?? r.err);
  r = await rpc('lb_profile', { p_secret: A, p_name: 'PriceLife Admin', p_character: 'char2', p_outfit: 1 }); check('reserved -> fallback', r.data?.name_status === 'fallback_reserved', r.data ?? r.err);
  r = await rpc('lb_profile', { p_secret: A, p_name: 'You', p_character: 'char2', p_outfit: 1 }); check("default 'You' -> fallback", r.data?.name_status === 'fallback_reserved', r.data ?? r.err);
  r = await rpc('lb_claim_name', { p_secret: A, p_name: 'x', p_character: 'char2', p_outfit: 1 }); check('short name rejected', r.err === 'short', r.err);
  r = await rpc('lb_profile', { p_secret: 'short', p_name: 'QaTestA', p_character: 'char1', p_outfit: 0 }); check('bad identity rejected', r.err === 'bad_identity', r.err);
  r = await rpc('lb_profile', { p_secret: A, p_name: '  QaTest  Alpha!! ', p_character: 'char9', p_outfit: 7 });
  check('profile name + avatar auto-populate (cleaned; bad avatar clamped)', r.ok && r.data.nickname === 'QaTest Alpha' && r.data.name_status === 'ok' && r.data.character === 'char1' && r.data.outfit === 3 && r.data.tag === null, r.data ?? r.err);
  r = await rpc('lb_profile', { p_secret: A, p_name: 'QaTest Alpha', p_character: 'char2', p_outfit: 1 }); check('avatar change syncs', r.data?.character === 'char2' && r.data?.outfit === 1, r.data ?? r.err);
  // uniqueness: B cannot get Alpha's name in any casing / look-alike, via auto-sync or explicit claim
  for (const v of ['QaTest Alpha', 'QATEST ALPHA', 'qatest alpha', 'QaTest_Alpha', 'Q4Test Alpha', 'qa.test.alpha']) {
    r = await rpc('lb_claim_name', { p_secret: B, p_name: v, p_character: 'char3', p_outfit: 0 }); check(`claim "${v}" by B rejected name_taken`, r.err === 'name_taken', r.err ?? r.data);
  }
  r = await rpc('lb_profile', { p_secret: B, p_name: 'QATEST alpha', p_character: 'char3', p_outfit: 0 });
  check('auto-sync with a taken name -> unique default + taken + suggestion', r.ok && r.data.name_status === 'taken' && /^Player\d{6}$/.test(r.data.nickname) && typeof r.data.suggestion === 'string' && r.data.suggestion !== 'QaTest Alpha', r.data ?? r.err);
  const sugB = r.data?.suggestion;
  r = await rpc('lb_check_name', { p_name: 'qatest ALPHA', p_secret: B }); check('check_name reports taken + suggestion', r.data?.available === false && r.data?.reason === 'name_taken' && !!r.data?.suggestion, r.data);
  r = await rpc('lb_check_name', { p_name: sugB, p_secret: B }); check('suggested name is available', r.data?.available === true, { sugB, d: r.data });
  r = await rpc('lb_claim_name', { p_secret: B, p_name: 'QaTestBravo', p_character: 'char3', p_outfit: 0 }); check('B claims a free name', r.ok && r.data.nickname === 'QaTestBravo' && r.data.name_status === 'ok', r.data ?? r.err);
  r = await rpc('lb_profile', { p_secret: B, p_name: 'QaTestBravo', p_character: 'char3', p_outfit: 2 }); check('B profile sync keeps its name', r.data?.nickname === 'QaTestBravo' && r.data?.name_status === 'ok', r.data);
  r = await rpc('lb_profile', { p_secret: A, p_name: 'QaTest Alpha', p_character: 'char2', p_outfit: 1 }); check('A unchanged', r.data?.nickname === 'QaTest Alpha', r.data);
  r = await rpc('lb_claim_name', { p_secret: A, p_name: 'qatest alpha', p_character: 'char2', p_outfit: 1 }); check('owner may change own casing', r.ok && r.data.nickname === 'qatest alpha', r.data ?? r.err);
  await rpc('lb_claim_name', { p_secret: A, p_name: 'QaTest Alpha', p_character: 'char2', p_outfit: 1 });

  const perfect = Array(10).fill(100);
  r = await rpc('lb_submit', { p_secret: A, p_day: day, p_points: perfect }); check('submit without a server start rejected', r.err === 'no_start', r.err);
  r = await rpc('lb_start', { p_secret: A, p_day: '2020-01-01' }); check('start for an old date rejected', r.err === 'bad_date', r.err);
  r = await rpc('lb_start', { p_secret: A, p_day: day }); check('start A', r.ok, r.err);
  r = await rpc('lb_start', { p_secret: B, p_day: day }); check('start B', r.ok, r.err);
  r = await rpc('lb_submit', { p_secret: A, p_day: day, p_points: perfect }); check('instant submit rejected (too_fast)', r.err === 'too_fast', r.err);
  r = await rpc('lb_submit', { p_secret: A, p_day: day, p_points: Array(10).fill(150) }); check('impossible band rejected', r.err === 'bad_run', r.err);
  r = await rpc('lb_submit', { p_secret: A, p_day: day, p_points: Array(11).fill(100) }); check('wrong question count rejected', r.err === 'bad_run', r.err);
  r = await rpc('lb_submit', { p_secret: A, p_day: day, p_points: [100, 100, -30, 100, 100, 100, 100, 100, 100, 100] }); check('below -25 rejected', r.err === 'bad_run', r.err);
  console.log('waiting 21 s for the minimum run time...');
  await sleep(21_000);
  r = await rpc('lb_submit', { p_secret: A, p_day: day, p_points: [100, 80, 60, 100, -25, 100, 100, 40, 100, 100] });
  check('A submit ok, server total 755', r.ok && r.data.status === 'ok' && r.data.points === 755, r.data ?? r.err);
  r = await rpc('lb_submit', { p_secret: A, p_day: day, p_points: perfect }); check('second submission for the date ignored', r.ok && r.data.status === 'already' && r.data.points === 755, r.data ?? r.err);
  r = await rpc('lb_submit', { p_secret: B, p_day: day, p_points: [-25, -25, 100, 100, 100, 80, 80, 0, 20, 100] });
  check('B submit ok, miss clip -> 580', r.ok && r.data.points === 580, r.data ?? r.err);
  r = await rpc('lb_double', { p_secret: B, p_day: day }); check('double right after submit rejected', r.err === 'too_fast', r.err);
  await sleep(5_500);
  r = await rpc('lb_double', { p_secret: B, p_day: day }); check('B 2x reward -> 1160', r.ok && r.data.points === 1160, r.data ?? r.err);
  r = await rpc('lb_double', { p_secret: B, p_day: day }); check('2x only once', r.ok && r.data.status === 'already' && r.data.points === 1160, r.data ?? r.err);

  r = await rpc('lb_board', { p_period: 'today', p_secret: A });
  const ta = r.data?.top?.filter((x) => /^QaTest/.test(x.name)) ?? [];
  check('today board ranks B (1160) above A (755) with profile names + avatars', ta.length === 2 && ta[0].name === 'QaTestBravo' && ta[0].points === 1160 && ta[0].character === 'char3' && ta[0].outfit === 2 && ta[1].name === 'QaTest Alpha' && ta[1].character === 'char2' && ta[1].outfit === 1 && ta[1].points === 755 && ta[0].rank < ta[1].rank, ta);
  check('own row: A listed with rank', r.data?.me?.listed === true && r.data.me.points === 755 && r.data.me.today_submitted === true && ta[1].me === true, r.data?.me);
  check('count grew by 2', r.data?.count === before + 2, { before, now: r.data?.count });
  for (const p of ['week', 'all']) {
    r = await rpc('lb_board', { p_period: p, p_secret: B });
    const t = r.data?.top?.filter((x) => /^QaTest/.test(x.name)) ?? [];
    check(`${p} board has both with summed points`, t.length === 2 && t.some((x) => x.points === 1160 && x.me === true) && t.some((x) => x.points === 755), t);
  }
  r = await rpc('lb_set_hidden', { p_secret: A, p_hidden: true }); check('hide A', r.ok && r.data.hidden === true, r.data ?? r.err);
  r = await rpc('lb_board', { p_period: 'today', p_secret: A });
  check('hidden A is off the board, own row still known', !r.data.top.some((x) => x.name === 'QaTest Alpha') && r.data.me.listed === false && r.data.me.points === 755, r.data.me);
  r = await rpc('lb_set_hidden', { p_secret: A, p_hidden: false });
  r = await rpc('lb_use_profile', { p_secret: A, p_use: false }); check('anonymous name: Player######', r.ok && /^Player\d{6}$/.test(r.data.nickname) && r.data.name_status === 'custom', r.data ?? r.err);
  r = await rpc('lb_profile', { p_secret: A, p_name: 'QaTest Alpha', p_character: 'char2', p_outfit: 1 }); check('profile sync keeps the anonymous name', /^Player\d{6}$/.test(r.data?.nickname), r.data);
  r = await rpc('lb_claim_name', { p_secret: B, p_name: 'QaTest Alpha', p_character: 'char3', p_outfit: 2 }); check('freed name can be claimed by someone else', r.ok && r.data.nickname === 'QaTest Alpha', r.data ?? r.err);
  r = await rpc('lb_board', { p_period: 'today' }); check('board shows anonymous A, not its old name under A', r.data.top.filter((x) => x.name === 'QaTest Alpha').length === 1);
  r = await rpc('lb_board', { p_period: 'bogus' }); check('bad period rejected', r.err === 'bad_period', r.err);
} catch (e) { console.error(e); fails++; }
finally {
  if (process.env.KEEP) console.log('KEEP=1: rows kept. Secrets:', A, B);
  else {
    for (const s of [A, B]) { const r = await rpc('lb_delete_me', { p_secret: s }); check('cleanup delete_me', r.ok, r.data ?? r.err); }
    const r = await rpc('lb_board', { p_period: 'today' }); check('cleanup: no QaTest rows remain', !r.data.top.some((x) => /^QaTest/.test(x.name)), r.data.count);
  }
  console.log(fails ? `${fails} FAILED` : 'ALL PASSED');
  process.exit(fails ? 1 : 0);
}
