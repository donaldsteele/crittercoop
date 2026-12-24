import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/preact';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clear } from 'idb-keyval';
import { sfx } from '../../audio/sfx';
import { testEnv } from '../../core/env';
import type { CoopState } from '../../core/types';
import { DECOR } from '../../data';
import { PET_CANVASES } from '../layout';
import { resetSaveStore, saveStore } from '../../store/db';
import { App } from '../App';
import { navigate } from '../router';
import { boot, coop, createCoop, onboarding, resetState, runOp } from '../state';
import { DecorateScreen } from './DecorateScreen';

const T0 = Date.UTC(2026, 2, 14, 12);
const { w: W, h: H } = PET_CANVASES.scene;

beforeEach(async () => {
  vi.restoreAllMocks();
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null); // jsdom has no canvas
  resetState();
  resetSaveStore();
  await clear(saveStore());
  location.hash = '';
});
afterEach(() => {
  cleanup();
  resetState();
});

/** A fresh coop (optionally patched) with the Decorate screen open. */
async function openDecorate(patch: Partial<CoopState> = {}): Promise<void> {
  await boot(testEnv(T0, 3));
  await createCoop('Moon barn');
  onboarding.value = false;
  if (Object.keys(patch).length > 0) await runOp((c) => ({ ok: true, coop: { ...c, ...patch } }));
  navigate('#/decorate');
  render(<App />);
}

const spot = (name: RegExp | string): HTMLButtonElement => {
  const group = screen.getByRole('group', { name: 'Spots' });
  return within(group).getByRole<HTMLButtonElement>('button', { name });
};
const pieceButtons = (): HTMLButtonElement[] => {
  const group = screen.queryByRole('group', { name: /^Pick a piece for/ });
  return group ? within(group).queryAllByRole<HTMLButtonElement>('button') : [];
};
const press = async (el: HTMLElement): Promise<void> => {
  await act(async () => { fireEvent.click(el); });
};

/** Lets a click land on scene pixel (x, y). */
const clickScene = (x: number, y: number): void => {
  const canvas = document.querySelector('canvas.scene')!;
  Object.defineProperty(canvas, 'clientWidth', { value: W, configurable: true });
  Object.defineProperty(canvas, 'clientHeight', { value: H, configurable: true });
  canvas.getBoundingClientRect = () => ({ left: 0, top: 0, right: W, bottom: H, width: W, height: H, x: 0, y: 0, toJSON: () => ({}) });
  fireEvent.click(canvas, { clientX: x, clientY: y });
};

describe('DecorateScreen', () => {
  it('a new coop lists ten spots, all empty, and the three starters as pieces with 1 left once a yard spot is chosen', async () => {
    await openDecorate();
    expect(screen.getByRole('heading', { name: 'Decorate the coop', level: 2 })).toBeTruthy();
    expect(screen.getByText('Tap a spot, then pick a piece. Decorations are just for looks.')).toBeTruthy();
    expect(document.querySelector('canvas.scene')!.getAttribute('aria-label')).toBe('The coop yard. Pick a spot with the buttons below.');
    const spots = within(screen.getByRole('group', { name: 'Spots' })).getAllByRole('button');
    expect(spots.map((b) => b.textContent)).toEqual([
      'Hilltop 1: empty', 'Hilltop 2: empty', 'Yard 1: empty', 'Yard 2: empty', 'Yard 3: empty',
      'Yard 4: empty', 'Yard 5: empty', 'Yard 6: empty', 'Yard 7: empty', 'Yard 8: empty',
    ]);
    expect(spots.every((b) => b.getAttribute('aria-pressed') === 'false')).toBe(true);
    expect(pieceButtons()).toHaveLength(0);
    await press(spot('Yard 3: empty'));
    expect(spot('Yard 3: empty').getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByRole('heading', { name: 'Pick a piece for Yard 3' })).toBeTruthy();
    expect(pieceButtons().map((b) => b.textContent)).toEqual(['Flower Pot (1 left)', 'Little Fence (1 left)', 'Hay Bale (1 left)']);
    expect(pieceButtons().every((b) => !b.disabled)).toBe(true);
    expect(screen.queryByRole('button', { name: 'Take it away' })).toBeNull();
  });

  it('choosing Yard 1 by button and by canvas tap, then Flower Pot, saves yard {2: 1} and shows "Yard 1: Flower Pot"; the Flower Pot shows 0 left and is disabled for other spots', async () => {
    await openDecorate();
    const play = vi.spyOn(sfx, 'play');
    await press(spot('Yard 1: empty'));
    expect(spot('Yard 1: empty').getAttribute('aria-pressed')).toBe('true');
    await press(spot('Yard 5: empty'));
    expect(spot('Yard 1: empty').getAttribute('aria-pressed')).toBe('false');
    await act(async () => { clickScene(60, 125); }); // only Yard 1's box (slot 2, x 48-96, y 120-168) holds it
    expect(spot('Yard 1: empty').getAttribute('aria-pressed')).toBe('true');
    expect(spot('Yard 5: empty').getAttribute('aria-pressed')).toBe('false');
    await press(screen.getByRole('button', { name: 'Flower Pot (1 left)' }));
    await waitFor(() => expect(coop.value!.yard).toEqual({ 2: 1 }));
    expect(spot('Yard 1: Flower Pot').getAttribute('aria-pressed')).toBe('true');
    // Its own piece stays pickable on its own spot.
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Flower Pot (0 left)' }).disabled).toBe(false);
    await press(spot('Yard 2: empty'));
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Flower Pot (0 left)' }).disabled).toBe(true);
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Hay Bale (1 left)' }).disabled).toBe(false);
    expect(play.mock.calls.every((c) => c[0] === 'tap')).toBe(true);
    expect(play.mock.calls.length).toBeGreaterThanOrEqual(5);
    // The first piece placed writes the cosy line for every pet at home.
    expect(coop.value!.decorUsed).toEqual([1]);
  });

  it('a hilltop spot offers only back pieces and says "No pieces for this spot yet." for a new coop', async () => {
    await openDecorate();
    await press(spot('Hilltop 1: empty'));
    expect(screen.getByRole('heading', { name: 'Pick a piece for Hilltop 1' })).toBeTruthy();
    expect(pieceButtons()).toHaveLength(0);
    expect(screen.getByText('No pieces for this spot yet.')).toBeTruthy();
    cleanup();
    resetState();
    await openDecorate({ decor: { 6: 1, 4: 1 } });
    await press(spot('Hilltop 2: empty'));
    expect(pieceButtons().map((b) => b.textContent)).toEqual(['Kite (1 left)']);
    expect(screen.queryByText('No pieces for this spot yet.')).toBeNull();
    await press(screen.getByRole('button', { name: 'Kite (1 left)' }));
    await waitFor(() => expect(coop.value!.yard).toEqual({ 1: 6 }));
    expect(spot('Hilltop 2: Kite')).toBeTruthy();
  });

  it('"Take it away" empties the spot; placing over a filled spot swaps', async () => {
    await openDecorate();
    await press(spot('Yard 4: empty'));
    await press(screen.getByRole('button', { name: 'Flower Pot (1 left)' }));
    await waitFor(() => expect(coop.value!.yard).toEqual({ 5: 1 }));
    await press(screen.getByRole('button', { name: 'Hay Bale (1 left)' }));
    await waitFor(() => expect(coop.value!.yard).toEqual({ 5: 3 }));
    expect(spot('Yard 4: Hay Bale')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Flower Pot (1 left)' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Hay Bale (0 left)' })).toBeTruthy();
    await press(screen.getByRole('button', { name: 'Take it away' }));
    await waitFor(() => expect(coop.value!.yard).toBeUndefined());
    expect(spot('Yard 4: empty').getAttribute('aria-pressed')).toBe('true');
    expect(screen.queryByRole('button', { name: 'Take it away' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Hay Bale (1 left)' })).toBeTruthy();
  });

  it('a refused placement plays the error sound and changes nothing', async () => {
    await openDecorate();
    cleanup();
    const play = vi.spyOn(sfx, 'play');
    // The screen thinks a Kite is owned; the saved coop has none.
    render(<DecorateScreen c={{ ...coop.value!, decor: { 6: 1 } }} />);
    await press(spot('Hilltop 1: empty'));
    await press(screen.getByRole('button', { name: 'Kite (1 left)' }));
    await waitFor(() => expect(play).toHaveBeenLastCalledWith('error'));
    expect(coop.value!.yard).toBeUndefined();
    const note = await screen.findByText('You have none of those left to place. Take one away first.');
    expect(note.getAttribute('role')).toBe('status');
    expect(note.classList.contains('hint')).toBe(true);
    // The next thing that works clears it.
    await press(spot('Hilltop 2: empty'));
    expect(screen.queryByText('You have none of those left to place. Take one away first.')).toBeNull();
  });

  it('Still to find lists every unowned piece with its source line', async () => {
    await openDecorate({ decor: { 6: 1 } });
    const list = screen.getByRole('list', { name: 'Still to find' });
    const rows = within(list).getAllByRole('listitem');
    expect(rows).toHaveLength(16);
    expect(rows.map((r) => r.querySelector('strong')!.textContent)).toEqual(DECOR.filter((d) => d.id > 3 && d.id !== 6).map((d) => d.name));
    expect(rows[0]!.textContent).toContain('Found on trips to Mossy Woods');
    expect(rows.find((r) => r.textContent?.includes('Snowman'))!.textContent).toContain('Comes with the daily snack in winter');
    expect(rows.find((r) => r.textContent?.includes('Pennant String'))!.textContent).toContain('Earn the Party Planner title');
    expect(list.textContent).not.toContain('Kite');
    expect(list.textContent).not.toContain('Every coop has one');
  });

  it('every control is a button reachable by Tab, and Done navigates home', async () => {
    await openDecorate();
    await press(spot('Yard 1: empty'));
    await press(screen.getByRole('button', { name: 'Flower Pot (1 left)' }));
    await waitFor(() => expect(coop.value!.yard).toEqual({ 2: 1 }));
    const main = document.querySelector('main')!;
    const nav = main.querySelector('nav');
    const controls = Array.from(main.querySelectorAll<HTMLElement>('button, a, input, select, textarea, [tabindex]'))
      .filter((el) => !nav?.contains(el));
    expect(controls.length).toBe(10 + 3 + 1 + 1); // spots, pieces, Take it away, Done
    for (const el of controls) {
      expect(el.tagName).toBe('BUTTON');
      expect(el.tabIndex).toBe(0);
      expect((el as HTMLButtonElement).type).toBe('button');
    }
    // The canvas is not a separate stop: the buttons do everything it does.
    expect(document.querySelector('canvas.scene')!.hasAttribute('tabindex')).toBe(false);
    await press(screen.getByRole('button', { name: 'Done' }));
    expect(location.hash).toBe('#/');
    expect(screen.getByRole('heading', { name: 'Moon barn' })).toBeTruthy();
  });
});
