import { afterEach, describe, expect, it, vi } from 'vitest';
import { offlineReady } from './offline';

/** Fake Cache Storage: cache name → number of entries. */
function stubCaches(contents: Record<string, number>): void {
  vi.stubGlobal('caches', {
    keys: async () => Object.keys(contents),
    open: async (name: string) => ({ keys: async () => Array.from({ length: contents[name] ?? 0 }, (_, i) => `/file-${i}`) }),
  });
}

function stubController(controller: object | null): void {
  Object.defineProperty(navigator, 'serviceWorker', { configurable: true, value: { controller } });
}

afterEach(() => {
  vi.unstubAllGlobals();
  Reflect.deleteProperty(navigator, 'serviceWorker');
});

describe('offlineReady', () => {
  it('is true with a controlling service worker and a filled workbox precache', async () => {
    stubController({});
    stubCaches({ 'workbox-precache-v2-https://crittercoop.com/': 12 });
    expect(await offlineReady()).toBe(true);
  });

  it('is false without a controlling service worker', async () => {
    stubController(null);
    stubCaches({ 'workbox-precache-v2-https://crittercoop.com/': 12 });
    expect(await offlineReady()).toBe(false);
  });

  it('is false when the precache is missing or empty', async () => {
    stubController({});
    stubCaches({ 'other-cache': 3 });
    expect(await offlineReady()).toBe(false);
    stubCaches({ 'workbox-precache-v2-https://crittercoop.com/': 0 });
    expect(await offlineReady()).toBe(false);
  });

  it('is false where service workers or Cache Storage do not exist, or fail', async () => {
    expect(await offlineReady()).toBe(false);
    stubController({});
    vi.stubGlobal('caches', { keys: () => Promise.reject(new Error('blocked')) });
    expect(await offlineReady()).toBe(false);
  });
});
