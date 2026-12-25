import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/preact';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { clear } from 'idb-keyval';
import { testEnv } from '../../core/env';
import { startExpedition } from '../../core/expeditionOps';
import { dayIndex, localDay } from '../../core/day';
import { DEFAULT_KEEPER } from '../../core/keeper';
import { tuckIn } from '../../core/bondOps';
import { noteFestival } from '../../core/festival';
import { rollGoals } from '../../core/goals';
import type { CoopState, PetEntry } from '../../core/types';
import { TUNING, getGoal } from '../../data';
import { drawKeeper } from '../../render/keeperArt';
import { drawPet, spriteSize } from '../../render/petRenderer';
import { decorSprites, drawWorldFrame } from '../../render/worldScene';
import { softDensity } from '../../render/soft/softKit';
import { clearPictures } from '../../render/soft/softCache';
import { groundReady } from '../../render/soft/softGround';
import { warmFrame } from '../../render/soft/softWarm';
import { seasonLook } from '../../core/season';
import { resetSaveStore, saveStore } from '../../store/db';
import { chebyshev, tileAt } from '../../world/grid';
import { roamAt } from '../../world/roam';
import { KEEPER_START, ROAM_TILES, YARD_GRID, YARD_PX } from '../../world/yard';
import { startWalk, walkerAt } from '../../world/walker';
import { navigate, showTab } from '../router';
import { App } from '../App';
import { bondToast, boot, coop, createCoop, goalToast, now, onboarding, resetState, runOp, runTick, storage } from '../state';
import { updateReady } from '../../platform/sw';
import { cameraGoal, cameraGoalBand } from '../../world/camera';
import { area, fetching, goToArea, keeper, panel, say, worldStatus, type WorldPanel } from './worldState';
import { AREAS, arrivalFrom } from '../../world/area';
import { FETCH_MS, THROW_MS, fetchPose } from '../../world/fetch';
import { WorldScreen } from './WorldScreen';

// Pass through to the real drawing and routing, but let a test see the keeper's draw calls and the tab switch.
vi.mock('../../render/keeperArt', async (orig) => {
  const m = await orig<typeof import('../../render/keeperArt')>();
  return { ...m, drawKeeper: vi.fn(m.drawKeeper) };
});
vi.mock('../../render/petRenderer', async (orig) => {
  const m = await orig<typeof import('../../render/petRenderer')>();
  return { ...m, drawPet: vi.fn(m.drawPet) };
});
vi.mock('../../render/worldScene', async (orig) => {
  const m = await orig<typeof import('../../render/worldScene')>();
  return { ...m, drawWorldFrame: vi.fn(m.drawWorldFrame), decorSprites: vi.fn(m.decorSprites) };
});
vi.mock('../../render/soft/softWarm', async (orig) => {
  const m = await orig<typeof import('../../render/soft/softWarm')>();
  return { ...m, warmFrame: vi.fn(m.warmFrame) };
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
  // An old address (#/festival, #/meadow) may have left the keeper in the Meadow.
  area.value = 'yard';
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
    // The soft world canvas is backed at the soft art's density (the device pixel ratio, 1 to 2), not a fixed 2.
    expect(canvas().width).toBe(VIEW.w * softDensity());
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
    await runOp((c) => ({ ok: true, coop: { ...c, keeper: DEFAULT_KEEPER } }));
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

  test('the world moves (smoke, butterflies, sway) with motion on, and turning on Slower games stills it on the next frame: moving is !reduced', async () => {
    await freshCoop();
    const { rerender } = show();
    await frames(100);
    const last = () => vi.mocked(drawWorldFrame).mock.calls.at(-1)!;
    const drifting = (): number => (last()[4] as readonly object[]).filter((sp) => 'kind' in sp).length;
    expect(last()[7]).toBe(true);
    expect(typeof last()[6]).toBe('number');
    expect(drifting()).toBeGreaterThan(0);
    await runOp((c) => ({ ok: true, coop: { ...c, settings: { ...c.settings, comfort: { slow: true } } } }));
    vi.mocked(drawWorldFrame).mockClear();
    rerender(<WorldScreen c={coop.value!} backpack={false} />);
    // the 30 fps cap draws at most a frame in 34 ms: the first frame drawn after the change is already still
    await frames(40);
    expect(vi.mocked(drawWorldFrame).mock.calls.length).toBeGreaterThan(0);
    expect(vi.mocked(drawWorldFrame).mock.calls.every((call) => call[7] === false)).toBe(true);
    expect(drifting()).toBe(0);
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

/** Opens the app at `hash`, waiting for its own hashchange first so a late one cannot undo a tab switch. */
async function openAt(hash: string) {
  if (location.hash !== hash) {
    const changed = new Promise<void>((r) => {
      const on = (e: HashChangeEvent): void => {
        if (!e.newURL.endsWith(hash)) return;
        window.removeEventListener('hashchange', on);
        r();
      };
      window.addEventListener('hashchange', on);
    });
    location.hash = hash;
    await changed;
  }
  navigate(hash);
  return render(<App />);
}

/** A stand-in for Chrome's CloseWatcher: `back()` acts as the Android Back button. */
class FakeWatcher {
  static live: FakeWatcher[] = [];
  onclose: (() => void) | null = null;
  constructor() {
    FakeWatcher.live.push(this);
  }
  destroy(): void {
    FakeWatcher.live = FakeWatcher.live.filter((w) => w !== this);
  }
  static back(): void {
    const w = FakeWatcher.live.pop();
    w?.onclose?.();
  }
}

const backpack = () => within(screen.getByRole('region', { name: 'Backpack' }));
const world = () => document.querySelector('main.world');
/** The list a disclosure button shows, by its aria-controls. */
const controlled = (button: HTMLElement) => within(document.getElementById(button.getAttribute('aria-controls')!)!);
const drawnIds = (): string[] => vi.mocked(drawPet).mock.calls.map((a) => (a[1] as PetEntry).pet.id);

describe('WorldScreen: the backpack and the NavBar', () => {
  beforeEach(() => {
    FakeWatcher.live = [];
    (window as unknown as { CloseWatcher?: unknown }).CloseWatcher = FakeWatcher;
  });
  afterEach(() => {
    delete (window as unknown as { CloseWatcher?: unknown }).CloseWatcher;
  });

  test('#/backpack shows the backpack header: name, title, "1/4 pets", sound toggle; Close returns to #/ without a hashchange', async () => {
    await withPets();
    await runOp((c) => ({ ok: true, coop: { ...c, achievements: { 1: T0 }, title: 1 } }));
    await openAt('#/backpack');
    const bag = backpack();
    expect(bag.getByRole('heading', { level: 3, name: 'Backpack' })).toBeTruthy();
    const name = document.querySelector('.backpack-name')!;
    expect(name.textContent).toBe('Moon barn');
    expect(name.nextElementSibling?.className).toBe('coop-title');
    expect(name.nextElementSibling?.textContent).toBe('Medal Winner');
    expect(bag.getByText('1/4 pets')).toBeTruthy();
    expect(bag.getByRole('button', { name: 'Sound on' })).toBeTruthy();
    expect(bag.getByRole('button', { name: 'Pets' })).toBeTruthy();
    expect(bag.getByRole('button', { name: 'Places' })).toBeTruthy();
    // The world stays under it.
    expect(world()).not.toBeNull();
    const changes = vi.fn();
    window.addEventListener('hashchange', changes);
    fireEvent.click(bag.getByRole('button', { name: 'Close' }));
    expect(showTab).toHaveBeenCalledWith('#/');
    expect(screen.queryByRole('region', { name: 'Backpack' })).toBeNull();
    expect(world()).not.toBeNull();
    await new Promise((r) => setTimeout(r, 10));
    window.removeEventListener('hashchange', changes);
    expect(changes).not.toHaveBeenCalled();
    expect(location.hash).toBe('#/backpack');
  });

  test('the backpack Pets and Places buttons open those world panels', async () => {
    await withPets();
    await openAt('#/backpack');
    fireEvent.click(backpack().getByRole('button', { name: 'Pets' }));
    expect(screen.queryByRole('region', { name: 'Backpack' })).toBeNull();
    expect(screen.getByRole('region', { name: 'Pets' })).toBeTruthy();
    cleanup();
    panel.value = null;
    await openAt('#/backpack');
    fireEvent.click(backpack().getByRole('button', { name: 'Places' }));
    expect(screen.getByRole('region', { name: 'Places' })).toBeTruthy();
  });

  test('every backpack link switches the screen without a hashchange, and Back returns to the yard', async () => {
    await withPets();
    // Kitchen, Meadow and Decorate jump into the world instead (the next case).
    const headings: Record<string, string> = {
      Journal: 'Journal', 'Game night': 'Game night',
      'Send a gift': 'Send a gift', 'Adopt or paste a code': 'Adopt', 'Move to a new phone': 'Move to a new phone', Settings: 'Settings',
    };
    await openAt('#/');
    const changes = vi.fn();
    window.addEventListener('hashchange', changes);
    for (const [label, heading] of Object.entries(headings)) {
      fireEvent.click(bar().getByRole('button', { name: 'Backpack' }));
      const link = backpack().getByRole('link', { name: label });
      expect(link.className).toBe('pixel-btn notch plain');
      fireEvent.click(link);
      expect(await screen.findByRole('heading', { level: 2, name: heading })).toBeTruthy();
      expect(world()).toBeNull();
      act(() => FakeWatcher.back());
      expect(world()).not.toBeNull();
      expect(screen.queryByRole('region', { name: 'Backpack' })).toBeNull();
      expect(FakeWatcher.live).toHaveLength(0);
    }
    await new Promise((r) => setTimeout(r, 10));
    window.removeEventListener('hashchange', changes);
    expect(changes).not.toHaveBeenCalled();
    expect(location.hash).toBe('#/');
  });

  test('backpack Kitchen, Meadow, Decorate jump into the world', async () => {
    await withPets();
    await openAt('#/');
    const changes = vi.fn();
    window.addEventListener('hashchange', changes);
    const jumps: [string, string, WorldPanel | null, string | null][] = [
      ['Kitchen', 'yard', { kind: 'pot' }, 'Cooking pot'],
      ['Meadow', 'meadow', null, null],
      ['Decorate', 'yard', { kind: 'decorate' }, 'Decorate'],
    ];
    for (const [label, where, open, region] of jumps) {
      fireEvent.click(bar().getByRole('button', { name: 'Backpack' }));
      const link = backpack().getByRole('link', { name: label });
      expect(link.className).toBe('pixel-btn notch plain');
      fireEvent.click(link);
      await frames(50);
      // The world stays, the backpack closes, and the keeper is at the place with its panel.
      expect(world()).not.toBeNull();
      expect(screen.queryByRole('region', { name: 'Backpack' })).toBeNull();
      expect(area.value).toBe(where);
      expect(canvas().dataset.area).toBe(where);
      expect(panel.value).toEqual(open);
      if (region) expect(screen.getByRole('region', { name: region })).toBeTruthy();
      if (label === 'Meadow') {
        const arrive = arrivalFrom('meadow', 'yard');
        expect(at()).toBe(`${arrive.tx},${arrive.ty}`);
      }
      // Back closes the panel in place; it never opens the jump again.
      if (open) {
        act(() => FakeWatcher.back());
        expect(panel.value).toBeNull();
      }
      expect(FakeWatcher.live).toHaveLength(0);
      act(() => goToArea('yard'));
    }
    await new Promise((r) => setTimeout(r, 10));
    window.removeEventListener('hashchange', changes);
    expect(changes).not.toHaveBeenCalled();
    expect(location.hash).toBe('#/');
  });

  test("Diary and postcards lists each pet's diary; Sparring lists each pet's spar page", async () => {
    await withPets(['Bean']);
    const [a, b] = Object.values(coop.value!.pets).map((e) => e.pet);
    await openAt('#/backpack');
    const diaries = backpack().getByRole('button', { name: 'Diary and postcards' });
    expect(diaries.getAttribute('aria-expanded')).toBe('false');
    expect(document.getElementById(diaries.getAttribute('aria-controls')!)).toBeNull();
    fireEvent.click(diaries);
    expect(diaries.getAttribute('aria-expanded')).toBe('true');
    expect(controlled(diaries).getAllByRole('link').map((l) => [l.textContent, l.getAttribute('href')])).toEqual([
      [a!.name, `#/pet/${a!.id}/diary`],
      ['Bean', `#/pet/${b!.id}/diary`],
    ]);
    const spars = backpack().getByRole('button', { name: 'Sparring' });
    expect(spars.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(spars);
    expect(spars.getAttribute('aria-expanded')).toBe('true');
    expect(controlled(spars).getAllByRole('link').map((l) => [l.textContent, l.getAttribute('href')])).toEqual([
      [a!.name, `#/spar/pet/${a!.id}`],
      ['Bean', `#/spar/pet/${b!.id}`],
    ]);
    // A tap switches in memory.
    fireEvent.click(controlled(diaries).getByRole('link', { name: 'Bean' }));
    expect(showTab).toHaveBeenCalledWith(`#/pet/${b!.id}/diary`);
    expect(await screen.findByRole('heading', { level: 2, name: "Bean's diary" })).toBeTruthy();
    expect(location.hash).toBe('#/backpack');
  });

  test('Pantry shows the Stash, Treats on hand, best scores and Cookbook exactly as the Kitchen does', async () => {
    await withPets();
    await runOp((c) => ({ ok: true, coop: { ...c, treats: { 1: 2 } } }));
    await openAt('#/backpack');
    const pantry = backpack().getByRole('button', { name: 'Pantry' });
    expect(pantry.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(pantry);
    expect(pantry.getAttribute('aria-expanded')).toBe('true');
    const heads = ['kitchen-stash-head', 'kitchen-treats-head', 'kitchen-bests-head', 'kitchen-book-head'];
    const shown = heads.map((id) => document.querySelector(`section[aria-labelledby="${id}"]`)!.outerHTML);
    // In the Pantry's order.
    const inBag = [...document.getElementById(pantry.getAttribute('aria-controls')!)!.querySelectorAll('section')].map((s) => s.getAttribute('aria-labelledby'));
    expect(inBag).toEqual(heads);
    // The Kitchen is the cooking pot's panel now (v0.21.0): its Stash, Treats on hand and Cookbook are the Pantry's.
    cleanup();
    panel.value = null;
    await openAt('#/kitchen');
    const pot = ['kitchen-stash-head', 'kitchen-treats-head', 'kitchen-book-head'];
    expect(pot.map((id) => document.querySelector(`section[aria-labelledby="${id}"]`)!.outerHTML)).toEqual(pot.map((id) => shown[heads.indexOf(id)]));
  });

  // Ported from the retired Kitchen screen (v0.21.0): its best scores are the backpack Pantry's.
  test('shows Kitchen bests rounded down with their medals, and none where there is no best', async () => {
    await withPets();
    const openPantry = async () => {
      await openAt('#/backpack');
      fireEvent.click(backpack().getByRole('button', { name: 'Pantry' }));
    };
    await openPantry();
    expect(screen.queryByText(/Best \d/)).toBeNull();
    expect(screen.queryByRole('img', { name: /medal$/ })).toBeNull();
    expect(screen.getByText('Medals 0 of 4')).toBeTruthy();
    cleanup();
    await runOp((c) => ({ ok: true, coop: { ...c, kitchenBest: { pond: 999.7 } } }));
    await openPantry();
    const list = within(within(screen.getByRole('heading', { name: 'Best scores' }).closest('section')!).getByRole('list'));
    expect(list.getByText(/Best 999$/)).toBeTruthy();
    expect(list.getByRole('img', { name: 'Gold medal' })).toBeTruthy();
    expect(screen.getByText('Medals 1 of 4')).toBeTruthy();
  });

  test('the NavBar on #/journal shows Yard and Backpack, Backpack current; Yard returns to the world in memory', async () => {
    await withPets();
    await openAt('#/journal');
    const nav = document.querySelector<HTMLElement>('nav.navbar')!;
    expect([...nav.querySelectorAll('a')].map((a) => [a.textContent, a.getAttribute('href')])).toEqual([['Yard', '#/'], ['Backpack', '#/backpack']]);
    expect(within(nav).getByRole('link', { name: 'Backpack' }).getAttribute('aria-current')).toBe('page');
    expect(within(nav).getByRole('link', { name: 'Yard' }).getAttribute('aria-current')).toBeNull();
    const changes = vi.fn();
    window.addEventListener('hashchange', changes);
    fireEvent.click(within(nav).getByRole('link', { name: 'Yard' }));
    expect(world()).not.toBeNull();
    await new Promise((r) => setTimeout(r, 10));
    window.removeEventListener('hashchange', changes);
    expect(changes).not.toHaveBeenCalled();
    expect(location.hash).toBe('#/journal');
  });
});

/** Wednesday 2026-12-23 12:00 UTC: week 2973, the Snuggle Festival, in every time zone. */
const WED = Date.UTC(2026, 11, 23, 12);

/** The event toast; other status lines (always mounted, often empty) share its role. */
const findToast = (): Promise<HTMLElement> =>
  waitFor(() => {
    const t = document.querySelector<HTMLElement>('p.toast[role="status"]');
    if (!t) throw new Error('no toast');
    return t;
  });

// Ported from the retired Coop screen's tests: each case keeps its assertions; only the way to reach the element changed.
describe('WorldScreen: ported from the Coop screen', () => {
  test('shows the chosen title under the coop name, and nothing for an unearned or unknown title', async () => {
    await freshCoop();
    await openAt('#/backpack');
    expect(document.querySelector('.coop-title')).toBeNull();
    await act(async () => {
      await runOp((c) => ({ ok: true, coop: { ...c, achievements: { 1: T0 }, title: 1 } }));
    });
    const line = document.querySelector('.coop-title')!;
    expect(line.textContent).toBe('Medal Winner');
    expect(line.previousElementSibling?.textContent).toBe('Moon barn');
    await act(async () => {
      await runOp((c) => ({ ok: true, coop: { ...c, title: 2 } })); // known but not earned
    });
    expect(document.querySelector('.coop-title')).toBeNull();
    await act(async () => {
      await runOp((c) => ({ ok: true, coop: { ...c, achievements: { ...c.achievements, 999: T0 }, title: 999 } }));
    });
    expect(document.querySelector('.coop-title')).toBeNull();
  });

  test('has a Kitchen button next to Journal', async () => {
    await freshCoop();
    await openAt('#/backpack');
    const links = backpack().getAllByRole('link').map((l) => l.textContent);
    expect(links.slice(0, 2)).toEqual(['Journal', 'Kitchen']);
    expect(screen.getByRole('link', { name: 'Kitchen' }).getAttribute('href')).toBe('#/kitchen');
  });

  test('shows a hatching egg, then a toast and the pet, which opens its page', async () => {
    const env = await freshCoop();
    await openAt('#/');
    expect(screen.getByRole('heading', { name: 'Moon barn' })).toBeTruthy();
    expect(screen.getByText('Egg hatches in 10:00')).toBeTruthy();
    env.advance(TUNING.hatchMs);
    await act(async () => {
      await runTick();
    });
    const pet = Object.values(coop.value!.pets)[0]!.pet;
    expect(await screen.findByText(`${pet.name} hatched!`)).toBeTruthy();
    expect(screen.queryByText(/Egg hatches/)).toBeNull();
    fireEvent.click(bar().getByRole('button', { name: 'Pets' }));
    fireEvent.click(screen.getByRole('button', { name: pet.name }));
    fireEvent.click(within(screen.getByRole('region', { name: pet.name })).getByRole('button', { name: 'More' }));
    await waitFor(() => expect(location.hash).toBe(`#/pet/${pet.id}`));
  });

  test('keeps the event, Bond and goal toasts in the one toast stack', async () => {
    const env = await freshCoop();
    await openAt('#/');
    env.advance(TUNING.hatchMs);
    await act(async () => {
      await runTick();
      bondToast.value = { text: 'Bond up', id: 1 };
      goalToast.value = { text: 'Goal done: x. +2 Honey', id: 1 };
    });
    const event = await findToast();
    const stack = document.querySelector('.toast-stack')!;
    expect(stack).toBeTruthy();
    for (const el of [event, document.querySelector('.toast.bond')!, document.querySelector('.toast.goal')!]) {
      expect(el.closest('.toast-stack')).toBe(stack);
    }
    // Goal on top, then Bond, then the event toast at the bottom.
    const order = [...stack.querySelectorAll('.toast')].map((e) => e.className.split(' ')[1]);
    expect(order).toEqual(['goal', 'bond', 'notch']);
  });

  test('rolls fresh goals when the day turns over on an open screen', async () => {
    const env = await freshCoop();
    await openAt('#/');
    fireEvent.click(bar().getByRole('button', { name: 'Places' }));
    fireEvent.click(screen.getByRole('button', { name: 'Noticeboard' }));
    const id = coop.value!.coopId;
    const day = dayIndex(T0);
    const texts = (d: number) => rollGoals(id, d).map((g) => getGoal(g)!.text);
    expect(texts(day)).not.toEqual(texts(day + 1));
    await act(async () => {
      await runOp((c) => ({ ok: true, coop: { ...c, goals: undefined } }));
    });
    for (const t of texts(day)) expect(screen.getByText(t)).toBeTruthy();
    env.advance(86_400_000);
    await act(async () => {
      await runOp((c) => ({ ok: true, coop: { ...c } }));
    });
    for (const t of texts(day + 1)) expect(screen.getByText(t)).toBeTruthy();
  });

  test('waiting eggs show in the basket badge', async () => {
    await freshCoop();
    await runOp((c) => {
      const egg = c.eggs[0]!;
      const waiting = (n: number) => ({ ...egg, id: `${'0'.repeat(11)}${n}`, incubating: false, hatchAt: undefined });
      return { ok: true, coop: { ...c, eggs: [egg, waiting(1), waiting(2)] } };
    });
    await openAt('#/');
    fireEvent.click(bar().getByRole('button', { name: 'Places' }));
    fireEvent.click(screen.getByRole('button', { name: 'Nest' }));
    expect(screen.getByText('Basket: 2 eggs')).toBeTruthy();
  });

  test('the sound toggle flips settings.muted', async () => {
    await freshCoop();
    await openAt('#/backpack');
    fireEvent.click(screen.getByRole('button', { name: 'Sound on' }));
    await waitFor(() => expect(coop.value!.settings.muted).toBe(true));
    expect(screen.getByRole('button', { name: 'Sound off' })).toBeTruthy();
  });

  test('an away pet leaves the scene, its chip counts down, and its return brings a toast and the report', async () => {
    const env = await withPets();
    const pet = Object.values(coop.value!.pets)[0]!.pet;
    await openAt('#/');
    vi.mocked(drawPet).mockClear();
    await frames(50);
    expect(drawnIds()).toContain(pet.id); // in the yard
    await act(async () => {
      await runOp((c, e) => startExpedition(c, pet.id, 1, e));
    });
    vi.mocked(drawPet).mockClear();
    await frames(100);
    expect(drawnIds()).not.toContain(pet.id); // left the yard
    fireEvent.click(bar().getByRole('button', { name: 'Pets' }));
    expect(screen.getByRole('button', { name: new RegExp(`^${pet.name} · back in \\d+:\\d\\d$`) })).toBeTruthy();

    env.advance(coop.value!.pets[pet.id]!.life.away!.endsAt - env.now());
    await act(async () => {
      await runTick();
    });
    expect(await screen.findByText(`${pet.name} is back from Mossy Woods!`)).toBeTruthy();
    fireEvent.click(within(document.querySelector<HTMLElement>('.news-strip')!).getByRole('button', { name: `${pet.name} is back! See the report` }));
    expect(screen.getByRole('heading', { name: `${pet.name} is back!` })).toBeTruthy();
    vi.mocked(drawPet).mockClear();
    await frames(100);
    expect(drawnIds()).toContain(pet.id); // back in the yard
  });

  test('a pet that ran away leaves a note chip', async () => {
    const env = await withPets();
    const pet = Object.values(coop.value!.pets)[0]!.pet;
    env.advance(TUNING.runawayAfterMs + 1000);
    await runTick();
    await openAt('#/');
    expect(coop.value!.pets[pet.id]!.life.ranAwayAt).toBeDefined();
    vi.mocked(drawPet).mockClear();
    await frames(100);
    expect(drawnIds()).not.toContain(pet.id); // not in the yard
    expect(within(document.querySelector<HTMLElement>('.news-strip')!).getByRole('link', { name: `${pet.name} left a note` }).getAttribute('href')).toBe(`#/note/${pet.id}`);
    fireEvent.click(bar().getByRole('button', { name: 'Pets' }));
    expect(screen.getByRole('link', { name: `${pet.name}'s note` }).getAttribute('href')).toBe(`#/note/${pet.id}`);
  });

  test('needs-you: shows only while an encounter is open, and links to the Quest screen', async () => {
    const env = await withPets();
    const pet = Object.values(coop.value!.pets)[0]!.pet;
    await runOp((c, e) => startExpedition(c, pet.id, 1, e));
    const away = coop.value!.pets[pet.id]!.life.away!;
    await openAt('#/');
    expect(screen.queryByText(`${pet.name} needs you!`)).toBeNull();
    // The world's own status line comes first; the news strip's needs-you line is the second.
    const live = document.querySelectorAll('main.world .visually-hidden[role="status"]')[1]!;
    expect(live.textContent).toBe('');
    await act(async () => {
      env.advance(away.startedAt + away.encounters![0]!.at - env.now() + 1000);
      await runTick();
    });
    await waitFor(() => expect(screen.getByText(`${pet.name} needs you!`)).toBeTruthy());
    expect(screen.getByRole('link', { name: `${pet.name} needs you!` }).getAttribute('href')).toBe(`#/quest/${pet.id}`);
    // Announced once, by a region that was already mounted; the banner itself is not a live region.
    expect(screen.getByRole('link', { name: `${pet.name} needs you!` }).closest('[role="status"]')).toBeNull();
    expect(screen.getByText(`${pet.name} needs you`).getAttribute('aria-live')).toBe('polite');
    expect(screen.getByText(`${pet.name} needs you`)).toBe(live);
    await act(async () => {
      env.advance(away.endsAt - env.now());
      await runTick();
    });
    expect(screen.queryByText(`${pet.name} needs you!`)).toBeNull();
    expect(live.isConnected).toBe(true);
  });

  async function fairCoop(): Promise<void> {
    await boot(testEnv(WED, 3));
    await createCoop('Moon barn');
    onboarding.value = false;
  }
  const noticeboard = (): void => {
    fireEvent.click(bar().getByRole('button', { name: 'Places' }));
    fireEvent.click(screen.getByRole('button', { name: 'Noticeboard' }));
  };

  test('shows "This week: Snuggle Festival · 0/3" on a fixed Wednesday of week 2973 and the link opens #/festival', async () => {
    await fairCoop();
    await openAt('#/');
    noticeboard();
    const heading = screen.getByRole('heading', { name: 'This week: Snuggle Festival · 0/3' });
    const card = heading.closest('section')!;
    expect(card.textContent).toContain('A slow, cozy week of cuddles, snacks and early nights.');
    // Just before the goals card.
    expect(card.nextElementSibling?.className).toContain('goals-card');
    const link = screen.getByRole('link', { name: 'See the festival' });
    expect(link.getAttribute('href')).toBe('#/festival');
    fireEvent.click(link);
    // The festival screen is the Meadow's stall now (v0.21.0), opened in memory.
    await waitFor(() => expect(screen.getByRole('region', { name: 'Snuggle Festival' })).toBeTruthy());
  });

  test('the noticeboard festival link applies the stall intent with no hashchange and no new history entry', async () => {
    await fairCoop();
    await openAt('#/');
    noticeboard();
    const changes = vi.fn();
    window.addEventListener('hashchange', changes);
    const entries = history.length;
    fireEvent.click(screen.getByRole('link', { name: 'See the festival' }));
    await frames(50);
    expect(area.value).toBe('meadow');
    expect(panel.value).toEqual({ kind: 'stall' });
    expect(screen.getByRole('region', { name: 'Snuggle Festival' })).toBeTruthy();
    await new Promise((r) => setTimeout(r, 10));
    window.removeEventListener('hashchange', changes);
    expect(changes).not.toHaveBeenCalled();
    expect(history.length).toBe(entries);
    expect(location.hash).toBe('#/');
    // Applied once: the route is plain home again.
    act(() => {
      panel.value = null;
    });
    await frames(50);
    expect(panel.value).toBeNull();
  });

  test('Coop card shows the step count from stored progress and "Done!" when done', async () => {
    await fairCoop();
    await runOp((c) => ({ ok: true, coop: noteFestival(c, Array.from({ length: 8 }, () => 'feed' as const), WED) }));
    await openAt('#/');
    noticeboard();
    expect(screen.getByRole('heading', { name: 'This week: Snuggle Festival · 1/3' })).toBeTruthy();
    await act(async () => {
      await runOp((c) => ({ ok: true, coop: noteFestival(c, [...Array.from({ length: 10 }, () => 'pat' as const), 'tuck', 'tuck'], WED) }));
    });
    expect(screen.getByRole('heading', { name: 'This week: Snuggle Festival · Done!' })).toBeTruthy();
  });

  // Retired: "passes the week's festival key to Scene". The world has no Scene; Scene.test.tsx covers the festival key, plus Call 10.
  // Retired: "Coop passes seasonLook to Scene, and nothing when seasons are off". Replaced by the next case.
  test('the world draws tiles with seasonLook, and nothing when seasons are off', async () => {
    await fairCoop();
    const spy = vi.mocked(drawWorldFrame);
    spy.mockClear();
    await openAt('#/');
    await frames(50);
    expect(spy).toHaveBeenCalled();
    expect(spy.mock.calls.every((a) => a[3] === 'winter')).toBe(true);
    cleanup();
    await runOp((c) => ({ ok: true, coop: { ...c, settings: { ...c.settings, seasons: { south: false, off: true } } } }));
    spy.mockClear();
    render(<App />);
    await frames(50);
    expect(spy).toHaveBeenCalled();
    expect(spy.mock.calls.every((a) => a[3] === undefined)).toBe(true);
  });

  test('the Decorate button is in the page body, not in the header, and opens #/decorate', async () => {
    await freshCoop();
    await openAt('#/backpack');
    // The backpack's Decorate link; it switches in memory, so the address stays.
    const button = backpack().getByRole('link', { name: 'Decorate' });
    expect(button.closest('header')).toBeNull();
    expect(button.closest('main')).toBeTruthy();
    expect(button.getAttribute('href')).toBe('#/decorate');
    fireEvent.click(button);
    expect(showTab).toHaveBeenCalledWith('#/decorate');
    // The Decorate screen is the world's list of decor spots now (v0.21.0).
    expect(await screen.findByRole('region', { name: 'Decorate' })).toBeTruthy();
  });

  // Retired: "Coop passes yardPlacements to Scene". Replaced by the next case.
  test('the world draws decorSprites(yardPlacements(c))', async () => {
    await freshCoop();
    // Slot 1 holds a ground piece, so yardPlacements drops it.
    await runOp((c) => ({ ok: true, coop: { ...c, decor: { 6: 1 }, yard: { 0: 6, 1: 2, 2: 1 } } }));
    const spy = vi.mocked(decorSprites);
    spy.mockClear();
    await openAt('#/');
    await frames(50);
    expect(spy).toHaveBeenCalled();
    expect(spy.mock.calls.every((a) => JSON.stringify(a[0]) === JSON.stringify([{ slot: 0, decorId: 6 }, { slot: 2, decorId: 1 }]))).toBe(true);
  });
});

describe('WorldScreen: the keeper creator', () => {
  const DAY = 86_400_000;
  const creator = () => screen.queryByRole('heading', { level: 3, name: 'Make your keeper' });

  test('an existing coop with no keeper sees the creator on opening the world; the default keeper is drawn meanwhile', async () => {
    await withPets();
    show();
    expect(panel.value).toEqual({ kind: 'keeper' });
    expect(creator()).toBeTruthy();
    // One heading, the panel's own, which has focus.
    expect(screen.getByRole('region', { name: 'Make your keeper' })).toBeTruthy();
    expect(screen.getAllByRole('heading', { name: 'Make your keeper' })).toHaveLength(1);
    expect(screen.queryByRole('heading', { name: 'Your keeper' })).toBeNull();
    expect(document.activeElement).toBe(creator());
    expect(screen.getByRole('button', { name: 'Later' })).toBeTruthy();
    await frames(50);
    expect(lastKeeper()[1]).toEqual(DEFAULT_KEEPER);
    fireEvent.click(screen.getByRole('radio', { name: 'Golden' }));
    fireEvent.click(screen.getByRole('radio', { name: 'Teal' }));
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    });
    await vi.waitFor(() => expect(worldStatus.value).toBe('Your keeper is ready.'));
    expect(coop.value!.keeper).toEqual({ ...DEFAULT_KEEPER, hairColor: 3, shirt: 1 });
    expect(panel.value).toBeNull();
    expect(creator()).toBeNull();
    expect(coop.value!.keeperAsked).toBeUndefined();
  });

  test('Later closes it and it does not return on remount the same day; it returns the next day', async () => {
    const env = await withPets();
    show();
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Later' }));
    });
    await vi.waitFor(() => expect(coop.value!.keeperAsked).toBe(localDay(env.now())));
    expect(creator()).toBeNull();
    expect(coop.value!.keeper).toBeUndefined();
    cleanup();
    show();
    expect(creator()).toBeNull();
    cleanup();
    env.advance(DAY);
    show();
    expect(creator()).toBeTruthy();
    // Close counts as Later too.
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    });
    await vi.waitFor(() => expect(coop.value!.keeperAsked).toBe(localDay(env.now())));
    expect(creator()).toBeNull();
  });

  test('opening Pets while the creator shows counts as Later; Feed all works while it shows', async () => {
    const env = await withPets(['Bean'], (e) => ({ ...e, life: { ...e.life, needs: { ...e.life.needs, hunger: 70 } } }));
    show();
    expect(creator()).toBeTruthy();
    await act(async () => {
      fireEvent.click(bar().getByRole('button', { name: 'Feed all' }));
    });
    await vi.waitFor(() => expect(worldStatus.value).toBe('Fed 2 pets some Chow.'));
    expect(creator()).toBeTruthy();
    expect(coop.value!.keeperAsked).toBeUndefined();
    await act(async () => {
      fireEvent.click(bar().getByRole('button', { name: 'Pets' }));
    });
    expect(screen.getByRole('region', { name: 'Pets' })).toBeTruthy();
    expect(creator()).toBeNull();
    await vi.waitFor(() => expect(coop.value!.keeperAsked).toBe(localDay(env.now())));
    expect(coop.value!.keeper).toBeUndefined();
  });

  test('a coop with a keeper never sees the creator', async () => {
    await withPets();
    await runOp((c) => ({ ok: true, coop: { ...c, keeper: { skin: 0, hair: 3, hairColor: 5, shirt: 2 } } }));
    show();
    await frames(50);
    expect(panel.value).toBeNull();
    expect(creator()).toBeNull();
    expect(lastKeeper()[1]).toEqual({ skin: 0, hair: 3, hairColor: 5, shirt: 2 });
  });

  test('#/gift/<code>, #/team/<code>, #/join/<code>, #/trophy/<code> and #/adopt/<code> render their own screens for a keeperless coop, with no creator', async () => {
    await withPets();
    for (const link of ['#/gift/AAAA', '#/team/AAAA', '#/join/AAAA', '#/trophy/AAAA', '#/adopt/AAAA']) {
      navigate(link);
      render(<App />);
      await frames(50);
      expect(document.querySelector('main')).not.toBeNull();
      expect(canvas()).toBeNull();
      expect(creator()).toBeNull();
      expect(panel.value).toBeNull();
      cleanup();
    }
    expect(coop.value!.keeperAsked).toBeUndefined();
    navigate('#/');
    render(<App />);
    expect(creator()).toBeTruthy();
  });
});

describe('WorldScreen: v0.19.0 final review fixes', () => {
  /** A keeper, so the creator does not open on mount. */
  const keeperMade = () => runOp((c) => ({ ok: true, coop: { ...c, keeper: DEFAULT_KEEPER } }));

  test('the App banners (cannot save, a new version) show inside the world, once, at its top', async () => {
    await freshCoop();
    await keeperMade();
    await openAt('#/');
    await frames(50);
    expect(document.querySelector('main.world')).not.toBeNull();
    await act(async () => {
      storage.value = 'unavailable';
      updateReady.value = true;
    });
    const top = document.querySelector('main.world .world-top')!;
    const saveLine = screen.getAllByText(/Progress can't be saved in this browser/);
    expect(saveLine).toHaveLength(1);
    expect(top.contains(saveLine[0]!)).toBe(true);
    const update = screen.getAllByText('A new version of Critter Coop is ready.');
    expect(update).toHaveLength(1);
    expect(top.contains(update[0]!)).toBe(true);
    // Off the world, the App shows them again, once.
    await act(async () => {
      showTab('#/journal');
    });
    expect(document.querySelector('main.world')).toBeNull();
    expect(screen.getAllByText(/Progress can't be saved in this browser/)).toHaveLength(1);
    await act(async () => {
      storage.value = 'ok';
      updateReady.value = false;
    });
  });

  test('with a panel open the camera puts the keeper in the band between the news and the panel top', async () => {
    await freshCoop();
    await keeperMade();
    show();
    const root = document.querySelector<HTMLElement>('main.world')!;
    const rect = (top: number, bottom: number) => ({ left: 0, right: VIEW.w, x: 0, y: top, top, bottom, width: VIEW.w, height: bottom - top, toJSON: () => ({}) }) as DOMRect;
    const real = Element.prototype.getBoundingClientRect;
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
      if (this === root) return rect(0, VIEW.h);
      if (this.classList.contains('world-top')) return rect(8, 64);
      if (this.classList.contains('world-panel')) return rect(330, 560);
      return real.call(this);
    });
    await frames(50);
    const camY = () => Number(canvas().dataset.camera!.split(',')[1]);
    expect(camY()).toBe(cameraGoal(keeper.value.pos, VIEW, YARD_PX).y);
    fireEvent.click(bar().getByRole('button', { name: 'Places' }));
    await frames(2000);
    const goal = cameraGoalBand(keeper.value.pos, VIEW, YARD_PX, { top: 64, bottom: 330 });
    expect(camY()).toBe(goal.y);
    const keeperScreenY = keeper.value.pos.y - camY();
    expect(keeperScreenY).toBeGreaterThan(64);
    expect(keeperScreenY).toBeLessThan(330);
    // The status line moves up, under the news.
    act(() => say('Fed 1 pet some Chow.'));
    await frames(50);
    const status = document.querySelector<HTMLElement>('main.world .world-status')!;
    expect(status.classList.contains('at-top')).toBe(true);
    expect(status.style.top).toBe('70px');
    // Closed: back to the plain camera, and the line back above the bar.
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    await frames(2000);
    expect(camY()).toBe(cameraGoal(keeper.value.pos, VIEW, YARD_PX).y);
    expect(status.classList.contains('at-top')).toBe(false);
  });

  test('Feed all with a pet panel open says so on a line moved above the panel', async () => {
    await withPets();
    await keeperMade();
    const e = Object.values(coop.value!.pets)[0]!;
    show();
    fireEvent.click(bar().getByRole('button', { name: 'Pets' }));
    fireEvent.click(screen.getByRole('button', { name: e.pet.name }));
    await frames(50);
    expect(screen.getByRole('region', { name: e.pet.name })).toBeTruthy();
    await act(async () => {
      fireEvent.click(bar().getByRole('button', { name: 'Feed all' }));
    });
    await vi.waitFor(() => expect(worldStatus.value).not.toBe(''));
    const status = document.querySelector<HTMLElement>('main.world [role="status"]')!;
    expect(status.textContent).toBe(worldStatus.value);
    expect(status.className).toBe('hint world-status at-top');
  });

  test('the status line clears after 4 s; the same line said again shows its full 4 s again', async () => {
    await freshCoop();
    await keeperMade();
    show();
    vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'cancelAnimationFrame', 'performance', 'setTimeout', 'clearTimeout'] });
    act(() => say('Your keeper is ready.'));
    const status = () => document.querySelector<HTMLElement>('main.world [role="status"]')!;
    expect(status().textContent).toBe('Your keeper is ready.');
    await frames(3000);
    act(() => say('Your keeper is ready.'));
    await frames(3999);
    expect(status().textContent).toBe('Your keeper is ready.');
    await frames(1);
    expect(worldStatus.value).toBe('');
    expect(status().textContent).toBe('');
    expect(status().isConnected).toBe(true);
  });

  test('the empty nest says "No eggs in the nest right now."', async () => {
    await freshCoop();
    await runOp((c) => ({ ok: true, coop: { ...c, eggs: [] } }));
    show();
    fireEvent.click(bar().getByRole('button', { name: 'Places' }));
    fireEvent.click(screen.getByRole('button', { name: 'Nest' }));
    const nest = within(screen.getByRole('region', { name: 'Nest' }));
    expect(nest.getByText('No eggs in the nest right now.')).toBeTruthy();
  });

  test('the egg news item jumps the keeper beside the nest, as Places → Nest does, and opens it', async () => {
    await freshCoop();
    await keeperMade();
    show();
    await frames(50);
    expect(at()).toBe('12,9');
    fireEvent.click(screen.getByRole('button', { name: /^Egg hatches in/ }));
    expect(panel.value).toEqual({ kind: 'nest' });
    await frames(50);
    expect(at()).toBe('8,6');
    expect(lastKeeper()[5]).toBe('up');
    expect(screen.getByRole('region', { name: 'Nest' })).toBeTruthy();
  });

  test('Escape closes an open panel in place (no CloseWatcher here); focus goes back to the opener', async () => {
    await freshCoop();
    await keeperMade();
    show();
    const hash = location.hash;
    const places = bar().getByRole('button', { name: 'Places' });
    places.focus();
    fireEvent.click(places);
    expect(screen.getByRole('region', { name: 'Places' })).toBeTruthy();
    await act(async () => {
      fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
    });
    expect(panel.value).toBeNull();
    expect(screen.queryByRole('region', { name: 'Places' })).toBeNull();
    expect(location.hash).toBe(hash);
    expect(document.activeElement).toBe(places);
    // With nothing open, Escape does nothing here.
    await act(async () => {
      fireEvent.keyDown(document.body, { key: 'Escape' });
    });
    expect(panel.value).toBeNull();
  });

  test('Back (a CloseWatcher) closes an open panel; the watcher goes when the panel does', async () => {
    const made: { onclose: (() => void) | null; destroyed: boolean }[] = [];
    class FakeWatcher {
      onclose: (() => void) | null = null;
      destroyed = false;
      constructor() {
        made.push(this);
      }
      destroy(): void {
        this.destroyed = true;
      }
    }
    (window as unknown as { CloseWatcher?: unknown }).CloseWatcher = FakeWatcher;
    try {
      await withPets();
      await keeperMade();
      const e = Object.values(coop.value!.pets)[0]!;
      show();
      fireEvent.click(bar().getByRole('button', { name: 'Pets' }));
      await frames(16);
      expect(made).toHaveLength(1);
      fireEvent.click(screen.getByRole('button', { name: e.pet.name }));
      await frames(16);
      expect(made[0]!.destroyed).toBe(true); // Pets closed; the pet panel has its own
      expect(made).toHaveLength(2);
      await act(async () => {
        made[1]!.onclose?.();
      });
      expect(panel.value).toBeNull();
      expect(screen.queryByRole('region', { name: e.pet.name })).toBeNull();
      expect(made[1]!.destroyed).toBe(true);
      // Escape is the watcher's job where there is one: no second listener.
      fireEvent.click(bar().getByRole('button', { name: 'Places' }));
      await frames(16);
      expect(made).toHaveLength(3);
    } finally {
      delete (window as unknown as { CloseWatcher?: unknown }).CloseWatcher;
    }
  });

  test('a panel naming a pet that is gone (or a seen report) is dropped, so the arrow keys work again', async () => {
    await freshCoop();
    await runOp((c) => ({ ok: true, coop: { ...c, keeper: DEFAULT_KEEPER } }));
    panel.value = { kind: 'pet', id: 'ffffffffffffffff' };
    show();
    await frames(50);
    expect(panel.value).toBeNull();
    canvas().focus();
    fireEvent.keyDown(canvas(), { key: 'ArrowRight' });
    await frames(1000);
    expect(at()).toBe('13,9');
    act(() => {
      panel.value = { kind: 'report', id: 'no-such-report' };
    });
    await frames(50);
    expect(panel.value).toBeNull();
  });

  test('Ctrl, Meta or Alt with w/a/s/d or an arrow is left to the browser', async () => {
    await freshCoop();
    await runOp((c) => ({ ok: true, coop: { ...c, keeper: DEFAULT_KEEPER } }));
    show();
    await frames(50);
    canvas().focus();
    for (const mod of ['ctrlKey', 'metaKey', 'altKey'] as const) {
      const ev = new KeyboardEvent('keydown', { key: 'a', [mod]: true, bubbles: true, cancelable: true });
      canvas().dispatchEvent(ev);
      expect(ev.defaultPrevented, mod).toBe(false);
    }
    const s = new KeyboardEvent('keydown', { key: 's', ctrlKey: true, bubbles: true, cancelable: true });
    canvas().dispatchEvent(s);
    expect(s.defaultPrevented).toBe(false);
    await frames(1000);
    expect(at()).toBe('12,9');
    const plain = new KeyboardEvent('keydown', { key: 'a', bubbles: true, cancelable: true });
    canvas().dispatchEvent(plain);
    expect(plain.defaultPrevented).toBe(true);
  });

  test('Nest or Noticeboard opened from Places gives focus back to the bar\'s Places on Close', async () => {
    await freshCoop();
    await keeperMade();
    show();
    for (const place of ['Nest', 'Noticeboard']) {
      const places = bar().getByRole('button', { name: 'Places' });
      places.focus();
      fireEvent.click(places);
      const pick = screen.getByRole('button', { name: place });
      pick.focus();
      fireEvent.click(pick);
      await frames(16);
      expect(document.activeElement).toBe(screen.getByRole('heading', { level: 3, name: place }));
      fireEvent.click(within(screen.getByRole('region', { name: place })).getByRole('button', { name: 'Close' }));
      await frames(16);
      expect(document.activeElement, place).toBe(bar().getByRole('button', { name: 'Places' }));
    }
  });
});

describe('WorldScreen: the gathering spots', () => {
  const keeperMade = () => runOp((c) => ({ ok: true, coop: { ...c, keeper: DEFAULT_KEEPER } }));

  test('tapping a bed walks the keeper to its use tile and opens its panel', async () => {
    await freshCoop();
    await keeperMade();
    show();
    await frames(50);
    layOut(canvas());
    const k = keeper.value.pos;
    const cam = { x: Math.min(768 - VIEW.w, Math.max(0, k.x - VIEW.w / 2)), y: (576 - VIEW.h) / 2 };
    // Bed slot 0 stands on (17, 15): its art cell is x 528-592, y 448-512 (bed slot 1's starts at x 560).
    fireEvent.click(canvas(), { clientX: 545 - cam.x, clientY: 480 - cam.y });
    expect(panel.value).toBeNull();
    await frames(8000);
    expect(at()).toBe('17,16');
    expect(panel.value).toEqual({ kind: 'bed', slot: 0 });
    expect(screen.getByRole('region', { name: 'Garden bed' })).toBeTruthy();
  });

  test("a tap at the right edge of each bed's own tile opens that bed, not its neighbour", async () => {
    await freshCoop();
    await keeperMade();
    show();
    await frames(50);
    layOut(canvas());
    for (const [slot, tx] of [17, 18, 19].entries()) {
      const [cx, cy] = canvas().dataset.camera!.split(',').map(Number);
      fireEvent.click(canvas(), { clientX: (tx + 1) * 32 - 2 - cx!, clientY: 15 * 32 + 16 - cy! });
      await frames(8000);
      expect(panel.value).toEqual({ kind: 'bed', slot });
      expect(at()).toBe(`${tx},16`);
    }
  });

  test('Places lists Nest, Noticeboard, Garden, Pond, Bushes, Cooking pot, Toy box, Decorate, Go to the Meadow, Go to the Orchard', async () => {
    await freshCoop();
    await keeperMade();
    // Bed slot 1 is ripe; bushes 0 and 1 were just searched.
    await runOp((c, e) => ({
      ok: true,
      coop: { ...c, garden: { 1: { planted: e.now() - 2 * 3_600_000, watered: e.now() - 2 * 3_600_000 } }, forage: { 0: e.now(), 1: e.now() } },
    }));
    show();
    fireEvent.click(bar().getByRole('button', { name: 'Places' }));
    const list = within(screen.getByRole('region', { name: 'Places' }));
    expect(list.getAllByRole('button').map((b) => b.textContent).filter((n) => n !== 'Close')).toEqual(
      ['Nest', 'Noticeboard', 'Garden', 'Pond', 'Bushes', 'Cooking pot', 'Toy box', 'Decorate', 'Go to the Meadow', 'Go to the Orchard'],
    );
    fireEvent.click(list.getByRole('button', { name: 'Garden' }));
    expect(panel.value).toEqual({ kind: 'bed', slot: 1 });
    expect(keeper.value.path).toEqual([]);
    fireEvent.click(bar().getByRole('button', { name: 'Places' }));
    fireEvent.click(screen.getByRole('button', { name: 'Bushes' }));
    expect(panel.value).toEqual({ kind: 'forage', slot: 2 });
    for (const [name, kind] of [['Pond', 'pond'], ['Cooking pot', 'pot'], ['Toy box', 'toybox']] as const) {
      fireEvent.click(bar().getByRole('button', { name: 'Places' }));
      fireEvent.click(screen.getByRole('button', { name }));
      expect(panel.value).toEqual({ kind });
      expect(screen.getByRole('heading', { level: 3, name })).toBeTruthy();
    }
  });

  test('Places → Garden goes to the first ripe bed, else the first dry bed, else the first empty bed, else bed 0', async () => {
    await freshCoop();
    await keeperMade();
    const ripe = (e: { now(): number }) => ({ planted: e.now() - 2 * 3_600_000, watered: e.now() - 2 * 3_600_000 });
    const growing = (e: { now(): number }) => ({ planted: e.now(), watered: e.now() });
    const dry = (e: { now(): number }) => ({ planted: e.now() });
    const cases: [string, (e: { now(): number }) => Record<number, { planted: number; watered?: number }>, number][] = [
      ['ripe beats dry', (e) => ({ 0: growing(e), 1: dry(e), 2: ripe(e) }), 2],
      ['first dry', (e) => ({ 0: growing(e), 1: growing(e), 2: dry(e) }), 2],
      ['first empty', (e) => ({ 0: growing(e), 1: growing(e) }), 2],
      ['all growing', (e) => ({ 0: growing(e), 1: growing(e), 2: growing(e) }), 0],
    ];
    for (const [name, garden, slot] of cases) {
      await runOp((c, e) => ({ ok: true, coop: { ...c, garden: garden(e) } }));
      panel.value = null;
      show();
      fireEvent.click(bar().getByRole('button', { name: 'Places' }));
      fireEvent.click(screen.getByRole('button', { name: 'Garden' }));
      expect(panel.value, name).toEqual({ kind: 'bed', slot });
      cleanup();
    }
  });

  test('the canvas label says "You are by the garden" beside a bed', async () => {
    await freshCoop();
    await keeperMade();
    show();
    fireEvent.click(bar().getByRole('button', { name: 'Places' }));
    fireEvent.click(screen.getByRole('button', { name: 'Garden' }));
    await frames(50);
    expect(at()).toBe('17,16');
    expect(canvas().getAttribute('aria-label')).toBe('The yard. You are by the garden.');
  });
});

describe('WorldScreen: tossing a ball', () => {
  beforeEach(() => {
    fetching.value = null;
    vi.mocked(drawPet).mockClear();
  });

  const keeperMade = () => runOp((c) => ({ ok: true, coop: { ...c, keeper: DEFAULT_KEEPER } }));
  /** The world, re-rendered as the coop changes. */
  function Live() {
    return <WorldScreen c={coop.value!} backpack={false} />;
  }
  const lively = (energy: number) => (e: PetEntry): PetEntry => ({
    ...e, life: { ...e.life, sleeping: false, needs: { hunger: 80, fun: 20, energy } },
  });
  async function tossed(energy = 90, edit: (c: CoopState) => CoopState = (c) => c) {
    const env = await withPets([], lively(energy));
    await keeperMade();
    await runOp((c) => ({ ok: true, coop: edit(c) }));
    const { pet } = Object.values(coop.value!.pets)[0]!;
    const balls = coop.value!.tally?.ball ?? 0;
    panel.value = { kind: 'pet', id: pet.id };
    render(<Live />);
    await frames(50);
    const region = within(screen.getByRole('region', { name: pet.name }));
    await act(async () => {
      fireEvent.click(region.getByRole('button', { name: 'Toss a ball' }));
    });
    return { env, pet, balls, region };
  }

  test('Toss a ball logs one ball event and starts a fetch', async () => {
    const { env, pet, balls, region } = await tossed();
    await vi.waitFor(() => expect(coop.value!.tally?.ball).toBe(balls + 1));
    await vi.waitFor(() => expect(fetching.value?.petId).toBe(pet.id));
    expect(fetching.value?.startAt).toBe(env.now());
    await vi.waitFor(() => expect(region.getByTestId('speech').dataset.context).toBe('happy'));
    // Mid-fetch the pet is drawn where the fetch puts it.
    env.advance(THROW_MS + 300);
    vi.mocked(drawPet).mockClear();
    await frames(50);
    const call = vi.mocked(drawPet).mock.calls.filter((a) => (a[1] as PetEntry).pet.id === pet.id).at(-1)!;
    const pose = fetchPose(fetching.value!, env.now())!;
    const size = spriteSize(coop.value!.pets[pet.id]!.pet, 2);
    const [cx] = canvas().dataset.camera!.split(',').map(Number);
    expect(call[2]).toBe(Math.round(pose.pos.x - size / 2) - cx!);
    // A second toss mid-fetch still plays, with no new fetch.
    const first = fetching.value;
    await act(async () => {
      fireEvent.click(region.getByRole('button', { name: 'Toss a ball' }));
    });
    await vi.waitFor(() => expect(coop.value!.tally?.ball).toBe(balls + 2));
    expect(fetching.value).toBe(first);
    // Once FETCH_MS is up the fetch clears itself.
    env.advance(FETCH_MS);
    await frames(50);
    expect(fetching.value).toBeNull();
  });

  test('Toss a ball with reduced motion logs the event and starts no fetch', async () => {
    const { balls, region } = await tossed(90, (c) => ({ ...c, settings: { ...c.settings, comfort: { ...c.settings.comfort, slow: true } } }));
    await vi.waitFor(() => expect(coop.value!.tally?.ball).toBe(balls + 1));
    await vi.waitFor(() => expect(region.getByTestId('speech').dataset.context).toBe('happy'));
    expect(fetching.value).toBeNull();
  });

  test('a too-tired pet says so and starts no fetch', async () => {
    const { balls, region } = await tossed(TUNING.ballMinEnergy - 1);
    await vi.waitFor(() => expect(region.getByTestId('speech').dataset.context).toBe('too-tired'));
    expect(coop.value!.tally?.ball ?? 0).toBe(balls);
    expect(fetching.value).toBeNull();
  });

  test('Toss a ball is off while the pet is asleep', async () => {
    await withPets([], (e) => ({ ...e, life: { ...e.life, sleeping: true } }));
    const { pet } = Object.values(coop.value!.pets)[0]!;
    panel.value = { kind: 'pet', id: pet.id };
    show();
    const region = within(screen.getByRole('region', { name: pet.name }));
    expect(region.getByRole<HTMLButtonElement>('button', { name: 'Toss a ball' }).disabled).toBe(true);
  });

  test('a fetch whose pet is tucked in or leaves the yard clears without throwing', async () => {
    const { pet } = await tossed();
    await vi.waitFor(() => expect(fetching.value?.petId).toBe(pet.id));
    // Sent to rest, then tucked in, mid-fetch.
    await act(async () => {
      await runOp((c) => ({ ok: true, coop: { ...c, pets: { ...c.pets, [pet.id]: { ...c.pets[pet.id]!, life: { ...c.pets[pet.id]!.life, sleeping: true } } } } }));
    });
    await act(async () => {
      await runOp((c, e) => tuckIn(c, pet.id, e));
    });
    await frames(50);
    expect(fetching.value).toBeNull();
    // Awake again, a new fetch; then it leaves on a trip.
    await act(async () => {
      await runOp((c) => ({ ok: true, coop: { ...c, pets: { ...c.pets, [pet.id]: lively(90)(c.pets[pet.id]!) } } }));
    });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Toss a ball' }));
    });
    await vi.waitFor(() => expect(fetching.value?.petId).toBe(pet.id));
    await act(async () => {
      await runOp((c, e) => startExpedition(c, pet.id, 1, e));
    });
    vi.mocked(drawPet).mockClear();
    await frames(100);
    expect(fetching.value).toBeNull();
    expect(drawnIds()).not.toContain(pet.id);
  });
});

describe('WorldScreen: out of the yard', () => {
  const keeperMade = () => runOp((c) => ({ ok: true, coop: { ...c, keeper: DEFAULT_KEEPER } }));
  const id = (i: number) => `${'0'.repeat(15)}${i}`;
  const cam = () => canvas().dataset.camera!.split(',').map(Number) as [number, number];
  const tapTile = (tx: number, ty: number) => {
    const [cx, cy] = cam();
    fireEvent.click(canvas(), { clientX: tx * 32 + 16 - cx, clientY: ty * 32 + 16 - cy });
  };
  /** Pets drawn in one frame, by id. */
  const drawnIds = async (): Promise<Set<string>> => {
    vi.mocked(drawPet).mockClear();
    await frames(100);
    return new Set(vi.mocked(drawPet).mock.calls.map((a) => (a[1] as PetEntry).pet.id));
  };

  beforeEach(() => {
    area.value = 'yard';
  });
  afterEach(() => {
    area.value = 'yard';
  });

  test('walking onto the yard gate moves the keeper to the meadow arrival tile', async () => {
    await freshCoop();
    await keeperMade();
    keeper.value = walkerAt({ tx: 22, ty: 9 });
    show();
    await frames(50);
    layOut(canvas());
    expect(canvas().dataset.area).toBe('yard');
    tapTile(23, 9);
    await frames(2000);
    expect(canvas().dataset.area).toBe('meadow');
    expect(area.value).toBe('meadow');
    expect(at()).toBe('1,9');
    expect(keeper.value.path).toEqual([]);
    expect(lastKeeper()[5]).toBe('right'); // facing away from the gate
    // The camera snapped to the keeper in the Meadow.
    const goal = cameraGoal(keeper.value.pos, VIEW, YARD_PX);
    expect(canvas().dataset.camera).toBe(`${goal.x},${goal.y}`);
  });

  test('a tap goal in the yard is cleared by crossing a gate', async () => {
    await freshCoop();
    await keeperMade();
    keeper.value = walkerAt({ tx: 22, ty: 9 });
    show();
    await frames(50);
    layOut(canvas());
    // A tap on bed slot 0 sets a goal; mid-walk the keeper steps into the gate instead.
    const [cx, cy] = cam();
    fireEvent.click(canvas(), { clientX: 545 - cx, clientY: 480 - cy });
    await frames(50);
    keeper.value = startWalk(keeper.value, [{ tx: 23, ty: 9 }]);
    await frames(1000);
    expect(area.value).toBe('meadow');
    expect(at()).toBe('1,9');
    expect(keeper.value.path).toEqual([]);
    // The goal is gone: no re-path on the Meadow grid toward the Yard's bed, and no bed panel.
    await frames(8000);
    expect(at()).toBe('1,9');
    expect(panel.value).toBeNull();
    expect(area.value).toBe('meadow');
  });

  test('arrow keys through a gate change area', async () => {
    await freshCoop();
    await keeperMade();
    keeper.value = walkerAt({ tx: 22, ty: 9 });
    show();
    await frames(50);
    canvas().focus();
    fireEvent.keyDown(canvas(), { key: 'ArrowRight' });
    await frames(1000);
    expect(canvas().dataset.area).toBe('meadow');
    expect(at()).toBe('1,9');
    fireEvent.keyDown(canvas(), { key: 'ArrowLeft' });
    await frames(1000);
    expect(canvas().dataset.area).toBe('yard');
    expect(at()).toBe('22,9');
    expect(lastKeeper()[5]).toBe('left');
    act(() => {
      goToArea('meadow');
      keeper.value = walkerAt({ tx: 22, ty: 10 });
    });
    await frames(50);
    fireEvent.keyDown(canvas(), { key: 'd' });
    await frames(1000);
    expect(canvas().dataset.area).toBe('orchard');
    expect(at()).toBe('1,9');
  });

  test('the meadow draws its resting pets, at most 12', async () => {
    const names = Array.from({ length: 14 }, (_, i) => `M${i + 1}`);
    await withPets(names, (e, i) => (i === 0 ? e : { ...e, life: { ...e.life, place: 'meadow' } }));
    const starter = Object.values(coop.value!.pets)[0]!;
    show();
    await frames(50);
    expect([...(await drawnIds())]).toEqual([starter.pet.id]);
    act(() => goToArea('meadow'));
    const drawn = await drawnIds();
    expect(drawn.size).toBe(12);
    expect(drawn.has(starter.pet.id)).toBe(false);
    for (const d of drawn) expect(coop.value!.pets[d]!.life.place).toBe('meadow');
    // Every one of the 14 is still in the Pets list.
    fireEvent.click(bar().getByRole('button', { name: 'Pets' }));
    const group = within(screen.getByRole('group', { name: 'Resting in the Meadow' }));
    expect(group.getAllByRole('button').map((b) => b.textContent)).toEqual(names);
  });

  test('the orchard draws pets on an Orchard trip only', async () => {
    const env = await withPets(['Bean', 'Fern']);
    await runOp((c, e) => startExpedition(c, id(1), 1, e));
    await runOp((c, e) => startExpedition(c, id(2), 1, e));
    // Bean's trip is to the Old Orchard (place 5); Fern's stays at place 1.
    await runOp((c) => {
      const bean = c.pets[id(1)]!;
      return { ok: true, coop: { ...c, pets: { ...c.pets, [id(1)]: { ...bean, life: { ...bean.life, away: { ...bean.life.away!, placeId: 5 } } } } } };
    });
    const starter = Object.values(coop.value!.pets)[0]!;
    show();
    await frames(50);
    expect([...(await drawnIds())]).toEqual([starter.pet.id]);
    act(() => goToArea('orchard'));
    expect([...(await drawnIds())]).toEqual([id(1)]);
    expect(canvas().dataset.area).toBe('orchard');
    void env;
  });

  test('Places in the meadow lists Bushes, Festival stall, Go to the Yard, Go to the Orchard', async () => {
    await freshCoop();
    await keeperMade();
    // Meadow bush slot 5 was just searched, so Bushes goes to slot 6.
    await runOp((c, e) => ({ ok: true, coop: { ...c, forage: { 5: e.now() } } }));
    show();
    act(() => goToArea('meadow'));
    fireEvent.click(bar().getByRole('button', { name: 'Places' }));
    const list = () => within(screen.getByRole('region', { name: 'Places' }));
    expect(list().getAllByRole('button').map((b) => b.textContent).filter((n) => n !== 'Close')).toEqual(
      ['Bushes', 'Festival stall', 'Go to the Yard', 'Go to the Orchard'],
    );
    fireEvent.click(list().getByRole('button', { name: 'Bushes' }));
    expect(panel.value).toEqual({ kind: 'forage', slot: 6 });
    expect(screen.getByRole('region', { name: 'Bush' })).toBeTruthy();
    fireEvent.click(bar().getByRole('button', { name: 'Places' }));
    fireEvent.click(list().getByRole('button', { name: 'Festival stall' }));
    expect(panel.value).toEqual({ kind: 'stall' });
    fireEvent.click(bar().getByRole('button', { name: 'Places' }));
    fireEvent.click(list().getByRole('button', { name: 'Go to the Orchard' }));
    expect(area.value).toBe('orchard');
    expect(panel.value).toBeNull();
    await frames(50);
    expect(at()).toBe('1,9');
    expect(canvas().dataset.area).toBe('orchard');
    fireEvent.click(bar().getByRole('button', { name: 'Places' }));
    expect(list().getAllByRole('button').map((b) => b.textContent).filter((n) => n !== 'Close')).toEqual(
      ['Fruit trees', 'Go to the Yard', 'Go to the Meadow'],
    );
    fireEvent.click(list().getByRole('button', { name: 'Fruit trees' }));
    expect(panel.value).toEqual({ kind: 'tree', slot: 0 });
    fireEvent.click(bar().getByRole('button', { name: 'Places' }));
    fireEvent.click(list().getByRole('button', { name: 'Go to the Yard' }));
    expect(area.value).toBe('yard');
    await frames(50);
    expect(at()).toBe('22,9'); // the Yard and the Orchard share no gate: the Meadow gate's arrival tile
  });

  test('the Pets list has a Resting in the Meadow group, and a chip jumps to the meadow beside that pet', async () => {
    const env = await withPets(['Bean'], (e, i) => (i === 1 ? { ...e, life: { ...e.life, place: 'meadow' } } : e));
    const starter = Object.values(coop.value!.pets)[0]!;
    show();
    await frames(50);
    fireEvent.click(bar().getByRole('button', { name: 'Pets' }));
    const list = within(screen.getByRole('region', { name: 'Pets' }));
    expect(list.getByRole('button', { name: starter.pet.name })).toBeTruthy();
    const group = list.getByRole('heading', { name: 'Resting in the Meadow' });
    expect(group).toBeTruthy();
    fireEvent.click(list.getByRole('button', { name: 'Bean' }));
    expect(area.value).toBe('meadow');
    expect(panel.value).toEqual({ kind: 'meadow-pet', id: id(1) });
    await frames(50);
    expect(canvas().dataset.area).toBe('meadow');
    const m = AREAS.meadow;
    const petTile = tileAt(roamAt(starter.pet.seed + 1, env.now(), false, m.grid, m.roam).pos);
    const [tx, ty] = at().split(',').map(Number);
    expect(chebyshev({ tx: tx!, ty: ty! }, petTile)).toBe(1);
    expect(keeper.value.path).toEqual([]);
  });

  test('the canvas label says "The meadow." and the empty-meadow line', async () => {
    await freshCoop();
    show();
    act(() => goToArea('meadow'));
    await frames(50);
    expect(canvas().getAttribute('aria-label')).toBe('The meadow. Nobody is resting in the Meadow.');
    act(() => goToArea('orchard'));
    await frames(50);
    expect(canvas().getAttribute('aria-label')).toBe('The orchard.');
    cleanup();
    await withPets(['Bean'], (e, i) => (i === 1 ? { ...e, life: { ...e.life, place: 'meadow' } } : e));
    area.value = 'yard';
    show();
    act(() => goToArea('meadow'));
    await frames(50);
    expect(canvas().getAttribute('aria-label')).toMatch(/^The meadow\.( Near you: Bean\.)?$/);
  });
});

// v0.21.0: the Meadow, Kitchen, Decorate and Festival screens folded into the world; their old addresses open it there.
describe('WorldScreen: old routes open the world', () => {
  const keeperMade = () => runOp((c) => ({ ok: true, coop: { ...c, keeper: DEFAULT_KEEPER } }));
  const hashTo = (hash: string): Promise<void> => new Promise<void>((r) => {
    const on = (e: HashChangeEvent): void => {
      if (!e.newURL.endsWith(hash)) return;
      window.removeEventListener('hashchange', on);
      r();
    };
    window.addEventListener('hashchange', on);
  });
  /** Where Places → `name` (in the current area) puts the keeper, from anywhere else. */
  const placesStand = async (name: string): Promise<string> => {
    act(() => {
      panel.value = null;
      keeper.value = walkerAt(KEEPER_START);
    });
    await frames(30);
    fireEvent.click(bar().getByRole('button', { name: 'Places' }));
    fireEvent.click(within(screen.getByRole('region', { name: 'Places' })).getByRole('button', { name }));
    await frames(50);
    return at();
  };

  beforeEach(() => {
    area.value = 'yard';
  });
  afterEach(() => {
    area.value = 'yard';
  });

  test('#/meadow opens the world in the meadow at the yard-gate arrival', async () => {
    await freshCoop();
    await keeperMade();
    await openAt('#/meadow');
    await frames(50);
    expect(world()).not.toBeNull();
    expect(area.value).toBe('meadow');
    expect(canvas().dataset.area).toBe('meadow');
    const arrive = arrivalFrom('meadow', 'yard');
    expect(at()).toBe(`${arrive.tx},${arrive.ty}`);
    expect(keeper.value.path).toEqual([]);
    expect(panel.value).toBeNull();
    // The address settles on the world's own.
    expect(location.hash).toBe('#/');
  });

  test('#/kitchen opens the yard at the pot with its panel', async () => {
    await freshCoop();
    await keeperMade();
    area.value = 'meadow';
    await openAt('#/kitchen');
    await frames(50);
    expect(area.value).toBe('yard');
    expect(canvas().dataset.area).toBe('yard');
    expect(panel.value).toEqual({ kind: 'pot' });
    const pot = within(screen.getByRole('region', { name: 'Cooking pot' }));
    expect(pot.getByRole('heading', { name: 'Stash' })).toBeTruthy();
    expect(pot.getByRole('heading', { name: 'Cookbook' })).toBeTruthy();
    const stand = at();
    expect(location.hash).toBe('#/');
    // The same spot Places → Cooking pot jumps to.
    expect(await placesStand('Cooking pot')).toBe(stand);
    expect(panel.value).toEqual({ kind: 'pot' });
  });

  test('#/decorate opens the decorate list', async () => {
    await freshCoop();
    await keeperMade();
    area.value = 'meadow';
    await openAt('#/decorate');
    await frames(50);
    expect(area.value).toBe('yard');
    expect(panel.value).toEqual({ kind: 'decorate' });
    const list = within(screen.getByRole('region', { name: 'Decorate' }));
    expect(within(list.getByRole('group', { name: 'Spots' })).getAllByRole('button')).toHaveLength(10);
    // From the Meadow the keeper came in by the gate, on the Yard's arrival tile.
    const arrive = arrivalFrom('yard', 'meadow');
    expect(at()).toBe(`${arrive.tx},${arrive.ty}`);
    expect(location.hash).toBe('#/');
  });

  test('#/festival opens the stall', async () => {
    await boot(testEnv(WED, 3));
    await createCoop('Moon barn');
    onboarding.value = false;
    await keeperMade();
    await openAt('#/festival');
    await frames(50);
    expect(area.value).toBe('meadow');
    expect(canvas().dataset.area).toBe('meadow');
    expect(panel.value).toEqual({ kind: 'stall' });
    const stall = screen.getByRole('region', { name: 'Snuggle Festival' });
    expect(stall.querySelectorAll('ul.festival-steps li')).toHaveLength(3);
    const stand = at();
    expect(location.hash).toBe('#/');
    // The same spot Places → Festival stall jumps to.
    expect(await placesStand('Festival stall')).toBe(stand);
    expect(panel.value).toEqual({ kind: 'stall' });
  });

  test('the intent applies once: a later #/ opens the yard as left', async () => {
    await freshCoop();
    await keeperMade();
    await openAt('#/kitchen');
    await frames(50);
    expect(panel.value).toEqual({ kind: 'pot' });
    fireEvent.click(within(screen.getByRole('region', { name: 'Cooking pot' })).getByRole('button', { name: 'Close' }));
    expect(panel.value).toBeNull();
    // Walk off somewhere, leave the world, and come back to #/.
    act(() => {
      keeper.value = walkerAt(KEEPER_START);
    });
    await frames(30);
    const left = at();
    act(() => navigate('#/settings'));
    expect(world()).toBeNull();
    act(() => navigate('#/'));
    await frames(50);
    expect(world()).not.toBeNull();
    expect(panel.value).toBeNull();
    expect(area.value).toBe('yard');
    expect(at()).toBe(left);
    // A fresh mount at #/ (a reload of the address) does not apply it either.
    cleanup();
    render(<App />);
    await frames(50);
    expect(panel.value).toBeNull();
    expect(at()).toBe(left);
  });

  test('Back after an intent route does not reapply it', async () => {
    await freshCoop();
    await keeperMade();
    await openAt('#/settings');
    expect(screen.getByRole('heading', { level: 2, name: 'Settings' })).toBeTruthy();
    // A link (or bookmark) to the old Kitchen address.
    const landed = hashTo('#/kitchen');
    location.hash = '#/kitchen';
    await landed;
    await frames(50);
    expect(panel.value).toEqual({ kind: 'pot' });
    // The old address was replaced, not stacked: Back from here leaves the world.
    expect(location.hash).toBe('#/');
    fireEvent.click(within(screen.getByRole('region', { name: 'Cooking pot' })).getByRole('button', { name: 'Close' }));
    const back = hashTo('#/settings');
    history.back();
    await back;
    await frames(50);
    expect(screen.getByRole('heading', { level: 2, name: 'Settings' })).toBeTruthy();
    expect(panel.value).toBeNull();
    // Forward again lands on the world as it was left, with no panel reopened.
    const forward = hashTo('#/');
    history.forward();
    await forward;
    await frames(50);
    expect(world()).not.toBeNull();
    expect(panel.value).toBeNull();
    expect(location.hash).toBe('#/');
  });
});

describe('WorldScreen: painting ahead (final review fixes)', () => {
  const keeperMade = () => runOp((c) => ({ ok: true, coop: { ...c, keeper: DEFAULT_KEEPER } }));
  const real = vi.mocked(warmFrame).getMockImplementation()!;

  afterEach(() => {
    vi.mocked(warmFrame).mockImplementation(real);
    area.value = 'yard';
  });

  test("holds the canvas's last frame while the area's pictures are painted in slices, then draws it", async () => {
    await freshCoop();
    await keeperMade();
    vi.mocked(warmFrame).mockReturnValueOnce(false).mockReturnValueOnce(false).mockReturnValueOnce(true);
    vi.mocked(drawWorldFrame).mockClear();
    show();
    expect(warmFrame).toHaveBeenCalledTimes(1);
    expect(drawWorldFrame).not.toHaveBeenCalled();
    await frames(16);
    expect(warmFrame).toHaveBeenCalledTimes(2);
    expect(drawWorldFrame).not.toHaveBeenCalled();
    await frames(16);
    expect(drawWorldFrame).toHaveBeenCalledTimes(1);
    expect(vi.mocked(warmFrame).mock.calls[0]![0]).toBe(AREAS.yard);
  });

  test("waits on a gate until the next area's pictures are painted, then goes", async () => {
    await freshCoop();
    await keeperMade();
    keeper.value = walkerAt({ tx: 22, ty: 9 });
    let held = 0;
    const whileHeld: string[] = [];
    vi.mocked(warmFrame).mockImplementation((a, ...rest) => {
      if (a.key === 'meadow' && held < 3) {
        held++;
        const k = tileAt(keeper.peek().pos);
        whileHeld.push(`${area.peek()} ${k.tx},${k.ty}`);
        return false;
      }
      return real(a, ...rest);
    });
    show();
    await frames(50);
    keeper.value = startWalk(keeper.value, [{ tx: 23, ty: 9 }]);
    await frames(1000);
    expect(whileHeld).toEqual(['yard 23,9', 'yard 23,9', 'yard 23,9']);
    expect(area.value).toBe('meadow');
    expect(at()).toBe('1,9');
  });

  test('after the first frame, paints the other areas ahead in idle time; unmounting cancels it', async () => {
    const queue: (() => void)[] = [];
    vi.stubGlobal('requestIdleCallback', vi.fn((cb: () => void) => queue.push(cb)));
    vi.stubGlobal('cancelIdleCallback', vi.fn());
    try {
      await freshCoop();
      await keeperMade();
      clearPictures();
      vi.mocked(warmFrame).mockReturnValueOnce(false).mockReturnValueOnce(true);
      show();
      expect(requestIdleCallback).not.toHaveBeenCalled(); // no frame drawn yet
      await frames(16);
      expect(requestIdleCallback).toHaveBeenCalledTimes(1);
      const season = seasonLook(coop.value!.settings, now());
      const d = softDensity();
      expect(groundReady(AREAS.meadow, season, d)).toBe(false);
      for (let i = 0; i < 100 && queue.length; i++) queue.shift()!();
      expect(queue).toHaveLength(0); // ran out
      expect(groundReady(AREAS.meadow, season, d)).toBe(true);
      expect(groundReady(AREAS.orchard, season, d)).toBe(true);
      // a new area kicks it again (the Yard is now the one to paint ahead); unmounting cancels the slice it waits for
      clearPictures('ground:yard');
      act(() => goToArea('meadow'));
      await frames(50);
      expect(queue).toHaveLength(1);
      cleanup();
      // Preact runs an unmounted component's effect cleanups after the next paint
      await waitFor(() => expect(cancelIdleCallback).toHaveBeenCalled());
    } finally {
      vi.unstubAllGlobals();
    }
  });

  test('draws at the new density when the device pixel ratio changes, and listens again at the new ratio', async () => {
    const listeners: { query: string; fn: () => void }[] = [];
    vi.stubGlobal('matchMedia', vi.fn((query: string) => ({
      matches: false, media: query,
      addEventListener: (_: string, fn: () => void) => listeners.push({ query, fn }),
      removeEventListener: (_: string, fn: () => void) => listeners.splice(listeners.findIndex((l) => l.fn === fn), 1),
    })));
    Object.defineProperty(window, 'devicePixelRatio', { configurable: true, value: 1 });
    try {
      await freshCoop();
      await keeperMade();
      show();
      await frames(50);
      expect(canvas().width).toBe(VIEW.w);
      const watch = listeners.filter((l) => l.query.startsWith('(resolution'));
      expect(watch.map((l) => l.query)).toEqual(['(resolution: 1dppx)']);
      Object.defineProperty(window, 'devicePixelRatio', { configurable: true, value: 2 });
      act(() => watch[0]!.fn());
      await frames(50);
      expect(canvas().width).toBe(VIEW.w * 2);
      expect(listeners.filter((l) => l.query.startsWith('(resolution')).map((l) => l.query)).toEqual(['(resolution: 2dppx)']);
    } finally {
      vi.unstubAllGlobals();
      Object.defineProperty(window, 'devicePixelRatio', { configurable: true, value: 1 });
    }
  });
});
