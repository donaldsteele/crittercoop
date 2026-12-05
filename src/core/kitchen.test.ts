import { describe, expect, it } from 'vitest';
import { GATHER_DROPS, KITCHEN_TUNING, TUNING } from '../data';
import { testEnv } from './env';
import { newCoop, withEntry, dayIndex } from './coop';
import {
  feedTreat, finishCook, finishGather, gatherYield, kitchenTier, missingFor, treatGain,
} from './kitchen';
import type { CoopState, Genes, Needs, OpResult, Pet, PetEntry } from './types';

const T0 = Date.UTC(2026, 11, 5, 10, 0, 0);
const DAY = 86_400_000;
const sum = (r: Record<number, number>): number => Object.values(r).reduce((a, b) => a + b, 0);

function entry(over: {
  needs?: Partial<Needs>; sleeping?: boolean; treats?: { day: number; count: number }; fav?: number; hated?: number;
} = {}): PetEntry {
  const genes: Genes = {
    speciesId: 1, formId: 0, patternId: 0, size: 'normal', traits: [0, 0], favFood: over.fav ?? 9, hatedFood: over.hated ?? 8,
    favGame: 0, fear: 0, habit: 0, speech: 1, quirk: 1,
  };
  const pet: Pet = {
    id: 'abcdef0123456789', name: 'Pip', seed: 1, genes, stats: { brawn: 1, speed: 1, wits: 1, charm: 1 },
    stage: 'baby', bornAt: T0, coopAgeMs: 0, careScore: 0,
    origin: { coopId: 'c0ffee00', coopName: 'Test', how: 'hatched' }, lineage: [],
  };
  return {
    pet,
    life: {
      needs: { hunger: 40, fun: 40, energy: 0, ...over.needs },
      place: 'coop', updatedAt: T0, lastCareAt: T0 - 1, sleeping: over.sleeping ?? false,
      ...(over.treats ? { treats: over.treats } : {}),
    },
  };
}

function coopWith(e: PetEntry, treats: Record<number, number> = { 1: 2 }, inventory?: Record<number, number>): CoopState {
  const r = newCoop('K', testEnv(T0, 1));
  if (!r.ok) throw new Error(r.error);
  const base = withEntry(r.coop, e);
  return { ...base, treats, ...(inventory ? { inventory } : {}) };
}
function ok<T>(r: OpResult<T>): OpResult<T> & { ok: true } {
  if (!r.ok) throw new Error(`expected ok, got ${r.error}`);
  return r;
}

describe('treatGain', () => {
  it.each([[0, 40], [1, 30], [2, 20], [3, 15], [4, 10], [8, 10]])('treat number %i gives %i', (count, gain) => {
    expect(treatGain(entry({ treats: { day: dayIndex(T0), count } }), 1, T0)).toEqual({ gain });
  });
  it('no treats yet counts as the first', () => {
    expect(treatGain(entry(), 1, T0)).toEqual({ gain: 40 });
  });
  it('hearty adds the bonus (5th: 20)', () => {
    expect(treatGain(entry({ treats: { day: dayIndex(T0), count: 4 } }), 6, T0)).toEqual({ gain: 10 + TUNING.treatHeartyBonus });
  });
  it('clamps to the room left and refuses when not tired', () => {
    expect(treatGain(entry({ needs: { energy: 94 } }), 1, T0)).toEqual({ gain: 6 });
    expect(treatGain(entry({ needs: { energy: 95 } }), 1, T0)).toEqual({ refusal: 'not-tired' });
  });
  it('a hated ingredient is yuck (dish 3 uses food 9, dish 2 uses 8)', () => {
    expect(treatGain(entry(), 2, T0)).toEqual({ refusal: 'yuck' });
  });
  it('the count resets on a later day', () => {
    const e = entry({ treats: { day: dayIndex(T0), count: 6 } });
    expect(treatGain(e, 1, T0)).toEqual({ gain: 10 });
    expect(treatGain(e, 1, T0 + DAY)).toEqual({ gain: 40 });
  });
});

describe('feedTreat', () => {
  const env = () => testEnv(T0, 1);
  it('wakes a sleeping pet, eats, and takes one treat', () => {
    const c = coopWith(entry({ sleeping: true }), { 1: 2 });
    const r = ok(feedTreat(c, 'abcdef0123456789', 1, env()));
    expect(r.reaction).toBe('perky');
    expect(r.gain).toBe(40);
    const e = r.coop.pets['abcdef0123456789']!;
    expect(e.life.sleeping).toBe(false);
    expect(e.life.needs.energy).toBe(40);
    expect(e.life.needs.fun).toBe(40 + TUNING.treatFun);
    expect(e.life.lastCareAt).toBe(T0);
    expect(e.pet.careScore).toBe(1);
    expect(e.life.treats).toEqual({ day: dayIndex(T0), count: 1 });
    expect(r.coop.treats![1]).toBe(1);
  });
  it('a treat adds 1 Bond; a refusal adds none', () => {
    const r = ok(feedTreat(coopWith(entry(), { 1: 2 }), 'abcdef0123456789', 1, env()));
    expect(r.coop.pets['abcdef0123456789']!.life.bond?.value).toBe(1);
    const c = coopWith(entry({ needs: { energy: 96 } }), { 1: 2 });
    const x = ok(feedTreat(c, 'abcdef0123456789', 1, env()));
    expect(x.coop.pets['abcdef0123456789']!.life.bond).toBeUndefined();
  });
  it('a favFood ingredient adds the fav fun bonus', () => {
    const c = coopWith(entry(), { 3: 1 });
    const r = ok(feedTreat(c, 'abcdef0123456789', 3, env()));
    expect(r.coop.pets['abcdef0123456789']!.life.needs.fun).toBe(40 + 5 + 15);
  });
  it('a refusal changes nothing', () => {
    const c = coopWith(entry({ needs: { energy: 96 }, treats: { day: dayIndex(T0), count: 2 } }), { 1: 2 });
    const r = ok(feedTreat(c, 'abcdef0123456789', 1, env()));
    expect(r.reaction).toBe('not-tired');
    expect(r.gain).toBe(0);
    expect(r.coop.treats).toEqual({ 1: 2 });
    const e = r.coop.pets['abcdef0123456789']!;
    expect(e.life.treats).toEqual({ day: dayIndex(T0), count: 2 });
    expect(e.life.needs).toEqual({ hunger: 40, fun: 40, energy: 96 });
    const y = ok(feedTreat(coopWith(entry(), { 2: 1 }), 'abcdef0123456789', 2, env()));
    expect(y.reaction).toBe('yuck');
    expect(y.coop.treats).toEqual({ 2: 1 });
  });
  it("fails 'no-treat' with no stock, 'no-pet' for a stranger", () => {
    const c = coopWith(entry(), { 1: 0 });
    expect(feedTreat(c, 'abcdef0123456789', 1, env())).toEqual({ ok: false, error: 'no-treat' });
    expect(feedTreat(c, 'nope', 1, env())).toEqual({ ok: false, error: 'no-pet' });
  });
});

describe('gatherYield', () => {
  it('count by tier and deterministic', () => {
    expect(sum(gatherYield('pond', 0, 7))).toBe(2);
    expect(sum(gatherYield('pond', 2, 7))).toBe(5);
    expect([3, 4]).toContain(sum(gatherYield('pond', 1, 7)));
    expect(gatherYield('forage', 2, 99)).toEqual(gatherYield('forage', 2, 99));
  });
  it('berry patch drops only its foods, starfruit rarer than glowberry', () => {
    let star = 0, glow = 0;
    const allowed = new Set(GATHER_DROPS['berry-patch'].map((d) => d[0]));
    for (let s = 0; s < 1000; s++) {
      const y = gatherYield('berry-patch', 2, s);
      for (const k of Object.keys(y)) expect(allowed.has(Number(k))).toBe(true);
      star += y[10] ?? 0;
      glow += y[3] ?? 0;
    }
    expect(star).toBeGreaterThan(0);
    expect(star).toBeLessThan(glow);
  });
});

describe('finishGather', () => {
  const c = coopWith(entry(), {}, { 1: 1 });
  it('adds the yield to the inventory', () => {
    const r = ok(finishGather(c, { sessionId: 's', game: 'pond', score: KITCHEN_TUNING.pond.tiers[1] }, 5, T0));
    expect(sum(r.found)).toBe(5);
    expect(sum(r.coop.inventory) - sum(c.inventory)).toBe(5);
  });
  it('rejects stir and bad scores', () => {
    for (const bad of [
      { sessionId: 's', game: 'stir' as const, score: 5 },
      { sessionId: 's', game: 'pond' as const, score: NaN },
      { sessionId: 's', game: 'pond' as const, score: -1 },
    ]) expect(finishGather(c, bad, 1, T0)).toEqual({ ok: false, error: 'bad-result' });
  });
});

describe('finishCook', () => {
  const stir = (score: number) => ({ sessionId: 's', game: 'stir' as const, score });
  const c = coopWith(entry(), {}, { 1: 2, 3: 1 });
  it('tier 1 makes one, tier 2 makes two, and uses ingredients', () => {
    const t1 = ok(finishCook(c, 1, stir(kitchenTierScore(1)), T0));
    expect(t1.made).toBe(1);
    expect(t1.coop.inventory).toMatchObject({ 1: 0, 3: 0 });
    expect(t1.coop.treats).toEqual({ 1: 1 });
    const t2 = ok(finishCook(c, 1, stir(kitchenTierScore(2)), T0));
    expect(t2.made).toBe(2);
    expect(t2.coop.treats).toEqual({ 1: 2 });
  });
  it('fails missing and changes nothing; missingFor says what', () => {
    const short = coopWith(entry(), {}, { 1: 1, 3: 1 });
    expect(finishCook(short, 1, stir(30), T0)).toEqual({ ok: false, error: 'missing' });
    expect(missingFor(short, 1)).toEqual({ 1: 1 });
    expect(missingFor(c, 1)).toEqual({});
  });
  it('rejects unknown dish and bad results', () => {
    expect(finishCook(c, 99, stir(30), T0)).toEqual({ ok: false, error: 'no-dish' });
    expect(finishCook(c, 1, { sessionId: 's', game: 'pond', score: 30 }, T0)).toEqual({ ok: false, error: 'bad-result' });
    expect(finishCook(c, 1, stir(NaN), T0)).toEqual({ ok: false, error: 'bad-result' });
  });
});

function kitchenTierScore(tier: 1 | 2): number {
  for (let s = 0; s < 1000; s++) if (kitchenTier('stir', s) === tier) return s;
  throw new Error('unreachable tier');
}
describe('kitchenTier', () => {
  it('uses the thresholds', () => {
    expect(kitchenTier('pond', 0)).toBe(0);
    expect(kitchenTier('pond', KITCHEN_TUNING.pond.tiers[0])).toBe(1);
    expect(kitchenTier('pond', KITCHEN_TUNING.pond.tiers[1])).toBe(2);
  });
});

describe('kitchen best scores', () => {
  it('finishGather records the best and reports it', () => {
    const c = coopWith(entry(), {}, { 1: 1 });
    const a = ok(finishGather(c, { sessionId: 's', game: 'pond', score: 7.5 }, 1, T0));
    expect(a.coop.kitchenBest).toEqual({ pond: 7.5 });
    expect(a.best).toMatchObject({ score: 7.5, isNew: true });
    const b = ok(finishGather(a.coop, { sessionId: 's', game: 'pond', score: 3 }, 1, T0));
    expect(b.coop.kitchenBest).toEqual({ pond: 7.5 });
    expect(b.best).toMatchObject({ score: 7.5, isNew: false });
  });
  it('finishCook records the stir best and a medal rise', () => {
    const c = coopWith(entry(), {}, { 1: 2, 3: 1 });
    const r = ok(finishCook(c, 1, { sessionId: 's', game: 'stir', score: kitchenTierScore(2) }, T0));
    expect(r.coop.kitchenBest).toEqual({ stir: kitchenTierScore(2) });
    expect(r.best).toMatchObject({ isNew: true, medal: 'gold', medalUp: true });
  });
  it('a score of 0 leaves kitchenBest absent', () => {
    const c = coopWith(entry(), {}, { 1: 1 });
    const r = ok(finishGather(c, { sessionId: 's', game: 'pond', score: 0 }, 1, T0));
    expect(r.coop.kitchenBest).toBeUndefined();
  });
});

/** `coop` with today's goals set by hand, and the progress of one goal. */
const goalsAt = (coop: CoopState, now: number, ids: number[]): CoopState => ({ ...coop, goals: { day: Math.floor(now / DAY), items: ids.map((id) => ({ id, n: 0 })) } });
const goalN = (coop: CoopState, id: number): number | undefined => coop.goals?.items.find((i) => i.id === id)?.n;

describe('daily goal hooks', () => {
  it('finishGather counts a gather, a bad result does not', () => {
    const c = goalsAt(coopWith(entry(), {}, { 1: 1 }), T0, [8, 9, 1]);
    expect(goalN(ok(finishGather(c, { sessionId: 's', game: 'pond', score: 3 }, 1, T0)).coop, 8)).toBe(1);
    expect(finishGather(c, { sessionId: 's', game: 'stir', score: 3 }, 1, T0).ok).toBe(false);
  });
  it('finishCook counts a cook, a missing-ingredient cook does not', () => {
    const c = goalsAt(coopWith(entry(), {}, { 1: 2, 3: 1 }), T0, [8, 9, 1]);
    expect(goalN(ok(finishCook(c, 1, { sessionId: 's', game: 'stir', score: 30 }, T0)).coop, 9)).toBe(1);
    expect(finishCook({ ...c, inventory: {} }, 1, { sessionId: 's', game: 'stir', score: 30 }, T0).ok).toBe(false);
  });
  it('feedTreat counts a treat that was eaten, not a refusal', () => {
    const c = goalsAt(coopWith(entry({ needs: { energy: 10 } })), T0, [10, 1, 6]);
    expect(goalN(ok(feedTreat(c, 'abcdef0123456789', 1, testEnv(T0, 1))).coop, 10)).toBe(1);
    const full = goalsAt(coopWith(entry({ needs: { energy: 100 } })), T0, [10, 1, 6]);
    const r = ok(feedTreat(full, 'abcdef0123456789', 1, testEnv(T0, 1)));
    expect(r.reaction).toBe('not-tired');
    expect(goalN(r.coop, 10)).toBe(0);
  });
});
