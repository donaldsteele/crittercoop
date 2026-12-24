import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/preact';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clear } from 'idb-keyval';
import { sfx } from '../../audio/sfx';
import { testEnv } from '../../core/env';
import { startExpedition } from '../../core/expeditionOps';
import type { PetEntry } from '../../core/types';
import { DRIFT_TRAITS, TUNING } from '../../data';
import { resetSaveStore, saveStore } from '../../store/db';
import { App } from '../App';
import * as festivalArt from '../../render/festivalArt';
import * as scenery from '../../render/scenery';
import * as decorArt from '../../render/decorArt';
import { navigate } from '../router';
import { noteFestival } from '../../core/festival';
import { eventSound, eventText } from '../eventToast';
import { dayIndex } from '../../core/day';
import { rollGoals } from '../../core/goals';
import { getGoal } from '../../data';
import { bondToast, boot, coop, createCoop, goalToast, lastEvents, onboarding, resetState, runOp, runTick } from '../state';

// Pass through to the real drawing, but let a test see which festival key the Scene asked for.
vi.mock('../../render/festivalArt', async (orig) => {
  const m = await orig<typeof import('../../render/festivalArt')>();
  return { ...m, drawFestivalDeco: vi.fn(m.drawFestivalDeco) };
});

vi.mock('../../render/decorArt', async (orig) => {
  const m = await orig<typeof import('../../render/decorArt')>();
  return { ...m, drawBackDecor: vi.fn(m.drawBackDecor) };
});

vi.mock('../../render/scenery', async (orig) => {
  const m = await orig<typeof import('../../render/scenery')>();
  return { ...m, drawSeasonSky: vi.fn(m.drawSeasonSky) };
});

const T0 = Date.UTC(2026, 2, 14);
/** Wednesday 2026-12-23 12:00 UTC: week 2973, the Snuggle Festival, in every time zone. */
const WED = Date.UTC(2026, 11, 23, 12);

/** The event toast; other status lines (always mounted, often empty) share its role. */
const findToast = (): Promise<HTMLElement> =>
  waitFor(() => {
    const t = document.querySelector<HTMLElement>('p.toast[role="status"]');
    if (!t) throw new Error('no toast');
    return t;
  });
const queryToast = (): HTMLElement | null => document.querySelector<HTMLElement>('p.toast[role="status"]');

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

describe('CoopScreen', () => {
  it('shows the chosen title under the coop name, and nothing for an unearned or unknown title', async () => {
    await boot(testEnv(T0, 3));
    await createCoop('Moon barn');
    onboarding.value = false;
    render(<App />);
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

  it('has a Kitchen button next to Journal', async () => {
    await boot(testEnv(T0, 3));
    await createCoop('Moon barn');
    onboarding.value = false;
    render(<App />);
    expect(screen.getByRole('link', { name: 'Kitchen' }).getAttribute('href')).toBe('#/kitchen');
  });

  it('shows a hatching egg, then a toast and the pet, which opens its page', async () => {
    const env = testEnv(T0, 3);
    await boot(env);
    await createCoop('Moon barn');
    onboarding.value = false;
    render(<App />);
    expect(screen.getByRole('heading', { name: 'Moon barn' })).toBeTruthy();
    expect(screen.getByText('Egg hatches in 10:00')).toBeTruthy();
    env.advance(TUNING.hatchMs);
    await act(async () => {
      await runTick();
    });
    const pet = Object.values(coop.value!.pets)[0]!.pet;
    expect(await screen.findByText(`${pet.name} hatched!`)).toBeTruthy();
    expect(screen.queryByText(/Egg hatches/)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: pet.name }));
    await waitFor(() => expect(location.hash).toBe(`#/pet/${pet.id}`));
  });

  it('keeps the event, Bond and goal toasts in the one toast stack', async () => {
    const env = testEnv(T0, 3);
    await boot(env);
    await createCoop('Moon barn');
    onboarding.value = false;
    render(<App />);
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

  it('rolls fresh goals when the day turns over on an open screen', async () => {
    const env = testEnv(T0, 3);
    await boot(env);
    await createCoop('Moon barn');
    onboarding.value = false;
    render(<App />);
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

  it('waiting eggs show in the basket badge', async () => {
    const env = testEnv(T0, 3);
    await boot(env);
    await createCoop('Moon barn');
    onboarding.value = false;
    await runOp((c) => {
      const egg = c.eggs[0]!;
      const waiting = (n: number) => ({ ...egg, id: `${'0'.repeat(11)}${n}`, incubating: false, hatchAt: undefined });
      return { ok: true, coop: { ...c, eggs: [egg, waiting(1), waiting(2)] } };
    });
    render(<App />);
    expect(screen.getByText('Basket: 2 eggs')).toBeTruthy();
  });

  it('the sound toggle flips settings.muted', async () => {
    await boot(testEnv(T0, 3));
    await createCoop('Moon barn');
    onboarding.value = false;
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'Sound on' }));
    await waitFor(() => expect(coop.value!.settings.muted).toBe(true));
    expect(screen.getByRole('button', { name: 'Sound off' })).toBeTruthy();
  });

  it('an away pet leaves the scene, its chip counts down, and its return brings a toast and the report', async () => {
    const env = testEnv(T0, 3);
    await boot(env);
    await createCoop('Moon barn');
    env.advance(TUNING.hatchMs);
    await runTick();
    onboarding.value = false;
    const pet = Object.values(coop.value!.pets)[0]!.pet;
    render(<App />);
    expect(screen.getByRole('img', { name: `The coop, with ${pet.name}` })).toBeTruthy();
    await act(async () => {
      await runOp((c, e) => startExpedition(c, pet.id, 1, e));
    });
    expect(screen.getByRole('img', { name: 'The coop' })).toBeTruthy();
    expect(screen.queryByRole('img', { name: new RegExp(pet.name) })).toBeNull();
    expect(screen.getByRole('button', { name: new RegExp(`^${pet.name} · back in \\d+:\\d\\d$`) })).toBeTruthy();

    env.advance(coop.value!.pets[pet.id]!.life.away!.endsAt - env.now());
    await act(async () => {
      await runTick();
    });
    expect(await screen.findByText(`${pet.name} is back from Mossy Woods!`)).toBeTruthy();
    expect(screen.getByRole('heading', { name: `${pet.name} is back!` })).toBeTruthy();
    expect(screen.getByRole('img', { name: `The coop, with ${pet.name}` })).toBeTruthy();
  });

  it('a pet that ran away leaves a note chip', async () => {
    const env = testEnv(T0, 3);
    await boot(env);
    await createCoop('Moon barn');
    env.advance(TUNING.hatchMs);
    await runTick();
    onboarding.value = false;
    const pet = Object.values(coop.value!.pets)[0]!.pet;
    env.advance(TUNING.runawayAfterMs + 1000);
    await runTick();
    render(<App />);
    expect(coop.value!.pets[pet.id]!.life.ranAwayAt).toBeDefined();
    expect(screen.getByRole('link', { name: `${pet.name}'s note` }).getAttribute('href')).toBe(`#/note/${pet.id}`);
    expect(screen.getByRole('img', { name: 'The coop' })).toBeTruthy();
  });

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
    render(<App />);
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
    render(<App />);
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
    render(<App />);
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
    render(<App />);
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
});

describe('CoopScreen: needs-you banner', () => {
  async function awayPet() {
    const env = testEnv(T0, 3);
    await boot(env);
    await createCoop('Moon barn');
    env.advance(TUNING.hatchMs);
    await runTick();
    onboarding.value = false;
    const pet = Object.values(coop.value!.pets)[0]!.pet;
    await runOp((c, e) => startExpedition(c, pet.id, 1, e));
    const away = coop.value!.pets[pet.id]!.life.away!;
    return { env, pet, away };
  }

  it('shows only while an encounter is open, and links to the Quest screen', async () => {
    const { env, pet, away } = await awayPet();
    render(<App />);
    expect(screen.queryByText(`${pet.name} needs you!`)).toBeNull();
    const live = document.querySelector('.visually-hidden[role="status"]')!;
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
    await act(async () => {
      env.advance(away.endsAt - env.now());
      await runTick();
    });
    expect(screen.queryByText(`${pet.name} needs you!`)).toBeNull();
    expect(live.isConnected).toBe(true);
  });
});

describe('CoopScreen festival', () => {
  async function fairCoop(): Promise<void> {
    await boot(testEnv(WED, 3));
    await createCoop('Moon barn');
    onboarding.value = false;
  }

  it('shows "This week: Snuggle Festival · 0/3" on a fixed Wednesday of week 2973 and the link opens #/festival', async () => {
    await fairCoop();
    render(<App />);
    const heading = screen.getByRole('heading', { name: 'This week: Snuggle Festival · 0/3' });
    const card = heading.closest('section')!;
    expect(card.textContent).toContain('A slow, cozy week of cuddles, snacks and early nights.');
    // Just before the goals card.
    expect(card.nextElementSibling?.className).toContain('goals-card');
    const link = screen.getByRole('link', { name: 'See the festival' });
    expect(link.getAttribute('href')).toBe('#/festival');
    fireEvent.click(link);
    location.hash = '#/festival';
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Snuggle Festival', level: 2 })).toBeTruthy());
  });

  it('Coop card shows the step count from stored progress and "Done!" when done', async () => {
    await fairCoop();
    await runOp((c) => ({ ok: true, coop: noteFestival(c, Array.from({ length: 8 }, () => 'feed' as const), WED) }));
    render(<App />);
    expect(screen.getByRole('heading', { name: 'This week: Snuggle Festival · 1/3' })).toBeTruthy();
    await act(async () => {
      await runOp((c) => ({ ok: true, coop: noteFestival(c, [...Array.from({ length: 10 }, () => 'pat' as const), 'tuck', 'tuck'], WED) }));
    });
    expect(screen.getByRole('heading', { name: 'This week: Snuggle Festival · Done!' })).toBeTruthy();
  });

  it("passes the week's festival key to Scene", async () => {
    await fairCoop();
    const stub = new Proxy({}, { get: (t: Record<string, unknown>, k: string) => (k in t ? t[k] : () => ({ addColorStop() {} })), set: (t: Record<string, unknown>, k: string, v) => ((t[k] = v), true) });
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(stub as unknown as CanvasRenderingContext2D);
    const spy = vi.mocked(festivalArt.drawFestivalDeco);
    spy.mockClear();
    render(<App />);
    expect(spy).toHaveBeenCalled();
    expect(spy.mock.calls.every((a) => a[1] === 'snuggle-festival')).toBe(true);
  });
});

describe('CoopScreen seasons', () => {
  const stub = (): CanvasRenderingContext2D =>
    new Proxy({}, { get: (t: Record<string, unknown>, k: string) => (k in t ? t[k] : () => ({ addColorStop() {} })), set: (t: Record<string, unknown>, k: string, v) => ((t[k] = v), true) }) as unknown as CanvasRenderingContext2D;

  it('the snack toast names the extra: "A snack arrived: Glowberry, and a Chestnut for winter!"', () => {
    expect(eventText({ type: 'treat', foodId: 1, extra: 14 }, {} as never)).toBe('A snack arrived: Glowberry, and a Chestnut for winter!');
    expect(eventText({ type: 'treat', foodId: 1 }, {} as never)).toBe('A snack arrived: Glowberry!');
  });

  it('Coop passes seasonLook to Scene, and nothing when seasons are off', async () => {
    await boot(testEnv(WED, 3));
    await createCoop('Moon barn');
    onboarding.value = false;
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(stub());
    const spy = vi.mocked(scenery.drawSeasonSky);
    spy.mockClear();
    render(<App />);
    expect(spy).toHaveBeenCalled();
    expect(spy.mock.calls.every((a) => a[1] === 'winter')).toBe(true);
    cleanup();
    await runOp((c) => ({ ok: true, coop: { ...c, settings: { ...c.settings, seasons: { south: false, off: true } } } }));
    spy.mockClear();
    render(<App />);
    expect(spy).toHaveBeenCalled();
    expect(spy.mock.calls.every((a) => a[1] === undefined)).toBe(true);
  });
});

describe('CoopScreen decor', () => {
  const stub = (): CanvasRenderingContext2D =>
    new Proxy({}, { get: (t: Record<string, unknown>, k: string) => (k in t ? t[k] : () => ({ addColorStop() {} })), set: (t: Record<string, unknown>, k: string, v) => ((t[k] = v), true) }) as unknown as CanvasRenderingContext2D;

  it('the Decorate button is in the page body, not in the header, and opens #/decorate', async () => {
    await boot(testEnv(T0, 3));
    await createCoop('Moon barn');
    onboarding.value = false;
    navigate('#/');
    render(<App />);
    const button = screen.getByRole('button', { name: 'Decorate' });
    expect(button.closest('header')).toBeNull();
    expect(button.closest('main')).toBeTruthy();
    // Just under the scene panel.
    expect(button.previousElementSibling?.classList.contains('scene-panel')).toBe(true);
    fireEvent.click(button);
    expect(location.hash).toBe('#/decorate');
    expect(await screen.findByRole('heading', { name: 'Decorate the coop' })).toBeTruthy();
  });

  it('Coop passes yardPlacements to Scene', async () => {
    await boot(testEnv(T0, 3));
    await createCoop('Moon barn');
    onboarding.value = false;
    // Slot 1 holds a ground piece, so yardPlacements drops it.
    await runOp((c) => ({ ok: true, coop: { ...c, decor: { 6: 1 }, yard: { 0: 6, 1: 2, 2: 1 } } }));
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(stub());
    const spy = vi.mocked(decorArt.drawBackDecor);
    spy.mockClear();
    render(<App />);
    expect(spy).toHaveBeenCalled();
    expect(spy.mock.calls.every((a) => JSON.stringify(a[1]) === JSON.stringify([{ slot: 0, decorId: 6 }, { slot: 2, decorId: 1 }]))).toBe(true);
  });

  it('the snack toast with a decor piece says "A snack arrived: Glowberry! A Snowman came too, for the yard!"', () => {
    expect(eventText({ type: 'treat', foodId: 1, decor: 12 }, {} as never)).toBe('A snack arrived: Glowberry! A Snowman came too, for the yard!');
    expect(eventText({ type: 'treat', foodId: 1, extra: 14, decor: 12 }, {} as never)).toBe('A snack arrived: Glowberry, and a Chestnut for winter! A Snowman came too, for the yard!');
    expect(eventText({ type: 'treat', foodId: 1, decor: 999 }, {} as never)).toBe('A snack arrived: Glowberry!');
  });
});
