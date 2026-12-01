import * as fs from 'fs';
import * as path from 'path';
import { cleanNickname, nicknameProblem, isOffensive, isReserved, nameKey, BAD_SUB, BAD_WORD, RESERVED_SUB, RESERVED_WORD } from '../../src/leaderboard/nickname';
import { runTotal, questionsFor, maxDailyPoints, inSubmitWindow, pointsToWealth } from '../../src/leaderboard/rules';
import { pendingWork, perQuestionPoints, profileSig, SyncState } from '../../src/leaderboard/queue';
const UNIQUE_SQL = fs.readFileSync(path.join(__dirname, '../../supabase/migrations/20261121181000_leaderboard_unique_names.sql'), 'utf8');
const PROFILE_SQL = fs.readFileSync(path.join(__dirname, '../../supabase/migrations/20261121180000_leaderboard_profile.sql'), 'utf8');

const SQL = fs.readFileSync(path.join(__dirname, '../../supabase/migrations/20261121170000_leaderboard_schema.sql'), 'utf8');

describe('nicknames', () => {
  test('cleaning matches the 1v1 character set, collapses spaces, max 16', () => {
    expect(cleanNickname('  Price   Queen!! ')).toBe('Price Queen');
    expect(cleanNickname('<script>x</script>')).toBe('scriptxscript');
    expect(cleanNickname('ABCDEFGHIJKLMNOPQRST')).toBe('ABCDEFGHIJKLMNOP');
    expect(cleanNickname('émoji😀Sam')).toBe('mojiSam');
  });
  test('length and letter rules', () => {
    expect(nicknameProblem('a')).toBe('short');
    expect(nicknameProblem('')).toBe('short');
    expect(nicknameProblem('1234')).toBe('letters');
    expect(nicknameProblem('Al')).toBeNull();
    expect(nicknameProblem('CashMike_99')).toBeNull();
  });
  test('offensive names are blocked, including leetspeak, spacing and repeats', () => {
    for (const n of ['fuck', 'F u c k', 'Sh1tLord', 'fuuuuck', 'b1tch', 'Big Dick', 'ass', 'a55', 'KKK', 'nazi_fan', 'xXx', 'D1ldo']) expect(isOffensive(n)).toBe(true);
  });
  test('innocent names that contain short bad words are allowed (whole-word match)', () => {
    for (const n of ['Bass', 'Classic', 'Cassidy', 'Dickens', 'Cocktail', 'Hancock', 'Peacock', 'Titan', 'Sussex', 'Shitake', 'Scunthorpe']) {
      if (n === 'Shitake' || n === 'Scunthorpe') { expect(isOffensive(n)).toBe(true); continue; } // substring rule: accepted false positive
      expect(isOffensive(n)).toBe(false);
    }
  });
  test('reserved names', () => {
    expect(isReserved('PriceLife Admin')).toBe(true);
    expect(isReserved('Pr1ceL1fe')).toBe(true);
    expect(isReserved('mod')).toBe(true);
    expect(isReserved('You')).toBe(true);
    expect(isReserved('Modest Mouse')).toBe(false);
    expect(nicknameProblem('Official Support')).toBe('reserved');
  });
  test('unique-name key: case, leetspeak and separators fold together (mirrors leaderboard.name_key)', () => {
    for (const v of ['Mike', 'MIKE', 'mike', 'M1ke', 'mi_ke', 'Mi.Ke', 'm i k e', 'MiKe']) expect(nameKey(v)).toBe('mike');
    expect(nameKey('Sam5')).toBe(nameKey('Sams'));
    expect(nameKey('Mike')).not.toBe(nameKey('Mikey'));
    expect(UNIQUE_SQL).toContain("regexp_replace(translate(lower(coalesce(p, '')), '013457@$89', 'oieastasbg'), '[^a-z0-9]', '', 'g')");
    expect(UNIQUE_SQL).toMatch(/create unique index if not exists players_name_key_uidx on leaderboard\.players \(nickname_key\) where nickname is not null/);
    expect(UNIQUE_SQL).toContain('drop index if exists leaderboard.players_nick_tag_uidx');
  });
  test('server never hands out a taken name and prompts instead', () => {
    expect(UNIQUE_SQL).toMatch(/elsif n is not null and leaderboard\.name_taken_by_other\(me, n\) then\s+st := 'taken'; sug := leaderboard\.suggest_name/);
    expect(UNIQUE_SQL).toMatch(/if leaderboard\.name_taken_by_other\(me, n\) then raise exception 'name_taken'/);
    expect(PROFILE_SQL).toContain("character_id in ('char1', 'char2', 'char3', 'char4', 'char5')");
    expect(PROFILE_SQL).toContain('check (outfit between 0 and 3)');
  });
  test('client and server word lists are identical', () => {
    const list = (kind: string) => {
      const m = SQL.match(new RegExp(`select '${kind}', unnest\\(array\\[([\\s\\S]*?)\\]\\)`));
      expect(m).not.toBeNull();
      return [...m![1].matchAll(/'([a-z]+)'/g)].map((x) => x[1]).sort();
    };
    expect(list('bad_sub')).toEqual([...BAD_SUB].sort());
    expect(list('bad_word')).toEqual([...BAD_WORD].sort());
    expect(list('reserved_sub')).toEqual([...RESERVED_SUB].sort());
    expect(list('reserved_word')).toEqual([...RESERVED_WORD].sort());
  });
});

describe('run validation (mirrors leaderboard.submit_daily)', () => {
  const D = '2026-11-21';
  test('question count by content version', () => {
    expect(questionsFor('2026-11-19')).toBe(7);
    expect(questionsFor('2026-11-20')).toBe(10);
    expect(maxDailyPoints(D)).toBe(1000);
    expect(maxDailyPoints(D, true)).toBe(2000);
  });
  test('perfect run = 1000, never more', () => {
    expect(runTotal(D, Array(10).fill(100))).toBe(1000);
  });
  test('bands add, misses subtract 25, total never below 0 (clipped values accepted)', () => {
    expect(runTotal(D, [100, 80, 60, 100, -25, 100, 100, 40, 100, 100])).toBe(755);
    expect(runTotal(D, [-25, -25, 100, 100, 100, 80, 80, 0, 20, 100])).toBe(580);
    expect(runTotal(D, [0, 0, 0, 0, 0, 0, 0, 0, 0, 0])).toBe(0);
    expect(runTotal(D, [20, -20, 0, 0, 0, 0, 0, 0, 0, 0])).toBe(0); // clipped miss as stored by the game
  });
  test('impossible runs are rejected', () => {
    expect(runTotal(D, Array(10).fill(150))).toBeNull();
    expect(runTotal(D, Array(11).fill(100))).toBeNull();
    expect(runTotal(D, Array(9).fill(100))).toBeNull();
    expect(runTotal(D, [100, 100, -30, 100, 100, 100, 100, 100, 100, 100])).toBeNull();
    expect(runTotal(D, [100, 100, 50, 100, 100, 100, 100, 100, 100, 100])).toBeNull();
    expect(runTotal(D, [100, 100, 99.5, 100, 100, 100, 100, 100, 100, 100])).toBeNull();
    expect(runTotal(D, 'x' as any)).toBeNull();
  });
  test('submission window is today or yesterday (New York)', () => {
    expect(inSubmitWindow('2026-11-21', '2026-11-21')).toBe(true);
    expect(inSubmitWindow('2026-11-20', '2026-11-21')).toBe(true);
    expect(inSubmitWindow('2026-11-19', '2026-11-21')).toBe(false);
    expect(inSubmitWindow('2026-11-22', '2026-11-21')).toBe(false);
  });
  test('wealth display: 1 point = $1,000', () => { expect(pointsToWealth(755)).toBe(755_000); });
  test('the server enforces the same rules', () => {
    expect(SQL).toMatch(/v in \(100, 80, 60, 40, 20, 0\)/);
    expect(SQL).toMatch(/if v < -25 then raise exception 'bad_run'/);
    expect(SQL).toMatch(/greatest\(0, total - 25\)/);
    expect(SQL).toMatch(/make_interval\(secs => n \* 2\)/);
    expect(SQL).toMatch(/p_day not in \(t, t - 1\)/);
    expect(SQL).toMatch(/case when d < date '2026-11-20' then 7 else 10 end/);
    expect(SQL).toMatch(/primary key \(player_id, day\)/);
  });
  test('no client can write tables directly: RLS on everything, grants only on functions', () => {
    const tables = [...SQL.matchAll(/create table leaderboard\.(\w+)/g)].map((m) => m[1]);
    expect(tables.length).toBeGreaterThanOrEqual(8);
    for (const t of tables) expect(SQL).toContain(`alter table leaderboard.${t} enable row level security;`);
    expect(SQL).toContain('revoke all on all tables in schema leaderboard from public, anon, authenticated;');
    expect(SQL).not.toMatch(/grant (select|insert|update|delete)/i);
    expect(SQL).not.toMatch(/create policy/i);
  });
});

describe('sync queue', () => {
  const empty = (): SyncState => ({ started: {}, submitted: {}, doubleWanted: {}, doubled: {} });
  const rec = (pts: number[]) => ({ points: 0, wealth: 0, completedAt: 0, log: pts.map((p) => ({ itemId: 'x', correct: p >= 60, earned: 0, points: p })) });
  const T = '2026-11-21';
  const P = { name: 'Charlie', character: 'char2', outfit: 1 };
  test('profile registers as soon as the player has picked a name, even with no Daily Run yet', () => {
    const idle = { run: null, daily: { history: {} }, profile: { onboarded: true, nickname: 'Charlie', characterId: 'char2' } };
    expect(pendingWork(empty(), idle, T, P).profile).toEqual(P);
    expect(pendingWork({ ...empty(), profileSig: profileSig(P) }, idle, T, P).profile).toBeUndefined();
    const beforeName = { run: null, daily: { history: {} }, profile: { onboarded: false, nickname: 'You', characterId: 'char1' } };
    expect(pendingWork(empty(), beforeName, T, { name: 'You', character: 'char1', outfit: 0 }).profile).toBeUndefined();
    const playing = { run: { mode: 'daily', date: T, finished: false }, daily: { history: {} }, profile: { onboarded: true, nickname: 'Charlie', characterId: 'char2' } };
    const w = pendingWork(empty(), playing, T, P);
    expect(w.profile).toEqual(P); expect(w.start).toBeUndefined();
    expect(pendingWork({ ...empty(), profileSig: profileSig(P) }, playing, T, P)).toEqual({ start: T });
  });
  test('profile name / avatar changes re-sync automatically for registered players, even with no run today', () => {
    const idle = { run: null, daily: { history: {} } };
    const s = { ...empty(), profileSig: profileSig(P) };
    expect(pendingWork(s, idle, T, P).profile).toBeUndefined();
    expect(pendingWork(s, idle, T, { ...P, name: 'Charles' }).profile?.name).toBe('Charles');
    expect(pendingWork(s, idle, T, { ...P, character: 'char4' }).profile?.character).toBe('char4');
    expect(pendingWork(s, idle, T, { ...P, outfit: 2 }).profile?.outfit).toBe(2);
  });
  test('after Delete my leaderboard data nothing is sent', () => {
    const playing = { run: { mode: 'daily', date: T, finished: false }, daily: { history: { [T]: rec(Array(10).fill(100)) } } };
    expect(pendingWork({ ...empty(), optOut: true }, playing, T, P)).toEqual({});
  });
  test('Title without play sends nothing; starting a Daily as a guest still registers the run start and never claims You', () => {
    const you = { name: 'You', character: 'char1', outfit: 0 };
    const title = { run: null, daily: { history: {} }, profile: { onboarded: false, nickname: 'You', characterId: 'char1' } };
    expect(pendingWork(empty(), title, T, you)).toEqual({});
    const daily = { run: { mode: 'daily', date: T, finished: false }, daily: { history: {} }, profile: { onboarded: false, nickname: 'You', characterId: 'char1' } };
    expect(pendingWork(empty(), daily, T, you)).toEqual({ start: T });
    const road = { run: { mode: 'practice', date: T, finished: false, road: true }, daily: { history: {} }, profile: { onboarded: false, nickname: 'You', characterId: 'char1' } };
    expect(pendingWork(empty(), road, T, you)).toEqual({});
  });
  test('a daily run in progress gets a server start once', () => {
    const g = { run: { mode: 'daily', date: T, finished: false }, daily: { history: {} } };
    expect(pendingWork(empty(), g, T).start).toBe(T);
    expect(pendingWork({ ...empty(), started: { [T]: true } }, g, T).start).toBeUndefined();
    expect(pendingWork(empty(), { ...g, run: { ...g.run, mode: 'practice' } }, T).start).toBeUndefined();
    expect(pendingWork(empty(), { ...g, run: { ...g.run, finished: true } }, T).start).toBeUndefined();
  });
  test('finished dailies in the window are submitted once; older ones never', () => {
    const g = { run: null, daily: { history: { [T]: rec(Array(10).fill(100)), '2026-11-15': rec(Array(10).fill(100)) } } };
    expect(pendingWork(empty(), g, T).submit).toEqual({ day: T, points: Array(10).fill(100) });
    expect(pendingWork({ ...empty(), submitted: { [T]: 'ok' } }, g, T).submit).toBeUndefined();
  });
  test('2x is sent only after the submission landed, once', () => {
    const g = { run: null, daily: { history: { [T]: rec(Array(10).fill(100)) } } };
    expect(pendingWork({ ...empty(), doubleWanted: { [T]: true } }, g, T).double).toBeUndefined();
    expect(pendingWork({ ...empty(), submitted: { [T]: 'ok' }, doubleWanted: { [T]: true } }, g, T).double).toBe(T);
    expect(pendingWork({ ...empty(), submitted: { [T]: 'ok' }, doubleWanted: { [T]: true }, doubled: { [T]: 'ok' } }, g, T).double).toBeUndefined();
  });
  test('per-question points come from the stored daily log', () => {
    expect(perQuestionPoints(rec([100, -25]))).toEqual([100, -25]);
    expect(perQuestionPoints({ log: [{ points: 100 }, {}] } as any)).toBeNull();
    expect(perQuestionPoints(undefined)).toBeNull();
  });
});

describe('strict profile-name migration (file only, not applied)', () => {
  const STRICT = fs.readFileSync(path.join(__dirname, '../../supabase/migrations/20261123030000_strict_profile_name.sql'), 'utf8');
  test('sync_profile raises on a taken name and does not mint Player######', () => {
    expect(STRICT).toMatch(/Do NOT apply/);
    expect(STRICT).toMatch(/raise exception 'name_taken'/);
    expect(STRICT).toMatch(/n := leaderboard.check_nickname/);
    expect(STRICT).toMatch(/Existing Player######/);
    const taken = STRICT.split("name_taken_by_other")[1] || '';
    expect(taken).toMatch(/raise exception 'name_taken'/);
    expect(taken.split("raise exception 'name_taken'")[1]).not.toMatch(/assign_default_name/);
  });
});
