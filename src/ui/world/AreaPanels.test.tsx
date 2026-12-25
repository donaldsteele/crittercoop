import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/preact';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { clear } from 'idb-keyval';
import { testEnv } from '../../core/env';
import { DEFAULT_KEEPER } from '../../core/keeper';
import { startExpedition } from '../../core/expeditionOps';
import { treeReadyAt } from '../../core/worldGather';
import type { CoopState, PetEntry } from '../../core/types';
import { TREE_REGROW_MS, TUNING, getSpecies } from '../../data';
import { drawPet } from '../../render/petRenderer';
import { drawThing } from '../../render/worldArt';
import { resetSaveStore, saveStore } from '../../store/db';
import { loadSave } from '../../store/save';
import { walkerAt } from '../../world/walker';
import { KEEPER_START } from '../../world/yard';
import { foundText } from '../kitchenText';
import { newsItems } from '../newsItems';
import { navigate } from '../router';
import { boot, coop, createCoop, onboarding, resetState, runOp, runTick } from '../state';
import { waitText } from '../worldText';
import { area, fetching, goToArea, keeper, panel, worldStatus, type WorldPanel } from './worldState';
import { WorldScreen } from './WorldScreen';

vi.mock('../router', async (orig) => {
  const m = await orig<typeof import('../router')>();
  return { ...m, navigate: vi.fn(m.navigate) };
});
vi.mock('../../render/petRenderer', async (orig) => {
  const m = await orig<typeof import('../../render/petRenderer')>();
  return { ...m, drawPet: vi.fn(m.drawPet) };
});
vi.mock('../../render/worldArt', async (orig) => {
  const m = await orig<typeof import('../../render/worldArt')>();
  return { ...m, drawThing: vi.fn(m.drawThing) };
});

const T0 = Date.UTC(2026, 2, 14);
/** Wednesday 2026-12-23 12:00 UTC: week 2973, the Snuggle Festival, in every time zone. */
const WED = Date.UTC(2026, 11, 23, 12);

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
  vi.mocked(drawPet).mockClear();
  vi.mocked(drawThing).mockClear();
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (this: HTMLCanvasElement) {
    return stubCtx(this);
  } as never);
  vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'cancelAnimationFrame', 'performance'] });
  keeper.value = walkerAt(KEEPER_START);
  area.value = 'yard';
  panel.value = null;
  fetching.value = null;
  worldStatus.value = '';
  resetState();
  resetSaveStore();
  await clear(saveStore());
  location.hash = '';
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  area.value = 'yard';
  fetching.value = null;
  resetState();
});

const id = (i: number) => `${'0'.repeat(15)}${i}`;

/** A coop with a keeper, the hatched starter and a copy of it per extra name (ids 000…1, 000…2, …). */
async function withPets(extra: string[] = [], edit: (e: PetEntry, i: number) => PetEntry = (e) => e, start = T0) {
  const env = testEnv(start, 3);
  await boot(env);
  await createCoop('Moon barn');
  onboarding.value = false;
  env.advance(TUNING.hatchMs);
  await runTick();
  await runOp((c) => {
    const [first, entry] = Object.entries(c.pets)[0]!;
    const pets: Record<string, PetEntry> = { [first]: edit(entry, 0) };
    extra.forEach((name, i) => {
      const copyId = id(i + 1);
      pets[copyId] = edit({ ...entry, pet: { ...entry.pet, id: copyId, name, seed: entry.pet.seed + i + 1 } }, i + 1);
    });
    return { ok: true, coop: { ...c, keeper: DEFAULT_KEEPER, pets } };
  });
  return env;
}

const toMeadow = (on: number[]) => (e: PetEntry, i: number): PetEntry =>
  (on.includes(i) ? { ...e, life: { ...e.life, place: 'meadow', sleeping: false } } : e);

/** The world, re-rendered as the coop changes. */
function Live() {
  return <WorldScreen c={coop.value!} backpack={false} />;
}

const frames = async (ms: number): Promise<void> => {
  await act(async () => {
    vi.advanceTimersByTime(ms);
  });
};

const showPanel = async (where: 'yard' | 'meadow' | 'orchard', p: WorldPanel) => {
  act(() => goToArea(where));
  panel.value = p;
  render(<Live />);
  await frames(50);
};

const stored = async (): Promise<CoopState> => {
  const r = await loadSave();
  if (r.status !== 'ok') throw new Error(r.status);
  return r.save.coop;
};

const statusLine = (region: HTMLElement): HTMLElement => region.querySelector<HTMLElement>('[role="status"]')!;
const drawnIds = async (): Promise<Set<string>> => {
  vi.mocked(drawPet).mockClear();
  await frames(100);
  return new Set(vi.mocked(drawPet).mock.calls.map((a) => (a[1] as PetEntry).pet.id));
};

describe('AreaPanels: a Meadow pet', () => {
  test("a meadow pet's Pat counts today's visit, and the button then says done today", async () => {
    await withPets(['Bean'], toMeadow([1]));
    const bean = coop.value!.pets[id(1)]!;
    await showPanel('meadow', { kind: 'meadow-pet', id: id(1) });
    const el = screen.getByRole('region', { name: 'Bean' });
    const region = within(el);
    expect(region.getByText(getSpecies(bean.pet.genes.speciesId)!.name)).toBeTruthy();
    expect(region.getAllByRole('button').map((b) => b.textContent).filter((n) => n !== 'Close')).toEqual(
      ['Pat', 'Brush', 'Toss a ball', 'Bring to Coop'],
    );
    await act(async () => {
      fireEvent.click(region.getByRole('button', { name: 'Pat' }));
    });
    await waitFor(() => expect(coop.value!.pets[id(1)]!.life.bond?.visits).toBe(1));
    await waitFor(() => expect(region.getByRole<HTMLButtonElement>('button', { name: 'Pat · done today' }).disabled).toBe(true));
    await waitFor(() => expect(statusLine(el).textContent).toBe('Bean leans into the pat.'));
    await waitFor(() => expect(document.activeElement).toBe(statusLine(el)));
    expect(region.getByRole<HTMLButtonElement>('button', { name: 'Brush' }).disabled).toBe(false);
    await act(async () => {
      fireEvent.click(region.getByRole('button', { name: 'Brush' }));
    });
    await waitFor(() => expect(statusLine(el).textContent).toBe('Bean shines like new.'));
    expect(region.getByRole<HTMLButtonElement>('button', { name: 'Brush · done today' }).disabled).toBe(true);
    // Brought home behind the panel's back (another tab, a restore): the panel closes as the pet left the Meadow.
    await act(async () => {
      await runOp((c) => ({ ok: true, coop: { ...c, pets: { ...c.pets, [id(1)]: { ...c.pets[id(1)]!, life: { ...c.pets[id(1)]!.life, place: 'coop' } } } } }));
    });
    // The panel closes as the pet left the Meadow (Review Focus 2).
    await frames(50);
    expect(panel.value).toBeNull();
  });

  test('Toss a ball in the meadow is the meadow ball visit and starts a fetch', async () => {
    const env = await withPets(['Bean'], toMeadow([1]));
    const balls = coop.value!.tally?.ball ?? 0;
    await showPanel('meadow', { kind: 'meadow-pet', id: id(1) });
    const el = screen.getByRole('region', { name: 'Bean' });
    await act(async () => {
      fireEvent.click(within(el).getByRole('button', { name: 'Toss a ball' }));
    });
    await waitFor(() => expect(coop.value!.tally?.ball).toBe(balls + 1));
    expect(coop.value!.pets[id(1)]!.life.bond?.visits).toBe(4);
    await waitFor(() => expect(statusLine(el).textContent).toBe('Bean chases the ball.'));
    await waitFor(() => expect(fetching.value?.petId).toBe(id(1)));
    expect(fetching.value?.startAt).toBe(env.now());
    expect(within(el).getByRole<HTMLButtonElement>('button', { name: 'Toss a ball · done today' }).disabled).toBe(true);
    // The fetch is drawn in the Meadow until it ends.
    await frames(50);
    expect(fetching.value).not.toBeNull();
    cleanup();
    fetching.value = null;

    // Slower games: the visit counts, with no fetch.
    await withPets(['Fern'], toMeadow([1]));
    await runOp((c) => ({ ok: true, coop: { ...c, settings: { ...c.settings, comfort: { ...c.settings.comfort, slow: true } } } }));
    await showPanel('meadow', { kind: 'meadow-pet', id: id(1) });
    await act(async () => {
      fireEvent.click(within(screen.getByRole('region', { name: 'Fern' })).getByRole('button', { name: 'Toss a ball' }));
    });
    await waitFor(() => expect(coop.value!.pets[id(1)]!.life.bond?.visits).toBe(4));
    expect(fetching.value).toBeNull();
  });

  test('Bring to Coop moves the pet home and closes the panel; disabled when the coop is full', async () => {
    await withPets(['Bean'], toMeadow([1]));
    await showPanel('meadow', { kind: 'meadow-pet', id: id(1) });
    expect(await drawnIds()).toContain(id(1));
    await act(async () => {
      fireEvent.click(within(screen.getByRole('region', { name: 'Bean' })).getByRole('button', { name: 'Bring to Coop' }));
    });
    await waitFor(() => expect(coop.value!.pets[id(1)]!.life.place).toBe('coop'));
    expect(panel.value).toBeNull();
    expect(screen.queryByRole('region', { name: 'Bean' })).toBeNull();
    // Gone from the Meadow on the next frame, and drawn in the Yard.
    expect(await drawnIds()).not.toContain(id(1));
    act(() => goToArea('yard'));
    expect(await drawnIds()).toContain(id(1));
    cleanup();

    // A full coop: Bring to Coop is off, with the full line.
    await withPets(['A', 'B', 'C', 'Bean'], toMeadow([4]));
    await showPanel('meadow', { kind: 'meadow-pet', id: id(4) });
    const region = within(screen.getByRole('region', { name: 'Bean' }));
    expect(region.getByRole<HTMLButtonElement>('button', { name: 'Bring to Coop' }).disabled).toBe(true);
    expect(region.getByText(`Your coop is full (${TUNING.coopSlots}/${TUNING.coopSlots})`)).toBeTruthy();
  });
});

describe('AreaPanels: an Orchard trip pet', () => {
  async function onTrip() {
    const env = await withPets(['Bean']);
    await runOp((c, e) => startExpedition(c, id(1), 1, e));
    await runOp((c) => {
      const bean = c.pets[id(1)]!;
      return { ok: true, coop: { ...c, pets: { ...c.pets, [id(1)]: { ...bean, life: { ...bean.life, away: { ...bean.life.away!, placeId: 5 } } } } } };
    });
    return { env, away: coop.value!.pets[id(1)]!.life.away! };
  }

  test('a trip pet shows its trip and no care; a waiting choice shows the needs-you link', async () => {
    const { env, away } = await onTrip();
    await showPanel('orchard', { kind: 'trip-pet', id: id(1) });
    const el = screen.getByRole('region', { name: 'Bean' });
    const region = within(el);
    expect(region.getByText('Bean is exploring Old Orchard.')).toBeTruthy();
    expect(region.getByTestId('away-countdown').textContent).toMatch(/^Back in /);
    expect(region.getAllByRole('button').map((b) => b.textContent).filter((n) => n !== 'Close')).toEqual(['More']);
    expect(region.queryByRole('link', { name: 'Bean needs you!' })).toBeNull();
    const alerts = () => vi.mocked(drawThing).mock.calls.filter((a) => a[1] === 'alert').length;
    vi.mocked(drawThing).mockClear();
    await frames(100);
    expect(alerts()).toBe(0);
    fireEvent.click(region.getByRole('button', { name: 'More' }));
    expect(navigate).toHaveBeenCalledWith(`#/pet/${id(1)}`);

    await act(async () => {
      env.advance(away.startedAt + away.encounters![0]!.at - env.now() + 1000);
      await runTick();
    });
    await frames(50);
    // AwayPanel's clock ticks each second (a real timer).
    const link = await waitFor(() => within(screen.getByRole('region', { name: 'Bean' })).getByRole('link', { name: 'Bean needs you!' }), { timeout: 2500 });
    const news = newsItems(coop.value!, env.now()).find((n) => n.key === 'needy')!;
    expect(news.text).toBe('Bean needs you!');
    expect(news.open).toEqual({ kind: 'link', href: link.getAttribute('href') });
    // A "!" over the waiting pet.
    vi.mocked(drawThing).mockClear();
    await frames(100);
    expect(alerts()).toBeGreaterThan(0);
  });

  test('a trip pet back home while its panel is open closes it', async () => {
    const { env, away } = await onTrip();
    await showPanel('orchard', { kind: 'trip-pet', id: id(1) });
    expect(screen.getByRole('region', { name: 'Bean' })).toBeTruthy();
    expect(await drawnIds()).toContain(id(1));
    await act(async () => {
      env.advance(away.endsAt - env.now());
      await runTick();
    });
    await frames(50);
    expect(panel.value).toBeNull();
    expect(screen.queryByRole('region', { name: 'Bean' })).toBeNull();
    expect(await drawnIds()).not.toContain(id(1));
  });
});

describe('AreaPanels: trees, the stall and Meadow bushes', () => {
  test('a tree shakes once, then is bare with its wait', async () => {
    const env = await withPets();
    const before = { ...coop.value!.inventory };
    await showPanel('orchard', { kind: 'tree', slot: 2 });
    const el = screen.getByRole('region', { name: 'Fruit tree' });
    const region = within(el);
    expect(region.getByText('Ripe fruit hangs from the branches.')).toBeTruthy();
    await act(async () => {
      fireEvent.click(region.getByRole('button', { name: 'Shake' }));
    });
    await waitFor(async () => expect((await stored()).orchard?.[2]).toBe(env.now()));
    const found: Record<number, number> = {};
    for (const [k, n] of Object.entries(coop.value!.inventory)) {
      const d = n - (before[Number(k)] ?? 0);
      if (d > 0) found[Number(k)] = d;
    }
    expect(Object.values(found).reduce((a, b) => a + b, 0)).toBe(2);
    expect(statusLine(el).textContent).toBe(foundText(found));
    expect(region.getByText(`Nothing left. It grows back in ${waitText(TREE_REGROW_MS)}.`)).toBeTruthy();
    expect(region.queryByRole('button', { name: 'Shake' })).toBeNull();
    expect(treeReadyAt(coop.value!, 2)).toBe(env.now() + TREE_REGROW_MS);
  });

  test("the stall shows this week's festival steps", async () => {
    await withPets([], (e) => e, WED);
    await showPanel('meadow', { kind: 'stall' });
    const el = screen.getByRole('region', { name: 'Snuggle Festival' });
    expect(within(el).getByText(/^This week's festival · Ends in \d days?$/)).toBeTruthy();
    const rows = within(el.querySelector<HTMLElement>('ul.festival-steps')!).getAllByRole('listitem');
    expect(rows).toHaveLength(3);
    for (const r of rows) expect(r.querySelector('.goal-state')!.textContent).toMatch(/^0 \/ \d+$/);
    expect(within(el).getByText('Festivals finished: 0')).toBeTruthy();
  });

  test('a meadow bush (slot 5) searches', async () => {
    const env = await withPets();
    await showPanel('meadow', { kind: 'forage', slot: 5 });
    const el = screen.getByRole('region', { name: 'Bush' });
    await act(async () => {
      fireEvent.click(within(el).getByRole('button', { name: 'Search' }));
    });
    await waitFor(async () => expect((await stored()).forage?.[5]).toBe(env.now()));
    expect(statusLine(el).textContent).toMatch(/^You gathered /);
    expect(within(el).queryByRole('button', { name: 'Search' })).toBeNull();
  });
});

describe('AreaPanels: not yet drawn', () => {
  test('a decor spot or Decorate panel (Task 6) draws nothing and is dropped, so the arrow keys work', async () => {
    await withPets();
    for (const p of [{ kind: 'decor', slot: 0 }, { kind: 'decorate' }] as const) {
      await showPanel('yard', p);
      expect(panel.value).toBeNull();
      expect(document.querySelector('.world-panel')).toBeNull();
      cleanup();
    }
  });
});
