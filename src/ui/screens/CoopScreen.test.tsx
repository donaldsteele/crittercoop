import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/preact';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clear } from 'idb-keyval';
import { testEnv } from '../../core/env';
import { startExpedition } from '../../core/expeditionOps';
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

  it('an away pet leaves the scene, its chip counts down, and its return brings a toast and the report', async () => {
    const env = testEnv(T0, 3);
    await boot(env);
    await createCoop('Moon barn');
    env.advance(TUNING.hatchMs);
    await runTick();
    onboarding.value = false;
    const pet = Object.values(coop.value!.pets)[0]!.pet;
    render(<App />);
    expect(screen.getByRole('img', { name: `The coop, with ${pet.name}` })).toBeTruthy();
    await act(async () => {
      await runOp((c, e) => startExpedition(c, pet.id, 1, e));
    });
    expect(screen.getByRole('img', { name: 'The coop' })).toBeTruthy();
    expect(screen.queryByRole('img', { name: new RegExp(pet.name) })).toBeNull();
    expect(screen.getByRole('button', { name: new RegExp(`^${pet.name} · back in \\d+:\\d\\d$`) })).toBeTruthy();

    env.advance(coop.value!.pets[pet.id]!.life.away!.endsAt - env.now());
    await act(async () => {
      await runTick();
    });
    expect(await screen.findByText(`${pet.name} is back from Mossy Woods!`)).toBeTruthy();
    expect(screen.getByRole('heading', { name: `${pet.name} is back!` })).toBeTruthy();
    expect(screen.getByRole('img', { name: `The coop, with ${pet.name}` })).toBeTruthy();
  });

  it('a pet that ran away leaves a note chip', async () => {
    const env = testEnv(T0, 3);
    await boot(env);
    await createCoop('Moon barn');
    env.advance(TUNING.hatchMs);
    await runTick();
    onboarding.value = false;
    const pet = Object.values(coop.value!.pets)[0]!.pet;
    env.advance(TUNING.runawayAfterMs + 1000);
    await runTick();
    render(<App />);
    expect(coop.value!.pets[pet.id]!.life.ranAwayAt).toBeDefined();
    expect(screen.getByRole('link', { name: `${pet.name}'s note` }).getAttribute('href')).toBe(`#/note/${pet.id}`);
    expect(screen.getByRole('img', { name: 'The coop' })).toBeTruthy();
  });
});
