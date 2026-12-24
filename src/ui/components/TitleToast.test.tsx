import { act, cleanup, render, screen } from '@testing-library/preact';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { sfx } from '../../audio/sfx';
import { resetState, titleToast } from '../state';
import { TitleToast } from './TitleToast';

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

describe('TitleToast', () => {
  it('shows the text, plays love and clears after 5 s', () => {
    const play = vi.spyOn(sfx, 'play').mockImplementation(() => {});
    render(<TitleToast />);
    expect(screen.getByRole('status').textContent).toBe('');
    act(() => {
      titleToast.value = { text: 'New title: Explorer!', id: 1 };
    });
    expect(screen.getByRole('status').textContent).toBe('New title: Explorer!');
    expect(document.querySelector('p.toast.title.notch')).not.toBeNull();
    expect(play).toHaveBeenCalledWith('love');
    act(() => {
      vi.advanceTimersByTime(5000);
    });
    expect(titleToast.value).toBeNull();
    expect(screen.getByRole('status').textContent).toBe('');
  });
});
