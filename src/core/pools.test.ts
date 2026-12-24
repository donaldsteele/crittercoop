import { describe, expect, it } from 'vitest';
import { applySpar, makeSparPayload } from './sparOps';
import { collectGift } from './bondOps';
import { newCoop, tick, withEntry } from './coop';
import { testEnv } from './env';
import { festivalBonus } from './festival';
import { rollChild, rollPet } from './generate';
import { goalBonus, goalReward } from './goals';
import type { CoopState, Egg, Pet, PetEntry } from './types';

const T0 = Date.UTC(2026, 11, 5, 10, 0, 0);
const DAY = 86_400_000;
const COOP = '0a1b2c3d';
const ORIGIN = { coopId: COOP, coopName: 'Pools', how: 'hatched' as const };

const fresh = (seed: number): Pet => rollPet({ id: seed.toString(16).padStart(12, 'a'), speciesId: 1, seed, now: T0, origin: ORIGIN });

function egg(seed: number, parents: Pet[]): Egg {
  return {
    id: seed.toString(16).padStart(12, 'e'), speciesId: 1, hatchSeed: seed, origin: ORIGIN, incubating: false, arrivedAt: T0,
    parents: parents.map((p) => ({ genes: p.genes, ref: { shortId: p.id.slice(0, 8), speciesId: p.genes.speciesId, name: p.name } })),
  };
}

const foods = (p: Pet): [number, number] => [p.genes.favFood, p.genes.hatedFood];
const seeds = Array.from({ length: 20 }, (_, i) => i + 1);

function genesOut() {
  return {
    fresh: seeds.map((s) => foods(fresh(s))),
    one: seeds.map((s) => foods(rollChild({ id: 'c0ffee000000', egg: egg(s, [fresh(s + 100)]), now: T0 }))),
    two: seeds.map((s) => foods(rollChild({ id: 'c0ffee000000', egg: egg(s, [fresh(s + 100), fresh(s + 200)]), now: T0 }))),
  };
}

function goalsOut() {
  const days = Array.from({ length: 10 }, (_, i) => 20000 + i);
  return {
    reward: days.map((d) => [1, 2, 3].map((g) => goalReward(COOP, d, g).foodId)),
    bonus: days.map((d) => goalBonus(COOP, d).dishId),
    festival: Array.from({ length: 10 }, (_, i) => festivalBonus(COOP, 2970 + i).dishId),
  };
}

const MINE = 'aaaaaaaaaaaa';
const MATE = 'bbbbbbbbbbbb';

/** One practice spar between two coop-mates, for each env seed: its result key and reward food. */
function sparOut(): [string, number | undefined][] {
  return Array.from({ length: 10 }, (_, i) => {
    const env = testEnv(T0, i + 1);
    const r = newCoop('Spar barn', env);
    if (!r.ok) throw new Error(r.error);
    const pets: CoopState['pets'] = {};
    [MINE, MATE].forEach((id, j) => {
      const pet = rollPet({ id, speciesId: 1 + j, seed: (i + 1) * 10 + j, now: T0, name: `Pet${j}`, origin: ORIGIN });
      pets[id] = { pet, life: { needs: { hunger: 100, fun: 50, energy: 80 }, place: 'coop', updatedAt: T0, lastCareAt: T0, sleeping: false } };
    });
    const coop = { ...r.coop, pets };
    const mine = makeSparPayload(coop, MINE, ['pounce', 'guard', 'trick'], env);
    const theirs = makeSparPayload(coop, MATE, ['trick', 'pounce', 'guard'], env);
    const s = applySpar(coop, { mode: 'practice', mine, theirs, myOtherPetId: MATE }, env);
    if (!s.ok) throw new Error(s.error);
    return [s.result.key, s.rewardFood];
  });
}

function giftOut(): number[] {
  const pet = fresh(7);
  const best: PetEntry = {
    pet,
    life: {
      needs: { hunger: 60, fun: 40, energy: 30 }, place: 'coop', updatedAt: T0, lastCareAt: T0 - 1, sleeping: false,
      bond: { value: 80, day: 1, gained: 0 },
    },
  };
  const r = newCoop('Gift barn', testEnv(T0, 1));
  if (!r.ok) throw new Error(r.error);
  const coop = withEntry(r.coop, best);
  return Array.from({ length: 10 }, (_, i) => {
    const g = collectGift(coop, pet.id, testEnv(T0 + i * DAY, 1));
    if (!g.ok) throw new Error(g.error);
    return g.foodId;
  });
}

/** The first daily snack's food for a fresh coop, for each env seed. */
function snackOut(): number[] {
  return Array.from({ length: 10 }, (_, i) => {
    const env = testEnv(T0, i + 1);
    const r = newCoop('Snack barn', env);
    if (!r.ok) throw new Error(r.error);
    env.advance(DAY);
    const t = tick(r.coop, env);
    const e = t.events.find((x) => x.type === 'treat');
    if (!e || e.type !== 'treat') throw new Error('no treat');
    return e.foodId;
  });
}

// Every literal below was captured on the v0.16.0 code (before FOODS 11-14 and DISHES 8-11 were appended).
describe('the classic pools keep v0.16.0 results', () => {
  it('generate gives the v0.16.0 favourite and hated foods for seeds 1-20', () => {
    expect(genesOut()).toEqual({
      fresh: [[1, 9], [6, 10], [9, 10], [2, 9], [6, 9], [7, 8], [6, 4], [7, 10], [8, 3], [7, 9], [7, 4], [6, 1], [1, 3], [5, 8], [1, 5], [6, 4], [10, 1], [5, 8], [7, 8], [5, 8]],
      one: [[3, 10], [3, 6], [10, 9], [7, 8], [9, 10], [4, 6], [4, 10], [9, 8], [8, 6], [9, 1], [5, 6], [1, 3], [3, 5], [8, 7], [1, 5], [6, 4], [1, 8], [5, 7], [7, 8], [8, 7]],
      two: [[6, 7], [7, 8], [10, 2], [9, 10], [4, 5], [1, 7], [7, 1], [2, 6], [10, 9], [7, 8], [1, 2], [2, 7], [9, 10], [6, 10], [10, 4], [5, 10], [1, 7], [3, 10], [2, 3], [8, 4]],
    });
  });

  it('goalReward, goalBonus and festivalBonus give the v0.16.0 results', () => {
    expect(goalsOut()).toEqual({
      reward: [[3, 3, 10], [4, 6, 3], [9, 5, 1], [7, 4, 8], [7, 3, 3], [4, 5, 5], [1, 2, 8], [8, 4, 1], [1, 4, 5], [1, 6, 3]],
      bonus: [4, 2, 5, 6, 3, 5, 2, 5, 1, 7],
      festival: [7, 3, 1, 6, 2, 4, 3, 2, 4, 4],
    });
  });

  it('the spar reward food and the Best-pet gift give the v0.16.0 results', () => {
    expect(sparOut()).toEqual([
      ['56b2a028:b6542055', 5], ['7e72e95a:b53ff599', 7], ['953f8dc1:c6d29146', 8], ['6727a570:7288165f', 3], ['271edef7:b7cbf007', 7],
      ['a8eacf5f:dccaedeb', 5], ['0b691835:8a1fb86b', 2], ['0304f1bc:ee4ca729', 3], ['26f410c4:bc06f3ec', 3], ['eec958c8:f9a2bea4', 5],
    ]);
    expect(giftOut()).toEqual([8, 7, 7, 6, 7, 8, 6, 2, 3, 8]);
  });

  it('createCoop stocks only foods 1-10, and the daily snack picks from foods 1-10', () => {
    const r = newCoop('Stash barn', testEnv(T0, 1));
    if (!r.ok) throw new Error(r.error);
    expect(Object.keys(r.coop.inventory).map(Number).sort((a, b) => a - b)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(snackOut()).toEqual([8, 3, 6, 1, 4, 8, 8, 7, 2, 10]);
  });
});
