import { act, cleanup, fireEvent, render, screen } from '@testing-library/preact';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PetEntry } from '../../core/types';
import { GAME_TUNING } from '../../data';
import type { GameViewProps } from './GameShell';
import { StackGame } from './StackGame';

const SEED = 31;
const DURATION = GAME_TUNING.stack.durationMs;

beforeEach(() => {
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null); // jsdom has no canvas
  vi.useFakeTimers();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

function setup(over: Partial<GameViewProps> = {}) {
  const onScore = vi.fn();
  const onEnd = vi.fn();
  const props: GameViewProps = {
    entry: {} as PetEntry, seed: SEED, giveUp: null, running: true, reducedMotion: false, onScore, onEnd, ...over,
  };
  const view = render(<StackGame {...props} />);
  return { onScore, onEnd, props, view };
}
const live = (): string => screen.getByTestId('stack-live').textContent ?? '';
const lastScore = (f: ReturnType<typeof vi.fn>): number => f.mock.calls.at(-1)?.[0] ?? 0;
const advance = (ms: number): void => void act(() => void vi.advanceTimersByTime(ms));
const key = (k: string, init: KeyboardEventInit = {}): void => void act(() => void fireEvent.keyDown(window, { key: k, ...init }));

describe('StackGame', () => {
  it('renders the canvas and a polite live region', () => {
    setup();
    expect(screen.getByRole('img', { name: /Rock Stack, 0 rocks, score 0/ })).toBeTruthy();
    expect(screen.getByTestId('stack-live').getAttribute('aria-live')).toBe('polite');
  });

  it('Space, Down and Enter each drop a rock (the first always lands on the base)', () => {
    const { onScore } = setup();
    advance(50);
    key(' ');
    expect(lastScore(onScore)).toBeGreaterThanOrEqual(1);
    expect(live()).toMatch(/^(Rock 1 landed, \d+ wide|Perfect! Rock 1)$/);
    const after = lastScore(onScore);
    key('ArrowDown', { repeat: true }); // key repeat is ignored
    expect(lastScore(onScore)).toBe(after);
    advance(20);
    key('Enter');
    expect(screen.getByRole('img').getAttribute('aria-label')).toMatch(/Rock Stack, [12] rocks/);
  });

  it('ignores keys and time while paused, and resumes where it was', () => {
    const { props, view, onScore, onEnd } = setup();
    advance(50);
    view.rerender(<StackGame {...props} running={false} />);
    advance(DURATION + 5000);
    key(' ');
    key('Enter');
    expect(lastScore(onScore)).toBe(0);
    expect(live()).toBe('');
    expect(onEnd).not.toHaveBeenCalled();
    view.rerender(<StackGame {...props} running={true} />);
    advance(50);
    expect(onEnd).not.toHaveBeenCalled();
    expect(lastScore(onScore)).toBe(0);
    key(' ');
    expect(lastScore(onScore)).toBeGreaterThanOrEqual(1);
  });

  it('reaches onEnd once at the duration, with a score, and ignores keys after', () => {
    const { onEnd, onScore } = setup();
    advance(DURATION + 2000);
    expect(onEnd).toHaveBeenCalledTimes(1);
    expect(onEnd).toHaveBeenCalledWith({ score: 0, gaveUp: false });
    const calls = onScore.mock.calls.length;
    advance(1000);
    key(' ');
    expect(onScore.mock.calls.length).toBe(calls);
    expect(onEnd).toHaveBeenCalledTimes(1);
  });

  it('a miss ends the game once, with gaveUp false and the rocks counted', () => {
    const { onEnd } = setup();
    advance(50);
    for (let i = 0; i < 400 && onEnd.mock.calls.length === 0; i++) {
      advance(((i * 37) % 17 + 1) * 90); // drop at varied moments until a rock misses
      key(' ');
    }
    expect(onEnd).toHaveBeenCalledTimes(1);
    expect(onEnd.mock.calls[0]![0].gaveUp).toBe(false);
    expect(live()).toMatch(/^Missed\. \d+ rocks?$/);
    advance(2000);
    key(' ');
    expect(onEnd).toHaveBeenCalledTimes(1);
  });

  it('ends early with gaveUp', () => {
    const { onEnd } = setup({ giveUp: 6000 });
    advance(8000);
    expect(onEnd).toHaveBeenCalledTimes(1);
    expect(onEnd.mock.calls[0]![0].gaveUp).toBe(true);
  });

  it('a tap on the canvas drops a rock', () => {
    const { onScore } = setup();
    advance(50);
    const el = screen.getByRole('img');
    for (const [name, value] of [['clientWidth', 120], ['clientHeight', 96]] as const) Object.defineProperty(el, name, { configurable: true, value });
    act(() => void fireEvent.pointerDown(el, { pointerId: 1, clientX: 10, clientY: 10, button: 0 }));
    expect(lastScore(onScore)).toBeGreaterThanOrEqual(1);
  });

  it('still renders with reduced motion', () => {
    setup({ reducedMotion: true });
    advance(100);
    expect(screen.getByRole('img')).toBeTruthy();
  });
});
