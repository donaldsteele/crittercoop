import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/preact';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { clear } from 'idb-keyval';
import { testEnv } from '../../core/env';
import { startExpedition } from '../../core/expeditionOps';
import type { CoopState, PetEntry } from '../../core/types';
import { TUNING } from '../../data';
import { drawKeeper } from '../../render/keeperArt';
import { resetSaveStore, saveStore } from '../../store/db';
import { chebyshev, tileAt } from '../../world/grid';
import { roamAt } from '../../world/roam';
import { KEEPER_START, ROAM_TILES, YARD_GRID } from '../../world/yard';
import { walkerAt } from '../../world/walker';
import { navigate, showTab } from '../router';
import { boot, coop, createCoop, onboarding, resetState, runOp, runTick } from '../state';
import { keeper, panel, worldStatus } from './worldState';
import { WorldScreen } from './WorldScreen';

// Pass through to the real drawing and routing, but let a test see the keeper's draw calls and the tab switch.
vi.mock('../../render/keeperArt', async (orig) => {
  const m = await orig<typeof import('../../render/keeperArt')>();
  return { ...m, drawKeeper: vi.fn(m.drawKeeper) };
});
vi.mock('../router', async (orig) => {
  const m = await orig<typeof import('../router')>();
  return { ...m, showTab: vi.fn(m.showTab) };
});

const T0 = Date.UTC(2026, 2, 14);
const VIEW = { w: 360, h: 640 };

/** A 2D context that accepts every call and draws nothing; `canvas` is the canvas it came from. */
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
  vi.mocked(drawKeeper).mockClear();
  vi.mocked(showTab).mockClear();
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (this: HTMLCanvasElement) {
    return stubCtx(this);
  } as never);
  Object.defineProperty(window, 'innerWidth', { configurable: true, value: VIEW.w });
  Object.defineProperty(window, 'innerHeight', { configurable: true, value: VIEW.h });
  // Frames come from the fake requestAnimationFrame (16 ms apart) and a fake clock; other timers stay real for storage.
  vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'cancelAnimationFrame', 'performance'] });
  keeper.value = walkerAt(KEEPER_START);
  panel.value = null;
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
  resetState();
});

async function freshCoop() {
  const env = testEnv(T0, 3);
  await boot(env);
  await createCoop('Moon barn');
  onboarding.value = false;
  return env;
}

/** A coop with the hatched starter plus a copy of it per extra name (ids 000…1, 000…2, …). */
async function withPets(extra: string[] = [], edit: (e: PetEntry, i: number) => PetEntry = (e) => e) {
  const env = await freshCoop();
  env.advance(TUNING.hatchMs);
  await runTick();
  await runOp((c) => {
    const [id, entry] = Object.entries(c.pets)[0]!;
    const pets: Record<string, PetEntry> = { [id]: edit(entry, 0) };
    extra.forEach((name, i) => {
      const copyId = `${'0'.repeat(15)}${i + 1}`;
      pets[copyId] = edit({ ...entry, pet: { ...entry.pet, id: copyId, name, seed: entry.pet.seed + i + 1 } }, i + 1);
    });
    return { ok: true, coop: { ...c, pets } };
  });
  return env;
}

const show = (c: CoopState = coop.value!) => render(<WorldScreen c={c} backpack={false} />);
const canvas = (): HTMLCanvasElement => document.querySelector<HTMLCanvasElement>('canvas.world-canvas')!;
const at = (): string => canvas().dataset.keeper ?? '';
const frames = async (ms: number): Promise<void> => {
  await act(async () => {
    vi.advanceTimersByTime(ms);
  });
};
const bar = () => within(screen.getByRole('navigation', { name: 'Yard' }));
const lastKeeper = () => vi.mocked(drawKeeper).mock.calls.at(-1)!;

/** jsdom does no layout: give the canvas its 360 × 640 box at the page's top-left. */
function layOut(el: HTMLCanvasElement): void {
  const box = { left: 0, top: 0, width: VIEW.w, height: VIEW.h, right: VIEW.w, bottom: VIEW.h, x: 0, y: 0 };
  el.getBoundingClientRect = () => ({ ...box, toJSON: () => box }) as DOMRect;
  for (const [k, v] of [['clientLeft', 0], ['clientTop', 0], ['clientWidth', VIEW.w], ['clientHeight', VIEW.h]] as const) {
    Object.defineProperty(el, k, { configurable: true, value: v });
  }
}

describe('WorldScreen', () => {
  test('shows the coop name heading, a canvas labelled "The yard." and the Yard nav with Feed all, Pets, Places and Backpack', async () => {
    await freshCoop();
    show();
    await frames(50);
    expect(screen.getByRole('heading', { level: 2, name: 'Moon barn' }).classList.contains('visually-hidden')).toBe(true);
    expect(screen.getByRole('img', { name: 'The yard.' })).toBe(canvas());
    expect(canvas().tabIndex).toBe(0);
    expect(canvas().width).toBe(VIEW.w * 2);
    expect(at()).toBe(`${KEEPER_START.tx},${KEEPER_START.ty}`);
    expect(bar().getAllByRole('button').map((b) => b.textContent)).toEqual(['Feed all', 'Pets', 'Places', 'Backpack']);
    const status = document.querySelector('main.world [role="status"]')!;
    expect(status.textContent).toBe('');
    expect(status.getAttribute('aria-live')).toBe('polite');
  });

  test('Feed all feeds the two hungry awake pets (one in one tap) and says "Fed 2 pets some Chow."; a second tap says the none line; stored inventory unchanged', async () => {
    await withPets(['Bean', 'Moss', 'Fern'], (e, i) => ({
      ...e,
      life: { ...e.life, sleeping: i === 2, needs: { ...e.life.needs, hunger: i === 3 ? 100 : 70 } },
    }));
    const inventory = structuredClone(coop.value!.inventory);
    const ids = Object.keys(coop.value!.pets);
    show();
    await act(async () => {
      fireEvent.click(bar().getByRole('button', { name: 'Feed all' }));
    });
    await vi.waitFor(() => expect(worldStatus.value).toBe('Fed 2 pets some Chow.'));
    const status = document.querySelector('main.world [role="status"]')!;
    expect(status.textContent).toBe('Fed 2 pets some Chow.');
    expect(status.classList.contains('hint')).toBe(true);
    const hunger = ids.map((id) => coop.value!.pets[id]!.life.needs.hunger);
    expect(hunger[0]).toBeGreaterThanOrEqual(TUNING.fullAt);
    expect(hunger[1]).toBeGreaterThanOrEqual(TUNING.fullAt);
    expect(hunger[2]).toBe(70); // asleep
    expect(hunger[3]).toBe(100); // full
    expect(coop.value!.inventory).toEqual(inventory);
    // Chow is worth 30: both are full now, so a second tap feeds no one.
    await act(async () => {
      fireEvent.click(bar().getByRole('button', { name: 'Feed all' }));
    });
    await vi.waitFor(() => expect(worldStatus.value).toBe('No one is hungry and awake right now.'));
    expect(coop.value!.inventory).toEqual(inventory);
  });

  test('Feed all is pressable while a panel is open', async () => {
    await freshCoop();
    show();
    fireEvent.click(bar().getByRole('button', { name: 'Places' }));
    expect(screen.getByRole('heading', { level: 3, name: 'Places' })).toBeTruthy();
    await act(async () => {
      fireEvent.click(bar().getByRole('button', { name: 'Feed all' }));
    });
    await vi.waitFor(() => expect(worldStatus.value).toBe('No one is hungry and awake right now.'));
    expect(screen.getByRole('heading', { level: 3, name: 'Places' })).toBeTruthy();
  });

  test('Pets lists the chips as the Coop did: away "· back in", a ran-away note link to #/note/<id>, and the empty hint', async () => {
    await freshCoop();
    show();
    fireEvent.click(bar().getByRole('button', { name: 'Pets' }));
    expect(screen.getByText('No pets in the coop right now. Bring some back from the Meadow.')).toBeTruthy();
    cleanup();

    const env = await withPets(['Bean', 'Fern'], (e, i) => (i === 2 ? { ...e, life: { ...e.life, ranAwayAt: T0 } } : e));
    await runOp((c, e) => startExpedition(c, `${'0'.repeat(15)}1`, 1, e));
    const starter = Object.values(coop.value!.pets)[0]!.pet;
    show();
    fireEvent.click(bar().getByRole('button', { name: 'Pets' }));
    const list = within(screen.getByRole('region', { name: 'Pets' }));
    expect(list.getByRole('button', { name: starter.name }).className).toBe('pet-chip notch');
    const away = list.getByRole('button', { name: /^Bean · back in \d+:\d\d$/ });
    expect(away.className).toBe('pet-chip notch away');
    const note = list.getByRole('link', { name: "Fern's note" });
    expect(note.getAttribute('href')).toBe(`#/note/${'0'.repeat(15)}2`);
    expect(note.className).toBe('pet-chip note-chip notch');
    // In coop order.
    expect([...document.querySelectorAll('.pet-chip')].map((n) => n.textContent!.split(' ')[0])).toEqual([starter.name, 'Bean', "Fern's"]);
    // An away chip opens its panel without a jump.
    fireEvent.click(away);
    expect(panel.value).toEqual({ kind: 'pet', id: `${'0'.repeat(15)}1` });
    expect(keeper.value.pos).toEqual(walkerAt(KEEPER_START).pos);
    void env;
  });

  test('a Pets chip jumps the keeper beside the pet (data-keeper changes) and opens its pet panel', async () => {
    const env = await withPets();
    const e = Object.values(coop.value!.pets)[0]!;
    show();
    await frames(50);
    expect(at()).toBe('12,9');
    fireEvent.click(bar().getByRole('button', { name: 'Pets' }));
    fireEvent.click(screen.getByRole('button', { name: e.pet.name }));
    expect(panel.value).toEqual({ kind: 'pet', id: e.pet.id });
    await frames(50);
    const petTile = tileAt(roamAt(e.pet.seed, env.now(), e.life.sleeping, YARD_GRID, ROAM_TILES).pos);
    const [tx, ty] = at().split(',').map(Number);
    expect(chebyshev({ tx: tx!, ty: ty! }, petTile)).toBe(1);
    expect(keeper.value.path).toEqual([]);
    // Nothing is drawn for the pet panel until its component exists, but the Pets list has closed.
    expect(screen.queryByRole('region', { name: 'Pets' })).toBeNull();
  });

  test('Places → Nest jumps beside the nest and shows "Egg hatches in 10:00" and "Basket: 2 eggs"; the label says "by the nest"', async () => {
    await freshCoop();
    await runOp((c) => {
      const egg = c.eggs[0]!;
      const basket = [1, 2].map((i) => ({ ...egg, id: `${egg.id}-${i}`, incubating: false, hatchAt: undefined }));
      return { ok: true, coop: { ...c, eggs: [...c.eggs, ...basket] } };
    });
    show();
    fireEvent.click(bar().getByRole('button', { name: 'Places' }));
    fireEvent.click(screen.getByRole('button', { name: 'Nest' }));
    const nest = within(screen.getByRole('region', { name: 'Nest' }));
    expect(nest.getByText('Egg hatches in 10:00')).toBeTruthy();
    expect(nest.getByText('Basket: 2 eggs')).toBeTruthy();
    expect(document.activeElement).toBe(screen.getByRole('heading', { level: 3, name: 'Nest' }));
    await frames(50);
    expect(at()).toBe('8,6');
    expect(canvas().getAttribute('aria-label')).toBe('The yard. You are by the nest.');
    // Close closes it.
    fireEvent.click(nest.getByRole('button', { name: 'Close' }));
    expect(panel.value).toBeNull();
    expect(screen.queryByRole('region', { name: 'Nest' })).toBeNull();
  });

  test("Places → Noticeboard shows the festival card and Today's goals", async () => {
    await freshCoop();
    show();
    fireEvent.click(bar().getByRole('button', { name: 'Places' }));
    fireEvent.click(screen.getByRole('button', { name: 'Noticeboard' }));
    const board = screen.getByRole('region', { name: 'Noticeboard' });
    expect(board.querySelector('.festival-card')).not.toBeNull();
    expect(within(board).getByRole('heading', { name: "Today's goals" })).toBeTruthy();
    await frames(50);
    expect(canvas().getAttribute('aria-label')).toBe('The yard. You are by the noticeboard.');
  });

  test('a tap on open ground three tiles right walks there: after advancing 2 s of frames data-keeper is start + 3', async () => {
    await freshCoop();
    show();
    await frames(50);
    layOut(canvas());
    fireEvent.click(bar().getByRole('button', { name: 'Pets' }));
    // The keeper stands at the view's centre (the camera is clamped only on y, where the yard is shorter than the view).
    const k = keeper.value.pos;
    const camX = k.x - VIEW.w / 2;
    const camY = (576 - VIEW.h) / 2;
    fireEvent.click(canvas(), { clientX: k.x + 3 * 32 - camX, clientY: k.y - camY });
    expect(panel.value).toBeNull(); // every tap closes the open panel
    await frames(2000);
    expect(at()).toBe(`${KEEPER_START.tx + 3},${KEEPER_START.ty}`);
    expect(lastKeeper()[6]).toBe(0); // standing still
  });

  test('a tap on a pet walks beside it and then opens its panel; a tap on a note opens the note', async () => {
    const env = await withPets(['Fern'], (e, i) => (i === 1 ? { ...e, life: { ...e.life, ranAwayAt: T0 } } : e));
    const e = Object.values(coop.value!.pets)[0]!;
    show();
    await frames(50);
    layOut(canvas());
    const pose = roamAt(e.pet.seed, env.now(), e.life.sleeping, YARD_GRID, ROAM_TILES);
    const k = keeper.value.pos;
    const cam = { x: Math.min(768 - VIEW.w, Math.max(0, k.x - VIEW.w / 2)), y: (576 - VIEW.h) / 2 };
    fireEvent.click(canvas(), { clientX: pose.pos.x - cam.x, clientY: pose.pos.y - cam.y });
    expect(panel.value).toBeNull();
    await frames(4000);
    expect(panel.value).toEqual({ kind: 'pet', id: e.pet.id });
    const [tx, ty] = at().split(',').map(Number);
    expect(chebyshev({ tx: tx!, ty: ty! }, tileAt(pose.pos))).toBeLessThanOrEqual(2);

    // The note lies on the first note tile, by the house.
    const cam2 = { x: Math.min(768 - VIEW.w, Math.max(0, keeper.value.pos.x - VIEW.w / 2)), y: (576 - VIEW.h) / 2 };
    fireEvent.click(canvas(), { clientX: 9 * 32 + 16 - cam2.x, clientY: 6 * 32 + 16 - cam2.y });
    expect(panel.value).toBeNull();
    expect(location.hash).toBe(`#/note/${'0'.repeat(15)}1`);
  });

  test('arrow keys on the focused canvas step the keeper; a closed tile only turns it; keys do nothing while a panel is open', async () => {
    await freshCoop();
    show();
    await frames(50);
    canvas().focus();
    fireEvent.keyDown(canvas(), { key: 'ArrowRight' });
    await frames(1000);
    expect(at()).toBe('13,9');
    fireEvent.keyDown(canvas(), { key: 's' });
    await frames(1000);
    expect(at()).toBe('13,10');
    // Beside the nest (its footprint is just above), with the nest panel open: keys are ignored.
    fireEvent.click(bar().getByRole('button', { name: 'Places' }));
    fireEvent.click(screen.getByRole('button', { name: 'Nest' }));
    await frames(50);
    expect(at()).toBe('8,6');
    fireEvent.keyDown(canvas(), { key: 'ArrowLeft' });
    await frames(1000);
    expect(at()).toBe('8,6');
    expect(lastKeeper()[5]).toBe('up');
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    fireEvent.keyDown(canvas(), { key: 'd' });
    await frames(1000);
    fireEvent.keyDown(canvas(), { key: 'a' });
    await frames(1000);
    expect(at()).toBe('8,6');
    expect(lastKeeper()[5]).toBe('left');
    fireEvent.keyDown(canvas(), { key: 'ArrowUp' }); // the nest: closed
    await frames(1000);
    expect(at()).toBe('8,6');
    expect(lastKeeper()[5]).toBe('up');
  });

  test('Slower games on: walking speed is unchanged; the camera snaps (no easing)', async () => {
    await freshCoop();
    await runOp((c) => ({ ok: true, coop: { ...c, settings: { ...c.settings, comfort: { slow: true } } } }));
    show();
    await frames(50);
    layOut(canvas());
    const k = keeper.value.pos;
    fireEvent.click(canvas(), { clientX: k.x + 3 * 32 - (k.x - VIEW.w / 2), clientY: k.y - (576 - VIEW.h) / 2 });
    await frames(2000);
    expect(at()).toBe('15,9');
    // A jump to the nest: on the very next frame the keeper is drawn at the view's centre.
    fireEvent.click(bar().getByRole('button', { name: 'Places' }));
    fireEvent.click(screen.getByRole('button', { name: 'Nest' }));
    await frames(40); // the next capped frame
    expect(lastKeeper()[2]).toBe(VIEW.w / 2 - 24);
  });

  test('without Slower games the camera eases after a jump', async () => {
    await freshCoop();
    show();
    await frames(50);
    fireEvent.click(bar().getByRole('button', { name: 'Places' }));
    fireEvent.click(screen.getByRole('button', { name: 'Nest' }));
    await frames(40); // the next capped frame
    expect(lastKeeper()[2]).not.toBe(VIEW.w / 2 - 24);
    await frames(2000);
    expect(lastKeeper()[2]).toBe(VIEW.w / 2 - 24);
  });

  test('Backpack switches to #/backpack without a hashchange', async () => {
    await freshCoop();
    show();
    const changes = vi.fn();
    window.addEventListener('hashchange', changes);
    fireEvent.click(bar().getByRole('button', { name: 'Backpack' }));
    expect(showTab).toHaveBeenCalledWith('#/backpack');
    await new Promise((r) => setTimeout(r, 10));
    window.removeEventListener('hashchange', changes);
    expect(changes).not.toHaveBeenCalled();
    expect(location.hash).toBe('');
  });

  test('the keeper position survives leaving to #/journal and coming back', async () => {
    await freshCoop();
    show();
    fireEvent.click(bar().getByRole('button', { name: 'Places' }));
    fireEvent.click(screen.getByRole('button', { name: 'Noticeboard' }));
    await frames(50);
    const there = at();
    expect(there).not.toBe('12,9');
    cleanup();
    navigate('#/journal');
    navigate('#/');
    show();
    await frames(50);
    expect(at()).toBe(there);
  });
});

describe('WorldScreen: news, care and the report', () => {
  const news = () => document.querySelector<HTMLElement>('.news-strip');
  /** As App renders it: reading the coop signal, so the screen follows every op. */
  const Live = () => <WorldScreen c={coop.value!} backpack={false} />;
  const show = () => render(<Live />);

  test('the news strip shows "Sorrel needs you!" as a link to #/quest/<id>, and Next news cycles "1 of 3"', async () => {
    const env = await withPets(['Fern'], (e, i) => ({
      ...e,
      pet: i === 0 ? { ...e.pet, name: 'Sorrel' } : e.pet,
      life: i === 1 ? { ...e.life, ranAwayAt: T0 } : e.life,
    }));
    const sorrel = Object.values(coop.value!.pets)[0]!.pet;
    await runOp((c, e) => startExpedition(c, sorrel.id, 1, e));
    const away = coop.value!.pets[sorrel.id]!.life.away!;
    env.advance(away.startedAt + away.encounters![0]!.at + 1000 - env.now());
    await runTick();
    await runOp((c) => {
      const egg = { ...c.eggs[0]!, id: 'egg-n1', incubating: true, hatchAt: env.now() + 125_000 };
      return { ok: true, coop: { ...c, eggs: [egg] } };
    });
    show();
    const strip = within(news()!);
    const link = strip.getByRole('link', { name: 'Sorrel needs you!' });
    expect(link.getAttribute('href')).toBe(`#/quest/${sorrel.id}`);
    expect(strip.getByText('1 of 3')).toBeTruthy();
    // The always-mounted, visually hidden live line, as on the Coop screen.
    const live = screen.getByText('Sorrel needs you');
    expect(live.getAttribute('role')).toBe('status');
    expect(live.getAttribute('aria-live')).toBe('polite');
    expect(live.classList.contains('visually-hidden')).toBe(true);

    fireEvent.click(strip.getByRole('button', { name: 'Next news' }));
    expect(strip.getByRole('link', { name: 'Fern left a note' }).getAttribute('href')).toBe(`#/note/${'0'.repeat(15)}1`);
    expect(strip.getByText('2 of 3')).toBeTruthy();
    fireEvent.click(strip.getByRole('button', { name: 'Next news' }));
    expect(strip.getByText('3 of 3')).toBeTruthy();
    const egg = strip.getByRole('button', { name: 'Egg hatches in 2:05' });
    fireEvent.click(strip.getByRole('button', { name: 'Next news' }));
    expect(strip.getByText('1 of 3')).toBeTruthy();
    expect(strip.getByRole('link', { name: 'Sorrel needs you!' })).toBeTruthy();
    expect(egg.isConnected).toBe(false);
    // The egg item opens the nest.
    fireEvent.click(strip.getByRole('button', { name: 'Next news' }));
    fireEvent.click(strip.getByRole('button', { name: 'Next news' }));
    fireEvent.click(strip.getByRole('button', { name: /^Egg hatches in / }));
    expect(panel.value).toEqual({ kind: 'nest' });
  });

  test('the news strip renders nothing with no news, but the needs-you line stays mounted', async () => {
    await withPets();
    show();
    expect(news()).toBeNull();
    const live = document.querySelector('.visually-hidden[role="status"][aria-live="polite"]');
    expect(live).not.toBeNull();
    expect(live!.textContent).toBe('');
  });

  test('the report item opens the report panel; Nice! marks it seen and closes it', async () => {
    const env = await withPets();
    const pet = Object.values(coop.value!.pets)[0]!.pet;
    await runOp((c, e) => startExpedition(c, pet.id, 1, e));
    env.advance(coop.value!.pets[pet.id]!.life.away!.endsAt - env.now());
    await runTick();
    show();
    const item = within(news()!).getByRole('button', { name: `${pet.name} is back! See the report` });
    fireEvent.click(item);
    const id = coop.value!.reports!.find((r) => !r.seen)!.id;
    expect(panel.value).toEqual({ kind: 'report', id });
    const region = within(screen.getByRole('region', { name: 'Trip report' }));
    expect(region.getByRole('heading', { name: `${pet.name} is back!` })).toBeTruthy();
    await act(async () => {
      fireEvent.click(region.getByRole('button', { name: 'Nice!' }));
    });
    await vi.waitFor(() => expect(coop.value!.reports!.find((r) => r.id === id)!.seen).toBe(true));
    await vi.waitFor(() => expect(panel.value).toBeNull());
    expect(screen.queryByRole('region', { name: 'Trip report' })).toBeNull();
    expect(screen.queryByText(`${pet.name} is back! See the report`)).toBeNull();
  });

  test('the pet panel: Feed → Chow feeds and the bubble reacts; Pat is "Pat {name}"; More opens #/pet/<id>; Play opens #/play/<id>', async () => {
    await withPets([], (e) => ({ ...e, life: { ...e.life, needs: { ...e.life.needs, hunger: 30 } } }));
    const { pet } = Object.values(coop.value!.pets)[0]!;
    panel.value = { kind: 'pet', id: pet.id };
    show();
    const region = within(screen.getByRole('region', { name: pet.name }));
    expect(document.activeElement).toBe(region.getByRole('heading', { level: 3, name: pet.name }));
    const speech = () => region.getByTestId('speech');
    expect(speech().dataset.context).toBe('greet');
    expect(region.getByRole('meter', { name: 'Hunger' })).toBeTruthy();
    expect(document.querySelector('.world-panel .hearts')).not.toBeNull();
    const feed = region.getByRole('button', { name: 'Feed' });
    expect(feed.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(feed);
    expect(feed.getAttribute('aria-expanded')).toBe('true');
    await act(async () => {
      fireEvent.click(region.getByRole('button', { name: 'Chow ∞' }));
    });
    await vi.waitFor(() => expect(coop.value!.pets[pet.id]!.life.needs.hunger).toBeGreaterThan(30));
    await vi.waitFor(() => expect(speech().dataset.context).toBe('yum'));
    expect(region.queryByRole('group', { name: 'Choose a food' })).toBeNull();

    await act(async () => {
      fireEvent.click(region.getByRole('button', { name: `Pat ${pet.name}` }));
    });
    await vi.waitFor(() => expect(speech().dataset.context).not.toBe('yum'));

    expect(region.getByRole('button', { name: 'Rest' })).toBeTruthy();
    fireEvent.click(region.getByRole('button', { name: 'More' }));
    expect(location.hash).toBe(`#/pet/${pet.id}`);
    fireEvent.click(region.getByRole('button', { name: 'Play' }));
    expect(location.hash).toBe(`#/play/${pet.id}`);
  });

  test('an asleep pet: Feed is off without treats, Wake shows, Tuck in writes the status line', async () => {
    await withPets([], (e) => ({ ...e, life: { ...e.life, sleeping: true, needs: { ...e.life.needs, energy: 10 } } }));
    await runOp((c) => ({ ok: true, coop: { ...c, treats: {} } }));
    const { pet } = Object.values(coop.value!.pets)[0]!;
    panel.value = { kind: 'pet', id: pet.id };
    show();
    const region = within(screen.getByRole('region', { name: pet.name }));
    expect(region.getByRole<HTMLButtonElement>('button', { name: 'Feed' }).disabled).toBe(true);
    expect(region.getByRole<HTMLButtonElement>('button', { name: 'Play' }).disabled).toBe(true);
    expect(region.getByRole('button', { name: 'Wake' })).toBeTruthy();
    const line = document.querySelector<HTMLElement>('.world-panel [role="status"][tabindex="-1"]')!;
    expect(line.textContent).toBe('');
    await act(async () => {
      fireEvent.click(region.getByRole('button', { name: 'Tuck in' }));
    });
    await vi.waitFor(() => expect(coop.value!.pets[pet.id]!.life.bond?.tucked).toBe(true));
    await vi.waitFor(() => expect(line.textContent).toBe(`${pet.name} snuggles in.`));
    expect(line.isConnected).toBe(true);
    await vi.waitFor(() => expect(document.activeElement).toBe(line));
    expect(region.queryByRole('button', { name: 'Tuck in' })).toBeNull();
  });

  test("an away pet's panel shows its trip panel and More only; a ran-away pet opens none", async () => {
    await withPets(['Fern'], (e, i) => (i === 1 ? { ...e, life: { ...e.life, ranAwayAt: T0 } } : e));
    const { pet } = Object.values(coop.value!.pets)[0]!;
    await runOp((c, e) => startExpedition(c, pet.id, 1, e));
    panel.value = { kind: 'pet', id: pet.id };
    show();
    const region = screen.getByRole('region', { name: pet.name });
    expect(region.querySelector('.away-panel')).not.toBeNull();
    expect(within(region).getByText(`${pet.name} is exploring Mossy Woods.`)).toBeTruthy();
    expect(within(region).getAllByRole('button').map((b) => b.textContent)).toEqual(['Close', 'More']);
    fireEvent.click(within(region).getByRole('button', { name: 'More' }));
    expect(location.hash).toBe(`#/pet/${pet.id}`);
    cleanup();

    panel.value = { kind: 'pet', id: `${'0'.repeat(15)}1` };
    show();
    expect(screen.queryByRole('region', { name: 'Fern' })).toBeNull();
    expect(document.querySelector('.world-panel')).toBeNull();
  });

  test('a hatch shows the event toast with role status in the world', async () => {
    const env = await freshCoop();
    show();
    env.advance(TUNING.hatchMs);
    await act(async () => {
      await runTick();
    });
    const pet = Object.values(coop.value!.pets)[0]!.pet;
    await vi.waitFor(() => {
      const toast = document.querySelector<HTMLElement>('p.toast[role="status"]');
      expect(toast?.textContent).toBe(`${pet.name} hatched!`);
    });
  });
});
