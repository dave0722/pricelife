import { shouldMintGuestPlaceholder, guestHasPlayed } from '../../src/leaderboard/guestPlaceholder';

test('a guest is not put on the board by opening the page or only starting a run', () => {
  expect(shouldMintGuestPlaceholder({ openedPage: true })).toBe(false);
  expect(shouldMintGuestPlaceholder({ startedRun: true })).toBe(false);
  expect(shouldMintGuestPlaceholder({ openedPage: true, startedRun: true })).toBe(false);
  expect(guestHasPlayed({ run: { finished: false, guesses: [] } })).toBe(false);
  expect(guestHasPlayed({ run: null })).toBe(false);
});

test('a guest is put on the board after the first answered question or a finished/submitted run', () => {
  expect(shouldMintGuestPlaceholder({ answeredQuestion: true })).toBe(true);
  expect(shouldMintGuestPlaceholder({ finishedOrSubmittedRun: true })).toBe(true);
  expect(guestHasPlayed({ run: { finished: false, guesses: [{ pick: 10 }] } })).toBe(true);
  expect(guestHasPlayed({ run: { finished: true, guesses: [] } })).toBe(true);
  expect(guestHasPlayed({ run: { finished: false, guesses: [], ladder: { attempts: [[]] } } })).toBe(true);
});

test('pressing Open World puts a guest on the board (David t1010u); opening the page still does not', () => {
  expect(shouldMintGuestPlaceholder({ pressedOpenWorld: true })).toBe(true);
  expect(shouldMintGuestPlaceholder({ openedPage: true, pressedOpenWorld: false })).toBe(false);
});
