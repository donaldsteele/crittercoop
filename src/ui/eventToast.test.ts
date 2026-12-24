// The event toast's words and sounds, ported from the retired Coop screen's tests (v0.19.0). The cases that need a
// rendered screen render the App at home, which is the world now.
import { act, cleanup, render, screen, waitFor } from '@testing-library/preact';
import { h } from 'preact';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clear } from 'idb-keyval';
import { sfx } from '../audio/sfx';
import { testEnv } from '../core/env';
import type { PetEntry } from '../core/types';
import { DRIFT_TRAITS, TUNING } from '../data';
import { resetSaveStore, saveStore } from '../store/db';
import { App } from './App';
import { eventSound, eventText } from './eventToast';
import { boot, coop, createCoop, lastEvents, onboarding, resetState, runOp, runTick } from './state';
import { keeper, panel, worldStatus } from './world/worldState';
import { walkerAt } from '../world/walker';
import { KEEPER_START } from '../world/yard';

const T0 = Date.UTC(2026, 2, 14);

/** The event toast; other status lines (always mounted, often empty) share its role. */
const findToast = (): Promise<HTMLElement> =>
  waitFor(() => {
    const t = document.querySelector<HTMLElement>('p.toast[role="status"]');
    if (!t) throw new Error('no toast');
    return t;
  });
const queryToast = (): HTMLElement | null => document.querySelector<HTMLElement>('p.toast[role="status"]');

const app = () => render(h(App, null));

beforeEach(async () => {
  vi.restoreAllMocks();
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null); // jsdom has no canvas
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
  resetState();
});

describe('eventToast', () => {
  /** Boot with a hatched starter whose Coop time is 1 minute short of growing up, plus a copy of it per extra name. */
  async function nearlyGrown(extra: string[] = []) {
    const env = testEnv(T0, 3);
    await boot(env);
    await createCoop('Moon barn');
    env.advance(TUNING.hatchMs);
    await runTick();
    onboarding.value = false;
    await runOp((c) => {
      const [id, entry] = Object.entries(c.pets)[0]!;
      const baby: PetEntry = { ...entry, pet: { ...entry.pet, coopAgeMs: TUNING.babyToAdultMs - 60_000 } };
      const pets: Record<string, PetEntry> = { [id]: baby };
      extra.forEach((name, i) => {
        const copyId = `${'0'.repeat(11)}${i + 1}`;
        pets[copyId] = { ...baby, pet: { ...baby.pet, id: copyId, name } };
      });
      return { ok: true, coop: { ...c, pets } };
    });
    return env;
  }

  it('a pet growing up shows "<name> grew up!"', async () => {
    const env = await nearlyGrown();
    const pet = Object.values(coop.value!.pets)[0]!.pet;
    app();
    const play = vi.spyOn(sfx, 'play');
    env.advance(2 * 60_000);
    await act(async () => {
      await runTick();
    });
    expect(await screen.findByText(`${pet.name} grew up!`)).toBeTruthy();
    expect(coop.value!.pets[pet.id]!.pet.stage).toBe('adult');
    expect(play).toHaveBeenCalledWith('grow');
    expect(play).not.toHaveBeenCalledWith('feed');
  });

  it('two pets growing on one tick are both named', async () => {
    const env = await nearlyGrown(['Bean']);
    const pet = Object.values(coop.value!.pets).find((e) => e.pet.name !== 'Bean')!.pet;
    app();
    env.advance(2 * 60_000);
    await act(async () => {
      await runTick();
    });
    const toast = await findToast();
    expect(toast.textContent).toContain(`${pet.name} grew up!`);
    expect(toast.textContent).toContain('Bean grew up!');
  });

  it('a mixed batch plays the most notable sound', () => {
    const p = 'aaaaaaaaaaaa';
    const grew = { type: 'grew', petId: p } as const;
    const drifted = { type: 'drifted', petId: p, from: 0, to: DRIFT_TRAITS.aloof.id } as const;
    const ranAway = { type: 'ran-away', petId: p } as const;
    expect(eventSound([drifted, grew])).toBe('grow');
    expect(eventSound([ranAway, grew])).toBe('grow');
    expect(eventSound([{ type: 'hatched', petId: p, place: 'coop' }, grew])).toBe('hatch');
    expect(eventSound([drifted, ranAway])).toBe('error');
    expect(eventSound([drifted, { type: 'returned', petId: p, reportId: 'r', kind: 'search' }])).toBe('return');
    expect(eventSound([drifted])).toBe('tap');
    expect(eventSound([{ type: 'treat', foodId: 1 }])).toBe('feed');
    expect(eventText({ type: 'treat', foodId: 1 }, {} as never)).toBe('A snack arrived: Glowberry!');
  });

  it('a drift event shows the aloof line', async () => {
    const env = testEnv(T0, 3);
    await boot(env);
    await createCoop('Moon barn');
    env.advance(TUNING.hatchMs);
    await runTick();
    onboarding.value = false;
    const pet = Object.values(coop.value!.pets)[0]!.pet;
    app();
    const play = vi.spyOn(sfx, 'play');
    act(() => {
      lastEvents.value = [{ type: 'drifted', petId: pet.id, from: pet.genes.traits[0]!, to: DRIFT_TRAITS.aloof.id }];
    });
    expect(await screen.findByText(`${pet.name} seems a little aloof lately.`)).toBeTruthy();
    expect(play).toHaveBeenCalledWith('tap');
  });

  it('a hybrid hatching shows the brand-new line', async () => {
    const env = testEnv(T0, 3);
    await boot(env);
    await createCoop('Moon barn');
    env.advance(TUNING.hatchMs);
    await runTick();
    onboarding.value = false;
    const starter = coop.value!.eggs.length;
    expect(starter).toBe(0);
    await runOp((c) => {
      const egg = {
        id: '00000000000e', speciesId: 13, parents: [], hatchSeed: 7, incubating: true,
        hatchAt: env.now() + 60_000, arrivedAt: env.now(), origin: { coopId: c.coopId, coopName: c.coopName, how: 'hatched' as const },
      };
      return { ok: true, coop: { ...c, eggs: [egg] } };
    });
    app();
    await findToast(); // the starter's hatch toast
    env.advance(2 * 60_000);
    await act(async () => {
      await runTick();
    });
    const hybrid = Object.values(coop.value!.pets).find((e) => e.pet.genes.speciesId === 13)!.pet;
    await waitFor(() => expect(queryToast()?.textContent).toContain(`${hybrid.name} hatched! It's a brand-new Emberfox.`));
  });

  it('a hybrid hatching into the Meadow keeps the Meadow line', async () => {
    await boot(testEnv(T0, 3));
    await createCoop('Moon barn');
    const c = coop.value!;
    const entry = { pet: { id: 'b00000000001', genes: { speciesId: 13 }, name: 'Blaze' } } as unknown as PetEntry;
    // The hatch registered Blaze already, so Blaze is still the first Emberfox.
    const blaze = { shortId: 'b0000000', name: 'Blaze', speciesId: 13, parents: [] };
    const withPet = { ...c, pets: { p: entry }, registry: { b0000000: blaze } };
    expect(eventText({ type: 'hatched', petId: 'p', place: 'meadow' }, withPet)).toBe(
      "Blaze hatched! It's a brand-new Emberfox. The coop is full, so they're resting in the Meadow.",
    );
    const plain = { ...withPet, pets: { p: { pet: { genes: { speciesId: 1 }, name: 'Pip' } } as unknown as PetEntry } };
    expect(eventText({ type: 'hatched', petId: 'p', place: 'coop' }, plain)).toBe('Pip hatched!');
  });

  it('a hybrid whose species the coop has known before is not brand-new', async () => {
    await boot(testEnv(T0, 3));
    await createCoop('Moon barn');
    const c = coop.value!;
    const entry = { pet: { id: 'b00000000001', genes: { speciesId: 13 }, name: 'Blaze' } } as unknown as PetEntry;
    const registry = {
      b0000000: { shortId: 'b0000000', name: 'Blaze', speciesId: 13, parents: [] },
      c0000000: { shortId: 'c0000000', name: 'Ember', speciesId: 13, parents: [] }, // a friend's, or one who left
    };
    expect(eventText({ type: 'hatched', petId: 'p', place: 'coop' }, { ...c, pets: { p: entry }, registry })).toBe(
      "Blaze hatched! It's an Emberfox!",
    );
  });

  it('the snack toast names the extra: "A snack arrived: Glowberry, and a Chestnut for winter!"', () => {
    expect(eventText({ type: 'treat', foodId: 1, extra: 14 }, {} as never)).toBe('A snack arrived: Glowberry, and a Chestnut for winter!');
    expect(eventText({ type: 'treat', foodId: 1 }, {} as never)).toBe('A snack arrived: Glowberry!');
  });

  it('the snack toast with a decor piece says "A snack arrived: Glowberry! A Snowman came too, for the yard!"', () => {
    expect(eventText({ type: 'treat', foodId: 1, decor: 12 }, {} as never)).toBe('A snack arrived: Glowberry! A Snowman came too, for the yard!');
    expect(eventText({ type: 'treat', foodId: 1, extra: 14, decor: 12 }, {} as never)).toBe('A snack arrived: Glowberry, and a Chestnut for winter! A Snowman came too, for the yard!');
    expect(eventText({ type: 'treat', foodId: 1, decor: 999 }, {} as never)).toBe('A snack arrived: Glowberry!');
  });
});
