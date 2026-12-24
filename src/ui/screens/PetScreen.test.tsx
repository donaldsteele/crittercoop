import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/preact';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clear } from 'idb-keyval';
import { sfx } from '../../audio/sfx';
import { testEnv } from '../../core/env';
import { startExpedition } from '../../core/expeditionOps';
import * as bondOps from '../../core/bondOps';
import * as trinketOps from '../../core/trinketOps';
import type { PetEntry } from '../../core/types';
import { DISHES, DRIFT_TRAITS, FOODS, GAMES, TUNING } from '../../data';
import { resetSaveStore, saveStore } from '../../store/db';
import { App } from '../App';
import { navigate } from '../router';
import { boot, coop, createCoop, lastEvents, now, onboarding, resetState, runOp, runTick } from '../state';

const T0 = Date.UTC(2026, 2, 14);
const HOUR = 3_600_000;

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

/** Boot, hatch the starter pet, let `hours` pass and open its page. */
async function openPet(hours = 6) {
  const env = testEnv(T0, 3);
  await boot(env);
  await createCoop('Moon barn');
  env.advance(TUNING.hatchMs);
  await runTick();
  onboarding.value = false;
  env.advance(hours * HOUR);
  const id = Object.keys(coop.value!.pets)[0]!;
  navigate(`#/pet/${id}`);
  render(<App />);
  return { env, id, pet: coop.value!.pets[id]!.pet };
}

const filled = (label: string): number =>
  screen.getByRole('meter', { name: label }).querySelectorAll('.on').length;
const speech = (): HTMLElement => screen.getByTestId('speech');

/** Give the open pet some treats, an Energy level, and optionally put it to sleep or change what it hates. */
function setUp(id: string, over: { treats: Record<number, number>; energy?: number; sleeping?: boolean; hated?: number }) {
  const c = coop.value!;
  const e = c.pets[id]!;
  coop.value = {
    ...c,
    treats: over.treats,
    pets: {
      ...c.pets,
      [id]: {
        pet: { ...e.pet, genes: { ...e.pet.genes, hatedFood: over.hated ?? 99 } },
        life: {
          ...e.life, updatedAt: now(), sleeping: over.sleeping ?? false, treats: undefined,
          needs: { ...e.life.needs, energy: over.energy ?? 50 },
        },
      },
    },
  };
}
const energy = (id: string): number => coop.value!.pets[id]!.life.needs.energy;

describe('PetScreen treats', () => {
  it('lists a treat with its name, count and Energy gain', async () => {
    const { id } = await openPet();
    setUp(id, { treats: { 1: 1 } });
    fireEvent.click(screen.getByRole('button', { name: 'Feed' }));
    expect(await screen.findByRole('button', { name: 'Berry Tart ×1 · +40 Energy' })).toBeTruthy();
  });

  it('a hated ingredient disables the treat and says the pet won\'t eat it', async () => {
    const { id, pet } = await openPet();
    const dish = DISHES.find((d) => true)!;
    setUp(id, { treats: { [dish.id]: 1 }, hated: Number(Object.keys(dish.ingredients)[0]) });
    fireEvent.click(screen.getByRole('button', { name: 'Feed' }));
    const b = await screen.findByRole<HTMLButtonElement>('button', { name: `${dish.name} ×1 · ${pet.name} won't eat this` });
    expect(b.disabled).toBe(true);
  });

  it('a rested pet is not tired and refuses', async () => {
    const { id, pet } = await openPet();
    setUp(id, { treats: { 1: 1 }, energy: 100 });
    fireEvent.click(screen.getByRole('button', { name: 'Feed' }));
    const b = await screen.findByRole<HTMLButtonElement>('button', { name: `Berry Tart ×1 · ${pet.name} isn't tired` });
    expect(b.disabled).toBe(true);
  });

  it('picking a treat raises Energy, uses it up and shows the perky line', async () => {
    const { id } = await openPet();
    setUp(id, { treats: { 1: 1 } });
    fireEvent.click(screen.getByRole('button', { name: 'Feed' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Berry Tart ×1 · +40 Energy' }));
    await waitFor(() => expect(energy(id)).toBe(90));
    expect(coop.value!.treats![1]).toBe(0);
    await waitFor(() => expect(speech().dataset.context).toBe('perky'));
  });

  it('a sleeping pet can still be fed a treat, and wakes', async () => {
    const { id } = await openPet();
    setUp(id, { treats: { 1: 1 }, sleeping: true });
    const feed = screen.getByRole<HTMLButtonElement>('button', { name: 'Feed' });
    await waitFor(() => expect(feed.disabled).toBe(false));
    fireEvent.click(feed);
    expect(screen.getByRole<HTMLButtonElement>('button', { name: /Chow/ }).disabled).toBe(true);
    fireEvent.click(await screen.findByRole('button', { name: 'Berry Tart ×1 · +40 Energy' }));
    await waitFor(() => expect(coop.value!.pets[id]!.life.sleeping).toBe(false));
  });

  it('with no treats the picker points to the Kitchen', async () => {
    await openPet();
    coop.value = { ...coop.value!, inventory: {}, treats: {} };
    fireEvent.click(screen.getByRole('button', { name: 'Feed' }));
    expect(await screen.findByText('No treats yet. Cook some in the Kitchen.')).toBeTruthy();
  });
});

describe('PetScreen', () => {
  it('shows the name, species and size, a greeting and the trait card', async () => {
    const { pet } = await openPet();
    expect(screen.getByRole('button', { name: `Rename ${pet.name}` })).toBeTruthy();
    expect(speech().dataset.context).toBe('greet');
    expect(screen.getByText('Loves')).toBeTruthy();
    expect(screen.getByText(FOODS[pet.genes.favFood]!.name)).toBeTruthy();
    expect(screen.getByText('Fave game')).toBeTruthy();
    expect(screen.getByText(GAMES.find((g) => g.id === pet.genes.favGame)!.name)).toBeTruthy();
    expect(screen.getByRole('meter', { name: 'Fun' })).toBeTruthy();
    expect(screen.getByRole('meter', { name: 'Energy' })).toBeTruthy();
  });

  it('feeding Chow raises the hunger bar and updates speech', async () => {
    await openPet();
    const before = filled('Hunger');
    expect(before).toBeLessThan(8);
    fireEvent.click(screen.getByRole('button', { name: 'Feed' }));
    fireEvent.click(screen.getByRole('button', { name: 'Chow ∞' }));
    await waitFor(() => expect(filled('Hunger')).toBeGreaterThan(before));
    await waitFor(() => expect(speech().dataset.context).toBe('yum'));
    expect(speech().textContent).not.toBe('');
  });

  it('feeding the hated special shows a yuck line and leaves the count unchanged', async () => {
    const { pet } = await openPet();
    const hated = FOODS[pet.genes.hatedFood]!;
    const before = filled('Hunger');
    fireEvent.click(screen.getByRole('button', { name: 'Feed' }));
    fireEvent.click(screen.getByRole('button', { name: `${hated.name} ×2` }));
    await waitFor(() => expect(speech().dataset.context).toBe('yuck'));
    expect(coop.value!.inventory[hated.id]).toBe(2);
    expect(filled('Hunger')).toBe(before);
    fireEvent.click(screen.getByRole('button', { name: 'Feed' }));
    expect(screen.getByRole('button', { name: `${hated.name} ×2` })).toBeTruthy();
  });

  it('Rest puts the pet to sleep, disables Feed and Play, and Wake wakes it', async () => {
    const { id } = await openPet();
    fireEvent.click(screen.getByRole('button', { name: 'Rest' }));
    await waitFor(() => expect(coop.value!.pets[id]!.life.sleeping).toBe(true));
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Feed' }).disabled).toBe(true);
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Play' }).disabled).toBe(true);
    await waitFor(() => expect(speech().dataset.context).toBe('sleepy'));
    fireEvent.click(screen.getByRole('button', { name: 'Wake' }));
    await waitFor(() => expect(coop.value!.pets[id]!.life.sleeping).toBe(false));
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Play' }).disabled).toBe(false);
  });

  it('tapping the name renames the pet', async () => {
    const { id, pet } = await openPet();
    fireEvent.click(screen.getByRole('button', { name: `Rename ${pet.name}` }));
    const input = screen.getByLabelText<HTMLInputElement>('Pet name');
    fireEvent.input(input, { target: { value: 'Pip!' } });
    expect(input.value).toBe('Pip');
    fireEvent.submit(input.form!);
    await waitFor(() => expect(coop.value!.pets[id]!.pet.name).toBe('Pip'));
    expect(screen.getByRole('button', { name: 'Rename Pip' })).toBeTruthy();
  });

  it('To Meadow moves the pet and returns to the coop', async () => {
    const { id } = await openPet();
    fireEvent.click(screen.getByRole('button', { name: 'To Meadow' }));
    await waitFor(() => expect(location.hash).toBe('#/'));
    expect(coop.value!.pets[id]!.life.place).toBe('meadow');
    expect(await screen.findByRole('heading', { name: 'Moon barn' })).toBeTruthy();
  });

  it('a new speech line comes every 20 seconds', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    try {
      await openPet();
      expect(speech().dataset.context).toBe('greet');
      act(() => {
        vi.advanceTimersByTime(20_000);
      });
      expect(speech().dataset.context).not.toBe('greet');
    } finally {
      vi.useRealTimers();
    }
  });

  it('while away, Feed, Play, Rest, Spar, Quest and To Meadow are disabled, Share is enabled, and the spar reason reads "<name> is away exploring"', async () => {
    const { id, pet } = await openPet(0);
    await act(async () => {
      await runOp((c, e) => startExpedition(c, id, 1, e));
    });
    expect(await screen.findByText(`${pet.name} is exploring Mossy Woods.`)).toBeTruthy();
    expect(screen.queryByTestId('speech')).toBeNull();
    for (const name of ['Feed', 'Play', 'Rest', 'Spar', 'Quest', 'To Meadow', `Pat ${pet.name}`]) {
      expect(screen.getByRole<HTMLButtonElement>('button', { name }).disabled).toBe(true);
    }
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Share' }).disabled).toBe(false);
    expect(screen.getByText(`${pet.name} is away exploring`)).toBeTruthy();
    const countdown = screen.getByText(/^Back in \d+:\d\d$/);
    expect(countdown.closest('[aria-live]')).toBeNull();
    expect(screen.getByRole('list', { name: 'The trip so far' }).getAttribute('aria-live')).toBe('polite');
  });

  it('while an encounter is open, the trip panel links to the Quest screen to answer it', async () => {
    const { env, id, pet } = await openPet(0);
    await act(async () => {
      await runOp((c, e) => startExpedition(c, id, 1, e));
    });
    expect(await screen.findByText(`${pet.name} is exploring Mossy Woods.`)).toBeTruthy();
    expect(screen.queryByRole('link', { name: `${pet.name} needs you!` })).toBeNull();
    const away = coop.value!.pets[id]!.life.away!;
    env.advance(away.startedAt + away.encounters![0]!.at - env.now() + 1000);
    const link = await screen.findByRole('link', { name: `${pet.name} needs you!` }, { timeout: 3000 });
    expect(link.getAttribute('href')).toBe(`#/quest/${id}`);
    // Announced from a region that was already there, not one that mounted with the link in it.
    expect(link.closest('[role="status"]')?.getAttribute('aria-live')).toBe('polite');
  });

  it('after endsAt the report card shows and Nice! hides it and re-enables Feed', async () => {
    const { env, id, pet } = await openPet(0);
    await act(async () => {
      await runOp((c, e) => startExpedition(c, id, 1, e));
    });
    const away = coop.value!.pets[id]!.life.away!;
    env.advance(away.endsAt - env.now());
    await act(async () => {
      await runTick();
    });
    expect(await screen.findByRole('heading', { name: `${pet.name} is back!` })).toBeTruthy();
    // The report holds the trip as settled, with every encounter decided.
    const report = coop.value!.reports!.find((r) => r.id === away.id)!;
    for (const step of report.steps) expect(screen.getAllByText(step.text).length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole('button', { name: 'Nice!' }));
    await waitFor(() => expect(screen.queryByRole('heading', { name: `${pet.name} is back!` })).toBeNull());
    expect(coop.value!.reports!.every((r) => r.seen)).toBe(true);
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Feed' }).disabled).toBe(false);
    expect(screen.getByTestId('speech')).toBeTruthy();
  });

  it('Play opens the game picker', async () => {
    const { id, pet } = await openPet(0);
    fireEvent.click(screen.getByRole('button', { name: 'Play' }));
    await waitFor(() => expect(location.hash).toBe(`#/play/${id}`));
    expect(await screen.findByRole('heading', { name: `What should ${pet.name} play?` })).toBeTruthy();
  });

  it('the Quest button opens the Quest screen', async () => {
    const { id } = await openPet(0);
    fireEvent.click(screen.getByRole('button', { name: 'Quest' }));
    await waitFor(() => expect(location.hash).toBe(`#/quest/${id}`));
  });

  it('a pet that ran away shows its note link, hides Share and disables care', async () => {
    const { id, pet } = await openPet(0);
    await act(async () => {
      await runOp((c) => ({ ok: true, coop: { ...c, pets: { ...c.pets, [id]: { ...c.pets[id]!, life: { ...c.pets[id]!.life, ranAwayAt: T0 } } } } }));
    });
    expect(await screen.findByText(`${pet.name} ran away.`)).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Read the note' }).getAttribute('href')).toBe(`#/note/${id}`);
    expect(screen.queryByRole('button', { name: 'Share' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Feed' }).parentElement!.className).toBe('actions');
    for (const name of ['Feed', 'Play', 'Rest', 'Spar', 'Quest', 'To Meadow']) {
      expect(screen.getByRole<HTMLButtonElement>('button', { name }).disabled).toBe(true);
    }
  });

  /** Change the stored pet entry while its page is open. */
  async function edit(id: string, fn: (e: PetEntry) => PetEntry): Promise<void> {
    await act(async () => {
      await runOp((c) => ({ ok: true, coop: { ...c, pets: { ...c.pets, [id]: fn(c.pets[id]!) } } }));
    });
  }
  const sub = (): string => document.querySelector('.pet-card .sub')!.textContent!;

  it('a baby shows "Baby" and "Grows up in about 3 days."', async () => {
    await openPet();
    expect(sub()).toMatch(/ · Baby$/);
    expect(screen.getByText('Grows up in about 3 days.')).toBeTruthy();
  });

  it('an adult shows "Adult" and no hint', async () => {
    const { id } = await openPet();
    await edit(id, (e) => ({ ...e, pet: { ...e.pet, stage: 'adult' } }));
    await waitFor(() => expect(sub()).toMatch(/ · Adult$/));
    expect(screen.queryByText(/Grows up in about/)).toBeNull();
  });

  it('a Meadow baby shows no hint', async () => {
    const { id } = await openPet();
    await edit(id, (e) => ({ ...e, life: { ...e.life, place: 'meadow' } }));
    await waitFor(() => expect(screen.getByText(/is resting in the Meadow/)).toBeTruthy());
    expect(sub()).toMatch(/ · Baby$/);
    expect(screen.queryByText(/Grows up in about/)).toBeNull();
  });

  it('a baby past its growing time that has not ticked yet shows no hint', async () => {
    const { id } = await openPet();
    await edit(id, (e) => ({ ...e, pet: { ...e.pet, coopAgeMs: TUNING.babyToAdultMs } }));
    await waitFor(() => expect(screen.queryByText(/Grows up in about/)).toBeNull());
  });

  it('growing up while on the pet page toasts there, once', async () => {
    const { env, id, pet } = await openPet(0);
    // The hatch toast from before the page opened is shown here and cleared.
    expect((await findToast()).textContent).toBe(`${pet.name} hatched!`);
    expect(lastEvents.value).toEqual([]);
    await edit(id, (e) => ({ ...e, pet: { ...e.pet, coopAgeMs: TUNING.babyToAdultMs - 60_000 } }));
    const play = vi.spyOn(sfx, 'play');
    env.advance(2 * 60_000);
    await act(async () => {
      await runTick();
    });
    await waitFor(() => expect(queryToast()?.textContent).toBe(`${pet.name} grew up!`));
    expect(play).toHaveBeenCalledWith('grow');
    expect(lastEvents.value).toEqual([]);
    // Shown once: the Coop does not toast it again.
    play.mockClear();
    act(() => navigate('#/'));
    await screen.findByRole('img', { name: /^The coop/ });
    expect(queryToast()).toBeNull();
    expect(play).not.toHaveBeenCalledWith('grow');
  });

  it('events from a tick on another screen wait for the next Coop or pet page', async () => {
    const { env, id, pet } = await openPet(0);
    await findToast(); // the hatch toast
    await edit(id, (e) => ({ ...e, pet: { ...e.pet, coopAgeMs: TUNING.babyToAdultMs - 60_000 } }));
    act(() => navigate('#/settings'));
    await screen.findByRole('heading', { name: /settings/i });
    env.advance(2 * 60_000);
    await act(async () => {
      await runTick();
      await runTick(); // a second, empty tick does not drop the unseen event
    });
    expect(lastEvents.value).toEqual([{ type: 'grew', petId: id }]);
    act(() => navigate(`#/pet/${id}`));
    await waitFor(() => expect(queryToast()?.textContent).toBe(`${pet.name} grew up!`));
    expect(lastEvents.value).toEqual([]);
  });

  it('an aloof chip is labelled "Aloof, shaped by care"', async () => {
    const { id } = await openPet();
    await edit(id, (e) => ({ ...e, pet: { ...e.pet, genes: { ...e.pet.genes, traits: [DRIFT_TRAITS.aloof.id, e.pet.genes.traits[1]!] } } }));
    const chip = await screen.findByText('Aloof', { selector: '.chip' });
    expect(chip.className).toBe('chip drift');
    // Read out whole by assistive tech; the second half is visually hidden.
    expect(chip.textContent).toBe('Aloof, shaped by care');
    expect(chip.querySelector('.visually-hidden')!.textContent).toBe(', shaped by care');
  });

  /** An adult, rested and awake, that last combined `combinedAgo` ms ago (or never). */
  const adult = (combinedAgo?: number) => (e: PetEntry): PetEntry => ({
    pet: { ...e.pet, stage: 'adult' },
    life: {
      ...e.life,
      sleeping: false,
      needs: { ...e.life.needs, energy: 100 },
      ...(combinedAgo === undefined ? {} : { combinedAt: T0 + 6 * HOUR - combinedAgo }),
    },
  });

  it('an adult shows Combine', async () => {
    const { id } = await openPet();
    await edit(id, adult());
    const btn = await screen.findByRole<HTMLButtonElement>('button', { name: 'Combine' });
    expect(btn.disabled).toBe(false);
    expect(btn.className).toContain('spar-btn');
    expect(btn.parentElement!.classList.contains('actions')).toBe(false);
    fireEvent.click(btn);
    await waitFor(() => expect(location.hash).toBe(`#/combine/${id}`));
  });

  it('a baby has no Combine button', async () => {
    await openPet();
    expect(screen.getByRole('button', { name: 'Spar' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Combine' })).toBeNull();
  });

  it('a cooling-down adult shows the rest hint and a disabled Combine', async () => {
    const { id, pet } = await openPet();
    await edit(id, adult(HOUR));
    const btn = await screen.findByRole<HTMLButtonElement>('button', { name: 'Combine' });
    const why = `${pet.name} needs a rest. Ready again in about 23 hours.`;
    expect(btn.disabled).toBe(true);
    expect(btn.title).toBe(why);
    const hint = screen.getByText(why);
    expect(hint.className).toBe('hint');
    expect(hint.id).toBe('combine-why');
    expect(btn.getAttribute('aria-describedby')).toBe('combine-why');
  });

  it('a pet that ran away has no Combine button', async () => {
    const { id } = await openPet(0);
    await edit(id, (e) => ({ ...adult()(e), life: { ...adult()(e).life, ranAwayAt: T0 } }));
    expect(await screen.findByText(/ran away\./)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Combine' })).toBeNull();
  });
});

describe('PetScreen league line', () => {
  async function withLeague(league: { tier: number; beaten: number[]; champion?: true }) {
    const { id } = await openPet();
    cleanup();
    await runOp((s) => ({ ok: true, coop: { ...s, pets: { ...s.pets, [id]: { ...s.pets[id]!, life: { ...s.pets[id]!.life, league } } } } }));
    render(<App />);
  }
  it('shows the tier', async () => {
    await withLeague({ tier: 3, beaten: [] });
    expect(screen.getByText('League: Tier 3 Clover')).toBeTruthy();
  });
  it('shows a champion', async () => {
    await withLeague({ tier: 8, beaten: [], champion: true });
    expect(screen.getByText('League Champion')).toBeTruthy();
  });
  it('shows nothing before the pet has played the league', async () => {
    await openPet();
    expect(screen.queryByText(/^League/)).toBeNull();
  });
});

describe('PetScreen tuck in', () => {
  it('Tuck in shows on a sleeping pet, says so, then hides', async () => {
    const { id, pet } = await openPet();
    expect(screen.queryByRole('button', { name: 'Tuck in' })).toBeNull();
    setUp(id, { treats: {}, sleeping: true, energy: 10 });
    const before = document.querySelector('[role="status"][tabindex="-1"]:not([data-gift-status])');
    expect(before?.textContent).toBe('');
    fireEvent.click(await screen.findByRole('button', { name: 'Tuck in' }));
    await waitFor(() => expect(coop.value!.pets[id]!.life.bond?.tucked).toBe(true));
    const line = await screen.findByText(`${pet.name} snuggles in.`);
    expect(line.getAttribute('role')).toBe('status');
    // The same, always-mounted region was filled in, and focus moved to it as Tuck in hid itself.
    expect(line).toBe(before);
    await waitFor(() => expect(document.activeElement).toBe(line));
    expect(screen.queryByRole('button', { name: 'Tuck in' })).toBeNull();
  });
});

describe('PetScreen Bond', () => {
  const setBond = (id: string, value: number): void => {
    const c = coop.value!;
    const e = c.pets[id]!;
    coop.value = { ...c, pets: { ...c.pets, [id]: { ...e, life: { ...e.life, bond: { value, day: 0, gained: 0 } } } } };
  };

  it.each([
    [0, 1, 'Friendly', 'Bond: Friendly, 0 of 100'],
    [30, 2, 'Close', 'Bond: Close, 30 of 100'],
    [60, 3, 'Trusted', 'Bond: Trusted, 60 of 100'],
    [90, 4, 'Best Friends', 'Bond: Best Friends, 90 of 100'],
  ])('Bond %i shows %i of 4 hearts and the step name', async (value, on, step, label) => {
    const { id } = await openPet();
    act(() => setBond(id, value));
    const img = await screen.findByRole('img', { name: label });
    expect(img.querySelectorAll('.on')).toHaveLength(on);
    expect(img.querySelectorAll('i')).toHaveLength(4);
    expect(screen.getByText(step, { selector: '.bond-step' })).toBeTruthy();
  });

  it('toasts when an op returns bondStepUp, naming the pet and the step', async () => {
    const { id, pet } = await openPet();
    act(() => setBond(id, 24));
    await act(async () => {
      await runOp((c) => {
        const e = c.pets[id]!;
        return { ok: true, coop: { ...c, pets: { ...c.pets, [id]: { ...e, life: { ...e.life, bond: { value: 25, day: 0, gained: 0 } } } } }, bondStepUp: 'close' };
      });
    });
    const msg = await screen.findByText(`${pet.name} and you are now Close! ${pet.name} learned a trick.`);
    expect(msg.closest('[aria-live="polite"]')).toBeTruthy();
  });

  it('the Bond toast shares the toast stack with the event toast', async () => {
    const { id } = await openPet();
    const up = (value: number) => async () => {
      await runOp((c) => {
        const e = c.pets[id]!;
        return { ok: true, coop: { ...c, pets: { ...c.pets, [id]: { ...e, life: { ...e.life, bond: { value, day: 0, gained: 0 } } } } }, bondStepUp: value >= 50 ? 'trusted' : 'close' };
      });
    };
    act(() => setBond(id, 24));
    await act(up(25));
    lastEvents.value = [{ type: 'grew', petId: id }];
    const bond = await screen.findByText(/you are now Close!/);
    expect(bond.className).toContain('bond');
    const event = await screen.findByText(/grew up!/);
    expect(event.className).not.toContain('bond');
    expect(event.className).toContain('toast');
    expect(bond.closest('.toast-stack')).toBeTruthy();
    expect(event.closest('.toast-stack')).toBe(bond.closest('.toast-stack'));
  });

  it('does not toast when an op has no bondStepUp', async () => {
    await openPet();
    await act(async () => {
      await runOp((c) => ({ ok: true, coop: c }));
    });
    expect(screen.queryByText(/you are now/)).toBeNull();
    expect(document.querySelector('.toast.bond')).toBeNull();
  });

});

describe('Wearing row', () => {
  const setCoop = (f: (c: NonNullable<typeof coop.value>) => NonNullable<typeof coop.value>) => {
    coop.value = f(coop.value!);
  };
  const wear = (id: string, wearing: number | undefined) =>
    setCoop((c) => ({ ...c, pets: { ...c.pets, [id]: { ...c.pets[id]!, life: { ...c.pets[id]!.life, wearing } } } }));

  it('says no trinkets yet when none are found', async () => {
    await openPet(0);
    expect(screen.getByText('No trinkets yet. Pets find them on trips.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Choose a trinket' })).toBeNull();
  });

  it('picks, shows the perk, changes and takes off, with focus back on the button', async () => {
    const { id } = await openPet(0);
    setCoop((c) => ({ ...c, trinkets: { 1: 1, 2: 1 } }));
    expect(await screen.findByText('Wearing: nothing')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Choose a trinket' }));
    expect(screen.getAllByRole('button').filter((b) => /Cap|Charm/.test(b.textContent ?? ''))).toHaveLength(2);
    expect(screen.queryByRole('button', { name: 'Take it off' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /Acorn Cap/ }));
    await waitFor(() => expect(coop.value!.pets[id]!.life.wearing).toBe(1));
    expect(await screen.findByText('Wearing: Acorn Cap')).toBeTruthy();
    expect(screen.getByText('Gets hungry slower')).toBeTruthy();
    await waitFor(() => expect(screen.queryByRole('group', { name: 'Choose a trinket' })).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Change' })));
    fireEvent.click(screen.getByRole('button', { name: 'Change' }));
    expect(screen.getByRole('button', { name: /Acorn Cap/ }).getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(screen.getByRole('button', { name: 'Take it off' }));
    await waitFor(() => expect(coop.value!.pets[id]!.life.wearing).toBeUndefined());
    expect(await screen.findByText('Wearing: nothing')).toBeTruthy();
  });

  it('disables a trinket worn by others and names the wearer', async () => {
    const { id } = await openPet(0);
    setCoop((c) => {
      const other = { ...c.pets[id]!, pet: { ...c.pets[id]!.pet, id: 'other', name: 'Bean' }, life: { ...c.pets[id]!.life, wearing: 1 } };
      return { ...c, trinkets: { 1: 1 }, pets: { ...c.pets, other } };
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Choose a trinket' }));
    const b = screen.getByRole<HTMLButtonElement>('button', { name: /Acorn Cap/ });
    expect(b.disabled).toBe(false);
    expect(b.getAttribute('aria-disabled')).toBe('true');
    expect(b.textContent).toContain('Worn by Bean');
    b.focus();
    expect(document.activeElement).toBe(b);
    fireEvent.click(b);
    expect(coop.value!.pets[id]!.life.wearing).toBeUndefined();
    expect(screen.getByRole('group', { name: 'Choose a trinket' })).toBeTruthy();
  });

  it('keeps the picker open and says why when wearing fails', async () => {
    const { id } = await openPet(0);
    setCoop((c) => ({ ...c, trinkets: { 1: 1 } }));
    vi.spyOn(trinketOps, 'wearTrinket').mockReturnValue({ ok: false, error: 'in-use' });
    fireEvent.click(await screen.findByRole('button', { name: 'Choose a trinket' }));
    fireEvent.click(screen.getByRole('button', { name: /Acorn Cap/ }));
    expect(await screen.findByText('Another pet is wearing that now.')).toBeTruthy();
    expect(screen.getByRole('group', { name: 'Choose a trinket' })).toBeTruthy();
    expect(coop.value!.pets[id]!.life.wearing).toBeUndefined();
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(screen.queryByText('Another pet is wearing that now.')).toBeNull();
  });

  it('Escape closes the picker and returns focus to the toggle', async () => {
    await openPet(0);
    setCoop((c) => ({ ...c, trinkets: { 1: 1 } }));
    fireEvent.click(await screen.findByRole('button', { name: 'Choose a trinket' }));
    fireEvent.keyDown(screen.getByRole('group', { name: 'Choose a trinket' }), { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('group', { name: 'Choose a trinket' })).toBeNull());
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Choose a trinket' }));
  });

  it('Escape on the toggle button closes the picker', async () => {
    await openPet(0);
    setCoop((c) => ({ ...c, trinkets: { 1: 1 } }));
    const toggle = await screen.findByRole('button', { name: 'Choose a trinket' });
    fireEvent.click(toggle);
    fireEvent.keyDown(toggle, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('group', { name: 'Choose a trinket' })).toBeNull());
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Choose a trinket' }));
  });

  it('keeps a trinket enabled while a copy is free', async () => {
    const { id } = await openPet(0);
    setCoop((c) => {
      const other = { ...c.pets[id]!, pet: { ...c.pets[id]!.pet, id: 'other', name: 'Bean' }, life: { ...c.pets[id]!.life, wearing: 1 } };
      return { ...c, trinkets: { 1: 2 }, pets: { ...c.pets, other } };
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Choose a trinket' }));
    const b = screen.getByRole<HTMLButtonElement>('button', { name: /Acorn Cap/ });
    expect(b.disabled).toBe(false);
    expect(b.getAttribute('aria-disabled')).toBeNull();
  });

  it('reads a trinket from a later version as a trinket, and does not crash', async () => {
    const { id } = await openPet(0);
    setCoop((c) => ({ ...c, trinkets: { 1: 1 } }));
    wear(id, 999);
    expect(await screen.findByText('Wearing: a trinket')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Change' })).toBeTruthy();
  });

  it('shows for a sleeping pet and a Meadow pet, and the trip hint while away', async () => {
    const { id, pet } = await openPet(0);
    setCoop((c) => ({ ...c, trinkets: { 1: 1 } }));
    setCoop((c) => ({ ...c, pets: { ...c.pets, [id]: { ...c.pets[id]!, life: { ...c.pets[id]!.life, place: 'meadow' } } } }));
    expect(await screen.findByRole('button', { name: 'Choose a trinket' })).toBeTruthy();
    setCoop((c) => ({ ...c, pets: { ...c.pets, [id]: { ...c.pets[id]!, life: { ...c.pets[id]!.life, place: 'coop' } } } }));
    expect(screen.queryByText('Trip perks count from the next trip.')).toBeNull();
    await act(async () => {
      await runOp((c, e) => startExpedition(c, id, 1, e));
    });
    expect(await screen.findByText(`${pet.name} is exploring Mossy Woods.`)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Choose a trinket' })).toBeTruthy();
    expect(screen.getByText('Trip perks count from the next trip.')).toBeTruthy();
  });

  it('is hidden for a pet that ran away', async () => {
    const { id } = await openPet(0);
    setCoop((c) => ({ ...c, trinkets: { 1: 1 } }));
    setCoop((c) => ({ ...c, pets: { ...c.pets, [id]: { ...c.pets[id]!, life: { ...c.pets[id]!.life, ranAwayAt: now() } } } }));
    await waitFor(() => expect(screen.queryByText(/^Wearing:/)).toBeNull());
    expect(screen.queryByRole('button', { name: 'Choose a trinket' })).toBeNull();
  });
});

describe('PetScreen tricks, gift and unlocks', () => {
  const setBond = (id: string, value: number, extra: Record<string, unknown> = {}): void => {
    const c = coop.value!;
    const e = c.pets[id]!;
    coop.value = { ...c, pets: { ...c.pets, [id]: { ...e, life: { ...e.life, bond: { value, day: 0, gained: 0, ...extra } } } } };
  };
  const sprite = (): HTMLElement => document.querySelector<HTMLElement>('.pet-sprite')!;

  it('has no Trick button below Close', async () => {
    const { id } = await openPet();
    act(() => setBond(id, 24));
    expect(screen.queryByRole('button', { name: 'Trick' })).toBeNull();
  });

  it('plays spin, ignores presses while playing, clears on animationend, then alternates', async () => {
    const { id, pet } = await openPet();
    act(() => setBond(id, 55));
    const btn = screen.getByRole('button', { name: 'Trick' });
    fireEvent.click(btn);
    expect(sprite().classList.contains('trick-spin')).toBe(true);
    expect(screen.getByText(`${pet.name} does a spin!`)).toBeTruthy();
    fireEvent.click(btn); // ignored
    expect(sprite().classList.contains('trick-spin')).toBe(true);
    expect(sprite().className).not.toContain('trick-hop');
    fireEvent.animationEnd(sprite());
    expect(sprite().className).not.toContain('trick-');
    fireEvent.click(btn);
    expect(sprite().classList.contains('trick-hop')).toBe(true);
    expect(screen.getByText(`${pet.name} does a hop!`)).toBeTruthy();
    fireEvent.animationEnd(sprite());
    fireEvent.click(btn);
    expect(sprite().classList.contains('trick-spin')).toBe(true);
  });

  it('clears the trick by timeout when no animation event fires', async () => {
    const { id } = await openPet();
    act(() => setBond(id, 30));
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      fireEvent.click(screen.getByRole('button', { name: 'Trick' }));
      expect(sprite().classList.contains('trick-spin')).toBe(true);
      act(() => void vi.advanceTimersByTime(1200));
      expect(sprite().className).not.toContain('trick-');
    } finally {
      vi.useRealTimers();
    }
  });

  it('hides Trick when asleep or in the Meadow', async () => {
    const { id } = await openPet();
    act(() => setBond(id, 55));
    act(() => {
      const c = coop.value!;
      const e = c.pets[id]!;
      coop.value = { ...c, pets: { ...c.pets, [id]: { ...e, life: { ...e.life, updatedAt: now(), sleeping: true, needs: { ...e.life.needs, energy: 20 } } } } };
    });
    expect(screen.queryByRole('button', { name: 'Trick' })).toBeNull();
    act(() => {
      const c = coop.value!;
      const e = c.pets[id]!;
      coop.value = { ...c, pets: { ...c.pets, [id]: { ...e, life: { ...e.life, sleeping: false, place: 'meadow' } } } };
    });
    expect(screen.queryByRole('button', { name: 'Trick' })).toBeNull();
  });

  it('shows a daily gift at Best, collects it once', async () => {
    const { id, pet } = await openPet();
    act(() => setBond(id, 85));
    expect(screen.getByText(`${pet.name} found you a gift!`)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Open gift' }));
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Open gift' })).toBeNull());
    const line = document.querySelector('[data-gift-status]')!;
    await waitFor(() => expect(line.textContent).toMatch(/^\+1 \S/));
    expect(FOODS.some((f) => line.textContent === `+1 ${f.name}`)).toBe(true);
    expect(screen.queryByText(`${pet.name} found you a gift!`)).toBeNull();
    expect(document.activeElement).toBe(line);
  });

  it('shows no gift below Best', async () => {
    const { id } = await openPet();
    act(() => setBond(id, 70));
    expect(screen.queryByRole('button', { name: 'Open gift' })).toBeNull();
  });

  it('lists the unlocks with Unlocked or At <step>', async () => {
    const { id } = await openPet();
    act(() => setBond(id, 55));
    const items = [...document.querySelectorAll('.bond-unlocks li')].map((li) => li.textContent);
    expect(items).toEqual(['Unlocked: Learns a trick', 'Unlocked: Trains 2 more points a day', 'At Best: Brings you a gift each day']);
  });

  it('keeps the trick line for 3 seconds, and a repeat press announces again', async () => {
    const { id, pet } = await openPet();
    act(() => setBond(id, 25));
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      const btn = screen.getByRole('button', { name: 'Trick' });
      const region = (): string => [...document.querySelectorAll('p[role="status"]')].map((p) => p.textContent).join('|');
      const lineEl = (): Element | undefined => [...document.querySelectorAll('p[role="status"]')].find((p) => p.textContent?.includes('does a'));
      fireEvent.click(btn);
      expect(region()).toContain(`${pet.name} does a spin!`);
      const first = lineEl();
      act(() => void vi.advanceTimersByTime(1200)); // the trick ends
      expect(sprite().className).not.toContain('trick-');
      expect(region()).toContain(`${pet.name} does a spin!`);
      act(() => void vi.advanceTimersByTime(1000));
      fireEvent.click(btn);
      expect(region()).toContain(`${pet.name} does a spin!`);
      expect(lineEl()).not.toBe(first); // remounted, so it is announced again
      act(() => void vi.advanceTimersByTime(2999));
      expect(region()).toContain('does a spin');
      act(() => void vi.advanceTimersByTime(1));
      expect(region()).not.toContain('does a spin');
    } finally {
      vi.useRealTimers();
    }
  });

  it('clears the gift message after 5 seconds', async () => {
    const { id } = await openPet();
    act(() => setBond(id, 85));
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      fireEvent.click(screen.getByRole('button', { name: 'Open gift' }));
      const el = document.querySelector('[data-gift-status]')!;
      // Only setTimeout is faked, so the save settles on real ticks.
      for (let i = 0; i < 100 && !el.textContent; i++) await act(async () => { await new Promise((r) => setImmediate(r)); });
      expect(el.textContent).toMatch(/^\+1 /);
      act(() => void vi.advanceTimersByTime(5000));
      expect(el.textContent).toBe('');
    } finally {
      vi.useRealTimers();
    }
  });

  it('says so when the gift fails, and keeps the button', async () => {
    const { id } = await openPet();
    act(() => setBond(id, 85));
    vi.spyOn(bondOps, 'collectGift').mockReturnValue({ ok: false, reason: 'collected' } as never);
    fireEvent.click(screen.getByRole('button', { name: 'Open gift' }));
    await waitFor(() => expect(document.querySelector('[data-gift-status]')!.textContent).toBe("That didn't work. Try again."));
    expect(screen.getByRole('button', { name: 'Open gift' })).toBeTruthy();
  });

  it('ignores animationend from a child', async () => {
    const { id } = await openPet();
    act(() => setBond(id, 30));
    fireEvent.click(screen.getByRole('button', { name: 'Trick' }));
    fireEvent.animationEnd(sprite().firstElementChild!);
    expect(sprite().classList.contains('trick-spin')).toBe(true);
  });
});

describe('PetScreen Game night line', () => {
  const setGameNight = (id: string, gameNight: PetEntry['life']['gameNight']) =>
    act(async () => {
      await runOp((c) => ({ ok: true, coop: { ...c, pets: { ...c.pets, [id]: { ...c.pets[id]!, life: { ...c.pets[id]!.life, gameNight } } } } }));
    });

  it('is hidden for a pet that has never played', async () => {
    await openPet();
    expect(screen.queryByText(/Game night/)).toBeNull();
  });

  it('counts trophies, or nights played and the best placing', async () => {
    const { id } = await openPet();
    await setGameNight(id, { played: 3, trophies: 0, best: 3, nights: [1, 2, 3] });
    expect(screen.getByText('Played Game night ×3 · best: semi-final')).toBeTruthy();
    await setGameNight(id, { played: 4, trophies: 2, best: 1, nights: [1, 2, 3, 4] });
    expect(screen.getByText('Game night champion ×2')).toBeTruthy();
  });
});

describe('Hat row', () => {
  it('pet page shows "Hat: none" and Choose a hat lists the three starter hats with pictures', async () => {
    await openPet(0);
    expect(screen.getByText('Hat: none')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Choose a hat' }));
    const group = screen.getByRole('group', { name: 'Choose a hat' });
    for (const n of ['Party Hat', 'Daisy Clip', 'Bandana']) expect(within(group).getByRole('button', { name: n })).toBeTruthy();
    expect(group.querySelectorAll('canvas')).toHaveLength(3);
    expect(within(group).queryByRole('button', { name: 'Take it off' })).toBeNull();
    expect(screen.getByText('Earn titles and finish festivals for more hats.')).toBeTruthy();
  });

  it('picking Daisy Clip shows "Hat: Daisy Clip", the button is pressed, and Take it off clears it', async () => {
    const { id } = await openPet(0);
    fireEvent.click(screen.getByRole('button', { name: 'Choose a hat' }));
    fireEvent.click(screen.getByRole('button', { name: 'Daisy Clip' }));
    await waitFor(() => expect(coop.value!.pets[id]!.life.hat).toBe(2));
    expect(await screen.findByText('Hat: Daisy Clip')).toBeTruthy();
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Change hat' })));
    fireEvent.click(screen.getByRole('button', { name: 'Change hat' }));
    expect(screen.getByRole('button', { name: 'Daisy Clip' }).getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(screen.getByRole('button', { name: 'Take it off' }));
    await waitFor(() => expect(coop.value!.pets[id]!.life.hat).toBeUndefined());
    expect(await screen.findByText('Hat: none')).toBeTruthy();
  });

  it('a pet away on a trip shows "Hats wait until the trip is over." when a hat is picked', async () => {
    const { id } = await openPet(0);
    await act(async () => {
      await runOp((c, e) => startExpedition(c, id, 1, e));
    });
    fireEvent.click(screen.getByRole('button', { name: 'Choose a hat' }));
    fireEvent.click(screen.getByRole('button', { name: 'Party Hat' }));
    expect(await screen.findByText('Hats wait until the trip is over.')).toBeTruthy();
    expect(screen.getByText('Hats wait until the trip is over.').getAttribute('role')).toBe('status');
  });

  it('Escape closes the hat picker and focus returns to the toggle', async () => {
    await openPet(0);
    fireEvent.click(screen.getByRole('button', { name: 'Choose a hat' }));
    fireEvent.keyDown(screen.getByRole('button', { name: 'Party Hat' }), { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('group', { name: 'Choose a hat' })).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Choose a hat' })));
  });
});
