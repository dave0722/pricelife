/**
 * Post a share card: Web Share API when the browser has it, otherwise copy to the clipboard.
 * Optional image file (neon PNG) is attached when the browser's share sheet accepts files.
 */
import { Platform, Share } from 'react-native';
import { SITE_URL } from './share';

export type ShareOutResult = 'shared' | 'copied' | 'shown' | 'cancelled';

export interface ShareOutOpts {
  title?: string;
  url?: string;
  /** What the clipboard fallback copies (default: `text`), e.g. the text with the link when the sheet would carry `url`. */
  copy?: string;
  /** Neon result card (web). Ignored when the sheet cannot take files. */
  file?: File | null;
}

function webNav(): any {
  return typeof globalThis !== 'undefined' ? (globalThis as any).navigator : undefined;
}

export function canUseWebShare(): boolean {
  if (Platform.OS !== 'web') return false;
  if ((globalThis as any).__pricelifeNoWebShare) return false;
  return typeof webNav()?.share === 'function';
}

/** True when the browser share sheet can take a PNG file. */
export function canShareFiles(file: File | null | undefined): boolean {
  if (!file || !canUseWebShare()) return false;
  const nav = webNav();
  try { return !nav.canShare || !!nav.canShare({ files: [file] }); } catch { return false; }
}

async function copyText(text: string): Promise<boolean> {
  const nav = webNav();
  if (!nav?.clipboard?.writeText) return false;
  await nav.clipboard.writeText(text);
  return true;
}

/** Share `text` (and an optional image) or copy it. Never throws. */
export async function shareOrCopy(text: string, opts: ShareOutOpts = {}): Promise<ShareOutResult> {
  try {
    if (Platform.OS !== 'web') {
      await Share.share({ message: text, title: opts.title ?? 'PriceLife' });
      return 'shared';
    }
    const nav = webNav();
    if (canUseWebShare()) {
      const data: any = { title: opts.title ?? 'PriceLife', text };
      const url = opts.url ?? SITE_URL;
      if (url) data.url = url;
      if (opts.file) {
        try {
          if (!nav.canShare || nav.canShare({ files: [opts.file] })) data.files = [opts.file];
        } catch { /* canShare may throw on some browsers; share text only */ }
      }
      await nav.share(data);
      return 'shared';
    }
    if (await copyText(opts.copy ?? text)) return 'copied';
    return 'shown';
  } catch (e: any) {
    // AbortError = user cancelled the sheet; still try clipboard only if they never got a sheet.
    const name = e?.name || '';
    if (name === 'AbortError' || /cancel/i.test(String(e?.message || ''))) return 'cancelled';
    try { if (await copyText(opts.copy ?? text)) return 'copied'; } catch {}
    return 'shown';
  }
}

/** Trigger a same-tab download of a PNG (web fallback when the share sheet cannot take files). */
export function downloadBlob(blob: Blob, filename: string): void {
  if (typeof document === 'undefined') return;
  const a = document.createElement('a');
  const href = URL.createObjectURL(blob);
  a.href = href;
  a.download = filename;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(href), 2000);
}

export function blobToFile(blob: Blob, filename: string): File | null {
  try {
    if (typeof File === 'undefined') return null;
    return new File([blob], filename, { type: blob.type || 'image/png' });
  } catch {
    return null;
  }
}
