import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/preact';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clear } from 'idb-keyval';
import { testEnv } from '../../core/env';
import { TUNING } from '../../data';
import { resetSaveStore, saveStore } from '../../store/db';
import { App } from '../App';
import { boot, coop, createCoop, onboarding, resetState, runOp, runTick } from '../state';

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

describe('CoopScreen', () => {
  it('shows a hatching egg, then a toast and the pet, which opens its page', async () => {
    const env = testEnv(T0, 3);
    await boot(env);
    await createCoop('Moon barn');
    onboarding.value = false;
    render(<App />);
    expect(screen.getByRole('heading', { name: 'Moon barn' })).toBeTruthy();
    expect(screen.getByText('Egg hatches in 10:00')).toBeTruthy();
    env.advance(TUNING.hatchMs);
    await act(async () => {
      await runTick();
    });
    const pet = Object.values(coop.value!.pets)[0]!.pet;
    expect(await screen.findByText(`${pet.name} hatched!`)).toBeTruthy();
    expect(screen.queryByText(/Egg hatches/)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: pet.name }));
    await waitFor(() => expect(location.hash).toBe(`#/pet/${pet.id}`));
  });

  it('waiting eggs show in the basket badge', async () => {
    const env = testEnv(T0, 3);
    await boot(env);
    await createCoop('Moon barn');
    onboarding.value = false;
    await runOp((c) => {
      const egg = c.eggs[0]!;
      const waiting = (n: number) => ({ ...egg, id: `${'0'.repeat(11)}${n}`, incubating: false, hatchAt: undefined });
      return { ok: true, coop: { ...c, eggs: [egg, waiting(1), waiting(2)] } };
    });
    render(<App />);
    expect(screen.getByText('Basket: 2 eggs')).toBeTruthy();
  });

  it('the sound toggle flips settings.muted', async () => {
    await boot(testEnv(T0, 3));
    await createCoop('Moon barn');
    onboarding.value = false;
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'Sound on' }));
    await waitFor(() => expect(coop.value!.settings.muted).toBe(true));
    expect(screen.getByRole('button', { name: 'Sound off' })).toBeTruthy();
  });
});
