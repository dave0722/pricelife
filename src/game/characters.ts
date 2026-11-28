/**
 * Playable characters (David, Nov 20). Characters are unnamed: the PLAYER's name is the identity. Every character has
 * the same 4-outfit progression; outfits unlock from lifetime Daily Run points and are shared across characters, so
 * switching never resets progress. Art: assets/neon/chars/<id>-<1..4>.webp (scripts/make-neon-assets.py chars).
 */
import { nicknameProblem } from '../leaderboard/nickname';
import { t } from '../i18n';
export type Gender = 'm' | 'f';
export interface Character { id: string; color: string; gender: Gender; /** internal description for accessibility only */ a11y: string }
export const CHARACTERS: Character[] = [
  { id: 'char1', color: '#FFC83D', gender: 'm', a11y: t('Character 1: man with blond hair') },
  { id: 'char2', color: '#FF5A6E', gender: 'f', a11y: t('Character 2: woman with auburn hair') },
  { id: 'char3', color: '#22E6FF', gender: 'm', a11y: t('Character 3: man with a fade') },
  { id: 'char4', color: '#B86BFF', gender: 'f', a11y: t('Character 4: woman with a black bob') },
  { id: 'char5', color: '#3DFFA8', gender: 'f', a11y: t('Character 5: woman with an afro puff') },
];
export const DEFAULT_CHARACTER = 'char1';
export const CHARACTER_BY_ID: Record<string, Character> = Object.fromEntries(CHARACTERS.map((c) => [c.id, c]));
/** Older saves: the six vector characters (before Nov 20) and the short-lived named ids map onto the painted ones. */
const LEGACY: Record<string, string> = { max: 'char1', kai: 'char1', leo: 'char3', jade: 'char4', sky: 'char2', rose: 'char2', classic: 'char1', ruby: 'char2', dre: 'char3', mia: 'char4', nia: 'char5' };
export function characterFor(id: string | null | undefined): Character {
  if (id && CHARACTER_BY_ID[id]) return CHARACTER_BY_ID[id];
  if (id && LEGACY[id]) return CHARACTER_BY_ID[LEGACY[id]];
  return CHARACTER_BY_ID[DEFAULT_CHARACTER];
}
const NAMES: Record<Gender, string[]> = {
  m: [t('Ripped White Tee'), t('Collared Shirt'), t('Suit'), t('King')],
  f: [t('Ripped White Tee'), t('Collared Blouse'), t('Suit'), t('Queen')],
};
/** Outfit label for a character (women: Collared Blouse / Queen). */
export function outfitName(id: string | null | undefined, outfit: number) { return NAMES[characterFor(id).gender][Math.max(0, Math.min(3, outfit))]; }
export function outfitNames(id: string | null | undefined) { return NAMES[characterFor(id).gender]; }

/** Player name rules: same as the leaderboard (2–16 chars, at least one letter, not reserved, not offensive). */
// substrings that are never part of a normal name, plus whole words that are (Dickson, Hancock, Essex, grape, spice are fine)
const BAD_SUB = ['fuck', 'shit', 'cunt', 'bitch', 'nigg', 'faggot', 'slut', 'whore', 'pussy', 'asshole', 'hitler', 'motherf', 'jizz'];
const BAD_WORD = ['dick', 'cock', 'sex', 'porn', 'fag', 'spic', 'twat', 'wank', 'retard', 'rape', 'chink', 'kike', 'cum', 'tits', 'ass', 'kkk', 'nazi'];
export function cleanName(raw: string): string { return (raw ?? '').replace(/[^A-Za-z0-9 _.\-]/g, '').replace(/\s+/g, ' ').trim().slice(0, 16).trim(); }
const leet = (t: string) => t.toLowerCase().replace(/0/g, 'o').replace(/1/g, 'i').replace(/3/g, 'e').replace(/4/g, 'a').replace(/5/g, 's').replace(/7/g, 't');
export function isProfane(name: string): boolean {
  const flat = leet(name).replace(/[^a-z]/g, '');
  if (BAD_SUB.some((w) => flat.includes(w))) return true;
  return leet(name).split(/[^a-z]+/).some((w) => BAD_WORD.includes(w));
}
export function validName(raw: string): string | null { const n = cleanName(raw); return n.length >= 1 && !nicknameProblem(n) ? n : null; }
