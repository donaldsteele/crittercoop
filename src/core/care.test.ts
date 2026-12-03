import { describe, expect, it } from 'vitest';
import { feed, pat, playBall, playGame, toggleRest } from './care';
import type { Genes, Needs, Pet, PetEntry } from './types';

const H = 3_600_000;
const T0 = 1_000_000_000_000;

function entry(over: { needs?: Partial<Needs>; sleeping?: boolean; lastPatAt?: number; careScore?: number } = {}): PetEntry {
  const genes: Genes = {
    speciesId: 1, formId: 0, patternId: 0, size: 'normal', traits: [0, 0], favFood: 3, hatedFood: 1,
    favGame: 0, fear: 0, habit: 0, speech: 1, quirk: 1,
  };
  const pet: Pet = {
    id: 'abcdef0123456789', name: 'Pip', seed: 1, genes, stats: { brawn: 1, speed: 1, wits: 1, charm: 1 },
    stage: 'baby', bornAt: T0, coopAgeMs: 0, careScore: over.careScore ?? 0,
    origin: { coopId: 'c0ffee00', coopName: 'Test', how: 'hatched' }, lineage: [],
  };
  return {
    pet,
    life: {
      needs: { hunger: 40, fun: 40, energy: 80, ...over.needs },
      place: 'coop', updatedAt: T0, lastCareAt: T0 - 1, sleeping: over.sleeping ?? false,
      ...(over.lastPatAt !== undefined ? { lastPatAt: over.lastPatAt } : {}),
    },
  };
}

describe('feed', () => {
  it('favourite gives love, caps hunger and sets lastCareAt', () => {
    const r = feed(entry({ needs: { hunger: 80 } }), 3, T0);
    expect(r.reaction).toBe('love');
    expect(r.changed).toBe(true);
    expect(r.entry.life.needs.hunger).toBe(100);
    expect(r.entry.life.needs.fun).toBe(40 + 14 + 15);
    expect(r.entry.life.lastCareAt).toBe(T0);
  });
  it('plain food gives yum', () => {
    const r = feed(entry(), 0, T0);
    expect(r.reaction).toBe('yum');
    expect(r.entry.life.needs.hunger).toBe(70);
  });
  it('plain special food also adds its own fun, chow adds none', () => {
    const special = feed(entry(), 2, T0);
    expect(special.reaction).toBe('yum');
    expect(special.entry.life.needs).toEqual({ hunger: 95, fun: 48, energy: 80 });
    expect(feed(entry(), 0, T0).entry.life.needs.fun).toBe(40);
  });
  it('hated food gives yuck and changes nothing', () => {
    const e = entry();
    const r = feed(e, 1, T0);
    expect(r.reaction).toBe('yuck');
    expect(r.changed).toBe(false);
    expect(r.entry.life.needs).toEqual(e.life.needs);
    expect(r.entry.life.lastCareAt).toBe(e.life.lastCareAt);
  });
  it('full at hunger 95', () => {
    const r = feed(entry({ needs: { hunger: 95 } }), 0, T0);
    expect(r.reaction).toBe('full');
    expect(r.changed).toBe(false);
  });
  it('sleepy while asleep', () => {
    const r = feed(entry({ sleeping: true }), 0, T0);
    expect(r.reaction).toBe('sleepy');
    expect(r.changed).toBe(false);
  });
  it('careScore rises only when hunger was below 50', () => {
    expect(feed(entry({ needs: { hunger: 40 } }), 0, T0).entry.pet.careScore).toBe(1);
    expect(feed(entry({ needs: { hunger: 60 } }), 0, T0).entry.pet.careScore).toBe(0);
  });
  it('applies decay first on a stale entry', () => {
    const r = feed(entry({ needs: { hunger: 100 } }), 0, T0 + 2 * H);
    // 100 - 12 = 88, then +30 capped
    expect(r.entry.life.needs.hunger).toBe(100);
    const r2 = feed(entry({ needs: { hunger: 70 } }), 0, T0 + 2 * H);
    expect(r2.entry.life.needs.hunger).toBe(58 + 30);
    expect(r2.entry.life.updatedAt).toBe(T0 + 2 * H);
  });
});

describe('pat', () => {
  it('adds fun and a second pat within cooldown adds none', () => {
    const a = pat(entry(), T0);
    expect(a.reaction).toBe('happy');
    expect(a.entry.life.needs.fun).toBe(48);
    expect(a.entry.life.lastPatAt).toBe(T0);
    const b = pat(a.entry, T0 + 5 * 60_000);
    expect(b.reaction).toBe('happy');
    expect(b.changed).toBe(false);
    expect(b.entry.life.needs.fun).toBeLessThan(48);
  });
  it('works again after the cooldown', () => {
    const a = pat(entry({ lastPatAt: T0 - 11 * 60_000 }), T0);
    expect(a.changed).toBe(true);
  });
  it('a pat at full Fun counts and starts the cooldown, but is not care', () => {
    const a = pat(entry({ needs: { fun: 100 } }), T0);
    expect(a.counted).toBe(true);
    expect(a.changed).toBe(false);
    expect(a.entry.life.lastPatAt).toBe(T0);
    expect(a.entry.life.lastCareAt).not.toBe(T0);
    const b = pat(a.entry, T0 + 60_000);
    expect(b.counted).toBe(false);
  });
  it('careScore rises only when fun was below 50', () => {
    expect(pat(entry({ needs: { fun: 60 } }), T0).entry.pet.careScore).toBe(0);
    expect(pat(entry({ needs: { fun: 20 } }), T0).entry.pet.careScore).toBe(1);
  });
});

describe('playBall', () => {
  it('too tired at energy 10', () => {
    const r = playBall(entry({ needs: { energy: 10 } }), T0);
    expect(r.reaction).toBe('too-tired');
    expect(r.changed).toBe(false);
  });
  it('adjusts needs', () => {
    const r = playBall(entry(), T0);
    expect(r.reaction).toBe('happy');
    expect(r.entry.life.needs).toEqual({ hunger: 35, fun: 65, energy: 70 });
  });
});

describe('playGame', () => {
  it('playGame clamps needs and counts as care', () => {
    const r = playGame(entry({ needs: { hunger: 4, fun: 40, energy: 8 } }), T0, { fun: 70, energy: -12, hunger: -6 });
    expect(r.reaction).toBe('happy');
    expect(r.changed).toBe(true);
    expect(r.entry.life.needs).toEqual({ hunger: 0, fun: 100, energy: 0 });
    expect(r.entry.life.lastCareAt).toBe(T0);
    expect(r.entry.pet.careScore).toBe(1);
  });
  it('playGame at the clamps still counts as care', () => {
    const e = entry({ needs: { hunger: 0, fun: 100, energy: 0 } });
    const r = playGame(e, T0, { fun: 20, energy: -12, hunger: -6 });
    expect(r.changed).toBe(true);
    expect(r.reaction).toBe('happy');
    expect(r.entry.life.needs).toEqual({ hunger: 0, fun: 100, energy: 0 });
    expect(r.entry.life.lastCareAt).toBe(T0);
    expect(r.entry.pet.careScore).toBe(0); // Fun was not below 50
    expect(r.funBefore).toBe(100);
  });
  it('playGame applies decay first on a stale entry', () => {
    const r = playGame(entry({ needs: { hunger: 50, fun: 60, energy: 80 } }), T0 + 2 * H, { fun: 20, energy: -12, hunger: -6 });
    expect(r.entry.life.needs).toEqual({ hunger: 50 - 12 - 6, fun: 60 - 10 + 20, energy: 80 - 8 - 12 });
    expect(r.entry.life.updatedAt).toBe(T0 + 2 * H);
    expect(r.entry.pet.careScore).toBe(0);
  });
});

describe('toggleRest', () => {
  it('sleeps then wakes; waking is not care', () => {
    const a = toggleRest(entry({ needs: { energy: 30 } }), T0);
    expect(a.reaction).toBe('sleepy');
    expect(a.entry.life.sleeping).toBe(true);
    expect(a.entry.pet.careScore).toBe(1);
    expect(a.entry.life.lastCareAt).toBe(T0);
    const b = toggleRest(a.entry, T0);
    expect(b.reaction).toBe('awake');
    expect(b.entry.life.sleeping).toBe(false);
    expect(b.entry.pet.careScore).toBe(1);
    expect(b.entry.life.lastCareAt).toBe(T0);
  });
});

describe('pampering for drift', () => {
  const adult = (e: PetEntry): PetEntry => ({
    pet: { ...e.pet, stage: 'adult' },
    life: { ...e.life, drift: { windowStart: 0, neglectMs: 0, pampers: 0, neglectDays: 0, pamperDays: 0 } },
  });

  it('feeding at hunger 85 counts a pamper; at 40 it does not', () => {
    const full = feed(adult(entry({ needs: { hunger: 85 } })), 0, T0);
    expect(full.changed).toBe(true);
    expect(full.entry.life.drift).toMatchObject({ pampers: 1, lastPamperAt: T0 });
    const low = feed(adult(entry({ needs: { hunger: 40 } })), 0, T0);
    expect(low.changed).toBe(true);
    expect(low.entry.life.drift!.pampers).toBe(0);
  });

  it('a pat or ball game at Fun 80 counts; a refused feed does not', () => {
    expect(pat(adult(entry({ needs: { fun: 80 } })), T0).entry.life.drift!.pampers).toBe(1);
    expect(playBall(adult(entry({ needs: { fun: 90 } })), T0).entry.life.drift!.pampers).toBe(1);
    expect(feed(adult(entry({ needs: { hunger: 96 } })), 0, T0).entry.life.drift!.pampers).toBe(0);
  });

  it('rest never counts', () => {
    const r = toggleRest(adult(entry({ needs: { hunger: 100, fun: 100, energy: 90 } })), T0);
    expect(r.changed).toBe(true);
    expect(r.entry.life.drift!.pampers).toBe(0);
  });

  it('a baby gets no record', () => {
    const r = feed(entry({ needs: { hunger: 85 } }), 0, T0);
    expect(r.changed).toBe(true);
    expect(r.entry.life.drift).toBeUndefined();
  });
});
