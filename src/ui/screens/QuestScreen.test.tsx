import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/preact';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clear } from 'idb-keyval';
import { carePet } from '../../core/coop';
import { testEnv } from '../../core/env';
import { FEARS, getEncounterPrompt, PLACES, TUNING } from '../../data';
import { startExpedition } from '../../core/expeditionOps';
import { CHOICE_LABELS } from '../questText';
import { resetSaveStore, saveStore } from '../../store/db';
import { loadSave } from '../../store/save';
import { App } from '../App';
import { navigate } from '../router';
import { boot, coop, createCoop, gameEnv, onboarding, resetState, runOp, runTick } from '../state';

const T0 = Date.UTC(2026, 2, 14);
/** Cloud Peaks: four encounters, so there is always a next one. */
const PEAKS = 3;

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

/** Boot, hatch the starter pet and open its Quest screen. */
async function openQuest() {
  const env = testEnv(T0, 3);
  await boot(env);
  await createCoop('Moon barn');
  env.advance(TUNING.hatchMs);
  await runTick();
  onboarding.value = false;
  const id = Object.keys(coop.value!.pets)[0]!;
  navigate(`#/quest/${id}`);
  render(<App />);
  return { env, id, pet: coop.value!.pets[id]!.pet };
}

describe('QuestScreen', () => {
  it('a pet-wide refusal shows once under the heading and disables every Go button', async () => {
    const { id, pet } = await openQuest();
    await runOp((c) => carePet(c, id, 'rest', gameEnv()));
    expect(await screen.findByText(`${pet.name} is asleep`)).toBeTruthy();
    expect(screen.getAllByText(`${pet.name} is asleep`)).toHaveLength(1);
    for (const place of PLACES) {
      const go = screen.getByRole<HTMLButtonElement>('button', { name: `Go to ${place.name}` });
      expect(go.disabled).toBe(true);
      expect(go.getAttribute('aria-describedby')).toBe('quest-why');
    }
  });

  it('lists all four places with their trip lengths', async () => {
    const { pet } = await openQuest();
    expect(screen.getByRole('heading', { name: `Where should ${pet.name} go?` })).toBeTruthy();
    const lengths: Record<string, string> = {
      'Mossy Woods': '15 min', 'Crystal Caves': '1 h 30 min', 'Cloud Peaks': '3 h', 'Sunken Shore': '45 min', 'Old Orchard': '30 min',
    };
    for (const place of PLACES) {
      const card = within(screen.getByRole('region', { name: place.name }));
      expect(card.getByText(lengths[place.name]!)).toBeTruthy();
      expect(card.getByText(/^Eggs: /)).toBeTruthy();
      expect(card.getByRole('button', { name: `Go to ${place.name}` })).toBeTruthy();
    }
  });

  it("notes the pet's fear on the place where it lurks", async () => {
    const { pet } = await openQuest();
    const fear = FEARS.find((f) => f.id === pet.genes.fear)!;
    const place = PLACES.find((p) => p.hazards.includes(fear.key))!;
    const note = `(${pet.name} is scared of ${fear.name}!)`;
    expect(within(screen.getByRole('region', { name: place.name })).getByText(new RegExp(`Watch out for: .*${literal(note)}`))).toBeTruthy();
    expect(screen.getAllByText(new RegExp(literal(note)))).toHaveLength(1);
  });

  it('Go to Mossy Woods sends the pet off and opens its page', async () => {
    const { id, pet } = await openQuest();
    fireEvent.click(screen.getByRole('button', { name: 'Go to Mossy Woods' }));
    await waitFor(() => expect(location.hash).toBe(`#/pet/${id}`));
    expect(await screen.findByText(`${pet.name} is exploring Mossy Woods.`)).toBeTruthy();
    const saved = await loadSave();
    expect(saved.status).toBe('ok');
    if (saved.status === 'ok') expect(saved.save.coop.pets[id]!.life.away?.placeId).toBe(1);
  });
});

function literal(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

describe('QuestScreen: encounter choices', () => {
  /** Send the starter pet to Mossy Woods (or `placeId`) and advance to the first encounter's window. */
  async function openEncounter(opts: { fear?: boolean; treats?: Record<number, number>; placeId?: number } = {}) {
    const ctx = await openQuest();
    await runOp((c, e) => startExpedition(c, ctx.id, opts.placeId ?? 1, e));
    await runOp((c) => {
      const entry = c.pets[ctx.id]!;
      const away = entry.life.away!;
      // Only the first encounter is ever a fear, and only when asked, so every test sees the same buttons.
      const encounters = away.encounters!.map((e, i) => ({ ...e, fear: i === 0 && !!opts.fear }));
      const next = { ...c, ...(opts.treats ? { treats: opts.treats } : {}), pets: { ...c.pets, [ctx.id]: { ...entry, life: { ...entry.life, away: { ...away, encounters } } } } };
      return { ok: true as const, coop: next };
    });
    const away = coop.value!.pets[ctx.id]!.life.away!;
    ctx.env.advance(away.startedAt + away.encounters![0]!.at - ctx.env.now() + 1000);
    cleanup();
    render(<App />);
    return { ...ctx, away };
  }

  it('shows the situation, the two stat buttons and the countdown, and announces once', async () => {
    const { pet, away } = await openEncounter({ treats: { 1: 2 } });
    const enc = away.encounters![0]!;
    expect(await screen.findByText(getEncounterPrompt(enc.encId)!.replace('{name}', pet.name))).toBeTruthy();
    for (const stat of enc.options) expect(screen.getByRole('button', { name: CHOICE_LABELS[stat] })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Toss a treat' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: `Comfort ${pet.name}` })).toBeNull();
    expect(screen.getByText(/decides in/)).toBeTruthy();
    expect(screen.getAllByText(`${pet.name} needs you`)).toHaveLength(1);
  });

  it('clicking a stat button runs the op and shows the result text', async () => {
    const { pet, away, id } = await openEncounter();
    const stat = away.encounters![0]!.options[0];
    fireEvent.click(await screen.findByRole('button', { name: CHOICE_LABELS[stat] }));
    await waitFor(() => expect(coop.value!.pets[id]!.life.away!.encounters![0]!.chosen).toEqual({ kind: 'stat', stat }));
    const step = coop.value!.pets[id]!.life.away!.steps.find((s) => s.at === away.encounters![0]!.at)!;
    expect(await screen.findByText(step.text)).toBeTruthy();
    expect(step.text).toContain(pet.name);
    expect(screen.queryByRole('button', { name: CHOICE_LABELS[stat] })).toBeNull();
  });

  it('hides Toss a treat when no treats are in stock', async () => {
    await openEncounter({ treats: {} });
    await screen.findByText(/decides in/);
    expect(screen.queryByRole('button', { name: 'Toss a treat' })).toBeNull();
  });

  it('Toss a treat lists the treats in stock and choosing one spends it', async () => {
    const { id } = await openEncounter({ treats: { 1: 2, 2: 0 } });
    fireEvent.click(await screen.findByRole('button', { name: 'Toss a treat' }));
    expect(screen.queryByRole('button', { name: /Fish Crisp/ })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Berry Tart ×2' }));
    await waitFor(() => expect(coop.value!.treats).toEqual({ 1: 1, 2: 0 }));
    expect(coop.value!.pets[id]!.life.away!.encounters![0]!.chosen).toEqual({ kind: 'treat', dishId: 1 });
  });

  /** Move the clock into encounter `i`'s window; the screen's clock picks it up on its next 1 s tick. */
  function advanceTo(ctx: { env: ReturnType<typeof testEnv>; id: string }, i: number): void {
    const away = coop.value!.pets[ctx.id]!.life.away!;
    ctx.env.advance(away.startedAt + away.encounters![i]!.at - ctx.env.now() + 1000);
  }

  it('the last result clears when the next encounter opens', async () => {
    const ctx = await openEncounter({ placeId: PEAKS });
    const stat = ctx.away.encounters![0]!.options[0];
    fireEvent.click(await screen.findByRole('button', { name: CHOICE_LABELS[stat] }));
    await waitFor(() => expect(coop.value!.pets[ctx.id]!.life.away!.encounters![0]!.chosen).toBeDefined());
    const step = coop.value!.pets[ctx.id]!.life.away!.steps.find((s) => s.at === ctx.away.encounters![0]!.at)!;
    expect(await screen.findByText(step.text, { selector: '.reward' })).toBeTruthy();
    advanceTo(ctx, 1);
    const next = getEncounterPrompt(ctx.away.encounters![1]!.encId)!.replace('{name}', ctx.pet.name);
    expect(await screen.findByText(next, {}, { timeout: 3000 })).toBeTruthy();
    await waitFor(() => expect(screen.queryByText(step.text, { selector: '.reward' })).toBeNull());
  });

  it('an open treat list does not carry over to the next encounter', async () => {
    const ctx = await openEncounter({ treats: { 1: 2 }, placeId: PEAKS });
    fireEvent.click(await screen.findByRole('button', { name: 'Toss a treat' }));
    expect(screen.getByRole('button', { name: 'Berry Tart ×2' })).toBeTruthy();
    advanceTo(ctx, 1);
    const next = getEncounterPrompt(ctx.away.encounters![1]!.encId)!.replace('{name}', ctx.pet.name);
    expect(await screen.findByText(next, {}, { timeout: 3000 })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Toss a treat' }).getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByRole('button', { name: 'Berry Tart ×2' })).toBeNull();
  });

  it('a fear encounter offers only Comfort', async () => {
    const { pet } = await openEncounter({ fear: true, treats: { 1: 1 } });
    expect(await screen.findByRole('button', { name: `Comfort ${pet.name}` })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Toss a treat' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Dash for it' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Think it through' })).toBeNull();
  });
});

describe('QuestScreen seasons', () => {
  it('the Old Orchard card shows "In season: Strawberry" in April and the other cards show no season line', async () => {
    await openQuest(); // March 14: spring
    expect(screen.getByText('In season: Strawberry')).toBeTruthy();
    expect(screen.getAllByText(/^In season:/)).toHaveLength(1);
    const card = screen.getByRole('heading', { name: 'Old Orchard' }).closest('section')!;
    expect(within(card).getByText('In season: Strawberry')).toBeTruthy();
  });
});
