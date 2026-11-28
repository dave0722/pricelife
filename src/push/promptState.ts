/**
 * Local-only "Not now" memory for the push pop-up. No analytics, no server write, no PII.
 * After dismiss, we re-ask at most once every three days.
 */
export const PROMPT_STORAGE_KEY = 'pricelife.push.prompt.v1';
export const REASK_MS = 3 * 24 * 60 * 60 * 1000;

type State = { dismissedAt: number };

function read(): State | null {
  if (typeof localStorage === 'undefined') return null;
  try {
    const raw = localStorage.getItem(PROMPT_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as State;
    if (typeof parsed?.dismissedAt !== 'number' || !isFinite(parsed.dismissedAt)) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function markPromptDismissed(now = Date.now()): void {
  if (typeof localStorage === 'undefined') return;
  try { localStorage.setItem(PROMPT_STORAGE_KEY, JSON.stringify({ dismissedAt: now } satisfies State)); } catch {}
}

/** True when we have not asked yet, or the last "Not now" was at least three days ago. */
export function shouldOfferPrompt(now = Date.now()): boolean {
  const s = read();
  if (!s) return true;
  return now - s.dismissedAt >= REASK_MS;
}
