import { signal } from '@preact/signals';

export const installPrompt = signal<null | { prompt(): Promise<void> }>(null);

/** True when running as an installed app. */
export function isStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  const mql = typeof matchMedia === 'function' ? matchMedia('(display-mode: standalone)').matches : false;
  return mql || (navigator as Navigator & { standalone?: boolean }).standalone === true;
}

/** iPhone/iPad Safari (WebKit), not Chrome or Firefox for iOS. Newer iPads report as a Mac with touch. */
export function isIosSafari(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent;
  const ios = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
  return ios && /WebKit/.test(ua) && !/CriOS|FxiOS|EdgiOS/.test(ua);
}

if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    installPrompt.value = e as unknown as { prompt(): Promise<void> };
  });
  window.addEventListener('appinstalled', () => {
    installPrompt.value = null;
  });
}

/** An Android browser (Chrome fires `beforeinstallprompt`; others install from their menu). */
export function isAndroid(): boolean {
  return typeof navigator !== 'undefined' && /Android/.test(navigator.userAgent);
}

/** How this browser installs the app when it offers no prompt: iOS by Share, Android by its menu. */
export type InstallHint = 'ios' | 'menu' | null;

/** The hint to show a visitor who has not installed the app, or null when it is installed or there is none to give. */
export function installHint(): InstallHint {
  if (typeof navigator === 'undefined' || isStandalone()) return null;
  const ua = navigator.userAgent;
  if (/iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) return 'ios';
  return isAndroid() ? 'menu' : null;
}

const SNOOZE_KEY = 'cc-install-snooze';
/** "Not now" hides the Coop screen's install card for this long. */
export const INSTALL_SNOOZE_MS = 7 * 24 * 60 * 60 * 1000;

/** True while the Coop screen's install card is hidden by "Not now". A clock moved back ends the snooze. */
export function installSnoozed(now: number): boolean {
  try {
    const at = Number(localStorage.getItem(SNOOZE_KEY));
    return Number.isFinite(at) && at > 0 && now >= at && now - at < INSTALL_SNOOZE_MS;
  } catch {
    return false; // storage blocked: the card simply stays
  }
}

export function snoozeInstall(now: number): void {
  try {
    localStorage.setItem(SNOOZE_KEY, String(now));
  } catch {
    // storage blocked: nothing to remember
  }
}
