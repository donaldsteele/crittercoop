import { cleanup, fireEvent, render, screen, within } from '@testing-library/preact';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { sfx } from '../../audio/sfx';
import type { KeeperLook } from '../../core/types';
import { KeeperCreator } from './KeeperCreator';

beforeEach(() => {
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null); // jsdom has no canvas
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const START: KeeperLook = { skin: 2, hair: 1, hairColor: 3, shirt: 4 };

const group = (name: string) => within(screen.getByRole('radiogroup', { name }));
const checked = (name: string): string[] =>
  group(name).getAllByRole('radio').filter((b) => b.getAttribute('aria-checked') === 'true').map((b) => b.textContent ?? '');

test('four radio groups with 4, 4, 6 and 6 options; the start look is checked; arrows move within a group; Done returns the chosen look', () => {
  const play = vi.spyOn(sfx, 'play').mockImplementation(() => undefined);
  const onDone = vi.fn();
  render(<KeeperCreator start={START} onDone={onDone} />);
  expect(screen.getByRole('heading', { level: 3, name: 'Make your keeper' })).toBeTruthy();
  expect(screen.getByRole('img', { name: 'Your keeper' })).toBeTruthy();
  expect(screen.getAllByRole('radiogroup')).toHaveLength(4);
  expect(group('Skin').getAllByRole('radio')).toHaveLength(4);
  expect(group('Hair').getAllByRole('radio')).toHaveLength(4);
  expect(group('Hair colour').getAllByRole('radio')).toHaveLength(6);
  expect(group('Shirt').getAllByRole('radio')).toHaveLength(6);
  expect(checked('Skin')).toEqual(['Tan']);
  expect(checked('Hair')).toEqual(['Long']);
  expect(checked('Hair colour')).toEqual(['Golden']);
  expect(checked('Shirt')).toEqual(['Lilac']);
  // Roving focus: only the checked option of a group is in the tab order.
  expect(group('Skin').getByRole('radio', { name: 'Tan' }).tabIndex).toBe(0);
  expect(group('Skin').getByRole('radio', { name: 'Light' }).tabIndex).toBe(-1);

  // A press picks an option.
  fireEvent.click(group('Skin').getByRole('radio', { name: 'Deep' }));
  expect(checked('Skin')).toEqual(['Deep']);
  expect(play).toHaveBeenCalledWith('tap');

  // Arrows move (and pick) within a group, wrapping, and never leave it.
  const deep = group('Skin').getByRole('radio', { name: 'Deep' });
  fireEvent.keyDown(deep, { key: 'ArrowRight' });
  expect(checked('Skin')).toEqual(['Light']);
  expect(document.activeElement).toBe(group('Skin').getByRole('radio', { name: 'Light' }));
  fireEvent.keyDown(document.activeElement!, { key: 'ArrowLeft' });
  expect(checked('Skin')).toEqual(['Deep']);
  fireEvent.keyDown(group('Shirt').getByRole('radio', { name: 'Lilac' }), { key: 'ArrowDown' });
  expect(checked('Shirt')).toEqual(['Orange']);
  fireEvent.keyDown(group('Hair').getByRole('radio', { name: 'Long' }), { key: 'ArrowUp' });
  expect(checked('Hair')).toEqual(['Short']);
  expect(checked('Skin')).toEqual(['Deep']);
  expect(checked('Hair colour')).toEqual(['Golden']);

  play.mockClear();
  fireEvent.click(screen.getByRole('button', { name: 'Done' }));
  expect(onDone).toHaveBeenCalledWith({ skin: 3, hair: 0, hairColor: 3, shirt: 5 });
  expect(play).toHaveBeenCalledWith('tap');
});

test('Later shows only when onLater is given', () => {
  vi.spyOn(sfx, 'play').mockImplementation(() => undefined);
  const { unmount } = render(<KeeperCreator start={START} onDone={() => undefined} />);
  expect(screen.queryByRole('button', { name: 'Later' })).toBeNull();
  unmount();
  const onLater = vi.fn();
  render(<KeeperCreator start={START} onDone={() => undefined} onLater={onLater} />);
  fireEvent.click(screen.getByRole('button', { name: 'Later' }));
  expect(onLater).toHaveBeenCalledOnce();
  cleanup();
  render(<KeeperCreator start={START} onDone={() => undefined} onLater={onLater} laterLabel="Cancel" />);
  expect(screen.queryByRole('button', { name: 'Later' })).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
  expect(onLater).toHaveBeenCalledTimes(2);
});

test('the preview is drawn at screen sharpness: 144 CSS px backed by 144 × the soft density, never upscaled', () => {
  vi.spyOn(sfx, 'play').mockImplementation(() => undefined);
  try {
    for (const [dpr, backing] of [[1, 144], [2, 288], [3, 288]] as const) {
      vi.stubGlobal('devicePixelRatio', dpr);
      const { unmount } = render(<KeeperCreator start={START} onDone={() => undefined} />);
      const canvas = screen.getByRole('img', { name: 'Your keeper' }) as HTMLCanvasElement;
      expect([canvas.width, canvas.height], `dpr ${dpr}`).toEqual([backing, backing]);
      expect(canvas.classList.contains('soft-canvas')).toBe(true);
      unmount();
    }
  } finally {
    vi.unstubAllGlobals();
  }
});
