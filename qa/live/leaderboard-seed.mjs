// Screenshot fixtures on the REAL leaderboard, then cleanup. Uses three throwaway QA identities.
//   node qa/live/leaderboard-seed.mjs seed    -> QaTestBravo 1160 (2x, char3 Suit), QaTest Alpha 755 (char1 Collared); the browser
//                                                identity C then plays a real Daily Run in the E2E build (spec board mode)
//   node qa/live/leaderboard-seed.mjs clean   -> lb_delete_me for all three (removes every row they created)
const URL = 'https://gsbijqcjykwrrwqmeevp.supabase.co';
const KEY = 'sb_publishable_zmbx9JiDjKS6rIzFv0pZ7A_Mui38Pnt';
export const SECRETS = { A: 'qa-lbshot-a-0123456789abcdef0123456789abcdef', B: 'qa-lbshot-b-0123456789abcdef0123456789abcdef', C: 'qa-lbshot-c-0123456789abcdef0123456789abcdef' };
async function rpc(fn, body) {
  const r = await fetch(`${URL}/rest/v1/rpc/${fn}`, { method: 'POST', headers: { apikey: KEY, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const t = await r.text(); if (!r.ok) throw new Error(fn + ' ' + t); return JSON.parse(t);
}
const day = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }).format(new Date());
const cmd = process.argv[2];
if (cmd === 'seed') {
  await rpc('lb_profile', { p_secret: SECRETS.A, p_name: 'QaTest Alpha', p_character: 'char1', p_outfit: 1 });
  await rpc('lb_profile', { p_secret: SECRETS.B, p_name: 'QaTestBravo', p_character: 'char3', p_outfit: 2 });
  for (const s of [SECRETS.A, SECRETS.B]) await rpc('lb_start', { p_secret: s, p_day: day });
  await new Promise((r) => setTimeout(r, 21_000));
  console.log(await rpc('lb_submit', { p_secret: SECRETS.A, p_day: day, p_points: [100, 80, 60, 100, -25, 100, 100, 40, 100, 100] }));
  console.log(await rpc('lb_submit', { p_secret: SECRETS.B, p_day: day, p_points: [-25, -25, 100, 100, 100, 80, 80, 0, 20, 100] }));
  await new Promise((r) => setTimeout(r, 5_500));
  console.log(await rpc('lb_double', { p_secret: SECRETS.B, p_day: day }));
} else if (cmd === 'clean') {
  for (const s of Object.values(SECRETS)) console.log(await rpc('lb_delete_me', { p_secret: s }));
  const b = await rpc('lb_board', { p_period: 'today' }); console.log('today count after cleanup:', b.count, b.top.map((x) => x.name));
} else console.log('usage: seed | clean');
