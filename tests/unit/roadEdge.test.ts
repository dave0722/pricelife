import { EDGE, ROAD_EDGE, edgeFor } from '../../src/store/backPolicy';
describe('edge swipe start zone', () => {
  it('Road to Riches starts a little further in than other screens', () => {
    expect(edgeFor('road')).toBe(ROAD_EDGE);
    expect(edgeFor('settings')).toBe(EDGE);
    expect(ROAD_EDGE).toBeGreaterThan(EDGE);
  });
});
