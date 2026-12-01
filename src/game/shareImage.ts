/**
 * Neon PNG card for a finished 1v1 Showdown. Drawn on a Canvas (web); returns null when Canvas is unavailable
 * (native, or Node tests). The card itself never includes item names or prices.
 */
import { renderCardPng, renderCardDataUrl } from './shareCard';
import { ladderCardSpec, h2hCardSpec } from './cardSpecs';
import { SITE_URL, showdownShareCard, ShowdownShareInput, LadderShareInput, formatLadderTime, LadderRungMark } from './share';

export const SHOWDOWN_CARD_W = 1080;
export const SHOWDOWN_CARD_H = 1350;

const SKY0 = '#0B1030';
const SKY1 = '#1A1245';
const SKY2 = '#3A1A78';
const CYAN = '#22E6FF';
const MAGENTA = '#FF3FD0';
const GOLD = '#FFD23F';
const WIN = '#39FF6A';
const LOSE = '#FF3B7A';
const WHITE = '#FFFFFF';
const DIM = '#C9B8F2';

export interface ShowdownCardInput extends ShowdownShareInput {
  myName?: string;
}

function outcomeStyle(outcome: ShowdownShareInput['outcome']): { label: string; color: string } {
  if (outcome === 'win') return { label: 'YOU WIN!', color: WIN };
  if (outcome === 'loss') return { label: 'YOU LOSE', color: LOSE };
  return { label: "IT'S A TIE!", color: GOLD };
}

function getCtx(w: number, h: number): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  return { canvas, ctx };
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

function fitText(ctx: CanvasRenderingContext2D, text: string, font: string, maxW: number, maxPx: number, minPx: number): number {
  for (let px = maxPx; px >= minPx; px--) {
    ctx.font = font.replace('SIZE', String(px));
    if (ctx.measureText(text).width <= maxW) return px;
  }
  return minPx;
}

/** Draw the neon card onto a canvas. Exported for tests that inject a context. */
export function paintShowdownCard(ctx: CanvasRenderingContext2D, w: number, h: number, x: ShowdownCardInput): void {
  const oc = outcomeStyle(x.outcome);
  const me = (x.myName || 'Me').trim() || 'Me';
  const opp = (x.opponent || 'Friend').trim() || 'Friend';

  // background
  const bg = ctx.createLinearGradient(0, 0, 0, h);
  bg.addColorStop(0, SKY0);
  bg.addColorStop(0.45, SKY1);
  bg.addColorStop(1, SKY2);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  // outer neon frame
  ctx.save();
  ctx.shadowColor = CYAN;
  ctx.shadowBlur = 36;
  ctx.strokeStyle = CYAN;
  ctx.lineWidth = 8;
  roundRect(ctx, 36, 36, w - 72, h - 72, 48);
  ctx.stroke();
  ctx.shadowColor = MAGENTA;
  ctx.shadowBlur = 18;
  ctx.strokeStyle = MAGENTA;
  ctx.lineWidth = 2;
  roundRect(ctx, 52, 52, w - 104, h - 104, 40);
  ctx.stroke();
  ctx.restore();

  const cx = w / 2;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  ctx.fillStyle = CYAN;
  ctx.font = '700 42px system-ui, sans-serif';
  ctx.letterSpacing = '8px' as any;
  ctx.fillText('PRICELIFE', cx, 160);
  ctx.letterSpacing = '0px' as any;
  ctx.fillStyle = DIM;
  ctx.font = '700 28px system-ui, sans-serif';
  ctx.fillText('SHOWDOWN', cx, 214);

  ctx.save();
  ctx.shadowColor = oc.color;
  ctx.shadowBlur = 28;
  ctx.fillStyle = oc.color;
  const headPx = fitText(ctx, oc.label, '900 SIZEpx system-ui, sans-serif', w - 160, 96, 56);
  ctx.font = `900 ${headPx}px system-ui, sans-serif`;
  ctx.fillText(oc.label, cx, 360);
  ctx.restore();

  // score panel
  const panelY = 470;
  const panelH = 420;
  ctx.save();
  ctx.fillStyle = 'rgba(18,26,58,0.86)';
  ctx.shadowColor = CYAN;
  ctx.shadowBlur = 20;
  roundRect(ctx, 120, panelY, w - 240, panelH, 32);
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.strokeStyle = CYAN;
  ctx.lineWidth = 3;
  roundRect(ctx, 120, panelY, w - 240, panelH, 32);
  ctx.stroke();
  ctx.restore();

  const leftX = w * 0.31;
  const rightX = w * 0.69;
  const nameY = panelY + 90;
  const scoreY = panelY + 230;
  const meColor = x.outcome === 'win' ? WIN : x.outcome === 'tie' ? GOLD : WHITE;
  const oppColor = x.outcome === 'loss' ? WIN : x.outcome === 'tie' ? GOLD : WHITE;

  ctx.fillStyle = DIM;
  ctx.font = '700 28px system-ui, sans-serif';
  ctx.fillText('YOU', leftX, nameY - 36);
  ctx.fillText('OPPONENT', rightX, nameY - 36);

  ctx.fillStyle = WHITE;
  const mePx = fitText(ctx, me, '800 SIZEpx system-ui, sans-serif', 320, 44, 26);
  ctx.font = `800 ${mePx}px system-ui, sans-serif`;
  ctx.fillText(me, leftX, nameY + 16);
  const oppPx = fitText(ctx, opp, '800 SIZEpx system-ui, sans-serif', 320, 44, 26);
  ctx.font = `800 ${oppPx}px system-ui, sans-serif`;
  ctx.fillText(opp, rightX, nameY + 16);

  ctx.save();
  ctx.shadowColor = meColor;
  ctx.shadowBlur = 16;
  ctx.fillStyle = meColor;
  ctx.font = '900 120px system-ui, sans-serif';
  ctx.fillText(String(x.myPoints), leftX, scoreY);
  ctx.shadowColor = oppColor;
  ctx.fillStyle = oppColor;
  ctx.fillText(String(x.theirPoints), rightX, scoreY);
  ctx.restore();

  ctx.fillStyle = MAGENTA;
  ctx.font = '900 48px system-ui, sans-serif';
  ctx.fillText('VS', cx, scoreY);

  const line = showdownShareCard(x).split('\n')[0].replace(/^PriceLife Showdown: /, '');
  ctx.fillStyle = WHITE;
  const linePx = fitText(ctx, line, '700 SIZEpx system-ui, sans-serif', w - 200, 40, 24);
  ctx.font = `700 ${linePx}px system-ui, sans-serif`;
  ctx.fillText(line, cx, 1020);

  ctx.fillStyle = CYAN;
  ctx.font = '700 32px system-ui, sans-serif';
  ctx.fillText((SITE_URL).replace(/^https:\/\//, ''), cx, 1180);

  ctx.fillStyle = DIM;
  ctx.font = '600 22px system-ui, sans-serif';
  ctx.fillText('Guess the average price. 1v1.', cx, 1236);
}

/** Render the neon Showdown card as a PNG blob, or null if Canvas is not available. */
/** 1v1 card in the clean-but-punchy style (Nov 29 2026): WIN / LOSE / TIE, score vs score. */
export async function renderShowdownCardPng(x: ShowdownCardInput): Promise<Blob | null> {
  const tag = x.mode === 'hol' ? 'Higher or Lower 1v1' : x.mode === 'ride' ? 'Road to Riches 1v1' : 'Showdown 1v1';
  return renderCardPng(h2hCardSpec({ tag, outcome: x.outcome, me: x.myPoints, them: x.theirPoints, opponent: x.opponent }));
}


export const LADDER_CARD_W = 1080;
export const LADDER_CARD_H = 1350;

const MARK_COLOR: Record<LadderRungMark, string> = { right: WIN, near: GOLD, wrong: LOSE };

export interface LadderCardInput extends LadderShareInput {}

/** Draw the neon Ladder share card. No item names or prices. */
export function paintLadderCard(ctx: CanvasRenderingContext2D, w: number, h: number, x: LadderCardInput): void {
  const right = x.marks.filter((m) => m === 'right').length;
  const total = x.marks.length || 6;
  const perfect = right === total && total > 0;
  const tag = (x.tag || '').replace(/^#/, '').trim();

  const bg = ctx.createLinearGradient(0, 0, 0, h);
  bg.addColorStop(0, SKY0);
  bg.addColorStop(0.45, SKY1);
  bg.addColorStop(1, SKY2);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  ctx.save();
  ctx.shadowColor = CYAN;
  ctx.shadowBlur = 36;
  ctx.strokeStyle = CYAN;
  ctx.lineWidth = 8;
  roundRect(ctx, 36, 36, w - 72, h - 72, 48);
  ctx.stroke();
  ctx.shadowColor = MAGENTA;
  ctx.shadowBlur = 18;
  ctx.strokeStyle = MAGENTA;
  ctx.lineWidth = 2;
  roundRect(ctx, 52, 52, w - 104, h - 104, 40);
  ctx.stroke();
  ctx.restore();

  const cx = w / 2;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  ctx.fillStyle = CYAN;
  ctx.font = '700 42px system-ui, sans-serif';
  (ctx as any).letterSpacing = '8px';
  ctx.fillText('PRICELIFE', cx, 150);
  (ctx as any).letterSpacing = '0px';
  ctx.fillStyle = DIM;
  ctx.font = '700 28px system-ui, sans-serif';
  ctx.fillText(`LADDER #${x.number}`, cx, 204);

  const head = perfect ? 'PERFECT LADDER!' : `${right}/${total}`;
  const headColor = perfect ? GOLD : WHITE;
  ctx.save();
  ctx.shadowColor = headColor;
  ctx.shadowBlur = 28;
  ctx.fillStyle = headColor;
  const headPx = fitText(ctx, head, '900 SIZEpx system-ui, sans-serif', w - 160, perfect ? 86 : 96, 56);
  ctx.font = `900 ${headPx}px system-ui, sans-serif`;
  ctx.fillText(head + (perfect ? ' 🏆' : ''), cx, 310);
  ctx.restore();

  // Staircase of 6 squares, cheapest (rung 0) at the bottom-left, priciest at the top-right.
  const size = 118;
  const gap = 18;
  const rise = 78;
  const stairW = 6 * size + 5 * gap;
  const stairLeft = (w - stairW) / 2;
  const baseY = 860;
  x.marks.forEach((m, i) => {
    const sx = stairLeft + i * (size + gap);
    const sy = baseY - i * rise - size;
    const col = MARK_COLOR[m];
    ctx.save();
    ctx.shadowColor = col;
    ctx.shadowBlur = 22;
    ctx.fillStyle = col;
    roundRect(ctx, sx, sy, size, size, 22);
    ctx.fill();
    ctx.restore();
    // Drawn marks (no emoji font): check, dash, or x
    ctx.strokeStyle = '#0B0A1E';
    ctx.lineWidth = 12;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    const cx0 = sx + size / 2, cy0 = sy + size / 2;
    ctx.beginPath();
    if (m === 'right') {
      ctx.moveTo(cx0 - 28, cy0 + 4);
      ctx.lineTo(cx0 - 8, cy0 + 24);
      ctx.lineTo(cx0 + 30, cy0 - 22);
    } else if (m === 'near') {
      ctx.moveTo(cx0 - 24, cy0);
      ctx.lineTo(cx0 + 24, cy0);
    } else {
      ctx.moveTo(cx0 - 20, cy0 - 20);
      ctx.lineTo(cx0 + 20, cy0 + 20);
      ctx.moveTo(cx0 + 20, cy0 - 20);
      ctx.lineTo(cx0 - 20, cy0 + 20);
    }
    ctx.stroke();
  });

  const meta: string[] = [];
  if (x.timeMs != null && x.timeMs >= 0) meta.push(`⏱  ${formatLadderTime(x.timeMs)}`);
  if (x.streak && x.streak > 0) meta.push(`🔥${x.streak}`);
  if (meta.length) {
    ctx.fillStyle = WHITE;
    ctx.font = '700 40px system-ui, sans-serif';
    ctx.fillText(meta.join('    '), cx, 1000);
  }

  const ident: string[] = [];
  if (x.rank != null && x.rank > 0) ident.push(`#${x.rank} today`);
  if (tag) ident.push(`#${tag}`);
  if (ident.length) {
    ctx.save();
    ctx.shadowColor = GOLD;
    ctx.shadowBlur = 16;
    ctx.fillStyle = GOLD;
    ctx.font = '800 44px system-ui, sans-serif';
    ctx.fillText(ident.join('   ·   '), cx, 1080);
    ctx.restore();
  }

  ctx.fillStyle = CYAN;
  ctx.font = '700 32px system-ui, sans-serif';
  ctx.fillText((SITE_URL).replace(/^https:\/\//, ''), cx, 1200);

  ctx.fillStyle = DIM;
  ctx.font = '600 22px system-ui, sans-serif';
  ctx.fillText('Put 6 prices in order. One ladder a day.', cx, 1256);
}

const ladderSpec = (x: LadderCardInput) => ladderCardSpec({ number: x.number, right: x.marks.filter((m) => m === 'right').length, total: x.marks.length || 6, timeMs: x.timeMs });
/** Ladder card in the clean-but-punchy style (Nov 29 2026). The older busy painter above stays for reference only. */
export async function renderLadderCardPng(x: LadderCardInput): Promise<Blob | null> {
  return renderCardPng(ladderSpec(x));
}

export function renderLadderCardDataUrl(x: LadderCardInput): string | null {
  return renderCardDataUrl(ladderSpec(x));
}
