import { describe, expect, test } from 'vitest';
import { BASIC_FOOD_ID, TUNING } from '../data';
import type { GoalEvent } from '../data';
import { tuckIn } from './bondOps';
import { carePet, feedPet, newCoop, tick, withEntry } from './coop';
import { testEnv } from './env';
import { chooseEncounter, startExpedition } from './expeditionOps';
import { noteGoal } from './goals';
import { feedTreat, finishCook } from './kitchen';
import { finishGame } from './playOps';
import { addTally, noteEvents } from './tally';
import type { CoopState, OpResult, PetId, PetLife } from './types';

const T0 = Date.UTC(2026, 11, 5, 10, 0, 0);
const DAY = 86_400_000;
const H = 3_600_000;
const BRAVE = 3;
const SHY = 4;
const WOODS = 1;
const MATCH = 3;

function ok<T>(r: OpResult<T>): Extract<OpResult<T>, { ok: true }> {
  if (!r.ok) throw new Error(`expected ok, got ${r.error}`);
  return r as Extract<OpResult<T>, { ok: true }>;
}
const patchLife = (coop: CoopState, id: PetId, life: Partial<PetLife>): CoopState => {
  const e = coop.pets[id]!;
  return withEntry(coop, { ...e, life: { ...e.life, ...life } });
};

/** A coop whose starter egg has hatched; the pet is Brave and Shy, hates food 8 (in no dish it eats here), rested and awake. */
function hatched(): { coop: CoopState; env: ReturnType<typeof testEnv>; petId: PetId } {
  const env = testEnv(T0, 1);
  const start = ok(newCoop('Moon barn', env)).coop;
  env.advance(TUNING.hatchMs);
  const c = tick(start, env).coop;
  const petId = Object.keys(c.pets)[0]!;
  const e = c.pets[petId]!;
  const coop = withEntry(c, {
    pet: { ...e.pet, genes: { ...e.pet.genes, traits: [BRAVE, SHY], favFood: 9, hatedFood: 8 }, stats: { brawn: 30, speed: 30, wits: 30, charm: 30 } },
    life: { ...e.life, needs: { hunger: 50, fun: 40, energy: 80 }, updatedAt: env.now(), lastCareAt: env.now() - H, sleeping: false },
  });
  return { coop, env, petId };
}

const withGoals = (c: CoopState, ids: number[], now: number): CoopState => ({ ...c, goals: { day: Math.floor(now / DAY), items: ids.map((id) => ({ id, n: 0 })) } });

test('noteEvents adds one per event to tally (spar and spar-win both count) and returns the same goals and rewards as noteGoal', () => {
  const { coop } = hatched();
  const events: GoalEvent[][] = [['spar', 'spar-win'], ['spar'], ['pat'], ['game', 'game-medal'], ['tuck']];
  for (const ids of [[11, 12, 4], [1, 2, 13], [3, 6, 9]]) {
    let viaEvents = withGoals(coop, ids, T0);
    let viaGoal = viaEvents;
    for (const ev of events) {
      viaEvents = noteEvents(viaEvents, ev, T0);
      viaGoal = noteGoal(viaGoal, ev, T0);
      const { tally, festival: _f, ...rest } = viaEvents;
      expect(rest).toEqual(viaGoal);
      expect(tally).toBeDefined();
    }
    expect(viaEvents.tally).toEqual({ spar: 2, 'spar-win': 1, pat: 1, game: 1, 'game-medal': 1, tuck: 1 });
  }
  // Counts add to what is already there, and a coop with no goals stored still counts.
  const c = noteEvents({ ...coop, tally: { pat: 49, cook: 3 } }, ['pat', 'pat'], T0);
  expect(c.tally).toEqual({ pat: 51, cook: 3 });
  expect(noteEvents(coop, ['ball'], T0 + 5 * DAY).tally).toEqual({ ball: 1 });
});

test('addTally with no events returns the coop itself', () => {
  const { coop } = hatched();
  expect(addTally(coop, [])).toBe(coop);
  expect(noteEvents(coop, [], T0)).toBe(coop);
  expect(addTally(coop, ['feed']).tally).toEqual({ feed: 1 });
  expect(coop.tally).toBeUndefined();
});

test('feeding, patting, a trip, a choice, cooking, a treat, a finished game and a tuck-in each count once through their ops', () => {
  // Feeding and patting.
  {
    const { coop, env, petId } = hatched();
    const hungry = patchLife(coop, petId, { needs: { hunger: 10, fun: 50, energy: 80 } });
    const fed = ok(feedPet(hungry, petId, BASIC_FOOD_ID, env));
    expect(fed.reaction === 'yum' || fed.reaction === 'love').toBe(true);
    expect(fed.coop.tally).toEqual({ feed: 1 });
    const patted = ok(carePet(coop, petId, 'pat', env));
    expect(patted.coop.tally).toEqual({ pat: 1 });
    // A pat on cooldown counts for nothing.
    expect(ok(carePet(patted.coop, petId, 'pat', env)).coop.tally).toEqual({ pat: 1 });
  }
  // A trip and a choice on it.
  {
    const { coop, env, petId } = hatched();
    const trip = ok(startExpedition(coop, petId, WOODS, env)).coop;
    expect(trip.tally).toEqual({ trip: 1 });
    const exp = trip.pets[petId]!.life.away!;
    env.advance(exp.startedAt + exp.encounters![0]!.at - env.now());
    const chose = ok(chooseEncounter(trip, petId, 0, { kind: 'stat', stat: exp.encounters![0]!.options[0] }, env)).coop;
    expect(chose.tally).toEqual({ trip: 1, choice: 1 });
  }
  // Cooking, a treat and a tuck-in.
  {
    const { coop, env, petId } = hatched();
    const cooked = ok(finishCook({ ...coop, inventory: { 1: 2, 3: 1 } }, 1, { sessionId: 's', game: 'stir', score: 30 }, env.now())).coop;
    expect(cooked.tally).toEqual({ cook: 1 });
    const tired = patchLife({ ...coop, treats: { 1: 2 } }, petId, { needs: { hunger: 50, fun: 40, energy: 10 } });
    const treated = ok(feedTreat(tired, petId, 1, env));
    expect(treated.reaction).toBe('perky');
    expect(treated.coop.tally).toEqual({ treat: 1 });
    const asleep = patchLife(coop, petId, { sleeping: true });
    expect(ok(tuckIn(asleep, petId, env)).coop.tally).toEqual({ tuck: 1 });
  }
  // A finished game counts once as a game, whatever the score.
  {
    const { coop, env, petId } = hatched();
    const played = ok(finishGame(coop, petId, { sessionId: '000000000001', gameId: MATCH, score: 0, gaveUp: false }, env)).coop;
    expect(played.tally).toEqual({ game: 1 });
  }
});

/** Wednesday 2026-12-23 12:00 UTC: week 2973, the Snuggle Festival (feed 8, pat 10, tuck 2), in every time zone. */
const SNUGGLE_WED = Date.UTC(2026, 11, 23, 12);

test('noteEvents also counts toward the festival and still pays goals and tally exactly as noteGoal(addTally(...)) on a coop whose festival does not match', () => {
  const { coop } = hatched();
  const events: GoalEvent[][] = [['spar', 'spar-win'], ['spar'], ['game', 'game-medal'], ['cook'], ['trip', 'choice']];
  for (const ids of [[11, 12, 1], [2, 9, 6]]) {
    let viaEvents = withGoals(coop, ids, SNUGGLE_WED);
    let viaParts = viaEvents;
    for (const ev of events) {
      viaEvents = noteEvents(viaEvents, ev, SNUGGLE_WED);
      viaParts = noteGoal(addTally(viaParts, ev), ev, SNUGGLE_WED);
      expect(viaEvents).toEqual(viaParts);
    }
    expect(viaEvents.festival).toBeUndefined();
  }
  // A matching event moves the festival as well as the tally and goals.
  const patted = noteEvents(withGoals(coop, [4, 1, 6], SNUGGLE_WED), ['pat', 'pat'], SNUGGLE_WED);
  expect(patted.festival).toEqual({ week: 2973, steps: [0, 2, 0] });
  expect(patted.tally).toEqual({ pat: 2 });
  expect(patted.goals!.items[0]).toEqual({ id: 4, n: 2, done: true });
  // Finishing counts in tally.festival next to the events.
  const almost = noteEvents(coop, [...Array(8).fill('feed'), ...Array(10).fill('pat'), 'tuck'] as GoalEvent[], SNUGGLE_WED);
  expect(noteEvents(almost, ['tuck'], SNUGGLE_WED).tally).toEqual({ feed: 8, pat: 10, tuck: 2, festival: 1 });
});

test('patting through petAction during the Snuggle Festival week moves its pat step', () => {
  const env = testEnv(Date.UTC(2026, 11, 22, 12), 1);
  const start = ok(newCoop('Moon barn', env)).coop;
  env.advance(TUNING.hatchMs);
  const c = tick(start, env).coop;
  const petId = Object.keys(c.pets)[0]!;
  const awake = patchLife(c, petId, { needs: { hunger: 50, fun: 40, energy: 80 }, updatedAt: env.now(), lastCareAt: env.now() - H, sleeping: false });
  const patted = ok(carePet(awake, petId, 'pat', env)).coop;
  expect(patted.festival).toEqual({ week: 2973, steps: [0, 1, 0] });
  expect(patted.tally).toEqual({ pat: 1 });
});
