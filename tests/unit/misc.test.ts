import { formatMoney, formatShort } from '../../src/game/format';

test('formatMoney', () => {
  expect(formatMoney(499)).toBe('$499');
  expect(formatMoney(1234567)).toBe('$1,234,567');
  expect(formatMoney(3.5)).toBe('$3.50');
  expect(formatMoney(0.65)).toBe('$0.65');
  expect(formatMoney(19000)).toBe('$19,000');
  expect(formatMoney(-5)).toBe('-$5');
  expect(formatMoney(NaN)).toBe('$0');
});
test('formatShort', () => {
  expect(formatShort(45_260_000)).toBe('$45.3M');
  expect(formatShort(1e9)).toBe('$1B');
  expect(formatShort(10_000)).toBe('$10K');
  expect(formatShort(999)).toBe('$999');
  expect(formatShort(1.5e12)).toBe('$1.5T');
});
test('leaderboard has no computer rivals: no bot exports and no generated entries', () => {
  const src = require('fs').readFileSync(require('path').join(__dirname, '../../src/game/leaderboard.ts'), 'utf8');
  expect(src).not.toMatch(/mulberry32|BOT_NAMES|bot-|BOTS|computeBoard|botDailyPoints|botCareer/);
  const screen = require('fs').readFileSync(require('path').join(__dirname, '../../src/screens/LeaderboardScreen.tsx'), 'utf8');
  expect(screen).not.toMatch(/rivals|Offline board/);
});
