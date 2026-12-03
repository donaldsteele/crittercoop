import { signal } from '@preact/signals';
import { Workbox } from 'workbox-window';

/** True once a new version has been downloaded and is waiting to take over. */
export const updateReady = signal(false);

let wb: Workbox | null = null;

/** Register the service worker (production builds only). Safe to call where service workers don't exist. */
export function registerSW(): void {
  if (wb || !import.meta.env.PROD || typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
  wb = new Workbox('/sw.js');
  wb.addEventListener('waiting', () => {
    updateReady.value = true;
  });
  void wb.register().catch((err: unknown) => console.error('service worker registration failed', err));
}

/** Activate the waiting version, or look for one. Callers reload afterwards. */
export async function applyUpdate(): Promise<void> {
  if (!wb) return;
  if (!updateReady.value) {
    await wb.update();
    return;
  }
  const w = wb;
  const controlling = new Promise<void>((resolve) => {
    const done = (): void => {
      w.removeEventListener('controlling', done);
      resolve();
    };
    w.addEventListener('controlling', done);
  });
  wb.messageSkipWaiting();
  // If the new worker never takes over, don't hang the caller.
  await Promise.race([controlling, new Promise<void>((r) => setTimeout(r, 3000))]);
}
