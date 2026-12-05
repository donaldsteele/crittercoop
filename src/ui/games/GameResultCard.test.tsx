import { cleanup, fireEvent, render, screen } from '@testing-library/preact';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { GameResultCard, RESULT_GUARD_MS } from './GameResultCard';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function setup() {
  let now = 1000;
  vi.spyOn(performance, 'now').mockImplementation(() => now);
  const onAgain = vi.fn();
  const onDone = vi.fn();
  render(<GameResultCard game="dance" lines={['Score: 3']} onAgain={onAgain} onDone={onDone} />);
  return { onAgain, onDone, at: (ms: number) => void (now = 1000 + ms) };
}

describe('GameResultCard', () => {
  it('focuses Done, and ignores Play again and Done for the first 400 ms (a rhythm press of Space must not exit)', () => {
    const { onAgain, onDone, at } = setup();
    const done = screen.getByRole<HTMLButtonElement>('button', { name: 'Done' });
    const again = screen.getByRole<HTMLButtonElement>('button', { name: 'Play again' });
    expect(document.activeElement).toBe(done);
    expect(RESULT_GUARD_MS).toBe(400);
    at(0);
    fireEvent.click(done);
    fireEvent.click(again);
    at(RESULT_GUARD_MS - 1);
    fireEvent.click(done);
    fireEvent.click(again);
    expect(onDone).not.toHaveBeenCalled();
    expect(onAgain).not.toHaveBeenCalled();
    // Not disabled, so focus stays on Done the whole time.
    expect(done.disabled).toBe(false);
    expect(again.disabled).toBe(false);
    expect(document.activeElement).toBe(done);
    at(RESULT_GUARD_MS);
    fireEvent.click(done);
    expect(onDone).toHaveBeenCalledTimes(1);
    fireEvent.click(again);
    expect(onAgain).toHaveBeenCalledTimes(1);
  });
});
