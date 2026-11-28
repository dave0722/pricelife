import { WEALTH_TAGS, tagForWealth, tagProgress, tagBarLabel } from '../../src/game/wealthTags';

describe('wealth hashtags', () => {
  test('20 tags, tight early, #Milly $1M, #Billy $1B, #Trilly $1T', () => {
    expect(WEALTH_TAGS).toHaveLength(20);
    expect(WEALTH_TAGS[0]).toMatchObject({ tag: 'Brokie', min: 0 });
    expect(tagForWealth(0).tag).toBe('Brokie');
    expect(tagForWealth(4_999).tag).toBe('Brokie');
    expect(tagForWealth(5_000).tag).toBe('Thrifty');
    expect(tagForWealth(21_473).tag).toBe('Scrappy');
    expect(tagForWealth(39_999).tag).toBe('Scrappy');
    expect(tagForWealth(40_000).tag).toBe('Paid');
    expect(tagForWealth(1_000_000).tag).toBe('Milly');
    expect(tagForWealth(1_000_000_000).tag).toBe('Billy');
    expect(tagForWealth(1_000_000_000_000).tag).toBe('Trilly');
    expect(tagForWealth(-10).tag).toBe('Brokie');
    expect(tagForWealth(Number.NaN).tag).toBe('Brokie');
  });

  test('bar is linear to the next tag; Dave at $21,473 is #Scrappy heading to #Paid', () => {
    const p = tagProgress(21_473);
    expect(p.cur.tag).toBe('Scrappy');
    expect(p.next?.tag).toBe('Paid');
    expect(p.need).toBe(40_000);
    expect(p.frac).toBeCloseTo((21_473 - 15_000) / (40_000 - 15_000), 5);
    expect(tagBarLabel(21_473)).toBe('$21.5K / $40K to #Paid');
    expect(tagBarLabel(0)).toBe('$0 / $5K to #Thrifty');
    const top = tagProgress(1e12);
    expect(top.next).toBeNull();
    expect(top.frac).toBe(1);
    expect(tagBarLabel(1e12)).toBe('$1T · #Trilly');
  });
});
