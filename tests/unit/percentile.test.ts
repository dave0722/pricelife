import { percentileText } from '../../src/leaderboard/percentile';
import * as fs from 'fs';
import * as path from 'path';

describe('Journey percentile line (Nov 21 8:04 PM; all-players wealth, Nov 23 t405u)', () => {
  test('real percentile', () => {
    expect(percentileText({ pct: 72, reason: null, players: 140 })!.main).toBe("You're ahead of 72% of PriceLife players");
    expect(percentileText({ pct: 72, reason: null, players: 24 })!.sub).toBe('Ranked by all-time wealth');
    expect(percentileText({ pct: 100, reason: null, players: 40 })!.main).toBe("You're ahead of every other PriceLife player");
    expect(percentileText({ pct: 0, reason: null, players: 40 })!.main).toBe("You're ahead of 0% of PriceLife players");
  });
  test('fallbacks: too few players, no score yet, offline (hidden)', () => {
    expect(percentileText({ pct: null, reason: 'few_players', players: null })!.main).toMatch(/Not enough players yet/);
    expect(percentileText({ pct: null, reason: 'no_score', players: 30 })!.main).toMatch(/Finish a Daily Run/);
    expect(percentileText({ pct: null, reason: 'no_score', players: 24 })!.sub).toBeNull();
    expect(percentileText(null)).toBeNull();
  });
  test('server: all visible All Time players, ranked by wealth, min 20, aggregate-only wrapper', () => {
    const sql = fs.readFileSync(path.join(__dirname, '../../supabase/migrations/20261123220000_percentile_all_players.sql'), 'utf8');
    expect(sql).toMatch(/Do NOT apply until David says OK/);
    expect(sql).toMatch(/leaderboard\.my_percentile\(p_secret text\) returns jsonb\s+language plpgsql stable security definer/);
    expect(sql).toMatch(/min_n constant int := 20/);
    expect(sql).toMatch(/where not p\.hidden/);
    expect(sql).toMatch(/coalesce\(w\.wealth, 0\)/);
    expect(sql).toMatch(/leaderboard\.wealth/);
    const body = sql.slice(sql.indexOf("as $$"));
    expect(body).not.toMatch(/leaderboard\.totals/);
    expect(body).not.toMatch(/\binsert into\b|\bupdate leaderboard\.|check_rate\s*\(/i);
    expect(body).not.toMatch(/:=\s*leaderboard\.me\(/);
    expect(sql).toMatch(/grant execute on function public\.lb_percentile\(text\) to anon, authenticated/);
    // Journey screen itself is unchanged; only the Ranked-by sub line moved with the metric
    const journey = fs.readFileSync(path.join(__dirname, '../../src/screens/JourneyScreen.tsx'), 'utf8');
    expect(journey).toMatch(/testID="journey-percentile"/);
  });
});
