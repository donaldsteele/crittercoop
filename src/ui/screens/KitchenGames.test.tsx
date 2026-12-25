import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/preact';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clear } from 'idb-keyval';
import { testEnv } from '../../core/env';
import { resetSaveStore, saveStore } from '../../store/db';
import { App } from '../App';
import { kitchenExit } from '../kitchenReturn';
import { navigate } from '../router';
import { boot, coop, createCoop, onboarding, resetState, runOp } from '../state';
import { area, panel } from '../world/worldState';

const T0 = Date.UTC(2026, 2, 14);

beforeEach(async () => {
  vi.restoreAllMocks();
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
  resetState();
  resetSaveStore();
  await clear(saveStore());
  location.hash = '';
  area.value = 'yard';
  panel.value = null;
  kitchenExit.value = '#/kitchen';
});
afterEach(() => {
  cleanup();
  resetState();
  area.value = 'yard';
  panel.value = null;
});

async function openKitchen(inventory: Record<number, number>, treats: Record<number, number> = {}, hash = '#/kitchen') {
  await boot(testEnv(T0, 3));
  await createCoop('Moon barn');
  onboarding.value = false;
  await runOp((c) => ({ ok: true, coop: { ...c, inventory, treats } }));
  navigate(hash);
  render(<App />);
}

// The Kitchen screen's own cases moved to the cooking pot (GatherPanels.test.tsx) and the backpack's Pantry
// (WorldScreen.test.tsx) in v0.21.0; the scored games' cases stay here.
describe('KitchenGames', () => {
  it('a cook route for a dish that is no longer cookable shows what is missing and Back', async () => {
    await openKitchen({ 1: 1 }, {}, '#/kitchen/cook/1');
    expect(screen.getByText('Need 1 Glowberry, 1 Honeycomb')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Start' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    // Back to '#/kitchen': the world, at the cooking pot with its panel open; the address then settles on '#/'.
    await waitFor(() => expect(panel.value).toEqual({ kind: 'pot' }));
    expect(location.hash).toBe('#/');
    expect(screen.getByRole('region', { name: 'Cooking pot' })).toBeTruthy();
    expect(coop.value!.inventory[1]).toBe(1);
  });

  it('a gather route opens the shell on its Ready card', async () => {
    await openKitchen({}, {}, '#/kitchen/pond');
    expect(screen.getByRole('heading', { name: 'Pond' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Start' })).toBeTruthy();
  });
});
