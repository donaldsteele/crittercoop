import { afterEach, describe, expect, it, vi } from 'vitest';
import { WARM_DATES_FALLBACK_MS, warmDatesWhenIdle } from './warmUp';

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
