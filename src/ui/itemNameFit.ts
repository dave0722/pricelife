/**
 * Font size so an item name fits in a fixed-width tray/card without an ellipsis.
 * React Native's adjustsFontSizeToFit is iOS-only; the web PWA needs an explicit size.
 */
export function wrappedLineCount(text: string, maxChars: number): number {
  if (maxChars < 1) return 99;
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (!words.length) return 1;
  let lines = 1;
  let used = 0;
  for (const word of words) {
    if (word.length > maxChars) {
      if (used > 0) { lines += 1; used = 0; }
      const chunks = Math.ceil(word.length / maxChars);
      lines += chunks - 1;
      used = word.length - (chunks - 1) * maxChars;
      continue;
    }
    const need = used === 0 ? word.length : used + 1 + word.length;
    if (need <= maxChars) used = need;
    else { lines += 1; used = word.length; }
  }
  return lines;
}

export function fitItemNameFont(name: string, opts: {
  width: number;
  base: number;
  min?: number;
  maxLines?: number;
  /** Average glyph width as a fraction of font size (Montserrat Extra Bold Italic is ~0.54–0.60). */
  charRatio?: number;
  lineHeight?: number;
}): { fontSize: number; lineHeight: number; lines: number } {
  const min = opts.min ?? 8;
  const maxLines = opts.maxLines ?? 3;
  const ratio = opts.charRatio ?? 0.6;
  const lhMul = opts.lineHeight ?? 1.2;
  const step = (n: number) => Math.round((n - 0.5) * 10) / 10;
  const linesFor = (size: number) => wrappedLineCount(name, opts.width / (size * ratio));
  let fs = opts.base;
  while (fs > min && linesFor(fs) > maxLines) fs = step(fs);
  return { fontSize: fs, lineHeight: Math.round(fs * lhMul * 10) / 10, lines: linesFor(fs) };
}
