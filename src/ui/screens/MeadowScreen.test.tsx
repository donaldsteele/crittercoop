import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/preact';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clear } from 'idb-keyval';
import { testEnv } from '../../core/env';
import type { PetEntry } from '../../core/types';
import { TUNING } from '../../data';
import { resetSaveStore, saveStore } from '../../store/db';
import { App } from '../App';
import { navigate } from '../router';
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

/** A coop with the starter pet plus `extra` copies, `inMeadow` of the total resting in the Meadow. */
async function openMeadow(extra: number, inMeadow: number) {
  const env = testEnv(T0, 3);
  await boot(env);
  await createCoop('Moon barn');
  env.advance(TUNING.hatchMs);
  await runTick();
  onboarding.value = false;
  await runOp((c) => {
    const first = Object.values(c.pets)[0]!;
    const pets: Record<string, PetEntry> = { ...c.pets };
    for (let i = 0; i < extra; i++) {
      const id = `extra-${i}`;
      pets[id] = { ...first, pet: { ...first.pet, id, name: `Pal ${i}` } };
    }
    const ids = Object.keys(pets);
    ids.forEach((id, i) => {
      const e = pets[id]!;
      pets[id] = { ...e, life: { ...e.life, place: i >= ids.length - inMeadow ? 'meadow' : 'coop' } };
    });
    return { ok: true, coop: { ...c, pets } };
  });
  navigate('#/meadow');
  render(<App />);
}

describe('MeadowScreen', () => {
  it('lists resting pets and Bring to Coop moves one home', async () => {
    await openMeadow(0, 1);
    const pet = Object.values(coop.value!.pets)[0]!.pet;
    expect(screen.getByText(pet.name)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: `Bring ${pet.name} to Coop` }));
    await waitFor(() => expect(coop.value!.pets[pet.id]!.life.place).toBe('coop'));
    expect(screen.getByText(/Nobody is resting/)).toBeTruthy();
  });

  it('Bring to Coop is disabled when the coop is full', async () => {
    await openMeadow(TUNING.coopSlots, 1);
    const button = screen.getByRole<HTMLButtonElement>('button', { name: /Bring .* to Coop/ });
    expect(button.disabled).toBe(true);
    expect(screen.getByText('Your coop is full (4/4)')).toBeTruthy();
  });
});

describe('MeadowScreen visits', () => {
  it('Visit opens Pat, Brush and Toss a ball; a used one shows "done today" and Bond rises', async () => {
    await openMeadow(0, 1);
    const pet = Object.values(coop.value!.pets)[0]!.pet;
    const visit = screen.getByRole('button', { name: `Visit ${pet.name}` });
    expect(visit.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(visit);
    expect(visit.getAttribute('aria-expanded')).toBe('true');
    // The status line is there, empty, before the visit, so filling it is announced.
    const region = within(screen.getByRole('group', { name: `Visit ${pet.name}` }).closest('li')!).getByRole('status');
    expect(region.textContent).toBe('');
    fireEvent.click(screen.getByRole('button', { name: 'Pat' }));
    await waitFor(() => expect(coop.value!.pets[pet.id]!.life.bond).toMatchObject({ value: TUNING.bondVisit, visits: 1 }));
    const line = await screen.findByText(`${pet.name} leans into the pat.`);
    expect(line.getAttribute('role')).toBe('status');
    // The Pat button is disabled now, so focus moves to the line.
    await waitFor(() => expect(document.activeElement).toBe(line));
    const used = screen.getByRole<HTMLButtonElement>('button', { name: /Pat.*done today/ });
    expect(used.disabled).toBe(true);
    expect(used.textContent).toMatch(/done today/);
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Brush' }).disabled).toBe(false);
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Toss a ball' }).disabled).toBe(false);
  });
});
