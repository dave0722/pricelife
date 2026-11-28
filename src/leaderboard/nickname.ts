/**
 * Public leaderboard nicknames. These rules are mirrored exactly by leaderboard.clean_nickname() /
 * leaderboard.is_offensive() in supabase/migrations/*_leaderboard_schema.sql (the server is the authority; this copy
 * only gives instant feedback). tests/unit/leaderboard.test.ts keeps both term lists identical. Names are unique on the
 * server by nameKey() ("Mike", "MIKE", "M1ke" and "mi_ke" are one name); there are no #tags.
 */
export const NICK_MIN = 2;
export const NICK_MAX = 16;

/** Blocked anywhere inside the name (letters only, after leetspeak folding; also checked with repeats collapsed). */
export const BAD_SUB = [
  'fuck', 'fuk', 'shit', 'cunt', 'bitch', 'nigg', 'nigr', 'faggot', 'fagot', 'slut', 'whore', 'pussy', 'asshole', 'hitler',
  'motherf', 'jizz', 'dildo', 'penis', 'vagina', 'porn', 'rapist', 'molest', 'cocksuck', 'blowjob', 'handjob', 'bastard',
  'wetback', 'tranny', 'dickhead', 'heilhitler', 'whitepower', 'siegheil', 'cumshot', 'buttplug', 'clit',
];
/** Blocked as a whole word (so names like "Bass", "Classic" or "Hancock" stay allowed). */
export const BAD_WORD = [
  'dick', 'cock', 'sex', 'fag', 'fags', 'spic', 'twat', 'wank', 'retard', 'rape', 'chink', 'kike', 'cum', 'tit', 'tits', 'ass',
  'kkk', 'nazi', 'nazis', 'gook', 'coon', 'dyke', 'homo', 'anal', 'anus', 'piss', 'hoe', 'hoes', 'thot', 'milf', 'nude', 'nudes',
  'boob', 'boobs', 'pedo', 'kys', 'isis', 'jihad', 'negro', 'nig', 'heil', 'hentai', 'xxx', 'boner',
];
/** Names that could pass for staff or the game itself. */
export const RESERVED_SUB = ['admin', 'pricelife', 'moderator', 'official', 'support', 'staff'];
export const RESERVED_WORD = ['mod', 'system', 'null', 'undefined', 'you'];

/** Same character set as the 1v1 name: letters, numbers, space, _ . - ; spaces collapsed; max 16. */
export function cleanNickname(raw: string): string {
  return (raw ?? '').replace(/[^A-Za-z0-9 _.\-]/g, '').replace(/\s+/g, ' ').trim().slice(0, NICK_MAX).trim();
}
const LEET_FROM = '013457@$89';
const LEET_TO = 'oieastasbg';
export function leet(t: string): string {
  let o = '';
  for (const ch of t.toLowerCase()) { const i = LEET_FROM.indexOf(ch); o += i >= 0 ? LEET_TO[i] : ch; }
  return o;
}
const collapse = (t: string) => t.replace(/(.)\1+/g, '$1');

export function isOffensive(name: string): boolean {
  const l = leet(name);
  const flats = [l.replace(/[^a-z]/g, '')]; flats.push(collapse(flats[0]));
  const words = l.split(/[^a-z]+/).filter(Boolean); const words2 = words.concat(words.map(collapse));
  if (flats.some((f) => BAD_SUB.some((w) => f.includes(w)))) return true;
  return words2.some((w) => BAD_WORD.includes(w));
}
export function isReserved(name: string): boolean {
  const l = leet(name);
  const flat = l.replace(/[^a-z]/g, '');
  if (RESERVED_SUB.some((w) => flat.includes(w))) return true;
  return l.split(/[^a-z]+/).some((w) => RESERVED_WORD.includes(w));
}

/** Uniqueness key, identical to leaderboard.name_key(): lower case, leet folded, only a-z 0-9 kept. */
export function nameKey(name: string): string { return leet(name ?? '').replace(/[^a-z0-9]/g, ''); }

export type NickProblem = 'short' | 'letters' | 'offensive' | 'reserved';
/** null when the cleaned name is acceptable. */
export function nicknameProblem(raw: string): NickProblem | null {
  const n = cleanNickname(raw);
  if (n.length < NICK_MIN) return 'short';
  if (!/[A-Za-z]/.test(n)) return 'letters';
  if (isOffensive(n)) return 'offensive';
  if (isReserved(n)) return 'reserved';
  return null;
}
import { t } from '../i18n';
export const NICK_MESSAGES: Record<NickProblem | 'name_taken' | 'rate_limited', string> = {
  short: t('Use {min}–{max} letters or numbers.', { min: NICK_MIN, max: NICK_MAX }),
  letters: t('Include at least one letter.'),
  offensive: t('Please pick a different name.'),
  reserved: t('That name is reserved. Please pick another.'),
  name_taken: t('That name is taken. Please choose a different name.'),
  rate_limited: t('Too many name changes today. Try again tomorrow.'),
};
