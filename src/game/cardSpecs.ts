/**
 * Share-card content per mode (src/game/shareCard.ts paints it). Every number comes from the finished run the caller
 * passes in; nothing is estimated or invented. No item names or prices (cards never spoil a challenge).
 */
import type { CardSpec } from './shareCard';
import type { ShowdownOutcome } from './share';
import { formatLadderTime } from './share';
import { t } from '../i18n';

export function ladderCardSpec(x: { number: number; right: number; total: number; timeMs?: number | null }): CardSpec {
  const perfect = x.total > 0 && x.right === x.total;
  const time = x.timeMs != null && x.timeMs >= 0 ? formatLadderTime(x.timeMs) : null;
  return {
    tag: t('Daily Ladder #{n}', { n: x.number }),
    headline: `${x.right}/${x.total}`,
    stat: time ? (perfect ? t('Perfect ladder in {time}', { time }) : t('Done in {time}', { time })) : perfect ? t('Perfect ladder') : null,
    punch: t("Think you're closer?"),
    accent: perfect ? 'gold' : 'cyan',
  };
}

/** Classic 6-choice daily / archive set. `fastestMs` = quickest right answer (real per-guess time), if any. */
export function dailyCardSpec(x: { label: string; right: number; total: number; points: number; fastestMs?: number | null }): CardSpec {
  const fast = x.fastestMs != null && x.fastestMs > 0 ? (x.fastestMs / 1000).toFixed(1) : null;
  return {
    tag: x.label,
    headline: `${x.right}/${x.total}`,
    stat: fast ? t('Fastest right answer: {s}s', { s: fast }) : t('{n} points', { n: x.points }),
    punch: t('Beat me.'),
    accent: x.total > 0 && x.right === x.total ? 'gold' : 'cyan',
  };
}

export function holCardSpec(x: { score: number; bestStreak: number }): CardSpec {
  return {
    tag: t('Higher or Lower'),
    headline: String(x.score),
    stat: x.bestStreak >= 2 ? t('{n} right in a row', { n: x.bestStreak }) : t('{n} right answers', { n: x.score }),
    punch: t('Beat me.'),
    accent: 'magenta',
  };
}

/** Road to Riches challenge score (out of 1000: price accuracy + coin share; wealth / ride free) with its breakdown. */
export function roadCardSpec(x: { score: number; line: string }): CardSpec {
  return { tag: t('Road to Riches · score'), headline: String(x.score), stat: x.line, punch: t('Beat me.'), accent: 'gold' };
}

/** Head-to-head (challenge links and 1v1): big WIN / LOSE / TIE and score vs score. */
export function h2hCardSpec(x: { tag: string; outcome: ShowdownOutcome; me: number; them: number; opponent: string | null }): CardSpec {
  const opp = (x.opponent || '').trim();
  const score = `${x.me} – ${x.them}`;
  return {
    tag: x.tag,
    headline: x.outcome === 'win' ? t('WIN') : x.outcome === 'loss' ? t('LOSE') : t('TIE'),
    stat: opp ? t('{score} vs {name}', { score, name: opp }) : score,
    punch: x.outcome === 'win' ? t("Who's next?") : x.outcome === 'loss' ? t('Rematch?') : t('Break the tie?'),
    accent: x.outcome === 'win' ? 'win' : x.outcome === 'loss' ? 'lose' : 'gold',
  };
}

/** Share-sheet text that rides with the image: one line + the link. */
export function cardShareText(s: CardSpec, link: string): string {
  return `PriceLife · ${s.tag}: ${s.headline}${s.stat ? ` · ${s.stat}` : ''}\n${s.punch} ${link}`;
}
