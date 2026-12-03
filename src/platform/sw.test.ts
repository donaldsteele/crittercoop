import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

type Handler = () => void;
const h = vi.hoisted(() => ({ wb: null as null | Record<string, unknown>, log: [] as string[] }));

vi.mock('workbox-window', () => ({
  Workbox: class {
    handlers = new Map<string, Set<Handler>>();
    update = vi.fn(async () => undefined);
    register = vi.fn(async () => undefined);
    messageSkipWaiting = vi.fn(() => {
      h.log.push(`skip(listeners:${this.handlers.get('controlling')?.size ?? 0})`);
    });
    constructor() {
      h.wb = this as never;
    }
    addEventListener(t: string, f: Handler) {
      if (!this.handlers.has(t)) this.handlers.set(t, new Set());
      this.handlers.get(t)!.add(f);
    }
    removeEventListener(t: string, f: Handler) {
      this.handlers.get(t)?.delete(f);
    }
    emit(t: string) {
      for (const f of [...(this.handlers.get(t) ?? [])]) f();
    }
  },
}));

type Wb = { emit(t: string): void; update: ReturnType<typeof vi.fn>; messageSkipWaiting: ReturnType<typeof vi.fn> };
const wb = () => h.wb as unknown as Wb;

describe('sw', () => {
  let sw: typeof import('./sw');
  beforeEach(async () => {
    vi.useFakeTimers();
    vi.stubEnv('PROD', true);
    Object.defineProperty(navigator, 'serviceWorker', { value: {}, configurable: true });
    h.log = [];
    vi.resetModules();
    sw = await import('./sw');
    sw.registerSW();
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
  });

  it('listens for controlling before asking the waiting worker to take over', async () => {
    wb().emit('waiting');
    expect(sw.updateReady.value).toBe(true);
    const p = sw.applyUpdate();
    wb().emit('controlling');
    expect(await p).toBe('reload');
    expect(h.log).toEqual(['skip(listeners:2)']); // registerSW's listener plus applyUpdate's
  });

  it('gives up waiting for takeover after a few seconds', async () => {
    wb().emit('waiting');
    const p = sw.applyUpdate();
    await vi.advanceTimersByTimeAsync(3000);
    expect(await p).toBe('reload');
  });

  it('no waiting worker: checks, waits for the new worker to install, then activates it', async () => {
    const p = sw.applyUpdate();
    await vi.advanceTimersByTimeAsync(0);
    expect(wb().update).toHaveBeenCalled();
    expect(wb().messageSkipWaiting).not.toHaveBeenCalled(); // update fetch returned; nothing installed yet
    wb().emit('waiting');
    await vi.advanceTimersByTimeAsync(0);
    expect(wb().messageSkipWaiting).toHaveBeenCalled();
    wb().emit('controlling');
    expect(await p).toBe('reload');
  });

  it('no new version: reloads without activating anything', async () => {
    const p = sw.applyUpdate();
    await vi.advanceTimersByTimeAsync(5000);
    expect(await p).toBe('reload');
    expect(wb().messageSkipWaiting).not.toHaveBeenCalled();
  });

  it('offline: update rejects and the caller is told', async () => {
    wb().update.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    expect(await sw.applyUpdate()).toBe('offline');
    expect(wb().messageSkipWaiting).not.toHaveBeenCalled();
  });

  it('flags a takeover this tab did not ask for', async () => {
    wb().emit('controlling');
    expect(sw.updatedElsewhere.value).toBe(true);
  });

  it('does not flag its own takeover', async () => {
    wb().emit('waiting');
    const p = sw.applyUpdate();
    wb().emit('controlling');
    await p;
    expect(sw.updatedElsewhere.value).toBe(false);
  });

  it('checks for updates when the app returns to the front, at most hourly', async () => {
    vi.setSystemTime(new Date('2026-01-01T00:00:00Z'));
    const show = () => document.dispatchEvent(new Event('visibilitychange'));
    show();
    show();
    expect(wb().update).toHaveBeenCalledTimes(1);
    vi.setSystemTime(new Date('2026-01-01T01:00:01Z'));
    show();
    expect(wb().update).toHaveBeenCalledTimes(2);
  });
});
