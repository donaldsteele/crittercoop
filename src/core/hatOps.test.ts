import { describe, expect, it } from 'vitest';
import { HATS } from '../data/hats';
import { newCoop, withEntry } from './coop';
import { testEnv } from './env';
import { ownedHats, wearHat } from './hatOps';
import { entry, PET_ID, T0 } from './trinketFixtures';
import type { CoopState, PetEntry } from './types';

const DAY = 86_400_000;
const env = (at = T0) => testEnv(at, 1);
function base(over: Partial<CoopState> = {}, e: PetEntry = entry()): CoopState {
  const r = newCoop('K', env());
  if (!r.ok) throw new Error(r.error);
  return withEntry({ ...r.coop, pets: {}, ...over }, e);
}
const ok = (r: ReturnType<typeof wearHat>): CoopState => {
  if (!r.ok) throw new Error(r.error);
  return r.coop;
};
const ids = (c: CoopState): number[] => ownedHats(c).map((h) => h.id);

describe('ownedHats', () => {
  it('is the three starters on a new coop, plus known ids in coop.hats in HATS order; unknown ids are skipped', () => {
    expect(ids(base())).toEqual([1, 2, 3]);
    expect(ids(base({ hats: [12, 4, 99, 0] }))).toEqual([1, 2, 3, 4, 12]);
    expect(ownedHats(base({ hats: [6] })).map((h) => h.id)).toEqual(HATS.filter((h) => h.starter || h.id === 6).map((h) => h.id));
  });
});

describe('wearHat', () => {
  it('puts on an owned hat, swaps it, and null takes it off', () => {
    let c = ok(wearHat(base({ hats: [4] }), PET_ID, 1, env()));
    expect(c.pets[PET_ID]!.life.hat).toBe(1);
    c = ok(wearHat(c, PET_ID, 4, env()));
    expect(c.pets[PET_ID]!.life.hat).toBe(4);
    c = ok(wearHat(c, PET_ID, null, env()));
    expect(c.pets[PET_ID]!.life).not.toHaveProperty('hat');
  });

  it('refuses no-pet, ran-away, away and a hat not owned (no-hat), writing nothing', () => {
    const c = base();
    expect(wearHat(c, 'nope', 1, env())).toEqual({ ok: false, error: 'no-pet' });
    const ran = base({}, { ...entry(), life: { ...entry().life, ranAwayAt: T0 } });
    expect(wearHat(ran, PET_ID, 1, env())).toEqual({ ok: false, error: 'ran-away' });
    const away = base({}, { ...entry(), life: { ...entry().life, away: { kind: 'explore' } as never } });
    expect(wearHat(away, PET_ID, 1, env())).toEqual({ ok: false, error: 'away' });
    expect(wearHat(c, PET_ID, 4, env())).toEqual({ ok: false, error: 'no-hat' });
    expect(wearHat(c, PET_ID, 99, env())).toEqual({ ok: false, error: 'no-hat' });
    expect(c.pets[PET_ID]!.life.hat).toBeUndefined();
    expect(c.pets[PET_ID]!.life.diary).toBeUndefined();
  });

  it('the first wear of a hat writes diary {k 16, a hatId} and adds it to hatsTried; wearing it again writes nothing', () => {
    let c = ok(wearHat(base(), PET_ID, 2, env()));
    expect(c.pets[PET_ID]!.life.diary).toEqual([{ at: T0, k: 16, a: 2 }]);
    expect(c.pets[PET_ID]!.life.hatsTried).toEqual([2]);
    const again = ok(wearHat(c, PET_ID, 2, env(T0 + 5)));
    expect(again).toEqual(c);
    c = ok(wearHat(c, PET_ID, null, env(T0 + 5)));
    c = ok(wearHat(c, PET_ID, 2, env(T0 + 6)));
    expect(c.pets[PET_ID]!.life.diary).toHaveLength(1);
    expect(c.pets[PET_ID]!.life.hatsTried).toEqual([2]);
  });

  it('two new hats on one UTC day merge into one k 16 entry with n 2; a new hat the next day is its own entry', () => {
    let c = base();
    c = ok(wearHat(c, PET_ID, 1, env(T0)));
    c = ok(wearHat(c, PET_ID, 3, env(T0 + 1000)));
    expect(c.pets[PET_ID]!.life.diary).toEqual([{ at: T0, k: 16, a: 1, n: 2 }]);
    c = ok(wearHat(c, PET_ID, 2, env(T0 + DAY)));
    expect(c.pets[PET_ID]!.life.diary).toEqual([{ at: T0, k: 16, a: 1, n: 2 }, { at: T0 + DAY, k: 16, a: 2 }]);
    expect(c.pets[PET_ID]!.life.hatsTried).toEqual([1, 3, 2]);
  });

  it('changes no needs, stats, bond, updatedAt or wearing (deep-equal apart from hat, hatsTried and diary)', () => {
    const e = entry({ wearing: 2 });
    e.life.bond = { value: 10, day: 1, gained: 1 };
    const c = base({}, e);
    const after = ok(wearHat(c, PET_ID, 1, env(T0 + 5 * DAY))).pets[PET_ID]!;
    const { hat, hatsTried, diary, ...life } = after.life;
    expect([hat, hatsTried, diary].every((v) => v !== undefined)).toBe(true);
    expect(life).toEqual(e.life);
    expect(after.pet).toEqual(e.pet);
  });

  it('any number of pets can wear the same hat', () => {
    const second = { ...entry(), pet: { ...entry().pet, id: 'abcdef0123456780' } };
    let c = withEntry(base(), second);
    c = ok(wearHat(c, PET_ID, 1, env()));
    c = ok(wearHat(c, second.pet.id, 1, env()));
    expect(Object.values(c.pets).map((p) => p.life.hat)).toEqual([1, 1]);
  });
});
