import { act, cleanup, fireEvent, render, screen } from '@testing-library/preact';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PAD_NAMES } from '../../core/games/copy';
import { DuoCopyView } from './DuoCopyView';
import { duoPets } from './duoTestPets';

beforeEach(() => {
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null); // jsdom has no canvas
  vi.useFakeTimers();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

function setup() {
  const onEnd = vi.fn();
  render(<DuoCopyView players={duoPets()} names={['Mochi', 'Biscuit']} seed={1} reducedMotion={false} onEnd={onEnd} />);
  return { onEnd };
}
const advance = (ms: number): void => void act(() => void vi.advanceTimersByTime(ms));
const press = (pad: number): void => void act(() => void fireEvent.click(screen.getByRole('button', { name: PAD_NAMES[pad] })));
const prompt = (): string => screen.getByRole('status').textContent ?? '';
const lit = (): string[] => screen.getAllByRole('button').filter((b) => b.classList.contains('lit')).map((b) => b.textContent ?? '');
/** Long enough for any short pattern to play. */
const SHOW = 8000;

describe('DuoCopyView', () => {
  it('plays a full game: players take turns repeating and adding, and the first to miss loses', () => {
    const { onEnd } = setup();
    expect(prompt()).toBe('Mochi, add one');
    press(2);
    expect(prompt()).toBe('Watch');
    press(0); // ignored while the pattern plays
    let sawLit = false;
    for (let t = 0; t < SHOW; t += 100) {
      advance(100);
      if (lit().includes(PAD_NAMES[2]!)) sawLit = true;
    }
    expect(sawLit).toBe(true);
    expect(prompt()).toBe('Biscuit, repeat it');
    press(2);
    expect(prompt()).toBe('Biscuit, add one');
    press(0);
    expect(prompt()).toBe('Watch');
    advance(SHOW);
    expect(prompt()).toBe('Mochi, repeat it');
    press(2);
    expect(onEnd).not.toHaveBeenCalled();
    press(1); // wrong: should be pad 0
    expect(onEnd).toHaveBeenCalledTimes(1);
    expect(onEnd).toHaveBeenCalledWith(1);
    press(0);
    expect(onEnd).toHaveBeenCalledTimes(1);
  });

  it('player 2 missing makes player 1 the winner; the number keys press the pads', () => {
    const { onEnd } = setup();
    act(() => void fireEvent.keyDown(window, { key: '4' }));
    advance(SHOW);
    expect(prompt()).toBe('Biscuit, repeat it');
    press(0);
    expect(onEnd).toHaveBeenCalledWith(0);
  });
});
