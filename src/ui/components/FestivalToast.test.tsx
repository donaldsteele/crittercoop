import { act, cleanup, render, screen } from '@testing-library/preact';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { sfx } from '../../audio/sfx';
import { festivalToast, resetState } from '../state';
import { FestivalToast } from './FestivalToast';

beforeEach(() => {
  vi.useFakeTimers();
  resetState();
});
afterEach(() => {
  cleanup();
  resetState();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('FestivalToast', () => {
  it('shows the text, plays love and clears after 5 s', () => {
    const play = vi.spyOn(sfx, 'play').mockImplementation(() => {});
    render(<FestivalToast />);
    expect(screen.getByRole('status').textContent).toBe('');
    act(() => {
      festivalToast.value = { text: 'You finished the Snuggle Festival! You got the Flower Crown!', id: 1 };
    });
    expect(screen.getByRole('status').textContent).toBe('You finished the Snuggle Festival! You got the Flower Crown!');
    expect(document.querySelector('p.toast.festival.notch')).toBeTruthy();
    expect(play).toHaveBeenCalledWith('love');
    act(() => {
      vi.advanceTimersByTime(4900);
    });
    expect(festivalToast.value).not.toBeNull();
    act(() => {
      vi.advanceTimersByTime(200);
    });
    expect(festivalToast.value).toBeNull();
    expect(screen.getByRole('status').textContent).toBe('');
  });
});
