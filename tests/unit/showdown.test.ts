import * as fs from 'fs';
import * as path from 'path';
import { bandPoints, pickPoints, accuracy, decideWinner, finalScore, TIMEOUT_POINTS, ITEMS_PER_MATCH, normalizeCode, inviteCodeFromSearch, inviteLink, phaseAt, msLeft, clockText, betterOffset, errorText, expiresIn, CODE_ALPHABET, REVEAL_MS, SERVER_PAUSE_MS } from '../../src/showdown/logic';
import { CLOSENESS_BANDS, WRONG_PENALTY } from '../../src/game/scoring';
import { SD_ITEMS, SD_IMG } from '../../src/showdown/catalog';
import { PRICE_PROMPT, AVG_LABEL } from '../../src/game/prompt';
import { generateChoices } from '../../src/game/choices';

const MIG = path.join(__dirname, '../../supabase/migrations');
const POOL: { id: string; name: string; listing: string; img: string; price: number; seller: string; url: string; checked_on: string; avg_of_retailers: number; retail_prices: { seller: string; price: number; url: string }[] }[] =
  JSON.parse(fs.readFileSync(path.join(__dirname, '../../supabase/showdown-pool.json'), 'utf8')).items;
const read = (f: string) => fs.readFileSync(path.join(MIG, fs.readdirSync(MIG).find((x) => x.includes(f))!), 'utf8');

describe('showdown scoring (mirrors showdown.band_points / submit_answer)', () => {
  test('closeness bands, same table as the Daily Run', () => {
    expect([0, 1, 1.0001, 5, 5.01, 10, 10.5, 20, 20.1, 35, 35.5, 50, 50.01, 99, Infinity].map(bandPoints))
      .toEqual([100, 100, 80, 80, 60, 60, 40, 40, 20, 20, 10, 10, -25, -25, -25]);
    expect(WRONG_PENALTY).toBe(25);
  });
  test('exact pick = 100 even when another option is within 1%', () => {
    expect(pickPoints(100, 100, true, 0)).toBe(100);
    expect(pickPoints(104, 100, false, 0)).toBe(80);
    expect(pickPoints(193, 100, false, 500)).toBe(-25);
  });
  test('running score never drops below 0', () => {
    expect(pickPoints(300, 100, false, 0)).toBe(0);
    expect(pickPoints(300, 100, false, 10)).toBe(-10);
    expect(pickPoints(300, 100, false, 60)).toBe(-25);
  });
  test('accuracy = correct / answered', () => {
    expect(accuracy(0, 0)).toBe(0); expect(accuracy(3, 4)).toBe(75); expect(accuracy(2, 3)).toBe(67);
  });
  test('server SQL uses the same band thresholds and points', () => {
    const files = fs.readdirSync(MIG).filter((x) => fs.readFileSync(path.join(MIG, x), 'utf8').includes('function showdown.band_points')).sort();
    const sql = fs.readFileSync(path.join(MIG, files[files.length - 1]), 'utf8');
    const start = sql.lastIndexOf('function showdown.band_points');
    const open = sql.indexOf('$$', start);
    const body = sql.slice(start, sql.indexOf('$$', open + 2) + 2);
    const pairs = [...body.matchAll(/p_pct <= (\d+) then (-?\d+)/g)].map((m) => ({ maxPct: +m[1], points: +m[2] }));
    expect(pairs).toEqual(CLOSENESS_BANDS);
    expect(body).toMatch(/else -25/);
  });
  test('server reveal pause is shorter than the client reveal (no false "too fast")', () => {
    const sql = read('showdown_schema');
    expect(sql).toContain(`interval '${SERVER_PAUSE_MS.exact} milliseconds'`);
    expect(sql).toContain(`interval '${SERVER_PAUSE_MS.miss} milliseconds'`);
    expect(REVEAL_MS.exact - SERVER_PAUSE_MS.exact).toBeGreaterThanOrEqual(200);
    expect(REVEAL_MS.miss - SERVER_PAUSE_MS.miss).toBeGreaterThanOrEqual(200);
  });
});

describe('winner (David, Nov 20 4:52 PM): highest points, then more right answers, else a draw', () => {
  test('highest total points wins, even with fewer right answers', () => {
    expect(decideWinner({ correct: 6, score: 780, answered: 10 }, { correct: 7, score: 760, answered: 10 })).toBe('host');
    expect(decideWinner({ correct: 9, score: 400, answered: 10 }, { correct: 4, score: 900, answered: 10 })).toBe('guest');
  });
  test('equal points: more right answers wins, else a draw', () => {
    expect(decideWinner({ correct: 5, score: 600, answered: 10 }, { correct: 4, score: 600, answered: 10 })).toBe('host');
    expect(decideWinner({ correct: 5, score: 600, answered: 9 }, { correct: 5, score: 600, answered: 10 })).toBe('tie');
    expect(decideWinner({ correct: 0, score: 0, answered: 0 }, { correct: 0, score: 0, answered: 0 })).toBe('tie');
  });
  test('unanswered items score as timeouts (-25 each), never below 0', () => {
    expect(TIMEOUT_POINTS).toBe(-25);
    expect(finalScore(700, 10, 10)).toBe(700);
    expect(finalScore(700, 6, 10)).toBe(600);
    expect(finalScore(40, 2, 10)).toBe(0);
    expect(finalScore(0, 0, 10)).toBe(0);
  });
  test('SQL tick() applies the same order, the same timeout rule, and ends early when both finished', () => {
    const sql = read('showdown_ten_items');
    const t = sql.slice(sql.indexOf('create or replace function showdown.tick')).replace(/\s+/g, ' ');
    expect(t).toContain("when h.score > g.score then 'host' when g.score > h.score then 'guest' when h.correct > g.correct then 'host' when g.correct > h.correct then 'guest' else 'tie'");
    expect(t).toContain('score = greatest(score - 25 * greatest(m.item_count - answered, 0), 0)');
    expect(t).toContain("(h.answered >= m.item_count and g.answered >= m.item_count) or now() > m.ends_at + interval '2 seconds'");
    expect(sql).toContain('perform showdown.tick(p_match); -- both finished all items');
  });
});

describe('10 items per match, never repeated (David, Nov 20 4:09 + 4:52 PM)', () => {
  const sql = read('showdown_ten_items');
  test('the latest create_match draws exactly 10 different active items', () => {
    expect(ITEMS_PER_MATCH).toBe(10);
    const cm = sql.slice(sql.indexOf('create or replace function showdown.create_match'), sql.indexOf('create or replace function showdown.tick'));
    expect(cm).toContain('per_match constant int := 10;');
    expect(cm).toMatch(/select least\(per_match, count\(\*\)\)::int into n from showdown\.items where active/);
    expect(cm).toMatch(/row_number\(\) over \(order by md5\(v_seed::text \|\| ':' \|\| it\.id\)\)/);
    expect(cm).toContain('where s.idx < n');
    expect(cm).not.toMatch(/generate_series/);
    // nothing after this migration redefines create_match
    const me = fs.readdirSync(MIG).find((x) => x.includes('showdown_ten_items'))!;
    for (const f of fs.readdirSync(MIG).filter((f) => f > me)) expect(fs.readFileSync(path.join(MIG, f), 'utf8')).not.toMatch(/function showdown\.create_match\s*\(/); // create_match_mode (Higher or Lower) only delegates
  });
  test('the database itself rejects a repeated item in a match', () => {
    expect(read('showdown_unique_pool')).toMatch(/create unique index if not exists match_rounds_no_repeat on showdown\.match_rounds \(match_id, item_id\)/);
  });
  test('simulated draw (same rule as SQL): 10 distinct items, different per seed, identical for both players', () => {
    const crypto = require('crypto');
    const md5 = (x: string) => crypto.createHash('md5').update(x).digest('hex');
    const draw = (seed: number) => [...POOL].sort((x, y) => (md5(`${seed}:${x.id}`) < md5(`${seed}:${y.id}`) ? -1 : 1)).slice(0, 10).map((i) => i.id);
    for (let seed = 1; seed < 200; seed++) { const d = draw(seed); expect(new Set(d).size).toBe(10); }
    expect(draw(1)).not.toEqual(draw(2));
    expect(draw(7)).toEqual(draw(7));
    // the big pool keeps matches varied: two random matches rarely share an item
    let shared = 0; for (let s = 1; s <= 100; s++) shared += draw(s).filter((x) => draw(s + 1000).includes(x)).length;
    expect(shared / 100).toBeLessThan(1);
  });
});

describe('item pool: real retail listings with sources', () => {
  test('several hundred unique items, every one with price, seller, https listing URL and check date', () => {
    expect(POOL.length).toBeGreaterThanOrEqual(300);
    expect(new Set(POOL.map((i) => i.id)).size).toBe(POOL.length);
    expect(new Set(POOL.map((i) => i.name.toLowerCase())).size).toBe(POOL.length);
    for (const i of POOL) {
      expect(i.price).toBeGreaterThan(0);
      expect(i.seller.length).toBeGreaterThan(1);
      expect(i.url).toMatch(/^https:\/\/[^ ]+$/);
      expect(i.checked_on).toMatch(/^2026-\d\d-\d\d$/);
      // price = the AVERAGE of the sourced retailer prices (one per retailer)
      const per: Record<string, number> = {};
      for (const r of i.retail_prices) { expect(r.url).toMatch(/^https:\/\//); const k = r.seller.toLowerCase().replace('.com', '').replace("'", '').split(' ')[0]; per[k] = Math.min(per[k] ?? Infinity, r.price); }
      const vals = Object.values(per);
      expect(vals.length).toBe(i.avg_of_retailers);
      expect(Math.abs(i.price - vals.reduce((a, b) => a + b, 0) / vals.length)).toBeLessThanOrEqual(0.0051); // rounded to cents
    }
  });
  test('the prompt never shows a price: exact wording on every item, both modes; price revealed only after answering', () => {
    expect(PRICE_PROMPT).toBe("What's the average price of this item?");
    expect(AVG_LABEL).toBe('Avg retail price');
    const sdScr = fs.readFileSync(path.join(__dirname, '../../src/screens/ShowdownScreens.tsx'), 'utf8');
    const round = fs.readFileSync(path.join(__dirname, '../../src/screens/RoundScreen.tsx'), 'utf8');
    expect(sdScr).toContain('{PRICE_PROMPT}'); expect(round).toContain('{PRICE_PROMPT}');
    expect(sdScr).toMatch(/\{reveal \? <>[\s\S]*\{AVG_LABEL\}: \{formatMoney\(reveal\.price\)\}/);
  });
  test('client catalog = pool (names, art) and carries NO prices', () => {
    expect(SD_ITEMS.map((i) => i.id)).toEqual(POOL.map((i) => i.id));
    for (const i of SD_ITEMS) { expect(SD_IMG[i.img]).toBeTruthy(); expect(i.name.length).toBeLessThanOrEqual(42); expect((i as any).price).toBeUndefined(); }
    const src = fs.readFileSync(path.join(__dirname, '../../src/showdown/catalog.ts'), 'utf8');
    expect(src).not.toMatch(/"price"/);
  });
});

describe('invite links', () => {
  test('codes: 6 chars, unambiguous alphabet, case/space tolerant', () => {
    expect(normalizeCode('ab3dkx')).toBe('AB3DKX');
    expect(normalizeCode(' ab-3dkx ')).toBe('AB3DKX');
    expect(normalizeCode('AB0DKX')).toBeNull(); // 0 not in alphabet
    expect(normalizeCode('ABCDE')).toBeNull();
    expect(normalizeCode(null)).toBeNull();
    expect(CODE_ALPHABET).not.toMatch(/[01IOL]/);
    expect(read('showdown_schema')).toContain(`'${CODE_ALPHABET}'`);
  });
  test('?vs=CODE parsing and link building (root URL, SPA-safe)', () => {
    expect(inviteCodeFromSearch('?vs=abcdef')).toBe('ABCDEF');
    expect(inviteCodeFromSearch('?c=2026-11-20&vs=QWERTY')).toBe('QWERTY');
    expect(inviteCodeFromSearch('?vs=<script>')).toBeNull();
    expect(inviteCodeFromSearch('')).toBeNull();
    expect(inviteLink('https://pricelife.netlify.app/', 'ABCDEF')).toBe('https://pricelife.netlify.app/?vs=ABCDEF');
    expect(inviteLink('https://pricelife.netlify.app/?vs=OLD#x', 'ABCDEF')).toBe('https://pricelife.netlify.app/?vs=ABCDEF');
    expect(inviteLink('https://x.dev/sub', 'ABCDEF')).toBe('https://x.dev/sub/?vs=ABCDEF');
  });
  test('error copy for every server error a player can hit', () => {
    for (const c of ['not_found', 'expired', 'cancelled', 'full', 'offline', 'too_many_open']) expect(errorText(c)).not.toMatch(/Something went wrong/);
    expect(errorText('weird')).toMatch(/Something went wrong/);
    expect(expiresIn('2026-11-21T12:00:00Z', Date.parse('2026-11-20T12:00:00Z'))).toBe('24h 0m');
    expect(expiresIn('2026-11-20T12:00:00Z', Date.parse('2026-11-20T12:30:00Z'))).toBe('expired');
  });
});

describe('shared clock', () => {
  const m = { status: 'live', start_at: '2026-11-20T18:00:05.000Z', ends_at: '2026-11-20T18:02:05.000Z' };
  test('phases from server timestamps', () => {
    expect(phaseAt({ ...m, status: 'waiting', start_at: null, ends_at: null }, 0)).toBe('lobby');
    expect(phaseAt(m, Date.parse('2026-11-20T18:00:01Z'))).toBe('countdown');
    expect(phaseAt(m, Date.parse('2026-11-20T18:01:00Z'))).toBe('playing');
    expect(phaseAt(m, Date.parse('2026-11-20T18:02:05Z'))).toBe('grace');
    expect(phaseAt({ ...m, status: 'done' }, 0)).toBe('over');
    expect(phaseAt({ ...m, status: 'expired' }, 0)).toBe('over');
  });
  test('time left and clock text', () => {
    expect(msLeft(m, Date.parse('2026-11-20T18:00:00Z'))).toBe(120_000);
    expect(msLeft(m, Date.parse('2026-11-20T18:01:05Z'))).toBe(60_000);
    expect(msLeft(m, Date.parse('2026-11-20T18:09:00Z'))).toBe(0);
    expect(clockText(120_000)).toBe('2:00'); expect(clockText(59_001)).toBe('1:00'); expect(clockText(9_500)).toBe('0:10'); expect(clockText(0)).toBe('0:00');
  });
  test('clock offset keeps the lowest-latency sample', () => {
    let o = betterOffset(null, 1000, 1200, new Date(5100).toISOString());
    expect(o).toEqual({ offset: 4000, rtt: 200 });
    o = betterOffset(o, 2000, 2050, new Date(6025 + 5).toISOString());
    expect(o).toEqual({ offset: 4005, rtt: 50 });
    expect(betterOffset(o, 3000, 3900, new Date(1).toISOString())).toBe(o);
  });
});

describe('server pool = showdown-pool.json + the existing 6-choice generator', () => {
  const sql = read('showdown_avg_prices');
  test('every pool item, price and source is on the server and active', () => {
    const q = (x: string) => x.replace(/'/g, "''");
    for (const it of POOL) expect(sql).toContain(`('${q(it.id)}', '${q(it.name)}', ${it.price}, '${q(it.listing)}', '${q(it.seller)}', '${q(it.url)}', '${it.checked_on}', true)`);
    expect(sql).toContain('update showdown.items set active = false;');
  });
  test('every stored option set is exactly generateChoices(price, "showdown|v<k>|<id>")', () => {
    const rows = [...sql.matchAll(/\('([^']+)', (\d+), '\{([^}]*)\}', (\d)\)/g)];
    expect(rows.length).toBe(POOL.length * 8);
    const byId = Object.fromEntries(POOL.map((i) => [i.id, i]));
    for (const r of rows) {
      const it = byId[r[1]]; const c = generateChoices(it.price, `showdown|v${r[2]}|${it.id}`);
      expect(r[3].split(',').map(Number)).toEqual(c.options);
      expect(+r[4]).toBe(c.correctIndex);
      expect(c.options[c.correctIndex]).toBe(it.price);
    }
  });
});

describe('client never ships match answers', () => {
  test('the client API types/rounds carry no correct index or price before answering', () => {
    const api = fs.readFileSync(path.join(__dirname, '../../src/showdown/api.ts'), 'utf8');
    expect(api).toMatch(/interface Round \{ idx: number; item_id: string; options\?: number\[\];/);
    // Higher or Lower: a price only for item 0 / already answered items (or once the match is over)
    expect(read('showdown_higher_lower')).toContain(`'price', case when r.idx <= n or m.status = 'done' then it.price end`);
    const sql = read('showdown_schema');
    const gr = sql.slice(sql.indexOf('create function showdown.get_rounds'), sql.indexOf('$$;', sql.indexOf('create function showdown.get_rounds')));
    expect(gr).not.toMatch(/correct_index|price/);
  });
  test('no service-role key in the client', () => {
    const cfg = fs.readFileSync(path.join(__dirname, '../../src/showdown/config.ts'), 'utf8');
    expect(cfg).toMatch(/sb_publishable_/);
    expect(cfg).not.toMatch(/service_role|sb_secret_/);
  });
});
