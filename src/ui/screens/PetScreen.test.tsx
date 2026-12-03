import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/preact';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clear } from 'idb-keyval';
import { testEnv } from '../../core/env';
import { FOODS, TUNING } from '../../data';
import { resetSaveStore, saveStore } from '../../store/db';
import { App } from '../App';
import { navigate } from '../router';
import { boot, coop, createCoop, onboarding, resetState, runTick } from '../state';

const T0 = Date.UTC(2026, 2, 14);
const HOUR = 3_600_000;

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

/** Boot, hatch the starter pet, let `hours` pass and open its page. */
async function openPet(hours = 6) {
  const env = testEnv(T0, 3);
  await boot(env);
  await createCoop('Moon barn');
  env.advance(TUNING.hatchMs);
  await runTick();
  onboarding.value = false;
  env.advance(hours * HOUR);
  const id = Object.keys(coop.value!.pets)[0]!;
  navigate(`#/pet/${id}`);
  render(<App />);
  return { env, id, pet: coop.value!.pets[id]!.pet };
}

const filled = (label: string): number =>
  screen.getByRole('meter', { name: label }).querySelectorAll('.on').length;
const speech = (): HTMLElement => screen.getByTestId('speech');

describe('PetScreen', () => {
  it('shows the name, species and size, a greeting and the trait card', async () => {
    const { pet } = await openPet();
    expect(screen.getByRole('button', { name: `Rename ${pet.name}` })).toBeTruthy();
    expect(speech().dataset.context).toBe('greet');
    expect(screen.getByText('Loves')).toBeTruthy();
    expect(screen.getByText(FOODS[pet.genes.favFood]!.name)).toBeTruthy();
    expect(screen.getByRole('meter', { name: 'Fun' })).toBeTruthy();
    expect(screen.getByRole('meter', { name: 'Energy' })).toBeTruthy();
  });

  it('feeding Chow raises the hunger bar and updates speech', async () => {
    await openPet();
    const before = filled('Hunger');
    expect(before).toBeLessThan(8);
    fireEvent.click(screen.getByRole('button', { name: 'Feed' }));
    fireEvent.click(screen.getByRole('button', { name: 'Chow ∞' }));
    await waitFor(() => expect(filled('Hunger')).toBeGreaterThan(before));
    await waitFor(() => expect(speech().dataset.context).toBe('yum'));
    expect(speech().textContent).not.toBe('');
  });

  it('feeding the hated special shows a yuck line and leaves the count unchanged', async () => {
    const { pet } = await openPet();
    const hated = FOODS[pet.genes.hatedFood]!;
    const before = filled('Hunger');
    fireEvent.click(screen.getByRole('button', { name: 'Feed' }));
    fireEvent.click(screen.getByRole('button', { name: `${hated.name} ×2` }));
    await waitFor(() => expect(speech().dataset.context).toBe('yuck'));
    expect(coop.value!.inventory[hated.id]).toBe(2);
    expect(filled('Hunger')).toBe(before);
    fireEvent.click(screen.getByRole('button', { name: 'Feed' }));
    expect(screen.getByRole('button', { name: `${hated.name} ×2` })).toBeTruthy();
  });

  it('Rest puts the pet to sleep, disables Feed and Play, and Wake wakes it', async () => {
    const { id } = await openPet();
    fireEvent.click(screen.getByRole('button', { name: 'Rest' }));
    await waitFor(() => expect(coop.value!.pets[id]!.life.sleeping).toBe(true));
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Feed' }).disabled).toBe(true);
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Play' }).disabled).toBe(true);
    await waitFor(() => expect(speech().dataset.context).toBe('sleepy'));
    fireEvent.click(screen.getByRole('button', { name: 'Wake' }));
    await waitFor(() => expect(coop.value!.pets[id]!.life.sleeping).toBe(false));
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Play' }).disabled).toBe(false);
  });

  it('tapping the name renames the pet', async () => {
    const { id, pet } = await openPet();
    fireEvent.click(screen.getByRole('button', { name: `Rename ${pet.name}` }));
    const input = screen.getByLabelText<HTMLInputElement>('Pet name');
    fireEvent.input(input, { target: { value: 'Pip!' } });
    expect(input.value).toBe('Pip');
    fireEvent.submit(input.form!);
    await waitFor(() => expect(coop.value!.pets[id]!.pet.name).toBe('Pip'));
    expect(screen.getByRole('button', { name: 'Rename Pip' })).toBeTruthy();
  });

  it('To Meadow moves the pet and returns to the coop', async () => {
    const { id } = await openPet();
    fireEvent.click(screen.getByRole('button', { name: 'To Meadow' }));
    await waitFor(() => expect(location.hash).toBe('#/'));
    expect(coop.value!.pets[id]!.life.place).toBe('meadow');
    expect(await screen.findByRole('heading', { name: 'Moon barn' })).toBeTruthy();
  });

  it('a new speech line comes every 20 seconds', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    try {
      await openPet();
      expect(speech().dataset.context).toBe('greet');
      act(() => {
        vi.advanceTimersByTime(20_000);
      });
      expect(speech().dataset.context).not.toBe('greet');
    } finally {
      vi.useRealTimers();
    }
  });
});
