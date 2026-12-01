/**
 * "Clean but punchy" share card (David, Nov 29 2026): dark background, lots of breathing room, ONE huge headline
 * (the score), ONE standout stat, ONE short punchy line, plus the PriceLife logo block (wordmark + mode tag) and
 * pricelife.app. 1080x1350 (4:5, the size Instagram / X / WhatsApp show uncropped).
 *
 * Only real run data goes in (the callers pass the run's own numbers); no item names or prices, so a card never spoils
 * a challenge. This module is import-free on purpose: the OG image build (scripts/og-image.mjs) and unit tests use it as is.
 */

export const CARD_W = 1080;
export const CARD_H = 1350;

export type CardAccent = 'cyan' | 'magenta' | 'gold' | 'win' | 'lose';
export const ACCENT: Record<CardAccent, string> = { cyan: '#22E6FF', magenta: '#FF3FD0', gold: '#FFD23F', win: '#39FF6A', lose: '#FF3B7A' };
/** The punch line always uses a contrasting partner color. */
const PARTNER: Record<CardAccent, CardAccent> = { cyan: 'magenta', magenta: 'cyan', gold: 'magenta', win: 'cyan', lose: 'gold' };

export interface CardSpec {
  /** Small tag under the wordmark, e.g. "DAILY LADDER #8" (part of the logo block). */
  tag: string;
  /** The one huge thing: "5/6", "12", "+$64,000", "WIN". */
  headline: string;
  /** One standout stat, e.g. "Perfect in 0:42" or "720 vs 640". Optional. */
  stat?: string | null;
  /** Short punchy line: "Beat me." */
  punch: string;
  accent: CardAccent;
  /** Footer URL text (default pricelife.app). */
  site?: string;
}

const BG0 = '#05060F';
const BG1 = '#0B0A24';
const WHITE = '#FFFFFF';
const DIM = '#A99BD6';
const DISPLAY = "'MontserratBlackI', 'MontserratXBI', 'Arial Black', Impact, sans-serif";
const HUD = "'MontserratXB', 'Arial Black', sans-serif";
const BODY = "'InterBold', 'Inter', Arial, sans-serif";

/** Largest px (step 2) from maxPx down to minPx where `text` fits maxW. */
export function fitPx(measure: (font: string) => number, family: string, weight: string, maxW: number, maxPx: number, minPx: number): number {
  for (let px = maxPx; px > minPx; px -= 2) if (measure(`${weight} ${px}px ${family}`) <= maxW) return px;
  return minPx;
}

/** Card text lines in paint order (used by tests: max 3 text elements + the logo block). */
export function cardTexts(s: CardSpec): { logo: string[]; texts: string[] } {
  return { logo: ['PRICELIFE', s.tag.toUpperCase(), s.site ?? 'pricelife.app'], texts: [s.headline, ...(s.stat ? [s.stat] : []), s.punch] };
}

function glowText(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, color: string, blur: number) {
  ctx.save();
  ctx.fillStyle = color; ctx.shadowColor = color; ctx.shadowBlur = blur;
  ctx.fillText(text, x, y);
  ctx.shadowBlur = blur / 3; ctx.fillText(text, x, y);
  ctx.restore();
}

/** Paint the card. `w`/`h` default to 1080x1350; everything scales from the width. */
export function paintCard(ctx: CanvasRenderingContext2D, s: CardSpec, w = CARD_W, h = CARD_H): void {
  const k = w / CARD_W;
  const A = ACCENT[s.accent]; const P = ACCENT[PARTNER[s.accent]];
  const cx = w / 2; const maxW = w - 160 * k;
  const measure = (font: string) => { ctx.font = font; return 0; };
  const fit = (text: string, family: string, weight: string, maxPx: number, minPx: number) =>
    fitPx((font) => { measure(font); return ctx.measureText(text).width; }, family, weight, maxW, maxPx * k, minPx * k);

  // background: deep night + one soft accent glow behind the headline
  const bg = ctx.createLinearGradient(0, 0, 0, h);
  bg.addColorStop(0, BG0); bg.addColorStop(1, BG1);
  ctx.fillStyle = bg; ctx.fillRect(0, 0, w, h);
  const glow = ctx.createRadialGradient(cx, h * 0.47, 0, cx, h * 0.47, w * 0.62);
  glow.addColorStop(0, hexA(A, 0.28)); glow.addColorStop(1, hexA(A, 0));
  ctx.fillStyle = glow; ctx.fillRect(0, 0, w, h);

  ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';

  // logo block: PRICE (white) LIFE (accent) + tag
  ctx.font = `900 ${64 * k}px ${DISPLAY}`;
  const wPrice = ctx.measureText('PRICE').width; const wLife = ctx.measureText('LIFE').width;
  const lx = cx - (wPrice + wLife) / 2;
  ctx.textAlign = 'left';
  glowText(ctx, 'PRICE', lx, 170 * k, WHITE, 18 * k);
  glowText(ctx, 'LIFE', lx + wPrice, 170 * k, P, 22 * k);
  ctx.textAlign = 'center';
  ctx.font = `800 ${30 * k}px ${HUD}`;
  ctx.fillStyle = DIM;
  try { (ctx as any).letterSpacing = `${6 * k}px`; } catch {}
  ctx.fillText(s.tag.toUpperCase(), cx, 228 * k);
  try { (ctx as any).letterSpacing = '0px'; } catch {}

  // headline
  const hp = fit(s.headline, DISPLAY, '900', 330, 120);
  ctx.font = `900 ${hp}px ${DISPLAY}`;
  glowText(ctx, s.headline, cx, 640 * k + hp * 0.34, A, 60 * k);

  // stat
  if (s.stat) {
    const sp = fit(s.stat, BODY, '800', 64, 34);
    ctx.font = `800 ${sp}px ${BODY}`;
    ctx.fillStyle = WHITE;
    ctx.fillText(s.stat, cx, 900 * k);
  }

  // punch
  const pp = fit(s.punch, DISPLAY, '900', 104, 52);
  ctx.font = `900 ${pp}px ${DISPLAY}`;
  glowText(ctx, s.punch, cx, (s.stat ? 1060 : 1000) * k, P, 34 * k);

  // footer: thin accent rule + site
  ctx.save();
  ctx.strokeStyle = hexA(A, 0.55); ctx.lineWidth = 3 * k; ctx.shadowColor = A; ctx.shadowBlur = 12 * k;
  ctx.beginPath(); ctx.moveTo(cx - 70 * k, 1190 * k); ctx.lineTo(cx + 70 * k, 1190 * k); ctx.stroke();
  ctx.restore();
  ctx.font = `800 ${40 * k}px ${HUD}`;
  ctx.fillStyle = WHITE;
  ctx.fillText(s.site ?? 'pricelife.app', cx, 1262 * k);
}

export function hexA(hex: string, a: number): string {
  const n = parseInt(hex.replace('#', ''), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}

/** Wait (briefly) for the card fonts so the first share doesn't paint in a fallback face. */
async function fontsReady(): Promise<void> {
  try {
    const fonts: any = (globalThis as any).document?.fonts;
    if (!fonts?.load) return;
    await Promise.race([
      Promise.all([fonts.load(`900 100px 'MontserratBlackI'`), fonts.load(`800 40px 'MontserratXB'`), fonts.load(`800 40px 'InterBold'`)]),
      new Promise((r) => setTimeout(r, 800)),
    ]);
  } catch {}
}

function canvasFor(w: number, h: number): HTMLCanvasElement | null {
  const doc: any = (globalThis as any).document;
  if (!doc?.createElement) return null;
  const c = doc.createElement('canvas'); c.width = w; c.height = h;
  return c.getContext && c.getContext('2d') ? c : null;
}

/** PNG blob of the card (web). Null where there is no Canvas (native, Node). */
export async function renderCardPng(s: CardSpec): Promise<Blob | null> {
  await fontsReady();
  const c = canvasFor(CARD_W, CARD_H); if (!c) return null;
  paintCard(c.getContext('2d')!, s);
  return await new Promise((res) => c.toBlob((b) => res(b), 'image/png'));
}

/** Data URL of the card (on-screen preview). Null where there is no Canvas. */
export function renderCardDataUrl(s: CardSpec): string | null {
  const c = canvasFor(CARD_W, CARD_H); if (!c) return null;
  paintCard(c.getContext('2d')!, s);
  return c.toDataURL('image/png');
}
