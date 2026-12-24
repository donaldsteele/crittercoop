import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/preact';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clear } from 'idb-keyval';
import { testEnv } from '../../core/env';
import { TUNING } from '../../data';
import { resetSaveStore, saveStore } from '../../store/db';
import { boot, coop, createCoop, onboarding, resetState, runTick } from '../state';
import { HatPicker, HatRow } from './HatPicker';

const T0 = Date.UTC(2026, 2, 14);

beforeEach(async () => {
  vi.restoreAllMocks();
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
  resetState();
  resetSaveStore();
  await clear(saveStore());
});
afterEach(() => {
  cleanup();
  resetState();
});

async function setUp() {
  const env = testEnv(T0, 3);
  await boot(env);
  await createCoop('Moon barn');
  env.advance(TUNING.hatchMs);
  await runTick();
  onboarding.value = false;
  const id = Object.keys(coop.value!.pets)[0]!;
  const Live = () => <HatRow c={coop.value!} entry={coop.value!.pets[id]!} />;
  render(<Live />);
  return { id };
}

describe('HatRow', () => {
  it('picks a hat, marks it pressed, and Take it off clears it', async () => {
    const { id } = await setUp();
    expect(screen.getByText('Hat: none')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Choose a hat' }));
    fireEvent.click(screen.getByRole('button', { name: 'Bandana' }));
    await waitFor(() => expect(coop.value!.pets[id]!.life.hat).toBe(3));
    expect(await screen.findByText('Hat: Bandana')).toBeTruthy();
    await waitFor(() => expect(screen.queryByRole('group', { name: 'Choose a hat' })).toBeNull());
    fireEvent.click(screen.getByRole('button', { name: 'Change hat' }));
    expect(screen.getByRole('button', { name: 'Bandana' }).getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByRole('button', { name: 'Party Hat' }).getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(screen.getByRole('button', { name: 'Take it off' }));
    await waitFor(() => expect(coop.value!.pets[id]!.life.hat).toBeUndefined());
    expect(await screen.findByText('Hat: none')).toBeTruthy();
  });

  it('Escape closes the picker and focus returns to the toggle', async () => {
    await setUp();
    fireEvent.click(screen.getByRole('button', { name: 'Choose a hat' }));
    fireEvent.keyDown(screen.getByRole('button', { name: 'Daisy Clip' }), { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('group', { name: 'Choose a hat' })).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Choose a hat' })));
  });
});

describe('HatPicker', () => {
  it('lists owned hats, calls onPick and onClose, and shows the message in a status line', async () => {
    await setUp();
    const c = coop.value!;
    const entry = Object.values(c.pets)[0]!;
    const onPick = vi.fn();
    const onClose = vi.fn();
    render(<HatPicker c={c} entry={{ ...entry, life: { ...entry.life, hat: 2 } }} onPick={onPick} onClose={onClose} message="Nope" />);
    const groups = screen.getAllByRole('group', { name: 'Choose a hat' });
    const g = groups[groups.length - 1]!;
    const q = (n: string) => Array.from(g.querySelectorAll('button')).find((b) => b.textContent?.includes(n))!;
    expect(q('Daisy Clip').getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(q('Party Hat'));
    expect(onPick).toHaveBeenCalledWith(1);
    fireEvent.click(q('Take it off'));
    expect(onPick).toHaveBeenCalledWith(null);
    fireEvent.click(q('Close'));
    expect(onClose).toHaveBeenCalled();
    expect(g.querySelector('[role="status"]')?.textContent).toBe('Nope');
  });
});
