import { signal } from '@preact/signals';
import { Workbox } from 'workbox-window';

/** True once a new version has been downloaded and is waiting to take over. */
export const updateReady = signal(false);
/** True when another tab activated a new version under this one. */
export const updatedElsewhere = signal(false);

const FIND_TIMEOUT_MS = 5000;
const TAKEOVER_TIMEOUT_MS = 3000;
const CHECK_EVERY_MS = 60 * 60 * 1000;

let wb: Workbox | null = null;
let initiating = false;
let lastCheck = 0;

/** Register the service worker (production builds only). Safe to call where service workers don't exist. */
export function registerSW(): void {
  if (wb || !import.meta.env.PROD || typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
  const w = new Workbox('/sw.js');
  wb = w;
  w.addEventListener('waiting', () => {
    updateReady.value = true;
  });
  w.addEventListener('controlling', () => {
    if (!initiating) updatedElsewhere.value = true;
  });
  void w.register().catch((err: unknown) => console.error('service worker registration failed', err));
  // Long-lived installed sessions: look for a new version when the app comes back to the front, at most hourly.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible' || updateReady.value || Date.now() - lastCheck < CHECK_EVERY_MS) return;
    lastCheck = Date.now();
    w.update().catch(() => undefined);
  });
}

function once(w: Workbox, type: 'waiting' | 'controlling', ms: number): Promise<boolean> {
  return new Promise((resolve) => {
    const done = (): void => {
      clearTimeout(timer);
      w.removeEventListener(type, done);
      resolve(true);
    };
    const timer = setTimeout(() => {
      w.removeEventListener(type, done);
      resolve(false);
    }, ms);
    w.addEventListener(type, done);
  });
}

/**
 * Activate the new version, looking for one first if none is waiting. Resolves 'reload' when the caller should
 * reload now, or 'offline' when the check could not reach the network.
 */
export async function applyUpdate(): Promise<'reload' | 'offline'> {
  const w = wb;
  if (!w) return 'reload';
  if (!updateReady.value) {
    const found = once(w, 'waiting', FIND_TIMEOUT_MS);
    try {
      await w.update();
    } catch {
      return 'offline';
    }
    if (!(await found)) return 'reload';
  }
  initiating = true;
  const took = once(w, 'controlling', TAKEOVER_TIMEOUT_MS); // listen before asking, so the event can't be missed
  w.messageSkipWaiting();
  await took;
  return 'reload';
}
