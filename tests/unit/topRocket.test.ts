import { NODES, TOP_ROCKET, MAP_W, mapPoint } from '../../src/ui/neon/road';
import { TIERS } from '../../src/game/tiers';

describe('Trillionaire top rocket (Home map)', () => {
  const top = NODES[NODES.length - 1];
  test('big rocket sits in the top-right sky just right of the Trillionaire node', () => {
    expect(TOP_ROCKET.cx).toBeGreaterThan(MAP_W * 0.75);
    expect(TOP_ROCKET.cx).toBeLessThan(MAP_W - 40);
    expect(TOP_ROCKET.cx - top.x).toBeGreaterThan(40);
    expect(TOP_ROCKET.cx - top.x).toBeLessThan(140);
    expect(Math.abs(TOP_ROCKET.cy - top.y)).toBeLessThan(TOP_ROCKET.h / 2);
    expect(top.card).toBe('left');
  });
  test('no path: the marker waits at the Mogul node (top level before Trillionaire) until Trillionaire', () => {
    const L = TIERS.length; const bil = TIERS[L - 2].threshold, tri = TIERS[L - 1].threshold;
    for (const f of [bil, Math.round((bil + tri) / 2), tri - 1]) expect(mapPoint(f)).toEqual({ x: NODES[L - 2].x, y: NODES[L - 2].y });
    expect(mapPoint(tri)).toEqual({ x: top.x, y: top.y });
  });
  test('Trillionaire home text is back to Skyline penthouse', () => {
    expect(TIERS[TIERS.length - 1].home).toBe('Skyline penthouse'); expect(TIERS[0].home).toBe(''); expect(TIERS[1].home).toBe('Cabin'); expect(NODES).toHaveLength(TIERS.length);
  });
});
