/** Nov 28 2026: iPad layout frame. Phones must stay exactly as they were; iPads get a centred column. */
import { frameFor, PHONE_MAX_W, TABLET_CARD_COL } from '../../src/ui/frameMath';

describe('frameFor', () => {
  test('phones are untouched: raw window, 480 max column, never a tablet', () => {
    for (const [w, h] of [[360, 640], [390, 844], [430, 932], [844, 390], [932, 430]]) {
      const f = frameFor(w, h, 'map');
      expect(f.tablet).toBe(false);
      expect(f.col).toBe(Math.min(w, PHONE_MAX_W));
    }
  });
  test('every iPad size is a tablet', () => {
    for (const [w, h] of [[768, 1024], [810, 1080], [820, 1180], [834, 1194], [1024, 1366], [1024, 768], [1080, 810], [1180, 820], [1194, 834], [1366, 1024]]) {
      expect(frameFor(w, h).tablet).toBe(true);
    }
  });
  test('portrait iPads up to 834 use their whole width on painted screens; the 1024 iPad Pro gets a 760 column', () => {
    expect(frameFor(768, 1024, 'map').col).toBe(768);
    expect(frameFor(834, 1194, 'title').col).toBe(834);
    expect(frameFor(1024, 1366, 'map').col).toBe(760);
  });
  test('landscape painted screens get a 680 column and card screens never exceed 640', () => {
    expect(frameFor(1180, 820, 'map').col).toBe(680);
    expect(frameFor(1366, 1024, 'title').col).toBe(680);
    for (const [w, h] of [[768, 1024], [820, 1180], [1180, 820], [1366, 1024], [1024, 1366]]) {
      for (const s of ['summary', 'ladder', 'leaderboard', 'settings', 'road', 'round']) expect(frameFor(w, h, s).col).toBeLessThanOrEqual(TABLET_CARD_COL);
    }
  });
  test('the column never exceeds the window', () => {
    for (const [w, h] of [[600, 900], [768, 1024], [1366, 1024]]) expect(frameFor(w, h, 'map').col).toBeLessThanOrEqual(w);
  });
});
