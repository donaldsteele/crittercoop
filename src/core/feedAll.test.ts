import { describe, expect, test, vi } from 'vitest';
import { BASIC_FOOD_ID, TUNING } from '../data';
import { feedPet, newCoop, withEntry } from './coop';
import { testEnv } from './env';
import { feedAll, feedAllIds } from './feedAll';
import { noteEvents } from './tally';
import type { CoopState, Genes, Needs, Pet, PetEntry } from './types';

// Passes through, so a test can count the events logged.
vi.mock('./tally', async (orig) => {
  const m = await orig<typeof import('./tally')>();
  return { ...m, noteEvents: vi.fn(m.noteEvents) };
});

const T0 = Date.UTC(2026, 11, 24, 10, 0, 0);

function entry(n: number, over: { needs?: Partial<Needs>; sleeping?: boolean; place?: 'coop' | 'meadow'; away?: boolean; ranAway?: boolean; hated?: number; bond?: number } = {}): PetEntry {
  const genes: Genes = {
    speciesId: 1, formId: 0, patternId: 0, size: 'normal', traits: [0, 0], favFood: 9, hatedFood: over.hated ?? 8,
    favGame: 0, fear: 0, habit: 0, speech: 1, quirk: 1,
  };
  const id = n.toString(16).padStart(16, '0');
  const pet: Pet = {
    id, name: `Pip${n}`, seed: n, genes, stats: { brawn: 1, speed: 1, wits: 1, charm: 1 },
    stage: 'baby', bornAt: T0, coopAgeMs: 0, careScore: 0,
    origin: { coopId: 'c0ffee00', coopName: 'Test', how: 'hatched' }, lineage: [],
  };
  return {
    pet,
    life: {
      needs: { hunger: 40, fun: 40, energy: 50, ...over.needs },
      place: over.place ?? 'coop', updatedAt: T0, lastCareAt: T0 - 1, sleeping: over.sleeping ?? false,
      ...(over.away ? { away: { kind: 'forest', startedAt: T0, endsAt: T0 + 1e7 } as never } : {}),
      ...(over.ranAway ? { ranAwayAt: T0 } : {}),
    },
  };
}

function coopOf(entries: PetEntry[]): CoopState {
  const r = newCoop('K', testEnv(T0, 1));
  if (!r.ok) throw new Error(r.error);
  return entries.reduce((c, e) => withEntry(c, e), r.coop);
}
const ids = (es: PetEntry[]): string[] => es.map((e) => e.pet.id);

describe('feedAll', () => {
  test('feedAll equals feeding each eligible pet Chow one by one: same coop, same tally, goals and festival steps', () => {
    const es = [entry(1), entry(2, { needs: { hunger: 10 } }), entry(3, { needs: { hunger: 70 } })];
    const c = coopOf(es);
    const all = feedAll(c, testEnv(T0, 1));
    if (!all.ok) throw new Error(all.error);
    let ref = c;
    const env = testEnv(T0, 1);
    for (const id of feedAllIds(c, env.now())) {
      const r = feedPet(ref, id, BASIC_FOOD_ID, env);
      if (!r.ok) throw new Error(r.error);
      ref = r.coop;
    }
    expect(all.fed).toEqual(feedAllIds(c, T0));
    expect(all.fed).toHaveLength(3);
    expect(all.coop).toEqual(ref);
    expect(all.coop.tally).toEqual(ref.tally);
    expect(all.coop.goals).toEqual(ref.goals);
    expect(all.coop.festival).toEqual(ref.festival);
    expect(all.coop).not.toBe(c);
  });

  test('feedAll skips asleep, full (hunger 95), away, ran-away and Meadow pets, and a pet that hates Chow', () => {
    const ok = entry(1);
    const es = [
      ok,
      entry(2, { sleeping: true }),
      entry(3, { needs: { hunger: 95 } }),
      entry(4, { away: true }),
      entry(5, { ranAway: true }),
      entry(6, { place: 'meadow' }),
      entry(7, { hated: BASIC_FOOD_ID }),
    ];
    const c = coopOf(es);
    expect(feedAllIds(c, T0)).toEqual([ok.pet.id]);
    const r = feedAll(c, testEnv(T0, 1));
    if (!r.ok) throw new Error(r.error);
    expect(r.fed).toEqual([ok.pet.id]);
    for (const e of es.slice(1)) expect(r.coop.pets[e.pet.id]).toEqual(c.pets[e.pet.id]);
  });

  test('feedAll uses no stock, gives no treats, and each feed adds bondCare Bond and logs one feed event', () => {
    const c = coopOf([entry(1), entry(2)]);
    vi.mocked(noteEvents).mockClear();
    const r = feedAll(c, testEnv(T0, 1));
    if (!r.ok) throw new Error(r.error);
    // Exactly one 'feed' event per fed pet, and no other event.
    const logged = vi.mocked(noteEvents).mock.calls.map((call) => call[1]);
    expect(r.fed).toHaveLength(2);
    expect(logged).toEqual(r.fed.map(() => ['feed']));
    expect(r.coop.inventory).toEqual(c.inventory);
    expect(r.coop.treats).toEqual(c.treats);
    for (const id of r.fed) {
      expect(r.coop.pets[id]!.life.bond?.value).toBe(TUNING.bondCare);
      expect(r.coop.pets[id]!.life.treats).toBeUndefined();
    }
    const one = feedPet(coopOf([entry(1)]), entry(1).pet.id, BASIC_FOOD_ID, testEnv(T0, 1));
    if (!one.ok) throw new Error(one.error);
    const twoFeeds = (r.coop.tally?.feed ?? 0);
    expect(twoFeeds).toBe(2 * (one.coop.tally?.feed ?? 0));
    expect(twoFeeds).toBeGreaterThan(0);
  });

  test('feedAll with nobody to feed returns ok, fed [], and the coop itself', () => {
    const c = coopOf([entry(1, { needs: { hunger: 95 } }), entry(2, { sleeping: true })]);
    const r = feedAll(c, testEnv(T0, 1));
    expect(r.ok && r.fed).toEqual([]);
    expect(r.ok && r.coop).toBe(c);
    const empty = coopOf([]);
    const e = feedAll(empty, testEnv(T0, 1));
    expect(e.ok && e.coop).toBe(empty);
  });

  test('feedAll reports the first Bond step-up', () => {
    const near = (n: number): PetEntry => {
      const e = entry(n);
      return { ...e, life: { ...e.life, bond: { value: 24, day: Math.floor(T0 / 86_400_000), gained: 0 } } };
    };
    const c = coopOf([entry(1), near(2), near(3)]);
    const r = feedAll(c, testEnv(T0, 1));
    if (!r.ok) throw new Error(r.error);
    expect(r.bondStepUp).toBeDefined();
    let first: string | undefined;
    const env = testEnv(T0, 1);
    let ref = c;
    for (const id of feedAllIds(c, T0)) {
      const x = feedPet(ref, id, BASIC_FOOD_ID, env);
      if (!x.ok) throw new Error(x.error);
      first ??= x.bondStepUp;
      ref = x.coop;
    }
    expect(r.bondStepUp).toBe(first);
    void ids;
  });
});
