/**
 * Web-push capability helpers. iPhone Safari only supports Web Push after the game is added
 * to the Home Screen (iOS 16.4+). In-app browsers (TikTok, Instagram, Facebook, Messenger)
 * cannot do web push — show an "open in Safari/Chrome" hint instead of a dead Allow button.
 */
export function isWeb(): boolean {
  return typeof window !== 'undefined' && typeof navigator !== 'undefined';
}

/** iPhone / iPad (including iPadOS that reports as MacIntel). */
export function isIosWeb(): boolean {
  if (!isWeb()) return false;
  const ua = navigator.userAgent || '';
  if (/iPad|iPhone|iPod/.test(ua)) return true;
  const nav = navigator as Navigator & { platform?: string; maxTouchPoints?: number };
  return nav.platform === 'MacIntel' && (nav.maxTouchPoints || 0) > 1;
}

/** iPad (including iPadOS that reports as MacIntel). */
export function isIPadWeb(): boolean {
  if (!isWeb()) return false;
  const ua = navigator.userAgent || '';
  if (/iPad/.test(ua)) return true;
  const nav = navigator as Navigator & { platform?: string; maxTouchPoints?: number };
  return nav.platform === 'MacIntel' && (nav.maxTouchPoints || 0) > 1;
}
/** The iPhone wording of a hint, said for the device in hand ("On iPhone, ..." -> "On iPad, ..."; every language keeps the device name as is). */
export function forDevice(text: string): string { return isIPadWeb() ? text.replace(/iPhone/g, 'iPad') : text; }

export function isStandalonePwa(): boolean {
  if (!isWeb()) return false;
  try {
    const nav = navigator as Navigator & { standalone?: boolean };
    if (nav.standalone) return true;
    const mm = (globalThis as any).matchMedia;
    if (typeof mm === 'function') {
      for (const q of ['(display-mode: standalone)', '(display-mode: fullscreen)', '(display-mode: minimal-ui)']) {
        if (mm(q)?.matches) return true;
      }
    }
  } catch {}
  return false;
}

/** Facebook, Instagram, Messenger, TikTok, and similar webviews where Web Push cannot work. */
export function isInAppBrowser(): boolean {
  if (!isWeb()) return false;
  const ua = navigator.userAgent || '';
  if (/; wv\)/.test(ua)) return true;
  return /FBAN|FBAV|FB_IAB|FB4A|FBIOS|FBSS|Instagram|Messenger|IABMV|TikTok|musical_ly|Bytedance|TTWebView|Line\/|Snapchat|LinkedInApp|Pinterest|Reddit\/|WhatsApp|MicroMessenger|GSA\//i.test(ua);
}

/** Safari on iPhone/iPad (not Chrome/Firefox/Edge and not an in-app webview). */
export function isIosSafari(): boolean {
  if (!isIosWeb() || isInAppBrowser()) return false;
  const ua = navigator.userAgent || '';
  if (/CriOS|FxiOS|EdgiOS|OPiOS|DuckDuckGo|Edg\//i.test(ua)) return false;
  return /Safari/i.test(ua);
}

export function preferredBrowserName(): 'Safari' | 'Chrome' {
  return isIosWeb() ? 'Safari' : 'Chrome';
}

export function pushApiPresent(): boolean {
  if (!isWeb()) return false;
  return 'serviceWorker' in navigator && 'PushManager' in globalThis && 'Notification' in globalThis;
}

/** iOS Safari in a tab (not the home-screen app): PushManager is missing or unusable. */
export function needsHomeScreenHint(): boolean {
  return isIosWeb() && !isStandalonePwa() && !isInAppBrowser();
}

export function pushSupported(): boolean {
  return pushApiPresent() && !needsHomeScreenHint() && !isInAppBrowser();
}

export type PushStatus = 'on' | 'off' | 'denied' | 'unsupported' | 'needs-homescreen' | 'in-app';

/** Which automatic pop-up this browser should see (or none). */
export type PromptKind = 'allow' | 'homescreen' | 'open-safari' | 'inapp' | 'none';

export function promptKind(): PromptKind {
  if (!isWeb()) return 'none';
  if (isInAppBrowser()) return 'inapp';
  if (isIosWeb() && !isStandalonePwa()) return isIosSafari() ? 'homescreen' : 'open-safari';
  if (pushApiPresent()) return 'allow';
  return 'none';
}

/** Read a test override used by e2e / screenshots (never in production). */
export function e2ePushFlag(name: string): string | null {
  if (typeof localStorage === 'undefined') return null;
  try { return localStorage.getItem('pricelife.e2e.' + name); } catch { return null; }
}
