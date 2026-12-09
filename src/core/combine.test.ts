import { describe, expect, it } from 'vitest';
import { TUNING } from '../data';
import { canCombine, combinePets, cooldownLeftMs, foundRecipeIds } from './combine';
import { newCoop, refOf, tick } from './coop';
import { newEggId, testEnv } from './env';
import { startExpedition } from './expeditionOps';
import { rollPet, shortIdOf } from './generate';
import type { CoopState, Egg, OpResult, PetId, PetLife } from './types';

const T0 = Date.UTC(2026, 11, 3, 10, 0, 0);
const MIN = 60_000;
const H = 3_600_000;
const DAY = 86_400_000;
const FOX = 1;
const OWL = 2;
const PHOENIX = 10;
const EMBERFOX = 13;

type Env = ReturnType<typeof testEnv>;

function ok<T>(r: OpResult<T>): Extract<OpResult<T>, { ok: true }> {
  if (!r.ok) throw new Error(`expected ok, got ${r.error}`);
  return r as Extract<OpResult<T>, { ok: true }>;
}

const lifeOf = (coop: CoopState, id: PetId): PetLife => coop.pets[id]!.life;

function patchLife(coop: CoopState, id: PetId, life: Partial<PetLife>): CoopState {
  const e = coop.pets[id]!;
  return { ...coop, pets: { ...coop.pets, [id]: { ...e, life: { ...e.life, ...life } } } };
}

/** Full needs at `now`, so only the cooldown can refuse. */
const rested = (coop: CoopState, id: PetId, now: number): CoopState =>
  patchLife(coop, id, { needs: { hunger: 100, fun: 100, energy: 100 }, updatedAt: now, sleeping: false });

/** Add an adult with full needs, made by `rollPet`. */
function addAdult(coop: CoopState, id: PetId, speciesId: number, seed: number, now: number): CoopState {
  const pet = {
    ...rollPet({ id, speciesId, seed, now: now - 4 * DAY, origin: { coopId: coop.coopId, coopName: coop.coopName, how: 'hatched' } }),
    stage: 'adult' as const,
  };
  const life: PetLife = { needs: { hunger: 100, fun: 100, energy: 100 }, place: 'coop', updatedAt: now, lastCareAt: now - H, sleeping: false };
  return { ...coop, pets: { ...coop.pets, [id]: { pet, life } } };
}

const A = 'aaaaaaaaaaa1';
const B = 'bbbbbbbbbbb2';
const C = 'ccccccccccc3';
const D = 'ddddddddddd4';

/** An empty-egged coop holding adults A and B of the given species. */
function setup(speciesA = FOX, speciesB = OWL, seed = 1): { coop: CoopState; env: Env } {
  const env = testEnv(T0, seed);
  const made = ok(newCoop('Moon barn', env)).coop;
  let coop: CoopState = { ...made, eggs: [] };
  coop = addAdult(coop, A, speciesA, 101, T0);
  coop = addAdult(coop, B, speciesB, 202, T0);
  return { coop, env };
}

function eggLike(coop: CoopState, id: string, incubating: boolean, hatchAt?: number): Egg {
  return {
    id, speciesId: FOX, parents: [], hatchSeed: 7, origin: { coopId: coop.coopId, coopName: coop.coopName, how: 'hatched' },
    incubating, ...(hatchAt !== undefined ? { hatchAt } : {}), arrivedAt: T0 - H,
  };
}

describe('diary', () => {
  it('combinePets adds {k 12, a eggSpecies} to both parents', () => {
    const { coop, env } = setup();
    const r = ok(combinePets(coop, A, B, env));
    for (const id of [A, B]) expect(r.coop.pets[id]!.life.diary).toEqual([{ at: T0, k: 12, a: r.speciesId }]);
  });
});

describe('combinePets', () => {
  it('two adults lay an egg with both parents', () => {
    const { coop, env } = setup();
    const r = ok(combinePets(coop, A, B, env));
    expect(r.coop.eggs).toHaveLength(1);
    const egg = r.coop.eggs[0]!;
    expect(egg.id).toBe(r.eggId);
    expect(egg.speciesId).toBe(r.speciesId);
    expect([FOX, OWL]).toContain(r.speciesId);
    expect(r.recipeId).toBeUndefined();
    expect(r.firstFind).toBe(false);
    expect(egg.parents.map((p) => p.ref)).toEqual([refOf(coop.pets[A]!.pet), refOf(coop.pets[B]!.pet)]);
    expect(egg.parents.map((p) => p.genes)).toEqual([coop.pets[A]!.pet.genes, coop.pets[B]!.pet.genes]);
    expect(egg.origin).toEqual({ coopId: coop.coopId, coopName: 'Moon barn', how: 'hatched' });
    expect(r.placed).toBe('incubator');
    expect(egg.incubating).toBe(true);
    expect(egg.hatchAt).toBe(T0 + 10 * MIN);
    expect(egg.arrivedAt).toBe(T0);
    expect(Object.keys(r.coop.pets)).toEqual([A, B]); // both parents stay
  });

  it('draws the egg id, then the hatch seed, from env after validation', () => {
    const { coop, env } = setup();
    const twin = testEnv(T0, 1);
    ok(newCoop('Moon barn', twin)); // keep the twin in step with setup's draws
    const r = ok(combinePets(coop, A, B, env));
    expect(r.eggId).toBe(newEggId(twin));
    expect(r.coop.eggs[0]!.hatchSeed).toBe(twin.randomU32() >>> 0);
    expect(env.randomU32()).toBe(twin.randomU32()); // nothing else was drawn

    // A refusal draws nothing.
    const refused = combinePets(r.coop, A, B, env);
    expect(refused.ok).toBe(false);
    expect(env.randomU32()).toBe(twin.randomU32());
  });

  it('fox and phoenix find recipe 1', () => {
    const { coop, env } = setup(FOX, PHOENIX);
    const r = ok(combinePets(coop, A, B, env));
    expect(r.speciesId).toBe(EMBERFOX);
    expect(r.recipeId).toBe(1);
    expect(r.firstFind).toBe(true);
    expect(r.coop.recipes![1]).toBe(T0);
    expect(r.coop.eggs[0]!.speciesId).toBe(EMBERFOX);
  });

  it('finding the same recipe again is not a first find', () => {
    const { coop, env } = setup(PHOENIX, FOX);
    const first = ok(combinePets(coop, A, B, env)).coop;
    env.advance(H);
    let next = addAdult(first, C, FOX, 303, env.now());
    next = addAdult(next, D, PHOENIX, 404, env.now());
    const r = ok(combinePets(next, C, D, env));
    expect(r.recipeId).toBe(1);
    expect(r.firstFind).toBe(false);
    expect(r.coop.recipes![1]).toBe(T0);
    expect(r.coop.eggs).toHaveLength(2);
  });

  it('the parents pay the cost and start their cooldown', () => {
    let { coop, env } = setup();
    coop = patchLife(coop, A, { needs: { hunger: 100, fun: 95, energy: 100 } });
    coop = patchLife(coop, B, { needs: { hunger: 100, fun: 50, energy: 40 } });
    const r = ok(combinePets(coop, A, B, env));
    const a = lifeOf(r.coop, A);
    const b = lifeOf(r.coop, B);
    expect(a.needs).toEqual({ hunger: 100, fun: 100, energy: 85 });
    expect(b.needs).toEqual({ hunger: 100, fun: 60, energy: 25 });
    for (const l of [a, b]) {
      expect(l.lastCareAt).toBe(T0);
      expect(l.combinedAt).toBe(T0);
      expect(l.updatedAt).toBe(T0);
    }
  });

  it('advances both parents to now before paying', () => {
    const { coop, env } = setup();
    env.advance(H);
    const r = ok(combinePets(coop, A, B, env));
    for (const id of [A, B]) {
      const l = lifeOf(r.coop, id);
      expect(l.updatedAt).toBe(T0 + H);
      expect(l.needs.energy).toBeLessThan(100 - TUNING.combineEnergy);
      expect(r.coop.pets[id]!.pet.coopAgeMs).toBe(coop.pets[id]!.pet.coopAgeMs + H);
    }
  });

  describe('refusals', () => {
    const rows: [string, string, (c: CoopState, env: Env) => CoopState][] = [
      ['no-pet', 'no-pet', (c) => {
        const { [A]: _gone, ...pets } = c.pets;
        return { ...c, pets };
      }],
      ['a baby', 'baby', (c) => ({ ...c, pets: { ...c.pets, [A]: { ...c.pets[A]!, pet: { ...c.pets[A]!.pet, stage: 'baby' } } } })],
      ['in the Meadow', 'in-meadow', (c) => patchLife(c, A, { place: 'meadow' })],
      ['away on a trip', 'away', (c, env) => ok(startExpedition(c, A, 1, env)).coop],
      ['ran away', 'ran-away', (c) => patchLife(c, A, { ranAwayAt: T0 - H })],
      ['asleep', 'asleep', (c) => patchLife(c, A, { sleeping: true })],
      ['Energy 29', 'tired', (c) => patchLife(c, A, { needs: { hunger: 100, fun: 100, energy: 29 } })],
      ['combined 23 h ago', 'cooldown', (c) => patchLife(c, A, { combinedAt: T0 - 23 * H })],
    ];
    for (const [name, error, prepare] of rows) {
      it(`${name} → ${error}, either way round`, () => {
        const { coop: base, env } = setup();
        const coop = prepare(base, testEnv(T0, 9));
        for (const [x, y] of [[A, B], [B, A]] as const) {
          const snapshot = structuredClone(coop);
          const r = combinePets(coop, x, y, env);
          expect(r).toEqual({ ok: false, error });
          expect(coop).toEqual(snapshot);
        }
      });
    }

    it('same-pet', () => {
      const { coop, env } = setup();
      expect(combinePets(coop, A, A, env)).toEqual({ ok: false, error: 'same-pet' });
    });

    it('same-pet comes before any other check', () => {
      const { coop, env } = setup();
      expect(combinePets(coop, 'nope', 'nope', env)).toEqual({ ok: false, error: 'same-pet' });
    });

    it('the first parent is checked before the second', () => {
      let { coop, env } = setup();
      coop = patchLife(coop, A, { sleeping: true });
      coop = patchLife(coop, B, { place: 'meadow' });
      expect(combinePets(coop, A, B, env)).toEqual({ ok: false, error: 'asleep' });
      expect(combinePets(coop, B, A, env)).toEqual({ ok: false, error: 'in-meadow' });
    });
  });

  it('combining the same pair again is refused with cooldown', () => {
    const { coop, env } = setup();
    const once = ok(combinePets(coop, A, B, env)).coop;
    env.advance(MIN);
    expect(combinePets(once, A, B, env)).toEqual({ ok: false, error: 'cooldown' });
    expect(combinePets(once, B, A, env)).toEqual({ ok: false, error: 'cooldown' });
    expect(once.eggs).toHaveLength(1);
  });

  it('a refused combine changes nothing', () => {
    const { coop, env } = setup();
    const once = ok(combinePets(coop, A, B, env)).coop;
    const snapshot = structuredClone(once);
    const r = combinePets(once, A, B, env);
    expect(r.ok).toBe(false);
    expect('coop' in r).toBe(false);
    expect(once).toEqual(snapshot);
  });

  it('the cooldown ends after 24 h', () => {
    const { coop, env } = setup();
    const once = ok(combinePets(coop, A, B, env)).coop;
    const combinedAt = lifeOf(once, A).combinedAt!;
    const cd = TUNING.combineCooldownMs;
    expect(cd).toBe(24 * H);

    let now = combinedAt + cd - 1;
    let c = rested(rested(once, A, now), B, now);
    expect(canCombine(c.pets[A], now)).toEqual({ ok: false, reason: 'cooldown' });
    expect(cooldownLeftMs(c.pets[A]!, now)).toBe(1);

    now = combinedAt + cd;
    c = rested(rested(once, A, now), B, now);
    expect(canCombine(c.pets[A], now)).toEqual({ ok: true });
    expect(cooldownLeftMs(c.pets[A]!, now)).toBe(0);
    env.advance(cd);
    expect(ok(combinePets(c, A, B, env)).coop.eggs).toHaveLength(2);
  });

  it('cooldownLeftMs counts down and is 0 before the first combine', () => {
    const { coop } = setup();
    expect(cooldownLeftMs(coop.pets[A]!, T0)).toBe(0);
    const c = patchLife(coop, A, { combinedAt: T0 - 23 * H });
    expect(cooldownLeftMs(c.pets[A]!, T0)).toBe(H);
  });

  it('a clock before combinedAt counts as ready', () => {
    const { coop } = setup();
    const combinedAt = T0 + H; // now = combinedAt − 1 h
    const c = patchLife(coop, A, { combinedAt });
    expect(cooldownLeftMs(c.pets[A]!, T0)).toBe(0);
    expect(canCombine(c.pets[A], T0)).toEqual({ ok: true });
  });

  it('canCombine checks readiness before baby and cooldown', () => {
    const { coop } = setup();
    expect(canCombine(undefined, T0)).toEqual({ ok: false, reason: 'no-pet' });
    const e = coop.pets[A]!;
    const babyAsleep = { pet: { ...e.pet, stage: 'baby' as const }, life: { ...e.life, sleeping: true, combinedAt: T0 } };
    expect(canCombine(babyAsleep, T0)).toEqual({ ok: false, reason: 'asleep' });
    const babyCooling = { ...babyAsleep, life: { ...babyAsleep.life, sleeping: false } };
    expect(canCombine(babyCooling, T0)).toEqual({ ok: false, reason: 'baby' });
  });

  it('basket-full spends nothing', () => {
    const { coop: base, env } = setup();
    const eggs = Array.from({ length: TUNING.expEggCap }, (_, i) => eggLike(base, `e${String(i).padStart(11, '0')}`, false));
    const coop = { ...base, eggs };
    const r = combinePets(coop, A, B, env);
    expect(r).toEqual({ ok: false, error: 'basket-full' });
    expect(lifeOf(coop, A).combinedAt).toBeUndefined();
    expect(lifeOf(coop, B).combinedAt).toBeUndefined();
    expect(coop.eggs).toHaveLength(TUNING.expEggCap);
  });

  it('a third egg waits in the basket, and tick starts it once a slot frees', () => {
    const { coop: base, env } = setup();
    const coop = { ...base, eggs: [eggLike(base, 'e00000000001', true, T0 + 5 * MIN), eggLike(base, 'e00000000002', true, T0 + 5 * MIN)] };
    const r = ok(combinePets(coop, A, B, env));
    expect(r.placed).toBe('basket');
    const egg = r.coop.eggs.find((e) => e.id === r.eggId)!;
    expect(egg.incubating).toBe(false);
    expect(egg.hatchAt).toBeUndefined();
    expect(egg.arrivedAt).toBe(T0);

    env.advance(5 * MIN);
    const t = tick(r.coop, env);
    expect(t.events.filter((e) => e.type === 'hatched')).toHaveLength(2);
    const started = t.coop.eggs.find((e) => e.id === r.eggId)!;
    expect(started.incubating).toBe(true);
    expect(started.hatchAt).toBe(env.now() + TUNING.hatchMs);
  });

  it('the egg hatches a blended baby through tick', () => {
    const { coop, env } = setup(FOX, PHOENIX);
    const r = ok(combinePets(coop, A, B, env));
    env.advance(TUNING.hatchMs);
    const t = tick(r.coop, env);
    const hatched = t.events.find((e) => e.type === 'hatched');
    expect(hatched).toBeDefined();
    if (hatched?.type !== 'hatched') throw new Error('no hatch');
    const baby = t.coop.pets[hatched.petId]!.pet;
    const refs = [refOf(coop.pets[A]!.pet), refOf(coop.pets[B]!.pet)];
    expect(baby.genes.speciesId).toBe(EMBERFOX);
    expect(baby.lineage).toEqual(refs);
    expect(baby.origin).toEqual({ coopId: coop.coopId, coopName: 'Moon barn', how: 'hatched' });
    expect(t.coop.registry[shortIdOf(baby.id)]!.parents).toEqual(refs.map((p) => p.shortId));
    expect(t.coop.eggs).toHaveLength(0);
  });

  it('registers both parents', () => {
    const { coop, env } = setup();
    const r = ok(combinePets(coop, A, B, env));
    for (const id of [A, B]) {
      const pet = coop.pets[id]!.pet;
      expect(r.coop.registry[shortIdOf(id)]).toEqual({ shortId: shortIdOf(id), name: pet.name, speciesId: pet.genes.speciesId, parents: [] });
    }
  });
});

describe('foundRecipeIds', () => {
  it('ignores unknown IDs', () => {
    const { coop } = setup();
    expect(foundRecipeIds({ ...coop, recipes: { 1: T0, 99: T0 } })).toEqual([1]);
  });

  it('is ascending, and empty when nothing is found', () => {
    const { coop } = setup();
    expect(foundRecipeIds({ ...coop, recipes: { 8: T0, 3: T0, 1: T0 } })).toEqual([1, 3, 8]);
    expect(foundRecipeIds({ ...coop, recipes: {} })).toEqual([]);
    const { recipes: _none, ...noField } = coop;
    expect(foundRecipeIds(noField)).toEqual([]);
  });
});
