import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/preact';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { clear } from 'idb-keyval';
import { testEnv } from '../../core/env';
import { DEFAULT_KEEPER } from '../../core/keeper';
import { startExpedition } from '../../core/expeditionOps';
import { treeReadyAt } from '../../core/worldGather';
import type { CoopState, PetEntry } from '../../core/types';
import { DECOR, TREE_REGROW_MS, TUNING, YARD_SLOTS, getSpecies } from '../../data';
import { drawDecor } from '../../render/decorArt';
import { drawPet, spriteSize } from '../../render/petRenderer';
import { drawThing } from '../../render/worldArt';
import { resetSaveStore, saveStore } from '../../store/db';
import { loadSave } from '../../store/save';
import { AREAS } from '../../world/area';
import { isOpen, type Tile } from '../../world/grid';
import { roamAt } from '../../world/roam';
import { walkerAt } from '../../world/walker';
import { KEEPER_START } from '../../world/yard';
import { DECORATE_HINT, slotLabel } from '../decorText';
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
vi.mock('../../render/decorArt', async (orig) => {
  const m = await orig<typeof import('../../render/decorArt')>();
  return { ...m, drawDecor: vi.fn(m.drawDecor) };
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

/** A 12-hex pet id, as the save validator requires. */
const id = (i: number) => `${'0'.repeat(11)}${i}`;

/** A coop with a keeper, the hatched starter and a copy of it per extra name (ids 000…1, 000…2, …, 12 hex digits). */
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
    await waitFor(async () => expect((await stored()).pets[id(1)]!.life.bond?.visits).toBe(1));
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
    await waitFor(async () => expect((await stored()).tally?.ball).toBe(balls + 1));
    expect((await stored()).pets[id(1)]!.life.bond?.visits).toBe(4);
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
    await waitFor(async () => expect((await stored()).pets[id(1)]!.life.bond?.visits).toBe(4));
    expect(fetching.value).toBeNull();
  });

  test('Bring to Coop moves the pet home and closes the panel; disabled when the coop is full', async () => {
    await withPets(['Bean'], toMeadow([1]));
    await showPanel('meadow', { kind: 'meadow-pet', id: id(1) });
    expect(await drawnIds()).toContain(id(1));
    await act(async () => {
      fireEvent.click(within(screen.getByRole('region', { name: 'Bean' })).getByRole('button', { name: 'Bring to Coop' }));
    });
    await waitFor(async () => expect((await stored()).pets[id(1)]!.life.place).toBe('coop'));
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

describe('AreaPanels: decor in the yard', () => {
  afterEach(() => {
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1024 });
    Object.defineProperty(window, 'innerHeight', { configurable: true, value: 768 });
  });
  const canvas = (): HTMLCanvasElement => document.querySelector<HTMLCanvasElement>('canvas.world-canvas')!;
  const keeperAt = (): string => canvas().dataset.keeper!;
  const tiles = AREAS.yard.decorTiles;
  /** The world at 360 × 640, the keeper idle on `start`, with its canvas laid out at the page's top-left. */
  async function phone(start: Tile): Promise<void> {
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 360 });
    Object.defineProperty(window, 'innerHeight', { configurable: true, value: 640 });
    keeper.value = walkerAt(start);
    render(<Live />);
    await frames(50);
    const el = canvas();
    // jsdom does no layout: give the canvas its 360 × 640 box.
    const box = { left: 0, top: 0, width: 360, height: 640, right: 360, bottom: 640, x: 0, y: 0 };
    el.getBoundingClientRect = () => ({ ...box, toJSON: () => box }) as DOMRect;
    for (const [key, v] of [['clientLeft', 0], ['clientTop', 0], ['clientWidth', 360], ['clientHeight', 640]] as const) {
      Object.defineProperty(el, key, { configurable: true, value: v });
    }
    await frames(50);
  }
  /** A tap on a tile's centre. */
  const tapTile = (t: Tile): void => {
    const [cx, cy] = canvas().dataset.camera!.split(',').map(Number);
    fireEvent.click(canvas(), { clientX: t.tx * 32 + 16 - cx!, clientY: t.ty * 32 + 16 - cy! });
  };
  /** The placed pieces the world draws (scale 2; the picker's icons draw at 1), once each: [id, world x, world y, size]. */
  const piecesDrawn = async (): Promise<number[][]> => {
    vi.mocked(drawDecor).mockClear();
    await frames(100);
    const [cx, cy] = canvas().dataset.camera!.split(',').map(Number);
    const each = vi.mocked(drawDecor).mock.calls.filter((a) => a[4] === 2).map((a) => JSON.stringify([a[1], (a[2] as number) + cx!, (a[3] as number) + cy!, a[5]]));
    return [...new Set(each)].map((j) => JSON.parse(j) as number[]);
  };
  /** The spots a pebble ring is drawn on, by the tile its 64 px cell's bottom centre sits on, sorted "tx,ty". */
  const rings = async (): Promise<string[]> => {
    vi.mocked(drawThing).mockClear();
    await frames(100);
    const [cx, cy] = canvas().dataset.camera!.split(',').map(Number);
    const at = vi.mocked(drawThing).mock.calls.filter((a) => a[1] === 'decor-spot')
      .map((a) => `${((a[2] as number) + cx! + 32 - 16) / 32},${((a[3] as number) + cy! + 64) / 32 - 1}`);
    return [...new Set(at)].sort();
  };
  const spotKeys = (except: number[] = []): string[] =>
    tiles.filter((_, slot) => !except.includes(slot)).map((t) => `${t.tx},${t.ty}`).sort();

  test('tapping an empty spot walks there and opens its picker', async () => {
    await withPets();
    await phone({ tx: 9, ty: 10 });
    // Ten empty spots, each a pebble ring.
    expect(await rings()).toEqual(spotKeys());
    tapTile(tiles[4]!); // Yard 3, at 6,10
    await frames(6000);
    expect(panel.value).toEqual({ kind: 'decor', slot: 4 });
    expect(keeperAt()).toBe('7,10'); // at its side, facing it, so the keeper never covers the piece
    expect(keeper.value.facing).toBe('left');
    const el = screen.getByRole('region', { name: 'Yard 3: empty' });
    const region = within(el);
    expect(region.getByRole('heading', { name: 'Pick a piece for Yard 3' })).toBeTruthy();
    expect(within(region.getByRole('group', { name: 'Pick a piece for Yard 3' })).getAllByRole('button').map((b) => b.textContent)).toEqual(
      ['Flower Pot (1 left)', 'Little Fence (1 left)', 'Hay Bale (1 left)'],
    );
    expect(region.queryByRole('button', { name: 'Take it away' })).toBeNull();
    expect(el.querySelector('[role="status"]')!.textContent).toBe('');
  });

  test('placing a piece shows it at its spot and never blocks walking', async () => {
    await withPets();
    keeper.value = walkerAt({ tx: 4, ty: 8 });
    await showPanel('yard', { kind: 'decor', slot: 2 });
    act(() => {
      keeper.value = walkerAt({ tx: 4, ty: 8 });
    });
    const region = within(screen.getByRole('region', { name: 'Yard 1: empty' }));
    await act(async () => {
      fireEvent.click(region.getByRole('button', { name: 'Hay Bale (1 left)' }));
    });
    await waitFor(async () => expect((await stored()).yard).toEqual({ 2: 3 }));
    const placed = within(screen.getByRole('region', { name: 'Yard 1: Hay Bale' }));
    expect(placed.getByRole('button', { name: 'Hay Bale (0 left)' }).getAttribute('aria-pressed')).toBe('true');
    expect(placed.getByRole('button', { name: 'Take it away' })).toBeTruthy();
    // Drawn bottom-centre on its tile (4,7), 12 blocks at scale 2; its spot draws no ring now.
    expect(await piecesDrawn()).toEqual([[3, 4 * 32 + 16 - 12, 8 * 32 - 24, 24]]);
    expect(await rings()).toEqual(spotKeys([2]));
    expect(await rings()).not.toContain('4,7');
    // Walking is never blocked: its tile stays open, and the keeper steps right onto it.
    expect(isOpen(AREAS.yard.grid, tiles[2]!)).toBe(true);
    act(() => {
      panel.value = null;
    });
    await frames(50);
    fireEvent.keyDown(canvas(), { key: 'ArrowUp' });
    await frames(1000);
    expect(keeperAt()).toBe('4,7');
  });

  test('a hilltop spot walks to the open tile below it', async () => {
    await withPets();
    await runOp((c) => ({ ok: true, coop: { ...c, decor: { 6: 1 } } }));
    await phone({ tx: 6, ty: 8 });
    tapTile(tiles[0]!); // Hilltop 1, on the bank at 6,2
    await frames(6000);
    expect(panel.value).toEqual({ kind: 'decor', slot: 0 });
    // The bank (rows 1 to 3) is closed: the keeper stops on the first open tile straight below the spot.
    expect(keeperAt()).toBe('6,4');
    expect(keeper.value.facing).toBe('up');
    const region = within(screen.getByRole('region', { name: 'Hilltop 1: empty' }));
    await act(async () => {
      fireEvent.click(region.getByRole('button', { name: 'Kite (1 left)' }));
    });
    await waitFor(async () => expect((await stored()).yard).toEqual({ 0: 6 }));
    // Drawn on the bank: 18 blocks at scale 2, its bottom on the bottom of tile 6,2.
    expect(await piecesDrawn()).toEqual([[6, 6 * 32 + 16 - 18, 3 * 32 - 36, 36]]);
    // A tap on the placed piece opens its spot again.
    act(() => {
      panel.value = null;
    });
    act(() => {
      keeper.value = walkerAt({ tx: 6, ty: 8 });
    });
    await frames(50);
    tapTile(tiles[0]!);
    await frames(6000);
    expect(panel.value).toEqual({ kind: 'decor', slot: 0 });
    expect(keeperAt()).toBe('6,4');
    expect(screen.getByRole('region', { name: 'Hilltop 1: Kite' })).toBeTruthy();
  });

  test('Remove takes the piece away', async () => {
    await withPets();
    await runOp((c) => ({ ok: true, coop: { ...c, yard: { 3: 1 } } }));
    await showPanel('yard', { kind: 'decor', slot: 3 });
    const region = within(screen.getByRole('region', { name: 'Yard 2: Flower Pot' }));
    expect(region.getByRole('button', { name: 'Flower Pot (0 left)' }).getAttribute('aria-pressed')).toBe('true');
    await act(async () => {
      fireEvent.click(region.getByRole('button', { name: 'Take it away' }));
    });
    await waitFor(async () => expect((await stored()).yard).toBeUndefined());
    const after = within(screen.getByRole('region', { name: 'Yard 2: empty' }));
    expect(after.queryByRole('button', { name: 'Take it away' })).toBeNull();
    expect(after.getByRole('button', { name: 'Flower Pot (1 left)' }).getAttribute('aria-pressed')).toBe('false');
  });

  test('Decorate list opens each spot', async () => {
    await withPets();
    await runOp((c) => ({ ok: true, coop: { ...c, yard: { 2: 3 } } }));
    render(<Live />);
    await frames(50);
    const bar = () => within(screen.getByRole('navigation', { name: 'Yard' }));
    fireEvent.click(bar().getByRole('button', { name: 'Places' }));
    const places = within(screen.getByRole('region', { name: 'Places' }));
    expect(places.getAllByRole('button').map((b) => b.textContent).filter((n) => n !== 'Close')).toEqual(
      ['Nest', 'Noticeboard', 'Garden', 'Pond', 'Bushes', 'Cooking pot', 'Toy box', 'Decorate', 'Go to the Meadow', 'Go to the Orchard'],
    );
    fireEvent.click(places.getByRole('button', { name: 'Decorate' }));
    expect(panel.value).toEqual({ kind: 'decorate' });
    const list = () => within(screen.getByRole('region', { name: 'Decorate' }));
    expect(list().getByText(DECORATE_HINT)).toBeTruthy();
    const labels = YARD_SLOTS.map((_, slot) => slotLabel(slot, slot === 2 ? 'Hay Bale' : undefined));
    expect(within(list().getByRole('group', { name: 'Spots' })).getAllByRole('button').map((b) => b.textContent)).toEqual(labels);
    expect(labels[0]).toBe('Hilltop 1: empty');
    expect(labels[2]).toBe('Yard 1: Hay Bale');
    // Each jumps the keeper to its spot (a hilltop's first open tile below it, a ground spot's side) and opens its panel.
    const stands = ['6,4', '17,4', '5,7', '20,7', '7,10', '18,10', '5,13', '20,13', '10,14', '15,14'];
    for (const [slot, label] of labels.entries()) {
      act(() => {
        panel.value = { kind: 'decorate' };
      });
      fireEvent.click(list().getByRole('button', { name: label }));
      expect(panel.value).toEqual({ kind: 'decor', slot });
      expect(keeper.value.path).toEqual([]);
      await frames(100);
      expect(keeperAt()).toBe(stands[slot]);
      expect(screen.getByRole('region', { name: label })).toBeTruthy();
    }
    // The Meadow's own Places has no Decorate, and a decor panel opened outside the Yard draws nothing and is dropped.
    act(() => goToArea('meadow'));
    await frames(30);
    fireEvent.click(bar().getByRole('button', { name: 'Places' }));
    expect(within(screen.getByRole('region', { name: 'Places' })).queryByRole('button', { name: 'Decorate' })).toBeNull();
    for (const p of [{ kind: 'decorate' }, { kind: 'decor', slot: 1 }] as const) {
      act(() => {
        panel.value = p;
      });
      await frames(50);
      expect(panel.value).toBeNull();
      expect(screen.queryByRole('region', { name: /^Decorate$|^Hilltop 2/ })).toBeNull();
    }
  });

  test('a pet standing on a ground spot is tapped, not the spot', async () => {
    await withPets();
    const starter = Object.values(coop.value!.pets)[0]!;
    // A sleeping pet stands still on its rest tile: find a seed whose rest tile is a ground spot.
    const ground = tiles.filter((_, slot) => YARD_SLOTS[slot] === 'ground');
    let seed = 1;
    const onSpot = (sd: number) => {
      const t = roamAt(sd, 0, true, AREAS.yard.grid, AREAS.yard.roam).pos;
      return ground.find((g) => g.tx === Math.floor(t.x / 32) && g.ty === Math.floor(t.y / 32));
    };
    while (!onSpot(seed)) seed++;
    const spot = onSpot(seed)!;
    await runOp((c) => ({
      ok: true,
      coop: { ...c, pets: { [starter.pet.id]: { ...starter, pet: { ...starter.pet, seed }, life: { ...starter.life, sleeping: true } } } },
    }));
    await phone({ tx: spot.tx + 3 > 22 ? spot.tx - 3 : spot.tx + 3, ty: spot.ty });
    // Tap the middle of the pet's body, which the spot's grown tap box also holds.
    const size = spriteSize(starter.pet, 2);
    const [cx, cy] = canvas().dataset.camera!.split(',').map(Number);
    const px = spot.tx * 32 + 16;
    const py = spot.ty * 32 + 16 + 8 - size / 2;
    fireEvent.click(canvas(), { clientX: px - cx!, clientY: py - cy! });
    await frames(6000);
    expect(panel.value).toEqual({ kind: 'pet', id: starter.pet.id });
  });

  test('still to find lists unowned pieces', async () => {
    await withPets();
    await runOp((c) => ({ ok: true, coop: { ...c, decor: { 6: 1 } } }));
    await showPanel('yard', { kind: 'decor', slot: 0 });
    const region = within(screen.getByRole('region', { name: 'Hilltop 1: empty' }));
    expect(region.getByRole('button', { name: 'Kite (1 left)' })).toBeTruthy();
    const rows = within(region.getByRole('list', { name: 'Still to find' })).getAllByRole('listitem');
    expect(rows.map((r) => r.querySelector('strong')!.textContent)).toEqual(DECOR.filter((d) => d.id > 3 && d.id !== 6).map((d) => d.name));
    expect(rows[0]!.textContent).toContain('Found on trips to Mossy Woods');
    expect(rows.find((r) => r.textContent?.includes('Pennant String'))!.textContent).toContain('Earn the Party Planner title');
  });
});

describe('AreaPanels: visiting a pet', () => {
  afterEach(() => {
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1024 });
    Object.defineProperty(window, 'innerHeight', { configurable: true, value: 768 });
  });
  const canvas = (): HTMLCanvasElement => document.querySelector<HTMLCanvasElement>('canvas.world-canvas')!;
  const keeperTile = (): { tx: number; ty: number } => {
    const [tx, ty] = canvas().dataset.keeper!.split(',').map(Number);
    return { tx: tx!, ty: ty! };
  };
  /** Where pet `pid` was last drawn, in world px (its sprite's top-left). */
  const drawnAt = (pid: string): { x: number; y: number } => {
    const call = vi.mocked(drawPet).mock.calls.filter((a) => (a[1] as PetEntry).pet.id === pid).at(-1)!;
    const [cx, cy] = canvas().dataset.camera!.split(',').map(Number);
    return { x: (call[2] as number) + cx!, y: (call[3] as number) + cy! };
  };
  /** The tile a pet drawn at `p` stands on: its sprite's bottom centre, less its feet. */
  const tileOf = (p: { x: number; y: number }, pid: string) => {
    const size = spriteSize(coop.value!.pets[pid]!.pet, 2);
    return { tx: Math.floor((p.x + size / 2) / 32), ty: Math.floor((p.y + size - 8) / 32) };
  };

  test('the keeper stands at a visited pet\'s side, never on its tile, and the pet holds still while its panel is open', async () => {
    const env = await withPets(['Bean'], toMeadow([1]));
    render(<Live />);
    await frames(50);
    // A Pets chip: the keeper lands left or right of Bean in the Meadow.
    fireEvent.click(within(screen.getByRole('navigation', { name: 'Yard' })).getByRole('button', { name: 'Pets' }));
    fireEvent.click(within(screen.getByRole('group', { name: 'Resting in the Meadow' })).getByRole('button', { name: 'Bean' }));
    expect(panel.value).toEqual({ kind: 'meadow-pet', id: id(1) });
    await frames(100);
    const start = drawnAt(id(1));
    const pet = tileOf(start, id(1));
    const k = keeperTile();
    expect(k).not.toEqual(pet);
    expect(k.ty).toBe(pet.ty);
    expect(Math.abs(k.tx - pet.tx)).toBe(1);
    // A minute on, with the panel open, Bean has not moved.
    for (let i = 0; i < 6; i++) {
      env.advance(10_000);
      await frames(100);
      expect(drawnAt(id(1))).toEqual(start);
    }
    // Closed, Bean walks on from where it stood: no jump.
    act(() => {
      panel.value = null;
    });
    await frames(50);
    const after = drawnAt(id(1));
    expect(Math.abs(after.x - start.x) + Math.abs(after.y - start.y)).toBeLessThanOrEqual(2);
  });

  test('a tap on a yard pet walks to its side and holds it still while its panel is open', async () => {
    const env = await withPets();
    const starter = Object.values(coop.value!.pets)[0]!;
    await runOp((c) => ({ ok: true, coop: { ...c, pets: { ...c.pets, [starter.pet.id]: { ...starter, life: { ...starter.life, sleeping: false } } } } }));
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 360 });
    Object.defineProperty(window, 'innerHeight', { configurable: true, value: 640 });
    render(<Live />);
    await frames(50);
    const el = canvas();
    // jsdom does no layout: give the canvas its 360 × 640 box at the page's top-left.
    const box = { left: 0, top: 0, width: 360, height: 640, right: 360, bottom: 640, x: 0, y: 0 };
    el.getBoundingClientRect = () => ({ ...box, toJSON: () => box }) as DOMRect;
    for (const [key, v] of [['clientLeft', 0], ['clientTop', 0], ['clientWidth', 360], ['clientHeight', 640]] as const) {
      Object.defineProperty(el, key, { configurable: true, value: v });
    }
    await frames(50);
    const p = drawnAt(starter.pet.id);
    const [cx, cy] = el.dataset.camera!.split(',').map(Number);
    fireEvent.click(el, { clientX: p.x + 16 - cx!, clientY: p.y + 16 - cy! });
    await frames(6000);
    expect(panel.value).toEqual({ kind: 'pet', id: starter.pet.id });
    await frames(50);
    const start = drawnAt(starter.pet.id);
    const pet = tileOf(start, starter.pet.id);
    const k = keeperTile();
    expect(k).not.toEqual(pet);
    expect(k.ty).toBe(pet.ty);
    expect(Math.abs(k.tx - pet.tx)).toBe(1);
    for (let i = 0; i < 4; i++) {
      env.advance(10_000);
      await frames(100);
      expect(drawnAt(starter.pet.id)).toEqual(start);
    }
  });
});
