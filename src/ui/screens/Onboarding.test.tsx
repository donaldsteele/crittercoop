import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/preact';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clear } from 'idb-keyval';
import { testEnv } from '../../core/env';
import { TUNING } from '../../data';
import { resetSaveStore, saveStore } from '../../store/db';
import { loadSave } from '../../store/save';
import { App } from '../App';
import { boot, coop, resetState, runTick } from '../state';

const T0 = Date.UTC(2026, 2, 14);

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

async function startCoop(name: string): Promise<void> {
  const input = screen.getByLabelText<HTMLInputElement>('Name your coop');
  fireEvent.input(input, { target: { value: name } });
  fireEvent.click(screen.getByRole('button', { name: 'Start' }));
  await screen.findByText(/Hatches in/);
}

describe('Onboarding', () => {
  it('onboarding cleans the coop name', async () => {
    await boot(testEnv(T0, 1));
    render(<App />);
    expect(screen.getByText('Critter Coop')).toBeTruthy();
    const start = screen.getByRole<HTMLButtonElement>('button', { name: 'Start' });
    expect(start.disabled).toBe(true);
    const input = screen.getByLabelText<HTMLInputElement>('Name your coop');
    fireEvent.input(input, { target: { value: 'Moon barn!' } });
    expect(input.value).toBe('Moon barn');
    expect(start.disabled).toBe(false);
    fireEvent.click(start);
    expect(await screen.findByText('Hatches in 10:00')).toBeTruthy();
    expect(coop.value?.coopName).toBe('Moon barn');
    const saved = await loadSave();
    expect(saved.status === 'ok' && saved.save.coop.coopName).toBe('Moon barn');
  });

  it('Start stays disabled for a name with nothing usable', async () => {
    await boot(testEnv(T0, 1));
    render(<App />);
    fireEvent.input(screen.getByLabelText('Name your coop'), { target: { value: '!!! ' } });
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Start' }).disabled).toBe(true);
  });

  it('onboarding works with storage unavailable and shows the banner', async () => {
    vi.spyOn(indexedDB, 'open').mockImplementation(() => {
      throw new Error('blocked');
    });
    resetSaveStore();
    await boot(testEnv(T0, 1));
    render(<App />);
    const banner = "Progress can't be saved in this browser. Install the app or leave private browsing to keep your pets.";
    expect(screen.getByText(banner)).toBeTruthy();
    await startCoop('Moon barn');
    expect(coop.value?.coopName).toBe('Moon barn');
    expect(screen.getByText(banner)).toBeTruthy();
  });

  it('the egg hatches, the pet can be renamed and the app opens its page', async () => {
    const env = testEnv(T0, 1);
    await boot(env);
    render(<App />);
    await startCoop('Moon barn');
    env.advance(TUNING.hatchMs);
    await act(async () => {
      await runTick();
    });
    const [id] = Object.keys(coop.value!.pets);
    const pet = coop.value!.pets[id!]!.pet;
    expect(await screen.findByText(`Say hi to ${pet.name}!`)).toBeTruthy();
    const input = screen.getByLabelText<HTMLInputElement>('Name');
    fireEvent.input(input, { target: { value: 'Pip!' } });
    expect(input.value).toBe('Pip');
    expect(screen.getByText('Say hi to Pip!')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    await waitFor(() => expect(location.hash).toBe(`#/pet/${id}`));
    expect(coop.value!.pets[id!]!.pet.name).toBe('Pip');
  });

  it('a newer save shows the blocking screen', async () => {
    const { set } = await import('idb-keyval');
    await set('save', { schema: 2, revision: 1, savedAt: 1, coop: {} }, saveStore());
    await boot(testEnv(T0, 1));
    render(<App />);
    expect(screen.getByText('This save is from a newer Critter Coop. Reload to update.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Reload' })).toBeTruthy();
    expect(screen.queryByText('Name your coop')).toBeNull();
  });
});

describe('Onboarding after a reload', () => {
  it('greets a pet that hatched while the app was closed', async () => {
    const env = testEnv(T0, 1);
    await boot(env);
    const { createCoop } = await import('../state');
    await createCoop('Moon barn');
    env.advance(TUNING.hatchMs);
    await boot(env); // reopen: the first tick hatches the egg straight away
    render(<App />);
    await waitFor(() => expect(Object.keys(coop.value!.pets)).toHaveLength(1));
    const pet = Object.values(coop.value!.pets)[0]!.pet;
    expect(await screen.findByText(`Say hi to ${pet.name}!`)).toBeTruthy();
  });
});
