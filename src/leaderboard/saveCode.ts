/**
 * No-account save codes (David, Nov 22 9:28 PM). 10 characters from a 32-char alphabet
 * (no 0/O/1/I/L), shown as XXXXX-XXXXX. The server stores only the SHA-256 of the
 * normalized 10-character code, never the plaintext, so a later Settings visit on this
 * device shows the copy the app cached locally.
 */
export const SAVE_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
export const SAVE_CODE_LEN = 10;

export function normalizeSaveCode(raw: string): string {
  return (raw ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
}

export function isValidSaveCode(raw: string): boolean {
  const n = normalizeSaveCode(raw);
  if (n.length !== SAVE_CODE_LEN) return false;
  for (const ch of n) if (!SAVE_ALPHABET.includes(ch)) return false;
  return true;
}

/** Display form: ABCDE-FGHIJ. Returns '' if the value is not a complete code. */
export function formatSaveCode(raw: string): string {
  const n = normalizeSaveCode(raw);
  if (n.length !== SAVE_CODE_LEN) return n;
  return n.slice(0, 5) + '-' + n.slice(5);
}

export const CODE_STORAGE_KEY = 'pricelife.save.code.v1';
