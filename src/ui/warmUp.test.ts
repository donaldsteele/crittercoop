import { afterEach, describe, expect, it, vi } from 'vitest';
import { WARM_DATES_FALLBACK_MS, WARM_DATES_LATEST_MS, warmDatesWhenIdle } from './warmUp';

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('warmDatesWhenIdle', () => {
  it('formats a date once in idle time, and not if cancelled first', () => {
    const idle: (() => void)[] = [];
    vi.stubGlobal('requestIdleCallback', (cb: () => void) => idle.push(cb));
    const cancel = vi.fn();
    vi.stubGlobal('cancelIdleCallback', cancel);
    const format = vi.spyOn(Date.prototype, 'toLocaleDateString');
    warmDatesWhenIdle();
    expect(format).not.toHaveBeenCalled();
    expect(idle).toHaveLength(1);
    idle[0]!();
    expect(format).toHaveBeenCalledTimes(1);
    warmDatesWhenIdle()();
    expect(cancel).toHaveBeenCalledWith(2);
  });

  it('asks for the idle time with a timeout, so a page that is never idle still gets it done', () => {
    const asked: (IdleRequestOptions | undefined)[] = [];
    vi.stubGlobal('requestIdleCallback', (_cb: () => void, options?: IdleRequestOptions) => asked.push(options));
    vi.stubGlobal('cancelIdleCallback', () => {});
    warmDatesWhenIdle();
    expect(asked).toEqual([{ timeout: WARM_DATES_LATEST_MS }]);
    expect(WARM_DATES_LATEST_MS).toBeGreaterThan(WARM_DATES_FALLBACK_MS);
  });

  it('without requestIdleCallback, formats it a moment after the start instead', () => {
    vi.useFakeTimers();
    vi.stubGlobal('requestIdleCallback', undefined);
    const format = vi.spyOn(Date.prototype, 'toLocaleDateString');
    warmDatesWhenIdle();
    vi.advanceTimersByTime(WARM_DATES_FALLBACK_MS - 1);
    expect(format).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(format).toHaveBeenCalledTimes(1);
    const stop = warmDatesWhenIdle();
    stop();
    vi.advanceTimersByTime(WARM_DATES_FALLBACK_MS);
    expect(format).toHaveBeenCalledTimes(1);
  });
});
