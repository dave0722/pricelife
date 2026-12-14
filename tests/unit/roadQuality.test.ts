import { detectTier, roadTier, tierConfig, TIER_CONFIG } from '../../src/road/quality';

describe('road graphics tier', () => {
  it('auto detects the device and never picks ultra', () => {
    expect(detectTier({ deviceMemory: 2, hardwareConcurrency: 8 })).toBe('low');
    expect(detectTier({ saveData: true, deviceMemory: 8, hardwareConcurrency: 8 })).toBe('low');
    expect(detectTier({ deviceMemory: 8, hardwareConcurrency: 4 })).toBe('low');
    expect(detectTier({ deviceMemory: 4, hardwareConcurrency: 8 })).toBe('medium');
    expect(detectTier({ deviceMemory: 8, hardwareConcurrency: 8 })).toBe('high');
    expect(detectTier({ hardwareConcurrency: 6 })).toBe('medium'); // iOS: no deviceMemory, never Auto-pick High
    expect(detectTier({})).toBe('low');
  });
  it('an explicit setting wins, off keeps the road on low', () => {
    expect(roadTier('ultra', { deviceMemory: 2, hardwareConcurrency: 2 })).toBe('ultra');
    expect(roadTier('medium', { deviceMemory: 8, hardwareConcurrency: 8 })).toBe('medium');
    expect(roadTier('off', { deviceMemory: 8, hardwareConcurrency: 8 })).toBe('low');
    expect(roadTier('auto', { deviceMemory: 8, hardwareConcurrency: 8 }, true)).toBe('low');
  });
  it('60 fps and the ride shadow only on high / ultra; post off on low', () => {
    expect(TIER_CONFIG.low).toMatchObject({ fps: 30, post: false, shadow: 0 });
    expect(TIER_CONFIG.medium).toMatchObject({ fps: 30, post: true, shadow: 0 });
    expect(TIER_CONFIG.high).toMatchObject({ fps: 60, post: true, shadow: 1024 });
    expect(TIER_CONFIG.ultra).toMatchObject({ fps: 60, shadow: 2048 });
  });
  it('plates: explicit low = small plates; auto on a 4-core phone keeps HD plates; low memory keeps small ones', () => {
    expect(tierConfig('low', {}, true).hd).toBe(false);
    expect(tierConfig('low', { deviceMemory: 8, hardwareConcurrency: 4 }, false).hd).toBe(true);
    expect(tierConfig('low', { deviceMemory: 2 }, false).hd).toBe(false);
    expect(tierConfig('high', { deviceMemory: 2 }, true).hd).toBe(true);
  });
});
