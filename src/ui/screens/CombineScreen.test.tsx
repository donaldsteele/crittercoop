import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/preact';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clear } from 'idb-keyval';
import { sfx } from '../../audio/sfx';
import { testEnv } from '../../core/env';
import { rollPet } from '../../core/generate';
import type { Egg, PetEntry } from '../../core/types';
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

interface Spec { id: string; name: string; speciesId: number; baby?: boolean; asleep?: boolean; meadow?: boolean }

/**
 * Boot a coop and replace its pets: Sorrel the fox (the starting pet), Cinder the phoenix, Bean a baby, Dozy asleep
 * and Moss in the Meadow. `eggs` waiting eggs fill the basket.
 */
async function setup({ eggs = 0 }: { eggs?: number } = {}) {
  const env = testEnv(T0, 3);
  await boot(env);
  await createCoop('Moon barn');
  env.advance(TUNING.hatchMs);
  await runTick();
  onboarding.value = false;
  const specs: Spec[] = [
    { id: 'a00000000001', name: 'Sorrel', speciesId: 1 },
    { id: 'a00000000002', name: 'Cinder', speciesId: 10 },
    { id: 'a00000000003', name: 'Bean', speciesId: 3, baby: true },
    { id: 'a00000000004', name: 'Dozy', speciesId: 2, asleep: true },
    { id: 'a00000000005', name: 'Moss', speciesId: 4, meadow: true },
  ];
  await runOp((c) => {
    const t = env.now();
    const pets: Record<string, PetEntry> = {};
    specs.forEach((s, i) => {
      const pet = rollPet({ id: s.id, speciesId: s.speciesId, seed: i + 1, now: t, origin: { coopId: c.coopId, coopName: c.coopName, how: 'hatched' } });
      pets[s.id] = {
        pet: { ...pet, name: s.name, stage: s.baby ? 'baby' : 'adult' },
        life: {
          needs: { hunger: 100, fun: 100, energy: s.asleep ? 50 : 100 },
          place: s.meadow ? 'meadow' : 'coop',
          updatedAt: t,
          lastCareAt: t,
          sleeping: !!s.asleep,
        },
      };
    });
    const basket: Egg[] = Array.from({ length: eggs }, (_, i) => ({
      id: `e0000000000${i}`, speciesId: 1, parents: [], hatchSeed: i, incubating: false, arrivedAt: t,
      origin: { coopId: c.coopId, coopName: c.coopName, how: 'hatched' },
    }));
    return { ok: true, coop: { ...c, pets, eggs: basket, recipes: {} } };
  });
  return env;
}

const partner = (name: string): HTMLButtonElement =>
  within(screen.getByRole('list', { name: 'Partners' })).getByRole('button', { name: new RegExp(`^${name}\\b`) });

describe('CombineScreen', () => {
  it('the partner list explains each refusal', async () => {
    await setup();
    navigate('#/combine/a00000000001');
    render(<App />);
    expect(screen.getByRole('heading', { name: 'Combine Sorrel' })).toBeTruthy();
    expect(screen.getByText('Secret recipes found: 0 of 8')).toBeTruthy();
    expect(screen.getByText('Pick a partner')).toBeTruthy();
    const names = within(screen.getByRole('list', { name: 'Partners' })).getAllByRole('button').map((b) => b.querySelector('strong')!.textContent);
    expect(names).toEqual(['Cinder', 'Bean', 'Dozy', 'Moss']); // Coop first, then the Meadow
    expect(partner('Cinder').disabled).toBe(false);
    expect(partner('Cinder').textContent).toContain('Ready');
    expect(partner('Cinder').textContent).toContain('Phoenix');
    expect(partner('Bean').disabled).toBe(true);
    expect(partner('Bean').textContent).toContain('Bean is still a Baby');
    expect(partner('Dozy').disabled).toBe(true);
    expect(partner('Dozy').textContent).toContain('Dozy is asleep');
    expect(partner('Moss').disabled).toBe(true);
    expect(partner('Moss').textContent).toContain('Moss is resting in the Meadow');
    expect(screen.queryByText(/No one is ready/)).toBeNull();
  });

  it('with no ready partner, says so', async () => {
    await setup();
    await runOp((c) => {
      const { a00000000002: _gone, ...pets } = c.pets;
      return { ok: true, coop: { ...c, pets } };
    });
    navigate('#/combine/a00000000001');
    render(<App />);
    expect(screen.getByText('No one is ready to combine with Sorrel yet.')).toBeTruthy();
  });

  it('combining fox and phoenix shows the secret recipe card', async () => {
    await setup();
    navigate('#/combine/a00000000001');
    render(<App />);
    const play = vi.spyOn(sfx, 'play');
    fireEvent.click(partner('Cinder'));
    expect(screen.getByRole('heading', { name: 'Combine Sorrel and Cinder?' })).toBeTruthy();
    // Back returns to the list, and focus to the partner picked.
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    await waitFor(() => expect(document.activeElement).toBe(partner('Cinder')));
    fireEvent.click(partner('Cinder'));
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Combine' }));
    });
    expect(await screen.findByRole('heading', { name: 'Sorrel and Cinder made an egg!' })).toBeTruthy();
    expect(screen.getByText('Secret recipe found! Something new is inside.')).toBeTruthy();
    expect(screen.getByText("It's warming in the incubator.")).toBeTruthy();
    expect(screen.getByText('Secret recipes found: 1 of 8')).toBeTruthy();
    expect(play).toHaveBeenCalledWith('combine');
    expect(coop.value!.eggs).toHaveLength(1);
    expect(coop.value!.eggs[0]!.speciesId).toBe(13);
    expect(screen.getByRole('link', { name: 'Back to the coop' }).getAttribute('href')).toBe('#/');
    expect(screen.getByRole('link', { name: 'Back to Sorrel' }).getAttribute('href')).toBe('#/pet/a00000000001');
  });

  it('a full basket disables Combine', async () => {
    await setup({ eggs: TUNING.expEggCap });
    navigate('#/combine/a00000000001');
    render(<App />);
    fireEvent.click(partner('Cinder'));
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Combine' }).disabled).toBe(true);
    expect(screen.getByText('The egg basket is full')).toBeTruthy();
  });

  it('a refused combine shows why, with the error sound', async () => {
    await setup();
    navigate('#/combine/a00000000001');
    render(<App />);
    fireEvent.click(partner('Cinder'));
    // Cinder falls asleep before Combine is pressed.
    await act(async () => {
      await runOp((c) => {
        const e = c.pets.a00000000002!;
        return { ok: true, coop: { ...c, pets: { ...c.pets, a00000000002: { ...e, life: { ...e.life, sleeping: true, needs: { ...e.life.needs, energy: 50 } } } } } };
      });
    });
    const play = vi.spyOn(sfx, 'play');
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Combine' }));
    });
    expect((await screen.findByRole('alert')).textContent).toBe('Cinder is asleep');
    expect(play).toHaveBeenCalledWith('error');
    expect(coop.value!.eggs).toHaveLength(0);
  });

  it('a baby cannot start a combine', async () => {
    await setup();
    navigate('#/combine/a00000000003');
    render(<App />);
    expect(screen.getByText('Bean is still a Baby')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Back to Bean' }).getAttribute('href')).toBe('#/pet/a00000000003');
    expect(screen.queryByText('Pick a partner')).toBeNull();
  });

  it('an unknown pet shows Back to the coop', async () => {
    await setup();
    navigate('#/combine/nope');
    render(<App />);
    expect(screen.getByText("That pet isn't here.")).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Back to the coop' }).getAttribute('href')).toBe('#/');
  });
});
