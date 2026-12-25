import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/preact';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { clear } from 'idb-keyval';
import { testEnv } from '../../core/env';
import { DEFAULT_KEEPER } from '../../core/keeper';
import { startExpedition } from '../../core/expeditionOps';
import type { CoopState, PetEntry } from '../../core/types';
import { GARDEN_RIPEN_MS, TUNING } from '../../data';
import { resetSaveStore, saveStore } from '../../store/db';
import { loadSave } from '../../store/save';
import { KEEPER_START } from '../../world/yard';
import { walkerAt } from '../../world/walker';
import { kitchenExit } from '../kitchenReturn';
import { navigate } from '../router';
import { CookScreen, GatherScreen, KitchenScreen } from '../screens/KitchenScreen';
import { boot, coop, createCoop, onboarding, resetState, runOp, runTick } from '../state';
import { waitText } from '../worldText';
import { keeper, panel, worldStatus, type WorldPanel } from './worldState';
import { WorldScreen } from './WorldScreen';

vi.mock('../router', async (orig) => {
  const m = await orig<typeof import('../router')>();
  return { ...m, navigate: vi.fn(m.navigate) };
});

const T0 = Date.UTC(2026, 2, 14);

function stubCtx(canvas: HTMLCanvasElement): CanvasRenderingContext2D {
  const target: Record<string | symbol, unknown> = { canvas };
  return new Proxy(target, {
    get: (t, k) => (k in t ? t[k] : () => undefined),
    set: (t, k, v) => {
      t[k] = v;
      return true;
    },
  }) as unknown as CanvasRenderingContext2D;
}

beforeEach(async () => {
  vi.mocked(navigate).mockClear();
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (this: HTMLCanvasElement) {
    return stubCtx(this);
  } as never);
  vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'cancelAnimationFrame', 'performance'] });
  keeper.value = walkerAt(KEEPER_START);
  panel.value = null;
  worldStatus.value = '';
  kitchenExit.value = '#/kitchen';
  resetState();
  resetSaveStore();
  await clear(saveStore());
  location.hash = '';
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  resetState();
});

async function freshCoop(edit: (c: CoopState) => CoopState = (c) => c) {
  const env = testEnv(T0, 3);
  await boot(env);
  await createCoop('Moon barn');
  onboarding.value = false;
  await runOp((c) => ({ ok: true, coop: edit({ ...c, keeper: DEFAULT_KEEPER }) }));
  return env;
}

/** The world, re-rendered as the coop changes. */
function Live() {
  return <WorldScreen c={coop.value!} backpack={false} />;
}

const showPanel = (p: WorldPanel) => {
  panel.value = p;
  render(<Live />);
};

const stored = async (): Promise<CoopState> => {
  const r = await loadSave();
  if (r.status !== 'ok') throw new Error(r.status);
  return r.save.coop;
};

const statusLine = (region: HTMLElement): HTMLElement => region.querySelector<HTMLElement>('[role="status"]')!;
const total = (inv: Record<number, number>): number => Object.values(inv).reduce((a, b) => a + b, 0);

describe('GatherPanels', () => {
  test('an empty bed plants, then waters, then shows the wait', async () => {
    const env = await freshCoop();
    showPanel({ kind: 'bed', slot: 0 });
    const bed = within(screen.getByRole('region', { name: 'Garden bed' }));
    expect(bed.getByText('This bed is empty.')).toBeTruthy();
    expect(bed.getByRole('button', { name: 'Play Berry Patch' })).toBeTruthy();
    await act(async () => {
      fireEvent.click(bed.getByRole('button', { name: 'Plant berries' }));
    });
    await waitFor(async () => expect((await stored()).garden?.[0]?.planted).toBe(env.now()));
    expect(bed.getByText('Seeds are in. They need water.')).toBeTruthy();
    env.advance(1000);
    await act(async () => {
      fireEvent.click(bed.getByRole('button', { name: 'Water' }));
    });
    await waitFor(async () => expect((await stored()).garden?.[0]?.watered).toBe(env.now()));
    expect(bed.getByText('Growing. Ripe in 1 h 0 min.')).toBeTruthy();
    expect(bed.queryByRole('button', { name: 'Pick' })).toBeNull();
  });

  test('a ripe bed picks and says what was found', async () => {
    await freshCoop((c) => ({ ...c, garden: { 0: { planted: T0 - GARDEN_RIPEN_MS - 10, watered: T0 - GARDEN_RIPEN_MS - 5 } } }));
    const before = total(coop.value!.inventory);
    showPanel({ kind: 'bed', slot: 0 });
    const region = screen.getByRole('region', { name: 'Garden bed' });
    expect(within(region).getByText('Ripe berries!')).toBeTruthy();
    await act(async () => {
      fireEvent.click(within(region).getByRole('button', { name: 'Pick' }));
    });
    await waitFor(() => expect(statusLine(region).textContent).toMatch(/^You gathered /));
    expect(total(coop.value!.inventory)).toBe(before + 3);
    expect(within(region).getByText('This bed is empty.')).toBeTruthy();
  });

  test('a bare bush shows when it grows back', async () => {
    const env = await freshCoop();
    const before = total(coop.value!.inventory);
    showPanel({ kind: 'forage', slot: 2 });
    const region = screen.getByRole('region', { name: 'Bush' });
    expect(within(region).getByText('Something might be hiding in here.')).toBeTruthy();
    expect(within(region).getByRole('button', { name: 'Play Forage' })).toBeTruthy();
    await act(async () => {
      fireEvent.click(within(region).getByRole('button', { name: 'Search' }));
    });
    await waitFor(() => expect(statusLine(region).textContent).toMatch(/^You gathered /));
    expect(total(coop.value!.inventory)).toBe(before + 2);
    expect(coop.value!.forage?.[2]).toBe(env.now());
    expect(within(region).getByText('Nothing left. It grows back in 1 h 30 min.')).toBeTruthy();
    expect(within(region).queryByRole('button', { name: 'Search' })).toBeNull();
  });

  test('the pond panel says to cast and plays Pond', async () => {
    await freshCoop();
    showPanel({ kind: 'pond' });
    const region = within(screen.getByRole('region', { name: 'Pond' }));
    expect(region.getByText('Cast your line and wait for a bite.')).toBeTruthy();
    fireEvent.click(region.getByRole('button', { name: 'Play Pond' }));
    expect(kitchenExit.peek()).toBe('#/');
    expect(navigate).toHaveBeenLastCalledWith('#/kitchen/pond');
    expect(panel.value).toEqual({ kind: 'pond' });
  });

  test('the pot lists the Cookbook, and Cook exits back to the world', async () => {
    await freshCoop((c) => ({ ...c, inventory: { 1: 2, 3: 1 } }));
    showPanel({ kind: 'pot' });
    const region = within(screen.getByRole('region', { name: 'Cooking pot' }));
    expect(region.getByRole('heading', { name: 'Stash' })).toBeTruthy();
    expect(region.getByRole('heading', { name: 'Cookbook' })).toBeTruthy();
    expect(region.getByRole('heading', { name: 'Treats on hand' })).toBeTruthy();
    fireEvent.click(region.getByRole('button', { name: 'Cook Berry Tart' }));
    expect(kitchenExit.peek()).toBe('#/');
    expect(location.hash).toBe('#/kitchen/cook/1');
  });

  test('Play Berry Patch from the bed returns to the yard with the bed panel open', async () => {
    await freshCoop();
    showPanel({ kind: 'bed', slot: 0 });
    fireEvent.click(screen.getByRole('button', { name: 'Play Berry Patch' }));
    expect(kitchenExit.peek()).toBe('#/');
    expect(navigate).toHaveBeenLastCalledWith('#/kitchen/berry-patch');
    cleanup();
    render(<GatherScreen game="berry-patch" />);
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(navigate).toHaveBeenLastCalledWith('#/');
    expect(panel.value).toEqual({ kind: 'bed', slot: 0 });
  });

  test('a Cook from the pot that can no longer be cooked: its Back returns to the yard too', async () => {
    await freshCoop();
    panel.value = { kind: 'pot' };
    kitchenExit.value = '#/';
    render(<CookScreen c={coop.value!} dishId={1} />);
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(navigate).toHaveBeenLastCalledWith('#/');
    expect(panel.value).toEqual({ kind: 'pot' });
  });

  test('opening the Kitchen screen resets the exit to #/kitchen', async () => {
    await freshCoop();
    kitchenExit.value = '#/';
    render(<KitchenScreen c={coop.value!} />);
    expect(kitchenExit.peek()).toBe('#/kitchen');
    cleanup();
    render(<GatherScreen game="forage" />);
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(navigate).toHaveBeenLastCalledWith('#/kitchen');
  });

  test('the toy box lists awake home pets only and opens #/play/<id>', async () => {
    const env = await freshCoop();
    showPanel({ kind: 'toybox' });
    expect(within(screen.getByRole('region', { name: 'Toy box' })).getByText('No pets in the coop right now. Bring some back from the Meadow.')).toBeTruthy();
    cleanup();

    env.advance(TUNING.hatchMs);
    await runTick();
    const ids = ['1', '2', '3'].map((n) => `${'0'.repeat(15)}${n}`);
    await runOp((c) => {
      const [id, entry] = Object.entries(c.pets)[0]!;
      const pets: Record<string, PetEntry> = { [id]: entry };
      ['Bean', 'Fern', 'Moss'].forEach((name, i) => {
        const e: PetEntry = { ...entry, pet: { ...entry.pet, id: ids[i]!, name, seed: entry.pet.seed + i + 1 } };
        pets[ids[i]!] = name === 'Fern' ? { ...e, life: { ...e.life, sleeping: true } } : e;
      });
      return { ok: true, coop: { ...c, pets } };
    });
    await runOp((c, e) => startExpedition(c, ids[2]!, 1, e));
    const starter = Object.values(coop.value!.pets)[0]!.pet;
    showPanel({ kind: 'toybox' });
    const box = within(screen.getByRole('region', { name: 'Toy box' }));
    expect(box.getByText('Who wants to play?')).toBeTruthy();
    expect(box.getAllByRole('button').filter((b) => b.classList.contains('pet-chip')).map((b) => b.textContent)).toEqual([starter.name, 'Bean']);
    fireEvent.click(box.getByRole('button', { name: 'Bean' }));
    expect(navigate).toHaveBeenLastCalledWith(`#/play/${ids[0]}`);
  });

  test('the toy box says everyone is napping when every home pet is asleep', async () => {
    const env = await freshCoop();
    env.advance(TUNING.hatchMs);
    await runTick();
    await runOp((c) => ({
      ok: true,
      coop: { ...c, pets: Object.fromEntries(Object.entries(c.pets).map(([id, e]) => [id, { ...e, life: { ...e.life, sleeping: true } }])) },
    }));
    showPanel({ kind: 'toybox' });
    const box = within(screen.getByRole('region', { name: 'Toy box' }));
    expect(box.getByText('Everyone is napping right now.')).toBeTruthy();
    expect(box.queryByText('No pets in the coop right now. Bring some back from the Meadow.')).toBeNull();
    expect(box.queryByText('Who wants to play?')).toBeNull();
  });

  test('waitText: 3_600_000 → "1 h 0 min", 5_400_000 → "1 h 30 min", 120_000 → "2 min", 30_000 → "under a minute", −5 → "under a minute"', () => {
    expect(waitText(3_600_000)).toBe('1 h 0 min');
    expect(waitText(5_400_000)).toBe('1 h 30 min');
    expect(waitText(120_000)).toBe('2 min');
    expect(waitText(30_000)).toBe('under a minute');
    expect(waitText(-5)).toBe('under a minute');
    expect(waitText(NaN)).toBe('under a minute');
  });
});
