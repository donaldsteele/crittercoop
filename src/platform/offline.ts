/**
 * True when this page works with the network off: a service worker controls it and the workbox precache holds the
 * app's files. False wherever service workers or Cache Storage are missing or fail.
 */
export async function offlineReady(): Promise<boolean> {
  try {
    if (typeof navigator === 'undefined' || !navigator.serviceWorker?.controller) return false;
    if (typeof caches === 'undefined') return false;
    for (const name of await caches.keys()) {
      if (!name.includes('workbox-precache')) continue;
      if ((await (await caches.open(name)).keys()).length > 0) return true;
    }
    return false;
  } catch {
    return false;
  }
}
