import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { IDLE_FALLBACK_MS, idlePainter } from './idlePaint';

const setHidden = (hidden: boolean): void => {
  Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden });
};

/** A next() that gives `n` steps, counting them. */
function steps(n: number): { next: () => (() => void) | undefined; ran: () => number } {
  let ran = 0;
  let left = n;
  return { next: () => (left-- > 0 ? () => void ran++ : undefined), ran: () => ran };
}

beforeEach(() => setHidden(false));
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  setHidden(false);
});

describe('idlePainter with requestIdleCallback', () => {
  let queue: (() => void)[];
  beforeEach(() => {
    queue = [];
    vi.stubGlobal('requestIdleCallback', vi.fn((cb: () => void) => queue.push(cb)));
    vi.stubGlobal('cancelIdleCallback', vi.fn((id: number) => { queue[id - 1] = () => undefined; }));
  });
  const idle = (): void => {
    const cb = queue.shift();
    cb?.();
  };

  it('takes one step per idle slice once kicked, until next() gives none, and starts again on a kick', () => {
    const s = steps(3);
    const p = idlePainter(s.next);
    expect(queue).toHaveLength(0); // nothing before the kick
    p.kick();
    p.kick(); // a second kick while waiting asks for no second slice
    expect(queue).toHaveLength(1);
    idle();
    expect(s.ran()).toBe(1);
    idle();
    idle();
    expect(s.ran()).toBe(3);
    idle(); // next() gives none: it stops asking
    expect(queue).toHaveLength(0);
    p.kick();
    expect(queue).toHaveLength(1);
    p.stop();
  });

  it('takes no step while the page is hidden, and goes on when it shows', () => {
    const s = steps(5);
    const p = idlePainter(s.next);
    p.kick();
    setHidden(true);
    idle();
    expect(s.ran()).toBe(0);
    expect(queue).toHaveLength(0); // no loop while hidden
    setHidden(false);
    document.dispatchEvent(new Event('visibilitychange'));
    idle();
    expect(s.ran()).toBe(1);
    p.stop();
  });

  it('stop cancels the slice it waits for and never steps again', () => {
    const s = steps(5);
    const p = idlePainter(s.next);
    p.kick();
    p.stop();
    expect(cancelIdleCallback).toHaveBeenCalled();
    idle();
    p.kick();
    document.dispatchEvent(new Event('visibilitychange'));
    expect(s.ran()).toBe(0);
    expect(queue.length).toBeLessThanOrEqual(1);
  });
});

describe('idlePainter without requestIdleCallback (Safari)', () => {
  it('takes a step every IDLE_FALLBACK_MS on a timer instead', () => {
    vi.stubGlobal('requestIdleCallback', undefined);
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] }); // timers only: no fake requestIdleCallback
    const s = steps(2);
    const p = idlePainter(s.next);
    p.kick();
    vi.advanceTimersByTime(IDLE_FALLBACK_MS - 1);
    expect(s.ran()).toBe(0);
    vi.advanceTimersByTime(1);
    expect(s.ran()).toBe(1);
    vi.advanceTimersByTime(IDLE_FALLBACK_MS * 5);
    expect(s.ran()).toBe(2);
    const spy = vi.spyOn(window, 'setTimeout');
    vi.advanceTimersByTime(IDLE_FALLBACK_MS * 5);
    expect(spy).not.toHaveBeenCalled(); // ran out: no timer left ticking
    p.stop();
  });
});
