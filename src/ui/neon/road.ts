/** Geometry of the painted home map (assets/neon/map-bg.webp, authored at 720x1280): tier nodes sit on the road. */
import { TIERS, tierFor, tierProgress } from '../../game/tiers';
export const MAP_W = 720, MAP_H = 1280;
export interface Node { x: number; y: number; card: 'left' | 'right' }
/** One node per tier (bottom -> top; 10 levels since Nov 22 10:38 PM). Trillionaire sits beside a big hovering rocket in the top-right sky (David, Nov 21). */
export const NODES: Node[] = [
  { x: 362, y: 1180, card: 'left' },   // Broke: road start
  { x: 352, y: 1000, card: 'right' },  // Starter: beside the cabin
  { x: 330, y: 948, card: 'left' },    // Getting By: on the road just past the cabin (no house of its own)
  { x: 505, y: 866, card: 'right' },   // Comfortable: family house
  { x: 410, y: 738, card: 'left' },    // Rich: villa
  { x: 565, y: 640, card: 'left' },    // Wealthy: on the road's right-hand bend
  { x: 515, y: 536, card: 'right' },   // Elite: mansion
  { x: 420, y: 414, card: 'left' },    // Billionaire: grand estate gate
  { x: 300, y: 300, card: 'left' },    // Mogul: in the sky over the city (private jet)
  { x: 546, y: 268, card: 'left' },    // Trillionaire: beside the rocket (TOP_ROCKET below)
];
/** The Trillionaire 'home': a big hovering rocket in the top-right sky (map units: centre + height). */
export const TOP_ROCKET = { cx: 640, cy: 252, h: 124 };
/**
 * Map point for a fortune: on its tier node, eased toward the next node by in-tier progress. Mogul -> Trillionaire
 * has no road (David, Nov 21: "no dashed lines"), so the marker waits at the Mogul node (progress shows in the
 * bar) and the player becomes the big rocket once Trillionaire is reached.
 */
export function mapPoint(fortune: number) {
  const t = tierFor(fortune); const a = NODES[t.index]; const b = NODES[t.index + 1];
  if (!b || t.index === NODES.length - 2) return { x: a.x, y: a.y };
  const p = tierProgress(fortune) * 0.85; // stay short of the next node until you reach it
  return { x: a.x + (b.x - a.x) * p, y: a.y + (b.y - a.y) * p };
}
/** Perspective: things farther up the road (smaller y) are drawn smaller. */
export const depthScale = (y: number) => 0.5 + 0.55 * (y / MAP_H);
export const TIER_COUNT = TIERS.length;
