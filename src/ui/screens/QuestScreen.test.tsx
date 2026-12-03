import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/preact';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clear } from 'idb-keyval';
import { carePet } from '../../core/coop';
import { testEnv } from '../../core/env';
import { FEARS, PLACES, TUNING } from '../../data';
import { resetSaveStore, saveStore } from '../../store/db';
import { loadSave } from '../../store/save';
import { App } from '../App';
import { navigate } from '../router';
import { boot, coop, createCoop, gameEnv, onboarding, resetState, runOp, runTick } from '../state';

const T0 = Date.UTC(2026, 2, 14);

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
      'Mossy Woods': '15 min', 'Crystal Caves': '1 h 30 min', 'Cloud Peaks': '3 h', 'Sunken Shore': '45 min',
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
