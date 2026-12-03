import { describe, expect, it } from 'vitest';
import { TUNING } from '../data';
import { growsUpInMs, growUp, isGrownUp } from './growth';
import type { Genes, Pet, PetEntry, Stats } from './types';

const H = 3_600_000;

function entry(coopAgeMs: number, stats: Partial<Stats> = {}, extra: Partial<Pet> = {}): PetEntry {
  const genes: Genes = {
    speciesId: 1, formId: 0, patternId: 0, size: 'normal', traits: [0, 0], favFood: 3, hatedFood: 1,
    favGame: 0, fear: 0, habit: 0, speech: 1, quirk: 1,
  };
  const pet: Pet = {
    id: 'abcdef012345', name: 'Pip', seed: 1, genes, stats: { brawn: 30, speed: 30, wits: 30, charm: 30, ...stats },
    stage: 'baby', bornAt: 0, coopAgeMs, careScore: 0,
    origin: { coopId: 'c0ffee00', coopName: 'Test', how: 'hatched' }, lineage: [], ...extra,
  };
  return {
    pet,
    life: { needs: { hunger: 50, fun: 50, energy: 50 }, place: 'coop', updatedAt: 0, lastCareAt: 0, sleeping: false },
  };
}

describe('growUp', () => {
  it('a baby grows at exactly 72 h of Coop time', () => {
    expect(TUNING.babyToAdultMs).toBe(72 * H);
    const early = growUp(entry(259_199_999));
    expect(early.grew).toBe(false);
    expect(early.entry.pet.stage).toBe('baby');
    const due = growUp(entry(259_200_000));
    expect(due.grew).toBe(true);
    expect(due.entry.pet.stage).toBe('adult');
    expect(isGrownUp(due.entry.pet)).toBe(true);
  });

  it('a baby short of 72 h comes back unchanged', () => {
    const e = entry(10 * H);
    expect(growUp(e).entry).toBe(e);
  });

  it('growth adds 2 to every stat', () => {
    expect(TUNING.growStatBonus).toBe(2);
    const r = growUp(entry(72 * H, { brawn: 10, speed: 20, wits: 30, charm: 40 }));
    expect(r.entry.pet.stats).toEqual({ brawn: 12, speed: 22, wits: 32, charm: 42 });
  });

  it('the bonus stops at 50', () => {
    const r = growUp(entry(72 * H, { brawn: 49, speed: 50, wits: 80, charm: 0 }));
    expect(r.entry.pet.stats).toEqual({ brawn: 50, speed: 50, wits: 80, charm: 2 });
  });

  it('growing twice is impossible', () => {
    const once = growUp(entry(100 * H, { brawn: 10, speed: 20, wits: 30, charm: 40 }));
    const twice = growUp(once.entry);
    expect(twice.grew).toBe(false);
    expect(twice.entry).toBe(once.entry);
    expect(twice.entry.pet.stats).toEqual({ brawn: 12, speed: 22, wits: 32, charm: 42 });
  });

  it('a pet that ran away does not grow until it is home', () => {
    const e = entry(100 * H);
    const away: PetEntry = { ...e, life: { ...e.life, ranAwayAt: 5 } };
    expect(growUp(away)).toEqual({ entry: away, grew: false });
  });

  it('only the stage and stats change', () => {
    const e = entry(80 * H);
    const r = growUp(e).entry;
    expect({ ...r.pet, stage: 'baby', stats: e.pet.stats }).toEqual(e.pet);
    expect(r.life).toBe(e.life);
  });
});

describe('growsUpInMs', () => {
  it('growsUpInMs is null for an adult, the time left for a baby, and 0 past the threshold', () => {
    expect(growsUpInMs(entry(10 * H, {}, { stage: 'adult' }).pet)).toBeNull();
    expect(growsUpInMs(entry(0).pet)).toBe(72 * H);
    expect(growsUpInMs(entry(30 * H).pet)).toBe(42 * H);
    expect(growsUpInMs(entry(72 * H).pet)).toBe(0);
    expect(growsUpInMs(entry(100 * H).pet)).toBe(0);
  });

  it('isGrownUp is true only for an adult', () => {
    expect(isGrownUp(entry(0).pet)).toBe(false);
    expect(isGrownUp(entry(0, {}, { stage: 'adult' }).pet)).toBe(true);
  });
});
