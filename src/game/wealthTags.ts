/**
 * Wealth hashtags (David, Nov 23 2026): a short slang tag from your fortune, shown on Profile
 * (in the old LEVEL line) and next to your name on the leaderboard. Computed on the client
 * from wealth already on the row or in the save — no new server field.
 *
 * Tight early on (a strong Daily moves you a tag or two), then stretching toward $1T.
 * Spine: #Milly at $1M, #Billy at $1B, #Trilly at $1T.
 */
import { formatShort } from './format';

export interface WealthTag {
  tag: string;
  color: string;
  min: number;
}

export const WEALTH_TAGS: readonly WealthTag[] = [
  { tag: 'Brokie', color: '#9AA4B2', min: 0 },
  { tag: 'Thrifty', color: '#C4A574', min: 5_000 },
  { tag: 'Scrappy', color: '#E8A05A', min: 15_000 },
  { tag: 'Paid', color: '#3FD6C6', min: 40_000 },
  { tag: 'Stackin', color: '#4CD07D', min: 100_000 },
  { tag: 'Hustlin', color: '#5BC0EB', min: 250_000 },
  { tag: 'Bossin', color: '#22E6FF', min: 500_000 },
  { tag: 'Milly', color: '#FFD23F', min: 1_000_000 },
  { tag: 'Flexin', color: '#9B7CFF', min: 3_000_000 },
  { tag: 'Ballin', color: '#C86BFF', min: 10_000_000 },
  { tag: 'Loaded', color: '#FF9F1C', min: 40_000_000 },
  { tag: 'Minted', color: '#FFE36A', min: 100_000_000 },
  { tag: 'Ritzy', color: '#FF8FA3', min: 300_000_000 },
  { tag: 'Cashed', color: '#FF6B6B', min: 700_000_000 },
  { tag: 'Billy', color: '#C9B8FF', min: 1_000_000_000 },
  { tag: 'Whale', color: '#6B8CFF', min: 5_000_000_000 },
  { tag: 'Stuntin', color: '#FF5A8A', min: 20_000_000_000 },
  { tag: 'Icy', color: '#A8F0FF', min: 80_000_000_000 },
  { tag: 'Luxe', color: '#E8D4FF', min: 250_000_000_000 },
  { tag: 'Trilly', color: '#FF3FD0', min: 1_000_000_000_000 },
];

export function tagForWealth(fortune: number): WealthTag {
  const f = Number.isFinite(fortune) ? Math.max(0, fortune) : 0;
  let t = WEALTH_TAGS[0];
  for (const h of WEALTH_TAGS) if (f >= h.min) t = h;
  return t;
}

/** Linear progress from this tag's floor to the next tag's floor. Full bar at #Trilly. */
export function tagProgress(fortune: number) {
  const cur = tagForWealth(fortune);
  const i = WEALTH_TAGS.findIndex((h) => h.tag === cur.tag);
  const next = WEALTH_TAGS[i + 1] ?? null;
  const have = Number.isFinite(fortune) ? Math.max(0, fortune) : 0;
  if (!next) return { cur, next: null, have, need: cur.min, frac: 1 };
  const span = next.min - cur.min;
  const frac = span <= 0 ? 1 : Math.max(0, Math.min(1, (have - cur.min) / span));
  return { cur, next, have, need: next.min, frac };
}

/** Profile bar label, e.g. "$21.5K / $40K to #Paid". */
export function tagBarLabel(fortune: number): string {
  const p = tagProgress(fortune);
  if (!p.next) return `${formatShort(p.have)} · #${p.cur.tag}`;
  return `${formatShort(p.have)} / ${formatShort(p.need)} to #${p.next.tag}`;
}
