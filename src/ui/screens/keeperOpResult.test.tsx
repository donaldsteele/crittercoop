import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/preact';
import { clear } from 'idb-keyval';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { testEnv } from '../../core/env';
import { setKeeper, snoozeKeeper } from '../../core/keeper';
import { TUNING } from '../../data';
import { resetSaveStore, saveStore } from '../../store/db';
import { App } from '../App';
import { navigate } from '../router';
import { boot, coop, createCoop, onboarding, resetState, runTick } from '../state';

// Pass through, so one test can make the op refuse, as a bad look would.
vi.mock('../../core/keeper', async (orig) => {
  const m = await orig<typeof import('../../core/keeper')>();
  return { ...m, setKeeper: vi.fn(m.setKeeper), snoozeKeeper: vi.fn(m.snoozeKeeper) };
});

const T0 = Date.UTC(2026, 2, 14);
const refused = { ok: false as const, error: 'bad-look' };

beforeEach(async () => {
  vi.mocked(setKeeper).mockClear();
  vi.mocked(snoozeKeeper).mockClear();
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
  resetState();
  resetSaveStore();
  await clear(saveStore());
  location.hash = '';
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  resetState();
});

async function toCreator(): Promise<void> {
  const env = testEnv(T0, 1);
  await boot(env);
  render(<App />);
  fireEvent.input(screen.getByLabelText('Name your coop'), { target: { value: 'Moon barn' } });
  fireEvent.click(screen.getByRole('button', { name: 'Start' }));
  await screen.findByText(/Hatches in/);
  env.advance(TUNING.hatchMs);
  await act(async () => {
    await runTick();
  });
  fireEvent.click(await screen.findByRole('button', { name: 'Continue' }));
  await screen.findByRole('heading', { name: 'Make your keeper' });
}

describe('the keeper ops\' results are checked, as in the world', () => {
  it('onboarding: a refused Done or Later keeps the creator open, and a second try goes through', async () => {
    await toCreator();
    vi.mocked(setKeeper).mockReturnValueOnce(refused as never);
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    });
    await waitFor(() => expect(vi.mocked(setKeeper)).toHaveBeenCalledTimes(1));
    expect(onboarding.value).toBe(true);
    expect(screen.getByRole('heading', { name: 'Make your keeper' })).toBeTruthy();
    vi.mocked(snoozeKeeper).mockReturnValueOnce(refused as never);
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Later' }));
    });
    await waitFor(() => expect(vi.mocked(snoozeKeeper)).toHaveBeenCalledTimes(1));
    expect(onboarding.value).toBe(true);
    expect(screen.getByRole('heading', { name: 'Make your keeper' })).toBeTruthy();
    // Not left busy: Done works now.
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    });
    await waitFor(() => expect(onboarding.value).toBe(false));
    expect(coop.value!.keeper).toBeDefined();
  });

  it('Settings: a refused Done keeps the creator open; an accepted one closes it', async () => {
    const env = testEnv(T0, 3);
    await boot(env);
    await createCoop('Moon barn');
    env.advance(TUNING.hatchMs);
    await runTick();
    onboarding.value = false;
    navigate('#/settings');
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'Change how you look' }));
    vi.mocked(setKeeper).mockReturnValueOnce(refused as never);
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    });
    await waitFor(() => expect(vi.mocked(setKeeper)).toHaveBeenCalledTimes(1));
    expect(screen.getByRole('heading', { name: 'Make your keeper' })).toBeTruthy();
    expect(coop.value!.keeper).toBeUndefined();
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    });
    await waitFor(() => expect(screen.queryByRole('heading', { name: 'Make your keeper' })).toBeNull());
    expect(coop.value!.keeper).toBeDefined();
  });
});
