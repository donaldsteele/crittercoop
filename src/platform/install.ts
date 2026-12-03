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
