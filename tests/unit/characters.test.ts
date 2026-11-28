import { CHARACTERS, characterFor, outfitName, DEFAULT_CHARACTER, validName, isProfane, cleanName } from '../../src/game/characters';
import * as G from '../../src/game/state';

describe('characters', () => {
  it('has 5 unnamed characters (ids char1..char5), char1 is the default', () => {
    expect(CHARACTERS.map((c) => c.id)).toEqual(['char1', 'char2', 'char3', 'char4', 'char5']);
    expect(DEFAULT_CHARACTER).toBe('char1');
    expect(characterFor(null).id).toBe('char1');
    expect(characterFor('nope').id).toBe('char1');
    expect(CHARACTERS.some((c) => 'name' in c)).toBe(false);
  });
  it('maps legacy ids from older saves', () => {
    expect(characterFor('max').id).toBe('char1');
    expect(characterFor('leo').id).toBe('char3');
    expect(characterFor('jade').id).toBe('char4');
    expect(characterFor('classic').id).toBe('char1');
    expect(characterFor('nia').id).toBe('char5');
  });
  it('labels outfits by character (women: Collared Blouse / Queen)', () => {
    expect([0, 1, 2, 3].map((i) => outfitName('char1', i))).toEqual(['Ripped White Tee', 'Collared Shirt', 'Suit', 'King']);
    expect([0, 1, 2, 3].map((i) => outfitName('char2', i))).toEqual(['Ripped White Tee', 'Collared Blouse', 'Suit', 'Queen']);
    expect(outfitName('char3', 3)).toBe('King');
    expect(outfitName('char5', 3)).toBe('Queen');
  });
  it('player name: trimmed, 2-16 chars, leaderboard rules (letter required, not reserved)', () => {
    expect(validName('  David  ')).toBe('David');
    expect(validName('   ')).toBeNull();
    expect(validName('')).toBeNull();
    expect(validName('A')).toBeNull();
    expect(validName('You')).toBeNull();
    expect(validName('99')).toBeNull();
    expect(cleanName('A'.repeat(40))).toHaveLength(16);
    expect(validName('<b>Bob!!</b>')).toBe('bBobb');
    for (const bad of ['sh1thead', 'FUCKER', 'b i t c h', 'Big Dick', 'n4zi']) expect(isProfane(bad)).toBe(true);
    for (const ok of ['Dickson', 'Hancock', 'Essex', 'Grape', 'Spice', 'Cassidy', 'Ignazio', 'Scott']) expect(isProfane(ok)).toBe(false);
  });
  it('switching character never resets progress', () => {
    const now = Date.UTC(2026, 10, 20, 17);
    let s = G.selectCharacter(G.newSave(now), 'char1', 'Dave');
    s = { ...s, fortune: 123456, stats: { ...s.stats, dailyPoints: 22000 } };
    const t = G.selectCharacter(s, 'char4');
    expect(t.profile.characterId).toBe('char4');
    expect(t.fortune).toBe(123456);
    expect(t.stats).toEqual(s.stats);
    expect(t.profile.nickname).toBe('Dave');
  });
});
