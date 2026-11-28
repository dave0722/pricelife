import { shareCard, showdownShareCard, SITE_URL, MARK_EMOJI, dailyNumber } from '../../src/game/share';

const MARKS = ['right', 'right', 'wrong', 'right', 'right', 'timeout', 'right'] as const;

test('daily share card is Wordle-style, spoiler-free, and uses the public site URL', () => {
  const txt = shareCard({ date: '2026-11-19', mode: 'daily', marks: [...MARKS], points: 480, streak: 5, penalty: 50, link: null });
  expect(txt).toBe(`PriceLife Daily #19 💸\n🟩🟩🟥🟩🟩⬛🟩\n480/700\n${SITE_URL}`);
  expect(txt.split('\n')).toHaveLength(4);
  expect(txt).not.toMatch(/fortune|🔥|Misses|Beat |item|Starbucks|\$\d/);
  expect(SITE_URL).toBe('https://pricelife.app');
  expect(dailyNumber('2026-11-19')).toBe(19);
});

test('practice and archive tags, and a custom link is used when provided', () => {
  expect(shareCard({ date: '2026-11-19', mode: 'practice', marks: ['right'], points: 100, streak: 0 }).split('\n')[0]).toBe('PriceLife Road to Riches 💸'); // mode id 'practice' is shown as the Guess Game (David 10:54 AM)
  expect(shareCard({ date: '2026-11-18', mode: 'archive', marks: ['timeout'], points: 0, streak: 0 }).split('\n')[0]).toBe('PriceLife Daily #18 (archive) 💸');
  const linked = shareCard({ date: '2026-11-20', mode: 'daily', marks: ['wrong'], points: 0, link: 'https://example.test/x' });
  expect(linked.endsWith('\nhttps://example.test/x')).toBe(true);
  expect(linked.split('\n')[2]).toBe('0/100');
  const ten = shareCard({ date: '2026-11-20', mode: 'daily', marks: Array(10).fill('right'), points: 1000 });
  expect(ten.split('\n')[2]).toBe('1000/1000');
  expect(ten.split('\n')[1]).toBe('🟩'.repeat(10));
});

test('emoji map is right=green, wrong=red, timeout=black', () => {
  expect(MARK_EMOJI).toEqual({ right: '🟩', wrong: '🟥', timeout: '⬛' });
  expect(shareCard({ date: '2026-11-20', mode: 'daily', marks: ['right', 'wrong', 'timeout'], points: 75 }).split('\n')[1]).toBe('🟩🟥⬛');
});

test('showdown share text: win, lose, and draw variants with real names and points', () => {
  expect(showdownShareCard({ opponent: 'Sam', myPoints: 655, theirPoints: 570, outcome: 'win' })).toBe(
    `PriceLife Showdown: I beat Sam 655–570 🏆\n${SITE_URL}`,
  );
  expect(showdownShareCard({ opponent: 'Sam', myPoints: 570, theirPoints: 655, outcome: 'loss' })).toBe(
    `PriceLife Showdown: I lost to Sam 570–655\n${SITE_URL}`,
  );
  expect(showdownShareCard({ opponent: 'Sam', myPoints: 570, theirPoints: 570, outcome: 'tie' })).toBe(
    `PriceLife Showdown: I tied Sam 570–570\n${SITE_URL}`,
  );
  const txt = showdownShareCard({ opponent: 'Sam', myPoints: 655, theirPoints: 570, outcome: 'win' });
  expect(txt).not.toMatch(/\$\d|Avg retail|item/);
});
