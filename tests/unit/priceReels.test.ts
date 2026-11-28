import { priceSymbols, isDigit, slotLandAt, reelOffset, reelStartDigit, soClose, SLOT_SPIN_MS, SLOT_LAST_DIGIT_MS, SLOT_REVEAL_MS, SLOT_REACTION_MS, SLOT_FAILSAFE_MS, slotRevealUnlocked, SLOT_CLOSE_PCT } from '../../src/ui/neon/slotReveal';

const vis = (offset: number) => ((Math.floor(offset) % 10) + 10) % 10;

test('price symbols follow formatMoney, and only digits spin', () => {
  expect(priceSymbols(1299)).toEqual(['$', '1', ',', '2', '9', '9']);
  expect(priceSymbols(12.99)).toEqual(['$', '1', '2', '.', '9', '9']);
  expect(priceSymbols(1299).filter(isDigit).join('')).toBe('1299');
  expect(priceSymbols(9120000).filter(isDigit).join('')).toBe('9120000');
  expect(priceSymbols(7).filter(isDigit).join('')).toBe('7');
});

test('digits land left to right inside the 1.5–2 s window', () => {
  expect(slotLandAt(0, 4)).toBe(SLOT_SPIN_MS);
  expect(slotLandAt(3, 4)).toBe(SLOT_LAST_DIGIT_MS);
  expect(slotLandAt(0, 4)).toBeLessThan(slotLandAt(1, 4));
  expect(SLOT_LAST_DIGIT_MS).toBeLessThan(SLOT_REVEAL_MS);
  expect(SLOT_REVEAL_MS).toBeLessThanOrEqual(2000);
  expect(SLOT_REVEAL_MS).toBeGreaterThanOrEqual(1500);
  expect(slotLandAt(0, 1)).toBe(SLOT_LAST_DIGIT_MS);
  expect(slotLandAt(0, 2)).toBe(SLOT_SPIN_MS);
  expect(slotLandAt(1, 2)).toBe(SLOT_LAST_DIGIT_MS);
});

test('a reel is spinning mid-way and locked on the target after its land time', () => {
  const land = slotLandAt(0, 4);
  expect(reelOffset(0, 5, land, 1).spinning).toBe(true);
  const done = reelOffset(land, 5, land, 1);
  expect(done.spinning).toBe(false);
  expect(Math.round(done.offset) % 10).toBe(5);
});

test('every reel starts off the final digit, travels full cycles, and is mid-spin early on', () => {
  const prices = [7, 25, 12.99, 12000, 9_120_000];
  for (const price of prices) {
    const digits = priceSymbols(price).filter(isDigit).map(Number);
    const n = digits.length;
    digits.forEach((target, i) => {
      const land = slotLandAt(i, n);
      expect(land).toBeGreaterThanOrEqual(SLOT_SPIN_MS);
      expect(land).toBeLessThanOrEqual(SLOT_LAST_DIGIT_MS);
      const salt = i * 3 + 1;
      const at0 = reelOffset(0, target, land, salt);
      expect(at0.spinning).toBe(true);
      expect(vis(at0.offset)).not.toBe(target);
      expect(reelStartDigit(target, salt)).not.toBe(((target % 10) + 10) % 10);
      // Mid-spin at 150ms: still rolling, and has visibly moved (may pass the target mid-cycle).
      const early = reelOffset(150, target, land, salt);
      expect(early.spinning).toBe(true);
      expect(Math.abs(early.offset - at0.offset)).toBeGreaterThan(2);
      const justBefore = reelOffset(Math.max(0, land - 1), target, land, salt);
      expect(justBefore.spinning).toBe(true);
      expect(justBefore.offset - at0.offset).toBeGreaterThanOrEqual(20 - 0.001);
      const done = reelOffset(land, target, land, salt);
      expect(done.spinning).toBe(false);
      expect(Math.round(done.offset) % 10).toBe(target);
    });
  }
});

test('SO CLOSE is the within-5% (not exact) reaction', () => {
  expect(SLOT_CLOSE_PCT).toBe(5);
  expect(soClose(0)).toBe(false);
  expect(soClose(0.4)).toBe(true);
  expect(soClose(5)).toBe(true);
  expect(soClose(5.2)).toBe(false);
  expect(soClose(12)).toBe(false);
  expect(soClose(3, true)).toBe(false);
  expect(soClose(null)).toBe(false);
});

test('fail-safe unlocks the result card after 1.5s even if the reel onDone never fires', () => {
  expect(SLOT_FAILSAFE_MS).toBe(1500);
  expect(SLOT_FAILSAFE_MS).toBeGreaterThanOrEqual(SLOT_REACTION_MS);
  expect(slotRevealUnlocked(0, false)).toBe(false);
  expect(slotRevealUnlocked(SLOT_FAILSAFE_MS - 1, false)).toBe(false);
  expect(slotRevealUnlocked(SLOT_FAILSAFE_MS, false)).toBe(true);
  expect(slotRevealUnlocked(200, true)).toBe(true);
});

