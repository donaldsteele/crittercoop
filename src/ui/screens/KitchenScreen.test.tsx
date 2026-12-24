import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/preact';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clear } from 'idb-keyval';
import { testEnv } from '../../core/env';
import { SEASONS, getDish } from '../../data';
import { resetSaveStore, saveStore } from '../../store/db';
import { App } from '../App';
import { navigate } from '../router';
import { boot, coop, createCoop, onboarding, resetState, runOp } from '../state';

const T0 = Date.UTC(2026, 2, 14);

beforeEach(async () => {
  vi.restoreAllMocks();
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
  resetState();
  resetSaveStore();
  await clear(saveStore());
  location.hash = '';
});
afterEach(() => {
  cleanup();
  resetState();
});

async function openKitchen(inventory: Record<number, number>, treats: Record<number, number> = {}, hash = '#/kitchen') {
  await boot(testEnv(T0, 3));
  await createCoop('Moon barn');
  onboarding.value = false;
  await runOp((c) => ({ ok: true, coop: { ...c, inventory, treats } }));
  navigate(hash);
  render(<App />);
}

describe('KitchenScreen', () => {
  it('enables Cook for a dish with every ingredient', async () => {
    await openKitchen({ 1: 2, 3: 1 });
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Cook Berry Tart' }).disabled).toBe(false);
  });

  it('disables Cook with the reason when ingredients are missing', async () => {
    await openKitchen({ 1: 2, 3: 1 });
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Cook Fish Crisp' }).disabled).toBe(true);
    expect(screen.getByText('Need 2 Sunfish, 1 Sea Kelp')).toBeTruthy();
  });

  it('shows the stash, the gather games and no word "recipe"', async () => {
    await openKitchen({ 1: 2, 3: 1 });
    const stash = screen.getByRole('list', { name: 'Stash' });
    expect(within(stash).getByText('Glowberry 2')).toBeTruthy();
    expect(within(stash).getByText('Sea Kelp 0')).toBeTruthy();
    for (const n of ['Berry Patch', 'Pond', 'Forage']) expect(screen.getByRole('link', { name: n })).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Cookbook' })).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/recipe/i);
  });

  it('lists the treats on hand with counts', async () => {
    await openKitchen({}, { 1: 2, 6: 1 });
    expect(screen.getByText('Berry Tart ×2')).toBeTruthy();
    expect(screen.getByText('Ember Stew ×1')).toBeTruthy();
  });

  it('Cook opens the cook route', async () => {
    await openKitchen({ 1: 2, 3: 1 });
    fireEvent.click(screen.getByRole('button', { name: 'Cook Berry Tart' }));
    await waitFor(() => expect(location.hash).toBe('#/kitchen/cook/1'));
  });

  it('a cook route for a dish that is no longer cookable shows what is missing and Back', async () => {
    await openKitchen({ 1: 1 }, {}, '#/kitchen/cook/1');
    expect(screen.getByText('Need 1 Glowberry, 1 Honeycomb')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Start' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    await waitFor(() => expect(location.hash).toBe('#/kitchen'));
    expect(coop.value!.inventory[1]).toBe(1);
  });

  it('a gather route opens the shell on its Ready card', async () => {
    await openKitchen({}, {}, '#/kitchen/pond');
    expect(screen.getByRole('heading', { name: 'Pond' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Start' })).toBeTruthy();
  });

  it('shows Kitchen bests rounded down with their medals, and none where there is no best', async () => {
    await openKitchen({});
    expect(screen.queryByText(/Best \d/)).toBeNull();
    expect(screen.queryByRole('img', { name: /medal$/ })).toBeNull();
    expect(screen.getByText('Medals 0 of 4')).toBeTruthy();
    cleanup();
    await runOp((c) => ({ ok: true, coop: { ...c, kitchenBest: { pond: 999.7 } } }));
    render(<App />);
    const list = within(within(screen.getByRole('heading', { name: 'Best scores' }).closest('section')!).getByRole('list'));
    expect(list.getByText(/Best 999$/)).toBeTruthy();
    expect(list.getByRole('img', { name: 'Gold medal' })).toBeTruthy();
    expect(screen.getByText('Medals 1 of 4')).toBeTruthy();
  });
});

describe('KitchenScreen seasons', () => {
  const DEC = Date.UTC(2026, 11, 23, 12);
  async function openDec(inventory: Record<number, number>): Promise<void> {
    await boot(testEnv(DEC, 3));
    await createCoop('Moon barn');
    onboarding.value = false;
    await runOp((c) => ({ ok: true, coop: { ...c, inventory, treats: {} } }));
    navigate('#/kitchen');
    render(<App />);
  }

  it('Kitchen shows "In season: Chestnut" in December, lists Chestnut in the Stash, and hides Strawberry until one is held', async () => {
    await openDec({ 1: 2 });
    expect(screen.getByText('In season: Chestnut')).toBeTruthy();
    const stash = screen.getByRole('list', { name: 'Stash' });
    expect(within(stash).getByText('Chestnut 0')).toBeTruthy();
    expect(within(stash).queryByText(/Strawberry/)).toBeNull();
    expect(within(stash).queryByText(/Watermelon/)).toBeNull();
    cleanup();
    await openDec({ 1: 2, 11: 3 });
    expect(within(screen.getByRole('list', { name: 'Stash' })).getByText('Strawberry 3')).toBeTruthy();
  });

  it('the Cookbook lists the seasonal dishes and never says "recipe"', async () => {
    await openDec({});
    const book = within(document.querySelector<HTMLElement>('.kitchen-book')!);
    expect(book.getAllByRole('listitem')).toHaveLength(11);
    for (const s of SEASONS) expect(book.getByText(getDish(s.dish)!.name)).toBeTruthy();
    expect(document.body.textContent!.toLowerCase()).not.toContain('recipe');
  });
});
