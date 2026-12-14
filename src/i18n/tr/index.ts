/** All translations, merged. Each row: [es, pt-BR, fr, de, hi]. Key = the English text exactly as passed to t(). */
export type Row = readonly [string, string, string, string, string];
import { common } from './common';
import { road } from './road';
import { ride } from './ride';
import { home } from './home';
import { board } from './board';
import { misc } from './misc';
import { results } from './results';
import { games } from './games';
import { share } from './share';
import { world } from './world';
const PARTS: Record<string, Row>[] = [common, road, ride, home, board, misc, results, games, share, world];
/** Keys defined twice with different text (tests require none). */
export const TR_CONFLICTS: string[] = [];
export const TR: Record<string, Row> = {};
for (const p of PARTS) for (const [k, v] of Object.entries(p)) {
  if (TR[k] && TR[k].join('|') !== v.join('|')) TR_CONFLICTS.push(k);
  TR[k] = v;
}
