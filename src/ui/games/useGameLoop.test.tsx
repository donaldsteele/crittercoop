import { cleanup, fireEvent, render, screen } from '@testing-library/preact';
import { afterEach, describe, expect, it } from 'vitest';
import { shouldSayScore } from './SnackCatchGame';
import { normaliseKey, useGameKeys } from './useGameLoop';

afterEach(cleanup);

/** A game view that only records the keys useGameKeys hands it, with a button to aim keys at. */
function setup(running = true): { downs: string[]; ups: string[] } {
  const downs: string[] = [];
  const ups: string[] = [];
  function Probe({ running: on }: { running: boolean }) {
    useGameKeys(on, { down: (k) => void downs.push(k), up: (k) => void ups.push(k) });
    return <button type="button">Pause</button>;
  }
  render(<Probe running={running} />);
  return { downs, ups };
}

describe('useGameKeys', () => {
  it('letters arrive in lower case, so a key held across Shift is released', () => {
    const { downs, ups } = setup();
    fireEvent.keyDown(window, { key: 'd' });
    fireEvent.keyUp(window, { key: 'D', shiftKey: true }); // Shift went down while D was held
    fireEvent.keyDown(window, { key: 'A', shiftKey: true });
    fireEvent.keyUp(window, { key: 'a' });
    expect(downs).toEqual(['d', 'a']);
    expect(ups).toEqual(['d', 'a']);
  });

  it('normaliseKey lowers single letters and leaves named keys alone', () => {
    expect(normaliseKey('W')).toBe('w');
    expect(normaliseKey(' ')).toBe(' ');
    expect(normaliseKey('ArrowLeft')).toBe('ArrowLeft');
    expect(normaliseKey('Enter')).toBe('Enter');
  });

  it('every game key has its default prevented, read by the game or not', () => {
    setup();
    for (const key of [' ', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown']) {
      expect(fireEvent.keyDown(window, { key })).toBe(false);
    }
    expect(fireEvent.keyDown(window, { key: 'Tab' })).toBe(true);
    expect(fireEvent.keyDown(window, { key: 'd' })).toBe(true);
  });

  it('keys aimed at a focused button, and keys while not running, are left alone', () => {
    const { downs } = setup();
    expect(fireEvent.keyDown(screen.getByRole('button', { name: 'Pause' }), { key: ' ' })).toBe(true);
    expect(downs).toEqual([]);
    cleanup();
    const idle = setup(false);
    expect(fireEvent.keyDown(window, { key: ' ' })).toBe(true);
    expect(idle.downs).toEqual([]);
  });
});

describe('Snack Catch announcements', () => {
  it('a score change is said after 3 s, or after 5 points, and never when unchanged', () => {
    const last = { at: 1_000, score: 2 };
    expect(shouldSayScore(last, 1_500, 3)).toBe(false);
    expect(shouldSayScore(last, 3_999, 6)).toBe(false);
    expect(shouldSayScore(last, 4_000, 3)).toBe(true);
    expect(shouldSayScore(last, 1_500, 7)).toBe(true);
    expect(shouldSayScore(last, 9_000, 2)).toBe(false);
  });
});

describe('useGameLoop speed', () => {
  it('passes dt × 0.7 while Slower games is on, and dt unchanged while off', async () => {
    const { vi } = await import('vitest');
    const { useGameLoop } = await import('./useGameLoop');
    const { coop, resetState } = await import('../state');
    const { newCoop } = await import('../../core/coop');
    const { testEnv } = await import('../../core/env');
    const made = newCoop('Moon barn', testEnv(Date.UTC(2026, 2, 14), 1));
    if (!made.ok) throw new Error(made.error);
    let cb: FrameRequestCallback | null = null;
    vi.stubGlobal('requestAnimationFrame', (f: FrameRequestCallback) => ((cb = f), 1));
    vi.stubGlobal('cancelAnimationFrame', () => {});
    const run = (slow: boolean): number[] => {
      coop.value = { ...made.coop, settings: { ...made.coop.settings, comfort: { slow } } };
      const dts: number[] = [];
      const Probe = () => {
        useGameLoop((dt) => void dts.push(dt), true);
        return null;
      };
      const { unmount } = render(<Probe />);
      for (const ts of [1000, 1100, 1200]) cb!(ts);
      unmount();
      return dts;
    };
    expect(run(false)).toEqual([0, 100, 100]);
    expect(run(true)).toEqual([0, 100 * 0.7, 100 * 0.7]);
    vi.unstubAllGlobals();
    resetState();
  });
  it('reads the speed once when the loop starts, not every frame', async () => {
    const { vi } = await import('vitest');
    const { useGameLoop } = await import('./useGameLoop');
    const { coop, resetState } = await import('../state');
    const { newCoop } = await import('../../core/coop');
    const { testEnv } = await import('../../core/env');
    const made = newCoop('Moon barn', testEnv(Date.UTC(2026, 2, 14), 1));
    if (!made.ok) throw new Error(made.error);
    let cb: FrameRequestCallback | null = null;
    vi.stubGlobal('requestAnimationFrame', (f: FrameRequestCallback) => ((cb = f), 1));
    vi.stubGlobal('cancelAnimationFrame', () => {});
    coop.value = { ...made.coop, settings: { ...made.coop.settings, comfort: { slow: false } } };
    const dts: number[] = [];
    const Probe = () => {
      useGameLoop((dt) => void dts.push(dt), true);
      return null;
    };
    const { unmount } = render(<Probe />);
    cb!(1000);
    coop.value = { ...made.coop, settings: { ...made.coop.settings, comfort: { slow: true } } };
    cb!(1100);
    unmount();
    expect(dts).toEqual([0, 100]);
    vi.unstubAllGlobals();
    resetState();
  });
});
