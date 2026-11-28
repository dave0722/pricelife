/** Journey line wording for the real-player percentile (pure, unit-tested). See JourneyScreen PercentileLine. */
import type { Percentile } from './api';
import { t } from '../i18n';

export function percentileText(p: Percentile | null): { main: string; sub: string | null } | null {
  if (!p) return null;
  if (p.pct != null) {
    const pct = Math.max(0, Math.min(100, Math.floor(p.pct)));
    return { main: pct >= 100 ? t("You're ahead of every other PriceLife player") : t("You're ahead of {pct}% of PriceLife players", { pct }), sub: t('Ranked by all-time wealth') };
  }
  if (p.reason === 'no_score') return { main: t('Finish a Daily Run to see how you compare with other players'), sub: null };
  return { main: t('Not enough players yet to compare. Check back soon!'), sub: null };
}
