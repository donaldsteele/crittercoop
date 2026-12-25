import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/preact';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { clear } from 'idb-keyval';
import { sfx } from '../../audio/sfx';
import { testEnv } from '../../core/env';
import { DEFAULT_KEEPER } from '../../core/keeper';
import { startExpedition } from '../../core/expeditionOps';
import type { CoopState, PetEntry } from '../../core/types';
import { GARDEN_RIPEN_MS, SEASONS, TUNING, getDish } from '../../data';
import { resetSaveStore, saveStore } from '../../store/db';
import { loadSave } from '../../store/save';
import { KEEPER_START } from '../../world/yard';
import { walkerAt } from '../../world/walker';
import { kitchenExit } from '../kitchenReturn';
import { navigate } from '../router';
import { App } from '../App';
import { CookScreen, GatherScreen } from '../screens/KitchenGames';
import { boot, coop, createCoop, onboarding, resetState, runOp, runTick } from '../state';
import { waitText } from '../worldText';
import { area, fishing, keeper, panel, worldStatus, type WorldPanel } from './worldState';
import { pondDipAt } from '../../core/worldGather';
import { POND_WINDOW_MS } from '../../data';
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
  fishing.value = null;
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
  area.value = 'yard'; // a #/kitchen landing (or a test that left the Yard) must not leak into the next case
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

  // Was "opening the Kitchen screen resets the exit to #/kitchen": there is no Kitchen screen to open now (v0.21.0).
  // The backpack's Pantry sets the exit to #/kitchen, which opens the world at the cooking pot with its panel.
  test('a game left to #/kitchen lands at the cooking pot with its panel', async () => {
    await freshCoop();
    area.value = 'meadow';
    kitchenExit.value = '#/kitchen';
    navigate('#/kitchen/forage');
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(navigate).toHaveBeenCalledWith('#/kitchen');
    await waitFor(() => expect(panel.value).toEqual({ kind: 'pot' }));
    expect(area.value).toBe('yard');
    expect(screen.getByRole('region', { name: 'Cooking pot' })).toBeTruthy();
    expect(location.hash).toBe('#/');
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

// Ported from the retired Kitchen screen's tests (v0.21.0): its pantry is the cooking pot's panel, and its three
// gathering games are the garden bed's, the pond's and the bush's Play buttons.
describe('GatherPanels: ported from the Kitchen screen', () => {
  const pot = () => within(screen.getByRole('region', { name: 'Cooking pot' }));

  test('enables Cook for a dish with every ingredient', async () => {
    await freshCoop((c) => ({ ...c, inventory: { 1: 2, 3: 1 }, treats: {} }));
    showPanel({ kind: 'pot' });
    expect(pot().getByRole<HTMLButtonElement>('button', { name: 'Cook Berry Tart' }).disabled).toBe(false);
  });

  test('disables Cook with the reason when ingredients are missing', async () => {
    await freshCoop((c) => ({ ...c, inventory: { 1: 2, 3: 1 }, treats: {} }));
    showPanel({ kind: 'pot' });
    expect(pot().getByRole<HTMLButtonElement>('button', { name: 'Cook Fish Crisp' }).disabled).toBe(true);
    expect(pot().getByText('Need 2 Sunfish, 1 Sea Kelp')).toBeTruthy();
  });

  test('shows the stash, the gather games and no word "recipe"', async () => {
    await freshCoop((c) => ({ ...c, inventory: { 1: 2, 3: 1 }, treats: {} }));
    showPanel({ kind: 'pot' });
    const stash = pot().getByRole('list', { name: 'Stash' });
    expect(within(stash).getByText('Glowberry 2')).toBeTruthy();
    expect(within(stash).getByText('Sea Kelp 0')).toBeTruthy();
    expect(pot().getByRole('heading', { name: 'Cookbook' })).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/recipe/i);
    // The three gathering games: each at its spot.
    const games: [WorldPanel, string, string][] = [
      [{ kind: 'bed', slot: 0 }, 'Play Berry Patch', '#/kitchen/berry-patch'],
      [{ kind: 'pond' }, 'Play Pond', '#/kitchen/pond'],
      [{ kind: 'forage', slot: 0 }, 'Play Forage', '#/kitchen/forage'],
    ];
    for (const [p, label, hash] of games) {
      cleanup();
      showPanel(p);
      fireEvent.click(screen.getByRole('button', { name: label }));
      expect(navigate).toHaveBeenLastCalledWith(hash);
      expect(document.body.textContent).not.toMatch(/recipe/i);
    }
  });

  test('lists the treats on hand with counts', async () => {
    await freshCoop((c) => ({ ...c, inventory: {}, treats: { 1: 2, 6: 1 } }));
    showPanel({ kind: 'pot' });
    expect(pot().getByText('Berry Tart ×2')).toBeTruthy();
    expect(pot().getByText('Ember Stew ×1')).toBeTruthy();
  });

  test('Cook opens the cook route', async () => {
    await freshCoop((c) => ({ ...c, inventory: { 1: 2, 3: 1 }, treats: {} }));
    showPanel({ kind: 'pot' });
    fireEvent.click(pot().getByRole('button', { name: 'Cook Berry Tart' }));
    await waitFor(() => expect(location.hash).toBe('#/kitchen/cook/1'));
  });

  describe('seasons', () => {
    const DEC = Date.UTC(2026, 11, 23, 12);
    async function openDec(inventory: Record<number, number>): Promise<void> {
      await boot(testEnv(DEC, 3));
      await createCoop('Moon barn');
      onboarding.value = false;
      await runOp((c) => ({ ok: true, coop: { ...c, keeper: DEFAULT_KEEPER, inventory, treats: {} } }));
      showPanel({ kind: 'pot' });
    }

    test('Kitchen shows "In season: Chestnut" in December, lists Chestnut in the Stash, and hides Strawberry until one is held', async () => {
      await openDec({ 1: 2 });
      expect(pot().getByText('In season: Chestnut')).toBeTruthy();
      const stash = pot().getByRole('list', { name: 'Stash' });
      expect(within(stash).getByText('Chestnut 0')).toBeTruthy();
      expect(within(stash).queryByText(/Strawberry/)).toBeNull();
      expect(within(stash).queryByText(/Watermelon/)).toBeNull();
      cleanup();
      resetState();
      await openDec({ 1: 2, 11: 3 });
      expect(within(pot().getByRole('list', { name: 'Stash' })).getByText('Strawberry 3')).toBeTruthy();
    });

    test('the Cookbook lists the seasonal dishes and never says "recipe"', async () => {
      await openDec({});
      const book = within(document.querySelector<HTMLElement>('.kitchen-book')!);
      expect(book.getAllByRole('listitem')).toHaveLength(11);
      for (const s of SEASONS) expect(book.getByText(getDish(s.dish)!.name)).toBeTruthy();
      expect(document.body.textContent!.toLowerCase()).not.toContain('recipe');
    });
  });
});

describe('GatherPanels: fishing at the pond', () => {
  const pond = () => screen.getByRole('region', { name: 'Pond' });
  const press = async (name: string) => {
    await act(async () => {
      fireEvent.click(within(pond()).getByRole('button', { name }));
    });
  };

  test('Cast then Reel in at the dip catches a fish', async () => {
    const env = await freshCoop();
    const before = total(coop.value!.inventory);
    showPanel({ kind: 'pond' });
    await press('Cast');
    const castAt = env.now();
    expect(fishing.value).toEqual({ castAt });
    expect(pond().querySelector('[data-cast]')?.getAttribute('data-cast')).toBe(String(castAt));
    expect(within(pond()).getByText('Waiting for a bite…')).toBeTruthy();
    env.advance(pondDipAt(castAt) - castAt);
    await press('Reel in');
    await waitFor(() => expect(statusLine(pond()).textContent).toMatch(/^You gathered 1 /));
    expect(total(coop.value!.inventory)).toBe(before + 1);
    expect(fishing.value).toBeNull();
    expect(within(pond()).getByRole('button', { name: 'Cast' })).toBeTruthy();
  });

  test('Reel in before the dip says Too soon, and a second press does nothing', async () => {
    const env = await freshCoop();
    const before = { ...coop.value!.inventory };
    showPanel({ kind: 'pond' });
    await press('Cast');
    env.advance(500);
    const reel = within(pond()).getByRole('button', { name: 'Reel in' });
    await act(async () => {
      fireEvent.click(reel);
      fireEvent.click(reel);
    });
    await waitFor(() => expect(statusLine(pond()).textContent).toBe('Too soon. The fish swam off.'));
    expect(fishing.value).toBeNull();
    expect(within(pond()).queryByRole('button', { name: 'Reel in' })).toBeNull();
    expect(within(pond()).getByRole('button', { name: 'Cast' })).toBeTruthy();
    expect(coop.value!.inventory).toEqual(before);
  });

  test('Cast again mid-wait restarts with a new castAt', async () => {
    const env = await freshCoop();
    showPanel({ kind: 'pond' });
    await press('Cast');
    const first = env.now();
    env.advance(1000);
    // Mid-wait the Cast button stays, beside Reel in.
    await press('Cast');
    expect(fishing.value).toEqual({ castAt: first + 1000 });
    expect(pond().querySelector('[data-cast]')?.getAttribute('data-cast')).toBe(String(first + 1000));
    expect(within(pond()).getByText('Waiting for a bite…')).toBeTruthy();
  });

  test('no reel by the end of the window says It got away', async () => {
    const env = await freshCoop();
    const before = { ...coop.value!.inventory };
    vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'cancelAnimationFrame', 'performance', 'setTimeout', 'clearTimeout'] });
    showPanel({ kind: 'pond' });
    await press('Cast');
    const castAt = env.now();
    const dip = pondDipAt(castAt) - castAt;
    env.advance(dip);
    await act(async () => {
      vi.advanceTimersByTime(dip);
    });
    expect(within(pond()).getByText('A bite! Reel in now!')).toBeTruthy();
    env.advance(POND_WINDOW_MS);
    await act(async () => {
      vi.advanceTimersByTime(POND_WINDOW_MS);
    });
    expect(statusLine(pond()).textContent).toBe('It got away.');
    expect(fishing.value).toBeNull();
    expect(within(pond()).getByText('Cast your line and wait for a bite.')).toBeTruthy();
    expect(coop.value!.inventory).toEqual(before);
  });

  test('closing the pond panel stops fishing', async () => {
    await freshCoop();
    showPanel({ kind: 'pond' });
    await press('Cast');
    expect(fishing.value).not.toBeNull();
    await act(async () => {
      fireEvent.click(within(pond()).getByRole('button', { name: 'Close' }));
    });
    expect(panel.value).toBeNull();
    expect(fishing.value).toBeNull();
  });

  test('the waiting and bite lines are in an always-rendered assertive region, the bite plays a cue, and no flicker on a new cast', async () => {
    const env = await freshCoop();
    const cue = vi.spyOn(sfx, 'play');
    vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'cancelAnimationFrame', 'performance', 'setTimeout', 'clearTimeout'] });
    showPanel({ kind: 'pond' });
    const live = () => pond().querySelector('[aria-live="assertive"]')!;
    expect(live()).toBeTruthy(); // there before the first cast
    await press('Cast');
    expect(live().textContent).toBe('Waiting for a bite…');
    const dip = pondDipAt(env.now()) - env.now();
    env.advance(dip);
    cue.mockClear();
    await act(async () => {
      vi.advanceTimersByTime(dip);
    });
    expect(live().textContent).toBe('A bite! Reel in now!');
    expect(cue).toHaveBeenCalledWith('tap');
    // Casting again mid-bite: the very next render already says waiting (no frame of the old bite).
    const seen: string[] = [];
    const watch = new MutationObserver(() => seen.push(live().textContent ?? ''));
    watch.observe(pond(), { childList: true, characterData: true, subtree: true });
    env.advance(10);
    await press('Cast');
    await Promise.resolve();
    watch.disconnect();
    expect(seen).not.toContain('A bite! Reel in now!');
    expect(live().textContent).toBe('Waiting for a bite…');
  });

  test('after Reel in, focus lands on the Cast button, whatever the outcome', async () => {
    const env = await freshCoop();
    showPanel({ kind: 'pond' });
    for (const wait of [500, pondDipAt(0) + 1]) {
      await press('Cast');
      const castAt = env.now();
      env.advance(wait === 500 ? 500 : pondDipAt(castAt) - castAt);
      const reel = within(pond()).getByRole('button', { name: 'Reel in' });
      reel.focus();
      await press('Reel in');
      await waitFor(() => expect(statusLine(pond()).textContent).not.toBe(''));
      expect(document.activeElement).toBe(within(pond()).getByRole('button', { name: 'Cast' }));
    }
  });

  test('each spot game button sits in its own full-width row below the spot action', async () => {
    await freshCoop();
    for (const [p, name] of [
      [{ kind: 'bed', slot: 0 }, 'Play Berry Patch'], [{ kind: 'forage', slot: 0 }, 'Play Forage'], [{ kind: 'pond' }, 'Play Pond'],
    ] as const) {
      showPanel(p);
      const btn = screen.getByRole('button', { name });
      const row = btn.parentElement!;
      expect(row.className).toBe('spot-play');
      expect(row.children).toHaveLength(1);
      expect(row.previousElementSibling?.className).toMatch(/actions|aria-live|status/);
      cleanup();
    }
  });
});
