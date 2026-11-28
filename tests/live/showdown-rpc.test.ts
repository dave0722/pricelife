/**
 * LIVE server tests: real RPCs against the real Supabase project (no mocks). Two/three test identities play real matches.
 * Run: npx jest --roots tests/live   (takes ~2.5 min: it waits out a real 2-minute match window)
 */
import { randomBytes } from 'crypto';
import { SUPABASE_URL, SUPABASE_KEY } from '../../src/showdown/config';
import { pickPoints, decideWinner, finalScore } from '../../src/showdown/logic';
import * as fs from 'fs';
import * as path from 'path';

jest.setTimeout(240_000);
const POOL: { id: string; price: number }[] = JSON.parse(fs.readFileSync(path.join(__dirname, '../../supabase/showdown-pool.json'), 'utf8')).items;
const ITEM = Object.fromEntries(POOL.map((i) => [i.id, i])); // the TEST knows the prices; the client catalog does not
type Res = { ok: boolean; status: number; data: any; err: string | null };
async function rpc(fn: string, body: any): Promise<Res> {
  const r = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${fn}`, { method: 'POST', headers: { apikey: SUPABASE_KEY, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const t = await r.text(); let d: any = null; try { d = JSON.parse(t); } catch {}
  return { ok: r.ok, status: r.status, data: d, err: r.ok ? null : d?.message ?? t };
}
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function player(name: string, ch = 'char2:1') {
  const secret = randomBytes(24).toString('hex');
  const r = await rpc('showdown_register', { p_secret: secret, p_name: name, p_character: ch });
  expect(r.ok).toBe(true);
  return { secret, name, call: (fn: string, args: any = {}) => rpc(fn, { p_secret: secret, ...args }) };
}
async function waitUntil(iso: string, extraMs = 0) { const d = Date.parse(iso) + extraMs - Date.now(); if (d > 0) await sleep(d); }

test('identity + name validation', async () => {
  expect((await rpc('showdown_register', { p_secret: 'short', p_name: 'X', p_character: 'char1' })).err).toBe('bad_identity');
  expect((await rpc('showdown_register', { p_secret: randomBytes(24).toString('hex'), p_name: '<b>', p_character: 'char1' })).err).toBe('bad_name');
  expect((await rpc('showdown_create', { p_secret: randomBytes(24).toString('hex') })).err).toBe('unknown_player');
  // no direct table access through the Data API
  const t = await fetch(`${SUPABASE_URL}/rest/v1/matches?select=*`, { headers: { apikey: SUPABASE_KEY } });
  expect(t.ok).toBe(false);
  const t2 = await fetch(`${SUPABASE_URL}/rest/v1/matches?select=*`, { headers: { apikey: SUPABASE_KEY, 'Accept-Profile': 'showdown' } });
  expect(t2.ok).toBe(false);
});

test('lobby rules: double join, third person, leave/rejoin, cancel, open-invite cap', async () => {
  const h = await player('LiveHost'), g = await player('LiveGuest'), x = await player('Stranger');
  const c = await h.call('showdown_create');
  expect(c.ok).toBe(true); expect(c.data.code).toMatch(/^[A-Z2-9]{6}$/); expect(c.data.status).toBe('waiting');
  const code = c.data.code, id = c.data.id;
  const pk = await g.call('showdown_peek', { p_code: code.toLowerCase() });
  expect(pk.data).toMatchObject({ status: 'waiting', joinable: true, host_name: 'LiveHost', role: null, match_id: null });
  expect((await h.call('showdown_peek', { p_code: code })).data).toMatchObject({ role: 'host', joinable: false, match_id: id });
  expect((await g.call('showdown_rounds', { p_match: id })).err).toBe('not_in_match');
  expect((await h.call('showdown_rounds', { p_match: id })).err).toBe('not_started');
  expect((await g.call('showdown_peek', { p_code: 'ZZZZZZ' })).data.status).toBe('not_found');
  const j = await g.call('showdown_join', { p_code: code });
  expect(j.data).toMatchObject({ status: 'ready', me: { role: 'guest', name: 'LiveGuest' }, opp: { role: 'host', name: 'LiveHost' } });
  expect((await g.call('showdown_join', { p_code: code })).data.id).toBe(id); // double-join is idempotent
  expect((await h.call('showdown_join', { p_code: code })).data.me.role).toBe('host'); // host re-opening own link
  expect((await x.call('showdown_join', { p_code: code })).err).toBe('full');
  expect((await x.call('showdown_peek', { p_code: code })).data).toMatchObject({ joinable: false, match_id: null });
  expect((await x.call('showdown_state', { p_match: id })).err).toBe('not_in_match');
  // guest leaves before start -> back to waiting; the stranger can take the seat
  expect((await g.call('showdown_leave', { p_match: id })).ok).toBe(true);
  expect((await h.call('showdown_state', { p_match: id })).data).toMatchObject({ status: 'waiting', opp: null });
  expect((await x.call('showdown_join', { p_code: code })).data.status).toBe('ready');
  // host cancels
  expect((await h.call('showdown_leave', { p_match: id })).data.status).toBe('cancelled');
  expect((await g.call('showdown_join', { p_code: code })).err).toBe('cancelled');
  // at most 5 open invites per player
  const ids: string[] = [];
  for (let i = 0; i < 5; i++) { const r = await h.call('showdown_create'); expect(r.ok).toBe(true); ids.push(r.data.id); }
  expect((await h.call('showdown_create')).err).toBe('too_many_open');
  for (const i of ids) await h.call('showdown_leave', { p_match: i });
});

test('a real 10-item match: shared start, identical unique rounds, server scoring, anti-cheat, timeouts, points win; early finish; a 0-0 tie', async () => {
  const h = await player('MatchHost', 'char1:2'), g = await player('MatchGuest', 'char4:0');
  const t1 = await player('TieHost'), t2 = await player('TieGuest');
  const e1 = await player('FastHost'), e2 = await player('FastGuest');
  const c = await h.call('showdown_create'); const id = c.data.id;
  expect(c.data.item_count).toBe(10);
  await g.call('showdown_join', { p_code: c.data.code });
  const tc = await t1.call('showdown_create'); const tid = tc.data.id;
  await t2.call('showdown_join', { p_code: tc.data.code });
  const ec = await e1.call('showdown_create'); const eid = ec.data.id;
  await e2.call('showdown_join', { p_code: ec.data.code });
  expect((await h.call('showdown_answer', { p_match: id, p_idx: 0, p_choice: 0 })).err).toBe('not_live');
  expect((await h.call('showdown_ready', { p_match: id })).data.status).toBe('ready');
  const live = await g.call('showdown_ready', { p_match: id });
  expect(live.data.status).toBe('live');
  await t1.call('showdown_ready', { p_match: tid }); await t2.call('showdown_ready', { p_match: tid });
  await e1.call('showdown_ready', { p_match: eid }); const eLive = await e2.call('showdown_ready', { p_match: eid });
  const { start_at, ends_at, server_now } = live.data;
  expect(Date.parse(start_at) - Date.parse(server_now)).toBeGreaterThan(4500);
  expect(Date.parse(ends_at) - Date.parse(start_at)).toBe(120_000);
  expect((await h.call('showdown_answer', { p_match: id, p_idx: 0, p_choice: 0 })).err).toBe('too_early');
  await waitUntil(start_at, -2500);
  const rh = (await h.call('showdown_rounds', { p_match: id })).data, rg = (await g.call('showdown_rounds', { p_match: id })).data;
  expect(rh).toEqual(rg); // identical items, order and options for both players
  // exactly 10 items, never the same item twice (David, Nov 20 4:09 + 4:52 PM)
  expect(rh).toHaveLength(10);
  expect(new Set(rh.map((r: any) => r.item_id)).size).toBe(10);
  for (const r of rh) expect(ITEM[r.item_id]).toBeTruthy(); // only items from the current real-price pool
  expect(rh.map((r: any) => r.idx)).toEqual(rh.map((_: any, i: number) => i));
  for (const r of rh) { expect(Object.keys(r).sort()).toEqual(['idx', 'item_id', 'options']); expect(r.options).toHaveLength(6); expect(r.options).toContain(ITEM[r.item_id].price); }
  await waitUntil(start_at, 100);
  expect((await h.call('showdown_answer', { p_match: id, p_idx: 1, p_choice: 0 })).err).toBe('out_of_order');
  expect((await h.call('showdown_answer', { p_match: id, p_idx: 0, p_choice: 7 })).err).toBe('bad_choice');
  // host: plays "perfectly" using the pool prices (proves the scoring), guest: taps option 0 on 6 items, then stops
  let hs = 0, gs = 0, hc = 0, gc = 0;
  const first = await h.call('showdown_answer', { p_match: id, p_idx: 0, p_choice: rh[0].options.indexOf(ITEM[rh[0].item_id].price) });
  expect(first.data).toMatchObject({ exact: true, points: 100, score: 100, answered: 1, correct: 1, replay: false });
  hs = 100; hc = 1;
  expect((await h.call('showdown_answer', { p_match: id, p_idx: 1, p_choice: 0 })).err).toBe('too_fast'); // reveal pause enforced
  const again = await h.call('showdown_answer', { p_match: id, p_idx: 0, p_choice: 3 }); // retry of an answered item
  expect(again.data).toMatchObject({ replay: true, choice: first.data.choice, points: 100, score: 100 });
  for (let i = 0; i < 6; i++) {
    const r = rg[i]; const price = ITEM[r.item_id].price;
    const a = await g.call('showdown_answer', { p_match: id, p_idx: i, p_choice: 0 });
    expect(a.ok).toBe(true);
    const exact = r.options[0] === price;
    expect(a.data.correct_index).toBe(r.options.indexOf(price));
    expect(a.data.price).toBe(price);
    expect(a.data.points).toBe(pickPoints(r.options[0], price, exact, gs));
    gs += a.data.points; gc += exact ? 1 : 0;
    expect(a.data.score).toBe(gs); expect(gs).toBeGreaterThanOrEqual(0);
    await sleep(exact ? 520 : 1270);
  }
  for (let i = 1; i < 10; i++) {
    await sleep(520);
    const a = await h.call('showdown_answer', { p_match: id, p_idx: i, p_choice: rh[i].options.indexOf(ITEM[rh[i].item_id].price) });
    expect(a.data.exact).toBe(true); hs += 100; hc += 1;
  }
  await sleep(520);
  expect((await h.call('showdown_answer', { p_match: id, p_idx: 10, p_choice: 0 })).err).toBe('no_more_items'); // finished: 10 is all
  const mid = (await g.call('showdown_state', { p_match: id })).data;
  expect(mid.status).toBe('live'); // the guest still has time for the other 4
  expect(mid.opp).toMatchObject({ answered: 10, correct: 10, score: 1000 });
  expect(mid.me).toMatchObject({ answered: 6, score: gs });
  // EARLY FINISH: both players of the other match answer all 10 -> it ends right away, long before the 2 minutes
  await waitUntil(eLive.data.start_at, 100);
  const er = (await e1.call('showdown_rounds', { p_match: eid })).data;
  let eh = 0, eg = 0;
  for (let i = 0; i < 10; i++) {
    const a1 = await e1.call('showdown_answer', { p_match: eid, p_idx: i, p_choice: er[i].options.indexOf(ITEM[er[i].item_id].price) });
    const a2 = await e2.call('showdown_answer', { p_match: eid, p_idx: i, p_choice: (er[i].correct_index ?? er[i].options.indexOf(ITEM[er[i].item_id].price) + 1) % 6 });
    eh = a1.data.score; eg = a2.data.score; await sleep(1270);
  }
  const eEnd = (await e1.call('showdown_state', { p_match: eid })).data;
  expect(eEnd.status).toBe('done');
  expect(Date.parse(eEnd.server_now)).toBeLessThan(Date.parse(eLive.data.ends_at) - 60_000);
  expect(eEnd).toMatchObject({ result: decideWinner({ correct: 10, score: eh, answered: 10 }, { correct: 0, score: eg, answered: 10 }) });
  expect(eEnd.me).toMatchObject({ answered: 10, timeouts: 0, score: 1000 });
  // the main match ends at the 2-minute mark: the guest's 4 unanswered items are timeouts (-25 each, floor 0)
  await waitUntil(ends_at, 2000);
  expect((await g.call('showdown_answer', { p_match: id, p_idx: 6, p_choice: 0 })).err).toMatch(/time_up|not_live/);
  await sleep(1500);
  const end = (await h.call('showdown_state', { p_match: id })).data;
  expect(end.status).toBe('done');
  const gFinal = finalScore(gs, 6, 10);
  expect(end.opp).toMatchObject({ answered: 6, timeouts: 4, score: gFinal });
  expect(end.me).toMatchObject({ answered: 10, timeouts: 0, score: 1000 });
  const want = decideWinner({ correct: hc, score: hs, answered: 10 }, { correct: gc, score: gFinal, answered: 6 });
  expect(want).toBe('host');
  expect(end.result).toBe(want);
  expect(end.outcome).toBe('win');
  const gEnd = (await g.call('showdown_state', { p_match: id })).data;
  expect(gEnd.outcome).toBe('loss');
  const hist = (await h.call('showdown_history', { p_limit: 10 })).data;
  expect(hist[0]).toMatchObject({ id, status: 'done', opp_name: 'MatchGuest', correct: hc, opp_correct: gc, score: hs, opp_score: gFinal });
  const mine = (await h.call('showdown_my_answers', { p_match: id })).data;
  expect(mine).toHaveLength(10);
  expect(new Set(mine.map((a: any) => a.item_id)).size).toBe(10); // never the same item twice
  // tie: nobody answered -> 10 timeouts each, 0-0, a draw
  const tie = (await t1.call('showdown_state', { p_match: tid })).data;
  expect(tie).toMatchObject({ status: 'done', result: 'tie', outcome: 'tie' });
  expect(tie.me).toMatchObject({ score: 0, timeouts: 10 });
  // a used link can't be joined by a third person afterwards
  const x = await player('LateComer');
  expect((await x.call('showdown_join', { p_code: c.data.code })).err).toBe('full');
});
